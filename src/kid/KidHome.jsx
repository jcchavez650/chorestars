import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../api/index.js'
import { compressImage } from '../lib/image.js'
import { friendly } from '../lib/errors.js'
import { localToday, weekDays } from '../lib/time.js'
import WeekStrip from './WeekStrip.jsx'
import ChoreRow from './ChoreRow.jsx'

export default function KidHome({ me, names, onChanged }) {
  const today = localToday(me.family.timezone)
  const days = useMemo(() => weekDays(today), [today])
  const [selected, setSelected] = useState(today)
  const [instances, setInstances] = useState(null)
  const [submissions, setSubmissions] = useState([])
  const [rowState, setRowState] = useState({}) // id -> { busy, error }
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    try {
      await api.ensureInstances(me.family_id, today)
      const [list, subs] = await Promise.all([api.listInstances(days[0], days[6]), api.listSubmissions(days[0], days[6])])
      setInstances(list)
      setSubmissions(subs ?? [])
      setLoadError('')
    } catch (err) {
      setLoadError(friendly(err))
      setInstances((cur) => cur ?? [])
    }
  }, [me.family_id, today, days])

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
      setRowState((s) => ({ ...s, [inst.id]: { busy: false, error: friendly(err) } }))
    }
  }

  const visible = (instances ?? [])
    .filter((i) => i.window_start <= selected && selected <= i.day)
    .sort((a, b) => (a.time_of_day ?? '99').localeCompare(b.time_of_day ?? '99') || a.title.localeCompare(b.title))

  const lastRejectNote = (instId) =>
    submissions.find((s) => s.instance_id === instId && s.kid_id === me.user_id && s.status === 'rejected')?.note

  return (
    <>
      <WeekStrip days={days} selected={selected} today={today} onSelect={setSelected} />
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {instances === null ? (
        <p className="muted">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="muted center">No chores {selected === today ? 'today' : 'this day'}. 🎉</p>
      ) : (
        <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {visible.map((inst) => {
            const canSubmit = selected === today && inst.window_start <= today && today <= inst.day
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
