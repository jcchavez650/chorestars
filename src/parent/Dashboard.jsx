import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { formatCents, shortDate } from '../lib/format.js'
import { addDays, localToday, weekStart } from '../lib/time.js'
import { completionRate, mostMissed, rejectedCount, streak, weeklyTrend } from '../lib/stats.js'
import InstanceActions from './InstanceActions.jsx'
import TrendChart from './TrendChart.jsx'
import { useT } from '../i18n/index.jsx'

const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`)
const WEEKS = 8

function KidDetail({ kid, instances, kids, today, onChanged, onClose }) {
  const { t, locale, name } = useT()
  const from = addDays(today, -13)
  const list = instances
    .filter((i) => i.day >= from && i.window_start <= today && i.assignees.includes(kid.user_id))
    .sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
  const nameOf = (id) => kids.find((k) => k.user_id === id)?.display_name ?? '?'
  return (
    <div className="card stack">
      <div className="row spread">
        <h3>{t('dash.last14', { name: kid.display_name })}</h3>
        <button className="btn small" onClick={onClose}>{t('common.close')}</button>
      </div>
      {list.length === 0 && <p className="muted">{t('dash.none14')}</p>}
      {list.map((i) => (
        <div key={i.id} className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <div className="row spread">
            <span><span aria-hidden="true">{i.emoji}</span> <b>{name(i)}</b> <span className="small muted">{shortDate(i.day, locale)}</span></span>
            <span className="pill">{i.status === 'approved' && i.claimed_by !== kid.user_id ? t('day.doneBy', { name: nameOf(i.claimed_by) }) : t(`status.${i.status}`)}</span>
          </div>
          <InstanceActions instance={i} kids={kids} onDone={onChanged} />
        </div>
      ))}
    </div>
  )
}

export default function Dashboard() {
  const { me } = useAuth()
  const { t, name } = useT()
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
      setError(friendly(err, t))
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
  if (!data || !stats) return <p className="muted">{t('common.loading')}</p>
  if (data.kids.length === 0) return <p className="muted">{t('dash.noKids')}</p>

  const { kids } = data
  const arrow = (s) => (s.week == null || s.lastWeek == null || s.week === s.lastWeek ? '' : s.week > s.lastWeek ? ' ▲' : ' ▼')
  const rows = [
    [t('dash.thisWeek'), (s) => <>{pct(s.week)}<span className="small muted">{arrow(s)}</span></>],
    [t('dash.thisMonth'), (s) => pct(s.month)],
    [t('dash.streak'), (s) => t(s.streak === 1 ? 'dash.day' : 'dash.days', { n: s.streak })],
    [t('dash.rejected'), (s) => s.rejected],
    [t('common.stars'), (s) => <span className={s.balance.stars < 0 ? 'negative' : 'stars'}>{s.balance.stars}⭐</span>],
    [t('dash.owed'), (s) => formatCents(s.balance.owedCents ?? 0)],
  ]

  return (
    <div className="stack">
      <h2>{t('dash.title')}</h2>
      <div className="card">
        <table className="kids-table">
          <thead>
            <tr><th scope="col"><span className="sr-only">{t('dash.measure')}</span></th>{kids.map((k) => <th key={k.user_id} scope="col">{k.display_name}</th>)}</tr>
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
        <h3>{t('dash.weekly')}</h3>
        <TrendChart data={stats.trend} kids={kids} />
      </div>

      <div className="card stack">
        <h3>{t('dash.mostMissed')}</h3>
        {kids.every((k) => stats.per[k.user_id].missed.length === 0) && <p className="muted">{t('dash.nothingMissed')}</p>}
        {kids.map((k) => stats.per[k.user_id].missed.map((m) => (
          <div key={`${k.user_id}-${m.title}`} className="row spread">
            <span><b>{k.display_name}</b>: {name(m)}</span>
            <span className="pill bad">{t('dash.missedOf', { missed: m.missed, total: m.total })}</span>
          </div>
        )))}
      </div>

      <div className="row" style={{ flexWrap: 'wrap' }}>
        {kids.map((k) => (
          <button key={k.user_id} className="btn small" aria-label={t('dash.seeLast14', { name: k.display_name })} onClick={() => setDetail(k.user_id)}>
            {t('day.kidsChores', { name: k.display_name })}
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
