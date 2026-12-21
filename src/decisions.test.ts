import { REVIEW_EXT } from './build.mjs'
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { finishSummary, findingState, handedOver, orderFindings, progress, reduce, sendBlocked, settled, statusLine, stillToSend, submissionKey } from './decisions'
import { parseReview, type Review } from './format'
import { mergeReview } from './merge'
import { setLocale } from './i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')

function sample(): Review {
  const r = parseReview(readFileSync(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url), 'utf8'))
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
  const r2 = reduce(r1, { ...undo!, at: '2026-12-17T13:00:00Z' }).review
  assert.equal(find(r2, 'post-not-idempotent').decision, undefined)
})

test('undo leaves a different decision pressed in the same millisecond', () => {
  const base = sample()
  const id = 'post-not-idempotent'
  const mine = reduce(base, { type: 'dismiss', ids: [id], reason: 'intended', at })
  const theirs = reduce(base, { type: 'accept', ids: [id], at }).review
  const undone = reduce(mine.review, { ...mine.undo!, at: '2026-12-17T10:00:01Z' }).review
  assert.equal(find(mergeReview(base, theirs, undone), id).decision?.state, 'accepted')
  assert.equal(find(mergeReview(base, mine.review, undone), id).decision, undefined)
})

test('a legacy delivery that already contains every remaining submitted decision is not repeated', () => {
  const id = 'post-not-idempotent'
  const original = sample()
  const base = { ...original, findings: [find(original, id), find(original, 'magic-retries')] }
  const first = reduce(reduce(base, { type: 'accept', ids: [id], at }).review, { type: 'submit', at }).review
  const delivered: Review = { ...first, handoff: { at, workspace: 'feature', path: 'live', agent: 'claude', terminalId: 't', key: 'v5;post-not-idempotent:accepted' } }
  const later = reduce(delivered, { type: 'accept', ids: ['magic-retries'], at }).review
  assert.equal(stillToSend(later, 'v6;magic-retries:accepted,post-not-idempotent:accepted'), undefined)
  const withNote: Review = { ...later, notes: [{ id: 'n1', file: 'src/api/client.ts', line: 3, text: 'Keep this here', at: '2026-12-17T11:00:00Z' }] }
  assert.equal(stillToSend(withNote, 'v6;magic-retries:accepted,post-not-idempotent:accepted'), 'v6;post-not-idempotent:accepted')
})

test('undo of 다시 열기 keeps an agent answer that arrived since', () => {
  const fixed = (f: Review['findings'][number]) => ({ ...f, decision: { state: 'accepted' as const, at, submitted: true }, fix: { hunks: [], at } })
  const r0 = { ...sample(), findings: sample().findings.map((f) => (f.id === 'retry-on-4xx' ? fixed(f) : f)) }
  const { review: r1, undo } = reduce(r0, { type: 'fixVerdict', id: 'retry-on-4xx', verdict: 'reopened', at: '2026-12-17T11:00:00Z' })
  const answered = { ...r1, findings: r1.findings.map((f) => (f.id === 'retry-on-4xx' ? { ...f, thread: [...f.thread, { id: 'a1', from: 'agent' as const, text: 'ok', at }] } : f)) }
  const f = find(reduce(answered, { ...undo!, at: '2026-12-17T13:00:00Z' }).review, 'retry-on-4xx')
  assert.deepEqual([f.fix?.verdict, f.decision, f.thread.at(-1)?.id], [undefined, { state: 'accepted', at, submitted: true }, 'a1'])
})

test('dismiss many at once with a reason and text; undo restores each one', () => {
  const r0 = sample()
  const ids = ['no-jitter', 'magic-retries']
  const { review: r1, undo } = reduce(r0, { type: 'dismiss', ids, reason: 'intended', text: '의도', at })
  for (const id of ids) assert.deepEqual(find(r1, id).decision, { state: 'dismissed', reason: 'intended', text: '의도', at })
  const r2 = reduce(r1, { ...undo!, at: '2026-12-17T13:00:00Z' }).review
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
  // Its delivery unknown (the worker restarted mid-hand-off): the same decisions are not sent again, changed ones are.
  assert.equal(sendBlocked(sent, undefined, false, key), 'unknown')
  assert.equal(sendBlocked(reduce(sent, { type: 'choose', ids: ['no-jitter'], choice: 'B', at }).review, undefined, false, key), undefined)
})

