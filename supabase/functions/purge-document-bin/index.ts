// Empties the document recycle bin: anything binned more than 30 days ago is
// removed from storage, then its row is deleted. Called nightly by pg_cron
// (public.trigger_document_bin_purge) with the service-role key.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.1'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
  const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const PG_NET_KEY = Deno.env.get('PG_NET_SERVICE_KEY')
  const auth = req.headers.get('Authorization')
  const authorized = auth === `Bearer ${SERVICE_ROLE}` || (PG_NET_KEY && auth === `Bearer ${PG_NET_KEY}`)
  if (!authorized) return json({ error: 'Not authorized' }, 401)

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { autoRefreshToken: false, persistSession: false } })
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

  let purged = 0
  const failed: string[] = []
  for (let round = 0; round < 20; round++) {
    const { data: rows, error } = await admin
      .from('documents')
      .select('id, organization_id, display_name, storage_path')
      .not('deleted_at', 'is', null)
      .lt('deleted_at', cutoff)
      .limit(100)
    if (error) return json({ error: error.message, purged }, 500)
    if (!rows?.length) break

    const { error: stErr } = await admin.storage.from('documents').remove(rows.map((r) => r.storage_path))
    if (stErr) {
      failed.push(stErr.message)
      break
    }
    const ids = rows.map((r) => r.id)
    const { error: delErr } = await admin.from('documents').delete().in('id', ids)
    if (delErr) return json({ error: delErr.message, purged }, 500)
    await admin.from('audit_logs').insert(
      rows.map((r) => ({
        organization_id: r.organization_id,
        action: 'document.deleted',
        entity_type: 'document',
        entity_id: r.id,
        summary: `Deleted ${r.display_name} forever (30 days in the recycle bin)`,
      })),
    )
    purged += rows.length
    if (rows.length < 100) break
  }
  return json({ purged, failed })
})
