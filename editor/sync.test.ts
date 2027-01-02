import { REVIEW_EXT } from '../src/build.mjs'
import { readFileSync } from 'node:fs'
import { assert, mockEditorHost, test } from 'orca/testing'
import { ledgerKey } from '../src/cost'
import { reduce } from '../src/decisions'
import { type ExplainRequest, hopOrigin, hopStopKey, parseReview, serializeReview, textTag, type ParseResult, type Review } from '../src/format'
import { mergeReview, sameReview } from '../src/merge'
import { acceptDiskUpdate, adoptKept, discardUnsent, diskTags, draftSlot, dropSubmission, giveBack, hideShown, holdSubmission, keptAt, keptIn, mergesFor, readDrafts, recallSubmission, revertToDisk, sameAsShown, start, storeSubmission, submitOnto, submitting, unsent, withSubmission } from './sync'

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

test('the first agent answer can give the review an id while the tab has a draft', async () => {
  const base = { ...parse(text), id: undefined }
  const host = mockEditorHost({ text: serializeReview(base) })
  const doc = await start()
  const mine = reduce(base, { type: 'accept', ids: ['post-not-idempotent'], at }).review
  doc.change({ ok: true, review: mine })
  const value = await acceptDiskUpdate(doc, serializeReview({ ...agentAnswers(base), id: 'named-review' }), mine)
  assert.ok(value?.ok)
  assert.equal(value.review.id, 'named-review')
  assert.equal(value.review.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.state, 'accepted')
  assert.equal(value.review.findings.find((f) => f.id === 'magic-retries')?.thread.at(-1)?.text, '상수로 뺄게요')
  doc.dispose()
  host.dispose()
})

test('a missed trace reply can pin the question hop and keep a decision draft without admitting unrelated steps', async () => {
  const base = parse(text)
  const finding = base.findings[0]
  const hop = { path: finding.file, ref: 'head' as const, line: finding.line, note: '할인 전 합계' }
  const trace = { id: 'before-total', kind: 'trace' as const, hops: [hop] }
  finding.explain = { steps: [trace], requests: [] }
  const host = mockEditorHost({ text: serializeReview(base) })
  const doc = await start()
  const mine = reduce(base, { type: 'accept', ids: ['magic-retries'], at }).review
  doc.change({ ok: true, review: mine })
  const request = { id: 'trace-reply', agent: true as const, kind: 'trace' as const, at, walkStop: hopStopKey({ ...hop, id: 'trace-reply' }, trace.id), walkOrigin: hopOrigin(hop, [hop], trace.id) }
  const answered = parse(serializeReview(reduce(base, { type: 'request', id: finding.id, request }).review))
  const explanation = answered.findings[0].explain!
  explanation.steps.push({ id: 'after-total', kind: 'claim', text: '할인 후 합계' })
  explanation.requests[0] = { ...explanation.requests[0], answeredAt: at, stepIds: ['after-total'] }
  const reply = serializeReview(answered)
  explanation.steps.push({ id: 'unrelated', kind: 'claim', text: '별도 지적' })
  const pending = (f: typeof finding) => f.id === finding.id ? [request] : []
  assert.equal(await acceptDiskUpdate(doc, reply, mine, { pending, cleanOnly: true }), undefined)
  assert.equal(parse(host.text).findings.find((f) => f.id === 'magic-retries')?.decision, undefined)
  assert.equal(await acceptDiskUpdate(doc, serializeReview(answered), mine, { pending }), undefined)
  const updated = await acceptDiskUpdate(doc, reply, mine, { pending })
  assert.ok(updated?.ok)
  assert.equal(updated.review.findings.find((f) => f.id === 'magic-retries')?.decision?.state, 'accepted')
  assert.deepEqual(updated.review.findings[0].explain?.requests[0].stepIds, ['after-total'])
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
    submitOnto(saved, saved)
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
  // The agent attached a new fix before the tab saw the write: the reopen taken back does not come back with it.
  const refixed = { ...sent, findings: sent.findings.map((x) => (x.id === id ? { ...x, fix: { at: '2026-12-17T13:00:00Z', hunks: [], commit: 'def5678' } } : x)) }
  const g = withSubmission(refixed, now).findings.find((x) => x.id === id)!
  assert.deepEqual([g.fix?.commit, g.fix?.verdict, g.decision?.at], ['def5678', undefined, at])
  dropSubmission()
  doc.dispose()
  host.dispose()
})

