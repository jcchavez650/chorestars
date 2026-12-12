// POST (empty body) with a parent's JWT → { email, password } for a fresh kitchen account.
// Any existing kitchen account for the family is replaced. Credentials are never logged.
import { cors, json, serviceClient, callerParent } from '../_shared/http.ts'
import { replaceKitchen } from '../_shared/kitchen.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = serviceClient()
  const parent = await callerParent(req, admin)
  if (!parent) return json({ error: 'parents_only' }, 403)

  const { data: me } = await admin.from('members').select('language').eq('user_id', parent.userId).maybeSingle()
  try {
    return json(await replaceKitchen(admin, parent.familyId, me?.language === 'es' ? 'es' : 'en'))
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e)) // message only, never credentials or request bodies
    return json({ error: 'create_failed' }, 500)
  }
})
