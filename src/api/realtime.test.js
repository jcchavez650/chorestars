// @vitest-environment node
// Uses the real Supabase client (not mocked): two screens subscribing to the same family must not crash.
import { subscribeFamily } from './index.js'

test('two live-update subscriptions for the same family can coexist', () => {
  const offs = []
  expect(() => {
    offs.push(subscribeFamily('f1', () => {}))
    offs.push(subscribeFamily('f1', () => {}))
  }).not.toThrow()
  offs.forEach((off) => off())
})