test('a review without an id stays the same one when it is retitled or gets an id', () => {
  const r = { ...parse(text), id: undefined }
  assert.deepEqual([sameReview(r, { ...r, title: 'T' }), sameReview(r, { ...r, title: 'T', id: 'r1' }), sameReview(r, { ...r, title: 'T', findings: [] })], [true, true, false])
  // Another review counts its findings from the same ids: alike only in that, even under the same title.
  const reuses = { ...r, findings: r.findings.map((f) => ({ ...f, title: `Other ${f.id}`, message: 'Something else' })) }
  assert.deepEqual([sameReview(r, reuses), sameReview(r, { ...reuses, title: 'T' }), sameReview({ ...r, id: 'r1' }, reuses)], [false, false, false])
})

test('a held submission lasts until the hand-off ends: an answer before it goes, or a file broken after it landed, loses nothing', async () => {
  const id = 'post-not-idempotent'
  const saved = serializeReview(reduce(reduce(parse(text), { type: 'accept', ids: [id], at }).review, { type: 'submit', at }).review).replace('"status": "submitted"', '"status": "done"')
  const host = mockEditorHost({ text: saved })
  const doc = await start()
  let shown: Review | undefined = reduce(parse(saved), { type: 'submit', at: '2026-12-17T11:00:00Z' }).review // only the status is new
  doc.onReplace((v) => {
    if (!v.ok) return hideShown(shown), void (shown = undefined)
    shown = withSubmission(v.review, shown)
  })
  holdSubmission(shown)
  const answered = serializeReview(agentAnswers(parse(saved)))
  host.replace(answered)
  await new Promise((ok) => setTimeout(ok))
  const sent = submitOnto(parse(answered), shown)
  assert.deepEqual([sent.status, sent.findings.find((f) => f.id === 'magic-retries')?.thread.at(-1)?.text], ['submitted', '상수로 뺄게요'])
  await revertToDisk(doc, answered)
  host.replace(serializeReview(sent)) // the worker's write
  await new Promise((ok) => setTimeout(ok))
  assert.equal(submitting(), false)
  host.replace('{ "version": 4, ')
  await new Promise((ok) => setTimeout(ok))
  assert.equal(giveBack(doc, shown)?.findings.find((f) => f.id === id)?.decision?.state, 'accepted')
  doc.dispose()
  host.dispose()
})

/** `text` in a file's tab, with a storage that outlives it. */
async function tabOn(text: string, store: Map<string, unknown>, set = async (k: string, v: unknown) => void store.set(k, v)) {
  const host = mockEditorHost({ text })
  const real = orca
  const storage = { get: async (k: string) => store.get(k) ?? null, set, delete: async (k: string) => void store.delete(k), keys: async () => [...store.keys()] }
  Object.defineProperty(globalThis, 'orca', { value: { ...real, document: real.document, storage }, configurable: true, writable: true })
  const doc = await start()
  return { doc, close: () => (doc.dispose(), Object.defineProperty(globalThis, 'orca', { value: real, configurable: true, writable: true }), host.dispose()) }
}
test('two reopened editors keep separate drafts for the same place', async () => {
  const { close } = await tabOn(text, new Map())
  try {
    const fail = (error: unknown) => { throw error }
    const scope = 'desk:[workspace/file,r1]'
    const original = draftSlot<string>(scope, fail)
    original.change('Original reply')
    await original.flush()
    const [saved] = await readDrafts<string>(scope)
    const first = draftSlot(scope, fail, saved)
    const second = draftSlot(scope, fail, saved)
    first.change('Reply from first tab')
    second.change('Reply from second tab')
    await Promise.all([first.flush(), second.flush()])
    assert.deepEqual((await readDrafts(scope)).map((entry) => entry.value).sort(), ['Reply from first tab', 'Reply from second tab'])
    first.change()
    await first.flush()
    assert.deepEqual((await readDrafts(scope)).map((entry) => entry.value), ['Reply from second tab'])
  } finally {
    close()
  }
})

