import { REVIEW_EXT } from './build.mjs'
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { liftLiveSteps, openRequests, questionLabel, repeatOf, verifyPlace, walkStops } from './explain'
import { parseReview, serializeReview, type Finding, type Step } from './format'
import { setLocale, text as shown } from './i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')
const reasonOf = (c: { ok: boolean; reason?: string }) => (c.ok ? 'ok' : shown(c.reason))

const parsed = parseReview(readFileSync(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url), 'utf8'))
if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
const review = parsed.review
const finding = (id: string) => review.findings.find((f) => f.id === id)!
const head = (path: string) => review.files.find((f) => f.path === path)?.content?.head

test('stops: claim on the finding, then the code step, then each trace hop', () => {
  const stops = walkStops(finding('post-not-idempotent'))
  assert.deepEqual(
    stops.map((s) => `${s.kind}:${s.path}:${s.line}`),
    ['claim:src/api/client.ts:20', 'code:src/api/client.ts:20', 'hop:src/api/client.ts:20', 'hop:src/api/retry.ts:21', 'hop:src/api/retry.ts:24', 'hop:src/api/client.ts:22']
  )
  assert.equal(stops[3].key, 'path#1')
  assert.deepEqual(walkStops({ ...finding('post-not-idempotent'), explain: undefined }), [])
})

test('the sample: every step of the blocking finding checks out; the wrong snippet does not', () => {
  for (const s of walkStops(finding('post-not-idempotent')).filter((x) => x.kind !== 'claim'))
    assert.deepEqual(verifyPlace(s, head(s.path)), { ok: true }, s.key)
  const wrong = walkStops(finding('magic-retries')).find((s) => s.kind === 'code')!
  assert.equal(reasonOf(verifyPlace(wrong, head(wrong.path))), '27행의 코드가 인용한 내용과 달라요.')
})

test('verify: missing file, lines past the end, a snippet as written (only line endings set aside)', () => {
  const text = 'a\n  b\nc\n'
  assert.equal(reasonOf(verifyPlace({ path: 'x.ts', ref: 'base', line: 1 }, undefined)), '파일 없음 (base:x.ts)')
  assert.equal(reasonOf(verifyPlace({ path: 'x.ts', ref: 'head', line: 3, endLine: 4 }, text)), '3–4행이 없어요. 파일은 3행이에요.')
  assert.deepEqual(verifyPlace({ path: 'x.ts', ref: 'head', line: 2, endLine: 3, snippet: '  b\r\nc\n' }, text), { ok: true })
  // A control character the prompt showed escaped may be quoted either way.
  for (const snippet of ['a\u001bb', 'a\\u001bb']) assert.deepEqual(verifyPlace({ path: 'x.ts', ref: 'head', line: 1, snippet }, 'a\u001bb\n'), { ok: true })
  assert.equal(reasonOf(verifyPlace({ path: 'x.ts', ref: 'head', line: 1, snippet: 'a\u001bb' }, 'a\\u001bb\n')), '1행의 코드가 인용한 내용과 달라요.') // the file spells it out
  // Indentation is code: a snippet that only matches without it does not confirm the place.
  assert.equal(reasonOf(verifyPlace({ path: 'x.ts', ref: 'head', line: 2, endLine: 3, snippet: 'b\nc' }, text)), '2행의 코드가 인용한 내용과 달라요.')
  assert.equal(reasonOf(verifyPlace({ path: 'x.ts', ref: 'head', line: 2, snippet: 'b\nd' }, text)), '2행의 코드가 인용한 내용과 달라요.')
})

test('open requests are the unanswered ones', () => {
  assert.equal(openRequests(finding('sleep-already-aborted')).length, 1)
  const answered = { ...finding('sleep-already-aborted'), explain: { steps: [], requests: [{ id: 'r', kind: 'more' as const, at: 't', answeredAt: 'u' }] } }
  assert.equal(openRequests(answered).length, 0)
})

// ---- on-the-spot answers: their own track, never part of the chain ----

