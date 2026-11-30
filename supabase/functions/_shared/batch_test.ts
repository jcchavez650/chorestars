import { assertEquals } from 'jsr:@std/assert@1'
import { chunk } from './batch.ts'

Deno.test('chunk splits into batches of the given size', () => {
  assertEquals(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
  assertEquals(chunk([], 100), [])
})
