import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { finishSummary, findingState, nextUndecided, orderFindings, progress, reduce, sendBlocked, statusLine } from './decisions'
import { parseReview, type Review } from './format'
import { setLocale } from './i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

function sample(): Review {
  const r = parseReview(readFileSync(new URL('../examples/sample.orcareview', import.meta.url), 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
const at = '2026-12-17T10:00:00Z'
const find = (r: Review, id: string) => r.findings.find((f) => f.id === id)!

test('list order: severity, then file order, then line', () => {
  assert.deepEqual(orderFindings(sample()).map((f) => f.id), [
    'post-not-idempotent',
    'sleep-already-aborted',
    'abort-listener-leak',
    'retry-on-4xx',
    'no-jitter',
    'magic-retries',
    'config-default',
    'lost-attempts'
  ])
})

test('accept, then undo puts the old decision back', () => {
  const r0 = sample()
  const { review: r1, undo } = reduce(r0, { type: 'accept', ids: ['post-not-idempotent'], at })
  assert.equal(find(r1, 'post-not-idempotent').decision?.state, 'accepted')
  assert.equal(progress(r1).blockingLeft, 0)
  const r2 = reduce(r1, undo!).review
  assert.deepEqual(r2, r0)
})

test('undo of 다시 열기 keeps an agent answer that arrived since', () => {
  const fixed = (f: Review['findings'][number]) => ({ ...f, decision: { state: 'accepted' as const, at, submitted: true }, fix: { hunks: [], at } })
  const r0 = { ...sample(), findings: sample().findings.map((f) => (f.id === 'retry-on-4xx' ? fixed(f) : f)) }
  const { review: r1, undo } = reduce(r0, { type: 'fixVerdict', id: 'retry-on-4xx', verdict: 'reopened', at: '2026-12-17T11:00:00Z' })
  const answered = { ...r1, findings: r1.findings.map((f) => (f.id === 'retry-on-4xx' ? { ...f, thread: [...f.thread, { id: 'a1', from: 'agent' as const, text: 'ok', at }] } : f)) }
  const f = find(reduce(answered, undo!).review, 'retry-on-4xx')
  assert.deepEqual([f.fix?.verdict, f.decision, f.thread.at(-1)?.id], [undefined, { state: 'accepted', at, submitted: true }, 'a1'])
})

test('dismiss many at once with a reason and text; undo restores each one', () => {
  const r0 = sample()
  const ids = ['no-jitter', 'magic-retries']
  const { review: r1, undo } = reduce(r0, { type: 'dismiss', ids, reason: 'intended', text: '의도', at })
  for (const id of ids) assert.deepEqual(find(r1, id).decision, { state: 'dismissed', reason: 'intended', text: '의도', at })
  const r2 = reduce(r1, undo!).review
  assert.deepEqual(find(r2, 'no-jitter').decision, find(r0, 'no-jitter').decision) // the earlier out-of-scope dismissal
  assert.equal(find(r2, 'magic-retries').decision, undefined)
})

test('decisions stay drafts until submit marks them all and sets status', () => {
  let r = reduce(sample(), { type: 'accept', ids: ['post-not-idempotent'], at }).review
  assert.ok(r.findings.every((f) => !f.decision?.submitted))
  r = reduce(r, { type: 'submit', at }).review
  assert.equal(r.status, 'submitted')
  assert.ok(r.findings.filter((f) => f.decision).every((f) => f.decision!.submitted))
  assert.ok(r.findings.filter((f) => !f.decision).every((f) => f.decision === undefined))
})

test('a sent choice changed to another option can be sent again', () => {
  const one = { ...sample(), findings: [{ ...find(sample(), 'no-jitter'), decision: undefined }] }
  const sent = reduce(reduce(one, { type: 'choose', ids: ['no-jitter'], choice: 'A, then B', at }).review, { type: 'submit', at }).review
  const key = 'no-jitter:accepted=A%2C%20then%20B'
  assert.equal(sendBlocked(sent, key, false), 'same')
  const old = { ...sent, handoff: { at, path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: 'no-jitter:accepted' } }
  assert.equal(sendBlocked(old, old.handoff.key, false), 'same', 'a key recorded before choices were in it')
  assert.equal(sendBlocked(reduce(sent, { type: 'choose', ids: ['no-jitter'], choice: 'B', at }).review, key, false), undefined)
})

test('questions show as pending until the agent answers', () => {
  const r = reduce(sample(), { type: 'ask', handoff: true, id: 'magic-retries', entryId: 'q1', text: '왜 5죠?', at }).review
  assert.equal(findingState(find(r, 'magic-retries')), 'question')
  assert.equal(findingState(find(r, 'abort-listener-leak')), 'answered')
  assert.equal(reduce(r, { type: 'ask', handoff: true, id: 'magic-retries', entryId: 'q2', text: '   ', at }).review, r)
})

test('next undecided skips decided findings and wraps', () => {
  const r = sample()
  assert.equal(nextUndecided(r, 'abort-listener-leak')?.id, 'magic-retries') // skips accepted retry-on-4xx and dismissed no-jitter
  assert.equal(nextUndecided(r, 'lost-attempts')?.id, 'post-not-idempotent')
  const all = reduce(r, { type: 'accept', ids: r.findings.map((f) => f.id), at }).review
  assert.equal(nextUndecided(all, 'lost-attempts'), undefined)
})

test('finish summary counts and warns about unopened finding-free files', () => {
  const r = reduce(sample(), { type: 'ask', id: 'lost-attempts', entryId: 'c2', text: 'ok', at, handoff: false }).review
  const s = finishSummary(r, new Set())
  assert.equal(s.accepted, 1)
  assert.equal(s.acceptedWithSuggestion, 1)
  assert.deepEqual(s.byReason, { 'false-positive': 0, intended: 0, 'out-of-scope': 1 })
  assert.equal(s.comments, finishSummary(sample(), new Set()).comments + 1)
  assert.deepEqual(s.unopenedFiles, ['src/api/index.ts'])
  assert.deepEqual(finishSummary(r, new Set(['src/api/index.ts'])).unopenedFiles, [])
})

test('status line: marks and words, fix shown with its short commit', () => {
  const r = sample()
  assert.deepEqual(statusLine(find(r, 'post-not-idempotent')), [])
  assert.deepEqual(statusLine(find(r, 'retry-on-4xx')), ['✓ 수락', '◐ 수정 커밋 a1b2c3d'])
  const dismissed = reduce(r, { type: 'dismiss', ids: ['magic-retries'], reason: 'out-of-scope', text: '다음 PR', at }).review
  assert.deepEqual(statusLine(find(dismissed, 'magic-retries')), ['✕ 기각 · 범위 밖 — 다음 PR'])
  const asked = reduce(r, { type: 'ask', handoff: true, id: 'lost-attempts', entryId: 'q1', text: '왜?', at }).review
  assert.deepEqual(statusLine(find(asked, 'lost-attempts')), ['? 에이전트 답변 대기'])
})
