import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { formatTime } from '../lib/format.js'
import { localToday } from '../lib/time.js'
import { groupChoresByKid } from '../lib/choreGroups.js'
import { useT } from '../i18n/index.jsx'

const EMOJIS = ['🛏', '🪥', '🍽', '🧺', '🗑', '🧹', '🐶', '📚', '🎹', '🌱', '🚗', '🧸', '🍳', '🧽', '⭐']
const REPEATS = ['daily', 'weekly', 'once']
const DAYS = [0, 1, 2, 3, 4, 5, 6]

function blank(today) {
  return { title: '', emoji: '⭐', stars: 1, time_of_day: '', repeat: 'daily', weekdays: [], due_date: '', starts_on: today, assignees: [] }
}

function describe(c, t) {
  if (c.repeat === 'daily') return t('repeat.daily')
  if (c.repeat === 'weekly') return c.weekdays.map((d) => t(`day.${d}`)).join(', ')
  return t('chores.onceDue', { date: c.due_date })
}

export function ChoreForm({ initial, kids, today, onSave, onCancel }) {
  const { t } = useT()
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
  const [mode, setMode] = useState(initial.id && initial.assignees?.length > 1 ? 'shared' : 'each')
  const toggleKid = (id) => set({ assignees: c.assignees.includes(id) ? c.assignees.filter((k) => k !== id) : [...c.assignees, id] })
  const toggleDay = (d) => set({ weekdays: c.weekdays.includes(d) ? c.weekdays.filter((x) => x !== d) : [...c.weekdays, d].sort() })

  async function submit(e) {
    e.preventDefault()
    const stars = Number.parseInt(c.stars, 10)
    if (!c.title.trim()) return setError(t('chores.errName'))
    if (!Number.isInteger(stars) || stars < 1) return setError(t('common.errStars'))
    if (c.assignees.length === 0) return setError(t('chores.errKid'))
    if (c.repeat === 'weekly' && c.weekdays.length === 0) return setError(t('chores.errDay'))
    if (c.repeat === 'once' && (!c.due_date || c.due_date < today)) return setError(t('chores.errDue'))
    setError('')
    setBusy(true)
    try {
      const chore = {
        ...(c.id ? { id: c.id } : {}),
        family_id: c.family_id,
        title: c.title.trim(),
        title_es: c.title_es?.trim() || null,
        emoji: c.emoji,
        stars,
        time_of_day: c.time_of_day || null,
        repeat: c.repeat,
        weekdays: c.repeat === 'weekly' ? c.weekdays : null,
        due_date: c.repeat === 'once' ? c.due_date : null,
        starts_on: c.starts_on,
      }
      if (mode === 'shared' || c.assignees.length === 1) {
        await onSave([[chore, c.assignees]])
      } else {
        // One chore per kid: the first kid keeps this chore (when editing); the others get copies starting today.
        const [first, ...rest] = c.assignees
        const { id: _omit, ...fields } = chore
        await onSave([[chore, [first]], ...rest.map((kid) => [{ ...fields, starts_on: today }, [kid]])])
      }
    } catch (err) {
      setError(friendly(err, t))
      setBusy(false)
    }
  }

  return (
    <form ref={formRef} className="card stack" onSubmit={submit} style={{ scrollMarginTop: 16 }}>
      <label>{t('chores.name')}
        <input ref={nameRef} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder={t('chores.namePh')} />
      </label>
      <label>{t('common.spanishName')}
        <input value={c.title_es ?? ''} onChange={(e) => set({ title_es: e.target.value })} placeholder={t('chores.spanishPh')} lang="es" />
      </label>
      <div>
        <div className="small muted" style={{ fontWeight: 700 }}>{t('common.icon')}</div>
        <div className="toggles">
          {EMOJIS.map((em) => (
            <button key={em} type="button" className={c.emoji === em ? 'toggle on' : 'toggle'} aria-pressed={c.emoji === em} aria-label={t('common.iconFor', { emoji: em })} onClick={() => set({ emoji: em })}>{em}</button>
          ))}
        </div>
      </div>
      <div className="grid2">
        <label>{t('common.stars')}
          <input type="number" min="1" inputMode="numeric" value={c.stars} onChange={(e) => set({ stars: e.target.value })} />
        </label>
        <label>{t('chores.time')}
          <input type="time" value={c.time_of_day ?? ''} onChange={(e) => set({ time_of_day: e.target.value })} />
        </label>
      </div>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small muted" style={{ fontWeight: 700 }}>{t('chores.repeats')}</legend>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {REPEATS.map((key) => (
            <label key={key} className="row" style={{ flexDirection: 'row', fontWeight: 600 }}>
              <input type="radio" name="repeat" checked={c.repeat === key} onChange={() => set({ repeat: key })} style={{ minHeight: 0 }} /> {t(`repeat.${key}`)}
            </label>
          ))}
        </div>
        {c.repeat === 'weekly' && (
          <div className="toggles">
            {DAYS.map((i) => (
              <button key={i} type="button" className={c.weekdays.includes(i) ? 'toggle on' : 'toggle'} aria-pressed={c.weekdays.includes(i)} onClick={() => toggleDay(i)}>{t(`day.${i}`)}</button>
            ))}
          </div>
        )}
        {c.repeat === 'once' && (
          <label>{t('chores.dueDate')}
            <input type="date" min={today} value={c.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value })} />
          </label>
        )}
      </fieldset>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small muted" style={{ fontWeight: 700 }}>
          {t('chores.who')}
        </legend>
        <div className="toggles">
          {kids.map((k) => (
            <label key={k.user_id} className="row" style={{ flexDirection: 'row', fontWeight: 600 }}>
              <input type="checkbox" checked={c.assignees.includes(k.user_id)} onChange={() => toggleKid(k.user_id)} style={{ minHeight: 0 }} aria-label={k.display_name} />
              {k.display_name}
            </label>
          ))}
        </div>
        {kids.length === 0 && <p className="small muted">{t('chores.addKidFirst')}</p>}
        {c.assignees.length > 1 && (
          <div className="assign-mode" role="radiogroup" aria-label={t('chores.forWho')}>
            {[['each', 'chores.eachOwn', 'chores.eachOwnHint'], ['shared', 'chores.sharedMode', 'chores.sharedModeHint']].map(([value, label, hint]) => (
              <label key={value} className={mode === value ? 'assign-option on' : 'assign-option'}>
                <input type="radio" name="assign-mode" value={value} checked={mode === value} onChange={() => setMode(value)} />
                <span><b>{t(label)}</b><br /><span className="small muted">{t(hint)}</span></span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy}>{t('chores.save')}</button>
        <button className="btn" type="button" onClick={onCancel}>{t('common.cancel')}</button>
      </div>
    </form>
  )
}

/** One kid's (or the Shared) chores: a header that collapses, then Every day / Certain days / One-time lists. */
function ChoreGroup({ group, collapsed, onToggle, renderRow }) {
  const { t } = useT()
  const summary = group.count === 1
    ? t('chores.groupCountOne', { stars: group.weeklyStars })
    : t('chores.groupCount', { n: group.count, stars: group.weeklyStars })
  const sections = [['repeat.daily', group.daily], ['repeat.weekly', group.weekly], ['chores.oneTime', group.once]]
  return (
    <section className="card chore-group" aria-label={group.title}>
      <button type="button" className="group-head" aria-expanded={!collapsed} onClick={onToggle}>
        <span className="group-title">{group.title}</span>
        <span className="small muted">{group.note ? `${group.note} · ` : ''}{summary}</span>
        <span className="group-caret" aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
      </button>
      {!collapsed && (group.count === 0
        ? <p className="small muted">{t('chores.noneForKid')}</p>
        : sections.filter(([, list]) => list.length > 0).map(([key, list]) => (
          <div key={key} className="group-section">
            <h3 className="group-label">{t(key)}</h3>
            <ul aria-label={t(key)} className="chore-lines">{list.map(renderRow)}</ul>
          </div>
        )))}
    </section>
  )
}

export default function ManageChores() {
  const { me } = useAuth()
  const { t, name } = useT()
  const today = localToday(me.family.timezone)
  const [chores, setChores] = useState(null)
  const [kids, setKids] = useState([])
  const [editing, setEditing] = useState(null)
  const [collapsed, setCollapsed] = useState(() => new Set())
  const toggle = (key) => setCollapsed((cur) => {
    const next = new Set(cur)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [c, m] = await Promise.all([api.listChores(), api.listMembers()])
    setChores(c ?? [])
    setKids((m ?? []).filter((x) => x.role === 'kid'))
  }, [])

  useEffect(() => {
    load().catch((err) => setError(friendly(err, t)))
  }, [load])

  // items: [[chore, assigneeIds], ...] — one save per chore (several when each kid gets their own copy)
  async function save(items) {
    for (const [chore, assignees] of items) await api.saveChore(chore, assignees)
    setEditing(null)
    await load()
  }

  async function remove(c) {
    if (!window.confirm(t('chores.confirmDelete', { title: c.title }))) return
    try {
      await api.deactivateChore(c.id)
      await load()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  const nameOf = (id) => kids.find((k) => k.user_id === id)?.display_name ?? '?'

  return (
    <div className="stack">
      <div className="row spread">
        <h2>{t('nav.choresTitle')}</h2>
        {!editing && <button className="btn small primary" onClick={() => setEditing({ ...blank(today), family_id: me.family_id })}>{t('chores.add')}</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {editing && <ChoreForm key={editing.id ?? "new"} initial={editing} kids={kids} today={today} onSave={save} onCancel={() => setEditing(null)} />}
      {chores?.length === 0 && !editing && <p className="muted">{t('chores.none')}</p>}
      {chores && chores.length > 0 && (() => {
        const { kids: groups, shared } = groupChoresByKid(chores, kids)
        const all = [...groups.map((g) => ({ ...g, key: g.kid.user_id, title: g.kid.display_name })),
          ...(shared.count > 0 ? [{ ...shared, key: 'shared', title: t('chore.shared'), note: t('chores.firstPhotoWins') }] : [])]
        return all.map((g) => (
          <ChoreGroup key={g.key} group={g} collapsed={collapsed.has(g.key)} onToggle={() => toggle(g.key)}
            renderRow={(c) => (
              <li key={c.id} className="chore-line">
                <span className="emoji" aria-hidden="true">{c.emoji}</span>
                <div className="body">
                  <div className="title">{name(c)} <span className="stars small">{c.stars}⭐</span></div>
                  <div className="small muted">
                    {c.repeat !== 'daily' && describe(c, t)}{c.repeat !== 'daily' && c.time_of_day && ' · '}{c.time_of_day && formatTime(c.time_of_day)}
                  </div>
                </div>
                <div className="row">
                  <button className="btn small" onClick={() => setEditing({ ...c, time_of_day: c.time_of_day?.slice(0, 5) ?? '', weekdays: c.weekdays ?? [], due_date: c.due_date ?? '' })}>{t('common.edit')}</button>
                  <button className="btn small danger" onClick={() => remove(c)}>{t('common.delete')}</button>
                </div>
              </li>
            )} />
        ))
      })()}
    </div>
  )
}
