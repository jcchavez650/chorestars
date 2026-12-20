import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useAuth } from './AuthProvider.jsx'
import { useT } from '../i18n/index.jsx'
import { clearPendingInvite, readPendingInvite } from '../lib/pendingInvite.js'

export default function JoinFamily() {
  const params = useParams()
  const [code, setCode] = useState(params.code ?? readPendingInvite() ?? '')
  // The invite has brought her here once; don't keep redirecting if she'd rather do something else.
  useEffect(() => { clearPendingInvite() }, [])
  const [displayName, setDisplayName] = useState('')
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
      await api.acceptInvite(code.trim(), displayName)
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
      <h1>{t('join.title')}</h1>
      <form className="stack" onSubmit={submit}>
        <label>{t('join.code')}
          <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" required />
        </label>
        <label>{t('createFamily.yourName')}
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{t('join.submit')}</button>
      </form>
    </main>
  )
}
