// 새로고침's carry-over (src/gh-model.ts): the new diff and head in, the person's work kept.
import { assert, test } from 'orca/testing'
import { agentItems, type DiffLine, type Finding, parseReview, type Review, type ReviewFile, serializeReview } from './format'
import { carryAnchor, carryReview, changedFiles, fitted, partsOf } from './gh-model'
import { coded, codeOf } from './i18n'
import { mergeReview } from './merge'
import { verifyPlace } from './explain'

const file = (path: string, lines: string[], from = 1): ReviewFile => ({ path, hunks: [{ header: `@@ -0,0 +${from},${lines.length} @@`, lines: lines.map((text, i) => ({ type: 'add' as const, newNo: from + i, text })) }] })
const gh = (headSha: string) => ({ url: 'https://github.com/o/r/pull/1', owner: 'o', repo: 'r', number: 1, headSha, baseSha: 'b'.repeat(40) })
const finding = (over: Partial<Finding>): Finding => ({ id: 'f1', file: 'a.ts', line: 2, severity: 'important', title: 'T', message: 'M', thread: [], ...over }) as Finding

const old: Review = {
  version: 4,
  title: 'PR',
  summary: '',
  status: 'open',
  id: 'pr-1',
  github: gh('1'.repeat(40)),
  files: [file('a.ts', ['x', 'bad()']), file('b.ts', ['same'])],
  findings: [finding({ quote: 'bad()', decision: { state: 'accepted' } as Finding['decision'] }), finding({ id: 'f2', file: 'b.ts', line: 1, quote: 'same' })],
  notes: [{ id: 'n1', file: 'b.ts', line: 1, text: 'my note', at: 't' }]
} as unknown as Review
const fresh = { ...old, title: 'PR renamed', id: 'other', findings: [], notes: [], github: gh('2'.repeat(40)), files: [file('a.ts', ['new', 'x', 'bad()']), file('b.ts', ['same']), file('c.ts', ['added'])] } as Review

test('merging a streamed answer keeps its settled state on either side of the merge', () => {
  const state = (error?: string, answeredLive = 'y'): Review => ({
    ...old, findings: [finding({ explain: { steps: [], requests: [{ id: 'q', kind: 'more', at: 'x', ...(answeredLive ? { answeredLive } : {}), ...(error ? { error } : {}) }] } })]
  })
  const pending = state(coded('live.stopped'))
  const finished = state()
  const timedOut = state(coded('live.unfinished', { s: 45 }))
  const unsent = state(undefined, '')
  const error = (base: Review, disk: Review, tab: Review) => codeOf(mergeReview(base, disk, tab).findings[0]!.explain!.requests[0]!.error)
  assert.deepEqual([
    error(pending, pending, finished),
    error(pending, finished, pending),
    error(unsent, pending, finished),
    error(pending, pending, timedOut),
    error(pending, timedOut, pending),
    error(unsent, unsent, pending),
  ], [undefined, undefined, undefined, 'live.unfinished', 'live.unfinished', 'live.stopped'])
})

test('carryReview takes the new diff and head and keeps the id, decisions and notes', () => {
  const { review, changed } = carryReview(old, fresh)
  assert.equal(review.github!.headSha, '2'.repeat(40))
  assert.equal(review.id, 'pr-1')
  assert.equal(review.title, 'PR renamed') // a PR-URL review follows the PR's title
  assert.deepEqual(review.notes, old.notes)
  assert.deepEqual(review.findings[0]!.decision, { state: 'accepted' })
  assert.deepEqual(review.files, fresh.files)
  // a.ts changed and c.ts is new: their viewed marks clear; b.ts is the same diff and keeps its mark.
  assert.deepEqual(changed.sort(), ['a.ts', 'c.ts'])
})

test('a refresh keeps the very hunks of a file the push left alone, and takes the new ones where only a hunk head differs', () => {
  const hunks = (r: Review, i: number) => r.files[i]!.hunks
  assert.equal(hunks(carryReview(old, fresh).review, 1), hunks(old, 1))
  assert.notEqual(hunks(carryReview(old, fresh).review, 0), hunks(old, 0))
  const named = file('b.ts', ['same'])
  named.hunks![0]!.header += ' function b()'
  assert.equal(hunks(carryReview(old, { ...fresh, files: [fresh.files[0]!, named] } as Review).review, 1)![0]!.header, '@@ -0,0 +1,1 @@ function b()')
})

test('a finding on a changed file follows its quoted line; one on an unchanged file stays', () => {
  const { review } = carryReview(old, fresh)
  assert.equal(review.findings[0]!.line, 3)
  assert.equal(review.findings[1]!.line, 1)
})

test('a finding whose quoted line is gone cannot be carried: the new head is another round', () => {
  assert.equal(carryReview(old, fresh).lost, false)
  // line 2 is still in the diff, but holds other code now
  assert.equal(carryReview(old, { ...fresh, files: [file('a.ts', ['x', 'rewritten'])] } as Review).lost, true)
})

test('changedFiles sees dropped files', () => {
  assert.deepEqual(carryReview(old, { ...fresh, files: [old.files[0]!] } as Review).changed, ['b.ts'])
})

test('refresh marks prose citations stale when the uncommitted diff moves under the same commit', () => {
  const local: Review = {
    ...old, github: undefined, repo: { base: 'main', head: 'feature', readAt: '1'.repeat(40) },
    findings: [finding({ quote: 'bad()', thread: [{ id: 'reply', from: 'agent', at: 't', text: 'See a.ts:2.' }] })],
  }
  const next = { ...local, files: [file('a.ts', ['new', 'x', 'bad()']), local.files[1]!] }
  const { review } = carryReview(local, next)
  assert.equal(review.findings[0]!.thread[0]!.citationsStale, true)
})

test('a note follows its line like a finding; a range follows only when every line of it is still there', () => {
  const withNote = { ...old, notes: [{ id: 'n2', file: 'a.ts', line: 2, text: 'here', at: 't' }] } as Review
  assert.deepEqual(carryReview(withNote, fresh).review.notes.map((n) => n.line), [3])
  const range = { ...old, findings: [finding({ line: 1, endLine: 2, quote: 'x\nbad()' })] } as Review
  assert.equal(carryReview(range, { ...fresh, files: [file('a.ts', ['new', 'x', 'good()'])] } as Review).lost, true)
})

test('a finding seen outside the change, on a line no diff shows, is kept and moves with the lines added above it', () => {
  const outside = { ...old, findings: [finding({ kind: 'pre-existing', line: 200 })] } as Review
  const { review, lost } = carryReview(outside, fresh)
  assert.equal(lost, false)
  // a.ts's hunk grew from 2 to 3 lines above it.
  assert.equal(review.findings[0]!.line, 201)
})

