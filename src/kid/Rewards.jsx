import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'

export default function Rewards({ me, balance, onChanged }) {
  const [rewards, setRewards] = useState([])
  const [pending, setPending] = useState([])
  const [cashStars, setCashStars] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const available = balance?.available ?? 0
  const rate = me.family.cents_per_star

  const load = useCallback(async () => {
    const [r, p] = await Promise.all([api.listRewards(), api.listRedemptions({ status: 'pending' })])
    setRewards(r ?? [])
    setPending(p ?? [])
  }, [])

  useEffect(() => {
    load().catch((err) => setError(friendly(err)))
  }, [load])

  async function ask(fn) {
    setMsg('')
    setError('')
    try {
      await fn()
      setMsg('Sent! A parent will check it soon.')
      setCashStars('')
      await load()
      onChanged?.()
    } catch (err) {
      setError(friendly(err))
    }
  }

  const cash = Number.parseInt(cashStars, 10)
  const cashValid = Number.isInteger(cash) && cash > 0 && cash <= available

  return (
    <div className="stack">
      <p className="muted">You can spend <b className="stars">{available}⭐</b></p>
      {msg && <p className="banner">{msg}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <h2>Rewards</h2>
      {rewards.length === 0 && <p className="muted">No rewards yet. Ask a parent to add some!</p>}
      {rewards.map((r) => (
        <div key={r.id} className="card chore">
          <span className="emoji" aria-hidden="true">{r.emoji}</span>
          <div className="body">
            <div className="title">{r.title}</div>
            <div className="stars small">{r.stars}⭐</div>
          </div>
          <button className="btn small primary" aria-label={`Get ${r.title}`} disabled={r.stars > available}
            onClick={() => ask(() => api.requestRedemption('reward', r.id))}>
            Get it
          </button>
        </div>
      ))}

      <h2>Cash out</h2>
      <div className="card stack">
        <label>Stars to cash out
          <input type="number" inputMode="numeric" min="1" max={available} value={cashStars} onChange={(e) => setCashStars(e.target.value)} />
        </label>
        {Number.isInteger(cash) && cash > 0 && <p className="small muted">= {formatCents(cash * rate)}</p>}
        <button className="btn ok" disabled={!cashValid} onClick={() => ask(() => api.requestRedemption('cash', null, cash))}>
          Cash out
        </button>
      </div>

      {pending.length > 0 && (
        <>
          <h2>Waiting on a parent</h2>
          {pending.map((p) => (
            <div key={p.id} className="card row spread">
              <span>{p.title}{p.cents ? ` (${formatCents(p.cents)})` : ''}</span>
              <span className="pill warn">{p.stars}⭐</span>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
