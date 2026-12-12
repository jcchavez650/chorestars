import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { useT } from '../i18n/index.jsx'

// Parents add photos for the kitchen screen, and hide, show or delete the ones already there.
export default function KitchenPhotos() {
  const { me } = useAuth()
  const { t } = useT()
  const [photos, setPhotos] = useState(null)
  const [members, setMembers] = useState([])
  const [queue, setQueue] = useState([]) // [{ name, state: 'sending' | 'done' | 'error', error }]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const adding = useRef(false) // a batch add is in flight: realtime reloads wait until it ends

  const load = useCallback(async () => {
    try {
      const [p, m] = await Promise.all([api.listFamilyPhotos(), api.listMembers()])
      setPhotos(p ?? [])
      setMembers(m ?? [])
    } catch (err) {
      setError(friendly(err, t))
      setPhotos((cur) => cur ?? [])
    }
  }, [t])

  useEffect(() => {
    load()
    const off = api.subscribeFamily(me.family_id, () => { if (!adding.current) load() })
    return () => off?.()
  }, [load, me.family_id])

  const nameOf = (id) => members.find((m) => m.user_id === id)?.display_name ?? t('approvals.someone')

  async function onPick(e) {
    const files = [...e.target.files]
    e.target.value = ''
    if (!files.length) return
    adding.current = true
    setBusy(true)
    setError('')
    setQueue(files.map((f) => ({ name: f.name, state: 'sending' })))
    let results
    try {
      results = await api.addPhotos(files, me, (i, state, err) =>
        setQueue((q) => q.map((item, n) => (n === i ? { ...item, state, error: err } : item))))
    } finally {
      adding.current = false
    }
    // Also settle from the final results, so the list is right even if no progress events arrived.
    setQueue(files.map((f, i) => (results?.[i]?.error
      ? { name: f.name, state: 'error', error: results[i].error }
      : { name: f.name, state: 'done' })))
    setBusy(false)
    await load()
  }

  async function act(fn) {
    setError('')
    try {
      await fn()
      await load()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  const shown = (photos ?? []).filter((p) => p.status === 'approved')

  return (
    <div className="stack">
      <Link to="/parent/settings">{t('kitchenPhotos.back')}</Link>
      <h2>{t('kitchenPhotos.title')}</h2>
      <p className="small muted">{t('kitchenPhotos.hint')}</p>
      <label className="btn primary">
        {t('kitchenPhotos.add')}
        <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={onPick} />
      </label>
      {queue.length > 0 && (
        <ul className="stack small">
          {queue.map((item, i) => (
            item.state === 'error'
              ? <li key={i} className="error" role="alert">{t('kitchenPhotos.fileFailed', { name: item.name, error: friendly(item.error, t) })}</li>
              : <li key={i} className="muted">{t(item.state === 'done' ? 'kitchenPhotos.fileDone' : 'kitchenPhotos.fileSending', { name: item.name })}</li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {photos === null && <p className="muted">{t('common.loading')}</p>}
      {photos && shown.length === 0 && <p className="muted">{t('kitchenPhotos.empty')}</p>}
      <div className="grid2">
        {shown.map((p) => (
          <div key={p.id} className="card stack">
            {p.url
              ? <img className="photo" src={p.url} alt={t('kitchenPhotos.photoAlt')} style={p.hidden ? { opacity: 0.4 } : undefined} />
              : <div className="photo" aria-hidden="true" style={{ height: 120 }} />}
            <div className="small muted">{nameOf(p.uploaded_by)}{p.hidden ? ` · ${t('kitchenPhotos.hidden')}` : ''}</div>
            <div className="row">
              <button className="btn small" onClick={() => act(() => api.setPhotoHidden(p.id, !p.hidden))}>
                {p.hidden ? t('kitchenPhotos.show') : t('kitchenPhotos.hide')}
              </button>
              <button className="btn small danger" onClick={() => {
                if (window.confirm(t('kitchenPhotos.confirmDelete'))) act(() => api.deletePhoto(p.id))
              }}>{t('kitchenPhotos.delete')}</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
