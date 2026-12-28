import { assert, test } from 'orca/testing'
import { asScroll, isSplit, placeLine, stillness, toggleAll, toggleFile, type ViewState } from './diff-model'

test('toggle: S switches the whole review and clears overrides; ⇧S flips one file', () => {
  let s: ViewState = { mode: 'unified', overrides: {} }
  s = toggleFile(s, 'a.ts')
  assert.ok(isSplit(s, 'a.ts'))
  assert.ok(!isSplit(s, 'b.ts'))
  assert.ok(isSplit({ mode: 'split', overrides: {} }, 'constructor'), 'a file named like an Object member')
  s = toggleAll(s)
  assert.deepEqual(s, { mode: 'split', overrides: {} })
  s = toggleFile(s, 'b.ts')
  assert.deepEqual(s, { mode: 'split', overrides: { 'b.ts': 'unified' } })
  s = toggleFile(s, 'b.ts') // back to the review's mode: no override left
  assert.deepEqual(s, { mode: 'split', overrides: {} })
})

test('asScroll: two offsets and a time from storage, anything else is no scroll', () => {
  assert.deepEqual(asScroll({ diff: 540, list: 12, at: 1 }), { diff: 540, list: 12, at: 1 })
  assert.deepEqual(asScroll({ diff: 0, list: 0, at: 5, extra: 1 }), { diff: 0, list: 0, at: 5 })
  const read = { file: 'a.ts', y: -20, line: 7, no: 31 }
  assert.deepEqual(asScroll({ diff: 0, list: 0, at: 5, read }), { diff: 0, list: 0, at: 5, read })
  for (const bad of [null, 'a.ts', { file: 'a.ts' }, { file: 1, y: 2 }]) assert.deepEqual(asScroll({ diff: 0, list: 0, at: 5, read: bad }), { diff: 0, list: 0, at: 5 })
  assert.deepEqual(asScroll({ diff: 0, list: 0, at: 5, tall: { 0: 340, 2: 18.5 } }), { diff: 0, list: 0, at: 5, tall: { 0: 340, 2: 18.5 } })
  for (const bad of [null, 'x', { 0: '340' }, { 0: -1 }]) assert.deepEqual(asScroll({ diff: 0, list: 0, at: 5, tall: bad }), { diff: 0, list: 0, at: 5 })
  for (const bad of [null, undefined, 3, 'x', {}, { diff: 1, at: 1 }, { diff: 1, list: 0 }, { diff: -1, list: 0, at: 1 }, { diff: NaN, list: 0, at: 1 }, { diff: '5', list: 0, at: 1 }]) assert.equal(asScroll(bad), undefined)
})

test('a place is found by its own number, and where that line is closed at the next one shown', () => {
  const newNos = [undefined, 9, 10, undefined, 80, 81]
  assert.equal(placeLine({ newNos }, { line: 40, no: 81 }), 6)
  assert.equal(placeLine({ newNos }, { line: 14, no: 30 }), 5)
  assert.equal(placeLine({ newNos }, { line: 40, no: 90 }), 6)
  assert.equal(placeLine({ newNos }, { line: 3 }), 3, 'a place an older build stored')
})

test('stillness: shows once the layout held still for the quiet time, or at the cap', () => {
  const still = stillness(150, 1500)
  assert.ok(!still('a', 0))
  assert.ok(!still('b', 100)) // a jump restarts the quiet time
  assert.ok(!still('b', 240))
  assert.ok(still('b', 250))
  const busy = stillness(150, 1500)
  let shown = false
  for (let t = 0; t <= 1500 && !shown; t += 50) shown = busy(String(t), t) // changes every frame
  assert.ok(shown)
  assert.ok(!stillness(150, 1500)('x', 10)) // the first call never shows: nothing has been still yet
})