test('cancelling an untouched restored draft removes the original before a frame can leave', async () => {
  const store = new Map<string, unknown>()
  const { close } = await tabOn(text, store)
  const scope = 'box:cancel-on-close'
  const fail = (error: unknown) => { throw error }
  try {
    const slot = draftSlot<string>(scope, fail)
    slot.change('Words cancelled at close')
    await slot.flush()
    const [saved] = await readDrafts<string>(scope)
    const restored = draftSlot(scope, fail, saved)
    let release!: () => void
    let requested!: () => void
    const firstDelete = new Promise<void>((resolve) => { requested = resolve })
    const answer = new Promise<void>((resolve) => { release = resolve })
    orca.storage.delete = async (key) => {
      store.delete(key)
      requested()
      await answer
    }
    restored.change()
    const flush = restored.flush()
    await firstDelete
    try {
      assert.deepEqual((await readDrafts(scope)).map((entry) => entry.value), [])
    } finally {
      release()
      await flush
    }
  } finally {
    close()
  }
})

test('an accepted edit renews a long-open draft', async () => {
  const { close } = await tabOn(text, new Map())
  const clock = Date.now
  try {
    Date.now = () => 1_800_000_000_000
    const slot = draftSlot<string>('box:age', (error) => { throw error })
    slot.change('First words')
    await slot.flush()
    Date.now = () => 1_801_300_000_000
    slot.change('Fresh words')
    await slot.flush()
    assert.deepEqual((await readDrafts('box:age')).map((entry) => entry.value), ['Fresh words'])
  } finally {
    Date.now = clock
    close()
  }
})

test('a refused draft save can flush the same text again', async () => {
  const store = new Map<string, unknown>()
  let refused = true
  const { close } = await tabOn(text, store, async (key, value) => {
    if (refused) throw new Error('Storage temporarily unavailable')
    store.set(key, value)
  })
  try {
    const slot = draftSlot<string>('box:retry', () => {})
    slot.change('Keep these words')
    assert.equal(await slot.flush(), false)
    refused = false
    assert.equal(await slot.flush(), true)
    assert.deepEqual((await readDrafts('box:retry')).map((entry) => entry.value), ['Keep these words'])
  } finally {
    close()
  }
})

/** Sends `sent` from a tab of example file `/a/r` that goes at once, `ago` ms back; what it left in storage. */
async function sentAndGone(base: Review, sent: Review, ago = 6000, file = `/a/r${REVIEW_EXT}`) {
  const store = new Map<string, unknown>()
  const { close } = await tabOn(serializeReview(base), store)
  holdSubmission(sent)
  await storeSubmission(file, sent)
  const left = [...store].map(([k, v]) => [k, typeof v === 'string' ? v.replace(/^\{"at":"[^"]+/, `{"at":"${new Date(Date.now() - ago).toISOString()}`) : v] as const)
  dropSubmission() // this frame is gone; what it stored is not
  close()
  return new Map<string, unknown>(left)
}
/** The next tab, of `file` holding `disk`: what came back, and what is shown as unsent text. */
async function nextTab(store: Map<string, unknown>, disk: Review, file = `/a/r${REVIEW_EXT}`) {
  const { doc, close } = await tabOn(serializeReview(disk), store)
  const puts: Review[] = []
  await recallSubmission(file, () => puts.at(-1) ?? (doc.value.ok ? doc.value.review : undefined), (r) => puts.push(r))
  await new Promise((r) => setTimeout(r)) // what it deletes is gone
  close()
  return { back: puts.at(-1), texts: unsent.map((x) => x.text) }
}

