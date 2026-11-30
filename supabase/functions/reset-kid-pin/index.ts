// POST { kid_id, pin } with a parent's JWT → { ok: true }
import { cors, json, serviceClient, callerParent } from '../_shared/http.ts'
import { PIN_RE } from '../_shared/validate.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = serviceClient()
  const parent = await callerParent(req, admin)
  if (!parent) return json({ error: 'parents_only' }, 403)

  const { kid_id, pin } = await req.json().catch(() => ({}))
  if (!PIN_RE.test(String(pin ?? ''))) return json({ error: 'invalid_pin' }, 400)

  const { data: kid } = await admin.from('members').select('family_id, role').eq('user_id', kid_id).maybeSingle()
  if (!kid || kid.role !== 'kid' || kid.family_id !== parent.familyId) return json({ error: 'parents_only' }, 403)

  const { error } = await admin.auth.admin.updateUserById(kid_id, { password: String(pin) })
  if (error) return json({ error: 'reset_failed' }, 500)
  return json({ ok: true })
})