test('a line the fresh diff now touches maps through it: kept as context, lost when deleted; the same text in another function is not it', () => {
  const ctx = (n: number, m: number, text: string) => ({ type: 'ctx' as const, oldNo: n, newNo: m, text })
  const hunk = (header: string, lines: DiffLine[]) => ({ path: 'a.ts', hunks: [{ header, lines }] })
  const outside = { ...old, findings: [finding({ kind: 'pre-existing', line: 31 })] } as Review // base line 29: a.ts's hunk added two lines
  const deleted = hunk('@@ -27,3 +27,1 @@', [ctx(27, 27, 'k'), { type: 'del', oldNo: 28, text: 'g' }, { type: 'del', oldNo: 29, text: 'g' }])
  assert.equal(carryReview(outside, { ...fresh, files: [deleted] } as Review).lost, true)
  const kept = hunk('@@ -27,3 +27,2 @@', [{ type: 'del', oldNo: 27, text: 'k' }, ctx(28, 27, 'y'), ctx(29, 28, 'z')])
  assert.equal(carryReview(outside, { ...fresh, files: [kept] } as Review).review.findings[0]!.line, 28)
  const twice = { ...old, files: [hunk('@@ -8,0 +9,3 @@', [{ type: 'add', newNo: 9, text: 'if (!a)' }, { type: 'add', newNo: 10, text: 'return null' }, { type: 'add', newNo: 11, text: '}' }])], findings: [finding({ line: 10, quote: 'return null' })] } as Review
  const other = hunk('@@ -68,3 +68,4 @@', [ctx(68, 68, 'if (!b)'), { type: 'add', newNo: 69, text: 'q()' }, ctx(69, 70, 'return null'), ctx(70, 71, '}')])
  assert.equal(carryReview(twice, { ...fresh, files: [other] } as Review).lost, true)
})

test('an explanation and an exact edit move with the code they name; where it changed, neither passes as confirmed', () => {
  const code = (id: string, line: number, over = {}) => ({ id, kind: 'code' as const, path: 'a.ts', ref: 'head' as const, line, note: 'n', ...over })
  const steps = [
    code('shown', 2),
    { id: 'trace', kind: 'trace' as const, hops: [{ path: 'a.ts', ref: 'head' as const, line: 2, note: 'n' }, { path: 'a.ts', ref: 'head' as const, line: 200, endLine: 202, note: 'n' }, { path: 'a.ts', ref: 'base' as const, line: 2, note: 'n' }, { path: 'other.ts', ref: 'head' as const, line: 2, note: 'n' }] },
    code('changed', 1)
  ]
  // On another file than the finding's: each place follows its own.
  const f = finding({ file: 'b.ts', line: 1, quote: 'same', edits: [{ path: 'a.ts', line: 2, before: 'bad()', after: 'good()' }, { path: 'a.ts', line: 1, before: 'x', after: 'y' }], explain: { steps, requests: [], answers: [{ id: 'a1', choice: 'why', at: 't', answer: 'Read `a.ts:2`', steps: [code('live', 2)] }] } })
  const next = { ...fresh, files: [file('a.ts', ['new', 'X', 'bad()']), file('b.ts', ['same'])] } as Review
  // `bad()`'s line above changed with it here, so its place is taken from a diff that keeps both.
  const carried = parseReview(serializeReview(carryReview({ ...old, findings: [f] }, fresh).review))
  if (!carried.ok) throw new Error(carried.errors.join('\n'))
  const kept = carried.review.findings[0]!
  assert.deepEqual(kept.explain!.steps.map((s) => (s.kind === 'code' ? s.line : s.kind === 'trace' ? s.hops.map((h) => [h.line, h.endLine]) : 0)), [3, [[3, undefined], [201, 203], [2, undefined], [2, undefined]], 2])
  assert.equal((kept.explain!.answers![0]!.steps[0] as { line: number }).line, 3)
  assert.equal(kept.explain!.answers![0]!.citationsStale, true)
  assert.equal(kept.explain!.answers![0]!.answer, 'Read `a.ts:2`')
  assert.deepEqual(kept.edits!.map((e) => e.line), [3, 2])
  const gone = carryReview({ ...old, findings: [f] }, next).review.findings[0]!
  assert.deepEqual(gone.edits!.map((e) => [e.line, e.unconfirmed]), [[2, true], [1, true]])
  assert.equal(verifyPlace(gone.explain!.steps[2] as never, 'new\nX\nbad()\n').ok, false)
})

test('lines the tab read into a refs-only review are no moved diff: an agent write under them keeps them, and a finding they do not show leaves only its file without', () => {
  const bare = { ...old, github: undefined, repo: { base: 'main', head: 'feature' }, files: [{ path: 'a.ts' }, { path: 'b.ts' }], findings: [finding({ quote: 'ad(' })], notes: [] } as unknown as Review
  const mine = { ...bare, files: old.files }
  const outside = { ...bare, status: 'fixing' as const }
  const merged = mergeReview(bare, outside, mine)
  assert.equal(merged.status, 'fixing')
  assert.deepEqual(merged.files.map((f) => f.hunks?.[0]!.lines.map((l) => l.text)), [['x', 'bad()'], ['same']])
  // The file now names another head: the lines read for the old one are not its diff.
  assert.deepEqual(mergeReview(bare, { ...outside, repo: { ...outside.repo!, headSha: '3'.repeat(40) } }, mine).files.map((f) => !!f.hunks), [false, false])
  const added = { ...outside, findings: [...outside.findings, finding({ id: 'f9', file: 'b.ts', line: 50 })] }
  assert.deepEqual(mergeReview(bare, added, mine).files.map((f) => !!f.hunks), [true, false])
})

test('a place no diff shows moves by the hunks above it, not to the same text elsewhere; once the merge base moved, what cannot be told no longer verifies', () => {
  const at = (path: string, ref: 'head' | 'base', line: number, snippet?: string) => ({ path, ref, line, note: 'n', ...(snippet ? { snippet } : {}) })
  const f = finding({ file: 'b.ts', line: 1, quote: 'same', edits: [{ path: 'a.ts', line: 200, before: 'bad()', after: 'good()' }], explain: { steps: [{ id: 's', kind: 'trace', hops: [at('a.ts', 'head', 200, 'bad()'), at('a.ts', 'head', 2), at('other.ts', 'head', 40), at('other.ts', 'base', 40, 'kept()')] }], requests: [] } })
  const hops = (to: Review) => (carryReview(based({ ...old, findings: [f] }, 'c'), to).review.findings[0]!.explain!.steps[0] as { hops: { line: number; unconfirmed?: true }[] }).hops.map((h) => [h.line, h.unconfirmed])
  assert.deepEqual(hops(based(fresh, 'c')), [[201, undefined], [3, undefined], [40, undefined], [40, undefined]])
  assert.deepEqual(hops(based(fresh, 'd')), [[200, true], [3, undefined], [40, true], [40, true]])
  assert.equal(verifyPlace({ ...at('other.ts', 'head', 1), unconfirmed: true }, 'anything\n').ok, false)
  assert.equal(carryReview({ ...old, findings: [f] }, fresh).review.findings[0]!.edits![0]!.line, 201)
})

