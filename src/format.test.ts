import { REVIEW_EXT, MCP_NAME } from './build.mjs'
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { coded } from './i18n'
import { hopOrigin, hopStopKey, parseReview, serializeReview, type SelectionExplanation } from './format'

const v1 = readFileSync(new URL(`./fixtures/v1${REVIEW_EXT}`, import.meta.url), 'utf8')
const sample = readFileSync(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url), 'utf8')

test('loads a v1 file as v4: open, undecided, empty threads and notes', () => {
  const r = parseReview(v1)
  assert.ok(r.ok, JSON.stringify(!r.ok && r.errors))
  if (!r.ok) return
  assert.equal(r.review.version, 4)
  assert.equal(r.review.status, 'open')
  assert.deepEqual(r.review.notes, [])
  assert.equal(r.review.findings.length, 4)
  assert.ok(r.review.findings.every((f) => !f.decision && f.thread.length === 0))
  // Round trip: what the editor writes back parses to the same review.
  const again = parseReview(serializeReview(r.review))
  assert.ok(again.ok)
  if (again.ok) assert.deepEqual(again.review, r.review)
})

test('a Codex drag explanation on a Git path starting with a backslash keeps its author and notice on reload', () => {
  const path = '\\example.ts'
  const saved: SelectionExplanation = { id: 'saved', path, side: 'new', line: 1, endLine: 1, col: 1, endCol: 2, head: '', code: 'x', summary: 'Explains x', text: 'This is x.', agentId: 'codex', limitNotice: coded('cli.usageLimit', { agent: 'Claude' }) }
  const result = parseReview(JSON.stringify({ version: 4, title: 'Review', status: 'open',
    files: [{ path, hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }],
    findings: [], notes: [], selectionExplanations: [saved] }))
  assert.deepEqual(result.ok && result.review.selectionExplanations, [saved])
  if (!result.ok) return
  const malformed = parseReview(serializeReview({ ...result.review, selectionExplanations: [{ ...saved, limitNotice: '⁣i18n:cli.usageLimitUntilnull' }] }))
  assert.equal(malformed.ok && malformed.review.selectionExplanations?.[0]?.limitNotice, undefined)
})

test('parses the v4 sample: 8 findings (one seen outside the change), 3 files, decisions, an answered thread, a fix and a note', () => {
  const r = parseReview(sample)
  assert.ok(r.ok, JSON.stringify(!r.ok && r.errors))
  if (!r.ok) return
  assert.equal(r.review.findings.length, 8)
  assert.equal(r.review.files.length, 3)
  const by = Object.fromEntries(r.review.findings.map((f) => [f.id, f]))
  assert.equal(by['retry-on-4xx'].decision?.state, 'accepted')
  assert.equal(by['retry-on-4xx'].fix?.commit, 'a1b2c3d')
  assert.equal(by['no-jitter'].decision?.reason, 'out-of-scope')
  assert.deepEqual(by['abort-listener-leak'].thread.map((t) => t.from), ['human', 'agent'])
  assert.equal(r.review.notes[0].exportToPr, true)
})

test('points at each invalid field, including v2 ones', () => {
  const doc = JSON.parse(sample)
  doc.version = 5
  doc.findings[0].severity = ''
  doc.findings[1].file = 'nope.ts'
  doc.findings[2].line = 999
  doc.findings[3].decision = { state: 'maybe', at: 'x' }
  doc.findings[4].thread = [{ from: 'bot', text: 'hi', at: 'x' }]
  doc.status = 'merged'
  const r = parseReview(JSON.stringify(doc))
  assert.equal(r.ok, false)
  if (r.ok) return
  for (const e of [
    `$.version: this file was written by a newer Verdict (format 5); this one reads up to 4. Update the plugin, then restart the agent session (or reconnect its ${MCP_NAME} MCP server) to load the current tools.`,
    '$.status: expected one of open, submitted, fixing, done',
    "findings[0].severity: expected a level id (a short word, such as one of the review's scale)",
    'findings[1].file: "nope.ts" is not one of files[].path',
    'findings[3].decision.state: expected "accepted" or "dismissed"',
    'findings[4].thread[0].from: expected "human" or "agent"'
  ])
    assert.ok(r.errors.includes(e), `missing: ${e}\n${r.errors.join('\n')}`)
  assert.ok(r.errors.some((e) => e.startsWith('findings[2].line: 999 is not a new-side line')))
})

