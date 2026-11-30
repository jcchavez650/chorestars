import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'

export default function LoginParent() {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()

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
          setInfo('Check your email to confirm your account, then sign in.')
          setMode('signin')
          return
        }
      }
      await refresh()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message === 'invalid_login' ? 'Wrong email or password' : friendly(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <h2>{mode === 'signin' ? 'Parent sign in' : 'Create a parent account'}</h2>
      <form className="stack" onSubmit={submit}>
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label>Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="banner">{info}</p>}
        <button className="btn primary" disabled={busy}>{mode === 'signin' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button className="btn" type="button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
        {mode === 'signin' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
      <Link to="/" className="small">Back</Link>
    </main>
  )
}
