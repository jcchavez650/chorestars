import { kitchenEmail, randomPassword, replaceKitchen, removeKitchen } from '../../supabase/functions/_shared/kitchen.ts'

const FAM = '11111111-2222-3333-4444-555555555555'

// Minimal in-memory stand-in for the service-role client.
function fakeClient(existing: string[] = [], opts: { rpcError?: boolean; createError?: boolean } = {}) {
  const state = {
    users: [...existing],
    members: [...existing],
    deleted: [] as string[],
    created: [] as any[],
    rpcCalls: [] as any[],
  }
  let n = 0
  const client = {
    from(table: string) {
      expect(table).toBe('members')
      const filters: Record<string, string> = {}
      const b: any = {
        select: () => b,
        eq: (k: string, v: string) => { filters[k] = v; return b },
        then: (res: any, rej: any) => {
          expect(filters).toEqual({ family_id: FAM, role: 'kitchen' })
          return Promise.resolve({ data: state.members.map((user_id) => ({ user_id })), error: null }).then(res, rej)
        },
      }
      return b
    },
    auth: {
      admin: {
        async deleteUser(id: string) {
          state.deleted.push(id)
          state.users = state.users.filter((u) => u !== id)
          state.members = state.members.filter((u) => u !== id) // cascade
          return { error: null }
        },
        async createUser(attrs: any) {
          state.created.push(attrs)
          if (opts.createError) return { data: { user: null }, error: { message: 'boom' } }
          const id = `new-${++n}`
          state.users.push(id)
          return { data: { user: { id } }, error: null }
        },
      },
    },
    async rpc(fn: string, args: any) {
      state.rpcCalls.push({ fn, args })
      if (opts.rpcError) return { error: { message: 'rpc failed' } }
      state.members.push(args.kitchen_user)
      return { error: null }
    },
  }
  return { client, state }
}

describe('kitchenEmail / randomPassword', () => {
  test('kitchenEmail uses the synthetic domain', () => {
    expect(kitchenEmail(FAM)).toBe(`kitchen-${FAM}@kitchen.chorestars.invalid`)
  })
  test('randomPassword is long, URL-safe and unique', () => {
    const a = randomPassword()
    const b = randomPassword()
    expect(a.length).toBeGreaterThanOrEqual(40)
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(a).not.toBe(b)
  })
})

describe('replaceKitchen', () => {
  test('create-kitchen replaces an existing kitchen account', async () => {
    const { client, state } = fakeClient(['old-1'])
    const out = await replaceKitchen(client, FAM, 'es')
    expect(state.deleted).toEqual(['old-1'])
    expect(state.users).toEqual(['new-1'])
    expect(state.members).toEqual(['new-1'])
    expect(out.email).toBe(kitchenEmail(FAM))
    expect(out.password).toBe(state.created[0].password)
    expect(state.created[0]).toMatchObject({ email: out.email, email_confirm: true })
    expect(state.rpcCalls).toEqual([{ fn: 'add_kitchen_member', args: { kitchen_user: 'new-1', family: FAM, lang: 'es' } }])
  })

  test('creates one when none exists, without deleting anything', async () => {
    const { client, state } = fakeClient([])
    await replaceKitchen(client, FAM, 'en')
    expect(state.deleted).toEqual([])
    expect(state.users).toEqual(['new-1'])
  })

  test('deletes the new user if adding the member fails', async () => {
    const { client, state } = fakeClient([], { rpcError: true })
    await expect(replaceKitchen(client, FAM, 'en')).rejects.toThrow('create_failed')
    expect(state.deleted).toEqual(['new-1'])
    expect(state.users).toEqual([])
  })

  test('throws create_failed when the auth user cannot be created', async () => {
    const { client, state } = fakeClient([], { createError: true })
    await expect(replaceKitchen(client, FAM, 'en')).rejects.toThrow('create_failed')
    expect(state.rpcCalls).toEqual([])
  })
})

describe('removeKitchen', () => {
  test('removes every kitchen user and reports true', async () => {
    const { client, state } = fakeClient(['a', 'b'])
    expect(await removeKitchen(client, FAM)).toBe(true)
    expect(state.deleted).toEqual(['a', 'b'])
  })
  test('reports false when there is none', async () => {
    const { client } = fakeClient([])
    expect(await removeKitchen(client, FAM)).toBe(false)
  })
})
