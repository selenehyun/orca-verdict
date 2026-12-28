// "마지막으로 본 이후" and fix verdicts (src/decisions.ts) and the header checks (src/format.ts).
import { REVIEW_EXT } from './build.mjs'
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { checkSummary, checksOf, ghChecks, parseReview, serializeReview, type Review, type ReviewFile } from './format'
import { reduce } from './decisions'
import { deltaItems, deltaOf, isEmpty, markSeen, snapshot } from './decisions'
import { canAskAgain, resend, roundDone, roundState, sendBlocked, stillToSend, submissionKey, unfixed } from './decisions'

const load = (): Review => {
  const r = parseReview(readFileSync(new URL(`../examples/sample-30${REVIEW_EXT}`, import.meta.url), 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
const at = '2026-12-17T10:00:00Z'
const later = '2026-12-17T11:00:00Z'
const withFinding = (r: Review, id: string, fn: (f: Review['findings'][number]) => Review['findings'][number]): Review => ({ ...r, findings: r.findings.map((f) => (f.id === id ? fn(f) : f)) })
const withoutQuestions = (r: Review): Review => ({ ...r, findings: r.findings.map((f) => ({ ...f, thread: [] })) })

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

test('an outside change that only swaps one emoji for another is new again', () => {
  const r = load()
  const light = (text: string): ReviewFile[] => [{ path: 'src/far.ts', hunks: [{ header: '@@ -40,0 +41 @@', lines: [{ type: 'add', newNo: 41, text }] }] }]
  const seen = markSeen(snapshot(r, at, 'abc1234'), r, deltaItems(deltaOf(r, snapshot(r, at, 'abc1234'), light("'🔴'")), [])[0])
  assert.deepEqual(deltaOf(r, seen, light("'🔴'")).outside.length, 0)
  assert.deepEqual(deltaOf(r, seen, light("'🟢'")).outside.length, 1)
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
  const { undid: _marks, ...restored } = reduce(again.review, { ...again.undo!, at: '2026-12-17T13:00:00Z' }).review.findings.find((f) => f.id === 'b2')!
  assert.deepEqual(restored, { ...r.findings.find((f) => f.id === 'b2'), undoneAt: '2026-12-17T13:00:00Z' })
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
  assert.equal(checkSummary([{ name: 'a', status: 'skipped' }]).state, 'skipped', 'nothing ran: not passed')
  assert.equal(checkSummary([{ name: 'a', status: 'pass' }, { name: 'b', status: 'pending' }]).state, 'pending')
  assert.deepEqual(checkSummary([{ name: 'a', status: 'fail' }, { name: 'b', status: 'pending' }, { name: 'c', status: 'fail' }]), { state: 'fail', failed: 2, pending: 1, total: 3 })
})

test('since last looked: the same change at two places is two items; a hunk cut for size is still listed', () => {
  const r = load()
  const one = (old: number) => ({ header: `@@ -${old} +${old} @@`, lines: [{ type: 'del' as const, oldNo: old, text: 'x' }, { type: 'add' as const, newNo: old, text: 'y' }] })
  const d = deltaOf(r, snapshot(r, at, 'abc1234'), [{ path: 'src/far.ts', hunks: [one(400), one(900), { header: '@@ -1200 +1200,9000 @@', lines: [] }] }])
  assert.deepEqual(d.outside.map((o) => [o.line, !!o.cut]), [[400, false], [900, false], [1200, true]])
  assert.equal(new Set(d.outside.map((o) => o.id)).size, 3)
})

test('send again: a note on a handed-off finding, or a choice made after an older-format hand-off, is a change', () => {
  const sent = reduce(reduce(load(), { type: 'accept', ids: ['b2'], at }).review, { type: 'submit', at }).review
  const handed = { ...sent, handoff: { at, path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent) } }
  assert.equal(resend(handed, handed.handoff.key).changed, 0)
  const noted = reduce(handed, { type: 'ask', id: 'b2', entryId: 'n1', text: 'also rename it', at: later, handoff: false }).review
  assert.equal(resend(noted, handed.handoff.key).changed, 1)
  const asked = reduce(handed, { type: 'ask', id: 'b2', entryId: 'q1', text: 'why here?', at: later, handoff: true }).review
  assert.equal(resend(asked, handed.handoff.key).changed, 1, 'a question handed over after the hand-off')
  // Keys from before notes and choices were in them: `b2:accepted`.
  assert.equal(resend(noted, 'b2:accepted').changed, 1)
  assert.equal(resend(handed, 'b2:accepted').changed, 0)
  const chose = reduce(handed, { type: 'choose', ids: ['b2'], choice: 'Option B', at: later }).review
  assert.equal(resend(chose, 'b2:accepted').changed, 1)
  const dismissed = reduce(reduce(load(), { type: 'dismiss', ids: ['b2'], reason: 'intended', at }).review, { type: 'submit', at }).review
  assert.equal(resend(reduce(dismissed, { type: 'dismiss', ids: ['b2'], reason: 'out-of-scope', at: later }).review, submissionKey(dismissed)).changed, 1, 'another dismiss reason')
})

test('a round: over only when every accepted finding has its fix; the fix of a reopened one is no change to send', () => {
  const send = (r: Review): Review => {
    const s = reduce(r, { type: 'submit', at }).review
    return { ...s, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(s) } }
  }
  const fixed = (r: Review, id: string, fixAt: string): Review => ({ ...withFinding(r, id, (f) => ({ ...f, fix: { base: 'abc1234', at: fixAt, read: fixAt, hunks: [] } })), status: 'fixing' })
  let r = send(reduce(withoutQuestions(load()), { type: 'accept', ids: ['b1', 'b2'], at }).review)
  r = fixed(r, 'b1', later)
  assert.equal(roundDone(r), false, 'b2 has none yet')
  assert.equal(roundDone({ ...r, status: 'done' }), false)
  r = fixed(r, 'b2', later)
  assert.equal(roundDone(r), true)
  // Reopened, sent again, fixed again.
  r = send(reduce(r, { type: 'fixVerdict', id: 'b2', verdict: 'reopened', at: later }).review)
  assert.equal(roundDone({ ...r, status: 'fixing' }), false)
  r = fixed(r, 'b2', '2026-12-17T12:00:00Z')
  assert.deepEqual([resend(r, r.handoff!.key).changed, roundDone(r)], [0, true])
  r = reduce(r, { type: 'fixVerdict', id: 'b2', verdict: 'reopened', at: later }).review
  assert.equal(resend(r, r.handoff!.key).changed, 1, 'reopened once more')
  // Nothing accepted ends the round too.
  assert.equal(roundDone({ ...send(reduce(withoutQuestions(load()), { type: 'dismiss', ids: ['b1'], reason: 'intended', at }).review), status: 'done' }), true)
})

test('a sent review is in one state: working until the agent answered all of it, then done, and working again once sent again', () => {
  const send = (r: Review, when: string): Review => {
    const s = reduce(r, { type: 'submit', at: when }).review
    return { ...s, handoff: { at: when, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(s) } }
  }
  const third = '2026-12-17T12:00:00Z'
  const fresh = { ...load(), findings: load().findings.map((f) => ({ ...f, thread: [] })) } // the sample has a question of its own, unanswered
  assert.equal(roundState(fresh), undefined, 'never sent')
  const first = send(reduce(fresh, { type: 'accept', ids: ['b1'], at }).review, at)
  assert.deepEqual(roundState(first), { changed: 0, now: 'working' })
  const over: Review = { ...withFinding(first, 'b1', (f) => ({ ...f, fix: { base: 'abc1234', at: later, read: at, hunks: [] } })), status: 'done' }
  assert.deepEqual(roundState(over), { changed: 0, now: 'done' })
  const back = reduce(over, { type: 'fixVerdict', id: 'b1', verdict: 'reopened', at: later }).review
  assert.deepEqual(roundState(back), { changed: 1, now: undefined }, 'sent back, not sent yet: nobody works on it and it is not done')
  assert.deepEqual(roundState(send(back, later)), { changed: 0, now: 'working' })
  // Sent again with every fix still in place: a finding dismissed since, then a question.
  const dismissed = send(reduce(over, { type: 'dismiss', ids: ['b1'], reason: 'intended', at: later }).review, later)
  assert.deepEqual(roundState(dismissed), { changed: 0, now: 'done' }, 'dismissals owe nothing even before a report')
  const asked = send(reduce(over, { type: 'ask', id: 'b1', entryId: 'q1', text: 'Why here?', at: later, handoff: true }).review, later)
  assert.deepEqual(roundState(asked), { changed: 0, now: 'working' })
  // review_answer leaves the status alone: the answer ends it.
  assert.deepEqual(roundState(withFinding(asked, 'b1', (f) => ({ ...f, thread: [...f.thread, { id: 'a1', from: 'agent', text: 'It is the entry.', at: third }] }))), { changed: 0, now: 'done' })
})

test('the question of a second send ends a dismissal-only round when answered', () => {
  const send = (r: Review, when: string) => {
    const s = reduce(r, { type: 'submit', at: when, send: when }).review
    return { ...s, handoff: { at: when, path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(s), send: when } }
  }
  const clean = { ...load(), findings: load().findings.map(({ fix: _fix, ...f }) => ({ ...f, thread: [] })) }
  const dismissed = send(reduce(clean, { type: 'dismiss', ids: ['b1'], reason: 'intended', at }).review, at)
  const asked = send(reduce(dismissed, { type: 'ask', id: 'b1', entryId: 'q', text: 'Why?', at: later, handoff: true }).review, later)
  const answered = withFinding(asked, 'b1', (f) => ({ ...f, thread: [...f.thread, { id: 'a', from: 'agent', at: '2026-12-17T12:00:00Z', text: 'Because.' }] }))
  assert.equal(roundDone(answered), true)
})

test('the last fix and a done report leave the current question owed', () => {
  const clean = { ...load(), findings: load().findings.map((f) => ({ ...f, thread: [] })) }
  const accepted = reduce(clean, { type: 'accept', ids: ['b1'], at }).review
  const asked = reduce(accepted, { type: 'ask', id: 'b2', entryId: 'q', text: 'Why?', at, handoff: true }).review
  const sent = reduce(asked, { type: 'submit', at }).review
  const r = { ...sent, handoff: { at, path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent), send: 'sent' } }
  const fixed = withFinding(r, 'b1', (f) => ({ ...f, fix: { base: 'abc1234', at: later, read: at, hunks: [], noChange: 'Already right.' }, thread: [{ id: 'old', from: 'agent', at: later, text: 'A late reply to another finding.' }] }))
  assert.equal(roundState({ ...fixed, status: 'fixing' })?.now, 'working')
  assert.equal(roundState({ ...fixed, status: 'done' })?.now, 'working')
})

