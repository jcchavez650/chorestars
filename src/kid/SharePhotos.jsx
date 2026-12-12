import { useCallback, useEffect, useState } from 'react'
import * as api from '../api/index.js'
import { friendly } from '../lib/errors.js'
import { useT } from '../i18n/index.jsx'

function statusKey(p) {
  if (p.status === 'pending') return 'sharePhotos.pending'
  if (p.status === 'declined') return 'sharePhotos.declined'
  return p.hidden ? 'sharePhotos.hidden' : 'sharePhotos.approved'
}

// A kid shares a photo to the kitchen screen (a parent approves it first) and sees how their photos are doing.
export default function SharePhotos({ me }) {
  const { t } = useT()
  const [photos, setPhotos] = useState(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setPhotos((await api.listMyPhotos()) ?? [])
    } catch (err) {
      setError(friendly(err, t))
      setPhotos((cur) => cur ?? [])
    }
  }, [t])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!file) { setPreview(null); return undefined }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  async function share() {
    setBusy(true)
    setError('')
    try {
      await api.sharePhoto(file, me)
      setFile(null)
      await load()
    } catch (err) {
      setError(friendly(err, t))
    } finally {
      setBusy(false)
    }
  }

  async function remove(id) {
    if (!window.confirm(t('sharePhotos.confirmDelete'))) return
    setError('')
    try {
      await api.deletePhoto(id)
      await load()
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  return (
    <div className="stack">
      <h2>{t('sharePhotos.title')}</h2>
      <p className="small muted">{t('sharePhotos.hint')}</p>
      {!file && (
        <label className="btn primary">
          {t('sharePhotos.choose')}
          <input
            type="file"
            accept="image/*"
            aria-label={t('sharePhotos.chooseLabel')}
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) { setError(''); setFile(f) }
            }}
          />
        </label>
      )}
      {file && (
        <div className="card stack">
          {preview && <img className="photo" src={preview} alt={t('sharePhotos.preview')} />}
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={share}>
              {busy ? t('sharePhotos.sharing') : t('sharePhotos.share')}
            </button>
            <button className="btn" disabled={busy} onClick={() => { setFile(null); setError('') }}>{t('sharePhotos.cancel')}</button>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <h3>{t('sharePhotos.mine')}</h3>
      {photos === null && <p className="muted">{t('common.loading')}</p>}
      {photos && photos.length === 0 && <p className="muted">{t('sharePhotos.empty')}</p>}
      <div className="grid2">
        {(photos ?? []).map((p) => (
          <div key={p.id} className="card stack">
            {p.url
              ? <img className="photo" src={p.url} alt={t('sharePhotos.photoAlt')} />
              : <div className="photo" aria-hidden="true" style={{ height: 120 }} />}
            <div className="small muted">{t(statusKey(p))}</div>
            {p.status === 'pending' && (
              <button className="btn small danger" onClick={() => remove(p.id)}>{t('sharePhotos.delete')}</button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
