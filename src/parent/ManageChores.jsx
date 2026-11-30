import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { formatTime } from '../lib/format.js'
import { localToday, DAY_LETTERS } from '../lib/time.js'

const EMOJIS = ['🛏', '🪥', '🍽', '🧺', '🗑', '🧹', '🐶', '📚', '🎹', '🌱', '🚗', '🧸', '🍳', '🧽', '⭐']
const REPEAT_LABEL = { daily: 'Every day', weekly: 'Certain days', once: 'One time' }

function blank(today) {
  return { title: '', emoji: '⭐', stars: 1, time_of_day: '', repeat: 'daily', weekdays: [], due_date: '', starts_on: today, assignees: [] }
}

function describe(c) {
  if (c.repeat === 'daily') return 'Every day'
  if (c.repeat === 'weekly') return c.weekdays.map((d) => DAY_LETTERS[d]).join(', ')
  return `Once, due ${c.due_date}`
}

export function ChoreForm({ initial, kids, today, onSave, onCancel }) {
  const [c, setC] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const formRef = useRef(null)
  const nameRef = useRef(null)
  const set = (patch) => setC((cur) => ({ ...cur, ...patch }))

  // Bring the form into view when it opens, even if the list was scrolled down.
  useEffect(() => {
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    nameRef.current?.focus({ preventScroll: true })
  }, [])
  const toggleKid = (id) => set({ assignees: c.assignees.includes(id) ? c.assignees.filter((k) => k !== id) : [...c.assignees, id] })
  const toggleDay = (d) => set({ weekdays: c.weekdays.includes(d) ? c.weekdays.filter((x) => x !== d) : [...c.weekdays, d].sort() })

  async function submit(e) {
    e.preventDefault()
    const stars = Number.parseInt(c.stars, 10)
    if (!c.title.trim()) return setError('Give the chore a name')
    if (!Number.isInteger(stars) || stars < 1) return setError('Stars must be 1 or more')
    if (c.assignees.length === 0) return setError('Pick at least one kid')
    if (c.repeat === 'weekly' && c.weekdays.length === 0) return setError('Pick at least one day')
    if (c.repeat === 'once' && (!c.due_date || c.due_date < today)) return setError('Pick a due date from today on')
    setError('')
    setBusy(true)
    try {
      await onSave({
        ...(c.id ? { id: c.id } : {}),
        family_id: c.family_id,
        title: c.title.trim(),
        emoji: c.emoji,
        stars,
        time_of_day: c.time_of_day || null,
        repeat: c.repeat,
        weekdays: c.repeat === 'weekly' ? c.weekdays : null,
        due_date: c.repeat === 'once' ? c.due_date : null,
        starts_on: c.starts_on,
      }, c.assignees)
    } catch (err) {
      setError(friendly(err))
      setBusy(false)
    }
  }

  return (
    <form ref={formRef} className="card stack" onSubmit={submit} style={{ scrollMarginTop: 16 }}>
      <label>Chore name
        <input ref={nameRef} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder="Make bed" />
      </label>
      <div>
        <div className="small muted" style={{ fontWeight: 700 }}>Icon</div>
        <div className="toggles">
          {EMOJIS.map((em) => (
            <button key={em} type="button" className={c.emoji === em ? 'toggle on' : 'toggle'} aria-pressed={c.emoji === em} aria-label={`Icon ${em}`} onClick={() => set({ emoji: em })}>{em}</button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <label>Stars
          <input type="number" min="1" inputMode="numeric" value={c.stars} onChange={(e) => set({ stars: e.target.value })} />
        </label>
        <label>Time (optional)
          <input type="time" value={c.time_of_day ?? ''} onChange={(e) => set({ time_of_day: e.target.value })} />
        </label>
      </div>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small muted" style={{ fontWeight: 700 }}>Repeats</legend>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {Object.entries(REPEAT_LABEL).map(([key, label]) => (
            <label key={key} className="row" style={{ flexDirection: 'row', fontWeight: 600 }}>
              <input type="radio" name="repeat" checked={c.repeat === key} onChange={() => set({ repeat: key })} style={{ minHeight: 0 }} /> {label}
            </label>
          ))}
        </div>
        {c.repeat === 'weekly' && (
          <div className="toggles">
            {DAY_LETTERS.map((d, i) => (
              <button key={d} type="button" className={c.weekdays.includes(i) ? 'toggle on' : 'toggle'} aria-pressed={c.weekdays.includes(i)} onClick={() => toggleDay(i)}>{d}</button>
            ))}
          </div>
        )}
        {c.repeat === 'once' && (
          <label>Due date
            <input type="date" min={today} value={c.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value })} />
          </label>
        )}
      </fieldset>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small muted" style={{ fontWeight: 700 }}>
          Who does it? {c.assignees.length > 1 && <span className="pill">Shared: first one to send a photo gets it</span>}
        </legend>
        <div className="toggles">
          {kids.map((k) => (
            <label key={k.user_id} className="row" style={{ flexDirection: 'row', fontWeight: 600 }}>
              <input type="checkbox" checked={c.assignees.includes(k.user_id)} onChange={() => toggleKid(k.user_id)} style={{ minHeight: 0 }} aria-label={k.display_name} />
              {k.display_name}
            </label>
          ))}
        </div>
        {kids.length === 0 && <p className="small muted">Add a kid first (Family tab).</p>}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy}>Save chore</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

export default function ManageChores() {
  const { me } = useAuth()
  const today = localToday(me.family.timezone)
  const [chores, setChores] = useState(null)
  const [kids, setKids] = useState([])
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [c, m] = await Promise.all([api.listChores(), api.listMembers()])
    setChores(c ?? [])
    setKids((m ?? []).filter((x) => x.role === 'kid'))
  }, [])

  useEffect(() => {
    load().catch((err) => setError(friendly(err)))
  }, [load])

  async function save(chore, assignees) {
    await api.saveChore(chore, assignees)
    setEditing(null)
    await load()
  }

  async function remove(c) {
    if (!window.confirm(`Delete "${c.title}"? Past history is kept.`)) return
    try {
      await api.deactivateChore(c.id)
      await load()
    } catch (err) {
      setError(friendly(err))
    }
  }

  const nameOf = (id) => kids.find((k) => k.user_id === id)?.display_name ?? '?'

  return (
    <div className="stack">
      <div className="row spread">
        <h2>Chores</h2>
        {!editing && <button className="btn small primary" onClick={() => setEditing({ ...blank(today), family_id: me.family_id })}>Add a chore</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {editing && <ChoreForm key={editing.id ?? "new"} initial={editing} kids={kids} today={today} onSave={save} onCancel={() => setEditing(null)} />}
      {chores?.length === 0 && !editing && <p className="muted">No chores yet. Add the first one!</p>}
      {chores?.map((c) => (
        <div key={c.id} className="card chore">
          <span className="emoji" aria-hidden="true">{c.emoji}</span>
          <div className="body">
            <div className="title">{c.title} <span className="stars small">{c.stars}⭐</span></div>
            <div className="small muted">
              {describe(c)}{c.time_of_day && ` · ${formatTime(c.time_of_day)}`} · {c.assignees.map(nameOf).join(', ')}
              {c.assignees.length > 1 && ' (shared)'}
            </div>
          </div>
          <div className="stack">
            <button className="btn small" onClick={() => setEditing({ ...c, time_of_day: c.time_of_day?.slice(0, 5) ?? '', weekdays: c.weekdays ?? [], due_date: c.due_date ?? '' })}>Edit</button>
            <button className="btn small danger" onClick={() => remove(c)}>Delete</button>
          </div>
        </div>
      ))}
    </div>
  )
}
