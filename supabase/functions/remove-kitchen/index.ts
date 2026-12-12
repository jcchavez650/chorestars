// POST (empty body) with a parent's JWT → { removed: boolean }; deletes the family's kitchen account.
import { cors, json, serviceClient, callerParent } from '../_shared/http.ts'
import { removeKitchen } from '../_shared/kitchen.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = serviceClient()
  const parent = await callerParent(req, admin)
  if (!parent) return json({ error: 'parents_only' }, 403)

  try {
    return json({ removed: await removeKitchen(admin, parent.familyId) })
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e)) // message only, never credentials or request bodies
    return json({ error: 'remove_failed' }, 500)
  }
})
