import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'

export default function JoinFamily() {
  const params = useParams()
  const [code, setCode] = useState(params.code ?? '')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.acceptInvite(code.trim(), displayName)
      await refresh()
      navigate('/', { replace: true })
    } catch (err) {
      setError(friendly(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen center">
      <h1>Join a family</h1>
      <form className="stack" onSubmit={submit}>
        <label>Invite code
          <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" required />
        </label>
        <label>Your name
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>Join family</button>
      </form>
    </main>
  )
}
