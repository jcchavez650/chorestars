import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'
import { KidHistory } from '../kid/History.jsx'

function AddKid({ onDone, onCancel }) {
  const [f, setF] = useState({ display_name: '', username: '', pin: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.createKid({ display_name: f.display_name.trim(), username: f.username.trim().toLowerCase(), pin: f.pin })
      onDone(f)
    } catch (err) {
      setError(friendly(err))
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <label>Name
        <input value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} required />
      </label>
      <label>Username (what they type to log in)
        <input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoCapitalize="none" pattern="[A-Za-z0-9_]{3,20}" required />
      </label>
      <label>PIN (6+ digits)
        <input value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })} inputMode="numeric" pattern="\d{6,}" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy}>Create kid</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function KidCard({ kid, balance, onChanged }) {
  const [mode, setMode] = useState(null) // 'adjust' | 'pin' | 'history'
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const delta = Number.parseInt(amount, 10)
  const close = () => { setMode(null); setAmount(''); setNote(''); setPin(''); setError('') }

  async function run(fn, done) {
    setError('')
    try {
      await fn()
      setMsg(done)
      close()
      onChanged()
    } catch (err) {
      setError(friendly(err))
    }
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <div>
          <div className="title">{kid.display_name} <span className="small muted">@{kid.username}</span></div>
          <div className="small">
            <span className={balance?.stars < 0 ? 'negative' : 'stars'}>{balance?.stars ?? 0}⭐</span>
            {balance?.owedCents > 0 && <> · owed {formatCents(balance.owedCents)}</>}
          </div>
        </div>
      </div>
      {msg && <p className="small banner">{msg}</p>}
      {!mode && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn small" onClick={() => setMode('adjust')}>Adjust stars</button>
          <button className="btn small" onClick={() => setMode('pin')}>Reset PIN</button>
          <button className="btn small" onClick={() => setMode('history')}>History</button>
        </div>
      )}
      {mode === 'adjust' && (
        <div className="stack">
          <label>Amount (use − to take away)
            <input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>Reason
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Helped grandma" />
          </label>
          <div className="row">
            <button className="btn small primary" disabled={!Number.isInteger(delta) || delta === 0 || !note.trim()}
              onClick={() => run(() => api.adjustStars(kid.user_id, delta, note.trim()), 'Stars updated.')}>Save adjustment</button>
            <button className="btn small" onClick={close}>Cancel</button>
          </div>
        </div>
      )}
      {mode === 'pin' && (
        <div className="stack">
          <label>New PIN (6+ digits)
            <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" />
          </label>
          <div className="row">
            <button className="btn small primary" disabled={!/^\d{6,}$/.test(pin)}
              onClick={() => run(() => api.resetKidPin(kid.user_id, pin), 'PIN changed.')}>Save PIN</button>
            <button className="btn small" onClick={close}>Cancel</button>
          </div>
        </div>
      )}
      {mode === 'history' && (
        <>
          <KidHistory kidId={kid.user_id} balance={balance} />
          <button className="btn small" onClick={close}>Close</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

export default function ManageKids() {
  const [kids, setKids] = useState([])
  const [balances, setBalances] = useState({})
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const [m, b] = await Promise.all([api.listMembers(), api.getBalances()])
    setKids((m ?? []).filter((x) => x.role === 'kid'))
    setBalances(b ?? {})
  }, [])
  useEffect(() => { load().catch(() => {}) }, [load])

  return (
    <div className="stack">
      <div className="row spread">
        <h2>Kids</h2>
        {!adding && <button className="btn small primary" onClick={() => setAdding(true)}>Add a kid</button>}
      </div>
      {msg && <p className="banner">{msg}</p>}
      {adding && (
        <AddKid
          onCancel={() => setAdding(false)}
          onDone={(f) => {
            setAdding(false)
            setMsg(`${f.display_name} can now log in with username "${f.username.toLowerCase()}" and their PIN.`)
            load()
          }}
        />
      )}
      {kids.map((k) => <KidCard key={k.user_id} kid={k} balance={balances[k.user_id]} onChanged={load} />)}
    </div>
  )
}
