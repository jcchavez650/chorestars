import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../api/index.js'
import { compressImage } from '../lib/image.js'
import { friendly } from '../lib/errors.js'
import { addDays, localToday, weekDays } from '../lib/time.js'
import { previewsFor } from '../lib/schedule.js'
import { useT } from '../i18n/index.jsx'
import WeekStrip from './WeekStrip.jsx'
import ChoreRow from './ChoreRow.jsx'

export default function KidHome({ me, names, onChanged }) {
  const { t } = useT()
  const today = localToday(me.family.timezone)
  const thisWeek = useMemo(() => weekDays(today), [today])
  const nextWeek = useMemo(() => weekDays(addDays(today, 7)), [today])
  const [week, setWeek] = useState(0) // 0 = this week, 1 = next week
  const days = week === 0 ? thisWeek : nextWeek
  const [selected, setSelected] = useState(today)
  const [instances, setInstances] = useState(null)
  const [chores, setChores] = useState([])
  const [submissions, setSubmissions] = useState([])
  const [rowState, setRowState] = useState({}) // id -> { busy, error }
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    try {
      await api.ensureInstances(me.family_id, today)
      const [list, subs, ch] = await Promise.all([
        api.listInstances(thisWeek[0], nextWeek[6]),
        api.listSubmissions(thisWeek[0], thisWeek[6]),
        api.listChores(),
      ])
      setInstances(list ?? [])
      setSubmissions(subs ?? [])
      setChores(ch ?? [])
      setLoadError('')
    } catch (err) {
      setLoadError(friendly(err, t))
      setInstances((cur) => cur ?? [])
    }
  }, [me.family_id, today, thisWeek, nextWeek])

  useEffect(() => {
    load()
    const off = api.subscribeFamily(me.family_id, () => load())
    return () => off?.()
  }, [load, me.family_id])

  async function send(inst, file) {
    setRowState((s) => ({ ...s, [inst.id]: { busy: true, error: '' } }))
    try {
      const blob = await compressImage(file)
      await api.submitChore(inst, blob, me)
      setInstances((list) => list.map((i) => (i.id === inst.id ? { ...i, status: 'pending', claimed_by: me.user_id } : i)))
      setRowState((s) => ({ ...s, [inst.id]: { busy: false, error: '' } }))
      onChanged?.()
    } catch (err) {
      setRowState((s) => ({ ...s, [inst.id]: { busy: false, error: friendly(err, t) } }))
    }
  }

  const real = (instances ?? []).filter((i) => i.window_start <= selected && selected <= i.day)
  const upcoming = selected > today ? previewsFor(chores, instances ?? [], selected) : []
  const visible = [...real, ...upcoming]
    .sort((a, b) => (a.time_of_day ?? '99').localeCompare(b.time_of_day ?? '99') || a.title.localeCompare(b.title))

  const lastRejectNote = (instId) =>
    submissions.find((s) => s.instance_id === instId && s.kid_id === me.user_id && s.status === 'rejected')?.note

  return (
    <>
      <div className="grid2" style={{ marginBottom: 8 }} role="group" aria-label={t('week.pick')}>
        {[t('week.this'), t('week.next')].map((label, i) => (
          <button key={label} type="button" className={week === i ? 'btn small primary' : 'btn small'} aria-pressed={week === i}
            onClick={() => { setWeek(i); setSelected(i === 0 ? today : nextWeek[0]) }}>
            {label}
          </button>
        ))}
      </div>
      <WeekStrip days={days} selected={selected} today={today} onSelect={setSelected} />
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {instances === null ? (
        <p className="muted">{t('common.loading')}</p>
      ) : visible.length === 0 ? (
        <p className="muted center">{selected === today ? t('kid.noChoresToday') : t('kid.noChoresDay')}</p>
      ) : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {visible.map((inst) => {
            const canSubmit = !inst.preview && selected === today && inst.window_start <= today && today <= inst.day
              && inst.status === 'open' && inst.assignees.includes(me.user_id)
            return (
              <ChoreRow
                key={inst.id}
                inst={inst}
                me={me}
                names={names}
                canSubmit={canSubmit}
                isPast={inst.day < today}
                busy={rowState[inst.id]?.busy}
                error={rowState[inst.id]?.error}
                rejectedNote={lastRejectNote(inst.id)}
                onPhoto={(file) => send(inst, file)}
              />
            )
          })}
        </ul>
      )}
    </>
  )
}
