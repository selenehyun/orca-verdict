import { REVIEW_EXT } from '../src/build.mjs'
import { readFileSync } from 'node:fs'
import { assert, mockEditorHost, test } from 'orca/testing'
import { reduce } from '../src/decisions'
import { parseReview, serializeReview, textTag, type ParseResult, type Review } from '../src/format'
import { mergeReview, sameReview } from '../src/merge'
import { acceptDiskUpdate, diskTags, dropSubmission, giveBack, hideShown, holdSubmission, mergesFor, revertToDisk, sameAsShown, start, submitOnto, submitting, withSubmission } from './sync'

const text = readFileSync(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url), 'utf8')
const at = '2026-12-17T10:00:00Z'
const parse = (t: string | undefined): Review => {
  const r = parseReview(t ?? '')
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.review
}
/** What review_answer does to the file. */
const agentAnswers = (r: Review): Review => ({
  ...r,
  findings: r.findings.map((f) => (f.id === 'magic-retries' ? { ...f, thread: [...f.thread, { id: 'a9', from: 'agent' as const, text: '상수로 뺄게요', at }] } : f))
})

test('an agent answer landing while a decision waits keeps both', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  assert.ok(doc.value.ok)
  if (!doc.value.ok) return
  const mine = reduce(doc.value.review, { type: 'accept', ids: ['post-not-idempotent'], at }).review
  host.conflictNext(serializeReview(agentAnswers(parse(text)))) // the agent writes first
  doc.change({ ok: true, review: mine })
  await host.flush() // as a save: conflict, merge, resend
  const saved = parse(host.text)
  const f = (id: string) => saved.findings.find((x) => x.id === id)!
  assert.equal(f('post-not-idempotent').decision?.state, 'accepted')
  assert.equal(f('magic-retries').thread.at(-1)?.text, '상수로 뺄게요')
  doc.dispose()
  host.dispose()
})

test('an intermediate autosave still matches after accepting, dismissing and accepting in one tab', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  const first = reduce(parse(text), { type: 'accept', ids: ['post-not-idempotent'], at }).review
  doc.change({ ok: true, review: first })
  await doc.flush()
  const autosaved = host.text
  assert.ok(autosaved)
  const second = reduce(first, { type: 'dismiss', ids: ['abort-listener-leak'], reason: 'intended', at }).review
  doc.change({ ok: true, review: second })
  await doc.flush()
  const third = reduce(second, { type: 'accept', ids: ['magic-retries'], at }).review
  doc.change({ ok: true, review: third })
  await doc.flush()
  assert.deepEqual(parse(host.text).findings.filter((f) => ['post-not-idempotent', 'abort-listener-leak', 'magic-retries'].includes(f.id)).map((f) => f.decision?.state), ['accepted', 'dismissed', 'accepted'])
  assert.notEqual(autosaved, host.text)
  assert.ok(diskTags().includes(textTag(text)))
  assert.ok(diskTags().includes(textTag(autosaved)))
  doc.dispose()
  host.dispose()
})

test('a missed agent answer refreshes the visible review and keeps the tab decision', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  const base = parse(text)
  const request = { id: 'missed-answer', agent: true as const, kind: 'question' as const, text: '왜 5?', at }
  const asked = reduce(base, { type: 'request', id: 'magic-retries', request }).review
  const mine = reduce(asked, { type: 'accept', ids: ['post-not-idempotent'], at }).review
  doc.change({ ok: true, review: mine })
  const answered = {
    ...asked,
    findings: asked.findings.map((f) => f.id !== 'magic-retries' ? f : {
      ...f,
      thread: [...f.thread, { id: 'a9', from: 'agent' as const, text: '상수로 뺄게요', at, requestId: request.id }],
      explain: { ...f.explain!, requests: [{ ...request, answeredAt: at }] }
    })
  }
  const disk = serializeReview(answered)
  const value = await acceptDiskUpdate(doc, disk, mine)
  assert.ok(value?.ok)
  assert.equal(value.review.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.state, 'accepted')
  assert.equal(value.review.findings.find((f) => f.id === 'magic-retries')?.thread.at(-1)?.text, '상수로 뺄게요')
  assert.ok(diskTags().includes(textTag(disk)))
  assert.equal(await acceptDiskUpdate(doc, serializeReview({ ...answered, summary: 'another change' }), value.review), undefined)
  doc.dispose()
  host.dispose()
})

