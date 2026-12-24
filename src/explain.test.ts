import { parseMarkdown } from './markdown'
import { REVIEW_EXT } from './build.mjs'
import { readFileSync } from 'node:fs'
import { assert, test } from 'orca/testing'
import { answerPlaces as blockPlaces, citationPlace, citationRevision, diagramRefs, liftLiveSteps, openRequests, questionLabel, questionOrigin, rankMatches, repeatOf, verifyPlace, walkStops } from './explain'

const answerPlaces = (text: string, files: ReviewFile[], steps?: Step[], origin?: CitationOrigin) => blockPlaces(parseMarkdown(text), files, steps, origin)

test('answer citations include code inside details and nested lists', () => {
  const text = '<details>\n<summary>Notes</summary>\n- First\n  - See `src/widget.ts:4`\n</details>'
  assert.deepEqual(answerPlaces(text, [{ path: 'src/widget.ts' }]).map(step => step.id), ['head:src/widget.ts:4'])
})
import { parseReview, serializeReview, type Finding, type ReviewFile, type Step, type CitationOrigin } from './format'
import { setLocale, text as shown } from './i18n'

// These tests read the Korean catalog (design/copy-v1.md wording).
setLocale('ko')
const reasonOf = (c: { ok: boolean; reason?: string }) => (c.ok ? 'ok' : shown(c.reason))

const parsed = parseReview(readFileSync(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url), 'utf8'))
if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
const review = parsed.review
const finding = (id: string) => review.findings.find((f) => f.id === id)!
const head = (path: string) => review.files.find((f) => f.path === path)?.content?.head

test('citations in a base-side answer use the base, including outside the selected range', () => {
  assert.deepEqual(answerPlaces('See `cart.ts:4` and `src/cart.ts:20`.', [], [], { path: 'src/cart.ts', ref: 'base', line: 3, endLine: 5 }), [
    { id: 'base:cart.ts:4', kind: 'code', path: 'src/cart.ts', ref: 'base', line: 4, note: 'cart.ts:4', preferred: [{ path: 'cart.ts', ref: 'base' }] },
    { id: 'base:src/cart.ts:20', kind: 'code', path: 'src/cart.ts', ref: 'base', line: 20, note: 'src/cart.ts:20', resolveSuffix: true, near: 'src/cart.ts' }
  ])
  const github = { url: 'https://github.com/o/r/pull/1', owner: 'o', repo: 'r', number: 1, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) }
  assert.equal(citationRevision({ ...review, github }, 'base'), `the merge base of ${'b'.repeat(40)} and ${'a'.repeat(40)}`)
  assert.equal(citationRevision({ ...review, github: { ...github, mergeBase: 'c'.repeat(40) } }, 'base'), `commit ${'c'.repeat(40)}`)
})

test('the root candidate and a known full path are distinct answer stops', () => {
  const origin = { path: 'src/cart.ts', ref: 'head' as const, line: 10 }
  assert.deepEqual(answerPlaces('`cart.ts:10` then `src/cart.ts:10`.', [{ path: 'src/cart.ts' }], [], origin).map((s) => s.id),
    ['head:cart.ts:10', 'head:src/cart.ts:10'])
})

test('a short citation follows the full path and base side of its matching step', () => {
  assert.deepEqual(citationPlace('cart.ts', 10, [], [{ id: 'step', kind: 'code', path: 'src/cart.ts', ref: 'base', line: 10, note: 'Before the change' }]), {
    path: 'src/cart.ts', line: 10, ref: 'base', note: 'Before the change', preferred: [{ path: 'cart.ts', ref: 'head' }]
  })
})

test('a diagram path hint uses the matching step’s base and verification', () => {
  const path = 'src/my file.ts'
  const steps: Step[] = [{ id: 'old', kind: 'code', path, ref: 'base', line: 4, snippet: 'before()', note: 'Before' }]
  assert.deepEqual(citationPlace('file.ts', 4, [], steps, { path, ref: 'head', line: 4 }, path), {
    path, ref: 'base', line: 4, note: 'Before', verification: { line: 4, endLine: undefined, snippet: 'before()' }
  })
})

