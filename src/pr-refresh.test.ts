// 새로고침's carry-over (src/gh-model.ts): the new diff and head in, the person's work kept.
import { assert, test } from 'orca/testing'
import type { Finding, Review, ReviewFile } from './format'
import { carryReview } from './gh-model'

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
  notes: [{ id: 'n1', text: 'my note' }]
} as unknown as Review
const fresh = { ...old, title: 'PR renamed', id: 'other', findings: [], notes: [], github: gh('2'.repeat(40)), files: [file('a.ts', ['new', 'x', 'bad()']), file('b.ts', ['same']), file('c.ts', ['added'])] } as Review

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
