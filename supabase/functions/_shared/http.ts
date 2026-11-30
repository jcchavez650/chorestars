import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
}

/** Returns the calling parent's { userId, familyId }, or null if the caller is not a parent. */
export async function callerParent(req: Request, admin: SupabaseClient) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data: userData } = await admin.auth.getUser(token)
  const userId = userData?.user?.id
  if (!userId) return null
  const { data } = await admin.from('members').select('family_id, role').eq('user_id', userId).maybeSingle()
  if (!data || data.role !== 'parent') return null
  return { userId, familyId: data.family_id as string }
}