test('a reply on another finding does not finish the question sent in this round', () => {
  const clean = { ...load(), findings: load().findings.map((f) => ({ ...f, thread: [] })) }
  const accepted = reduce(clean, { type: 'accept', ids: ['b1'], at }).review
  const sent = reduce(accepted, { type: 'submit', at }).review
  const fixed = withFinding(sent, 'b1', (f) => ({ ...f, fix: { base: 'abc1234', at: later, read: at, hunks: [] } }))
  const handoff = { at, path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent), send: 'first' }
  const asked = reduce({ ...fixed, handoff, status: 'done' }, { type: 'ask', id: 'b2', entryId: 'new', text: 'Why?', at: later, handoff: true }).review
  const next = { ...asked, status: 'submitted' as const, handoff: { ...handoff, at: later, key: submissionKey(asked), send: 'second' } }
  const late = withFinding(next, 'b1', (f) => ({ ...f, thread: [{ id: 'old', from: 'agent', at: '2026-12-17T12:00:00Z', text: 'An old reply.' }] }))
  assert.deepEqual(roundState(late), { changed: 0, now: 'working' })
})

test('withdrawing the last delivered question leaves a finished round and nothing to resend', () => {
  const asked = reduce(withoutQuestions(load()), { type: 'ask', id: 'b1', entryId: 'q', text: 'Why?', at, handoff: true }).review
  const sent = reduce(asked, { type: 'submit', at }).review
  const key = submissionKey(sent)
  const withdrawn = withFinding({ ...sent, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key, send: 'first' } }, 'b1', (f) => ({ ...f, thread: [] }))
  assert.deepEqual(roundState(withdrawn), { changed: 0, now: 'done' })
  assert.equal(sendBlocked(withdrawn, key, false), 'same')
  assert.equal(stillToSend(withdrawn, key), undefined)
})