test('a refs-only file needs repo, and skips line checks until the diff is read', () => {
  const doc = { title: 't', files: [{ path: 'a.ts' }], findings: [{ id: 'f', file: 'a.ts', line: 40, severity: 'nit', title: 't', message: 'm' }] }
  const without = parseReview(JSON.stringify(doc))
  assert.equal(without.ok, false)
  const withRepo = parseReview(JSON.stringify({ ...doc, version: 2, repo: { base: 'main', head: 'HEAD' } }))
  assert.ok(withRepo.ok, JSON.stringify(!withRepo.ok && withRepo.errors))
})

test('thread entries without an id get a stable one', () => {
  const doc = JSON.parse(sample)
  doc.findings[0].thread = [{ from: 'agent', text: 'hello', at: '2026-01-01T00:00:00Z' }]
  const a = parseReview(JSON.stringify(doc))
  const b = parseReview(JSON.stringify(doc))
  assert.ok(a.ok && b.ok)
  if (a.ok && b.ok) assert.equal(a.review.findings[0].thread[0].id, b.review.findings[0].thread[0].id)
})

test('reports bad JSON readably and keeps the text', () => {
  const r = parseReview('{ "title": ')
  assert.equal(r.ok, false)
  if (!r.ok) {
    assert.match(r.errors[0], /^Not valid JSON/)
    assert.equal(r.text, '{ "title": ')
  }
})

test('a v2 file loads as v4 with no explanation; v3 steps and requests round-trip', () => {
  const doc = JSON.parse(sample)
  doc.version = 2
  for (const f of doc.findings) delete f.explain
  for (const f of doc.files) delete f.content
  const v2 = parseReview(JSON.stringify(doc))
  assert.ok(v2.ok, JSON.stringify(!v2.ok && v2.errors))
  if (!v2.ok) return
  assert.equal(v2.review.version, 4)
  assert.ok(v2.review.findings.every((f) => f.explain === undefined))

  const r = parseReview(sample)
  assert.ok(r.ok)
  if (!r.ok) return
  const ex = r.review.findings.find((f) => f.id === 'post-not-idempotent')!.explain!
  assert.deepEqual(ex.steps.map((s) => s.kind), ['claim', 'code', 'trace'])
  assert.ok(r.review.files.find((f) => f.path === 'src/api/client.ts')!.content?.head)
  const again = parseReview(serializeReview(r.review))
  assert.ok(again.ok)
  if (again.ok) assert.deepEqual(again.review, r.review)
})

test('explain: bad steps and paths outside the repo are refused; missing ids get stable ones', () => {
  const doc = JSON.parse(sample)
  doc.findings[0].explain = {
    steps: [
      { kind: 'claim', text: 'Is this right?' },
      { kind: 'code', path: '../etc/passwd', ref: 'head', line: 1, note: 'x' },
      { kind: 'code', path: 'a.ts', ref: 'main', line: 1, note: 'x' },
      { kind: 'trace', hops: [] },
      { kind: 'diagram' }
    ],
    requests: [{ kind: 'more', at: 't' }, { kind: 'shout', at: 't' }]
  }
  const r = parseReview(JSON.stringify(doc))
  assert.equal(r.ok, false)
  if (r.ok) return
  for (const e of [
    'findings[0].explain.steps[1].path: expected a path inside the repository',
    'findings[0].explain.steps[2].ref: expected "base" or "head"',
    'findings[0].explain.steps[3].hops: expected a non-empty array',
    'findings[0].explain.steps[4].kind: expected "claim", "code" or "trace"',
    'findings[0].explain.requests[1].kind: expected "more", "trace" or "question"'
  ])
    assert.ok(r.errors.includes(e), `missing: ${e}\n${r.errors.join('\n')}`)
  doc.findings[0].explain = { steps: [{ kind: 'claim', text: 'Is this right?' }], requests: [{ kind: 'more', at: 't' }] }
  const ok = parseReview(JSON.stringify(doc))
  assert.ok(ok.ok)
  if (ok.ok) assert.deepEqual([ok.review.findings[0].explain!.steps[0].id, ok.review.findings[0].explain!.requests[0].id], ['step-1', 'request-1'])
})

