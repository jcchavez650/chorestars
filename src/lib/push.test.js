import { vi } from 'vitest'
import { enablePush, urlBase64ToUint8Array } from './push.js'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Mobile Safari/537.36'

function env({ ua = android, standalone = false, sw = true, pushManager = true, permission = 'granted' } = {}) {
  const subscription = { toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }) }
  const reg = { pushManager: { getSubscription: vi.fn(async () => null), subscribe: vi.fn(async () => subscription) } }
  const nav = { userAgent: ua, platform: 'iPhone', maxTouchPoints: 5, standalone, ...(sw ? { serviceWorker: { ready: Promise.resolve(reg) } } : {}) }
  const win = {
    matchMedia: () => ({ matches: standalone }),
    ...(pushManager ? { PushManager: function () {} } : {}),
    Notification: { requestPermission: vi.fn(async () => permission) },
  }
  return { nav, win, reg, subscription }
}

test('iPhone Safari outside the home screen needs the app added first', async () => {
  const { nav, win } = env({ ua: iphone, pushManager: false })
  expect(await enablePush({ nav, win, vapidKey: 'BA', save: vi.fn() })).toBe('needs-home-screen')
})

test('no service worker means unsupported', async () => {
  const { nav, win } = env({ sw: false })
  expect(await enablePush({ nav, win, vapidKey: 'BA', save: vi.fn() })).toBe('unsupported')
})

test('denied permission is reported', async () => {
  const { nav, win } = env({ permission: 'denied' })
  expect(await enablePush({ nav, win, vapidKey: 'BA', save: vi.fn() })).toBe('denied')
})

test('granted permission subscribes and saves the subscription', async () => {
  const { nav, win, reg, subscription } = env({ ua: iphone, standalone: true })
  const save = vi.fn()
  expect(await enablePush({ nav, win, vapidKey: 'BA', save })).toBe('enabled')
  expect(reg.pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
  expect(save).toHaveBeenCalledWith(subscription)
})

test('urlBase64ToUint8Array decodes a VAPID key', () => {
  expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3])
})
