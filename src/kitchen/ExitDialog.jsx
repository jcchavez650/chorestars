import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { useT } from '../i18n/index.jsx'

/** Leaving kitchen mode takes a parent's sign-in; then the kitchen account is deleted. */
export default function ExitDialog({ onClose }) {
  const { t } = useT()
  const { refresh } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.signInParent(email, password)
      await api.removeKitchen()
      await refresh()
      navigate('/parent', { replace: true })
    } catch (err) {
      setError(err.message === 'invalid_login' ? t('parentLogin.wrong') : friendly(err, t))
      setBusy(false)
    }
  }

  return (
    <div className="k-exit-backdrop">
      <div className="k-exit" role="dialog" aria-modal="true" aria-labelledby="k-exit-title">
        <h2 id="k-exit-title">{t('kitchen.exitTitle')}</h2>
        <p className="k-exit-help">{t('kitchen.exitHelp')}</p>
        <form onSubmit={submit}>
          <label>{t('parentLogin.email')}
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <label>{t('parentLogin.password')}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <p className="k-exit-error" role="alert">{error}</p>}
          <div className="k-exit-actions">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
            <button className="btn primary" disabled={busy}>{t('kitchen.exitConfirm')}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