test('a question keeps its hop after the file moves it and an identical-looking hop is added', () => {
  const doc = JSON.parse(sample)
  const hop = { path: doc.findings[0].file, ref: 'head' as const, line: 10, note: 'Check the retry' }
  const origin = hopStopKey({ ...hop, id: 'question' }, 'trace')
  doc.findings[0].explain = { steps: [{ id: 'trace', kind: 'trace', hops: [hop] }], requests: [] }
  const parsed = parseReview(JSON.stringify(doc))
  assert.ok(parsed.ok)
  parsed.review.findings[0].explain!.requests.push({
    id: 'question', kind: 'question', text: 'Why?', at: 't', walkStop: origin, walkOrigin: hopOrigin(hop, [hop], 'trace')
  })
  const pending = parsed.review.findings[0].explain?.steps[0]
  assert.ok(pending?.kind === 'trace')
  pending.hops[0].line = 11
  const firstSave = parseReview(serializeReview(parsed.review))
  assert.ok(firstSave.ok)
  const trace = firstSave.review.findings[0].explain?.steps[0]
  assert.ok(trace?.kind === 'trace')
  assert.equal(trace.hops[0].id, 'question')
  trace.hops[0].line = 12
  trace.hops.push({ ...hop })
  const moved = parseReview(serializeReview(firstSave.review))
  assert.ok(moved.ok)
  const step = moved.review.findings[0].explain?.steps[0]
  assert.ok(step?.kind === 'trace')
  assert.equal(hopStopKey(step.hops[0], 'trace'), origin)
  assert.notEqual(hopStopKey(step.hops[1], 'trace'), origin)
})

test('a retry cannot repin a saved question onto a new hop at its old place', () => {
  const doc = JSON.parse(sample)
  const old = { path: doc.findings[0].file, ref: 'head' as const, line: 10, note: 'Check retry' }
  const anchored = { ...old, id: 'first-question', line: 12, note: 'Updated retry' }
  const walkStop = hopStopKey(anchored, 'trace')
  doc.findings[0].explain = { steps: [{ id: 'trace', kind: 'trace', hops: [anchored, old] }], requests: [] }
  const parsed = parseReview(JSON.stringify(doc))
  assert.ok(parsed.ok)
  parsed.review.findings[0].explain!.requests.push({ id: 'retry', kind: 'question', at: 't', walkStop, walkOrigin: hopOrigin(old, [anchored, old], 'trace') })
  parsed.review.findings[0].explain!.requests.push({ id: 'new', kind: 'question', at: 't', walkStop: hopStopKey({ ...old, id: 'new' }, 'trace'), walkOrigin: hopOrigin(old, [anchored, old], 'trace') })
  const saved = parseReview(serializeReview(parsed.review))
  assert.ok(saved.ok)
  const explain = saved.review.findings[0].explain!
  const trace = explain.steps[0]
  assert.ok(trace?.kind === 'trace')
  assert.deepEqual(trace.hops.map((h) => h.id), ['first-question', 'new'])
  assert.equal(explain.requests[0].walkStop, walkStop)
  assert.equal(explain.requests[1].walkStop, hopStopKey({ ...old, id: 'new' }, 'trace'))
})