test('a submission whose tab went before the worker wrote it comes back when its file is opened again, until the file has it', async () => {
  const id = 'post-not-idempotent'
  const base = { ...parse(text), branch: 'feature', sends: ['s0'] }
  const accepted = reduce(base, { type: 'accept', ids: [id], at }).review
  const sent = reduce({ ...accepted, notes: [...accepted.notes, { ...accepted.notes[0]!, id: 'n9', text: '메모' }] }, { type: 'submit', at, send: 's1' }).review
  const f = (r: Review | undefined, x: string) => r?.findings.find((y) => y.id === x)
  const store = await sentAndGone(base, sent)
  // An agent answered meanwhile; another tab's hand-off was recorded since.
  const disk = { ...agentAnswers(base), handoff: { at: '2099-01-01T00:00:00Z', path: 'live' as const, agent: 'claude', terminalId: 't', workspace: 'w', key: 'v6;other:accepted' } }
  for (const _ of ['opened', 'opened again, not saved']) {
    const { back } = await nextTab(store, disk)
    assert.deepEqual([f(back, id)?.decision?.submitted, f(back, 'magic-retries')?.thread.at(-1)?.text, back?.notes.at(-1)?.text, back?.files[0]?.hunks?.length, back?.sends], [true, '상수로 뺄게요', '메모', 1, ['s0', 's1']])
  }
  // Another review in the file gets nothing, and the copy waits for its own.
  assert.equal((await nextTab(store, { ...base, id: 'r9', findings: base.findings.map((x) => ({ ...x, title: 'Other', message: 'Other' })) })).back, undefined)
  assert.equal((await nextTab(store, { ...base, branch: 'release' })).back, undefined)
  assert.notEqual(store.size, 0)
  // Saved: the file names it.
  assert.equal((await nextTab(store, { ...disk, sends: ['s1'] })).back, undefined)
  assert.equal(store.size, 0)
  // Still on its way: it lands in the frame that sent it.
  const late = await sentAndGone(base, sent, 4800)
  setTimeout(() => late.clear(), 50)
  assert.equal((await nextTab(late, disk)).back, undefined)
})

test('a comment sent without a decision, written and then deleted elsewhere, does not come back: not to the next tab, nor to the one that sent it', async () => {
  const base = parse(text)
  const asked = reduce(base, { type: 'ask', id: 'magic-retries', entryId: 'q1', text: '왜 3번인가요?', at, handoff: true }).review
  const sent = reduce(asked, { type: 'submit', at, send: 's1' }).review
  const deleted: Review = { ...base, status: 'fixing', sends: ['s1'] }
  const thread = (r: Review | undefined) => r?.findings.find((f) => f.id === 'magic-retries')?.thread.map((e) => e.text)
  const stored = await sentAndGone(base, sent)
  const next = await nextTab(stored, deleted)
  assert.deepEqual([next.back, next.texts, [...stored.keys()]], [undefined, [], []])
  const { doc, close } = await tabOn(text, new Map())
  holdSubmission(sent)
  submitOnto(base, sent)
  await revertToDisk(doc, serializeReview(deleted))
  assert.deepEqual(thread(withSubmission(deleted, sent)), [])
  dropSubmission()
  close()
})