const code = (id: string, path: string, line: number, note: string, live = true): Step => ({ id, kind: 'code', path, ref: 'head', line, note, ...(live ? { live } : {}) })
const chain: Step[] = [{ id: 'c', kind: 'claim', text: '토큰이 로그에 남아요.' }, code('s1', '.github/workflows/chromatic.yml', 192, 'projectToken을 그대로 넘겨요.', false), code('s2', 'apps/main.ts', 38, 'prefix를 여기서 붙여요.', false)]
const withAnswer = (f: Finding): Finding => ({
  ...f,
  explain: { steps: chain, requests: [], answers: [{ id: 'q1', choice: 'path', at: 't', answer: '②의 토큰이 build 로그로 가요.', steps: [code('a1', '.github/workflows/chromatic.yml', 6, 'on: push라 모든 브랜치에서 돌아요.')] }] }
})

test('an answer is its own track: the chain is untouched and the walkthrough runs on the track only', () => {
  const f = withAnswer(finding('post-not-idempotent'))
  assert.deepEqual(walkStops(f).map((s) => s.key), ['c', 's1', 's2'])
  assert.deepEqual(walkStops(f, 'q1').map((s) => `${s.path}:${s.line}`), ['.github/workflows/chromatic.yml:6'])
  assert.deepEqual(walkStops(f, 'nope'), [])
  assert.equal(questionLabel({ choice: 'path' }), '답변: 문제가 생기는 경로')
  assert.equal(questionLabel({ choice: 'more', question: '왜 192행이죠?' }), '답변: “왜 192행이죠?”')
  // and it survives the file format
  const out = parseReview(serializeReview({ ...review, findings: [f] }))
  assert.ok(out.ok)
  if (out.ok) assert.deepEqual(out.review.findings[0].explain, f.explain)
})

test('an answer has no claim step, and a step at a place the chain shows is a repeat unless its note is new', () => {
  assert.match(repeatOf({ id: 'x', kind: 'claim', text: '쉽게 말하면' }, chain)!, /claim/)
  assert.match(repeatOf(code('x', '.github/workflows/chromatic.yml', 192, 'projectToken을 그대로 넘겨요'), chain)!, /chromatic.yml:192/)
  assert.equal(repeatOf(code('x', '.github/workflows/chromatic.yml', 192, 'fork PR에서는 secrets가 비어서 빈 토큰으로 돌아요'), chain), null, 'same place, clearly new point')
  assert.equal(repeatOf(code('x', '.github/workflows/chromatic.yml', 6, 'projectToken을 그대로 넘겨요'), chain), null, 'a new place')
})

test('migration: live steps appended to the chain move into an answer, content kept', () => {
  const at = '2026-12-17T06:40:00.000Z'
  const live: Step[] = [
    { id: 'live-0f3a9c2e-1', kind: 'claim', text: 'push마다 토큰이 노출돼요.', live: true },
    code('live-0f3a9c2e-2', '.github/workflows/chromatic.yml', 6, 'on: push'),
    code('live-0f3a9c2e-3', '.github/workflows/chromatic.yml', 192, '여기서 넘겨요')
  ]
  const f: Finding = { ...finding('post-not-idempotent'), explain: { steps: [...chain, ...live], requests: [{ id: '0f3a9c2e-1111-2222', kind: 'trace', text: '어떤 경로로 터지는지', at: 'a', answeredLive: at }] } }
  const g = liftLiveSteps(f)
  assert.deepEqual(g.explain!.steps, chain, 'the original chain, as it was')
  assert.deepEqual(g.explain!.answers, [{ id: 'answer-0f3a9c2e-1111-2222', requestId: '0f3a9c2e-1111-2222', choice: 'path', at, answer: 'push마다 토큰이 노출돼요.', steps: live.slice(1) }])
  assert.equal(liftLiveSteps(g), g, 'nothing left to move: same object, no write')
  assert.deepEqual(walkStops(g, 'answer-0f3a9c2e-1111-2222').map((s) => s.line), [6, 192])
  // Reading the file moves them, so the MCP tools see the answer too, and the editor writes it back.
  const read = parseReview(serializeReview({ ...review, findings: [f] }))
  assert.ok(read.ok && read.repaired?.length)
  if (read.ok) assert.deepEqual([read.review.findings[0].explain!.steps, read.review.findings[0].explain!.answers?.map((a) => a.id)], [chain, ['answer-0f3a9c2e-1111-2222']])
})