test('the first save cannot bind an ambiguous question to a neighboring hop after both move', () => {
  const doc = JSON.parse(sample)
  const first = { path: doc.findings[0].file, ref: 'head' as const, line: 10, note: 'Check retry' }
  const second = { ...first, line: 12 }
  const target = hopStopKey({ ...second, id: 'question' }, 'trace')
  doc.findings[0].explain = { steps: [{ id: 'trace', kind: 'trace', hops: [{ ...first, line: 12 }, { ...second, line: 14 }] }], requests: [] }
  const parsed = parseReview(JSON.stringify(doc))
  assert.ok(parsed.ok)
  parsed.review.findings[0].explain!.requests.push({
    id: 'question', kind: 'question', at: 't', walkStop: target, walkOrigin: hopOrigin(second, [first, second], 'trace')
  })
  const saved = parseReview(serializeReview(parsed.review))
  assert.ok(saved.ok)
  const trace = saved.review.findings[0].explain?.steps[0]
  assert.ok(trace?.kind === 'trace')
  assert.deepEqual(trace.hops.map((h) => h.id), [undefined, undefined])
})

test('duplicate explain ids never block opening: requests and answers merge, steps get a fresh id, and it says so', () => {
  const doc = JSON.parse(sample)
  const X = '87ad1b20-c131-4d73-9d65-efe75aadf689'
  const code = { kind: 'code', path: 'src/api/client.ts', ref: 'head', line: 20, note: 'x' }
  doc.findings[1].explain = {
    steps: [{ id: 'claim', kind: 'claim', text: 'c' }, { id: 's', ...code }, { id: 's', ...code, note: 'other' }],
    // What the live explainer wrote: its answer group under the request's own id (the owner's file).
    answers: [{ id: X, requestId: X, choice: 'path', at: 'a', steps: [{ id: 'live-87ad1b20-2', ...code, live: true }] }, { id: X, choice: 'path', at: 'b', answer: 'later', steps: [] }],
    requests: [{ id: X, kind: 'trace', at: 't' }, { id: X, kind: 'trace', at: 't', answeredLive: 'u' }]
  }
  const r = parseReview(JSON.stringify(doc))
  assert.ok(r.ok, JSON.stringify(!r.ok && r.errors))
  if (!r.ok) return
  const ex = r.review.findings[1].explain!
  assert.deepEqual(ex.requests, [{ id: X, kind: 'trace', at: 't', answeredLive: 'u' }], 'one copy, the most complete')
  assert.deepEqual(ex.steps.map((s) => s.id), ['claim', 's', 's-2'], 'content kept under a fresh id')
  assert.deepEqual(ex.answers!.map((a) => [a.id, a.requestId, a.at, a.answer, a.steps.length]), [[X, X, 'a', 'later', 1]])
  assert.equal(r.repaired!.length, 3)
  assert.match(r.repaired!.join('\n'), /requests\[1\]\.id: "87ad1b20-c131-4d73-9d65-efe75aadf689" was used twice; merged/)
  // The repaired review is what gets written back; it reads clean.
  const again = parseReview(serializeReview(r.review))
  assert.ok(again.ok && !again.repaired)
  // An answer and a request sharing an id is not a duplicate at all (separate lists).
  doc.findings[1].explain = { steps: [], answers: [{ id: X, choice: 'path', at: 'a', steps: [] }], requests: [{ id: X, kind: 'trace', at: 't' }] }
  const shared = parseReview(JSON.stringify(doc))
  assert.ok(shared.ok && !shared.repaired)
})