test("an agent write the refreshed tab's diff cannot hold keeps the disk's diff, with the tab's answers and notes back on its lines", () => {
  const answer = (line: number) => ({ steps: [], requests: [], answers: [{ id: 'a1', choice: 'why' as const, at: 't', steps: [{ id: 's', kind: 'code' as const, path: 'a.ts', ref: 'head' as const, line, note: 'n' }] }] })
  const base = { ...old, notes: [] } as Review
  const mine = { ...base, github: fresh.github, files: fresh.files, findings: [finding({ line: 3, quote: 'bad()', explain: answer(3) }), base.findings[1]!], notes: [{ id: 'n2', file: 'a.ts', line: 3, text: 'here', at: 't' }] } as Review
  const outside = { ...base, files: [file('a.ts', ['x', 'bad()', 'gone()']), base.files[1]!], findings: [...base.findings, finding({ id: 'f3', line: 3, quote: 'gone()' })] } as Review
  const merged = mergeReview(base, outside, mine)
  assert.equal(merged.github!.headSha, '1'.repeat(40))
  assert.equal((merged.findings[0]!.explain!.answers![0]!.steps[0] as { line: number }).line, 2)
  assert.deepEqual(merged.notes.map((n) => n.line), [2])
})

/** The two files' own diff, as the worker reads it when the PR's diffs cannot tell (gh.lines). */
const based = (r: Review, mergeBase: string) => ({ ...r, github: { ...r.github!, mergeBase: mergeBase.repeat(40) } })
/** The key a file's own diff is asked under: its head lines between the two heads the tests move from and to. */
const ask = (path: string) => `head ${'1'.repeat(40)} ${path} ${'2'.repeat(40)} ${path}`

test('after a base update, a finding and an edit on lines no diff shows move by the file\'s own diff; without it they say they are not confirmed', () => {
  // "Update branch": main had put ten lines at the top of a.ts and changed line 70.
  const top = { header: '@@ -1,1 +1,11 @@', lines: [...Array.from({ length: 10 }, (_, i) => ({ type: 'add' as const, newNo: i + 1, text: `new ${i}` })), { type: 'ctx' as const, oldNo: 1, newNo: 11, text: 'x' }] }
  const changed = { header: '@@ -70,1 +80,1 @@', lines: [{ type: 'del' as const, oldNo: 70, text: 'a' }, { type: 'add' as const, newNo: 80, text: 'b' }] }
  const f = finding({ kind: 'pre-existing', line: 50, quote: 'bad()', edits: [{ path: 'a.ts', line: 50, before: 'bad()', after: 'good()' }, { path: 'a.ts', line: 70, before: 'a', after: 'c' }] })
  const was = based({ ...old, findings: [f], notes: [] }, 'c')
  const now = based({ ...old, github: fresh.github }, 'd')
  const guess = carryReview(was, now)
  assert.equal(guess.lost, false)
  assert.deepEqual(guess.asks, { [ask('a.ts')]: { from: { sha: '1'.repeat(40), path: 'a.ts' }, to: { sha: '2'.repeat(40), path: 'a.ts' } } })
  const places = (r: Review) => [r.findings[0]!, ...r.findings[0]!.edits!].map((p) => [p.line, !!p.unconfirmed])
  assert.deepEqual(places(guess.review), [[50, true], [50, true], [70, true]])
  const told = carryReview(was, now, { [ask('a.ts')]: { path: 'a.ts', hunks: [top, changed] } })
  assert.equal(told.lost, false)
  assert.deepEqual(places(told.review), [[60, false], [60, false], [70, true]])
  // The marks are in the file the agent reads.
  const read = parseReview(serializeReview(guess.review))
  assert.deepEqual(read.ok && places(read.review), [[50, true], [50, true], [70, true]])
})

