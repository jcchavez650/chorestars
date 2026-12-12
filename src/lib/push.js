// Turning on phone notifications. Returns 'enabled' | 'denied' | 'needs-home-screen' | 'unsupported'.

export function urlBase64ToUint8Array(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

function isIOS(nav) {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
}

function isStandalone(nav, win) {
  return nav.standalone === true || win.matchMedia?.('(display-mode: standalone)').matches === true
}

export async function enablePush({
  nav = navigator,
  win = window,
  vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY,
  save,
} = {}) {
  // iPhones only allow web push for apps added to the Home Screen.
  if (isIOS(nav) && !isStandalone(nav, win)) return 'needs-home-screen'
  if (!nav.serviceWorker || !win.PushManager || !win.Notification || !vapidKey) return 'unsupported'

  const permission = await win.Notification.requestPermission()
  if (permission !== 'granted') return 'denied'

  const reg = await nav.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()
  const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) }))
  await save(sub)
  return 'enabled'
}

// Drop this device's push subscription (e.g. before it becomes the kitchen tablet). Never throws.
export async function disablePush({ nav = navigator, remove } = {}) {
  try {
    const reg = await nav.serviceWorker?.ready
    const sub = await reg?.pushManager?.getSubscription()
    if (!sub) return
    const endpoint = sub.endpoint
    await sub.unsubscribe()
    await remove?.(endpoint)
  } catch { /* best effort */ }
}
