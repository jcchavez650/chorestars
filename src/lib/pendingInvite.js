// Remembers an invite code on this phone while the person signs up or signs in, so the invite
// link still works after creating an account (or after confirming their email and coming back).
const KEY = 'chorestars.pendingInvite'

export function savePendingInvite(code) {
  try { localStorage.setItem(KEY, code) } catch { /* private mode: they can still type the code */ }
}

export function readPendingInvite() {
  try { return localStorage.getItem(KEY) } catch { return null }
}

export function clearPendingInvite() {
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}
