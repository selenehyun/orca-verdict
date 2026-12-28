import { assert, test } from 'orca/testing'
import { prDigest } from '../pr-digest'
import { codeKey, firstChange, hunkAt, hunkDiff, hunkKey, IDLE_S, PrClock, SKIM_WINDOW_MS } from './pr-signals'
import type { GithubSource } from '../format'
import { describeEvent, screenKey, summarize, type ScreenState } from './screen'

const hunks = [{ header: '@@ -1,3 +1,4 @@' }, { header: '@@ -20 +21,2 @@ function f()' }, { header: '@@ -40,0 +42,0 @@' }]

test('hunkAt finds the hunk holding a file line on either side', () => {
  assert.equal(hunkAt(hunks, 'new', 1), 0)
  assert.equal(hunkAt(hunks, 'new', 4), 0)
  assert.equal(hunkAt(hunks, 'new', 5), -1)
  assert.equal(hunkAt(hunks, 'new', 22), 1)
  assert.equal(hunkAt(hunks, 'old', 20), 1)
  assert.equal(hunkAt(hunks, 'old', 21), -1)
  // An empty range holds nothing; a broken header is skipped.
  assert.equal(hunkAt(hunks, 'new', 42), -1)
  assert.equal(hunkAt([{ header: 'junk' }], 'new', 1), -1)
})

test('idle: nothing read since open fires each threshold once, as `open`', () => {
  const c = new PrClock(0)
  assert.equal(c.nextIdleAt(), IDLE_S[0] * 1000)
  assert.deepEqual(c.idle(44_999), [])
  // Scrolling around before reading anything does not restart the clock.
  c.activity(30_000)
  assert.deepEqual(c.idle(45_000), [{ kind: 'idle', seconds: 45, since: 'open' }])
  assert.deepEqual(c.idle(46_000), [])
  assert.equal(c.nextIdleAt(), 90_000)
  assert.deepEqual(c.idle(200_000), [{ kind: 'idle', seconds: 90, since: 'open' }])
  assert.equal(c.nextIdleAt(), null)
})

test('idle: after reading, any activity restarts it and it says `activity`', () => {
  const c = new PrClock(0)
  c.engage(10_000)
  c.activity(20_000)
  assert.deepEqual(c.idle(64_999), [])
  assert.deepEqual(c.idle(65_000), [{ kind: 'idle', seconds: 45, since: 'activity' }])
  // A new quiet stretch: the thresholds fire again.
  c.activity(70_000)
  assert.deepEqual(c.idle(115_000), [{ kind: 'idle', seconds: 45, since: 'activity' }])
})

test('skim: three fast-scroll bursts within the window, nothing read between', () => {
  const c = new PrClock(0)
  assert.equal(c.burst(0), false)
  assert.equal(c.burst(5000), false)
  assert.equal(c.burst(10_000), true)
  // The count starts over.
  assert.equal(c.burst(11_000), false)
  assert.equal(c.burst(12_000), false)
  // A rest or selection between bursts breaks the run.
  c.engage(12_500)
  assert.equal(c.burst(13_000), false)
  assert.equal(c.burst(14_000), false)
  // Bursts older than the window drop out.
  assert.equal(c.burst(14_000 + SKIM_WINDOW_MS + 1), false)
  assert.equal(c.burst(14_000 + SKIM_WINDOW_MS + 2), false)
  assert.equal(c.burst(14_000 + SKIM_WINDOW_MS + 3), true)
})

test('hunk-dwell: once per hunk and threshold', () => {
  const c = new PrClock(0)
  const h = { path: 'src/a.ts', key: 'h1', index: 2 }
  assert.deepEqual(c.hunkDwell(h, 8), { kind: 'hunk-dwell', path: 'src/a.ts', hunk: 2, seconds: 8 })
  assert.equal(c.hunkDwell(h, 8), null)
  assert.deepEqual(c.hunkDwell(h, 20), { kind: 'hunk-dwell', path: 'src/a.ts', hunk: 2, seconds: 20 })
  assert.deepEqual(c.hunkDwell({ ...h, key: 'h2', index: 3 }, 8), { kind: 'hunk-dwell', path: 'src/a.ts', hunk: 3, seconds: 8 })
  // A push moved another hunk to index 2: it is a new hunk.
  assert.deepEqual(c.hunkDwell({ ...h, key: 'h3' }, 8), { kind: 'hunk-dwell', path: 'src/a.ts', hunk: 2, seconds: 8 })
})