test('an outside write with no pending edit replaces the view', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  let seen: Review | undefined
  doc.onReplace((v) => (seen = v.ok ? v.review : undefined))
  host.replace(serializeReview(agentAnswers(parse(text))))
  await host.flush()
  assert.equal(seen?.findings.find((f) => f.id === 'magic-retries')?.thread.length, 1)
  doc.dispose()
  host.dispose()
})

test('an outside write of the review on screen, as written, is unchanged; any other text redraws', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  const seen: ParseResult[] = []
  doc.onReplace((v) => seen.push(v))
  const shown = parse(text)
  host.replace(serializeReview(shown)) // a write that changed nothing (what a skipped no-op save looks like)
  await host.flush()
  host.replace(serializeReview(agentAnswers(shown)))
  await host.flush()
  assert.equal(seen.length, 2)
  assert.ok(sameAsShown(seen[0], shown))
  assert.ok(!sameAsShown(seen[1], shown))
  assert.ok(!sameAsShown(seen[0], undefined)) // nothing on screen yet: draw it
  assert.ok(!sameAsShown({ ok: false, errors: ['x'], text: '' }, shown))
  doc.dispose()
  host.dispose()
})

test('merge by id under unsaved edits: both sides add thread entries and notes; mine wins decisions and status', () => {
  const base = parse(text)
  // Agent: answers, attaches a fix, and reorders findings (merge must not care about position).
  const outside = agentAnswers({ ...base, status: 'fixing', findings: [...base.findings].reverse() })
  let mine = reduce(base, { type: 'ask', handoff: true, id: 'magic-retries', entryId: 'h1', text: '왜 5?', at }).review
  mine = reduce(mine, { type: 'dismiss', ids: ['lost-attempts'], reason: 'false-positive', at }).review
  mine = { ...mine, notes: [...mine.notes, { id: 'n9', file: 'src/api/retry.ts', line: 1, text: '좋음', at }] } // a note from an older build
  mine = reduce(mine, { type: 'submit', at }).review
  const merged = mergeReview(base, outside, mine)
  const f = (id: string) => merged.findings.find((x) => x.id === id)!
  assert.deepEqual(f('magic-retries').thread.map((t) => t.id), ['a9', 'h1'])
  assert.equal(f('lost-attempts').decision?.reason, 'false-positive')
  assert.equal(f('retry-on-4xx').decision?.submitted, true)
  assert.deepEqual(merged.notes.map((n) => n.id), ['n1', 'n9'])
  assert.equal(merged.status, 'submitted')
  assert.equal(merged.findings[0].id, outside.findings[0].id) // the outside order is kept
})

test('merge keeps the agent’s status when the human did not change it', () => {
  const base = parse(text)
  const outside = { ...base, status: 'done' as const }
  const mine = reduce(base, { type: 'accept', ids: ['magic-retries'], at }).review
  assert.equal(mergeReview(base, outside, mine).status, 'done')
})

test('explain merges by id: the human’s new request and the agent’s new steps both stay; the agent’s answeredAt wins', () => {
  const base = parse(text)
  const request = { id: 'q-new', kind: 'more' as const, at }
  const mine = reduce(base, { type: 'request', id: 'post-not-idempotent', request }).review
  const outside: Review = {
    ...base,
    findings: base.findings.map((f) =>
      f.id === 'sleep-already-aborted'
        ? { ...f, explain: { steps: [...f.explain!.steps, { id: 'more-code', kind: 'code' as const, path: 'src/api/retry.ts', ref: 'head' as const, line: 9, note: 'here' }], requests: f.explain!.requests.map((r) => ({ ...r, answeredAt: at })) } }
        : f
    )
  }
  const merged = mergeReview(base, outside, mine)
  const f = (id: string) => merged.findings.find((x) => x.id === id)!
  assert.deepEqual(f('post-not-idempotent').explain!.requests, [request])
  assert.deepEqual(f('sleep-already-aborted').explain!.steps.map((s) => s.id), ['claim', 'more-code'])
  assert.equal(f('sleep-already-aborted').explain!.requests[0].answeredAt, at)
})