test('an unconfirmed Mermaid hint keeps the original citation as the read fallback', () => {
  const [ref] = diagramRefs('Read src/cart.ts:10')
  const steps: Step[] = [{ id: 'hint', kind: 'code', path: 'Read src/cart.ts', ref: 'base', line: 10, note: 'Tentative', unconfirmed: true }]
  assert.deepEqual(citationPlace(ref!.path, ref!.line, [{ path: 'src/cart.ts' }], steps, undefined, ref!.pathHint), {
    path: 'src/cart.ts', ref: 'head', line: 10, note: 'src/cart.ts:10', preferred: [{ path: 'Read src/cart.ts', ref: 'base' }]
  })
})

test('a saved base-side question recovers legacy quoted lines and ranges', () => {
  const question = (location: string) => questionOrigin({ text: 'Why?\n' + location + '\n```diff\n-code\n```' })
  assert.deepEqual(question('src/cart.ts:14 (base)'), { path: 'src/cart.ts', ref: 'base', line: 14 })
  assert.deepEqual(question('"src/my file.ts":14 to 16 (base)'), { path: 'src/my file.ts', ref: 'base', line: 14, endLine: 16 })
})

test('a legacy base quote keeps literal quotation marks in a known filename', () => {
  const files = [{ path: '"draft.ts"', previousPath: 'old.ts' }]
  const origin = questionOrigin({ text: 'Why?\n"draft.ts":14 base\n```diff\n-code\n```' }, files)
  assert.deepEqual(citationPlace('old.ts', 14, files, [], origin), {
    path: '"draft.ts"', ref: 'base', line: 14, note: 'old.ts:14'
  })
})

test('a citation keeps the matching step’s unconfirmed state', () => {
  const steps: Step[] = [{ id: 'step', kind: 'code', path: 'src/cart.ts', ref: 'head', line: 10, note: 'Earlier revision', unconfirmed: true }]
  assert.deepEqual(citationPlace('src/cart.ts', 10, [{ path: 'src/cart.ts' }], steps), {
    path: 'src/cart.ts', ref: 'head', line: 10, note: 'Earlier revision', unconfirmed: true
  })
})

test('an answer citing both sides of the same line follows the selected side', () => {
  const steps: Step[] = [
    { id: 'head', kind: 'code', path: 'src/cart.ts', ref: 'head', line: 10, note: 'After' },
    { id: 'base', kind: 'code', path: 'src/cart.ts', ref: 'base', line: 10, note: 'Before' }
  ]
  assert.equal(citationPlace('src/cart.ts', 10, [], steps, { path: 'src/cart.ts', ref: 'base', line: 10 }).note, 'Before')
  assert.equal(citationPlace('src/cart.ts', 10, [], steps).unconfirmed, true)
})

test('a commit recorded before uncommitted edits is not the head of the shown diff', () => {
  assert.equal(citationRevision({ ...review, repo: { base: 'main', head: 'topic', readAt: 'a'.repeat(40) } }, 'head'), undefined)
})

test('branch names alone do not pin either side of a citation', () => {
  const source = { ...review, repo: { base: 'main', head: 'topic' } }
  assert.equal(citationRevision(source, 'head'), undefined)
  assert.equal(citationRevision(source, 'base'), undefined)
  assert.equal(citationRevision({ ...source, repo: { ...source.repo, headSha: 'a'.repeat(40) } }, 'base'), undefined)
})

test('times and ratios are not inferred as files in plain prose', () => {
  assert.deepEqual(answerPlaces('At 12:30, the ratio is 1:1.', []), [])
  assert.deepEqual(answerPlaces('Diff `12:30` against 1:1.', [{ path: '1' }]).map((s) => s.id), ['head:12:30', 'head:1:1'])
})

