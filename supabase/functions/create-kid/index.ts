// POST { display_name, username, pin } with a parent's JWT → { kid_id }
import { cors, json, serviceClient, callerParent } from '../_shared/http.ts'
import { validateKid, kidEmail } from '../_shared/validate.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = serviceClient()
  const parent = await callerParent(req, admin)
  if (!parent) return json({ error: 'parents_only' }, 403)

  const v = validateKid(await req.json().catch(() => ({})))
  if (!v.ok) return json({ error: v.error }, 400)
  const { display_name, username, pin } = v.value

  const { data: taken } = await admin.from('members').select('user_id').eq('username', username).maybeSingle()
  if (taken) return json({ error: 'username_taken' }, 409)

  const { data: created, error } = await admin.auth.admin.createUser({
    email: kidEmail(username),
    password: pin,
    email_confirm: true,
    user_metadata: { display_name, kid: true },
  })
  if (error || !created.user) {
    const dup = /already|registered|exists/i.test(error?.message ?? '')
    return json({ error: dup ? 'username_taken' : 'create_failed' }, dup ? 409 : 500)
  }

  const { error: rpcError } = await admin.rpc('add_kid_member', {
    kid_user: created.user.id, family: parent.familyId, display_name, username,
  })
  if (rpcError) {
    await admin.auth.admin.deleteUser(created.user.id)
    return json({ error: 'create_failed' }, 500)
  }
  return json({ kid_id: created.user.id })
})