test('questions show as pending until the agent answers', () => {
  const r = reduce(sample(), { type: 'ask', handoff: true, id: 'magic-retries', entryId: 'q1', text: '왜 5죠?', at }).review
  assert.equal(findingState(find(r, 'magic-retries')), 'question')
  assert.equal(findingState(find(r, 'abort-listener-leak')), 'answered')
  assert.equal(reduce(r, { type: 'ask', handoff: true, id: 'magic-retries', entryId: 'q2', text: '   ', at }).review, r)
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

test('a decision put back to what the agent has: handed over only when no other delivery is in flight, by reduce, settled and handedOver alike', () => {
  const id = 'no-jitter'
  const base = sample()
  const one = (r: Review, a: Parameters<typeof reduce>[1]) => reduce(r, a).review
  // A delivered, B (a dismissal) sent and being delivered, then another tab goes through a draft and back to A.
  const a = one(one(base, { type: 'accept', ids: [id], at }), { type: 'submit', at })
  const handoff = { at, workspace: 'w', key: submissionKey(a), path: 'live' as const, agent: 'claude', terminalId: 't' }
  const b = one({ ...a, handoff }, { type: 'dismiss', ids: [id], reason: 'intended', at: '2026-12-17T11:00:00Z' })
  const bSent = { ...one(b, { type: 'submit', at: '2026-12-17T11:00:00Z' }), delivering: { key: submissionKey(one(b, { type: 'submit', at: '2026-12-17T11:00:00Z' })), gen: 'g' } }
  const backToA = (r: Review) => one(one(r, { type: 'dismiss', ids: [id], reason: 'false-positive', at: '2026-12-17T12:00:00Z' }), { type: 'accept', ids: [id], at: '2026-12-17T12:01:00Z' })
  const held = backToA(bSent)
  assert.deepEqual([find(held, id).decision?.state, find(held, id).decision?.submitted, handedOver(held, find(held, id)), find(settled(held), id).decision?.submitted], ['accepted', undefined, false, undefined])
  // B's hand-off failed and its mark was removed: the agent has A.
  const { delivering: _d, ...failed } = bSent
  const back = backToA(failed)
  assert.deepEqual([find(back, id).decision?.submitted, handedOver(back, find(back, id))], [true, true])
  const unmarked = { ...back, findings: back.findings.map((f) => (f.id === id ? { ...f, decision: { ...f.decision!, submitted: undefined } } : f)) }
  assert.deepEqual([handedOver(unmarked, find(unmarked, id)), find(settled(unmarked), id).decision?.submitted], [true, true])
})

test('undo puts back only the decision its own action made: one another tab made since stays', () => {
  const id = 'magic-retries'
  const t = (h: number) => `2026-12-17T${h}:00:00Z`
  const accepted = reduce(sample(), { type: 'accept', ids: [id], at: t(10) })
  const other = reduce(accepted.review, { type: 'dismiss', ids: [id], reason: 'intended', at: t(11) })
  assert.equal(reduce(other.review, { ...accepted.undo!, at: t(12) }).review, other.review)
  // In one tab, undo after undo goes back all the way.
  const one = reduce(other.review, { ...other.undo!, at: t(12) }).review
  assert.deepEqual(find(one, id).decision, { state: 'accepted', at: t(10) })
  assert.equal(find(reduce(one, { ...accepted.undo!, at: t(13) }).review, id).decision, undefined)
  // Pressed again on the decision it already has: undoing that press changes no decision.
  const twice = reduce(accepted.review, { type: 'accept', ids: [id], at: t(11) })
  assert.deepEqual(find(reduce(twice.review, { ...twice.undo!, at: t(12) }).review, id), find(accepted.review, id))
  // Sent since: what is put back is not what the agent has.
  const sent = reduce(reduce(reduce(accepted.review, { type: 'submit', at: t(10) }).review, { type: 'dismiss', ids: [id], reason: 'intended', at: t(11) }).review, { type: 'submit', at: t(11) }).review
  const back = reduce(sent, { type: 'restore', at: t(12), entries: [{ id, made: { state: 'dismissed', reason: 'intended', at: t(11) }, decision: { state: 'accepted', at: t(10), submitted: true, sentAt: t(10) } }] }).review
  assert.deepEqual(find(back, id).decision, { state: 'accepted', at: t(10), sentAt: t(11) })
  // 다시 열기, then decided again in another tab.
  const fixed = { ...accepted.review, findings: accepted.review.findings.map((f) => (f.id === id ? { ...f, fix: { hunks: [], at: t(10) } } : f)) }
  const reopened = reduce(fixed, { type: 'fixVerdict', id, verdict: 'reopened', at: t(11) })
  const again = reduce(reopened.review, { type: 'dismiss', ids: [id], reason: 'intended', at: t(12) }).review
  assert.equal(reduce(again, { ...reopened.undo!, at: t(13) }).review, again)
})

test('a decision an older tab saved as submitted while another one is on its way does not count as handed over', () => {
  const id = 'no-jitter'
  const a = reduce(reduce(sample(), { type: 'accept', ids: [id], at }).review, { type: 'submit', at }).review
  const b = reduce(reduce(a, { type: 'dismiss', ids: [id], reason: 'intended', at }).review, { type: 'submit', at }).review
  const mid: Review = { ...a, handoff: { at, workspace: 'w', key: submissionKey(a), path: 'live', agent: 'claude', terminalId: 't' }, delivering: { key: submissionKey(b), gen: 'g' } }
  assert.deepEqual([handedOver(mid, find(mid, id)), find(settled(mid), id).decision?.submitted], [false, undefined])
  // The one on its way does: the agent may read it before the record is written.
  assert.equal(handedOver({ ...mid, findings: b.findings }, find(b, id)), true)
})
