/**
 * The Supabase API returns at most 1,000 rows per request (PostgREST
 * max_rows). Any list or total built from more rows than that silently came
 * out short — e.g. billing totals once a firm passed 1,000 time entries.
 *
 * fetchAllRows() takes an already-built query (filters and all) and reads it
 * page by page until every row is in, returning the same { data, error }
 * shape as awaiting the query, so call sites only wrap the query.
 *
 * A supabase-js query builder can be awaited repeatedly; each await sends a
 * fresh request with the current range. We add `id` as a final sort key so
 * pages never overlap or skip rows.
 */
type Page<T> = { data: T[] | null; error: unknown }
type Pageable<T> = {
  order: (column: string, options?: { ascending?: boolean }) => unknown
  range: (from: number, to: number) => PromiseLike<Page<T>>
}

export const PAGE_SIZE = 1000
/** Safety stop: 200 pages = 200,000 rows. */
const MAX_PAGES = 200

export async function fetchAllRows<T>(query: Pageable<T>, opts: { orderById?: boolean } = {}): Promise<{ data: T[]; error: unknown }> {
  if (opts.orderById !== false) query.order('id', { ascending: true })
  const rows: T[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1)
    if (error) return { data: rows, error }
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) break
  }
  return { data: rows, error: null }
}

/** Ids per request when filtering with `.in(...)`: hundreds of uuids make the
 * request URL too long for the API gateway. */
export const IN_CHUNK = 150

/** Like fetchAllRows, for a filter on a long list of ids: builds one query per
 * batch of ids (via `build`) and joins every page of every batch. */
export async function fetchAllRowsIn<T>(ids: string[], build: (chunk: string[]) => Pageable<T>): Promise<{ data: T[]; error: unknown }> {
  const rows: T[] = []
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await fetchAllRows(build(ids.slice(i, i + IN_CHUNK)))
    if (error) return { data: rows, error }
    rows.push(...data)
  }
  return { data: rows, error: null }
}
