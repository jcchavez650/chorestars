// Every Supabase call the UI makes lives here, so screens can be tested with this module mocked.
// Functions return data or throw Error(code), where code is the short code raised by the database
// (e.g. 'not_enough_stars') or a client-side code ('invalid_login', 'upload_failed', 'network').
import { createClient } from '@supabase/supabase-js'
import { prepareAndSend } from '../lib/photos.js'
import supabase, { url as supabaseUrl, anonKey as supabaseAnonKey } from '../lib/supabase.js'

const KID_EMAIL_DOMAIN = 'kids.chorestars.invalid'

function fail(error) {
  const msg = error?.message || String(error)
  if (/Invalid login credentials/i.test(msg)) throw new Error('invalid_login')
  if (/Failed to fetch|NetworkError|fetch failed/i.test(msg)) throw new Error('network')
  throw new Error(msg)
}

async function q(promise) {
  const { data, error } = await promise
  if (error) fail(error)
  return data
}

const rpc = (fn, args) => q(supabase.rpc(fn, args))

async function invoke(fn, body, client = supabase) {
  const { data, error } = await client.functions.invoke(fn, { body })
  if (error) {
    let code = error.message
    try {
      const parsed = await error.context?.json?.()
      if (parsed?.error) code = parsed.error
    } catch {
      /* keep generic message */
    }
    throw new Error(code)
  }
  return data
}

// ---------- auth ----------
export async function getSession() {
  const { data } = await supabase.auth.getSession()
  return data.session
}

export function onAuthChange(cb) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => cb(session))
  return () => data.subscription.unsubscribe()
}

export async function signInParent(email, password) {
  await q(supabase.auth.signInWithPassword({ email: email.trim(), password }))
}

export async function signUpParent(email, password) {
  const data = await q(supabase.auth.signUp({ email: email.trim(), password }))
  return { needsConfirmation: !data.session }
}

export async function signInKid(username, pin) {
  await q(supabase.auth.signInWithPassword({ email: `${username.trim().toLowerCase()}@${KID_EMAIL_DOMAIN}`, password: pin }))
}

export async function signOut() {
  await supabase.auth.signOut()
}

export async function getMe() {
  const session = await getSession()
  if (!session) return null
  const row = await q(
    supabase.from('members').select('user_id, family_id, role, display_name, avatar, language, theme, families(name, timezone, cents_per_star, weather_place, weather_lat, weather_lon)')
      .eq('user_id', session.user.id).maybeSingle(),
  )
  if (!row) return null
  const { families, ...me } = row
  return { ...me, family: families }
}

/** Save the signed-in person's language ('en' or 'es'). */
export const setMyLanguage = (lang) => rpc('set_my_language', { lang })
/** Save the signed-in person's color theme. */
export const setMyTheme = (theme) => rpc('set_my_theme', { t: theme })
/** A parent sets the kitchen screen's color theme. */
export const setKitchenTheme = (kitchenId, theme) => rpc('set_kitchen_theme', { kitchen: kitchenId, t: theme })

// ---------- family ----------
export const createFamily = (code, familyName, displayName, tz) =>
  rpc('create_family', { code, family_name: familyName, display_name: displayName, tz })
export const createInvite = () => rpc('create_invite')
export const acceptInvite = (code, displayName) => rpc('accept_invite', { code, display_name: displayName })

export async function updateFamily(familyId, patch) {
  await q(supabase.from('families').update(patch).eq('id', familyId))
}

// Usernames come back only for parents.
export const listMembers = () => rpc('list_members')
export const createKid = (kid) => invoke('create-kid', kid)
export const resetKidPin = (kidId, pin) => invoke('reset-kid-pin', { kid_id: kidId, pin })