for (const decision of ['dismiss', 'accept'] as const) {
  test(`withdrawing a question preserves the completed ${decision} decision`, () => {
    const draft = reduce(withoutQuestions(load()), decision === 'dismiss'
      ? { type: 'dismiss', ids: ['b1'], reason: 'intended', at }
      : { type: 'accept', ids: ['b1'], at }).review
    const send = (r: Review, when: string): Review => {
      const sent = reduce(r, { type: 'submit', at: when }).review
      return { ...sent, handoff: { at: when, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent), send: when } }
    }
    const sent = send(draft, at)
    const done = decision === 'accept'
      ? withFinding(sent, 'b1', (f) => ({ ...f, fix: { hunks: [], at: later, read: at, noChange: 'Already right.' } }))
      : sent
    const asked = send(reduce(done, { type: 'ask', id: 'b1', entryId: 'q', text: 'Why?', at: later, handoff: true }).review, later)
    const withdrawn = withFinding(asked, 'b1', (f) => ({ ...f, thread: [] }))
    assert.deepEqual(roundState(withdrawn), { changed: 0, now: 'done' })
    assert.equal(roundDone(withdrawn), true)
    assert.equal(stillToSend(withdrawn, asked.handoff!.key), undefined)
    const changed = reduce(withdrawn, { type: 'dismiss', ids: ['b1'], reason: 'out-of-scope', at: '2026-12-17T12:00:00Z' }).review
    assert.deepEqual(roundState(changed), { changed: 1, now: undefined })
    assert.equal(roundDone(changed), false)
  })
}

