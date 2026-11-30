export type KidInput = { display_name: string; username: string; pin: string }
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export const PIN_RE = /^\d{6,}$/
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/

export function kidEmail(username: string): string {
  return `${username.toLowerCase()}@kids.chorestars.invalid`
}

export function validateKid(body: Partial<KidInput>): Result<KidInput> {
  const display_name = String(body.display_name ?? '').trim()
  const username = String(body.username ?? '').trim().toLowerCase()
  const pin = String(body.pin ?? '')
  if (!display_name) return { ok: false, error: 'name_required' }
  if (!USERNAME_RE.test(username)) return { ok: false, error: 'invalid_username' }
  if (!PIN_RE.test(pin)) return { ok: false, error: 'invalid_pin' }
  return { ok: true, value: { display_name, username, pin } }
}
