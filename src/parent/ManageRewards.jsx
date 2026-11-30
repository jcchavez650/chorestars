import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'

const EMOJIS = ['🎁', '📱', '🎮', '🍕', '🍦', '🎬', '🛝', '🧸', '📚', '🌙', '🏊', '🛍']

export default function ManageRewards() {
  const { me } = useAuth()
  const [rewards, setRewards] = useState([])
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const formRef = useRef(null)
  const editingId = form ? form.id ?? 'new' : null

  // Bring the form into view when it opens, even if the list was scrolled down.
  useEffect(() => {
    if (editingId) formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [editingId])

  const load = useCallback(async () => setRewards((await api.listRewards()) ?? []), [])
  useEffect(() => { load().catch((err) => setError(friendly(err))) }, [load])

  async function save(e) {
    e.preventDefault()
    const stars = Number.parseInt(form.stars, 10)
    if (!form.title.trim()) return setError('Give the reward a name')
    if (!Number.isInteger(stars) || stars < 1) return setError('Stars must be 1 or more')
    try {
      await api.saveReward({ ...(form.id ? { id: form.id } : {}), family_id: me.family_id, title: form.title.trim(), emoji: form.emoji, stars })
      setForm(null)
      setError('')
      await load()
    } catch (err) {
      setError(friendly(err))
    }
  }

  async function remove(r) {
    if (!window.confirm(`Remove "${r.title}"?`)) return
    try {
      await api.saveReward({ id: r.id, active: false })
      await load()
    } catch (err) {
      setError(friendly(err))
    }
  }

  return (
    <div className="stack">
      <div className="row spread">
        <h2>Rewards</h2>
        {!form && <button className="btn small primary" onClick={() => setForm({ title: '', emoji: '🎁', stars: 10 })}>Add a reward</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {form && (
        <form ref={formRef} className="card stack" onSubmit={save} style={{ scrollMarginTop: 16 }}>
          <label>Reward name
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="30 min extra screen time" />
          </label>
          <div className="toggles">
            {EMOJIS.map((em) => (
              <button key={em} type="button" className={form.emoji === em ? 'toggle on' : 'toggle'} aria-label={`Icon ${em}`} onClick={() => setForm({ ...form, emoji: em })}>{em}</button>
            ))}
          </div>
          <label>Stars
            <input type="number" min="1" inputMode="numeric" value={form.stars} onChange={(e) => setForm({ ...form, stars: e.target.value })} />
          </label>
          <div className="row">
            <button className="btn primary">Save reward</button>
            <button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}
      {rewards.map((r) => (
        <div key={r.id} className="card chore">
          <span className="emoji" aria-hidden="true">{r.emoji}</span>
          <div className="body"><div className="title">{r.title}</div><div className="stars small">{r.stars}⭐</div></div>
          <button className="btn small" onClick={() => setForm({ ...r })}>Edit</button>
          <button className="btn small danger" onClick={() => remove(r)}>Remove</button>
        </div>
      ))}
    </div>
  )
}
