import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'
import { LanguageToggle, useT } from '../i18n/index.jsx'

export default function LoginKid() {
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()
  const { t } = useT()

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.signInKid(username.trim().toLowerCase(), pin)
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
      <h1 className="logo">{t('kidLogin.hi')}</h1>
      <form className="stack" onSubmit={submit}>
        <label>{t('kidLogin.username')}
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" required />
        </label>
        <label>{t('kidLogin.pin')}
          <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" autoComplete="current-password" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{t('kidLogin.go')}</button>
      </form>
      <Link to="/" className="small">{t('common.back')}</Link>
      <LanguageToggle />
    </main>
  )
}
