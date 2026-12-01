import { useState } from 'react'
import * as api from '../api/index.js'
import { enablePush } from '../lib/push.js'
import { useT } from '../i18n/index.jsx'


export default function NotifyButton() {
  const { t } = useT()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  async function turnOn() {
    setBusy(true)
    try {
      setStatus(await enablePush({ save: api.savePushSubscription }))
    } catch {
      setStatus('unsupported')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <b>{t('notify.title')}</b>
      {status ? <p className="small">{t(`notify.${status}`)}</p> : <p className="small muted">{t('notify.pitch')}</p>}
      {status !== 'enabled' && <button className="btn" disabled={busy} onClick={turnOn}>{t('notify.enable')}</button>}
    </div>
  )
}
