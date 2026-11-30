import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { formatCents, shortDate } from '../lib/format.js'
import { addDays, localToday, weekStart } from '../lib/time.js'
import { completionRate, mostMissed, rejectedCount, streak, weeklyTrend } from '../lib/stats.js'
import InstanceActions from './InstanceActions.jsx'
import TrendChart from './TrendChart.jsx'

const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`)
const WEEKS = 8

function KidDetail({ kid, instances, kids, today, onChanged, onClose }) {
  const from = addDays(today, -13)
  const list = instances
    .filter((i) => i.day >= from && i.window_start <= today && i.assignees.includes(kid.user_id))
    .sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
  const nameOf = (id) => kids.find((k) => k.user_id === id)?.display_name ?? '?'
  return (
    <div className="card stack">
      <div className="row spread">
        <h3>{kid.display_name}: last 14 days</h3>
        <button className="btn small" onClick={onClose}>Close</button>
      </div>
      {list.length === 0 && <p className="muted">No chores in the last 14 days.</p>}
      {list.map((i) => (
        <div key={i.id} className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <div className="row spread">
            <span><span aria-hidden="true">{i.emoji}</span> <b>{i.title}</b> <span className="small muted">{shortDate(i.day)}</span></span>
            <span className="pill">{i.status === 'approved' && i.claimed_by !== kid.user_id ? `Done by ${nameOf(i.claimed_by)}` : i.status}</span>
          </div>
          <InstanceActions instance={i} kids={kids} onDone={onChanged} />
        </div>
      ))}
    </div>
  )
}

export default function Dashboard() {
  const { me } = useAuth()
  const today = localToday(me.family.timezone)
  const [data, setData] = useState(null)
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState('')

  const from = addDays(weekStart(today), -7 * (WEEKS - 1))
  const load = useCallback(async () => {
    try {
      const [instances, submissions, balances, members] = await Promise.all([
        api.listInstances(from, today), api.listSubmissions(from, today), api.getBalances(), api.listMembers(),
      ])
      setData({ instances: instances ?? [], submissions: submissions ?? [], balances: balances ?? {}, kids: (members ?? []).filter((m) => m.role === 'kid') })
      setError('')
    } catch (err) {
      setError(friendly(err))
    }
  }, [from, today])

  useEffect(() => {
    load()
    const off = api.subscribeFamily(me.family_id, () => load())
    return () => off?.()
  }, [load, me.family_id])

  const stats = useMemo(() => {
    if (!data) return null
    const ws = weekStart(today)
    const we = addDays(ws, 6)
    const lastWs = addDays(ws, -7)
    const monthStart = `${today.slice(0, 8)}01`
    const thirtyAgo = addDays(today, -29)
    const per = {}
    for (const k of data.kids) {
      const id = k.user_id
      per[id] = {
        week: completionRate(data.instances, id, ws, we),
        lastWeek: completionRate(data.instances, id, lastWs, addDays(lastWs, 6)),
        month: completionRate(data.instances, id, monthStart, today),
        streak: streak(data.instances, id, today),
        rejected: rejectedCount(data.submissions, id, ws, we),
        missed: mostMissed(data.instances, id, thirtyAgo, today),
        balance: data.balances[id] ?? { stars: 0, owedCents: 0 },
      }
    }
    return { per, trend: weeklyTrend(data.instances, data.kids.map((k) => k.user_id), today, WEEKS) }
  }, [data, today])

  if (error) return <p className="error" role="alert">{error}</p>
  if (!data || !stats) return <p className="muted">Loading…</p>
  if (data.kids.length === 0) return <p className="muted">Add kids and chores to see progress here.</p>

  const { kids } = data
  const arrow = (s) => (s.week == null || s.lastWeek == null || s.week === s.lastWeek ? '' : s.week > s.lastWeek ? ' ▲' : ' ▼')
  const rows = [
    ['This week', (s) => <>{pct(s.week)}<span className="small muted">{arrow(s)}</span></>],
    ['This month', (s) => pct(s.month)],
    ['Streak', (s) => `${s.streak} ${s.streak === 1 ? 'day' : 'days'}`],
    ['Rejected photos', (s) => s.rejected],
    ['Stars', (s) => <span className={s.balance.stars < 0 ? 'negative' : 'stars'}>{s.balance.stars}⭐</span>],
    ['Owed', (s) => formatCents(s.balance.owedCents ?? 0)],
  ]

  return (
    <div className="stack">
      <h2>How everyone's doing</h2>
      <div className="card">
        <table className="kids-table">
          <thead>
            <tr><th scope="col"><span className="sr-only">Measure</span></th>{kids.map((k) => <th key={k.user_id} scope="col">{k.display_name}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(([label, render]) => (
              <tr key={label}>
                <th scope="row" className="small muted">{label}</th>
                {kids.map((k) => <td key={k.user_id}>{render(stats.per[k.user_id])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3>Weekly completion</h3>
        <TrendChart data={stats.trend} kids={kids} />
      </div>

      <div className="card stack">
        <h3>Most missed (last 30 days)</h3>
        {kids.every((k) => stats.per[k.user_id].missed.length === 0) && <p className="muted">Nothing missed. 🎉</p>}
        {kids.map((k) => stats.per[k.user_id].missed.map((m) => (
          <div key={`${k.user_id}-${m.title}`} className="row spread">
            <span><b>{k.display_name}</b>: {m.title}</span>
            <span className="pill bad">missed {m.missed} of {m.total}</span>
          </div>
        )))}
      </div>

      <div className="row" style={{ flexWrap: 'wrap' }}>
        {kids.map((k) => (
          <button key={k.user_id} className="btn small" aria-label={`See ${k.display_name}'s last 14 days`} onClick={() => setDetail(k.user_id)}>
            {k.display_name}'s chores
          </button>
        ))}
      </div>
      {detail && (
        <KidDetail
          kid={kids.find((k) => k.user_id === detail)}
          instances={data.instances}
          kids={kids}
          today={today}
          onChanged={load}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  )
}