test('what nobody can tell the fate of, and what has no place any more, is kept as text to copy', async () => {
  const base: Review = { ...parse(text), findings: parse(text).findings.map(({ decision: _d, ...f }) => f) } // a decision this send changed would tell
  const asked = reduce(base, { type: 'ask', id: 'magic-retries', entryId: 'q1', text: '왜 3번인가요?', at, handoff: true }).review
  const words = 'src/api/client.ts · Retry count is hard-coded\n왜 3번인가요?'
  const title = (r: Review): Review => ({ ...r, findings: r.findings.map((f) => (f.id === 'magic-retries' ? { ...f, file: 'src/api/client.ts', title: 'Retry count is hard-coded' } : f)) })
  // An older build saved the file since, so it names no submission; the comment may have been in it and deleted.
  const sent = title(reduce(asked, { type: 'submit', at, send: 's1' }).review)
  const disk = { ...title(base), summary: 'saved by an older build' }
  const liveStore = new Map<string, unknown>()
  const tab = await tabOn(serializeReview(title(base)), liveStore)
  holdSubmission(sent)
  await storeSubmission(`/a/r${REVIEW_EXT}`, sent)
  submitOnto(title(base), sent)
  await revertToDisk(tab.doc, serializeReview(disk))
  const visible = withSubmission(disk, sent)
  const edited = reduce(visible, { type: 'ask', id: 'magic-retries', entryId: 'q2', text: 'New comment after Send', at, handoff: false }).review
  hideShown(edited) // a text that does not parse takes the edited view's place
  const back = giveBack(tab.doc, undefined)
  assert.deepEqual([back?.findings.find((f) => f.id === 'magic-retries')?.thread.map((e) => e.text), unsent.map((x) => x.text)], [['New comment after Send'], [words]])
  tab.close()
  const store = await sentAndGone(title(base), sent)
  for (const _ of ['opened', 'opened again']) {
    const got = await nextTab(store, disk)
    assert.deepEqual([got.back, got.texts], [undefined, [words]])
  }
  const { close } = await tabOn(text, store)
  discardUnsent(unsent[0]!.key)
  await new Promise((r) => setTimeout(r))
  close()
  assert.deepEqual([store.size, unsent], [0, []])
  // The finding is gone, the other decision has its place.
  const namedBase = { ...title(base), sends: ['s0'] }
  const second = reduce({ ...asked, sends: ['s0'] }, { type: 'ask', id: 'post-not-idempotent', entryId: 'q2', text: 'Keep the second question', at, handoff: true }).review
  const both = title(reduce(reduce(second, { type: 'accept', ids: ['post-not-idempotent'], at }).review, { type: 'submit', at, send: 's2' }).review)
  const kept = await sentAndGone(namedBase, both)
  const less = { ...namedBase, findings: title(base).findings.filter((f) => f.id !== 'magic-retries') }
  const refused = new Map(kept)
  const tabWithFullStorage = await tabOn(serializeReview(less), refused, async () => { throw new Error('too_large') })
  const restored: Review[] = []
  await recallSubmission(`/a/r${REVIEW_EXT}`, () => tabWithFullStorage.doc.value.ok ? tabWithFullStorage.doc.value.review : undefined, (r) => restored.push(r))
  tabWithFullStorage.close()
  assert.deepEqual([restored, [...refused]], [[], [...kept]])
  const got = await nextTab(kept, less)
  assert.deepEqual([got.back?.findings.find((f) => f.id === 'post-not-idempotent')?.decision?.state, got.texts], ['accepted', [words]])
  const later = await nextTab(new Map(kept), { ...less, findings: less.findings.filter((f) => f.id !== 'post-not-idempotent') })
  assert.deepEqual(later.texts.map((t) => t.split('\n').at(-1)).sort(), ['Keep the second question', '왜 3번인가요?'])
  assert.deepEqual((await nextTab(kept, { ...less, sends: ['s2'] })).texts, [words]) // saved: the text stays
})

test('an unbound copy from an older frame is available as text on opening the review', async () => {
  const base = { ...parse(text), id: 'r1' }
  const before = base.findings.find((f) => f.id === 'magic-retries')!
  const after = { ...before, thread: [...before.thread, { id: 'q1', from: 'human' as const, text: 'Keep this older question', at }] }
  const store = new Map<string, unknown>([['sent:r1@older', { of: base, at, was: [before], sent: [after] }]])
  const got = await nextTab(store, base)
  assert.equal(got.back, undefined)
  assert.equal(got.texts[0]?.split('\n').at(-1), 'Keep this older question')
})

test('an unsent note on a refreshed diff is kept as text when the tab reopens the old diff', async () => {
  const base = parse(text)
  const note = { id: 'n9', file: 'src/api/client.ts', line: 3, text: 'This is a different line after the refresh', at }
  const updated = { ...base, repo: { ...base.repo!, head: 'updated-head' }, notes: [...base.notes, note] }
  const sent = reduce(updated, { type: 'submit', at, send: 's1' }).review
  const { back, texts } = await nextTab(await sentAndGone(base, sent), base)
  assert.deepEqual(back?.notes.map((n) => n.id), ['n1'])
  assert.deepEqual(texts, ['src/api/client.ts:3\nThis is a different line after the refresh'])
})

