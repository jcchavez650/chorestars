import { useState } from 'react'
import * as api from '../api/index.js'
import { enablePush } from '../lib/push.js'

const MESSAGES = {
  enabled: 'Notifications are on for this phone. 🔔',
  denied: 'Notifications are blocked. Turn them on in your phone settings for this app.',
  'needs-home-screen': 'Add ChoreStars to your Home Screen to get notifications: tap Share, then "Add to Home Screen", and open it from there.',
  unsupported: "This browser can't show notifications.",
}

export default function NotifyButton() {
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
      <b>Notifications</b>
      {status ? <p className="small">{MESSAGES[status]}</p> : <p className="small muted">Get a buzz when something needs you.</p>}
      {status !== 'enabled' && <button className="btn" disabled={busy} onClick={turnOn}>Enable notifications</button>}
    </div>
  )
}