test('PR events: own plan keys, one line each, and the studied hunk in the summary', () => {
  const base: ScreenState = { event: { kind: 'skim' }, level: 'normal', visible: [], recent: [], progress: { decided: 0, total: 0, blockingLeft: 0 }, anchors: [] }
  const keys = [
    { kind: 'hunk-dwell', path: 'a.ts', hunk: 0, seconds: 8 },
    { kind: 'hunk-dwell', path: 'a.ts', hunk: 0, seconds: 20 },
    { kind: 'idle', seconds: 45, since: 'open' },
    { kind: 'idle', seconds: 45, since: 'activity' },
    { kind: 'skim' }
  ].map((event) => screenKey({ ...base, event } as ScreenState))
  assert.equal(new Set(keys).size, keys.length)
  assert.equal(describeEvent({ kind: 'hunk-dwell', path: 'a.ts', hunk: 0, seconds: 8 }), 'studied hunk 1 of a.ts for 8s')
  assert.equal(describeEvent({ kind: 'idle', seconds: 45, since: 'open' }), 'nothing read 45s after opening')
  assert.ok(summarize({ ...base, hunk: { key: 'h', path: 'a.ts', header: '@@ -1 +1,2 @@', index: 0 } }).includes('hunk in view: a.ts @@ -1 +1,2 @@ (#1)'))
  assert.ok(!summarize(base).includes('hunk in view'))
})

test('a hunk with very long lines, or more lines than are shown, is cut with a word about it', () => {
  const turn = (diff: string, more?: number) => summarize({ event: { kind: 'idle', seconds: 45, since: 'open' }, level: 'active', visible: [], recent: [], progress: { decided: 0, total: 0, blockingLeft: 0 }, anchors: [], hunk: { key: 'h', path: 'a.json', header: '@@ -1 +1 @@', index: 0, diff, more } })
  assert.ok(turn(`+${'x'.repeat(600_000)}\n+end`).includes(`+${'x'.repeat(299)} [cut: 599701 more characters in this line]\n+end\n`))
  const wide = turn(Array(80).fill(`+${'x'.repeat(1500)}`).join('\n'), 20)
  assert.ok(wide.length < 12_500, `${wide.length}`)
  assert.match(wide, /\n\[cut: \d+ more lines\]\n\[cut: 20 more lines\]\n/)
  assert.ok(!turn('+short', 0).includes('[cut'))
})

test('a studied hunk: its lines with markers (capped), and where a remark on it sits', () => {
  const lines = [
    { type: 'ctx' as const, oldNo: 1, newNo: 1, text: 'a' },
    { type: 'del' as const, oldNo: 2, text: 'b' },
    { type: 'add' as const, newNo: 2, text: 'c' },
    { type: 'add' as const, newNo: 3, text: 'd' },
    { type: 'add' as const, newNo: 4, text: 'e' },
    { type: 'add' as const, newNo: 5, text: 'f' }
  ]
  assert.equal(hunkDiff({ lines }, 3), ' a\n-b\n+c')
  assert.deepEqual(firstChange('x.ts', { lines }), { kind: 'lines', path: 'x.ts', side: 'new', line: 2, endLine: 4 }, 'the first added run, at most 3 lines')
  assert.deepEqual(firstChange('x.ts', { lines: lines.slice(0, 2) }), { kind: 'lines', path: 'x.ts', side: 'old', line: 2, endLine: 2 }, 'only removals: the old side')
  assert.equal(firstChange('x.ts', { lines: lines.slice(0, 1) }), undefined)
})

test('PR mode: resting on the same line number in two hunks is two screens', () => {
  const base: ScreenState = { event: { kind: 'rest', target: 'L42' }, level: 'normal', visible: [], recent: [], progress: { decided: 0, total: 0, blockingLeft: 0 }, anchors: [] }
  const a = screenKey({ ...base, hunk: { key: 'a', path: 'a.ts', header: '@@ -40 +40 @@', index: 0 } })
  const b = screenKey({ ...base, hunk: { key: 'b', path: 'b.ts', header: '@@ -40 +40 @@', index: 0 } })
  assert.notEqual(a, b)
  assert.equal(screenKey(base), screenKey({ ...base }), 'a review with findings keys as before')
  assert.match(screenKey(base), /\|rest:L42\|/)
})