test('the human’s 다시 열기 on a fix survives an agent answer merged in; a fix the agent replaced starts unjudged', () => {
  const base = parse(text)
  const mine = reduce(base, { type: 'fixVerdict', id: 'retry-on-4xx', verdict: 'reopened', at }).review
  assert.equal(mergeReview(base, agentAnswers(base), mine).findings.find((f) => f.id === 'retry-on-4xx')?.fix?.verdict, 'reopened')
  const refixed = { ...base, findings: base.findings.map((f) => (f.id === 'retry-on-4xx' ? { ...f, fix: { ...f.fix!, at: '2026-12-17T11:00:00Z' } } : f)) }
  assert.equal(mergeReview(base, refixed, mine).findings.find((f) => f.id === 'retry-on-4xx')?.fix?.verdict, undefined)
})

test('an unsaved 새로고침 (new diff, finding moved) survives an agent answer merged in', () => {
  const base = parse(text)
  const mine = { ...base, files: [...base.files].reverse(), findings: base.findings.map((f) => (f.id === 'magic-retries' ? { ...f, line: f.line + 5 } : f)) }
  const merged = mergeReview(base, agentAnswers(base), mine)
  const f = merged.findings.find((x) => x.id === 'magic-retries')!
  assert.deepEqual([merged.files.map((x) => x.path), f.line, f.thread.at(-1)?.id], [['src/api/index.ts', 'src/api/client.ts', 'src/api/retry.ts'], 32, 'a9'])
})

test('an unsaved 새로고침 that moved retry.ts down 10 lines: an agent finding and a note from the old diff follow it', () => {
  const note = { id: 'n2', file: 'src/api/retry.ts', line: 5, text: 'n', at }
  const base = { ...parse(text), notes: [note] }
  const down = (f: Review['files'][number]) => ({ ...f, hunks: f.hunks!.map((h) => ({ ...h, header: '@@ -1,0 +11,32 @@', lines: h.lines.map((l) => ({ ...l, newNo: l.newNo! + 10 })) })) })
  const mine = {
    ...base,
    files: base.files.map((f) => (f.path === 'src/api/retry.ts' ? down(f) : f)),
    findings: base.findings.map((f) => (f.file === 'src/api/retry.ts' ? { ...f, line: f.line + 10, ...(f.endLine ? { endLine: f.endLine + 10 } : {}) } : f)),
    notes: [{ ...note, line: 15 }]
  }
  const outside = { ...base, findings: [...base.findings, { id: 'new', file: 'src/api/retry.ts', line: 1, severity: 'nit', title: 'T', message: 'M', thread: [] } as Review['findings'][number]] }
  const merged = parse(serializeReview(mergeReview(base, outside, mine)))
  assert.deepEqual([merged.findings.find((f) => f.id === 'new')!.line, merged.notes[0]!.line], [11, 15])
})

test('the worker’s handoff record survives a merge with the human’s unsaved edits', () => {
  const base = parse(text)
  const handoff = { at, path: 'launch' as const, agent: 'claude', terminalId: 't-1', workspace: 'feature', key: 'k' }
  const mine = reduce(base, { type: 'accept', ids: ['post-not-idempotent'], at }).review
  const merged = mergeReview(base, { ...base, handoff }, mine)
  assert.equal(merged.handoff?.terminalId, 't-1')
  assert.equal(merged.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.state, 'accepted')
})

