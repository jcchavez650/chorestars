// @vitest-environment node
import { vi } from 'vitest'

const clients = []
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => {
    const c = clients.shift()
    return c
  }),
}))
vi.mock('../lib/supabase.js', () => ({
  default: { auth: { signInWithPassword: vi.fn() } },
  url: 'http://x', anonKey: 'k',
}))

import supabase from '../lib/supabase.js'
import { exitKitchen } from './index.js'

function fakeClient({ signIn = { data: { user: { id: 'u1' } }, error: null }, member }) {
  return {
    auth: { signInWithPassword: vi.fn().mockResolvedValue(signIn), signOut: vi.fn().mockResolvedValue({}) },
    from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: member, error: null }) }) }) })),
    functions: { invoke: vi.fn().mockResolvedValue({ data: {}, error: null }) },
  }
}

beforeEach(() => {
  clients.length = 0
  supabase.auth.signInWithPassword.mockReset().mockResolvedValue({ data: {}, error: null })
})

test('a parent of the family removes the kitchen with their own session, then the main client signs in', async () => {
  const temp = fakeClient({ member: { role: 'parent', family_id: 'f1' } })
  clients.push(temp)
  await exitKitchen('pat@example.com', 'pw', 'f1')
  expect(temp.functions.invoke).toHaveBeenCalledWith('remove-kitchen', { body: undefined })
  expect(temp.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'pat@example.com', password: 'pw' })
})

test.each([
  ['a kid', { role: 'kid', family_id: 'f1' }],
  ['a parent of another family', { role: 'parent', family_id: 'other' }],
  ['someone with no member row', null],
])('%s is rejected: nothing removed, main client untouched', async (_n, member) => {
  const temp = fakeClient({ member })
  clients.push(temp)
  await expect(exitKitchen('x@example.com', 'pw', 'f1')).rejects.toThrow('not_family_parent')
  expect(temp.functions.invoke).not.toHaveBeenCalled()
  expect(temp.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled()
})

test('a wrong password is invalid_login', async () => {
  const temp = fakeClient({ signIn: { data: {}, error: { message: 'Invalid login credentials' } } })
  clients.push(temp)
  await expect(exitKitchen('x@example.com', 'bad', 'f1')).rejects.toThrow('invalid_login')
  expect(temp.functions.invoke).not.toHaveBeenCalled()
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled()
})
