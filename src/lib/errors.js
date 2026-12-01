// Turns error codes from the API into words a parent or kid understands.
import { translate } from '../i18n/index.jsx'

const englishT = (key, vars) => translate('en', key, vars)

/** t is the current language's translate function (from useT); defaults to English. */
export function friendly(err, t = englishT) {
  const code = err?.message ?? String(err)
  if (code.startsWith('already_taken:')) return t('err.alreadyTaken', { name: code.slice('already_taken:'.length) })
  const key = `err.${code}`
  const text = t(key)
  return text === key ? t('err.generic') : text
}