test('a submission that does not fit the reopened review remains copyable', async () => {
  const original = parse(text)
  const base = { ...original, sends: ['first-send'], findings: original.findings.map(({ decision: _decision, ...finding }) => finding) }
  const note = (id: string, word: string) => ({ id, file: 'src/api/retry.ts', line: 1, text: word.repeat(4_500_000), at })
  const sent = reduce({ ...base, notes: [...base.notes, note('kept', 'x')] }, { type: 'submit', at, send: 'second-send' }).review
  const disk = { ...base, notes: [...base.notes, note('outside', 'y')] }
  const store = await sentAndGone(base, sent)
  const result = await nextTab(store, disk)
  assert.equal(result.back, undefined)
  assert.equal(result.texts.length, 1)
  assert.ok(result.texts[0] === 'src/api/retry.ts:1\n' + 'x'.repeat(4_500_000))
  const smaller = await nextTab(store, base)
  assert.deepEqual([smaller.back?.notes.at(-1)?.id, smaller.texts], ['kept', []])
})

test('a kept submission goes back only to the file it was sent from, not to another copy of the review', async () => {
  const base = { ...parse(text), id: 'r1' }
  const file = JSON.stringify(['/workspace-a', `/a/r${REVIEW_EXT}`])
  const store = await sentAndGone(base, reduce(reduce(base, { type: 'accept', ids: ['post-not-idempotent'], at }).review, { type: 'submit', at, send: 's1' }).review, 6000, file)
  const other = await nextTab(store, base, JSON.stringify(['/workspace-b', `/a/r${REVIEW_EXT}`]))
  assert.equal(other.back, undefined)
  assert.deepEqual((await nextTab(store, base, file)).back?.sends, ['s1'])
})

test('a submission of many decisions is kept whole, each message under the 64 KiB a frame may send', async () => {
  const one = parse(text).findings[0]!
  const base: Review = { ...parse(text), findings: Array.from({ length: 200 }, (_, i) => ({ ...one, id: `f${i}`, title: `Finding ${i}`, decision: undefined })) }
  const sent: Review = { ...base, sends: ['s1'], findings: base.findings.map((f) => ({ ...f, decision: { state: 'dismissed' as const, text: '아니요 👍'.repeat(40), at, submitted: true, sentAt: at } })) }
  const store = await sentAndGone(base, sent)
  assert.ok([...store.values()].every((v) => new TextEncoder().encode(JSON.stringify(v)).length < 60_000))
  assert.equal((await nextTab(store, base)).back?.findings.filter((f) => f.decision?.text === '아니요 👍'.repeat(40)).length, 200)
})

test('a request without words that nobody can tell the fate of is shown too', async () => {
  const asks = (requests: ExplainRequest[]): Review => ({ ...parse(text), findings: parse(text).findings.map(({ decision: _d, ...f }) => (f.id === 'magic-retries' ? { ...f, file: 'src/api/client.ts', title: 'T', explain: { steps: [], requests } } : f)) })
  const got = await nextTab(await sentAndGone(asks([]), { ...asks([{ id: 'q', kind: 'more', at }]), sends: ['s1'] }), { ...asks([]), summary: 'saved by an older build' })
  assert.deepEqual([got.back, got.texts], [undefined, ['src/api/client.ts · T\nMore detail']])
})

test('a submission that cannot be kept is refused, so the tab keeps it', async () => {
  const store = new Map<string, unknown>()
  const { close } = await tabOn(text, store, async (key, value) => {
    if (!key.includes('.p')) throw new Error('too_large')
    store.set(key, value)
  })
  holdSubmission(parse(text))
  await assert.rejects(storeSubmission(`/a/r${REVIEW_EXT}`, parse(text)), /handoff\.notKept/)
  assert.deepEqual([...store], [])
  dropSubmission()
  close()
})

