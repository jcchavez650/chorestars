import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { translate, LanguageToggle, I18nProvider, useT, initialLanguage } from './index.jsx'
import en from './en.js'
import es from './es.js'

test('every English phrase has a Spanish version, and no extras', () => {
  expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort())
  for (const [k, v] of Object.entries(es)) expect(v, k).toBeTruthy()
})

test('placeholders are kept in Spanish', () => {
  for (const [k, v] of Object.entries(en)) {
    const vars = (v.match(/\{\w+\}/g) ?? []).sort()
    expect((es[k].match(/\{\w+\}/g) ?? []).sort(), k).toEqual(vars)
  }
})

test('translate fills in values and falls back to English, then to the key', () => {
  expect(translate('es', 'kid.hi', { name: 'Samir' })).toBe('¡Hola Samir!')
  expect(translate('en', 'kid.hi', { name: 'Samir' })).toBe('Hi Samir!')
  expect(translate('xx', 'kid.hi', { name: 'Samir' })).toBe('Hi Samir!')
  expect(translate('es', 'no.such.key')).toBe('no.such.key')
})

test('before sign-in the language comes from the saved choice, then the phone language', () => {
  expect(initialLanguage({ saved: 'es', navLang: 'en-US' })).toBe('es')
  expect(initialLanguage({ saved: null, navLang: 'es-MX' })).toBe('es')
  expect(initialLanguage({ saved: null, navLang: 'en-US' })).toBe('en')
})

function Probe() {
  const { t } = useT()
  return <p>{t('nav.rewards')}</p>
}

test('the toggle switches the language and saves it for a signed-in person', async () => {
  const save = vi.fn(async () => {})
  render(<I18nProvider me={{ language: 'en' }} saveLanguage={save}><LanguageToggle /><Probe /></I18nProvider>)
  expect(screen.getByText('Rewards')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Español' }))
  expect(screen.getByText('Premios')).toBeInTheDocument()
  expect(save).toHaveBeenCalledWith('es')
})