// Orca marks a custom editor tab clean when its buffer equals the disk text it loaded, and checks only when
// the editor sends an edit. So at hand-off the editor sends the file's exact text back, then the worker writes.
test('hand-off: the tab goes back to the file byte for byte, then reloads the worker write as is', async () => {
  const onDisk = JSON.stringify(JSON.parse(text)) // not how serializeReview writes, so only the raw text matches
  const host = mockEditorHost({ text: onDisk })
  const doc = await start()
  assert.ok(doc.value.ok)
  if (!doc.value.ok) return
  const mine = reduce(reduce(doc.value.review, { type: 'accept', ids: ['post-not-idempotent'], at }).review, { type: 'submit', at }).review
  doc.change({ ok: true, review: mine })
  await doc.flush()
  assert.notEqual(host.text, onDisk) // dirty
  await revertToDisk(doc, onDisk)
  assert.equal(host.text, onDisk) // byte-identical: Orca's rule says clean
  let seen: Review | undefined
  doc.onReplace((v) => (seen = v.ok ? v.review : undefined))
  const written = serializeReview(mine) // what writeSubmitted puts on disk
  const edits = host.edits.length
  host.replace(written)
  await host.flush()
  assert.equal(host.text, written) // the buffer is the file: nothing left unsaved
  assert.equal(seen?.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.submitted, true)
  assert.equal(host.edits.length, edits) // the reload sends nothing back
  doc.dispose()
  host.dispose()
})

test('hand-off: an edit made after the revert stays in the tab and merges with the worker write', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  if (!doc.value.ok) return
  const mine = reduce(reduce(doc.value.review, { type: 'accept', ids: ['post-not-idempotent'], at }).review, { type: 'submit', at }).review
  doc.change({ ok: true, review: mine })
  await doc.flush()
  await revertToDisk(doc, text)
  // The person comments before the worker write lands.
  const later = reduce(mine, { type: 'ask', handoff: false, id: 'magic-retries', entryId: 'h7', text: '나중 메모', at }).review
  host.conflictNext(serializeReview(mine)) // the worker write lands first
  doc.change({ ok: true, review: later })
  await host.flush()
  const saved = parse(host.text)
  assert.equal(saved.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.state, 'accepted')
  assert.equal(saved.findings.find((f) => f.id === 'magic-retries')?.thread.at(-1)?.text, '나중 메모')
  assert.notEqual(host.text, serializeReview(mine)) // still unsaved: the new comment is not on disk
  doc.dispose()
  host.dispose()
})

test('an outside write that does not parse, then one that does: the tab\'s unsaved decision stays and the agent\'s answer comes in', async () => {
  const host = mockEditorHost({ text })
  // The session's own merge, called as Orca calls it: a broken write leaves the last valid base in place.
  let merge: ((base: ParseResult, outside: ParseResult, mine: ParseResult) => ParseResult) | undefined
  const real = orca
  const document = { ...real.document!, session: ((o: { merge: typeof merge }) => ((merge = o.merge), real.document!.session(o as never))) as never }
  Object.defineProperty(globalThis, 'orca', { value: { ...real, document }, configurable: true, writable: true })
  const doc = await start()
  const base = parseReview(text)
  const broken = parseReview(text.slice(0, -2)) // an outside editor saved it without its closing brace
  if (!base.ok) return assert.fail('sample did not parse')
  const mine: ParseResult = { ok: true, review: reduce(base.review, { type: 'accept', ids: ['post-not-idempotent'], at }).review }
  assert.throws(() => merge!(base, broken, mine), /handoff\.otherReview/)
  const next = merge!(base, parseReview(serializeReview(agentAnswers(base.review))), mine)
  assert.ok(next.ok)
  if (!next.ok) return
  assert.equal(next.review.findings.find((x) => x.id === 'post-not-idempotent')?.decision?.state, 'accepted')
  assert.equal(next.review.findings.find((x) => x.id === 'magic-retries')?.thread.at(-1)?.text, '상수로 뺄게요')
  doc.dispose()
  Object.defineProperty(globalThis, 'orca', { value: real, configurable: true, writable: true })
  host.dispose()
})

