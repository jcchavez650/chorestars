import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'
import { LanguageToggle, useT } from '../i18n/index.jsx'
import { readPendingInvite } from '../lib/pendingInvite.js'

export default function LoginParent() {
  const invited = Boolean(readPendingInvite())
  // Someone opening an invite link is usually new, so start on account creation.
  const [mode, setMode] = useState(invited ? 'signup' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()
  const { t } = useT()

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setInfo('')
    try {
      if (mode === 'signin') {
        await api.signInParent(email, password)
      } else {
        const { needsConfirmation } = await api.signUpParent(email, password)
        if (needsConfirmation) {
          setInfo(t('parentLogin.checkEmail'))
          setMode('signin')
          return
        }
      }
      await refresh()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message === 'invalid_login' ? t('parentLogin.wrong') : friendly(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <h2>{mode === 'signin' ? t('parentLogin.titleSignIn') : t('parentLogin.titleSignUp')}</h2>
      {invited && <p className="banner">{t('invite.signInToJoin')}</p>}
      <form className="stack" onSubmit={submit}>
        <label>{t('parentLogin.email')}
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label>{t('parentLogin.password')}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="banner">{info}</p>}
        <button className="btn primary" disabled={busy}>{mode === 'signin' ? t('parentLogin.signIn') : t('parentLogin.createAccount')}</button>
      </form>
      <button className="btn" type="button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
        {mode === 'signin' ? t('parentLogin.toSignUp') : t('parentLogin.toSignIn')}
      </button>
      <Link to="/" className="small">{t('common.back')}</Link>
      <LanguageToggle />
    </main>
  )
}
