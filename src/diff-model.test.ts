import { assert, test } from 'orca/testing'
import { buildSides, splitAnchor, splitTwins, withEdits, findingLines, foldAround, hunkChanges, hunkOf, hunkRanges, isLower, modelLine, sameShared, zoneAnchors } from './diff-model'
import { fileStatus, isOneSided, type ReviewFile } from './format'

const file: ReviewFile = {
  path: 'a.ts',
  hunks: [
    {
      header: '@@ -1,3 +1,3 @@',
      lines: [
        { type: 'ctx', oldNo: 1, newNo: 1, text: 'one' },
        { type: 'del', oldNo: 2, text: 'two' },
        { type: 'add', newNo: 2, text: 'TWO' },
        { type: 'ctx', oldNo: 3, newNo: 3, text: 'three' }
      ]
    },
    {
      header: '@@ -20,2 +20,3 @@',
      lines: [
        { type: 'ctx', oldNo: 20, newNo: 20, text: 'twenty' },
        { type: 'add', newNo: 21, text: 'new' },
        { type: 'ctx', oldNo: 21, newNo: 22, text: 'end' }
      ]
    }
  ]
}

test('sides: each side gets its lines, hunk headers on both, real numbers per model line', () => {
  const s = buildSides(file)
  assert.equal(s.original, '@@ -1,3 +1,3 @@\none\ntwo\nthree\n@@ -20,2 +20,3 @@\ntwenty\nend')
  assert.equal(s.modified, '@@ -1,3 +1,3 @@\none\nTWO\nthree\n@@ -20,2 +20,3 @@\ntwenty\nnew\nend')
  assert.deepEqual(s.oldNos, [undefined, 1, 2, 3, undefined, 20, 21])
  assert.deepEqual(s.newNos, [undefined, 1, 2, 3, undefined, 20, 21, 22])
  assert.deepEqual(s.headers, [1, 5])
  assert.equal(modelLine(s, 21), 7)
  assert.equal(modelLine(s, 10), undefined)
})

test('zones: a card sits under its last line; one the diff does not show goes to the end', () => {
  const s = buildSides(file)
  assert.deepEqual(
    zoneAnchors(s, [
      { id: 'a', line: 2 },
      { id: 'b', line: 20, endLine: 22 },
      { id: 'c', line: 50 }
    ]),
    [
      { id: 'a', afterLine: 3 },
      { id: 'b', afterLine: 8 },
      { id: 'c', afterLine: 8 }
    ]
  )
})

test('finding decoration ranges include shown code lines and skip hunk headers', () => {
  const s = buildSides(file)
  assert.deepEqual(findingLines(s, { line: 2, endLine: 21 }), [[3, 4], [6, 7]])
  assert.deepEqual(findingLines(s, { line: 21 }), [[7, 7]])
  assert.deepEqual(findingLines(s, { line: 10, endLine: 12 }), [])
})

test('hunk ranges on both sides, for focus dimming', () => {
  const s = buildSides(file)
  assert.deepEqual(hunkRanges(s), [
    { old: [1, 4], new: [1, 4] },
    { old: [5, 7], new: [5, 8] }
  ])
  assert.equal(hunkOf(s, 3), 0)
  assert.equal(hunkOf(s, 7), 1)
})

test('a file without hunks is empty', () => {
  const s = buildSides({ path: 'x.ts' })
  assert.equal(s.modified, '')
  assert.deepEqual(zoneAnchors(s, [{ id: 'a', line: 3 }]), [{ id: 'a', afterLine: 1 }])
})

test('new and deleted files are one side: a deleted file shows its old lines, numbered by old line, where its findings point', () => {
  const gone: ReviewFile = { path: 'gone.ts', hunks: [{ header: '@@ -1,3 +0,0 @@', lines: [1, 2, 3].map((n) => ({ type: 'del' as const, oldNo: n, text: `l${n}` })) }] }
  assert.equal(fileStatus(gone), 'deleted', 'from the hunks alone')
  const s = buildSides(gone)
  assert.equal(s.original, '@@ -1,3 +0,0 @@')
  assert.equal(s.modified, '@@ -1,3 +0,0 @@\nl1\nl2\nl3')
  assert.deepEqual(s.newNos, [undefined, 1, 2, 3])
  assert.deepEqual(findingLines(s, { line: 2, endLine: 3 }), [[3, 4]])
  assert.deepEqual(zoneAnchors(s, [{ id: 'f', line: 2 }]), [{ id: 'f', afterLine: 3 }])
  const added: ReviewFile = { path: 'new.ts', hunks: [{ header: '@@ -0,0 +1,2 @@', lines: [1, 2].map((n) => ({ type: 'add' as const, newNo: n, text: `n${n}` })) }] }
  assert.equal(fileStatus(added), 'added')
  assert.ok(isOneSided(added) && isOneSided(gone) && isOneSided({ status: 'untracked' }) && !isOneSided(file))
  assert.deepEqual(buildSides(added).newNos, [undefined, 1, 2])
})

