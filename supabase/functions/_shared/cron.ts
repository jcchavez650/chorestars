/** Header our database jobs send to prove a call came from them (value stored in Vault as 'cron_secret'). */
export const CRON_HEADER = 'x-chorestars-secret'

export function hasCronSecret(req: Request, expected: string | undefined): boolean {
  const got = req.headers.get(CRON_HEADER) ?? ''
  if (!expected || !got) return false
  const a = new TextEncoder().encode(got)
  const b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}