test('what is kept of a review without an id goes along when it gets one, not over what that id has', async () => {
  const host = mockEditorHost({ text })
  const real = orca
  const was = { ...parse(text), id: undefined }
  const store = new Map<string, unknown>()
  const storage = { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: unknown) => void store.set(k, v), delete: async (k: string) => void store.delete(k), keys: async () => [...store.keys()] }
  Object.defineProperty(globalThis, 'orca', { value: { storage }, configurable: true, writable: true })
  const old = ledgerKey(was).slice('cost:'.length)
  for (const [k, v] of [[`cost:${old}`, 1], [`seen:${old}@/ws`, 2], [`view:${old}`, 3], ['view:r1', 4], ['cost:t-other', 5]] as const) store.set(k, v)
  await adoptKept({ ...was, id: 'r1', findings: [] }, was)
  storage.keys = async () => [`view:${old}`] // a second tab listed the key before the first removed it
  await adoptKept({ ...was, id: 'r1', findings: [] }, was)
  Object.defineProperty(globalThis, 'orca', { value: real, configurable: true, writable: true })
  host.dispose()
  assert.deepEqual(Object.fromEntries(store), { 'cost:r1': 1, 'seen:r1@/ws': 2, 'view:r1': 4, 'view-migrated:r1': 3, 'cost:t-other': 5 })
})

test('reads Orca refused for its call limit go again: the kept state moves to the new id, and a draft and a submission come back', async () => {
  const host = mockEditorHost({ text })
  const real = orca
  const was = { ...parse(text), id: undefined }
  const old = ledgerKey(was).slice('cost:'.length)
  const now = Date.now()
  const draft = `draft:${textTag('here')}:${now}:x`
  const sentKey = `sent:f@${now.toString(36)}`
  const store = new Map<string, unknown>([[`cost:${old}`, 1], [draft, { scope: 'here', value: 'typed', savedAt: now }], [sentKey, [`${sentKey}.p0-x`]], [`${sentKey}.p0-x`, '{"text":"kept"}']])
  const met = new Set<string>()
  /** Each read is refused the first time. */
  const limited = (of: string) => {
    if (met.has(of)) return
    met.add(of)
    throw Object.assign(new Error('rate limited'), { code: 'rate_limited', retryAfterMs: 1 })
  }
  const storage = { get: async (k: string) => (limited(k), store.get(k) ?? null), set: async (k: string, v: unknown) => void store.set(k, v), delete: async (k: string) => void store.delete(k), keys: async () => (limited('keys'), [...store.keys()]) }
  Object.defineProperty(globalThis, 'orca', { value: { storage }, configurable: true, writable: true })
  try {
    await adoptKept({ ...was, id: 'r1' }, was)
    assert.equal(store.get('cost:r1'), 1)
    met.delete('keys')
    assert.deepEqual((await readDrafts('here')).map((d) => d.value), ['typed'])
    met.delete('keys')
    assert.deepEqual(await keptIn('sent', 'f'), [sentKey])
    assert.deepEqual(await keptAt(sentKey), { text: 'kept' })
  } finally {
    Object.defineProperty(globalThis, 'orca', { value: real, configurable: true, writable: true })
    host.dispose()
  }
})

test('kept state that Orca refuses to read on and on is left where it is, and holds up the review that got its id no longer', async () => {
  const host = mockEditorHost({ text })
  const real = orca
  const limited = async () => { throw Object.assign(new Error('rate limited'), { code: 'rate_limited', retryAfterMs: 100 }) }
  const written: string[] = []
  const write = async (k: string) => void written.push(k)
  Object.defineProperty(globalThis, 'orca', { value: { storage: { get: limited, keys: limited, set: write, delete: write } }, configurable: true, writable: true })
  try {
    const was = { ...parse(text), id: undefined }
    const ended = await Promise.race([adoptKept({ ...was, id: 'r1' }, was).then(() => true), new Promise((done) => setTimeout(done, 8_000, false))])
    assert.equal(ended, true)
    assert.deepEqual(written, [])
  } finally {
    Object.defineProperty(globalThis, 'orca', { value: real, configurable: true, writable: true })
    host.dispose()
  }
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
