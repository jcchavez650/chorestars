import { assertEquals } from 'jsr:@std/assert@1'
import { hasCronSecret, CRON_HEADER } from './cron.ts'

const req = (value?: string) => new Request('https://x', { headers: value === undefined ? {} : { [CRON_HEADER]: value } })

Deno.test('accepts the matching secret', () => assertEquals(hasCronSecret(req('s3cret-value'), 's3cret-value'), true))
Deno.test('rejects a wrong, missing, or empty secret', () => {
  assertEquals(hasCronSecret(req('wrong-value!'), 's3cret-value'), false)
  assertEquals(hasCronSecret(req(), 's3cret-value'), false)
  assertEquals(hasCronSecret(req(''), ''), false)
  assertEquals(hasCronSecret(req('x'), undefined), false)
})
