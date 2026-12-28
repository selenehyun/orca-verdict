import assert from 'node:assert/strict'
import test from 'node:test'
import { requestBody } from './wire.mjs'

test('a frame message Orca refuses is refused here too', () => {
  const tooLarge = { code: 'too_large' }
  assert.equal(requestBody({ text: 'x' }), '{"text":"x"}')
  requestBody({ text: '\n'.repeat(65_000) }) // counted as text, not as the longer JSON
  assert.throws(() => requestBody({ text: 'x'.repeat(66_000) }), tooLarge)
  assert.throws(() => requestBody({ text: '가'.repeat(22_000) }), tooLarge)
  requestBody({ ids: Array(9_000).fill('a') })
  assert.throws(() => requestBody({ ids: Array(10_001).fill('a') }), tooLarge)
})
