import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { ThemeProvider, ThemePicker, THEMES, DEFAULT_THEME, initialTheme } from './index.jsx'

afterEach(() => { delete document.documentElement.dataset.theme })

test('there are six themes and the default is niners', () => {
  expect(THEMES.map((t) => t.id)).toEqual(['niners', 'chivas', 'ironman', 'spiderman', 'thor', 'classic'])
  expect(DEFAULT_THEME).toBe('niners')
})

test('a signed-in person gets their saved theme on the page', () => {
  render(<ThemeProvider me={{ theme: 'spiderman' }}><p>hi</p></ThemeProvider>)
  expect(document.documentElement.dataset.theme).toBe('spiderman')
})

test('before sign-in the theme comes from this phone, else the default', () => {
  expect(initialTheme('thor')).toBe('thor')
  expect(initialTheme('nonsense')).toBe('niners')
  expect(initialTheme(null)).toBe('niners')
})

test('picking a theme switches the page and saves it for the signed-in person', async () => {
  const save = vi.fn(async () => {})
  render(<ThemeProvider me={{ theme: 'niners' }} saveTheme={save}><ThemePicker /></ThemeProvider>)
  expect(screen.getByRole('button', { name: /49ers/i })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: /iron man/i }))
  expect(document.documentElement.dataset.theme).toBe('ironman')
  expect(save).toHaveBeenCalledWith('ironman')
  await waitFor(() => expect(screen.getByRole('button', { name: /iron man/i })).toHaveAttribute('aria-pressed', 'true'))
})

test('a picker can be used for someone else (the kitchen screen) without changing this page', async () => {
  const onPick = vi.fn()
  render(<ThemeProvider me={{ theme: 'niners' }}><ThemePicker value="classic" onPick={onPick} /></ThemeProvider>)
  await userEvent.click(screen.getByRole('button', { name: /thor/i }))
  expect(onPick).toHaveBeenCalledWith('thor')
  expect(document.documentElement.dataset.theme).toBe('niners')
})

test("a parent picks the kitchen screen's theme from its setup card", async () => {
  const api = await import('../api/index.js')
  const { renderAs, PAT } = await import('../test-utils.jsx')
  const { default: KitchenSetup } = await import('../parent/KitchenSetup.jsx')
  vi.spyOn(api, 'getKitchenStatus').mockResolvedValue({ user_id: 'k1', created_at: '2026-12-01T00:00:00Z', theme: 'niners' })
  const set = vi.spyOn(api, 'setKitchenTheme').mockResolvedValue(null)
  renderAs(PAT, <KitchenSetup />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /spider-man/i }))
  expect(set).toHaveBeenCalledWith('k1', 'spiderman')
  expect(screen.getByRole('button', { name: /spider-man/i })).toHaveAttribute('aria-pressed', 'true')
})
