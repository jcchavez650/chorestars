// Full flow against a real Supabase stack. Needs:
//   npx supabase start && npx supabase db reset   (seed.sql adds family code LOCALDEV)
//   npx supabase functions serve                  (create-kid)
//   E2E_SUPABASE=1 and a build pointed at the local stack (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
import { test, expect } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const photo = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'bed.jpg')

test.skip(!process.env.E2E_SUPABASE, 'needs a local Supabase stack (set E2E_SUPABASE=1)')

test('parent sets up, kid sends a photo, parent approves, kid gets stars', async ({ browser }) => {
  const stamp = Date.now()
  const parent = await (await browser.newContext()).newPage()
  await parent.goto('./#/login')
  await parent.getByRole('button', { name: /create an account/i }).click()
  await parent.getByLabel('Email').fill(`parent${stamp}@example.com`)
  await parent.getByLabel('Password').fill('test-password-1')
  await parent.getByRole('button', { name: /create account/i }).click()
  await parent.getByRole('link', { name: /start a new family/i }).click()
  await parent.getByLabel('Family code').fill('LOCALDEV')
  await parent.getByLabel('Family name').fill('Test family')
  await parent.getByLabel('Your name').fill('Pat')
  await parent.getByRole('button', { name: /create family/i }).click()

  await parent.getByRole('link', { name: /family/i }).click()
  await parent.getByRole('button', { name: /add a kid/i }).click()
  await parent.getByLabel('Name', { exact: true }).fill('Maya')
  await parent.getByLabel(/username/i).fill(`maya${stamp % 100000}`)
  await parent.getByLabel(/pin/i).fill('123456')
  await parent.getByRole('button', { name: /create kid/i }).click()
  await expect(parent.getByText(/can now log in/)).toBeVisible()

  await parent.getByRole('link', { name: /chores/i }).click()
  await parent.getByRole('button', { name: /add a chore/i }).click()
  await parent.getByLabel('Chore name').fill('Make bed')
  await parent.getByLabel('Stars').fill('2')
  await parent.getByLabel('Maya').check()
  await parent.getByRole('button', { name: /save chore/i }).click()
  await expect(parent.getByText('Make bed')).toBeVisible()

  const kid = await (await browser.newContext()).newPage()
  await kid.goto('./#/kid-login')
  await kid.getByLabel('Username').fill(`maya${stamp % 100000}`)
  await kid.getByLabel('PIN').fill('123456')
  await kid.getByRole('button', { name: /let's go/i }).click()
  await kid.getByLabel('Send photo for Make bed').setInputFiles(photo)
  await expect(kid.getByText('Waiting on parent')).toBeVisible()

  await parent.getByRole('link', { name: /approvals/i }).click()
  await parent.getByRole('button', { name: 'Approve' }).first().click()

  await kid.reload()
  await expect(kid.getByLabel('2 stars')).toBeVisible()
})
