import { describe, expect, it } from 'vitest'
import { PostgrestClient } from '@supabase/postgrest-js'
import { fetchAllRows, fetchAllRowsIn, IN_CHUNK } from './fetch-all'

/** A fake API that holds `total` rows and, like the real one, never returns more than 1,000 per request. */
function fakeApi(total: number) {
  const urls: string[] = []
  const fetchImpl = async (input: string | URL | Request) => {
    const url = new URL(String(input))
    urls.push(url.search)
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 1000), 1000)
    const rows = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({ id: offset + i }))
    return new Response(JSON.stringify(rows), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const client = new PostgrestClient('https://example.test/rest/v1', { fetch: fetchImpl as typeof fetch })
  return { client, urls }
}

describe('fetchAllRows', () => {
  it('reads every page past the 1,000-row cap', async () => {
    const { client, urls } = fakeApi(2500)
    const q = client.from('time_entries').select('id').eq('organization_id', 'org-1')
    const { data, error } = await fetchAllRows(q)
    expect(error).toBeNull()
    expect(data).toHaveLength(2500)
    expect(new Set(data.map((r: { id: number }) => r.id)).size).toBe(2500)
    expect(urls).toHaveLength(3)
    expect(urls[1]).toContain('offset=1000')
    expect(urls[0]).toContain('order=id.asc')
    expect(urls[0]).toContain('organization_id=eq.org-1')
  })

  it('keeps an existing sort and adds id after it', async () => {
    const { client, urls } = fakeApi(10)
    await fetchAllRows(client.from('invoices').select('*').order('created_at', { ascending: false }))
    expect(decodeURIComponent(urls[0])).toContain('order=created_at.desc,id.asc')
  })

  it('stops after one request when there are fewer than 1,000 rows', async () => {
    const { client, urls } = fakeApi(3)
    const { data } = await fetchAllRows(client.from('clients').select('id'))
    expect(data).toHaveLength(3)
    expect(urls).toHaveLength(1)
  })
})

describe('fetchAllRowsIn', () => {
  it('splits a long id list into batches so the URL stays short', async () => {
    const { client, urls } = fakeApi(5)
    const ids = Array.from({ length: 400 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`)
    const { data, error } = await fetchAllRowsIn(ids, (chunk) => client.from('time_entries').select('id').in('matter_id', chunk))
    expect(error).toBeNull()
    expect(urls).toHaveLength(Math.ceil(400 / IN_CHUNK))
    expect(Math.max(...urls.map((u) => u.length))).toBeLessThan(8000)
    expect(data).toHaveLength(5 * Math.ceil(400 / IN_CHUNK))
  })
  it('returns nothing for an empty id list without calling the API', async () => {
    const { client, urls } = fakeApi(5)
    const { data } = await fetchAllRowsIn([], (chunk) => client.from('invoices').select('id').in('id', chunk))
    expect(data).toEqual([])
    expect(urls).toHaveLength(0)
  })
})