test('an outside write that does not fit one file with the tab\'s review: the tab\'s stays and says so, and a smaller one later brings in what both added', async () => {
  const host = mockEditorHost({ text })
  let merge: ((base: ParseResult, outside: ParseResult, mine: ParseResult) => ParseResult) | undefined
  const real = orca
  const document = { ...real.document!, session: ((o: { merge: typeof merge }) => ((merge = o.merge), real.document!.session(o as never))) as never }
  Object.defineProperty(globalThis, 'orca', { value: { ...real, document }, configurable: true, writable: true })
  const doc = await start()
  let told = 0
  mergesFor({ boxes: () => [], tooBig: () => void told++ })
  const base = parse(text)
  const note = (id: string, size: number) => ({ id, file: 'src/api/retry.ts', line: 1, text: 'x'.repeat(size), at })
  const of = (...notes: Review['notes']): ParseResult => ({ ok: true, review: { ...base, notes: [...base.notes, ...notes] } })
  const mine = of(note('mine', 4_500_000))
  const big = of(note('agent', 10), note('log', 4_500_000))
  assert.equal(merge!(of(), big, mine), mine)
  assert.equal(told, 1)
  // Orca's base is the one kept out now.
  const next = merge!(big, of(note('agent', 10)), mine)
  assert.deepEqual([next.ok && next.review.notes.slice(base.notes.length).map((n) => n.id), told], [['agent', 'mine'], 1])
  doc.dispose()
  Object.defineProperty(globalThis, 'orca', { value: real, configurable: true, writable: true })
  host.dispose()
})

test('an outside write kept out as too big while a submission is on its way: a smaller one later still brings what the agent added', async () => {
  const host = mockEditorHost({ text })
  const doc = await start()
  mergesFor({ boxes: () => [], tooBig: () => {} })
  const base = parse(text)
  const note = (id: string, size: number) => ({ id, file: 'src/api/retry.ts', line: 1, text: 'x'.repeat(size), at })
  const of = (...notes: Review['notes']): Review => ({ ...base, notes: [...base.notes, ...notes] })
  const mine = of(note('mine', 4_500_000))
  holdSubmission(mine)
  const lands = (r: Review) => (host.replace(serializeReview(r)), new Promise((ok) => setTimeout(ok)))
  const big = of(note('agent', 10), note('log', 4_500_000))
  await lands(big)
  const kept = withSubmission(big, mine)
  assert.deepEqual(kept.notes.slice(base.notes.length).map((n) => n.id), ['mine'])
  await lands(of(note('agent', 10)))
  assert.deepEqual(withSubmission(of(note('agent', 10)), kept).notes.slice(base.notes.length).map((n) => n.id), ['agent', 'mine'])
  dropSubmission()
  // It landed with an answer, and a note written since does not fit beside it: no longer on its way, so the note is an unsaved edit.
  await lands(base)
  holdSubmission(base)
  await lands(big)
  assert.deepEqual([withSubmission(big, mine).notes.at(-1)?.id, submitting()], ['mine', false])
  doc.dispose()
  host.dispose()
})

test('decided in two tabs at once: the newer decision stays, whichever side it comes from; an undo never takes back the other tab’s', () => {
  const base = parse(text)
  const id = 'magic-retries'
  const [early, late] = ['2026-12-17T10:00:00Z', '2026-12-17T11:00:00Z']
  const accepted = reduce(base, { type: 'accept', ids: [id], at: early })
  const dismissed = reduce(base, { type: 'dismiss', ids: [id], reason: 'intended', at: late }).review
  const state = (r: Review) => r.findings.find((f) => f.id === id)?.decision?.state
  assert.deepEqual([state(mergeReview(base, dismissed, accepted.review)), state(mergeReview(base, accepted.review, dismissed))], ['dismissed', 'dismissed'])
  // In the same millisecond, and written with and without its milliseconds: one winner, whichever side each is on.
  const tie = reduce(base, { type: 'dismiss', ids: [id], reason: 'intended', at: '2026-12-17T10:00:00.000Z' }).review
  assert.deepEqual([state(mergeReview(base, tie, accepted.review)), state(mergeReview(base, accepted.review, tie))], ['accepted', 'accepted'])
  const soon = reduce(base, { type: 'dismiss', ids: [id], reason: 'intended', at: '2026-12-17T10:00:00.100Z' }).review
  assert.deepEqual([state(mergeReview(base, soon, accepted.review)), state(mergeReview(base, accepted.review, soon))], ['dismissed', 'dismissed'])
  const over = reduce(accepted.review, { type: 'dismiss', ids: [id], reason: 'intended', at: late }).review
  const undone = reduce(accepted.review, { ...accepted.undo!, at: '2026-12-17T12:00:00Z' }).review
  assert.deepEqual([state(mergeReview(accepted.review, over, undone)), state(mergeReview(accepted.review, undone, over))], ['dismissed', 'dismissed'])
  // Undone in both: the later undo's time stays, whichever side it is on.
  const undoneTwice = (at: string) => reduce(accepted.review, { ...accepted.undo!, at }).review
  const [one, two] = [undoneTwice('2026-12-17T12:00:00Z'), undoneTwice('2026-12-17T12:00:00.100Z')]
  const undoneAt = (r: Review) => r.findings.find((f) => f.id === id)?.undoneAt
  assert.deepEqual([undoneAt(mergeReview(accepted.review, one, two)), undoneAt(mergeReview(accepted.review, two, one))], ['2026-12-17T12:00:00.100Z', '2026-12-17T12:00:00.100Z'])
  // The other side only sent the decision undone here: the undo stays.
  const sent = reduce(accepted.review, { type: 'submit', at: late }).review
  assert.equal(state(mergeReview(accepted.review, sent, undone)), undefined)
})

