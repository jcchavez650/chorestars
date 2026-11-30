import { assertEquals } from 'jsr:@std/assert@1'
import { validateKid, kidEmail } from './validate.ts'

Deno.test('accepts a good username and 6-digit pin', () => {
  assertEquals(validateKid({ display_name: 'Maya', username: 'Maya_1', pin: '123456' }), {
    ok: true, value: { display_name: 'Maya', username: 'maya_1', pin: '123456' },
  })
})
Deno.test('rejects a short username', () => {
  assertEquals(validateKid({ display_name: 'M', username: 'ab', pin: '123456' }).ok, false)
})
Deno.test('rejects a 4-digit pin and letters in pin', () => {
  assertEquals(validateKid({ display_name: 'M', username: 'maya', pin: '1234' }).ok, false)
  assertEquals(validateKid({ display_name: 'M', username: 'maya', pin: '12345a' }).ok, false)
})
Deno.test('rejects a blank display name', () => {
  assertEquals(validateKid({ display_name: '  ', username: 'maya', pin: '123456' }).ok, false)
})
Deno.test('kid email is synthetic and lowercase', () => {
  assertEquals(kidEmail('Maya'), 'maya@kids.chorestars.invalid')
})
