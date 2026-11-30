import { useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'

const ACTIONS = {
  done: { label: 'Mark done', from: ['open', 'missed', 'pending'] },
  excuse: { label: 'Excuse', from: ['open', 'missed'] },
  undo: { label: 'Undo', from: ['approved'] },
}

/**
 * Parent override buttons for one chore instance. Shows only actions valid for its status.
 * kids: [{ user_id, display_name }] — used for the "who did it" picker on shared chores.
 */
export default function InstanceActions({ instance, kids, onDone }) {
  const [action, setAction] = useState(null)
  const [kid, setKid] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const available = Object.entries(ACTIONS).filter(([, a]) => a.from.includes(instance.status))
  const needsKid = action === 'done' && instance.assignees.length > 1 && !(instance.status === 'pending' && instance.claimed_by)
  const assigneeKids = kids.filter((k) => instance.assignees.includes(k.user_id))

  async function confirm() {
    setBusy(true)
    setError('')
    const n = note.trim() || null
    try {
      if (action === 'done') await api.markDone(instance.id, needsKid ? kid : null, n)
      if (action === 'excuse') await api.excuse(instance.id, n)
      if (action === 'undo') await api.undoApproval(instance.id, n)
      setAction(null)
      setNote('')
      setKid('')
      onDone?.()
    } catch (err) {
      setError(friendly(err))
    } finally {
      setBusy(false)
    }
  }

  if (available.length === 0) return null

  if (!action) {
    return (
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {available.map(([key, a]) => (
          <button key={key} type="button" className={key === 'undo' ? 'btn small danger' : 'btn small'} onClick={() => setAction(key)}>
            {a.label}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="stack">
      <b>{ACTIONS[action].label}: {instance.title}</b>
      {needsKid && (
        <label>Who did it?
          <select value={kid} onChange={(e) => setKid(e.target.value)}>
            <option value="">Pick a kid…</option>
            {assigneeKids.map((k) => <option key={k.user_id} value={k.user_id}>{k.display_name}</option>)}
          </select>
        </label>
      )}
      <label>Note (optional)
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={action === 'excuse' ? 'Sick, away…' : ''} />
      </label>
      {action === 'undo' && <p className="small muted">The {instance.stars}⭐ will be taken back.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="btn small primary" disabled={busy || (needsKid && !kid)} onClick={confirm}>Confirm</button>
        <button type="button" className="btn small" onClick={() => { setAction(null); setError('') }}>Cancel</button>
      </div>
    </div>
  )
}