// ---------- kitchen screen account ----------
export const createKitchen = () => invoke('create-kitchen') // → { email, password }
export async function removeKitchen() {
  await invoke('remove-kitchen')
}
/**
 * Leave kitchen mode: the credentials must belong to a parent of `familyId`. Checked on a throwaway client so the
 * kitchen session stays untouched on any failure. On success the kitchen account is removed and the main client
 * is signed in as that parent.
 */
export async function exitKitchen(email, password, familyId) {
  const temp = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  let verified = false
  try {
    const { data, error } = await temp.auth.signInWithPassword({ email: email.trim(), password })
    if (error) fail(error)
    const member = await q(temp.from('members').select('role, family_id').eq('user_id', data.user.id).maybeSingle())
    if (member?.role !== 'parent' || member.family_id !== familyId) throw new Error('not_family_parent')
    verified = true
    await invoke('remove-kitchen', undefined, temp)
  } finally {
    try { await temp.auth.signOut({ scope: 'local' }) } catch { /* throwaway session; nothing to clean up */ }
  }
  if (verified) await signInParent(email, password)
}
export async function getKitchenStatus() {
  const rows = await rpc('kitchen_status')
  return rows?.[0] ?? null
}
export async function signInKitchen(email, password) {
  await q(supabase.auth.signInWithPassword({ email, password }))
}

// ---------- chores ----------
export async function listChores() {
  const rows = await q(supabase.from('chores').select('*, chore_assignees(kid_id)').eq('active', true).order('created_at'))
  return rows.map(({ chore_assignees, ...c }) => ({ ...c, assignees: chore_assignees.map((a) => a.kid_id) }))
}

/** Insert or update a chore and replace its assignees. */
export async function saveChore(chore, assigneeIds) {
  const { id, assignees: _ignored, ...fields } = chore
  const saved = id
    ? await q(supabase.from('chores').update(fields).eq('id', id).select().single())
    : await q(supabase.from('chores').insert(fields).select().single())
  if (id) await q(supabase.from('chore_assignees').delete().eq('chore_id', id))
  if (assigneeIds.length) {
    await q(supabase.from('chore_assignees').insert(assigneeIds.map((kid_id) => ({ chore_id: saved.id, kid_id }))))
  }
  return saved
}

export const deactivateChore = (id) => rpc('deactivate_chore', { chore: id })
export const ensureInstances = (familyId, day) => rpc('ensure_instances', { fid: familyId, d: day })

/** Instances whose window overlaps [from, to], with assignee ids. */
export async function listInstances(from, to) {
  const rows = await q(
    supabase.from('chore_instances')
      .select('*, chores(time_of_day, chore_assignees(kid_id))')
      .lte('window_start', to).gte('day', from)
      .order('day'),
  )
  return rows.map(({ chores, ...i }) => ({
    ...i,
    time_of_day: chores?.time_of_day ?? null,
    assignees: (chores?.chore_assignees ?? []).map((a) => a.kid_id),
  }))
}