test('split: shared lines pair up; a card inside a change goes to the change end', () => {
  const s = buildSides(file)
  // Headers and context, [original, modified] model lines.
  assert.deepEqual(s.pairs, [[1, 1], [2, 2], [4, 4], [5, 5], [6, 6], [7, 8]])
  // Under a context line followed by another shared line: right under it on both sides.
  assert.equal(splitAnchor(s, 4), 4)
  // Under "one" (model 2), which a change follows: under the change.
  assert.equal(splitAnchor(s, 2), 3)
  // Under an added line (TWO, model line 3), the change's last.
  assert.equal(splitAnchor(s, 3), 3)
  // Under "new" (model 7) in the second hunk.
  assert.equal(splitAnchor(s, 7), 7)
  // Past the last shared line.
  assert.equal(splitAnchor(s, 8), 8)
})

const hunk = (...lines: string[]) => {
  let oldNo = 0, newNo = 0
  return buildSides({ path: 'b.ts', hunks: [{ header: '@@ -1 +1 @@', lines: lines.map((l) => l[0] === '-' ? { type: 'del', oldNo: ++oldNo, text: l.slice(1) } : l[0] === '+' ? { type: 'add', newNo: ++newNo, text: l.slice(1) } : { type: 'ctx', oldNo: ++oldNo, newNo: ++newNo, text: l.slice(1) }) }] })
}

/** Every line one row of 20 px but those in `tall`, and one card of 100 px under line `line`: [twin line, twin px, room above the card]. */
const twin = (changes: ReturnType<typeof hunkChanges>, side: 'old' | 'new', line: number, tall: Record<string, number> = {}, width?: (n: number) => number) => {
  const [t] = splitTwins(changes, [{ side, line, px: 100 }], (side, n) => tall[side + n] ?? 20, width)
  return [t.line, t.px, t.pad]
}

test('split: a card gets a twin on its row on the other side, and none where that side has only filler', () => {
  const rows = (lines: string[], from: 'old' | 'new', count: number) => Array.from({ length: count }, (_, i) => twin(hunkChanges(hunk(...lines)), from, i + 1)[0])
  // Model line 1 is the hunk header. Rows: a|a, b|B, c, d, e|e.
  assert.deepEqual(rows([' a', '-b', '-c', '-d', '+B', ' e'], 'old', 6), [1, 2, 3, undefined, undefined, 4])
  assert.deepEqual(rows([' a', '-b', '-c', '-d', '+B', ' e'], 'new', 4), [1, 2, 3, 6])
  // Only added, then only deleted, at the end of the file.
  assert.deepEqual(rows([' a', '+x', '+y', ' b', '-z'], 'new', 5), [1, 2, undefined, undefined, 3])
  assert.deepEqual(rows([' a', '+x', '+y', ' b', '-z'], 'old', 4), [1, 2, 5, undefined])
})

test('split: rows follow the steps Monaco lines a change up in, not only the change', () => {
  // Old line 2 became new lines 2 to 5; the words old 2 and new 5 share put them on one row.
  const change = { originalStartLineNumber: 2, originalEndLineNumber: 2, modifiedStartLineNumber: 2, modifiedEndLineNumber: 5, charChanges: [
    { originalStartLineNumber: 2, originalStartColumn: 1, originalEndLineNumber: 2, originalEndColumn: 1, modifiedStartLineNumber: 2, modifiedStartColumn: 1, modifiedEndLineNumber: 5, modifiedEndColumn: 1 }
  ] }
  assert.deepEqual([2, 3, 4, 5, 6].map((n) => twin([change], 'new', n, {}, () => 20)[0]), [undefined, undefined, undefined, 2, 3])
  assert.equal(twin([change], 'old', 2, {}, () => 20)[0], 5)
})