test('a range that runs past the lines shown keeps its edit and its step: the code did not change', () => {
  const ctx = (n: number, text: string) => ({ type: 'ctx' as const, oldNo: n, newNo: n, text })
  const first = { header: '@@ -1,3 +1,4 @@', lines: [ctx(1, 'one'), ctx(2, 'two'), ctx(3, 'three'), { type: 'add' as const, newNo: 4, text: 'four' }] }
  const later = { header: '@@ -29,0 +31,1 @@', lines: [{ type: 'add' as const, newNo: 31, text: 'pushed' }] }
  const f = finding({ line: 4, edits: [{ path: 'a.ts', line: 3, before: 'three\nfour\nfive', after: 'x' }], explain: { steps: [{ id: 's', kind: 'code', path: 'a.ts', ref: 'head', line: 3, endLine: 8, note: 'n' }], requests: [] } })
  const { review } = carryReview({ ...old, files: [{ path: 'a.ts', hunks: [first] }], findings: [f] }, { ...fresh, files: [{ path: 'a.ts', hunks: [first, later] }] })
  assert.deepEqual(review.findings[0]!.edits, [{ path: 'a.ts', line: 3, before: 'three\nfour\nfive', after: 'x' }])
  assert.equal(verifyPlace(review.findings[0]!.explain!.steps[0] as never, 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\n').ok, true)
})

test('finishing over a file that never got the refreshed diff keeps the refreshed head, lines and diff together', () => {
  const repo = { base: 'main', head: 'feature', headSha: '1'.repeat(40) }
  const disk = { ...old, github: undefined, repo, files: [{ path: 'a.ts' }, { path: 'b.ts' }], findings: [finding({ line: 2, quote: 'bad()' })], notes: [] } as unknown as Review
  const mine = { ...disk, github: fresh.github, repo: { ...repo, headSha: '2'.repeat(40) }, files: fresh.files.slice(0, 2), findings: [finding({ line: 3, quote: 'bad()' })] } as Review
  // As editor/cards.ts merges before the hand-off.
  const merged = mergeReview({ ...disk, github: mine.github }, disk, mine)
  assert.deepEqual([merged.repo!.headSha, merged.findings[0]!.line, merged.files[0]!.hunks![0]!.lines[2]!.text], ['2'.repeat(40), 3, 'bad()'])
})

test('what the tab read the files to confirm stays confirmed when an agent write lands before it is saved', () => {
  const f = finding({ file: 'b.ts', line: 1, quote: 'same', edits: [{ path: 'other.ts', line: 50, before: 'bad()', after: 'good()' }] })
  const base = based({ ...old, findings: [f], notes: [] }, 'c')
  const mine = carryReview(base, based(fresh, 'd'), { [ask('other.ts')]: { path: 'other.ts', hunks: [] } }).review
  const outside = { ...base, findings: [{ ...f, thread: [{ id: 'e1', from: 'agent' as const, text: 'answer', at: 't' }] }] }
  const merged = mergeReview(base, outside, mine).findings[0]!
  assert.deepEqual([merged.thread.length, merged.edits![0]!.line, merged.edits![0]!.unconfirmed], [1, 50, undefined])
})

test("the fix agent's checks say they are of an earlier commit once the review moved past it, not when they ran on the new one", () => {
  const checks = (commit: string) => ({ at: 't', items: [{ name: 'test', status: 'pass' as const }], commit })
  assert.deepEqual(agentItems(carryReview({ ...old, checks: checks('1'.repeat(40)) }, fresh).review.checks), [])
  assert.deepEqual(agentItems(carryReview({ ...old, checks: checks('2'.repeat(40)) }, fresh).review.checks).length, 1)
})

test('an agent write over an unsaved 새로고침 neither undoes it nor passes old checks for the new head', () => {
  // The push took back the change near the note, so the fresh diff no longer shows its line: only the file's own diff places it.
  const base = { ...based({ ...old, findings: [old.findings[1]!] }, 'c'), notes: [{ id: 'n2', file: 'a.ts', line: 2, text: 'here', at: 't' }] } as Review
  const next = based({ ...fresh, files: [{ ...file('a.ts', ['far'], 90) }, file('b.ts', ['same'])] }, 'c')
  assert.equal(carryReview(base, next).lost, true)
  const own = { path: 'a.ts', hunks: [{ header: '@@ -0,0 +1,5 @@', lines: Array.from({ length: 5 }, (_, i) => ({ type: 'add' as const, newNo: i + 1, text: 'n' })) }] }
  const mine = carryReview(base, next, { [ask('a.ts')]: own })
  assert.equal(mine.lost, false)
  const outside = { ...base, checks: { at: 't2', items: [{ name: 'test', status: 'pass' as const }] } }
  const merged = mergeReview(base, outside, mine.review)
  assert.deepEqual([merged.github!.headSha, merged.notes[0]!.line, merged.notes[0]!.unconfirmed], ['2'.repeat(40), 7, undefined])
  assert.deepEqual(agentItems(merged.checks), [])
  // Finishing on a file that never reached the tab merges on a base without its notes (editor/cards.ts).
  const finished = mergeReview({ ...base, github: mine.review.github, notes: [] }, base, mine.review)
  assert.deepEqual([finished.notes[0]!.line, finished.notes[0]!.unconfirmed], [7, undefined])
})

test("a review of the agent's own files (readAt) is pinned to the PR's head by a refresh; only what its diff shows moves by it", () => {
  // The agent left out that a.ts has a hunk above line 40, and c.ts as a whole; a.ts:2 is uncommitted.
  const edit = (path: string, line: number) => ({ path, line, before: 'return null', after: 'x' })
  const own = {
    ...old,
    github: undefined,
    repo: { base: 'main', head: 'feature', readAt: '1'.repeat(40), mergeBase: 'c'.repeat(40) },
    findings: [finding({ quote: 'bad()', edits: [edit('a.ts', 40), edit('c.ts', 9)] })],
    notes: [],
    checks: { at: 't', items: [{ name: 'test', status: 'pass' }] }
  } as unknown as Review
  const now = based(fresh, 'c')
  const { review, lost, asks } = carryReview(own, now)
  assert.equal(lost, false)
  assert.deepEqual(review.repo, { base: 'main', head: 'feature', headSha: '2'.repeat(40), mergeBase: 'c'.repeat(40) })
  assert.equal(review.findings[0]!.line, 3)
  assert.deepEqual(review.findings[0]!.edits!.map((e) => [e.line, e.unconfirmed]), [[40, true], [9, true]])
  assert.deepEqual(asks[ask('a.ts')], { from: { sha: '1'.repeat(40), path: 'a.ts' }, to: { sha: '2'.repeat(40), path: 'a.ts' } })
  // Read from the commit the agent's places were checked at, they are sure.
  const added = { path: 'a.ts', hunks: [{ header: '@@ -0,0 +1,5 @@', lines: Array.from({ length: 5 }, (_, i) => ({ type: 'add' as const, newNo: i + 1, text: 'n' })) }] }
  assert.deepEqual(carryReview(own, now, { [ask('a.ts')]: added, [ask('c.ts')]: { path: 'c.ts', hunks: [] } }).review.findings[0]!.edits!.map((e) => [e.line, e.unconfirmed]), [[45, undefined], [9, undefined]])
  // An uncommitted line is in neither commit, whatever stands at its number there; an unshown one is where it was at the same commit.
  const same = { ...now, github: { ...now.github!, headSha: '1'.repeat(40) }, files: [file('a.ts', ['x', 'other()'])] } as Review
  const there = carryReview({ ...own, findings: [finding({ line: 1, quote: 'x', edits: [edit('a.ts', 2), edit('a.ts', 40)] })] }, same)
  assert.deepEqual(there.review.findings[0]!.edits!.map((e) => [e.line, e.unconfirmed]), [[2, true], [40, undefined]])
  assert.equal(carryReview({ ...own, findings: [], notes: [{ id: 'n2', file: 'a.ts', line: 2, text: 'here', at: 't' }] } as Review, same).lost, true)
  // Checked against the agent's own whole file, not the commit.
  const whole = carryReview({ ...own, files: [{ ...own.files[0]!, content: { head: 'x' } }] }, now, { [ask('a.ts')]: added }).review.findings[0]!.edits![0]!
  assert.deepEqual([whole.line, whole.unconfirmed], [40, true])
  // Its checks ran on the agent's working tree, even when the PR's head is the commit it named.
  assert.deepEqual(agentItems(carryReview(own, { ...now, github: { ...now.github!, headSha: '1'.repeat(40) } }).review.checks), [])
  // An agent write before the refresh is saved keeps the new pin; a line only the working tree had makes it another round.
  const pins = mergeReview(own, { ...own, summary: 'later' }, review).repo
  assert.deepEqual(pins, review.repo)
  assert.equal(carryReview(own, { ...now, files: [file('a.ts', ['new', 'x'])] } as Review).lost, true)
})

test('an edit or step in a file the push deleted says so, though the diff still shows its old lines; its finding stays on them', () => {
  const gone: ReviewFile = { path: 'a.ts', status: 'deleted', hunks: [{ header: '@@ -1,2 +0,0 @@', lines: ['x', 'bad()'].map((text, i) => ({ type: 'del' as const, oldNo: i + 1, text })) }] }
  const step = { id: 's', kind: 'code', path: 'a.ts', ref: 'head', line: 2, note: 'n', snippet: 'bad()' }
  const was = { ...old, findings: [finding({ quote: 'bad()', edits: [{ path: 'a.ts', line: 2, before: 'bad()', after: 'good()' }], explain: { steps: [step], requests: [] } as unknown as Finding['explain'] })], notes: [{ id: 'n2', file: 'a.ts', line: 2, text: 'here', at: 't' }] } as Review
  const { review, lost } = carryReview(was, { ...fresh, files: [gone, file('b.ts', ['same'])] } as Review)
  const f = review.findings[0]!
  const moved = f.explain!.steps[0] as typeof step & { ref: 'head'; unconfirmed?: true }
  assert.deepEqual([lost, f.line, f.unconfirmed, review.notes[0]!.line, review.notes[0]!.unconfirmed], [false, 2, undefined, 2, undefined])
  assert.deepEqual([f.edits![0]!.unconfirmed, moved.unconfirmed], [true, true])
  // Text that matches at a place only guessed is no proof: it may be another function's.
  assert.equal(verifyPlace(moved, 'x\nbad()\n').ok, false)
  assert.equal(verifyPlace(step as typeof moved, 'x\nbad()\n').ok, true)
})

test('an edit in a file the push renamed, or whose old lines were never read, does not pass as confirmed at a guessed place', () => {
  const edits = [{ path: 'util.ts', line: 40, before: 'return null', after: 'x' }, { path: 'a.ts', line: 80, before: 'return null', after: 'x' }]
  const was = { ...old, files: [{ path: 'a.ts' }, old.files[1]!], findings: [finding({ file: 'b.ts', line: 1, quote: 'same', edits }), finding({ id: 'f3', line: 80, quote: 'return null' })], notes: [] } as Review
  const now = { ...fresh, files: [file('a.ts', ['return null'], 85), file('b.ts', ['same']), { ...file('helpers.ts', ['q']), previousPath: 'util.ts' }] } as Review
  const { review } = carryReview(was, now)
  assert.deepEqual(review.findings[0]!.edits!.map((e) => [e.line, e.unconfirmed]), [[40, true], [80, true]])
  assert.deepEqual([review.findings[1]!.line, review.findings[1]!.unconfirmed], [85, true])
})

test('the disk brings a new diff: a note the tab added since follows its line onto it, and the tab’s answeredLive stays', () => {
  const ask = { id: 'q1', kind: 'question' as const, at: 't' }
  const base = { ...old, findings: [finding({ quote: 'bad()', explain: { steps: [], requests: [ask] } })] } as Review
  const mine = { ...base, notes: [{ id: 'n2', file: 'a.ts', line: 2, text: 'here', at: 't' }], findings: [finding({ quote: 'bad()', explain: { steps: [], requests: [{ ...ask, answeredLive: 'u' }] } })] } as Review
  const outside = { ...carryReview(base, fresh).review, summary: 'agent' }
  const merged = mergeReview(base, outside, mine)
  assert.deepEqual([merged.notes[0]!.line, merged.notes[0]!.unconfirmed, merged.findings[0]!.explain!.requests[0]!.answeredLive], [3, undefined, 'u'])
})

test('a line whose indentation moved is not the same code', () => {
  const a = (lines: string[]) => ({ ...old, findings: [finding({ quote: 'charge()' })], files: [file('a.ts', lines)] }) as Review
  assert.equal(carryReview(a(['if x:', '    charge()']), { ...a(['if x:', 'charge()']), github: fresh.github }).lost, true)
})

test('a base place under another rename source is not kept by the same merge base: it waits on that file’s own diff, and a LEFT box goes to the file', () => {
  const renamed = (from: string): ReviewFile => ({ path: 'c.ts', previousPath: from, hunks: [{ header: '@@ -1,1 +1,1 @@', lines: [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'x' }] }] })
  const step = { id: 's', kind: 'code' as const, path: 'c.ts', ref: 'base' as const, line: 2, note: 'n' }
  const was = based({ ...old, files: [renamed('a.ts')], findings: [finding({ file: 'c.ts', line: 1, kind: 'pre-existing', explain: { steps: [step], requests: [] } })], notes: [] }, 'c')
  const now = based({ ...was, github: fresh.github, files: [renamed('b.ts')] }, 'c')
  const { review, asks } = carryReview(was, now)
  assert.deepEqual(review.findings[0]!.explain!.steps[0], { ...step, unconfirmed: true })
  assert.deepEqual(asks[`base ${'c'.repeat(40)} a.ts ${'c'.repeat(40)} b.ts`], { from: { sha: 'c'.repeat(40), path: 'a.ts' }, to: { sha: 'c'.repeat(40), path: 'b.ts' } })
  assert.equal(carryAnchor(was, now, 'c.ts', { line: 1, side: 'LEFT' }), undefined)
})

test('a range is walked only as far as the diffs reach: a long one in an unchanged file stays confirmed, a huge one never throws, and the format takes only safe line numbers', () => {
  const at = (line: number, endLine: number, file = 'z.ts') => [finding({ file, line, endLine, kind: 'pre-existing' })]
  const long = carryReview(based({ ...old, findings: at(1, 10_003), notes: [] }, 'c'), based(fresh, 'c')).review.findings[0]!
  assert.deepEqual([long.line, long.endLine, long.unconfirmed], [1, 10_003, undefined])
  const huge = carryReview(based({ ...old, findings: at(1, 4294967297, 'a.ts'), notes: [] }, 'c'), based(fresh, 'd')).review.findings[0]!
  assert.deepEqual([huge.line, huge.unconfirmed], [1, true])
  const unsafe = { ...JSON.parse(serializeReview({ ...old, files: [file('a.ts', ['x'])], findings: [], notes: [] })), notes: [{ id: 'n', file: 'a.ts', line: 9007199254740992, text: 't', at: 't' }] }
  assert.equal(parseReview(JSON.stringify(unsafe)).ok, false)
})

test('an added and a deleted file with the same (no) lines are different diffs; a status an older file left out matches either', () => {
  const empty = (status?: ReviewFile['status']): ReviewFile => ({ path: 'e.ts', ...(status ? { status } : {}), hunks: [] })
  assert.deepEqual(changedFiles([empty('deleted')], [empty('added')]), ['e.ts'])
  assert.deepEqual(changedFiles([empty()], [empty('added')]), [])
})

test('an answer of many short values crosses in parts though its bytes are few', () => {
  const lines = Array.from({ length: 3_000 }, (_, i) => ({ type: 'add', newNo: i + 1, text: 'a' }))
  const out = partsOf({ files: [{ path: 'x', hunks: [{ header: 'h', lines }] }] }) as { parts?: unknown }
  assert.equal(typeof out.parts, 'string')
})

test('the disk brings a new diff but left its own note on the old lines: the note follows them too', () => {
  const base = { ...old, findings: [], notes: [{ id: 'n3', file: 'a.ts', line: 2, text: 'here', at: 't' }] } as Review
  const outside = { ...base, files: fresh.files, github: fresh.github, summary: 'agent' }
  assert.deepEqual(mergeReview(base, outside, base).notes.map((n) => [n.line, n.unconfirmed]), [[3, undefined]])
})

test('a new diff from the disk: a place the agent moved to another file, or a step it only reworded, is judged by its own file and lines', () => {
  const step = { id: 's', kind: 'code' as const, path: 'a.ts', ref: 'head' as const, line: 2, note: 'n' }
  const base = { ...old, findings: [finding({ quote: 'bad()', explain: { steps: [step], requests: [] } })], notes: [{ id: 'n3', file: 'a.ts', line: 2, text: 'here', at: 't' }] } as Review
  const outside = { ...base, files: fresh.files, github: fresh.github, findings: [finding({ file: 'b.ts', line: 1, quote: 'same', explain: { steps: [{ ...step, note: 'reworded' }], requests: [] } })], notes: [{ ...base.notes[0]!, file: 'b.ts', line: 1 }] }
  const merged = mergeReview(base, outside, base)
  const f = merged.findings[0]!
  assert.deepEqual([f.file, f.line, merged.notes[0]!.file, merged.notes[0]!.line], ['b.ts', 1, 'b.ts', 1])
  assert.deepEqual(f.explain!.steps[0], { ...step, note: 'reworded', line: 3 })
})

test('a carry from the disk that the format would refuse is not kept: the disk’s own place stays, marked', () => {
  const repo = (sha: string) => ({ base: 'main', head: 'f', headSha: sha.repeat(40) })
  const f = finding({ line: 1, endLine: 2, quote: 'bad()' })
  const base = { ...old, github: undefined, repo: repo('1'), files: [{ path: 'a.ts' }], findings: [f], notes: [] } as unknown as Review
  const outside = { ...base, repo: repo('2'), files: [file('a.ts', ['x', 'y', 'bad()'])] } as Review
  const merged = mergeReview(base, outside, base)
  assert.deepEqual([merged.findings[0]!.line, merged.findings[0]!.endLine, merged.findings[0]!.unconfirmed, parseReview(serializeReview(merged)).ok], [1, 2, true, true])
})

test('a file listed without lines at another head is not the same code: its finding is kept, marked', () => {
  const repo = (sha: string) => ({ base: 'main', head: 'f', headSha: sha.repeat(40) })
  const base = { ...old, github: undefined, repo: repo('1'), files: [{ path: 'a.ts' }], findings: [finding({ quote: 'bad()' })], notes: [] } as unknown as Review
  const { review, lost } = carryReview(base, { ...base, repo: repo('2') })
  assert.deepEqual([review.findings[0]!.line, review.findings[0]!.unconfirmed, lost], [2, true, false])
})

test('the disk moved to a new head without running the checks again: they say they are of the earlier one', () => {
  const base = { ...old, checks: { at: 't', items: [{ name: 'test', status: 'pass' as const }], commit: '1'.repeat(40) } }
  assert.deepEqual(agentItems(mergeReview(base, { ...base, files: fresh.files, github: fresh.github }, base).checks), [])
  // An empty commit: the same lines at another head.
  assert.deepEqual(agentItems(mergeReview(base, { ...base, github: fresh.github }, base).checks), [])
})

test('a LEFT box under another rename source goes to the file, even where the same lines and neighbours are there', () => {
  const ctx = (n: number, text: string) => ({ type: 'ctx' as const, oldNo: n, newNo: n, text })
  const renamed = (from: string): ReviewFile => ({ path: 'c.ts', previousPath: from, hunks: [{ header: '@@ -1,3 +1,4 @@', lines: [ctx(1, 'x'), ctx(2, 'y'), ctx(3, 'z'), { type: 'add', newNo: 4, text: 'w' }] }] })
  const was = based({ ...old, files: [renamed('a.ts')], findings: [], notes: [] }, 'c')
  assert.equal(carryAnchor(was, based({ ...was, github: fresh.github, files: [renamed('b.ts')] }, 'c'), 'c.ts', { line: 2, side: 'LEFT' }), undefined)
})

test('a snippet whose first line is only whitespace is checked as written', () => {
  assert.deepEqual(verifyPlace({ path: 'x.ts', ref: 'head', line: 1, endLine: 2, snippet: '\t\nfoo' }, '\t\nfoo\n'), { ok: true })
})

test('a place both sides added since the base, each in its own file, keeps the disk’s file and line', () => {
  const n9 = { id: 'n9', file: 'b.ts', line: 1, text: 'both', at: 't' }
  const tab = carryReview(old, fresh).review
  const merged = mergeReview(old, { ...old, notes: [...old.notes, n9] }, { ...tab, notes: [...tab.notes, { ...n9, file: 'a.ts', line: 3 }] })
  assert.deepEqual(merged.notes.filter((n) => n.id === 'n9').map((n) => [n.file, n.line]), [['b.ts', 1]])
})

test('a new diff from the disk keeps an answer another tab added a step to, where this tab holds it as it was', () => {
  const step = { id: 'l1', kind: 'code' as const, path: 'b.ts', ref: 'head' as const, line: 1, note: 'n' }
  const answer = { id: 'q1', choice: 'path' as const, at: 't', steps: [{ ...step, id: 'l0', path: 'a.ts', line: 2 }] }
  const base = { ...old, findings: [finding({ quote: 'bad()', explain: { steps: [], requests: [], answers: [answer] } })], notes: [] } as Review
  const outside = { ...base, files: fresh.files, github: fresh.github, findings: [finding({ quote: 'bad()', explain: { steps: [], requests: [], answers: [{ ...answer, steps: [...answer.steps, step] }] } })] } as Review
  assert.deepEqual(mergeReview(base, outside, base).findings[0]!.explain!.answers![0]!.steps.map((x) => [x.id, (x as { line: number }).line]), [['l0', 3], ['l1', 1]])
})

test('a retarget under the same head: a note on a deleted file follows its old lines by the base, a finding whose lines are still shown stays put', () => {
  const del = (lines: string[]): ReviewFile => ({ path: 'd.ts', status: 'deleted', hunks: [{ header: `@@ -1,${lines.length} +0,0 @@`, lines: lines.map((text, i) => ({ type: 'del' as const, oldNo: i + 1, text })) }] })
  const was = based({ ...old, files: [del(['x', 'bad()']), file('a.ts', ['charge()'], 5)], findings: [finding({ line: 5, quote: 'charge()' })], notes: [{ id: 'n', file: 'd.ts', line: 2, text: 'here', at: 't' }] } as Review, 'c')
  // The new merge base has a line more above it in d.ts, and a.ts shows one more change above the finding's.
  const now = based({ ...was, files: [del(['new', 'x', 'bad()']), { path: 'a.ts', hunks: [...file('a.ts', ['y'], 1).hunks!, ...file('a.ts', ['charge()'], 5).hunks!] }] } as Review, 'e')
  const { review, asks } = carryReview(was, now)
  assert.deepEqual([review.notes[0]!.line, review.notes[0]!.unconfirmed], [2, true])
  assert.deepEqual(Object.values(asks), [{ from: { sha: 'c'.repeat(40), path: 'd.ts' }, to: { sha: 'e'.repeat(40), path: 'd.ts' } }])
  assert.deepEqual([review.findings[0]!.line, review.findings[0]!.unconfirmed], [5, undefined])
  // Read, the base's own diff puts it one line down.
  const map = { path: 'd.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add' as const, newNo: 1, text: 'new' }] }] }
  const carried = carryReview(was, now, { [Object.keys(asks)[0]!]: map }).review.notes[0]!
  assert.deepEqual([carried.line, carried.unconfirmed], [3, undefined])
})