test('one comment kind: a note on a finding’s lines moves into its thread (left, not handed over); other notes stay', () => {
  const doc = JSON.parse(sample)
  const f = doc.findings[0]
  doc.notes = [
    { id: 'on-finding', file: f.file, line: f.line, text: '여기 이상해', at: '2026-12-17T09:00:00Z' },
    ...doc.notes
  ]
  f.thread = [{ id: 'old-q', from: 'human', text: '왜요?', at: '2026-12-17T08:00:00Z' }]
  const r = parseReview(JSON.stringify(doc))
  assert.ok(r.ok, JSON.stringify(!r.ok && r.errors))
  if (!r.ok) return
  const g = r.review.findings.find((x) => x.id === f.id)!
  assert.deepEqual(g.thread.map((e) => [e.id, e.handoff]), [['old-q', undefined], ['on-finding', false]])
  assert.deepEqual(r.review.notes.map((n) => n.id), ['n1'])
  assert.match(r.repaired!.join(), /notes\[0\] moved into findings/)
  const again = parseReview(serializeReview(r.review))
  assert.ok(again.ok && !again.repaired)
})

test('createdBy and handoff round-trip; a malformed handoff is an error', () => {
  const handoff = { at: 'x', path: 'resume', agent: 'claude', sessionId: 's-1', terminalId: 't-1', workspace: 'feature', key: 'a:accepted' }
  const doc = { ...JSON.parse(sample), createdBy: { agent: 'claude', sessionId: 's-1' }, handoff }
  const r = parseReview(JSON.stringify(doc))
  assert.ok(r.ok)
  if (!r.ok) return
  const again = parseReview(serializeReview(r.review))
  assert.ok(again.ok && again.review.handoff?.terminalId === 't-1' && again.review.createdBy?.sessionId === 's-1')
  const bad = parseReview(JSON.stringify({ ...doc, handoff: { ...handoff, path: 'teleport' } }))
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('$.handoff')))
})

test('a fix may be uncommitted (base, no commit); one with neither is an error', () => {
  const doc = JSON.parse(sample)
  const f = doc.findings.find((x: { fix?: unknown }) => x.fix)
  f.fix = { base: 'abc1234', hunks: f.fix.hunks }
  const r = parseReview(JSON.stringify(doc))
  assert.ok(r.ok && r.review.findings.find((x) => x.id === f.id)?.fix?.base === 'abc1234')
  f.fix = { hunks: f.fix.hunks }
  const bad = parseReview(JSON.stringify(doc))
  assert.ok(!bad.ok && bad.errors.some((e) => e.includes('.fix: expected a commit')))
})

test('an answer keeps the step it was asked at, and a check its verdict and evidence', () => {
  const doc = JSON.parse(sample)
  const f = doc.findings[0]
  const stepId = f.explain?.steps?.[0]?.id ?? 'x'
  f.explain = { ...(f.explain ?? { steps: [], requests: [] }), answers: [{ id: 'a1', requestId: 'q1', choice: 'more', question: '확인해 봐', at: 't', answer: '있어요', steps: [], stepId, mode: 'investigate', verdict: 'confirmed', evidence: [{ text: 'iframe.html', url: 'https://x.test/a' }, { text: 'bad', url: 'file:///etc/passwd' }] }] }
  const r = parseReview(JSON.stringify(doc))
  assert.ok(r.ok)
  if (!r.ok) return
  const a = r.review.findings[0].explain!.answers![0]
  assert.deepEqual([a.stepId, a.mode, a.verdict], [stepId, 'investigate', 'confirmed'])
  assert.deepEqual(a.evidence, [{ text: 'iframe.html', url: 'https://x.test/a' }, { text: 'bad' }])
  f.explain.answers[0].verdict = 'maybe'
  assert.ok(!parseReview(JSON.stringify(doc)).ok)
})

test('a file renamed from a name that starts with "-" opens: that is a file name, not an option', () => {
  const r = parseReview(JSON.stringify({ version: 4, title: 't', files: [{ path: 'legacy.ts', previousPath: '-legacy.ts', hunks: [] }], findings: [] }))
  assert.equal(r.ok && r.review.files[0]!.previousPath, '-legacy.ts')
})
