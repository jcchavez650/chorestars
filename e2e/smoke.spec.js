// Runs anywhere: checks the built PWA loads under /chorestars/ with its manifest and sign-in screens.
import { test, expect } from '@playwright/test'

test('the app loads with its manifest and both sign-in screens', async ({ page, request }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /chorestars/i })).toBeVisible()
  const manifest = await (await request.get('manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'ChoreStars', start_url: '/chorestars/', scope: '/chorestars/', display: 'standalone' })
  await page.getByRole('link', { name: /i'm a kid/i }).click()
  await expect(page.getByLabel('Username')).toBeVisible()
  await expect(page.getByLabel('PIN')).toBeVisible()
  await page.goto('./#/login')
  await expect(page.getByRole('heading', { name: /parent sign in/i })).toBeVisible()
})

test('the layout fits a phone screen without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('./')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('the kitchen screen route exists and sends a signed-out visitor to the welcome screen', async ({ page }) => {
  await page.goto('./#/kitchen')
  await expect(page.getByRole('heading', { name: /chorestars/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /i'm a kid/i })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Exit' })).toHaveCount(0)
})