test("a tab's unsaved 새로고침 never undoes another tab's saved one: the saved diff stays and the tab's places follow onto it", () => {
  const outside = carryReview(old, fresh).review
  const mine = carryReview(old, { ...fresh, github: { ...fresh.github!, headSha: '3'.repeat(40) } }).review
  assert.equal(mergeReview(old, outside, mine).github!.headSha, '2'.repeat(40))
})

test('files read at different times: each place moves from the diff it was last put on, and one whose lines are not read yet stays, marked until they are', () => {
  const at = (sha: string, files: ReviewFile[]) => ({ ...old, github: undefined, repo: { base: 'main', head: 'f', headSha: sha.repeat(40) }, files }) as Review
  const note = (id: string, path: string, line: number) => ({ id, file: path, line, text: id, at: 't' })
  const places = (r: Review) => r.notes.map((n) => [n.id, n.line, n.unconfirmed])
  const a = { ...at('1', [file('a.ts', ['x', 'one()']), file('b.ts', ['y', 'two()'])]), findings: [], notes: [note('na', 'a.ts', 2), note('nb', 'b.ts', 2)] }
  // The next diff shows a.ts one line down; b.ts is listed without its lines, so its note is still on the first diff.
  const second = at('2', [file('a.ts', ['new', 'x', 'one()']), { path: 'b.ts' }])
  const held = new Map([['b.ts', a]])
  const b = mergeReview(a, { ...second, findings: [], notes: a.notes }, a, held)
  assert.deepEqual(places(b), [['na', 3, undefined], ['nb', 2, true]])
  // The third shows both: na moves from the second diff, nb from the first.
  const third = { ...at('3', [file('a.ts', ['newer', 'new', 'x', 'one()']), file('b.ts', ['1', '2', 'y', 'two()'])]), findings: [] }
  const want = [['na', 4, undefined], ['nb', 4, undefined]]
  assert.deepEqual(places(mergeReview(b, { ...third, notes: b.notes }, b, held)), want)
  // With an unsaved note in the tab (b.ts's, made on the second diff's list) the disk's diff comes in by the same rule.
  const dirty = { ...b, notes: [...b.notes, note('mine', 'a.ts', 1)] }
  assert.deepEqual(places(mergeReview(b, { ...third, notes: b.notes }, dirty, held)), [...want, ['mine', 2, undefined]])
  // A PR's own diff (새로고침) after the local lines could not be read: the same, and what cannot be followed is marked.
  const fromPr = { ...third, repo: undefined, github: gh('3'.repeat(40)), files: [third.files[0]!, { path: 'b.ts', note: 'missing' as const, hunks: [] }] } as Review
  assert.deepEqual(places(carryReview(b, fromPr, {}, held).review), [['na', 4, undefined], ['nb', 2, true]])
})

