/** Camera button: a label wrapping a hidden file input, so on phones it opens the camera. */
export default function SubmitPhoto({ title, busy, onPhoto }) {
  return (
    <label className="btn small primary" aria-busy={busy}>
      {busy ? 'Sending…' : '📷 Send'}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={`Send photo for ${title}`}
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