test('a submission that does not go keeps its decisions and what landed meanwhile: an answer during the put-back, or a text that does not parse', async () => {
  for (const broken of [false, true]) {
    const host = mockEditorHost({ text })
    const doc = await start()
    // What editor/main.ts shows: each outside text with the submission on its way.
    let shown: Review | undefined = reduce(parse(text), { type: 'accept', ids: ['post-not-idempotent', 'lost-attempts'], at }).review
    doc.onReplace((v) => {
      if (!v.ok) return hideShown(shown), void (shown = undefined)
      shown = withSubmission(v.review, shown)
    })
    doc.change({ ok: true, review: shown })
    holdSubmission(shown)
    await host.flush()
    if (!broken) host.conflictNext(serializeReview(agentAnswers(parse(text)))) // lands before the put-back is over
    await revertToDisk(doc, text)
    if (broken) host.replace('{ "version": 4, ')
    await host.flush()
    assert.equal(shown === undefined, broken)
    // Changed since it was sent: the newer decision stays.
    if (shown) doc.change({ ok: true, review: (shown = reduce(shown, { type: 'dismiss', ids: ['lost-attempts'], reason: 'intended', at }).review) })
    giveBack(doc, shown)
    if (broken) host.replace(serializeReview(agentAnswers(parse(text)))) // the file is mended
    await host.flush()
    const saved = parse(host.text)
    // Once a text holds all of it, the disk's own is shown.
    holdSubmission(saved)
    const written = { ...saved, status: 'fixing' as const }
    assert.equal(withSubmission(written, saved), written)
    const f = (id: string) => saved.findings.find((x) => x.id === id)!
    assert.deepEqual([f('post-not-idempotent').decision?.state, f('lost-attempts').decision?.state, f('magic-retries').thread.at(-1)?.text], ['accepted', broken ? 'accepted' : 'dismissed', '상수로 뺄게요'])
    doc.dispose()
    host.dispose()
  }
})

test('a decision undone while its submission is on the way stays undone, whether the hand-off fails or lands; a newer one wins over the undo', async () => {
  const id = 'post-not-idempotent'
  for (const then of ['fails, then lands', 'lands, then fails', 'lands', 'decided again'] as const) {
    const host = mockEditorHost({ text })
    const doc = await start()
    const accepted = reduce(parse(text), { type: 'accept', ids: [id], at })
    const sent = reduce(accepted.review, { type: 'submit', at }).review
    let shown: Review | undefined = sent
    doc.onReplace((v) => {
      if (!v.ok) return
      shown = withSubmission(v.review, shown)
      if (shown !== v.review && !submitting()) doc.change({ ok: true, review: shown })
    })
    doc.change({ ok: true, review: sent })
    holdSubmission(sent)
    submitOnto(parse(text), sent)
    await revertToDisk(doc, text)
    // The person takes it back, then the worker's write lands.
    shown = reduce(sent, { ...accepted.undo!, at: '2026-12-17T12:00:00Z' }).review
    const landed = then === 'decided again' ? reduce(reduce(parse(text), { type: 'dismiss', ids: [id], reason: 'intended', at: '2026-12-17T13:00:00Z' }).review, { type: 'submit', at: '2026-12-17T13:00:00Z' }).review : sent
    if (then === 'fails, then lands') giveBack(doc, shown)
    host.replace(serializeReview(landed))
    await new Promise((ok) => setTimeout(ok))
    if (then === 'lands, then fails') giveBack(doc, shown)
    await host.flush()
    const state = (r: Review) => r.findings.find((f) => f.id === id)?.decision?.state
    assert.deepEqual([state(shown), state(parse(host.text))], then === 'decided again' ? ['dismissed', 'dismissed'] : [undefined, undefined], then)
    dropSubmission()
    if (then === 'lands') {
      // Over: another tab that puts the sent decision back after changing it is news, not what this tab took back.
      const dismissed = reduce(sent, { type: 'dismiss', ids: [id], reason: 'intended', at: '2026-12-17T14:00:00Z' }).review
      host.replace(serializeReview(dismissed))
      await new Promise((ok) => setTimeout(ok))
      doc.change({ ok: true, review: { ...dismissed, summary: 'mine' } })
      host.replace(serializeReview(sent))
      await host.flush()
      assert.equal(state(shown), 'accepted')
    }
    doc.dispose()
    host.dispose()
  }
})