test('a file GitHub sends no lines for keeps its places on the diff they were last on, marked, until lines come', () => {
  const gone = { path: 'b.ts', note: 'missing' as const, hunks: [] }
  const on = (sha: string, files: ReviewFile[]) => ({ ...old, github: gh(sha.repeat(40)), files, findings: [], notes: [] }) as Review
  const outside = { kind: 'pre-existing' as const, severity: 'minor', file: 'b.ts', line: 2 }
  const a = { ...on('1', [file('a.ts', ['x']), file('b.ts', ['y', 'two()', 'z'])]), findings: [finding(outside)], notes: [{ id: 'n', file: 'b.ts', line: 2, text: 'here', at: 't' }, { id: 'own', file: 'b.ts', line: 3, text: 'marked before', at: 't', unconfirmed: true }] } as Review
  const held = new Map([['b.ts', a]])
  const places = (r: Review) => [...r.findings, ...r.notes].map((x) => [x.id, x.line, x.unconfirmed])
  const b = carryReview(a, on('2', [file('a.ts', ['x']), gone]), {}, held)
  assert.deepEqual([places(b.review), b.lost], [[['f1', 2, true], ['n', 2, true], ['own', 3, true]], false])
  // Another push, still without lines: the same.
  const c = carryReview(b.review, on('3', [file('a.ts', ['x']), gone]), {}, held)
  assert.deepEqual([places(c.review), c.lost], [[['f1', 2, true], ['n', 2, true], ['own', 3, true]], false])
  // The lines come, at that very head (새로고침, or a save from outside): found again, and only the mark the wait put on goes.
  const lines = on('3', [file('a.ts', ['x']), file('b.ts', ['new', 'y', 'two()', 'z'])])
  const want = [['f1', 3, undefined], ['n', 3, undefined], ['own', 4, true]]
  assert.deepEqual(places(carryReview(c.review, lines, {}, held).review), want)
  assert.deepEqual(places(mergeReview(c.review, { ...c.review, files: lines.files }, c.review, held)), want)
  // Not there any more: it stays marked.
  assert.deepEqual(places(carryReview(c.review, on('3', [file('a.ts', ['x']), file('b.ts', ['other'])]), {}, held).review).map((x) => x[2]), [true, true, true])
})

