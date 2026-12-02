import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import en from './en.js'
import es from './es.js'

const DICTS = { en, es }
const STORAGE_KEY = 'chorestars.lang'
export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
]

/** Look up a phrase; falls back to English, then to the key. {name}-style placeholders are filled from vars. */
export function translate(lang, key, vars) {
  const text = DICTS[lang]?.[key] ?? en[key] ?? key
  return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text
}

/** A chore or reward's name in the given language: the Spanish name when set, else the name as typed. */
export function localName(item, lang) {
  return lang === 'es' && item?.title_es ? item.title_es : item?.title
}

export function initialLanguage({ saved, navLang }) {
  if (saved === 'en' || saved === 'es') return saved
  return (navLang ?? '').toLowerCase().startsWith('es') ? 'es' : 'en'
}

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function writeSaved(lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    /* private mode: the choice just isn't remembered on this phone */
  }
}

const englishT = (key, vars) => translate('en', key, vars)
const I18nContext = createContext({ lang: 'en', locale: 'en-US', t: englishT, name: (item) => localName(item, 'en'), setLanguage: () => {} })

/** me: the signed-in member (or null). saveLanguage(lang): persists a signed-in person's choice. */
export function I18nProvider({ me, saveLanguage, children }) {
  const [lang, setLang] = useState(() =>
    initialLanguage({ saved: readSaved(), navLang: typeof navigator === 'undefined' ? '' : navigator.language }))

  // A signed-in person's saved language wins.
  useEffect(() => {
    if (me?.language && me.language !== lang) setLang(me.language)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.language])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLanguage = useCallback(async (next) => {
    setLang(next)
    writeSaved(next)
    if (me && saveLanguage) await saveLanguage(next)
  }, [me, saveLanguage])

  const value = useMemo(() => ({
    lang,
    locale: lang === 'es' ? 'es-US' : 'en-US',
    t: (key, vars) => translate(lang, key, vars),
    name: (item) => localName(item, lang),
    setLanguage,
  }), [lang, setLanguage])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export const useT = () => useContext(I18nContext)

export function LanguageToggle() {
  const { lang, setLanguage } = useT()
  return (
    <div className="lang-toggle" role="group" aria-label="Language / Idioma">
      {LANGUAGES.map((l) => (
        <button key={l.code} type="button" className={lang === l.code ? 'toggle on' : 'toggle'} aria-pressed={lang === l.code}
          onClick={() => setLanguage(l.code)}>
          {l.label}
        </button>
      ))}
    </div>
  )
}
