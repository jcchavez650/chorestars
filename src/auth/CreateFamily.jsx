import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'

export default function CreateFamily() {
  const [code, setCode] = useState('')
  const [familyName, setFamilyName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { refresh } = useAuth()
  const navigate = useNavigate()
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
      setError(friendly(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen center">
      <h1>Start a family</h1>
      <p className="muted">You need a family code to start a new family.</p>
      <form className="stack" onSubmit={submit}>
        <label>Family code
          <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" required />
        </label>
        <label>Family name
          <input value={familyName} onChange={(e) => setFamilyName(e.target.value)} placeholder="The Chavez family" required />
        </label>
        <label>Your name
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Mom, Dad, JC…" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>Create family</button>
      </form>
    </main>
  )
}