test('a place moved while its file had no lines, not for certain, is found again from where it was sure once they come', () => {
  const gone = { path: 'b.ts', note: 'missing' as const, hunks: [] }
  const on = (sha: string, b: ReviewFile) => ({ ...old, github: gh(sha.repeat(40)), files: [file('a.ts', ['x']), b], findings: [], notes: [] }) as Review
  const step = { id: 's', kind: 'code' as const, path: 'b.ts', ref: 'head' as const, line: 2, endLine: 2, note: 'here' }
  const a = { ...on('1', file('b.ts', ['y', 'two()', 'z'])), findings: [finding({ kind: 'pre-existing', severity: 'minor', file: 'b.ts', line: 2, explain: { steps: [step], requests: [] }, edits: [{ path: 'b.ts', line: 2, before: 'two()', after: 'three()' }] })], notes: [{ id: 'n', file: 'b.ts', line: 2, text: 'here', at: 't' }] } as Review
  const held = new Map([['b.ts', a]])
  const places = (r: Review) => [r.findings[0]!, r.findings[0]!.explain!.steps[0] as typeof step, r.findings[0]!.edits![0]!, r.notes[0]!].map((x) => [x.line, (x as { unconfirmed?: true }).unconfirmed])
  // The file's own diff (gh.lines) puts line 2 on 3, but the line above it changed too: its best guess, marked.
  const ctx = (oldNo: number, newNo: number, text: string): DiffLine => ({ type: 'ctx', oldNo, newNo, text })
  const own: ReviewFile = { path: 'b.ts', hunks: [{ header: '@@ -1,3 +1,4 @@', lines: [{ type: 'del', oldNo: 1, text: 'y' }, { type: 'add', newNo: 1, text: 'new' }, { type: 'add', newNo: 2, text: 'y2' }, ctx(2, 3, 'two()'), ctx(3, 4, 'z')] }] }
  const second = on('2', gone)
  const [key] = Object.keys(carryReview(a, second, {}, held).asks)
  const b = carryReview(a, second, { [key!]: own }, held).review
  assert.deepEqual(places(b), [[3, true], [3, true], [3, true], [3, true]])
  // The lines come: one further down, with the neighbours they had.
  const lines = on('3', file('b.ts', ['new', 'more', 'y', 'two()', 'z']))
  const want = [[4, undefined], [4, undefined], [4, undefined], [4, undefined]]
  assert.deepEqual(places(carryReview(b, lines, {}, held).review), want)
  assert.deepEqual(places(mergeReview(b, { ...b, github: lines.github, files: lines.files }, b, held)), want)
})