test('a fix verdict taken back while its submission is on the way stays taken back', async () => {
  const id = 'post-not-idempotent'
  const fixed = serializeReview({ ...parse(text), findings: parse(text).findings.map((f) => (f.id === id ? { ...f, decision: { state: 'accepted', at, submitted: true }, fix: { at, summary: 'x', hunks: [], commit: 'abc1234' } } : f)) } as Review)
  const host = mockEditorHost({ text: fixed })
  const doc = await start()
  const reopened = reduce(parse(fixed), { type: 'fixVerdict', id, verdict: 'reopened', at: '2026-12-17T11:00:00Z' })
  const sent = reduce(reopened.review, { type: 'submit', at: '2026-12-17T11:00:00Z' }).review
  holdSubmission(sent)
  const now = withSubmission(sent, reduce(sent, { ...reopened.undo!, at: '2026-12-17T12:00:00Z' }).review)
  const f = now.findings.find((x) => x.id === id)!
  assert.deepEqual([f.fix?.verdict, f.decision?.at], [undefined, at])
  dropSubmission()
  doc.dispose()
  host.dispose()
})

test('a review without an id stays the same one when it is retitled or gets an id', () => {
  const r = { ...parse(text), id: undefined }
  assert.deepEqual([sameReview(r, { ...r, title: 'T' }), sameReview(r, { ...r, title: 'T', id: 'r1' }), sameReview(r, { ...r, title: 'T', findings: [] })], [true, true, false])
})

test('another review that takes the file while a submission is on its way gets nothing of it, before or after the tab gets the edits back', async () => {
  const first = serializeReview({ ...parse(text), id: 'r1' })
  const next = serializeReview({ ...parse(first), id: 'r2', title: 'Round two' })
  for (const late of [false, true]) {
    const host = mockEditorHost({ text: first })
    const doc = await start()
    const sent = reduce(reduce(parse(first), { type: 'accept', ids: ['post-not-idempotent'], at }).review, { type: 'submit', at }).review
    let shown: Review | undefined = sent
    doc.onReplace((v) => void (v.ok && (shown = withSubmission(v.review, shown))))
    doc.change({ ok: true, review: sent })
    holdSubmission(sent)
    submitOnto(parse(first), sent)
    await revertToDisk(doc, first)
    if (late) giveBack(doc, shown) // the worker refused before the tab got the new file
    host.replace(next)
    await new Promise((ok) => setTimeout(ok))
    if (!late) {
      giveBack(doc, undefined)
      await host.flush()
      assert.equal(host.text, next)
      assert.equal(serializeReview(shown), next)
      holdSubmission(sent)
      assert.throws(() => submitOnto({ ...parse(first), id: 'r3' }, sent), /handoff\.otherReview/)
    } else {
      await assert.rejects(host.flush(), /handoff\.otherReview/)
      assert.equal(shown?.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.state, 'accepted')
    }
    dropSubmission()
    doc.dispose()
    host.dispose()
  }
})
