// Scheduled daily (pg_cron + pg_net). Deletes proof photos 30 days after the chore was decided.
// Must be called with the shared cron secret header (see _shared/cron.ts).
import { cors, json, serviceClient } from '../_shared/http.ts'
import { hasCronSecret } from '../_shared/cron.ts'
import { chunk } from '../_shared/batch.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (!hasCronSecret(req, Deno.env.get('CHORESTARS_CRON_SECRET'))) return json({ error: 'forbidden' }, 403)

  const admin = serviceClient()
  const { data, error } = await admin.rpc('photos_to_purge')
  if (error) return json({ error: error.message }, 500)
  const rows = (data ?? []) as { submission_id: string; photo_path: string }[]

  let purged = 0
  for (const batch of chunk(rows, 100)) {
    const { error: rmError } = await admin.storage.from('proofs').remove(batch.map((r) => r.photo_path))
    if (rmError) return json({ error: rmError.message, purged }, 500)
    const { error: markError } = await admin.rpc('mark_photos_purged', { ids: batch.map((r) => r.submission_id) })
    if (markError) return json({ error: markError.message, purged }, 500)
    purged += batch.length
  }
  // Uploads that no submission uses (a kid lost a race, or sending failed after the upload).
  const { data: orphans, error: orphanError } = await admin.rpc('orphan_photos')
  if (orphanError) return json({ error: orphanError.message, purged }, 500)
  let orphansRemoved = 0
  for (const batch of chunk(((orphans ?? []) as { name: string }[]).map((o) => o.name), 100)) {
    const { error: rmError } = await admin.storage.from('proofs').remove(batch)
    if (rmError) return json({ error: rmError.message, purged, orphansRemoved }, 500)
    orphansRemoved += batch.length
  }
  return json({ purged, orphansRemoved })
})
