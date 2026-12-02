import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'
import { useT } from '../i18n/index.jsx'

export default function Rewards({ me, balance, onChanged }) {
  const { t, name } = useT()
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
    load().catch((err) => setError(friendly(err, t)))
  }, [load])

  async function ask(fn) {
    setMsg('')
    setError('')
    try {
      await fn()
      setMsg(t('rewards.sent'))
      setCashStars('')
      await load()
      onChanged?.()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  const cash = Number.parseInt(cashStars, 10)
  const cashValid = Number.isInteger(cash) && cash > 0 && cash <= available

  return (
    <div className="stack">
      <p className="muted">{t('rewards.canSpend')} <b className="stars">{available}⭐</b></p>
      {msg && <p className="banner">{msg}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <h2>{t('nav.rewards')}</h2>
      {rewards.length === 0 && <p className="muted">{t('rewards.none')}</p>}
      {rewards.map((r) => (
        <div key={r.id} className="card chore">
          <span className="emoji" aria-hidden="true">{r.emoji}</span>
          <div className="body">
            <div className="title">{name(r)}</div>
            <div className="stars small">{r.stars}⭐</div>
          </div>
          <button className="btn small primary" aria-label={t('rewards.getFor', { title: name(r) })} disabled={r.stars > available}
            onClick={() => ask(() => api.requestRedemption('reward', r.id))}>
            {t('rewards.getIt')}
          </button>
        </div>
      ))}

      <h2>{t('rewards.cashOut')}</h2>
      <div className="card stack">
        <label>{t('rewards.starsToCash')}
          <input type="number" inputMode="numeric" min="1" max={available} value={cashStars} onChange={(e) => setCashStars(e.target.value)} />
        </label>
        {Number.isInteger(cash) && cash > 0 && <p className="small muted">= {formatCents(cash * rate)}</p>}
        <button className="btn ok" disabled={!cashValid} onClick={() => ask(() => api.requestRedemption('cash', null, cash))}>
          {t('rewards.cashOut')}
        </button>
      </div>

      {pending.length > 0 && (
        <>
          <h2>{t('rewards.waiting')}</h2>
          {pending.map((p) => (
            <div key={p.id} className="card row spread">
              <span>{p.kind === 'cash' ? t('rewards.cashOut') : name(p)}{p.cents ? ` (${formatCents(p.cents)})` : ''}</span>
              <span className="pill warn">{p.stars}⭐</span>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
