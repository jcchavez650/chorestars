import { assertEquals } from 'jsr:@std/assert@1'
import { isGone, EVENTS } from './push.ts'

Deno.test('404 and 410 mean the subscription is gone', () => {
  assertEquals([404, 410, 500, 201].map(isGone), [true, true, false, false])
})
Deno.test('only known events are accepted', () => {
  assertEquals(EVENTS.includes('submission_pending'), true)
  assertEquals(EVENTS.includes('photo_pending'), true)
  assertEquals(EVENTS.includes('photo_decided'), true)
  assertEquals(EVENTS.includes('drop_tables' as never), false)
})
