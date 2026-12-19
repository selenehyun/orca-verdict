// The v4 format and what the editor draws from it: action sections, decide choices, findings outside the
// change, the header fields, explained fix hunks and the cursor's pointer at an unexplained one.
import { assert, test } from 'orca/testing'
import { parseReview, serializeReview, type Finding, type Review } from './format'
import { finishSummary, progress, reduce, statusLine } from './decisions'
import { navOrder, panelModel } from './panel-model'
import { hasLineRef, readsAsDefectName, sectionOf } from './decisions'
import { rulesFor } from './cursor/rules'
import { entriesOf, ledgerName, matchEntry, emptyLedger, addEntries } from './ledger-io'
import { detectImport } from './import'
import { setLocale } from './i18n'

const at = '2026-12-18T10:00:00Z'
const hunk = { header: '@@ -0,0 +1,6 @@', lines: [1, 2, 3, 4, 5, 6].map((n) => ({ type: 'add', newNo: n, text: `l${n}` })) }
const base = (o: Partial<Finding>): Record<string, unknown> => ({ file: 'a.ts', line: 1, severity: 'warning', title: 't', message: 'm', thread: [], ...o })
function review(findings: Record<string, unknown>[], extra: Record<string, unknown> = {}): Review {
  const r = parseReview(JSON.stringify({ version: 4, title: 'R', files: [{ path: 'a.ts', hunks: [hunk] }], findings, ...extra }))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}

test('v4 fields round-trip; a v3 file opens unchanged (severity sections, no new fields)', () => {
  const r = review(
    [
      base({
        id: 'a', kind: 'decide', options: ['keep', 'drop'], reach: 'reachable', confidence: 'plausible', agreedBy: ['codex'], quote: 'l1',
        basis: { kind: 'rule', quote: 'Q', ref: 'AGENTS.md:3' }, background: 'b', consequence: 'c', edits: [{ path: 'a.ts', line: 1, before: 'l1', after: 'L1' }],
        revisit: { state: 'dismissed', reason: 'intended', commit: 'abc1234', at }
      }),
      base({ id: 'b', kind: 'pre-existing', file: 'elsewhere.ts', line: 99 })
    ],
    { whatItDoes: 'does', verdict: '바로 머지 가능', notChecked: 'nc' }
  )
  const again = parseReview(serializeReview(r))
  assert.ok(again.ok)
  if (!again.ok) return
  assert.deepEqual(again.review, r)
  assert.deepEqual([r.whatItDoes, r.verdict, r.notChecked, r.version], ['does', '바로 머지 가능', 'nc', 4])
  const bad = parseReview(JSON.stringify({ version: 4, title: 'R', files: [{ path: 'a.ts', hunks: [hunk] }], findings: [{ ...base({ id: 'x' }), kind: 'later', reach: 'maybe', basis: { kind: 'vibe' } }] }))
  assert.ok(!bad.ok && bad.errors.some((e) => e.includes('kind: expected one of')) && bad.errors.some((e) => e.includes('reach')) && bad.errors.some((e) => e.includes('basis')))

  const v3 = parseReview(JSON.stringify({ version: 3, title: 'Old', files: [{ path: 'a.ts', hunks: [hunk] }], findings: [base({ id: 'o', severity: 'blocking' })] }))
  assert.ok(v3.ok)
  if (!v3.ok) return
  assert.equal(panelModel(v3.review).mode, 'severity')
  assert.deepEqual(Object.keys(v3.review.findings[0]).sort(), ['file', 'id', 'line', 'message', 'severity', 'thread', 'title'])
})

test('the list goes by action: fix, decide (with re-decide), note, the hypothetical ones together, outside listed apart', () => {
  setLocale('ko')
  const r = review([
    base({ id: 'fix1', title: 'fix1 title', kind: 'defect', confidence: 'plausible', line: 1 }),
    base({ id: 'fix2', title: 'fix2 title', kind: 'defect', confidence: 'confirmed', line: 2 }),
    base({ id: 'dec', title: 'dec title', kind: 'decide', options: ['a', 'b'], line: 3 }),
    base({ id: 'again', title: 'again title', kind: 'defect', line: 4, revisit: { state: 'dismissed', commit: 'abc1234', at } } as Partial<Finding>),
    base({ id: 'imp', title: 'imp title', kind: 'improvement', line: 5 }),
    base({ id: 'maybe', title: 'maybe title', kind: 'defect', reach: 'hypothetical', line: 6 }),
    base({ id: 'old', kind: 'pre-existing', file: 'x.ts', line: 40 })
  ])
  const m = panelModel(r)
  assert.equal(m.mode, 'action')
  assert.deepEqual(m.first.map((s) => [s.level.label, s.groups.flatMap((g) => g.members.map((f) => f.id))]), [
    ['고쳐야 할 것', ['fix2', 'fix1']],
    ['결정이 필요한 것', ['dec', 'again']],
    ['참고', ['imp']]
  ])
  assert.deepEqual(m.batch.map((s) => [s.level.batch, s.groups.map((g) => g.lead.id)]), [[true, ['maybe']]])
  assert.deepEqual(m.outside.map((f) => f.id), ['old'])
  assert.equal(m.counts.total, 6, 'outside findings are not counted')
  assert.deepEqual(navOrder(m), ['fix2', 'fix1', 'dec', 'again', 'imp', 'maybe'])
  assert.equal(sectionOf(r.findings[3]), 'decide')
  setLocale('en')
})

