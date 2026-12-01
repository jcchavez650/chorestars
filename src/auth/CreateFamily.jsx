import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'
import { useT } from '../i18n/index.jsx'

export default function CreateFamily() {
  const [code, setCode] = useState('')
  const [familyName, setFamilyName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()
  const { t } = useT()
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.createFamily(code.trim(), familyName, displayName, tz)
      await refresh()
      navigate('/', { replace: true })
    } catch (err) {
      setError(friendly(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen center">
      <h1>{t('createFamily.title')}</h1>
      <p className="muted">{t('createFamily.needCode')}</p>
      <form className="stack" onSubmit={submit}>
        <label>{t('createFamily.code')}
          <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" required />
        </label>
        <label>{t('createFamily.name')}
          <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder={t('createFamily.namePh')} required />
        </label>
        <label>{t('createFamily.yourName')}
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t('createFamily.yourNamePh')} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{t('createFamily.submit')}</button>
      </form>
    </main>
  )
}
