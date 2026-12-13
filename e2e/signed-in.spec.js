// Signed-in screens in a real browser with the real Supabase client; Supabase's HTTP API is faked.
// Guards against crashes that only happen with the real libraries (e.g. realtime channel reuse → blank page).
import { test, expect } from '@playwright/test'

const REF = 'jwjckgwfhpslrhxfrubw'
const FAMILY = { name: 'The Test Family', timezone: 'America/Los_Angeles', cents_per_star: 10 }

function fakeSupabase(page, me) {
  page.on('pageerror', (e) => { throw e })
  return page.route(`https://${REF}.supabase.co/**`, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname.startsWith('/auth/v1/user')) return json({ id: me.user_id, aud: 'authenticated', role: 'authenticated' })
    if (url.pathname === '/rest/v1/members') {
      const row = { user_id: me.user_id, family_id: 'f1', role: me.role, display_name: me.display_name, avatar: null, families: FAMILY }
      return (req.headers()['accept'] ?? '').includes('vnd.pgrst.object') ? json(row) : json([row])
    }
    if (url.pathname === '/rest/v1/rpc/list_members') return json([{ user_id: me.user_id, role: me.role, display_name: me.display_name, avatar: null, username: null }])
    if (url.pathname.startsWith('/rest/v1/rpc/')) return json(null)
    if (url.pathname.startsWith('/rest/v1/')) return json([])
    return route.fulfill({ status: 404, body: '' })
  })
}

async function signIn(page, me) {
  await page.goto('./')
  await page.evaluate(([key, uid]) => {
    const now = Math.floor(Date.now() / 1000)
    localStorage.setItem(key, JSON.stringify({
      access_token: 'fake', refresh_token: 'fake', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600,
      user: { id: uid, aud: 'authenticated', role: 'authenticated', email: 'x@example.com' },
    }))
  }, [`sb-${REF}-auth-token`, me.user_id])
  await page.goto('./')
}

test('a signed-in parent sees the approvals screen, not a blank page', async ({ page }) => {
  const me = { user_id: '00000000-0000-0000-0000-0000000000aa', role: 'parent', display_name: 'Dad' }
  await fakeSupabase(page, me)
  await signIn(page, me)
  await expect(page.getByRole('heading', { name: /The Test Family/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Photos to check' })).toBeVisible()
  await page.getByRole('link', { name: /progress/i }).click()
  await page.getByRole('link', { name: /chores/i }).click()
  await expect(page.getByRole('button', { name: /add a chore/i })).toBeVisible()
})

test('a signed-in kid sees their chores screen, not a blank page', async ({ page }) => {
  const me = { user_id: '00000000-0000-0000-0000-0000000000bb', role: 'kid', display_name: 'Maya' }
  await fakeSupabase(page, me)
  await signIn(page, me)
  await expect(page.getByRole('heading', { name: 'Hi Maya!' })).toBeVisible()
  await expect(page.getByText(/No chores today/)).toBeVisible()
})

test('the add-chore form fits a phone screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const me = { user_id: '00000000-0000-0000-0000-0000000000aa', role: 'parent', display_name: 'Dad' }
  await fakeSupabase(page, me)
  await signIn(page, me)
  await page.getByRole('link', { name: /^chores$/i }).click()
  await page.getByRole('button', { name: /add a chore/i }).click()
  await expect(page.getByLabel('Time (optional)')).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