test('after a restart a question still owed can go through the same retry path as a fix', () => {
  const asked = reduce(load(), { type: 'ask', id: 'b1', entryId: 'q', text: 'Why?', at, handoff: true }).review
  const sent = reduce(asked, { type: 'submit', at }).review
  const key = submissionKey(sent)
  const back = parseReview(serializeReview({ ...sent, status: 'done', handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key, send: 'sent' } }))
  assert.ok(back.ok && back.review.handoff)
  assert.equal(canAskAgain(back.review, back.review.handoff, Date.parse(at) + 119_999), false)
  assert.equal(canAskAgain(back.review, back.review.handoff, Date.parse(at) + 120_000), true)
  assert.equal(stillToSend(back.review, key, true), key)
})

test('a done report cannot substitute for a timed decision’s missing fix', () => {
  const chosen = reduce(load(), { type: 'choose', ids: ['b1'], at, choice: 'Use a queue' }).review
  const sent = reduce(chosen, { type: 'submit', at }).review
  const r: Review = { ...sent, status: 'done', handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(sent) } }
  assert.equal(roundState(r)?.now, 'working')
})

test('a fix belongs to the decision it was made for: another choice sent later, or dismissed and accepted again, owes a new answer', () => {
  const send = (r: Review, when = at): Review => {
    const s = reduce(r, { type: 'submit', at: when }).review
    return { ...s, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(s) } }
  }
  const answer = (r: Review, choice: string, fixAt: string): Review => ({ ...withFinding(r, 'b1', (f) => ({ ...f, fix: { base: 'abc1234', at: fixAt, read: fixAt, hunks: [], noChange: 'as is', choice } })), status: 'fixing' })
  const queued = reduce(answer(send(reduce(withoutQuestions(load()), { type: 'choose', ids: ['b1'], choice: 'Use a queue', at }).review), 'Use a queue', at), { type: 'fixVerdict', id: 'b1', verdict: 'ok', at }).review
  assert.equal(roundDone(queued), true)
  let r = send(reduce(queued, { type: 'choose', ids: ['b1'], choice: 'Keep it', at: later }).review, later)
  assert.deepEqual([roundDone(r), unfixed(r).map((f) => f.id)], [false, ['b1']])
  r = answer(r, 'Keep it', later)
  assert.deepEqual([roundDone(r), resend(r, r.handoff!.key).changed], [true, 0])
  // The same choice pressed again, or changed and put back before sending, owes nothing.
  assert.equal(roundDone(reduce(queued, { type: 'choose', ids: ['b1'], choice: 'Use a queue', at: later }).review), true)
  assert.deepEqual(unfixed(send(reduce(reduce(queued, { type: 'choose', ids: ['b1'], choice: 'Keep it', at: later }).review, { type: 'choose', ids: ['b1'], choice: 'Use a queue', at: later }).review)), [])
  // An older build's fix and send name no option and no read: the same pick is answered, another one sent now is owed.
  const old = withFinding(queued, 'b1', (f) => ({ ...f, fix: { ...f.fix!, choice: undefined, read: undefined }, decision: { ...f.decision!, sentAt: undefined } }))
  assert.deepEqual([unfixed(old).length, unfixed(send(reduce(old, { type: 'choose', ids: ['b1'], choice: 'Keep it', at: later }).review, later)).map((f) => f.id)], [0, ['b1']])
  // Changed and put back to what was sent: handed over still, nothing to send.
  const put = reduce(reduce(queued, { type: 'choose', ids: ['b1'], choice: 'Keep it', at: later }).review, { type: 'choose', ids: ['b1'], choice: 'Use a queue', at: later }).review
  assert.deepEqual([put.findings.find((f) => f.id === 'b1')!.decision!.submitted, resend(put, put.handoff!.key).changed], [true, 0])
  const accepted = answer(send(reduce(load(), { type: 'accept', ids: ['b1'], at }).review), '', at)
  const dismissed = send(reduce(accepted, { type: 'dismiss', ids: ['b1'], reason: 'intended', at: later }).review, later)
  assert.deepEqual(unfixed(send(reduce(dismissed, { type: 'accept', ids: ['b1'], at: later }).review, later)).map((f) => f.id), ['b1'])
})

