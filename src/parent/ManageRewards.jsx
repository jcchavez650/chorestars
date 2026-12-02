import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { useT } from '../i18n/index.jsx'

const EMOJIS = ['🎁', '📱', '🎮', '🍕', '🍦', '🎬', '🛝', '🧸', '📚', '🌙', '🏊', '🛍']

export default function ManageRewards() {
  const { me } = useAuth()
  const { t, name } = useT()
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
  useEffect(() => { load().catch((err) => setError(friendly(err, t))) }, [load])

  async function save(e) {
    e.preventDefault()
    const stars = Number.parseInt(form.stars, 10)
    if (!form.title.trim()) return setError(t('rewards.errName'))
    if (!Number.isInteger(stars) || stars < 1) return setError(t('common.errStars'))
    try {
      await api.saveReward({ ...(form.id ? { id: form.id } : {}), family_id: me.family_id, title: form.title.trim(), title_es: form.title_es?.trim() || null, emoji: form.emoji, stars })
      setForm(null)
      setError('')
      await load()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  async function remove(r) {
    if (!window.confirm(t('rewards.confirmRemove', { title: r.title }))) return
    try {
      await api.saveReward({ id: r.id, active: false })
      await load()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  return (
    <div className="stack">
      <div className="row spread">
        <h2>{t('nav.rewards')}</h2>
        {!form && <button className="btn small primary" onClick={() => setForm({ title: '', emoji: '🎁', stars: 10 })}>{t('rewards.add')}</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {form && (
        <form ref={formRef} className="card stack" onSubmit={save} style={{ scrollMarginTop: 16 }}>
          <label>{t('rewards.name')}
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t('rewards.namePh')} />
          </label>
          <label>{t('common.spanishName')}
            <input value={form.title_es ?? ''} onChange={(e) => setForm({ ...form, title_es: e.target.value })} placeholder={t('rewards.spanishPh')} lang="es" />
          </label>
          <div className="toggles">
            {EMOJIS.map((em) => (
              <button key={em} type="button" className={form.emoji === em ? 'toggle on' : 'toggle'} aria-label={t('common.iconFor', { emoji: em })} onClick={() => setForm({ ...form, emoji: em })}>{em}</button>
            ))}
          </div>
          <label>{t('common.stars')}
            <input type="number" min="1" inputMode="numeric" value={form.stars} onChange={(e) => setForm({ ...form, stars: e.target.value })} />
          </label>
          <div className="row">
            <button className="btn primary">{t('rewards.save')}</button>
            <button className="btn" type="button" onClick={() => setForm(null)}>{t('common.cancel')}</button>
          </div>
        </form>
      )}
      {rewards.map((r) => (
        <div key={r.id} className="card chore">
          <span className="emoji" aria-hidden="true">{r.emoji}</span>
          <div className="body"><div className="title">{name(r)}</div><div className="stars small">{r.stars}⭐</div></div>
          <button className="btn small" onClick={() => setForm({ ...r })}>{t('common.edit')}</button>
          <button className="btn small danger" onClick={() => remove(r)}>{t('common.remove')}</button>
        </div>
      ))}
    </div>
  )
}
