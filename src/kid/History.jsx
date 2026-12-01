import { useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'
import { useT } from '../i18n/index.jsx'


/** Star and money history for one kid. Used by the kid History tab and by parents. */
export function KidHistory({ kidId, balance }) {
  const { t, locale } = useT()
  const [ledger, setLedger] = useState(null)
  const [payouts, setPayouts] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api.listLedger(kidId), api.listPayouts(kidId)])
      .then(([l, p]) => { setLedger(l ?? []); setPayouts(p ?? []) })
      .catch((err) => { setError(friendly(err, t)); setLedger([]) })
  }, [kidId])

  return (
    <div className="stack">
      <div className="grid2">
        <div className="card"><div className="small muted">{t('history.stars')}</div><div className={balance?.stars < 0 ? 'stat negative' : 'stat'}>{balance?.stars ?? 0}⭐</div></div>
        <div className="card"><div className="small muted">{t('history.owed')}</div><div className="stat">{formatCents(balance?.owedCents ?? 0)}</div></div>
      </div>
      {error && <p className="error">{error}</p>}
      <h2>{t('history.stars')}</h2>
      {ledger?.length === 0 && <p className="muted">{t('history.nothing')}</p>}
      {ledger?.map((e) => (
        <div key={e.id} className="card row spread">
          <div>
            <div className="title">{t(`history.reason.${e.reason}`)}{e.note ? `: ${e.note}` : ''}</div>
            <div className="small muted">{new Date(e.created_at).toLocaleString(locale)}</div>
          </div>
          <b className={e.delta < 0 ? 'negative' : 'stars'}>{e.delta > 0 ? '+' : ''}{e.delta}⭐</b>
        </div>
      ))}
      {payouts.length > 0 && <h2>{t('history.paidOut')}</h2>}
      {payouts.map((p) => (
        <div key={p.id} className="card row spread">
          <span className="small muted">{new Date(p.created_at).toLocaleDateString(locale)}</span>
          <b>{formatCents(p.cents)}</b>
        </div>
      ))}
    </div>
  )
}

export default function History({ me, balance }) {
  return <KidHistory kidId={me.user_id} balance={balance} />
}