test('finding ids holding the key\'s own ":" and ",": the round ends, and a key written before ids were encoded still matches', () => {
  const named = (r: Review): Review => ({ ...r, findings: r.findings.map((f) => (f.id === 'b1' ? { ...f, id: 'auth.ts:41' } : f.id === 'b2' ? { ...f, id: 'a,b' } : f)) })
  const send = (r: Review): Review => {
    const s = reduce(r, { type: 'submit', at }).review
    return { ...s, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(s) } }
  }
  const fixed = (r: Review, id: string, fixAt: string): Review => ({ ...withFinding(r, id, (f) => ({ ...f, fix: { base: 'abc1234', at: fixAt, read: fixAt, hunks: [] } })), status: 'fixing' })
  let r = fixed(fixed(send(reduce(named(withoutQuestions(load())), { type: 'accept', ids: ['auth.ts:41', 'a,b'], at }).review), 'auth.ts:41', later), 'a,b', later)
  r = fixed(send(reduce(r, { type: 'fixVerdict', id: 'auth.ts:41', verdict: 'reopened', at: later }).review), 'auth.ts:41', '2026-12-17T12:00:00Z')
  assert.deepEqual([resend(r, r.handoff!.key).changed, roundDone(r)], [0, true])
  // A key from before v5 holds ids raw.
  const raw = r.handoff!.key.replace('v6;', 'v4;').replace('auth.ts%3a41', 'auth.ts:41').replace('a%2cb', 'a,b')
  assert.equal(raw.includes('auth.ts:41:accepted') && raw.includes('a,b:accepted'), true)
  assert.equal(resend(r, raw).changed, 0)
})

