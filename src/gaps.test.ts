import { assert, test } from 'orca/testing'
import { buildSides } from './diff-model'
import type { Hunk, ReviewFile } from './format'
import { fits, gapsOf, openedEdge, openGaps, plainReason, pullWay } from './gaps'
import { gitFileAt } from './git'
import { GhError } from './github'
import { coded } from './i18n'

/** Hunks of ' ', '-' and '+' lines, each after its header. */
function hunks(...all: [header: string, ...lines: string[]][]): Hunk[] {
  return all.map(([header, ...lines]) => {
    const [, o, n] = /-(\d+)\S* \+(\d+)/.exec(header)!.map(Number)
    let [old, now] = [o, n]
    return { header, lines: lines.map((l) => (l[0] === '-' ? { type: 'del', text: l.slice(1), oldNo: old++ } : l[0] === '+' ? { type: 'add', text: l.slice(1), newNo: now++ } : { type: 'ctx', text: l.slice(1), oldNo: old++, newNo: now++ })) }
  })
}
const none = () => undefined
const lines = (n: number, word = 'line') => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`)

test('a closed edge chooses the first movement beyond the click and keeps it until release', () => {
  const shut = { top: 0, bottom: 0 }
  assert.equal(pullWay(shut, 'top', -2), undefined)
  assert.equal(pullWay(shut, 'top', -3), -1)
  assert.equal(pullWay(shut, 'top', 3), 1)
  assert.equal(pullWay(shut, 'top', -30, 1), 1)
})

test('grabbing an open edge uses its own remembered way', () => {
  const open = openedEdge(openedEdge({ top: 0, bottom: 0 }, 'top', 3, 1), 'bottom', 2, -1)
  assert.equal(pullWay(open, 'top', -20), 1)
  assert.equal(pullWay(open, 'bottom', 20), -1)
})

test('lines opened without dragging use the direction away from their gap', () => {
  const open = openedEdge(openedEdge({ top: 0, bottom: 0 }, 'top', 2), 'bottom', 1)
  assert.equal(pullWay(open, 'top', 20), -1)
  assert.equal(pullWay(open, 'bottom', -20), 1)
})

test('folding the last line forgets that edge’s direction alone', () => {
  const open = { top: 3, bottom: 1, ways: { top: 1, bottom: -1 } } as const
  const folded = openedEdge(open, 'top', 0)
  assert.deepEqual(folded, { top: 0, bottom: 1, ways: { bottom: -1 } })
  assert.equal(pullWay(folded, 'top', -20), -1)
  assert.equal(pullWay(folded, 'bottom', 20), -1)
})

test('a gap counts the lines before each hunk, with the numbers of both sides', () => {
  const all = hunks(['@@ -4,2 +4,3 @@', ' a', '+b', ' c'], ['@@ -11,2 +12,1 @@', ' d', '-e'], ['@@ -13,1 +13,1 @@', ' f'], ['@@ -20,0 +21,1 @@', '+g'], ['@@ -24,1 +24,0 @@', '-h'])
  assert.deepEqual(gapsOf(all), [
    { old: 1, new: 1, size: 3 },
    { old: 6, new: 7, size: 5 },
    undefined,
    { old: 14, new: 14, size: 7 },
    { old: 21, new: 22, size: 3 }
  ])
})

test('no gap where the hunks do not fit together or start the file', () => {
  assert.deepEqual(gapsOf(hunks(['@@ -1,1 +1,1 @@', ' a'], ['@@ -9,1 +10,1 @@', ' b'])), [undefined, undefined])
  assert.deepEqual(gapsOf([{ header: '@@ -0,0 +1,1 @@', lines: [{ type: 'add', newNo: 1, text: 'a' }] }]), [undefined])
  assert.deepEqual(gapsOf([{ header: 'broken', lines: [{ type: 'add', newNo: 5, text: 'a' }] }]), [undefined])
})

// 50 lines are skipped, line 2 is new: the numbers of the two sides are one apart.
const text = lines(60)
const file: ReviewFile = { path: 'a.ts', status: 'modified', hunks: hunks(['@@ -1,1 +1,2 @@', ' line 1', '+new'], ['@@ -52,1 +53,1 @@', ' line 52']) }
const shown = (top: number, bottom: number) => openGaps(file, text, 'old', new Map([[1, { top, bottom }]]), (_, gap) => (top + bottom >= gap.size ? `fold ${gap.size}` : undefined))

test('steps open from both ends around the row until they meet', () => {
  const sides = buildSides(shown(20, 20))
  assert.deepEqual(sides.headers, [1, 24])
  assert.equal(sides.modified.split('\n')[23], '@@ -52,1 +53,1 @@')
  assert.deepEqual([sides.newNos[3], sides.newNos[22], sides.newNos[24], sides.newNos[43], sides.newNos[44]], [3, 22, 33, 52, 53])
  assert.deepEqual([sides.oldNos[2], sides.oldNos[21], sides.oldNos[23], sides.oldNos[42], sides.oldNos[43]], [2, 21, 32, 51, 52])
  assert.deepEqual([sides.modified.split('\n')[22], sides.modified.split('\n')[24]], ['line 21', 'line 32'])
})

test('all open, each line shows once, under a row that says so', () => {
  for (const [top, bottom] of [[50, 0], [20, 40]]) {
    const sides = buildSides(shown(top, bottom))
    assert.deepEqual(sides.headers, [1, 4])
    assert.equal(sides.modified.split('\n')[3], 'fold 50')
    assert.deepEqual(sides.newNos.slice(4), Array.from({ length: 51 }, (_, i) => i + 3))
    assert.equal(sides.original.split('\n').slice(3).join(), lines(52).slice(1).join())
  }
  assert.equal(file.hunks![1].lines.length, 1, 'the review keeps its own hunks')
})

test('while an edge is held, the row stays between its lines, all open or not', () => {
  const sides = buildSides(openGaps(file, text, 'old', new Map([[1, { top: 20, bottom: 30, held: true }]]), none))
  assert.deepEqual(sides.headers, [1, 24])
  assert.deepEqual([sides.newNos[22], sides.newNos[24]], [22, 23])
})

test('the lines of the new side open with the numbers of both', () => {
  const now = ['line 1', 'new', ...lines(60).slice(1)]
  const open = openGaps(file, now, 'new', new Map([[1, { top: 1, bottom: 0 }]]), none)
  assert.deepEqual(open.hunks![0].lines.at(-1), { type: 'ctx', oldNo: 2, newNo: 3, text: 'line 2' })
})

test('a text of another version does not fit', () => {
  assert.equal(fits(text, file.hunks!, 'oldNo'), true)
  assert.equal(fits(text.map((l) => `${l}\r`), file.hunks!, 'oldNo'), true)
  assert.equal(fits(['one more', ...text], file.hunks!, 'oldNo'), false)
  assert.equal(fits(text.slice(0, 40), file.hunks!, 'oldNo'), false, 'too short')
})

test('a file that could not be read says why and what to do, without the words of git', async () => {
  const gone = 'a'.repeat(40)
  const said = (ref: string, path: string) => gitFileAt(process.cwd(), ref, path).then(() => '', (e: Error) => plainReason(e.message))
  const fetchIt = 'commit not found here. Run git fetch.'
  assert.equal(await said(`${gone}...HEAD`, 'README.md'), fetchIt)
  assert.equal(await said(gone, 'README.md'), fetchIt)
  assert.equal(await said(gone, 'not/on/disk.ts'), fetchIt)
  assert.equal(await said('HEAD', 'not/on/disk.ts'), 'another file version. Open the file.')
  assert.equal(plainReason('git cat-file failed: stdout maxBuffer length exceeded'), 'file too large. Open the file.')
  assert.equal(plainReason(coded('error.noSource')), 'file not in the review. Open the file.')
  assert.equal(plainReason(new GhError('notFound', 'HTTP 404').message), 'gh has no access. Run gh auth status.')
  assert.equal(plainReason(new GhError('network', 'error connecting to api.github.com').message), "Couldn't reach GitHub. Try again.")
  assert.equal(plainReason(new GhError('auth', '').message), "gh isn't signed in to GitHub. Run gh auth login in a terminal, then refresh.", 'says what to do as it is')
  assert.equal(plainReason('git merge-base failed: fatal: detected dubious ownership'), "Couldn't read the file. Try again.")
})
