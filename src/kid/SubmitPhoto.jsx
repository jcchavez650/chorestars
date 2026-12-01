import { useT } from '../i18n/index.jsx'

/** Camera button: a label wrapping a hidden file input, so on phones it opens the camera. */
export default function SubmitPhoto({ title, busy, onPhoto }) {
  const { t } = useT()
  return (
    <label className="btn small primary" aria-busy={busy}>
      {busy ? t('photo.sending') : t('photo.send')}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={t('photo.sendFor', { title })}
        disabled={busy}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onPhoto(file)
        }}
      />
    </label>
  )
}