test('split: under lines that wrap on one side only, the card and its twin start level', () => {
  // Rows: a|a, b|B, c|C, e|e.
  const change = hunkChanges(hunk(' a', '-b', '-c', '+B', '+C', ' e'))
  assert.deepEqual(twin(change, 'new', 4, { old3: 60 }), [4, 100, 40])
  assert.deepEqual(twin(change, 'new', 4, { new3: 60 }), [4, 140, 0])
  assert.deepEqual(twin(change, 'old', 3, { new3: 60 }), [3, 100, 40])
  assert.deepEqual(twin(change, 'new', 2, { old2: 40 }), [2, 100, 20])
  // One old line of three rows beside three new lines: the card under the second one still has old code beside it.
  const one = hunkChanges(hunk(' a', '-b', '+B', '+C', '+D', ' e'))
  assert.deepEqual([3, 4, 5].map((n) => twin(one, 'new', n, { old3: 60 })), [[3, 100, 40], [3, 100, 20], [undefined, 0, 0]])
  // A second card in the change counts from the first one, where the sides are level.
  assert.deepEqual(splitTwins(change, [{ side: 'new', line: 4, px: 100 }, { side: 'old', line: 3, px: 50 }], (side, n) => side + n === 'old3' ? 60 : 20), [{ line: 4, px: 100, pad: 0 }, { line: 3, px: 90, pad: 0 }])
  // One that goes first of its row gets the difference, whichever side it is on.
  assert.deepEqual(splitTwins(change, [{ side: 'new', line: 3, px: 100 }, { side: 'old', line: 3, px: 20, first: true }], (side, n) => side + n === 'new3' ? 60 : 20), [{ line: 3, px: 100, pad: 0 }, { line: 3, px: 20, pad: 40 }])
})

test('split: the later of two lines is told by the rows, not by their numbers', () => {
  // Model line 1 is the hunk header. Rows: a|a, b|B, -|C, -|D, e|e.
  const change = hunkChanges(hunk(' a', '-b', '+B', '+C', '+D', ' e'))
  const newLower = (o: number, n: number) => isLower({ side: 'old', line: o }, { side: 'new', line: n }, change)
  assert.deepEqual([2, 3, 4, 5, 6].map((n) => newLower(3, n)), [false, false, true, true, true])
  // Level is not lower, from either side. Old 4 is `e`, beside new 6.
  assert.deepEqual([newLower(4, 5), newLower(4, 6), isLower({ side: 'new', line: 6 }, { side: 'old', line: 4 }, change)], [false, false, false])
})

test('focus view: unfolded lines are found again by their old number after a refresh', () => {
  // Model lines: 1 the header, 2 to 4 a, b, c.
  const was = hunk(' a', ' b', ' c', '+x')
  assert.deepEqual(sameShared(was, hunk('+n', '+m', ' a', ' b', ' c', '+x'), [2, 3]), [1, 4, 5])
  assert.deepEqual(sameShared(hunk('+n', ' a', ' b', ' c'), was, [4]), [3])
  // The line is changed now: it shows anyway.
  assert.deepEqual(sameShared(was, hunk(' a', '-b', '+B', ' c', '+x'), [3, 4]), [4])
  // Another old side: the same number is another line.
  assert.deepEqual(sameShared(was, hunk(' z', ' a', ' b', ' c', '+x'), [3]), [])
})

test('focus view: the longest run stays folded around the lines to show', () => {
  assert.deepEqual(foldAround([1, 12], []), [1, 12])
  assert.deepEqual(foldAround([1, 12], [6, 20]), [1, 6])
  assert.deepEqual(foldAround([1, 12], [1, 2, 3]), [4, 12])
  assert.deepEqual(foldAround([5, 7], [6, 5]), [5, 5])
})

test('a kept view that is read late keeps what the person changed meanwhile, and brings the rest', () => {
  type View = { opened: string[]; listCollapsed: boolean; tab?: string; lastFocused?: string; conversation?: true; folds?: Record<string, string> }
  const saved: View = { opened: ['a', 'b'], listCollapsed: true, tab: 'files', lastFocused: 'f1', folds: { a: 'shut', b: 'shut' } }
  // It opened with the defaults; then a card was chosen, and c folded and read.
  const was: View = { opened: [], listCollapsed: false }
  assert.deepEqual(withEdits(saved, was, { opened: ['c'], listCollapsed: false, lastFocused: 'f2', folds: { c: 'shut' } }),
    { opened: ['a', 'b', 'c'], listCollapsed: true, tab: 'files', lastFocused: 'f2', folds: { a: 'shut', b: 'shut', c: 'shut' } })
  // It was on screen already: what was taken back since is not brought again, and what another tab kept is.
  const shown: View = { opened: ['a'], listCollapsed: true, conversation: true, folds: { a: 'shut' } }
  assert.deepEqual(withEdits({ ...saved, conversation: true }, shown, { opened: [], listCollapsed: true, folds: {} }),
    { opened: ['b'], listCollapsed: true, tab: 'files', lastFocused: 'f1', folds: { b: 'shut' } })
})
