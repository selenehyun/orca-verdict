import { assert, test } from 'orca/testing'
import { buildSides, splitAnchor, splitRow, findingLines, hunkOf, hunkRanges, modelLine, zoneAnchors } from './diff-model'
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

test('split: shared lines pair up; a card inside a change goes to the change end on both sides, so neither side paints over code', () => {
  const s = buildSides(file)
  // Headers and context, [original, modified] model lines.
  assert.deepEqual(s.pairs, [[1, 1], [2, 2], [4, 4], [5, 5], [6, 6], [7, 8]])
  // Under a context line followed by another shared line: right under it on both sides.
  assert.deepEqual(splitAnchor(s, 4), { orig: 4, mod: 4 })
  // Under "one" (model 2), which a change follows: under the change, on both sides.
  assert.deepEqual(splitAnchor(s, 2), { orig: 3, mod: 3 })
  // Under an added line (TWO, model line 3): after the change on both sides (left: "two", right: "TWO").
  assert.deepEqual(splitAnchor(s, 3), { orig: 3, mod: 3 })
  // Under "new" (model 7) in the second hunk: the left has no line there, so its twin goes under "twenty".
  assert.deepEqual(splitAnchor(s, 7), { orig: 6, mod: 7 })
  // Past the last shared line: under each side's last line.
  assert.deepEqual(splitAnchor(s, 8), { orig: 7, mod: 8 })
})

test('split: a card under a deleted row gets a twin on the same row on the right, or the change end when the right is shorter', () => {
  const s = buildSides(file)
  // Original 3 ("two") is the first row of its change; the right's first row there is model 3 ("TWO").
  assert.equal(splitRow(s, 3), 3)
  const long = buildSides({ path: 'b.ts', hunks: [{ header: '@@ -1,4 +1,2 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'a' }, { type: 'del', oldNo: 2, text: 'b' }, { type: 'del', oldNo: 3, text: 'c' }, { type: 'del', oldNo: 4, text: 'd' }, { type: 'add', newNo: 2, text: 'B' }, { type: 'ctx', oldNo: 5, newNo: 3, text: 'e' }] }] })
  // Three deleted rows against one added: the third one's twin goes under the change's last right line.
  assert.equal(splitRow(long, 5), 3)
  assert.equal(splitRow(long, 3), 3)
  // A shared line after one deleted and two added rows: its own row on the right ("e" is right model 5).
  const grown = buildSides({ path: 'c.ts', hunks: [{ header: '@@ -1,3 +1,4 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'a' }, { type: 'del', oldNo: 2, text: 'b' }, { type: 'add', newNo: 2, text: 'X' }, { type: 'add', newNo: 3, text: 'Y' }, { type: 'ctx', oldNo: 3, newNo: 4, text: 'e' }] }] })
  assert.equal(splitRow(grown, 4), 5)
})

test('split: a box under an added row gets a twin on the same row on the left, or the change end when the left is shorter', () => {
  const long = buildSides({ path: 'b.ts', hunks: [{ header: '@@ -1,4 +1,2 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'a' }, { type: 'del', oldNo: 2, text: 'b' }, { type: 'del', oldNo: 3, text: 'c' }, { type: 'del', oldNo: 4, text: 'd' }, { type: 'add', newNo: 2, text: 'B' }, { type: 'ctx', oldNo: 5, newNo: 3, text: 'e' }] }] })
  // "B" (model 3) sits on the row of "b" (original 3).
  assert.equal(splitRow(long, 3, 'new'), 3)
  // A new file: the left has only the hunk header, so every twin goes under it.
  const added = buildSides({ path: 'n.ts', hunks: [{ header: '@@ -0,0 +1,3 @@', lines: [1, 2, 3].map((n) => ({ type: 'add' as const, newNo: n, text: `l${n}` })) }] })
  assert.equal(splitRow(added, 3, 'new'), 1)
})
