import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useT } from '../i18n/index.jsx'

// Color themes. Colors, patterns and lettering only: no team logos or character art.
// The look of each theme lives in styles.css under [data-theme="<id>"].
export const THEMES = [
  { id: 'niners', label: '49ers', swatch: ['#aa0000', '#b3995d', '#111111'] },
  { id: 'chivas', label: 'Chivas', swatch: ['#c8102e', '#ffffff', '#0b2d6b'] },
  { id: 'ironman', label: 'Iron Man', swatch: ['#b11313', '#e0b13a', '#3fd4ff'] },
  { id: 'spiderman', label: 'Spider-Man', swatch: ['#c4141d', '#1d4fb8', '#0b0b0b'] },
  { id: 'thor', label: 'Thor', swatch: ['#3a4654', '#2f67c9', '#f2c230'] },
  { id: 'classic', labelKey: 'theme.classic', swatch: ['#5b3fd6', '#ffb800', '#ffffff'] },
]
export const DEFAULT_THEME = 'niners'
const IDS = new Set(THEMES.map((t) => t.id))
const STORAGE_KEY = 'chorestars.theme'

export const initialTheme = (saved) => (IDS.has(saved) ? saved : DEFAULT_THEME)

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function writeSaved(theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    /* private mode: the choice just isn't remembered on this phone */
  }
}

const ThemeContext = createContext({ theme: DEFAULT_THEME, setTheme: () => {} })

/** me: the signed-in member (or null). saveTheme(theme): persists a signed-in person's choice. */
export function ThemeProvider({ me, saveTheme, children }) {
  const [theme, setThemeState] = useState(() => initialTheme(me?.theme ?? readSaved()))

  // A signed-in person's saved theme wins.
  useEffect(() => {
    if (me?.theme && IDS.has(me.theme)) setThemeState(me.theme)
  }, [me?.theme])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const color = getComputedStyle(document.documentElement).getPropertyValue('--header-solid').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color || '#aa0000')
  }, [theme])

  const setTheme = useCallback(async (next) => {
    if (!IDS.has(next)) return
    setThemeState(next)
    writeSaved(next)
    if (me && saveTheme) await saveTheme(next)
  }, [me, saveTheme])

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)

/**
 * Theme swatches. By default it changes the signed-in person's own theme; pass value + onPick
 * to choose for someone else (the kitchen screen) without changing this page.
 */
export function ThemePicker({ value, onPick }) {
  const { t } = useT()
  const own = useTheme()
  const current = value ?? own.theme
  const pick = onPick ?? own.setTheme
  return (
    <div className="theme-picker" role="group" aria-label={t('theme.title')}>
      {THEMES.map((th) => (
        <button key={th.id} type="button" className={current === th.id ? 'theme-option on' : 'theme-option'}
          aria-pressed={current === th.id} onClick={() => pick(th.id)}>
          <span className="theme-swatch" aria-hidden="true">
            {th.swatch.map((c) => <span key={c} style={{ background: c }} />)}
          </span>
          <span>{th.labelKey ? t(th.labelKey) : th.label}</span>
        </button>
      ))}
    </div>
  )
}
