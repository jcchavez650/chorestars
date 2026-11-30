import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'
import { localToday } from '../lib/time.js'
import InstanceActions from './InstanceActions.jsx'

function Photo({ path }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let live = true
    if (path) api.photoUrl(path).then((u) => live && setUrl(u)).catch(() => {})
    return () => { live = false }
  }, [path])
  if (!path) return null
  return url ? <img className="photo" src={url} alt="Proof photo" /> : <div className="photo" aria-hidden="true" style={{ height: 200 }} />
}

function SubmissionCard({ s, name, onDecided }) {
  const [sendingBack, setSendingBack] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ci = s.chore_instances ?? {}

  async function decide(approve) {
    setBusy(true)
    setError('')
    try {
      await api.decideSubmission(s.id, approve, approve ? null : note.trim())
      onDecided()
    } catch (err) {
      setError(friendly(err))
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <div className="row">
          <span className="emoji" aria-hidden="true">{ci.emoji}</span>
          <div>
            <div className="title">{ci.title}</div>
            <div className="small muted">{name} · <span className="stars">{ci.stars}⭐</span></div>
          </div>
        </div>
      </div>
      <Photo path={s.photo_path} />
      {error && <p className="error" role="alert">{error}</p>}
      {sendingBack ? (
        <>
          <label>What needs fixing?
            <input value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </label>
          <div className="row">
            <button className="btn small danger" disabled={busy || !note.trim()} onClick={() => decide(false)}>Send it back</button>
            <button className="btn small" onClick={() => setSendingBack(false)}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="grid2">
          <button className="btn ok" disabled={busy} onClick={() => decide(true)}>Approve</button>
          <button className="btn" disabled={busy} onClick={() => setSendingBack(true)}>Send back</button>
        </div>
      )}
    </div>
  )
}

export default function Approvals() {
  const { me } = useAuth()
  const today = localToday(me.family.timezone)
  const [subs, setSubs] = useState(null)
  const [requests, setRequests] = useState([])
  const [balances, setBalances] = useState({})
  const [members, setMembers] = useState([])
  const [todayList, setTodayList] = useState([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      await api.ensureInstances(me.family_id, today)
      const [s, r, b, m, t] = await Promise.all([
        api.listPendingSubmissions(),
        api.listRedemptions({ status: 'pending' }),
        api.getBalances(),
        api.listMembers(),
        api.listInstances(today, today),
      ])
      setSubs(s ?? [])
      setRequests(r ?? [])
      setBalances(b ?? {})
      setMembers(m ?? [])
      setTodayList(t ?? [])
      setError('')
    } catch (err) {
      setError(friendly(err))
      setSubs((cur) => cur ?? [])
    }
  }, [me.family_id, today])

  useEffect(() => {
    load()
    const off = api.subscribeFamily(me.family_id, () => load())
    return () => off?.()
  }, [load, me.family_id])

  const kids = members.filter((m) => m.role === 'kid')
  const nameOf = (id) => members.find((m) => m.user_id === id)?.display_name ?? 'Someone'

  async function act(fn) {
    setError('')
    try {
      await fn()
      await load()
    } catch (err) {
      setError(friendly(err))
    }
  }

  const owed = kids.filter((k) => (balances[k.user_id]?.owedCents ?? 0) > 0)

  return (
    <div className="stack">
      {error && <p className="error" role="alert">{error}</p>}

      <h2>Photos to check</h2>
      {subs === null && <p className="muted">Loading…</p>}
      {subs?.length === 0 && <p className="muted">All caught up. ✨</p>}
      {subs?.map((s) => <SubmissionCard key={s.id} s={s} name={nameOf(s.kid_id)} onDecided={load} />)}

      {requests.length > 0 && <h2>Requests</h2>}
      {requests.map((r) => (
        <div key={r.id} className="card stack">
          <div className="row spread">
            <div>
              <div className="title">{r.kind === 'cash' ? `Cash out ${formatCents(r.cents)}` : r.title}</div>
              <div className="small muted">{nameOf(r.kid_id)} · <span className="stars">{r.stars}⭐</span></div>
            </div>
          </div>
          <div className="grid2">
            <button className="btn ok" onClick={() => act(() => api.decideRedemption(r.id, true))}>Approve</button>
            <button className="btn" onClick={() => act(() => api.decideRedemption(r.id, false))}>Decline</button>
          </div>
        </div>
      ))}

      {owed.length > 0 && <h2>Money owed</h2>}
      {owed.map((k) => {
        const cents = balances[k.user_id].owedCents
        return (
          <div key={k.user_id} className="card row spread">
            <span><b>{k.display_name}</b> is owed {formatCents(cents)}</span>
            <button className="btn small ok" onClick={() => {
              if (window.confirm(`Mark ${formatCents(cents)} as paid to ${k.display_name}?`)) act(() => api.markPaid(k.user_id))
            }}>
              Mark paid {formatCents(cents)}
            </button>
          </div>
        )
      })}

      <h2>Today's chores</h2>
      {todayList.length === 0 && <p className="muted">No chores today.</p>}
      {todayList.map((i) => (
        <div key={i.id} className="card stack">
          <div className="row spread">
            <span><span aria-hidden="true">{i.emoji}</span> <b>{i.title}</b> <span className="small muted">· {i.assignees.map(nameOf).join(', ')}</span></span>
            <span className="pill">{i.status === 'approved' && i.claimed_by ? `Done by ${nameOf(i.claimed_by)}` : i.status}</span>
          </div>
          <InstanceActions instance={i} kids={kids} onDone={load} />
        </div>
      ))}
    </div>
  )
}
