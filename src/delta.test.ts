// "마지막으로 본 이후" (src/delta.ts), fix verdicts (src/decisions.ts) and the header checks (src/checks.ts).
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { checkSummary, checksOf, ghChecks } from './checks'
import { reduce } from './decisions'
import { deltaItems, deltaOf, isEmpty, markSeen, snapshot } from './delta'
import { parseReview, serializeReview, type Review, type ReviewFile } from './format'
import { submissionKey } from './handoff'

const load = (): Review => {
  const r = parseReview(readFileSync(new URL('../examples/sample-30.orcareview', import.meta.url), 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
const at = '2026-12-17T10:00:00Z'
const later = '2026-12-17T11:00:00Z'
const withFinding = (r: Review, id: string, fn: (f: Review['findings'][number]) => Review['findings'][number]): Review => ({ ...r, findings: r.findings.map((f) => (f.id === id ? fn(f) : f)) })

test('since last looked: a new fix, a new agent answer and changed lines outside every finding; marks clear one by one', () => {
  let r = load()
  const seen0 = snapshot(r, at, 'abc1234')
  assert.ok(isEmpty(deltaOf(r, seen0, [])), 'nothing new right after the snapshot')
  const b1 = r.findings.find((f) => f.id === 'b1')!
  r = withFinding(r, 'b1', (f) => ({ ...f, fix: { base: 'abc1234', at: later, hunks: [{ header: '@@ -10 +10 @@', lines: [{ type: 'add', newNo: b1.line, text: 'fixed()' }] }] } }))
  r = withFinding(r, 'w8', (f) => ({ ...f, thread: [...f.thread, { id: 'a1', from: 'agent', text: 'Yes.', at: later }] }))
  const changed: ReviewFile[] = [
    // Next to b1: part of its fix, not "outside".
    { path: b1.file, hunks: [{ header: `@@ -${b1.line} +${b1.line} @@`, lines: [{ type: 'del', oldNo: b1.line, text: 'old()' }, { type: 'add', newNo: b1.line, text: 'fixed()' }] }] },
    // Far from every finding: outside.
    { path: 'src/far.ts', hunks: [{ header: '@@ -40,0 +41,2 @@', lines: [{ type: 'add', newNo: 41, text: 'a' }, { type: 'add', newNo: 42, text: 'b' }] }] },
    { path: 'src/far.ts', hunks: [{ header: '@@ -90 +91,0 @@', lines: [{ type: 'del', oldNo: 90, text: 'gone' }] }] }
  ]
  let seen = seen0
  const d = deltaOf(r, seen, changed)
  assert.deepEqual(d.fixed, ['b1'])
  assert.deepEqual(d.answered, ['w8'])
  assert.deepEqual(d.outside.map((o) => [o.path, o.line, o.adds, o.dels]), [['src/far.ts', 41, 2, 0], ['src/far.ts', 91, 0, 1]])
  assert.equal(d.lines, 3)
  const items = deltaItems(d, ['b1', 'w8'])
  assert.deepEqual(items.map((i) => i.kind), ['finding', 'finding', 'outside', 'outside'])
  for (const item of items) seen = markSeen(seen, r, item)
  assert.ok(isEmpty(deltaOf(r, seen, changed)), 'every item looked at')
  // A later fix of the same finding is new again.
  r = withFinding(r, 'b1', (f) => ({ ...f, fix: { ...f.fix!, at: '2026-12-17T12:00:00Z' } }))
  assert.deepEqual(deltaOf(r, seen, changed).fixed, ['b1'])
})

test('fix verdict: OK keeps the decision; Fix again un-submits it so the next hand-off is a new submission; undo puts it back', () => {
  let r = load()
  r = reduce(r, { type: 'accept', ids: ['b2'], at }).review
  r = reduce(r, { type: 'submit', at }).review
  r = withFinding(r, 'b2', (f) => ({ ...f, fix: { base: 'abc1234', at: later, hunks: [] } }))
  const key = submissionKey(r)
  const ok = reduce(r, { type: 'fixVerdict', id: 'b2', verdict: 'ok', at: later })
  const b2ok = ok.review.findings.find((f) => f.id === 'b2')!
  assert.equal(b2ok.fix?.verdict, 'ok')
  assert.equal(b2ok.decision?.submitted, true)
  const again = reduce(r, { type: 'fixVerdict', id: 'b2', verdict: 'reopened', at: later })
  const b2 = again.review.findings.find((f) => f.id === 'b2')!
  assert.equal(b2.fix?.verdict, 'reopened')
  assert.equal(b2.decision?.submitted, undefined, 'goes with the next hand-off')
  assert.notEqual(submissionKey(reduce(again.review, { type: 'submit', at: later }).review), key, 'a new submission, so the handoff is made again')
  assert.deepEqual(reduce(again.review, again.undo!).review.findings.find((f) => f.id === 'b2'), r.findings.find((f) => f.id === 'b2'))
  // Written and read back.
  const back = parseReview(serializeReview(again.review))
  assert.ok(back.ok && back.review.findings.find((f) => f.id === 'b2')!.fix?.verdict === 'reopened')
})

test('checks: the agent report is validated, gh rows are mapped, the header picks failed over running over passed', () => {
  assert.deepEqual(checksOf([{ name: 'tsc', status: 'pass' }, { name: 'unit', status: 'fail', url: 'https://ci.example/1' }]), [{ name: 'tsc', status: 'pass' }, { name: 'unit', status: 'fail', url: 'https://ci.example/1' }])
  assert.match(checksOf([{ name: 'x', status: 'green' }]) as string, /status/)
  assert.match(checksOf([{ name: 'x', status: 'pass', url: 'javascript:alert(1)' }]) as string, /url/)
  assert.deepEqual(
    ghChecks(JSON.stringify([{ name: 'build', bucket: 'pass', link: 'https://github.com/x' }, { name: 'e2e', bucket: 'pending' }, { name: 'lint', bucket: 'cancel' }, { name: 'docs', bucket: 'skipping' }])),
    [{ name: 'build', status: 'pass', url: 'https://github.com/x' }, { name: 'e2e', status: 'pending' }, { name: 'lint', status: 'fail' }, { name: 'docs', status: 'skipped' }]
  )
  assert.deepEqual(ghChecks('no pull requests found'), [])
  assert.equal(checkSummary([]).state, 'none')
  assert.equal(checkSummary([{ name: 'a', status: 'pass' }, { name: 'b', status: 'skipped' }]).state, 'pass')
  assert.equal(checkSummary([{ name: 'a', status: 'pass' }, { name: 'b', status: 'pending' }]).state, 'pending')
  assert.deepEqual(checkSummary([{ name: 'a', status: 'fail' }, { name: 'b', status: 'pending' }, { name: 'c', status: 'fail' }]), { state: 'fail', failed: 2, pending: 1, total: 3 })
})