test('a decide finding is decided by picking an option; the choice is handed over and undone like a decision', () => {
  setLocale('en')
  const r = review([base({ id: 'dec', kind: 'decide', options: ['keep', 'drop'] }), base({ id: 'old', kind: 'pre-existing', file: 'x.ts', line: 3 })])
  const { review: chosen, undo } = reduce(r, { type: 'choose', ids: ['dec'], choice: 'drop', at })
  assert.deepEqual(chosen.findings[0].decision, { state: 'accepted', choice: 'drop', at })
  assert.deepEqual(statusLine(chosen.findings[0]), ['✓ Chose: drop'])
  assert.equal(progress(chosen).text, '1/1 decided', 'the pre-existing one is not left to decide')
  assert.equal(finishSummary(chosen, new Set()).undecided, 0)
  const submitted = reduce(chosen, { type: 'submit', at }).review
  assert.equal(submitted.findings[0].decision?.submitted, true)
  assert.equal(reduce(chosen, undo!).review.findings[0].decision, undefined)
})

test('ledger: submitted dismissals and choices are entries; the same file and symptom match regardless of line', () => {
  const r = review([base({ id: 'a', title: 'TWO가 대문자로 화면에 나갑니다', quote: 'l1' }), base({ id: 'b', kind: 'decide', options: ['x', 'y'], line: 2, title: '이름 규칙' }), base({ id: 'c', line: 3 })], { id: 'r1' })
  let s = reduce(r, { type: 'dismiss', ids: ['a'], reason: 'intended', at }).review
  s = reduce(s, { type: 'choose', ids: ['b'], choice: 'y', at }).review
  s = reduce(s, { type: 'accept', ids: ['c'], at }).review
  assert.deepEqual(entriesOf(s, 'abc'), [], 'not submitted yet')
  s = reduce(s, { type: 'submit', at }).review
  const entries = entriesOf(s, 'abc1234')
  assert.deepEqual(entries.map((e) => [e.id, e.state, e.choice ?? e.reason]), [['r1/a', 'dismissed', 'intended'], ['r1/b', 'chosen', 'y']])
  const l = addEntries(emptyLedger('feature/x'), entries)
  assert.equal(addEntries(l.ledger, entries).added, 0, 'recording twice adds nothing')
  const again = addEntries(l.ledger, [{ ...entries[0], commit: 'def5678', at: '2026-02-01T00:00:00.000Z' }]).ledger.entries[0]
  assert.equal(again.commit, 'def5678', 'a re-decision diffs from its own commit')
  assert.equal(matchEntry(l.ledger, { file: 'a.ts', line: 40, title: 'TWO가 대문자로 화면에 나갑니다 (다른 줄)' })?.id, 'r1/a')
  assert.equal(matchEntry(l.ledger, { file: 'a.ts', line: 3, title: '전혀 다른 문제', quote: 'l1' })?.id, 'r1/a', 'the same flagged line')
  assert.equal(matchEntry(l.ledger, { file: 'a.ts', line: 40, title: '전혀 다른 문제', quote: 'l1' }), undefined, 'the same text elsewhere in the file')
  assert.equal(matchEntry(l.ledger, { file: 'b.ts', line: 1, title: 'TWO가 대문자로 화면에 나갑니다' }), undefined, 'another file')
  assert.match(ledgerName('feature/x'), /^feature__x\.[0-9a-f]{12}\.decisions\.json$/)
  assert.ok(ledgerName('feature/x') !== ledgerName('feature__x') && ledgerName('feature/x').toLowerCase() !== ledgerName('Feature/X').toLowerCase(), 'one file per branch, on a case-blind disk too')
})

test('finding text rules and import detection', () => {
  assert.ok(readsAsDefectName('멱등 키 누락'))
  assert.ok(readsAsDefectName('Missing idempotency key'))
  assert.ok(!readsAsDefectName('재시도 때 결제가 두 번 나갑니다'))
  assert.ok(hasLineRef('see retry.ts:41') && hasLineRef('41번 줄에서') && hasLineRef('on line 41'))
  assert.ok(!hasLineRef('retries 3 times within 41 ms'))
  assert.equal(detectImport({ schema: 'self-review-report/1', items: [] }), 'self-review')
  assert.equal(detectImport([{ file: 'a', line: 1, summary: 's' }]), 'code-review')
  assert.equal(detectImport({ findings: 1 }), undefined)
})

test('a fix hunk that serves no finding: the cursor points at it on focus, at any level but off', () => {
  setLocale('en')
  const finding = { id: 'f', file: 'a.ts', line: 1, looseFix: true }
  const cues = rulesFor({ kind: 'finding-focused', id: 'f' }, { level: 'quiet', finding })
  assert.deepEqual(cues.map((c) => [c.form, c.target.kind === 'element' ? c.target.id : '', c.text ?? '']), [['pointer', 'card.fix.loose', ''], ['label', 'card.fix.loose', 'This change serves no finding']])
  assert.deepEqual(rulesFor({ kind: 'finding-focused', id: 'f' }, { level: 'off', finding }), [])
  assert.deepEqual(rulesFor({ kind: 'finding-focused', id: 'f' }, { level: 'quiet', finding: { ...finding, looseFix: undefined } }), [])
})
