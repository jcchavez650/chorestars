// Kitchen-account helpers. No imports, so Vitest can test this file (the functions run it in Deno).

export const kitchenEmail = (familyId: string) => `kitchen-${familyId}@kitchen.chorestars.invalid`

/** URL-safe (base64url, unpadded) random password from `bytes` random bytes. */
export function randomPassword(bytes = 32): string {
  const buf = globalThis.crypto.getRandomValues(new Uint8Array(bytes))
  let bin = ''
  for (const b of buf) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The slice of the service-role Supabase client these helpers use. */
export interface KitchenAdmin {
  from(table: string): any
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ error: { message?: string } | null }>
  auth: {
    admin: {
      deleteUser(id: string): PromiseLike<{ error: { message?: string } | null }>
      createUser(attrs: Record<string, unknown>): PromiseLike<{ data: { user: { id: string } | null }; error: { message?: string } | null }>
    }
  }
}

/** Deletes every kitchen auth user for the family (the member row cascades). Returns true if any existed. */
export async function removeKitchen(admin: KitchenAdmin, familyId: string): Promise<boolean> {
  const { data, error } = await admin.from('members').select('user_id').eq('family_id', familyId).eq('role', 'kitchen')
  if (error) throw new Error('lookup_failed')
  const ids: string[] = (data ?? []).map((r: { user_id: string }) => r.user_id)
  for (const id of ids) {
    const { error: delError } = await admin.auth.admin.deleteUser(id)
    if (delError) throw new Error('delete_failed')
  }
  return ids.length > 0
}

/** Replaces the family's kitchen account with a fresh one and returns its credentials. */
export async function replaceKitchen(
  admin: KitchenAdmin,
  familyId: string,
  lang: string,
): Promise<{ email: string; password: string }> {
  await removeKitchen(admin, familyId)
  const email = kitchenEmail(familyId)
  const password = randomPassword()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { kitchen: true },
  })
  if (error || !data?.user) throw new Error('create_failed')
  const { error: rpcError } = await admin.rpc('add_kitchen_member', { kitchen_user: data.user.id, family: familyId, lang })
  if (rpcError) {
    await admin.auth.admin.deleteUser(data.user.id)
    throw new Error('create_failed')
  }
  return { email, password }
}
