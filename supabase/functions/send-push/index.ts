// Called by database triggers (pg_net) with the service role key: POST { event, row_id }.
import webpush from 'npm:web-push@3'
import { cors, json, serviceClient } from '../_shared/http.ts'
import { EVENTS, isGone, type PushEvent } from '../_shared/push.ts'

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@chorestars.invalid',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const auth = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (auth !== Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) return json({ error: 'forbidden' }, 403)

  const { event, row_id } = await req.json().catch(() => ({}))
  if (!EVENTS.includes(event as PushEvent) || typeof row_id !== 'string') return json({ error: 'bad_request' }, 400)

  const admin = serviceClient()
  const { data: targets, error } = await admin.rpc('notification_targets', { event, row_id })
  if (error) return json({ error: error.message }, 500)
  if (!targets?.length) return json({ sent: 0 })

  const userIds = [...new Set(targets.map((t: { user_id: string }) => t.user_id))]
  const { data: subs } = await admin.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').in('user_id', userIds)

  let sent = 0
  const gone: string[] = []
  for (const t of targets as { user_id: string; title: string; body: string; url: string }[]) {
    for (const s of (subs ?? []).filter((x) => x.user_id === t.user_id)) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: t.title, body: t.body, url: t.url }),
          { TTL: 60 * 60 * 12 },
        )
        sent++
      } catch (err) {
        if (isGone((err as { statusCode?: number }).statusCode ?? 0)) gone.push(s.id)
      }
    }
  }
  if (gone.length) await admin.from('push_subscriptions').delete().in('id', gone)
  return json({ sent, removed: gone.length })
})
