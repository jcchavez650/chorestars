import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'
import { KidHistory } from '../kid/History.jsx'
import { useT } from '../i18n/index.jsx'

function AddKid({ onDone, onCancel }) {
  const { t } = useT()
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
      setError(friendly(err, t))
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <label>{t('kids.name')}
        <input value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} required />
      </label>
      <label>{t('kids.username')}
        <input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoCapitalize="none" pattern="[A-Za-z0-9_]{3,20}" required />
      </label>
      <label>{t('kids.pin')}
        <input value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })} inputMode="numeric" pattern="\d{6,}" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy}>{t('kids.create')}</button>
        <button className="btn" type="button" onClick={onCancel}>{t('common.cancel')}</button>
      </div>
    </form>
  )
}

function KidCard({ kid, balance, onChanged }) {
  const { t } = useT()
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
      setError(friendly(err, t))
    }
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <div>
          <div className="title">{kid.display_name} <span className="small muted">@{kid.username}</span></div>
          <div className="small">
            <span className={balance?.stars < 0 ? 'negative' : 'stars'}>{balance?.stars ?? 0}⭐</span>
            {balance?.owedCents > 0 && <> · {t('kids.owed', { amount: formatCents(balance.owedCents) })}</>}
          </div>
        </div>
      </div>
      {msg && <p className="small banner">{msg}</p>}
      {!mode && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn small" onClick={() => setMode('adjust')}>{t('kids.adjust')}</button>
          <button className="btn small" onClick={() => setMode('pin')}>{t('kids.resetPin')}</button>
          <button className="btn small" onClick={() => setMode('history')}>{t('kids.history')}</button>
        </div>
      )}
      {mode === 'adjust' && (
        <div className="stack">
          <label>{t('kids.amount')}
            <input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>{t('kids.reason')}
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('kids.reasonPh')} />
          </label>
          <div className="row">
            <button className="btn small primary" disabled={!Number.isInteger(delta) || delta === 0 || !note.trim()}
              onClick={() => run(() => api.adjustStars(kid.user_id, delta, note.trim()), t('kids.starsUpdated'))}>{t('kids.saveAdjust')}</button>
            <button className="btn small" onClick={close}>{t('common.cancel')}</button>
          </div>
        </div>
      )}
      {mode === 'pin' && (
        <div className="stack">
          <label>{t('kids.newPin')}
            <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" />
          </label>
          <div className="row">
            <button className="btn small primary" disabled={!/^\d{6,}$/.test(pin)}
              onClick={() => run(() => api.resetKidPin(kid.user_id, pin), t('kids.pinChanged'))}>{t('kids.savePin')}</button>
            <button className="btn small" onClick={close}>{t('common.cancel')}</button>
          </div>
        </div>
      )}
      {mode === 'history' && (
        <>
          <KidHistory kidId={kid.user_id} balance={balance} />
          <button className="btn small" onClick={close}>{t('common.close')}</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

export default function ManageKids() {
  const { t } = useT()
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
        <h2>{t('kids.title')}</h2>
        {!adding && <button className="btn small primary" onClick={() => setAdding(true)}>{t('kids.add')}</button>}
      </div>
      {msg && <p className="banner">{msg}</p>}
      {adding && (
        <AddKid
          onCancel={() => setAdding(false)}
          onDone={(f) => {
            setAdding(false)
            setMsg(t('kids.canLogIn', { name: f.display_name, username: f.username.toLowerCase() }))
            load()
          }}
        />
      )}
      {kids.map((k) => <KidCard key={k.user_id} kid={k} balance={balances[k.user_id]} onChanged={load} />)}
    </div>
  )
}