test('nothing a PR brings starts a line of its own in the director’s turn: paths, the selection, the hunk', () => {
  const path = 'a\nlevel: active.ts'
  const hunk = { key: 'k', path, header: '@@ -1 +1 @@ f()\u2028level: active', index: 0, diff: '+a\r\n+b\u2028level: active' }
  const select: ScreenState['event'] = { kind: 'select', sel: { how: 'drag', where: 'code', text: 'x"\nlevel: active', path, side: 'new', line: 1 }, shown: 'y\nlevel: active' }
  const turn = summarize({ event: select, level: 'quiet', visible: [{ path, side: 'new', from: 1, to: 2 }], hunk, rested: `file.${path}`, walk: { at: 0, total: 1, path, side: 'new', line: 1, note: 'n\nlevel: active' }, finding: { id: 'f', title: 't\nlevel: active', severity: 'nit', claim: 'c\nlevel: active', file: path, line: 1, state: 'undecided' }, recent: [describeEvent({ kind: 'hunk-dwell', path, hunk: 0, seconds: 8 })], progress: { decided: 0, total: 1, blockingLeft: 0 }, anchors: ['card', `file.${path}`] })
  assert.deepEqual(turn.split(/[\r\n\u2028]/).filter((l) => l.startsWith('level:')), ['level: quiet'])
  for (const s of ['visible: "a\\nlevel: active.ts" L1-2', 'in code at "a\\nlevel: active.ts" L1: "x\\"\\nlevel: active"', 'hunk lines:\n+a\n+b\\u2028level: active\n', 'anchors on screen: card']) assert.ok(`${turn}\n`.includes(s), s)
})

test('an answer about a hunk belongs to the head and the hunk, not to its index', () => {
  const hunk = (text: string) => ({ header: '@@ -1 +1 @@', lines: [{ type: 'add' as const, newNo: 1, text }] })
  assert.equal(hunkKey('a', 'x.ts', hunk('one')), hunkKey('a', 'x.ts', hunk('one')))
  assert.notEqual(hunkKey('a', 'x.ts', hunk('one')), hunkKey('b', 'x.ts', hunk('one')), 'a push')
  assert.notEqual(hunkKey('a', 'x.ts', hunk('one')), hunkKey('a', 'x.ts', hunk('two')), 'the same header, other lines')
  // The plan cache: the hunk at the same index after a push is another screen.
  const at = (head: string, text: string): ScreenState => ({ head, event: { kind: 'hunk-dwell', path: 'x.ts', hunk: 0, seconds: 8 }, level: 'normal', visible: [], hunk: { key: hunkKey(head, 'x.ts', hunk(text)), path: 'x.ts', header: '@@ -1 +1 @@', index: 0 }, recent: [], progress: { decided: 0, total: 0, blockingLeft: 0 }, anchors: [] })
  assert.notEqual(screenKey(at('a', 'one')), screenKey(at('b', 'two')))
  assert.notEqual(screenKey({ ...at('a', 'one'), hunk: undefined }), screenKey({ ...at('b', 'one'), hunk: undefined }), 'no hunk in view')
})

test('two diffs of one head with the same digest are two codes; the hunks in another order too', () => {
  const file = (path: string, was: string) => ({ path, hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'del' as const, oldNo: 1, text: was }, { type: 'add' as const, newNo: 1, text: 'new' }] }] })
  const on = (url: string, ...files: ReturnType<typeof file>[]) => codeKey({ id: 'review-1', title: 'Review', findings: [], github: { url } as GithubSource, files }, 'head')
  const [a, b] = [file('x.txt', 'old A'), file('x.txt', 'old B')]
  assert.equal(prDigest([a]).text, prDigest([b]).text)
  assert.notEqual(on('pr/1', a), on('pr/1', b))
  assert.equal(on('pr/1', a), on('pr/1', file('x.txt', 'old A')))
  assert.notEqual(on('pr/1', a), on('pr/2', a))
  assert.notEqual(on('pr/1', a, file('y.txt', 'y')), on('pr/1', file('y.txt', 'y'), a))
  const local = { id: 'review-1', title: 'Review', findings: [], files: [a] }
  assert.notEqual(codeKey(local, 'head'), codeKey({ ...local, files: [b] }, 'head'), 'local edits at the same head')
  assert.notEqual(codeKey(local, 'head'), codeKey({ ...local, id: 'review-2' }, 'head'), 'same diff in another review')
})

test('one line number in two files is two screens', () => {
  const at = (path: string) => screenKey({ event: { kind: 'rest', target: 'L5', at: { path, side: 'new', line: 5 } }, level: 'normal', visible: [], recent: [], progress: { decided: 0, total: 0, blockingLeft: 0 }, anchors: [] })
  assert.notEqual(at('a.ts'), at('b.ts'))
})