test('a refreshed review that no longer fits its file leaves out the lines of files nothing is on, or is refused', () => {
  const big = (path: string, n: number) => file(path, Array.from({ length: n }, () => 'x'.repeat(1000)))
  const build = { ...fresh, files: [big('a.ts', 2500), big('b.ts', 4300), file('c.ts', ['y'])] } as Review
  const size = (r: Review) => new TextEncoder().encode(serializeReview(r)).length
  assert.ok(size(build) < 8_388_608)
  const on = (path: string) => ({ ...old, files: build.files, findings: [], notes: [{ id: 'n', file: path, line: 1, text: 'n'.repeat(1_200_000), at: 't' }] }) as Review
  const next = fitted(carryReview(on('a.ts'), build).review)!
  assert.ok(size(next) < 8_388_608)
  assert.deepEqual(next.files.map((f) => [f.path, f.note, f.hunks!.length]), [['a.ts', undefined, 1], ['b.ts', 'missing', 0], ['c.ts', undefined, 1]])
  assert.equal(next.notes[0]!.text.length, 1_200_000)
  // Nor those an edit of a finding elsewhere, or a box in the editor, is on.
  const edit = { ...on('a.ts'), notes: on('c.ts').notes, findings: [finding({ kind: 'pre-existing', severity: 'minor', file: 'c.ts', line: 1, edits: [{ path: 'b.ts', line: 1, before: 'x', after: 'y' }] })] } as Review
  assert.deepEqual([fitted(edit)!.files.map((f) => f.note), fitted(on('c.ts'), ['b.ts'])!.files.map((f) => f.note)], [['missing', undefined, undefined], ['missing', undefined, undefined]])
  // The lines a note is on are never left out: the caller keeps the review it has.
  const full = { ...on('b.ts'), notes: [...on('a.ts').notes, ...on('b.ts').notes.map((n) => ({ ...n, id: 'm' }))] } as Review
  assert.equal(fitted(carryReview(full, build).review), undefined)
})

test('a merge of an outside write is measured as 새로고침 is: lines nothing is on go, and what still does not fit is refused', () => {
  const big = (path: string, n: number) => file(path, Array.from({ length: n }, () => 'x'.repeat(1000)))
  const note = (id: string, path: string) => ({ id, file: path, line: 1, text: 'n'.repeat(1_200_000), at: 't' })
  const base = { ...old, files: [big('a.ts', 2500), big('b.ts', 4300)], findings: [], notes: [] } as Review
  // The tab's note on b.ts and the disk's on a.ts: each alone fits, with the lines of both files.
  const [disk, tab] = [{ ...base, notes: [note('d', 'a.ts')] }, { ...base, notes: [note('t', 'b.ts')] }] as Review[]
  const codeIs = (f: () => Review) => { try { return f().files.map((x) => x.note) } catch (e) { return codeOf((e as Error).message) } }
  assert.equal(codeIs(() => mergeReview(base, disk!, tab!)), 'error.tooBig')
  const apart = { ...base, notes: [note('d', 'b.ts')] } as Review
  assert.deepEqual([codeIs(() => mergeReview(base, apart, tab!)), codeIs(() => mergeReview(base, apart, tab!, undefined, ['a.ts']))], [['missing', undefined], 'error.tooBig'])
})

test("a note the tab moved onto lines it read in keeps that line when the agent writes again before it is saved", () => {
  const at = (files: ReviewFile[], line: number) => ({ ...old, github: undefined, repo: { base: 'main', head: 'f', headSha: '2'.repeat(40) }, files, findings: [], notes: [{ id: 'n', file: 'b.ts', line, text: 'here', at: 't' }] }) as Review
  const disk = at([{ path: 'b.ts' }], 2)
  const tab = at([file('b.ts', ['1', '2', 'y', 'two()'])], 4)
  assert.deepEqual(mergeReview(disk, { ...disk, summary: 'agent' }, tab).notes.map((n) => [n.line, n.unconfirmed]), [[4, undefined]])
})