/** Upload the photo, then claim the chore. Throws 'upload_failed' if the upload fails. */
export async function submitChore(instance, blob, me) {
  const path = `${me.family_id}/${me.user_id}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from('proofs').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error('upload_failed')
  return rpc('submit_chore', { instance: instance.id, photo_path: path })
}

export async function photoUrl(path) {
  const data = await q(supabase.storage.from('proofs').createSignedUrl(path, 3600))
  return data.signedUrl
}

// ---------- family photos (kitchen screen) ----------
export async function familyPhotoUrl(path) {
  const data = await q(supabase.storage.from('family-photos').createSignedUrl(path, 3600))
  return data.signedUrl
}

/** Sign many paths in one call. Returns a Map path -> url; paths that could not be signed are absent. */
async function signPaths(paths) {
  if (!paths.length) return new Map()
  const data = await q(supabase.storage.from('family-photos').createSignedUrls(paths, 3600))
  return new Map(data.filter((d) => d.signedUrl && !d.error).map((d) => [d.path, d.signedUrl]))
}

/** Approved, visible family photos with signed URLs (valid 1 h), newest first. The kitchen's RLS shows nothing else. */
export async function listKitchenPhotos() {
  const rows = await q(
    supabase.from('family_photos').select('id, photo_path, created_at')
      .eq('status', 'approved').eq('hidden', false).order('created_at', { ascending: false }),
  )
  const urls = await signPaths(rows.map((r) => r.photo_path))
  // a file that cannot be signed (just deleted) is skipped
  return rows.filter((r) => urls.has(r.photo_path)).map((r) => ({ id: r.id, created_at: r.created_at, url: urls.get(r.photo_path) }))
}

/** Upload a compressed photo to the family bucket and return its path. Throws 'upload_failed'. */
export async function uploadFamilyPhoto(blob, me) {
  const path = `${me.family_id}/${me.user_id}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from('family-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error('upload_failed')
  return path
}

export const addPhotoRow = (path) => rpc('add_photo', { photo_path: path })
export const sharePhotoRow = (path) => rpc('share_photo', { photo_path: path })

/**
 * Add several photos one after another. A failed file never stops the rest.
 * Resolves to [{ file, error? }]; onProgress(index, 'sending' | 'done' | 'error', error?) fires as each file moves along.
 */
export async function addPhotos(files, me, onProgress) {
  const results = []
  for (let i = 0; i < files.length; i++) {
    onProgress?.(i, 'sending')
    try {
      await prepareAndSend(files[i], me, 'add')
      results.push({ file: files[i] })
      onProgress?.(i, 'done')
    } catch (error) {
      results.push({ file: files[i], error })
      onProgress?.(i, 'error', error)
    }
  }
  return results
}

async function withUrls(rows) {
  const urls = await signPaths(rows.map((r) => r.photo_path)).catch(() => new Map()) // parents still see placeholders
  return rows.map(({ photo_path, ...r }) => ({ ...r, url: urls.get(photo_path) ?? null }))
}

const PHOTO_COLS = 'id, photo_path, status, hidden, uploaded_by, created_at'

/** Every family photo (any status) with a signed URL, newest first. Parents only. */
export async function listFamilyPhotos() {
  return withUrls(await q(supabase.from('family_photos').select(PHOTO_COLS).order('created_at', { ascending: false })))
}

/** Photos kids shared that still wait for a decision, oldest first. */
export async function listPendingPhotos() {
  return withUrls(await q(supabase.from('family_photos').select(PHOTO_COLS).eq('status', 'pending').order('created_at')))
}

/** The signed-in kid's own shared photos (RLS limits the select to their uploads), newest first. */
export async function listMyPhotos() {
  const rows = await withUrls(await q(supabase.from('family_photos').select(PHOTO_COLS).order('created_at', { ascending: false })))
  return rows.map(({ id, status, hidden, created_at, url }) => ({ id, status, hidden, created_at, url }))
}

/** A kid shares a photo for the kitchen screen; it waits for a parent's approval. Returns the photo id. */
export const sharePhoto = (file, me) => prepareAndSend(file, me, 'share')

/** How many kid photos wait for a decision. Counts only: no URLs are signed. */
export async function countPendingPhotos() {
  const { count, error } = await supabase.from('family_photos').select('id', { count: 'exact', head: true }).eq('status', 'pending')
  if (error) fail(error)
  return count ?? 0
}

export const decidePhoto = (id, approve) => rpc('decide_photo', { photo: id, approve })
export const setPhotoHidden = (id, hidden) => rpc('set_photo_hidden', { photo: id, hidden })

/** Delete the row first (the RPC returns the file path), then remove the file. */
export async function deletePhoto(id) {
  const path = await rpc('delete_photo', { photo: id })
  // The row is already gone, so a failed file removal only leaves an unreachable orphan: do not report it as a failure.
  await supabase.storage.from('family-photos').remove([path])
}

// ---------- approvals and overrides ----------
export async function listPendingSubmissions() {
  return q(
    supabase.from('submissions')
      .select('*, chore_instances(title, title_es, emoji, stars, day)')
      .eq('status', 'pending').order('created_at'),
  )
}

export const decideSubmission = (id, approve, note = null) => rpc('decide_submission', { submission: id, approve, note })
export const markDone = (instanceId, kidId = null, note = null) => rpc('override_mark_done', { instance: instanceId, kid: kidId, note })
export const excuse = (instanceId, note = null) => rpc('override_excuse', { instance: instanceId, note })
export const undoApproval = (instanceId, note = null) => rpc('override_undo', { instance: instanceId, note })

export const listSubmissions = (from, to) =>
  q(supabase.from('submissions').select('id, instance_id, kid_id, status, note, created_at, photo_path')
    .gte('created_at', `${from}T00:00:00Z`).lte('created_at', `${to}T23:59:59Z`).order('created_at', { ascending: false }))

// ---------- rewards ----------
export const listRewards = () => q(supabase.from('rewards').select('*').eq('active', true).order('stars'))

export async function saveReward(reward) {
  const { id, ...fields } = reward
  return id
    ? q(supabase.from('rewards').update(fields).eq('id', id).select().single())
    : q(supabase.from('rewards').insert(fields).select().single())
}

export const requestRedemption = (kind, rewardId = null, stars = null) =>
  rpc('request_redemption', { kind, reward: rewardId, stars })

export function listRedemptions({ status } = {}) {
  let query = supabase.from('redemptions').select('*').order('created_at', { ascending: false })
  if (status) query = query.eq('status', status)
  return q(query)
}

export const decideRedemption = (id, approve) => rpc('decide_redemption', { redemption: id, approve })
export const markPaid = (kidId) => rpc('mark_paid', { kid: kidId })
export const adjustStars = (kidId, delta, note) => rpc('adjust_stars', { kid: kidId, delta, note })

// ---------- balances and history ----------
/** { [kidId]: { stars, available, owedCents } } for every kid the caller can see. */
export async function getBalances() {
  const [balances, owed, pending] = await Promise.all([
    q(supabase.from('kid_balances').select('kid_id, stars')),
    q(supabase.from('money_owed').select('kid_id, cents')),
    q(supabase.from('redemptions').select('kid_id, stars').eq('status', 'pending')),
  ])
  const out = {}
  for (const b of balances) out[b.kid_id] = { stars: b.stars, available: b.stars, owedCents: 0 }
  for (const o of owed) if (out[o.kid_id]) out[o.kid_id].owedCents = o.cents
  for (const p of pending) if (out[p.kid_id]) out[p.kid_id].available -= p.stars
  return out
}

export const listLedger = (kidId) =>
  q(supabase.from('star_ledger').select('*').eq('kid_id', kidId).order('created_at', { ascending: false }).limit(200))
export const listPayouts = (kidId) =>
  q(supabase.from('payouts').select('*').eq('kid_id', kidId).order('created_at', { ascending: false }))

// ---------- realtime ----------
let channelSeq = 0

export function subscribeFamily(familyId, onChange) {
  // Unique name per subscriber: supabase-js returns an existing channel for a repeated name,
  // and adding listeners to an already-subscribed channel throws (blank screen).
  const channel = supabase.channel(`family-${familyId}-${++channelSeq}`)
  for (const table of ['chore_instances', 'submissions', 'redemptions', 'family_photos']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, onChange)
  }
  channel.subscribe()
  return () => supabase.removeChannel(channel)
}

// ---------- push ----------
export async function savePushSubscription(sub) {
  const json = sub.toJSON()
  const session = await getSession()
  await q(supabase.from('push_subscriptions').upsert(
    { user_id: session.user.id, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth },
    { onConflict: 'endpoint' },
  ))
}

export async function deletePushSubscription(endpoint) {
  await q(supabase.from('push_subscriptions').delete().eq('endpoint', endpoint))
}
