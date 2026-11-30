import { useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { formatCents } from '../lib/format.js'

const REASON = { chore: 'Chore', chore_undo: 'Chore undone', redemption: 'Spent', adjustment: 'Adjustment' }

/** Star and money history for one kid. Used by the kid History tab and by parents. */
export function KidHistory({ kidId, balance }) {
  const [ledger, setLedger] = useState(null)
  const [payouts, setPayouts] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api.listLedger(kidId), api.listPayouts(kidId)])
      .then(([l, p]) => { setLedger(l ?? []); setPayouts(p ?? []) })
      .catch((err) => { setError(friendly(err)); setLedger([]) })
  }, [kidId])

  return (
    <div className="stack">
      <div className="grid2">
        <div className="card"><div className="small muted">Stars</div><div className={balance?.stars < 0 ? 'stat negative' : 'stat'}>{balance?.stars ?? 0}⭐</div></div>
        <div className="card"><div className="small muted">Money owed</div><div className="stat">{formatCents(balance?.owedCents ?? 0)}</div></div>
      </div>
      {error && <p className="error">{error}</p>}
      <h2>Stars</h2>
      {ledger?.length === 0 && <p className="muted">Nothing yet.</p>}
      {ledger?.map((e) => (
        <div key={e.id} className="card row spread">
          <div>
            <div className="title">{REASON[e.reason]}{e.note ? `: ${e.note}` : ''}</div>
            <div className="small muted">{new Date(e.created_at).toLocaleString()}</div>
          </div>
          <b className={e.delta < 0 ? 'negative' : 'stars'}>{e.delta > 0 ? '+' : ''}{e.delta}⭐</b>
        </div>
      ))}
      {payouts.length > 0 && <h2>Paid out</h2>}
      {payouts.map((p) => (
        <div key={p.id} className="card row spread">
          <span className="small muted">{new Date(p.created_at).toLocaleDateString()}</span>
          <b>{formatCents(p.cents)}</b>
        </div>
      ))}
    </div>
  )
}

export default function History({ me, balance }) {
  return <KidHistory kidId={me.user_id} balance={balance} />
}
