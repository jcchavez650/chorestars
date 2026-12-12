import { useEffect, useState } from 'react'
import { useT } from '../i18n/index.jsx'

const ROTATE_MS = 20_000

/** Rotating family photos. A photo that fails to load is skipped; paused (nothing shown) at night. */
export default function PhotoPanel({ photos, paused }) {
  const { t } = useT()
  const [index, setIndex] = useState(0)
  const [broken, setBroken] = useState(() => new Set())

  // A fresh list brings fresh signed URLs, so give every photo another chance.
  useEffect(() => { setBroken(new Set()) }, [photos])

  const shown = photos.filter((p) => !broken.has(p.id))
  const photo = shown.length ? shown[index % shown.length] : null

  useEffect(() => {
    if (paused || shown.length < 2) return undefined
    const id = setInterval(() => setIndex((i) => i + 1), ROTATE_MS)
    return () => clearInterval(id)
  }, [paused, shown.length])

  if (paused) return null
  if (!photo) {
    return (
      <aside className="k-photos k-photos-empty">
        <span className="k-photos-icon" aria-hidden="true">🖼️</span>
        <p>{t('kitchen.photosEmpty')}</p>
      </aside>
    )
  }
  return (
    <aside className="k-photos">
      <div className="k-photo-blur" style={{ backgroundImage: `url("${photo.url}")` }} aria-hidden="true" />
      <img key={photo.id} className="k-photo" src={photo.url} alt={t('kitchen.photoAlt')}
        onError={() => setBroken((b) => new Set(b).add(photo.id))} />
    </aside>
  )
}