test('a base citation can use the selected renamed file’s previous path', () => {
  assert.deepEqual(citationPlace('src/old.ts', 10, [{ path: 'src/new.ts', previousPath: 'src/old.ts' }], [],
    { path: 'src/new.ts', ref: 'base', line: 9, endLine: 11 }), {
    path: 'src/new.ts', line: 10, ref: 'base', note: 'src/old.ts:10'
  })
})

test('diagram citations keep spaces within the same path used in the walkthrough', () => {
  const diagram = '```mermaid\nflowchart LR\n A["src/my file.ts:4"] --> B["Read from src/cart.ts:10"]\n```'
  assert.deepEqual(answerPlaces(diagram, []).map((s) => s.kind === 'code' && [s.path, s.preferred?.[0]?.path]), [
    ['file.ts', 'src/my file.ts'], ['src/cart.ts', 'Read from src/cart.ts']
  ])
})

test('diagram labels with a shared suffix keep both full paths in order', () => {
  const text = '```mermaid\nflowchart LR\n A["src/my dir/file.ts:5"] --> B["src/other dir/file.ts:5"]\n```'
  assert.deepEqual(answerPlaces(text, []).map((step) => step.id), ['head:src/my dir/file.ts:5', 'head:src/other dir/file.ts:5'])
})

test('unquoted sequence messages provide complete paths to the walkthrough', () => {
  const text = '```mermaid\nsequenceDiagram\n A->>B: src/my file.ts:4\n B-->>A: src/cart.ts:10\n```'
  assert.deepEqual(answerPlaces(text, []).map((s) => s.id), ['head:src/my file.ts:4', 'head:src/cart.ts:10'])
})

test('a unique short citation of a deleted file tries the exact head path before the deleted base path', () => {
  assert.deepEqual(citationPlace('cart.ts', 10, [{ path: 'src/cart.ts', status: 'deleted' }]), {
    path: 'cart.ts', line: 10, ref: 'head', note: 'cart.ts:10', resolveSuffix: true, deletedFallback: 'src/cart.ts'
  })
  assert.deepEqual(citationPlace('./cart.ts', 10, [{ path: 'src/cart.ts', status: 'deleted' }]), {
    path: 'cart.ts', line: 10, ref: 'head', note: 'cart.ts:10'
  })
})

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

test('the likeliest file of a shortened path: one the PR changes, then the longest shared folders', () => {
  const matches = ['a/model.md', 'app/web/model.md', 'app/api/users/model.md', 'app/api/model.md', 'z/model.md']
  const files = [{ path: 'z/model.md' }, { path: 'app/web/x/page.ts' }]
  assert.deepEqual(rankMatches(matches, files, 'app/api/users/service.ts'), ['z/model.md', 'app/api/users/model.md', 'app/api/model.md', 'app/web/model.md', 'a/model.md'])
  assert.deepEqual(rankMatches(matches, files), ['z/model.md', 'app/web/model.md', 'app/api/users/model.md', 'app/api/model.md', 'a/model.md'])
})

test('a relative link goes by its address, which may be shortened, not by its label', () => {
  const ids = (text: string) => answerPlaces(text, []).map((s) => s.kind === 'code' && [s.path, s.line, !!s.resolveSuffix])
  assert.deepEqual(ids('[model.md:160](users/domain/model.md#L12)'), [['users/domain/model.md', 12, true]])
  assert.deepEqual(ids('[model.md:42-51](docs/model.md#L42-51)'), [['docs/model.md', 42, true]])
  assert.deepEqual(ids('[`model.md:160`](./my%20docs/model.md)'), [['my docs/model.md', 160, true]])
  assert.deepEqual(ids('[model.md:160](../model.md#L12)'), [['model.md', 160, true]], 'outside the repository: the label is all there is')
  assert.deepEqual(ids('[the notes](docs/notes.md)'), [])
})
