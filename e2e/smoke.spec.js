// Runs anywhere: checks the built PWA loads under /chore-tracker/ with its manifest and sign-in screens.
import { test, expect } from '@playwright/test'

test('the app loads with its manifest and both sign-in screens', async ({ page, request }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /chorestars/i })).toBeVisible()
  const manifest = await (await request.get('manifest.webmanifest')).json()
  expect(manifest).toMatchObject({ name: 'ChoreStars', start_url: '/chore-tracker/', scope: '/chore-tracker/', display: 'standalone' })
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
