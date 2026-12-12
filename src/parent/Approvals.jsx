import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'
import { localToday } from '../lib/time.js'
import DayChores from './DayChores.jsx'
import { useT } from '../i18n/index.jsx'

function Photo({ path }) {
  const { t } = useT()
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let live = true
    if (path) api.photoUrl(path).then((u) => live && setUrl(u)).catch(() => {})
    return () => { live = false }
  }, [path])
  if (!path) return null
  return url ? <img className="photo" src={url} alt={t('approvals.proofPhoto')} /> : <div className="photo" aria-hidden="true" style={{ height: 200 }} />
}

function SharedPhotoCard({ photo, by, onDecide }) {
  const { t } = useT()
  const [busy, setBusy] = useState(false)
  async function decide(approve) {
    setBusy(true)
    await onDecide(photo.id, approve)
    setBusy(false)
  }
  return (
    <div className="card stack">
      <div className="small muted">{t('approvals.sharedBy', { name: by })}</div>
      {photo.url
        ? <img className="photo" src={photo.url} alt={t('approvals.sharedPhoto')} />
        : <div className="photo" aria-hidden="true" style={{ height: 200 }} />}
      <div className="grid2">
        <button className="btn ok" disabled={busy} onClick={() => decide(true)}>{t('approvals.approve')}</button>
        <button className="btn" disabled={busy} onClick={() => decide(false)}>{t('approvals.decline')}</button>
      </div>
    </div>
  )
}

function SubmissionCard({ s, name: kidName, onDecided }) {
  const { t, name } = useT()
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
      setError(friendly(err, t))
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <div className="row">
          <span className="emoji" aria-hidden="true">{ci.emoji}</span>
          <div>
            <div className="title">{name(ci)}</div>
            <div className="small muted">{kidName} · <span className="stars">{ci.stars}⭐</span></div>
          </div>
        </div>
      </div>
      <Photo path={s.photo_path} />
      {error && <p className="error" role="alert">{error}</p>}
      {sendingBack ? (
        <>
          <label>{t('approvals.whatToFix')}
            <input value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </label>
          <div className="row">
            <button className="btn small danger" disabled={busy || !note.trim()} onClick={() => decide(false)}>{t('approvals.sendItBack')}</button>
            <button className="btn small" onClick={() => setSendingBack(false)}>{t('common.cancel')}</button>
          </div>
        </>
      ) : (
        <div className="grid2">
          <button className="btn ok" disabled={busy} onClick={() => decide(true)}>{t('approvals.approve')}</button>
          <button className="btn" disabled={busy} onClick={() => setSendingBack(true)}>{t('approvals.sendBack')}</button>
        </div>
      )}
    </div>
  )
}

export default function Approvals() {
  const { me } = useAuth()
  const { t, name } = useT()
  const today = localToday(me.family.timezone)
  const [subs, setSubs] = useState(null)
  const [requests, setRequests] = useState([])
  const [sharedPhotos, setSharedPhotos] = useState([])
  const [balances, setBalances] = useState({})
  const [members, setMembers] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      await api.ensureInstances(me.family_id, today)
      const [s, r, b, m, sp] = await Promise.all([
        api.listPendingSubmissions(),
        api.listRedemptions({ status: 'pending' }),
        api.getBalances(),
        api.listMembers(),
        Promise.resolve(api.listPendingPhotos()).catch(() => []), // a failing photo query must not hide chores or redemptions
      ])
      setSubs(s ?? [])
      setRequests(r ?? [])
      setBalances(b ?? {})
      setMembers(m ?? [])
      setSharedPhotos(sp ?? [])
      setRefreshKey((k) => k + 1)
      setError('')
    } catch (err) {
      setError(friendly(err, t))
      setSubs((cur) => cur ?? [])
    }
  }, [me.family_id, today])

  useEffect(() => {
    load()
    const off = api.subscribeFamily(me.family_id, () => load())
    return () => off?.()
  }, [load, me.family_id])

  const kids = members.filter((m) => m.role === 'kid')
  const nameOf = (id) => members.find((m) => m.user_id === id)?.display_name ?? t('approvals.someone')

  async function act(fn) {
    setError('')
    try {
      await fn()
      await load()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  const owed = kids.filter((k) => (balances[k.user_id]?.owedCents ?? 0) > 0)

  return (
    <div className="stack">
      {error && <p className="error" role="alert">{error}</p>}

      <h2>{t('approvals.photos')}</h2>
      {subs === null && <p className="muted">{t('common.loading')}</p>}
      {subs?.length === 0 && <p className="muted">{t('approvals.caughtUp')}</p>}
      {subs?.map((s) => <SubmissionCard key={s.id} s={s} name={nameOf(s.kid_id)} onDecided={load} />)}

      {sharedPhotos.length > 0 && <h2>{t('approvals.kitchenPhotos')}</h2>}
      {sharedPhotos.map((p) => <SharedPhotoCard key={p.id} photo={p} by={nameOf(p.uploaded_by)} onDecide={(id, approve) => act(() => api.decidePhoto(id, approve))} />)}

      {requests.length > 0 && <h2>{t('approvals.requests')}</h2>}
      {requests.map((r) => (
        <div key={r.id} className="card stack">
          <div className="row spread">
            <div>
              <div className="title">{r.kind === 'cash' ? t('approvals.cashOutAmount', { amount: formatCents(r.cents) }) : name(r)}</div>
              <div className="small muted">{nameOf(r.kid_id)} · <span className="stars">{r.stars}⭐</span></div>
            </div>
          </div>
          <div className="grid2">
            <button className="btn ok" onClick={() => act(() => api.decideRedemption(r.id, true))}>{t('approvals.approve')}</button>
            <button className="btn" onClick={() => act(() => api.decideRedemption(r.id, false))}>{t('approvals.decline')}</button>
          </div>
        </div>
      ))}

      {owed.length > 0 && <h2>{t('approvals.moneyOwed')}</h2>}
      {owed.map((k) => {
        const cents = balances[k.user_id].owedCents
        return (
          <div key={k.user_id} className="card row spread">
            <span>{t('approvals.isOwed', { name: k.display_name, amount: formatCents(cents) })}</span>
            <button className="btn small ok" onClick={() => {
              if (window.confirm(t('approvals.confirmPaid', { amount: formatCents(cents), name: k.display_name }))) act(() => api.markPaid(k.user_id))
            }}>
              {t('approvals.markPaid', { amount: formatCents(cents) })}
            </button>
          </div>
        )
      })}

      <h2>{t('approvals.choresByDay')}</h2>
      <DayChores today={today} kids={kids} nameOf={nameOf} refreshKey={refreshKey} onChanged={load} />
    </div>
  )
}
