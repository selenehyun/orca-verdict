import assert from 'node:assert/strict'
import test from 'node:test'
import { highlightTiming } from './highlight-timing.mjs'

test('highlight duration starts at its first visible sample and restarts after a gap', () => {
  const frames = [
    { t: 0, n: 0 },
    { t: 1180, n: 1 },
    { t: 1200, n: 1 },
    { t: 1220, n: 0 },
  ]
  assert.deepEqual(highlightTiming(frames), { first: 1180, best: 20 })
  assert.deepEqual(highlightTiming([...frames, { t: 1400, n: 2 }, { t: 2600, n: 2 }]), { first: 1180, best: 1200 })
})