test('ids that read as another id once encoded, or that encodeURIComponent cannot encode, compare as themselves', () => {
  const ids = new Map([['b1', 'foo:7'], ['b2', 'foo%3A7'], ['w1', '\ud800'], ['w2', 'a:accepted,b']])
  // `a:accepted,b` stays undecided, with a question handed over: an entry `…:open:ask@q`.
  const named = (r: Review): Review => ({ ...r, findings: r.findings.map((f) => ({ ...f, id: ids.get(f.id) ?? f.id, ...(f.id === 'w2' ? { thread: [{ id: 'q', from: 'human' as const, text: 'Why?', at }] } : {}) })) })
  const s = reduce(reduce(named(load()), { type: 'accept', ids: ['foo:7', 'foo%3A7', '\ud800'], at }).review, { type: 'submit', at }).review
  const r: Review = { ...s, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: submissionKey(s) } }
  assert.equal(resend(r, r.handoff!.key).changed, 0)
  // The same hand-off in a key from before v5, which held ids raw: nothing changed either.
  const raw = r.handoff!.key.replace('v6;', 'v4;').replace('foo%3a7', 'foo:7').replace('foo%253A7', 'foo%3A7').replace('a%3aaccepted%2cb', 'a:accepted,b').replace('09%3a00%3a00Z', '09:00:00Z')
  assert.equal(raw.includes('a:accepted,b:open:ask@q'), true)
  assert.equal(resend(r, raw).changed, 0)
})

test('an older key that reads more than one way counts as changed, whatever the file holds now', () => {
  const ids = new Map([['b1', 'a'], ['b2', 'b'], ['w2', 'a:accepted,b']])
  const named = (r: Review): Review => ({ ...r, findings: r.findings.map((f) => ({ ...f, id: ids.get(f.id) ?? f.id, thread: [] })) })
  const sent = (accept: string[]): Review => ({ ...reduce(reduce(named(load()), { type: 'accept', ids: accept, at }).review, { type: 'submit', at }).review, handoff: { at, path: 'live', agent: 'claude', terminalId: 't', workspace: 'w', key: 'v4;a:accepted,b:accepted' } })
  // `a` and `b` accepted and submitted fit one reading, `a:accepted,b` the other: the file cannot say which was sent.
  assert.ok(resend(sent(['a', 'b']), 'v4;a:accepted,b:accepted').changed > 0)
  // Sent as the one decision `a:accepted,b`, then cleared, and a and b accepted.
  const cleared = reduce(reduce(sent(['a:accepted,b']), { type: 'restore', entries: [{ id: 'a:accepted,b', made: { state: 'accepted', at } }], at: later }).review, { type: 'accept', ids: ['a', 'b'], at: later }).review
  assert.ok(resend(cleared, 'v4;a:accepted,b:accepted').changed > 0)
})

test('a hand-off key an older build wrote (v5) is read with its raw fix time; a new one is v6', () => {
  const one = (fixAt: string): Review => {
    const f = load().findings.find((x) => x.id === 'b1')!
    return { ...load(), status: 'submitted', findings: [{ ...f, id: 'b:1', thread: [{ id: 'n1', from: 'human', text: 'x', at, handoff: false }], decision: { state: 'accepted', at, submitted: true }, fix: { base: 'abc1234', hunks: [], at: fixAt, verdict: 'reopened' } }] }
  }
  assert.equal(resend(one('2026-12-17T10:00:00Z'), 'v5;b%3a1:accepted:reopened@2026-12-17T10:00:00Z:note@n1').changed, 0)
  assert.equal(resend(one('a,b'), 'v5;b%3a1:accepted:reopened@a,b:note@n1').changed, 0)
  assert.equal(resend(one('x:note@y'), 'v5;b%3a1:accepted:reopened@x:note@y:note@n1').changed, 0)
  assert.equal(resend(one('a,b'), 'v5;b%3a1:dismissed:reopened@a,b:note@n1').changed, 1)
  assert.equal(submissionKey(one('a,b')), 'v6;b%3a1:accepted:reopened@a%2cb:note@n1')
})
