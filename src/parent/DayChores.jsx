import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { previewsFor } from '../lib/schedule.js'
import { addDays, weekDays } from '../lib/time.js'
import WeekStrip from '../kid/WeekStrip.jsx'
import InstanceActions from './InstanceActions.jsx'
import { useT } from '../i18n/index.jsx'

function statusLabel(i, nameOf, t) {
  if (i.preview) return { text: t('day.comingUp'), pill: '' }
  switch (i.status) {
    case 'approved': return { text: i.assignees.length > 1 ? t('day.doneBy', { name: nameOf(i.claimed_by) }) : t('day.done'), pill: 'ok' }
    case 'pending': return { text: t('day.waitingYou'), pill: 'warn' }
    case 'missed': return { text: t('chore.missed'), pill: 'bad' }
    case 'excused': return { text: t('chore.excused'), pill: '' }
    default: return { text: t('day.todo'), pill: '' }
  }
}

function Group({ label, title, list, kids, nameOf, onDone }) {
  const { t, name } = useT()
  return (
    <section className="card stack" aria-label={label}>
      <h3 style={{ margin: 0 }}>{title}</h3>
      {list.length === 0 && <p className="small muted">{t('day.noChores')}</p>}
      {list.map((i) => {
        const s = statusLabel(i, nameOf, t)
        return (
          <div key={i.id} className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <div className="row spread">
              <span><span aria-hidden="true">{i.emoji}</span> <b>{name(i)}</b> <span className="small stars">{i.stars}⭐</span></span>
              <span className={`pill ${s.pill}`}>{s.text}</span>
            </div>
            {!i.preview && <InstanceActions instance={i} kids={kids} onDone={onDone} />}
          </div>
        )
      })}
    </section>
  )
}

/** A day's chores grouped by kid (shared chores separately), with a day picker. refreshKey re-fetches on outside changes. */
export default function DayChores({ today, kids, nameOf, refreshKey, onChanged }) {
  const { t } = useT()
  const [weekOffset, setWeekOffset] = useState(0) // 0 = this week, -1 = last week, ...
  const [selected, setSelected] = useState(today)
  const [list, setList] = useState([])
  const [error, setError] = useState('')
  const days = weekDays(addDays(today, 7 * weekOffset))

  const load = useCallback(async () => {
    try {
      const [inst, chores] = await Promise.all([
        api.listInstances(selected, selected),
        selected > today ? api.listChores() : Promise.resolve([]),
      ])
      const real = (inst ?? []).filter((i) => i.window_start <= selected && selected <= i.day)
      setList([...real, ...(selected > today ? previewsFor(chores ?? [], real, selected) : [])])
      setError('')
    } catch (err) {
      setError(friendly(err, t))
    }
  }, [selected, today])

  useEffect(() => { load() }, [load, refreshKey])

  function goWeek(offset) {
    setWeekOffset(offset)
    setSelected(offset === 0 ? today : weekDays(addDays(today, 7 * offset))[0])
  }

  const sorted = [...list].sort((a, b) => (a.time_of_day ?? '99').localeCompare(b.time_of_day ?? '99') || a.title.localeCompare(b.title))
  const shared = sorted.filter((i) => i.assignees.length > 1)
  const done = () => { load(); onChanged?.() }

  return (
    <div className="stack">
      <div className="row spread">
        <button type="button" className="btn small" aria-label={t('day.prevWeek')} onClick={() => goWeek(weekOffset - 1)}>‹</button>
        <span className="small muted">{weekOffset === 0 ? t('week.this') : weekOffset === -1 ? t('day.lastWeek') : t('day.weeksAgo', { n: -weekOffset })}</span>
        <button type="button" className="btn small" aria-label={t('day.nextWeek')} disabled={weekOffset >= 0} onClick={() => goWeek(weekOffset + 1)}>›</button>
      </div>
      <WeekStrip days={days} selected={selected} today={today} onSelect={setSelected} />
      {error && <p className="error" role="alert">{error}</p>}
      {kids.map((k) => (
        <Group key={k.user_id} label={t('day.kidsChores', { name: k.display_name })} title={k.display_name}
          list={sorted.filter((i) => i.assignees.length === 1 && i.assignees[0] === k.user_id)}
          kids={kids} nameOf={nameOf} onDone={done} />
      ))}
      {shared.length > 0 && <Group label={t('day.sharedChores')} title={t('chore.shared')} list={shared} kids={kids} nameOf={nameOf} onDone={done} />}
    </div>
  )
}
