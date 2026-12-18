import { assert, test } from 'orca/testing'
import { isSplit, toggleAll, toggleFile, type ViewState } from './diff-view'

test('toggle: S switches the whole review and clears overrides; ⇧S flips one file', () => {
  let s: ViewState = { mode: 'unified', overrides: {} }
  s = toggleFile(s, 'a.ts')
  assert.ok(isSplit(s, 'a.ts'))
  assert.ok(!isSplit(s, 'b.ts'))
  s = toggleAll(s)
  assert.deepEqual(s, { mode: 'split', overrides: {} })
  s = toggleFile(s, 'b.ts')
  assert.deepEqual(s, { mode: 'split', overrides: { 'b.ts': 'unified' } })
  s = toggleFile(s, 'b.ts') // back to the review's mode: no override left
  assert.deepEqual(s, { mode: 'split', overrides: {} })
})
