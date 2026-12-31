import { assert, test } from 'orca/testing'
import { REVIEW_EXT } from './build.mjs'
import { buildSides } from './diff-model'
import { anchorLine, carryAnchor, carryReturnLine, codeLink, commentTime, conversationOf, diffAt, dragLines, fitted, findingDraft, editSpan, hunkLines, hunkTail, hunkView, joinThreads, jsonSize, lineNow, oldAnchor, ownFiles, partOf, partsOf, rangeEnds, pageOf, splitThreads, parsePrInput, parsePrUrl, placeThread, rangeAnchor, replyRequest, repoOfRemote, threadLines, threadState, unsentComments, withSaved, type GhComment, type GhThread, shownEnds } from './gh-model'
import { parseUnifiedDiff } from './git'
import type { Review } from './format'
import { locale, setLocale } from './i18n'

const [file] = parseUnifiedDiff(
  ['--- a/a.ts', '+++ b/a.ts', '@@ -1,4 +1,4 @@', ' one', '-two', '+TWO', '+two-b', ' three', '@@ -20,2 +21,3 @@', ' twenty', '-gone', '+x', '+y'].join('\n')
)
test('lines of which one end is folded away end at the last one shown', () => {
  // Shown: old 1, 2, 3 and 20, 21; new 1 to 4 and 21 to 23.
  assert.deepEqual([shownEnds(file!, 'LEFT', [2, 9]), shownEnds(file!, 'RIGHT', [3, 9]), shownEnds(file!, 'RIGHT', [15, 22])], [[2, 3], [3, 4], [21, 22]])
  assert.equal(shownEnds(file!, 'RIGHT', [6, 9]), undefined)
})
test('fitting a PR review preserves a small file with hunks', () => {
  const review: Review = { version: 4, title: 'PR', summary: '', status: 'open', files: [file], findings: [], notes: [] }
  assert.equal(fitted(review)?.files[0].hunks?.[0].lines[2].text, 'TWO')
})

const deleted = { path: 'd.ts', status: 'deleted' as const, hunks: [{ header: '@@ -1,2 +0,0 @@', lines: [{ type: 'del' as const, oldNo: 1, text: 'a' }, { type: 'del' as const, oldNo: 2, text: 'b' }] }] }
const thread = (over: Partial<GhThread>): GhThread => ({ id: 'PRRT_1', path: 'a.ts', subjectType: 'LINE', line: 2, startLine: null, diffSide: 'RIGHT', startDiffSide: null, originalLine: 2, originalStartLine: null, isResolved: false, isOutdated: false, viewerCanReply: true, viewerCanResolve: true, viewerCanUnresolve: false, comments: [], ...over })

// Orca refuses a request holding a key whose value is undefined; diffAt goes in gh.reload and gh.mutate.
test('the commits a review shows carry no key without a value', () => {
  const sha = 'a'.repeat(40)
  assert.deepEqual(diffAt({ repo: { base: 'main', head: 'feature', readAt: sha } }), { baseSha: '' })
  assert.deepEqual(diffAt({ github: { url: 'https://github.com/o/r/pull/1', owner: 'o', repo: 'r', number: 1, headSha: sha, baseSha: sha } }), { head: sha, baseSha: sha })
})

test('PR URLs: github.com links with any tail and owner/repo#n; nothing else', () => {
  assert.deepEqual(parsePrUrl('https://github.com/selenehyun/orca-verdict/pull/7/files'), { owner: 'selenehyun', repo: 'orca-verdict', number: 7 })
  assert.deepEqual(parsePrUrl(' github.com/o/r.js/pull/12?x=1 '), { owner: 'o', repo: 'r.js', number: 12 })
  assert.deepEqual(parsePrUrl('o/r#3'), { owner: 'o', repo: 'r', number: 3 })
  assert.deepEqual(parsePrUrl('https://github.com/jdoe_acme/app/pull/3'), { owner: 'jdoe_acme', repo: 'app', number: 3 }) // an EMU login
  for (const bad of ['http://github.com/o/r/pull/1', 'https://evil.com/o/r/pull/1', 'https://github.com/o/r/issues/1', 'https://github.com/o/../pull/1', 'https://github.com/o/r/pull/0', '-o/r#1x'])
    assert.equal(parsePrUrl(bad), undefined, bad)
})

test('the open-PR input: a URL, owner/repo#n, owner/repo n, or a bare n / #n for the workspace repo', () => {
  const ref = { owner: 'selenehyun', repo: 'verdict-sandbox', number: 1 }
  for (const s of ['https://github.com/selenehyun/verdict-sandbox/pull/1', 'github.com/selenehyun/verdict-sandbox/pull/1/files', 'selenehyun/verdict-sandbox#1', 'selenehyun/verdict-sandbox 1', ' selenehyun/verdict-sandbox   #1 '])
    assert.deepEqual(parsePrInput(s), ref, s)
  assert.deepEqual(parsePrInput('123'), { number: 123 })
  assert.deepEqual(parsePrInput(' #45 '), { number: 45 })
  for (const bad of ['', '#', '0', '#0', '12a', 'o/r', 'o/r x', 'o/r 1 2', 'a b 1', 'https://evil.com/o/r/pull/1', '9'.repeat(20)])
    assert.equal(parsePrInput(bad), undefined, bad)
})

test('anchor lines match buildSides: RIGHT on its line, LEFT after the line before the deletion', () => {
  const s = buildSides(file)
  // model: 1 @@, 2 one, 3 TWO, 4 two-b, 5 three, 6 @@, 7 twenty, 8 x, 9 y
  assert.equal(anchorLine(file, 'RIGHT', 3), 4)
  assert.equal(s.newNos[4 - 1], 3)
  assert.equal(anchorLine(file, 'LEFT', 2), 2, 'deleted "two" sits after "one"')
  assert.equal(anchorLine(file, 'LEFT', 21), 7, 'deleted "gone" sits after "twenty"')
  assert.equal(anchorLine(file, 'LEFT', 3), 5, 'a context line on the left is its own line')
  assert.equal(anchorLine(file, 'RIGHT', 10), undefined, 'not in the diff')
  assert.equal(anchorLine(deleted, 'LEFT', 2), 3)
  assert.equal(buildSides(deleted).newNos[3 - 1], 2)
})

test('threads: current line, file header, or apart (outdated, unanchored, other head, gone file) – never forced', () => {
  assert.deepEqual(placeThread([file], thread({ line: 3, startLine: 2, startDiffSide: 'RIGHT' }), true), { kind: 'line', path: 'a.ts', afterLine: 4, fromLine: 3 })
  assert.deepEqual(placeThread([file], thread({ subjectType: 'FILE', line: null }), true), { kind: 'file', path: 'a.ts' })
  assert.deepEqual(placeThread([file], thread({ isOutdated: true }), true), { kind: 'apart', reason: 'outdated' })
  assert.deepEqual(placeThread([file], thread({ line: 99 }), true), { kind: 'apart', reason: 'unanchored' })
  assert.deepEqual(placeThread([file], thread({ line: null }), true), { kind: 'apart', reason: 'unanchored' })
  assert.deepEqual(placeThread([file], thread({}), false), { kind: 'apart', reason: 'headDiffers' })
  assert.deepEqual(placeThread([file], thread({ path: 'other.ts' }), true), { kind: 'apart', reason: 'noFile' })
  assert.equal(threadState(thread({ isOutdated: true, isResolved: true })), 'resolved')
  assert.equal(threadState(thread({ isOutdated: true })), 'outdated')
})

test('a LEFT thread on deleted rows anchors under its last deleted row on the old side', () => {
  // original model: 1 @@, 2 one, 3 two, 4 three, 5 @@, 6 twenty, 7 gone
  assert.equal(oldAnchor(file, 'LEFT', 2), 3, 'deleted "two"')
  assert.equal(oldAnchor(file, 'LEFT', 21), 7, 'deleted "gone" in the second hunk')
  assert.equal(oldAnchor(file, 'LEFT', 3), undefined, 'a context line stays on its shared line')
  assert.equal(oldAnchor(file, 'RIGHT', 2), undefined, 'RIGHT threads keep their place')
  assert.equal(oldAnchor(deleted, 'LEFT', 2), undefined, 'a deleted file shows on the modified side')
  assert.deepEqual(placeThread([file], thread({ line: 2, diffSide: 'LEFT', startLine: 1, startDiffSide: 'LEFT' }), true), { kind: 'line', path: 'a.ts', afterLine: 2, fromLine: 2, oldLine: 3 })
  assert.deepEqual(placeThread([file], thread({ line: 3, diffSide: 'LEFT' }), true), { kind: 'line', path: 'a.ts', afterLine: 5, fromLine: 5 })
})

test('a thread marks the model lines it covers: one line, a range, the LEFT side, both sides, a deleted file', () => {
  // original model: 1 @@, 2 one, 3 two, 4 three, 5 @@, 6 twenty, 7 gone; modified: as above
  const at = (over: Partial<GhThread>, f = file) => threadLines(f, thread(over))
  assert.deepEqual(at({ line: 3 }), { original: [], modified: [4] }, 'single RIGHT line')
  assert.deepEqual(at({ line: 3, startLine: 2, startDiffSide: 'RIGHT' }), { original: [], modified: [3, 4] }, 'RIGHT range')
  assert.deepEqual(at({ line: 2, diffSide: 'LEFT' }), { original: [3], modified: [] }, 'a deleted line is on the old side only')
  assert.deepEqual(at({ line: 2, diffSide: 'LEFT', startLine: 1, startDiffSide: 'LEFT' }), { original: [2, 3], modified: [2] }, 'LEFT range: context shows on both sides')
  assert.deepEqual(at({ line: 3, startLine: 2, startDiffSide: 'LEFT' }), { original: [3], modified: [3, 4] }, 'LEFT start to RIGHT end: every row between')
  assert.deepEqual(at({ line: 22, startLine: 21, startDiffSide: 'RIGHT' }), { original: [6, 7], modified: [7, 8] }, 'rows between include the deletion in the second hunk (new 21 = twenty)')
  assert.deepEqual(at({ line: 2, diffSide: 'LEFT', startLine: 1, startDiffSide: 'LEFT' }, deleted), { original: [], modified: [2, 3] }, 'a deleted file shows on the modified side')
  assert.deepEqual(at({ line: 99 }), { original: [], modified: [] })
  assert.deepEqual(at({ line: null }), { original: [], modified: [] })
})

test('an outdated thread marks its original lines inside its own hunk', () => {
  const hunk = ['@@ -10,4 +10,5 @@', ' a', '-b', '+B', '+B2', ' c', '\\ No newline at end of file'].join('\n')
  const at = (over: Partial<GhThread>) => hunkLines(hunk, thread({ isOutdated: true, line: null, ...over }))
  assert.deepEqual(at({ originalLine: 12 }), [4], 'single RIGHT line')
  assert.deepEqual(at({ originalLine: 12, originalStartLine: 11, startDiffSide: 'RIGHT' }), [3, 4], 'RIGHT range')
  assert.deepEqual(at({ originalLine: 11, diffSide: 'LEFT' }), [2], 'LEFT line')
  assert.deepEqual(at({ originalLine: 13, originalStartLine: 10, startDiffSide: 'RIGHT' }), [1, 2, 3, 4, 5], 'range across the deletion')
  assert.deepEqual(at({ originalLine: 40 }), [])
  assert.deepEqual(hunkLines('not a hunk', thread({ originalLine: 1 })), [])
})

test('an outdated thread\'s hunk becomes a one-hunk file with its covered model lines per side', () => {
  const hunk = ['@@ -10,4 +10,5 @@', ' a', '-b', '+B', '+B2', ' c', '\\ No newline at end of file'].join('\n')
  const v = hunkView('x.ts', hunk, thread({ isOutdated: true, line: null, originalLine: 13, originalStartLine: 10, startDiffSide: 'RIGHT' }))!
  assert.deepEqual(v.file.hunks![0].lines.map((l) => [l.type, l.oldNo, l.newNo, l.text]), [['ctx', 10, 10, 'a'], ['del', 11, undefined, 'b'], ['add', undefined, 11, 'B'], ['add', undefined, 12, 'B2'], ['ctx', 12, 13, 'c']])
  assert.deepEqual([v.original, v.modified], [[2, 3, 4], [2, 3, 4, 5]], 'model lines after the header, both sides')
  const gone = hunkView('x.ts', '@@ -1,2 +0,0 @@\n-a\n-b', thread({ isOutdated: true, line: null, originalLine: 2, diffSide: 'LEFT' }))!
  assert.deepEqual([buildSides(gone.file).original.split('\n').length, gone.original, gone.modified], [3, [3], []], 'a deleted-file hunk stays on the old side')
  assert.equal(hunkView('x.ts', 'not a hunk', thread({ originalLine: 1 })), undefined)
})

test('a selection anchors as line/side with a start only for a range; a hunk header inside refuses', () => {
  assert.deepEqual(rangeAnchor([3], 'RIGHT'), { line: 3, side: 'RIGHT' })
  assert.deepEqual(rangeAnchor([2, 3, 4], 'LEFT'), { line: 4, side: 'LEFT', startLine: 2, startSide: 'LEFT' })
  assert.equal(rangeAnchor([5, undefined, 21], 'RIGHT'), 'crossHunk')
  assert.equal(rangeAnchor([undefined], 'RIGHT'), 'empty')
  // The title of moved code is no line of the file, but the lines around it are one range.
  assert.deepEqual(rangeAnchor([0, 2, 0, 3, 0], 'LEFT'), { line: 3, side: 'LEFT', startLine: 2, startSide: 'LEFT' })
  assert.equal(rangeAnchor([0], 'LEFT'), 'empty')
  assert.equal(rangeAnchor([], 'RIGHT'), 'empty')
})

test('a gutter drag stays in its hunk and maps to GitHub line/side fields on either side', () => {
  const s = buildSides(file)
  // modified model: 1 @@, 2 one, 3 TWO, 4 two-b, 5 three, 6 @@, 7 twenty, 8 x, 9 y
  assert.deepEqual(dragLines(s.newNos, 3, 5), [3, 5], 'down across context')
  assert.deepEqual(dragLines(s.newNos, 5, 2), [2, 5], 'upwards')
  assert.deepEqual(dragLines(s.newNos, 4, 9), [4, 5], 'stops at the next hunk header')
  assert.deepEqual(dragLines(s.newNos, 8, 1), [7, 8], 'stops at its own header')
  const anchor = (nos: (number | undefined)[], side: 'LEFT' | 'RIGHT', a: number, b: number) => {
    const [lo, hi] = dragLines(nos, a, b)
    return rangeAnchor(nos.slice(lo - 1, hi), side)
  }
  assert.deepEqual(anchor(s.newNos, 'RIGHT', 2, 5), { line: 4, side: 'RIGHT', startLine: 1, startSide: 'RIGHT' }, 'context "one" across the additions to context "three" (new 1..4)')
  assert.deepEqual(anchor(s.newNos, 'RIGHT', 8, 8), { line: 22, side: 'RIGHT' }, 'one line')
  // original model (split, left editor): 1 @@, 2 one, 3 two, 4 three, 5 @@, 6 twenty, 7 gone
  assert.deepEqual(anchor(s.oldNos, 'LEFT', 2, 3), { line: 2, side: 'LEFT', startLine: 1, startSide: 'LEFT' }, 'old side: context into the deletion')
  assert.deepEqual(anchor(s.oldNos, 'LEFT', 7, 1), { line: 21, side: 'LEFT', startLine: 20, startSide: 'LEFT' }, 'old side, clamped to the second hunk')
  assert.deepEqual(rangeEnds({ line: 12, side: 'RIGHT', startLine: 10, startSide: 'RIGHT' }), { from: '+10', to: '+12' })
  assert.deepEqual(rangeEnds({ line: 5, side: 'LEFT', startLine: 4, startSide: 'LEFT' }), { from: '-4', to: '-5' })
  assert.deepEqual(rangeEnds({ line: 7, side: 'RIGHT' }), { from: '+7' })
})

test('pages stay under the byte budget and always make progress', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ i, pad: 'x'.repeat(100) }))
  const seen: number[] = []
  let offset: number | undefined = 0
  let pages = 0
  while (offset !== undefined) {
    const p: { items: { i: number }[]; next?: number } = pageOf(items, offset, 250)
    assert.ok(JSON.stringify(p.items).length <= 260 || p.items.length === 1)
    seen.push(...p.items.map((x) => x.i))
    offset = p.next
    pages++
  }
  assert.deepEqual(seen, items.map((x) => x.i))
  assert.equal(pages, 5)
  assert.equal(pageOf([{ big: 'y'.repeat(500) }], 0, 10).items.length, 1, 'one oversized item still goes')
  // Orca's other limit: 10,000 values. 4,000 short Viewed rows are 12,000 values in 100 kB.
  const rows = Array.from({ length: 4000 }, (_, i) => [`f${i}`, 'VIEWED'])
  assert.deepEqual([pageOf(rows, 0, 450_000, true, 9_000).items.length, pageOf(rows, 0, 450_000, true, 9_000).next], [3000, 3000])
})

test('one thread too big for a page crosses in pieces under the limit and is joined whole', () => {
  const comments = Array.from({ length: 1000 }, (_, i) => ({ id: `c${i}`, author: 'me', avatarUrl: 'a', body: 'ok', createdAt: '2026-12-19T00:00:00Z', url: 'u', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false }))
  const big = thread({ comments })
  assert.ok(jsonSize(big).values > 10_000, 'Orca refuses it whole')
  const other = thread({ id: 'PRRT_2' })
  const sent = splitThreads([big, other])
  assert.deepEqual(sent.map((t) => [t.id, t.comments.length]), [['PRRT_1', 400], ['PRRT_1', 400], ['PRRT_1', 200], ['PRRT_2', 0]])
  for (let offset: number | undefined = 0; offset !== undefined; ) {
    const page: { items: GhThread[]; next?: number } = pageOf(sent, offset)
    assert.ok(jsonSize(page).values < 10_000)
    offset = page.next
  }
  assert.deepEqual(joinThreads(sent), [big, other])
})

test('a big diff of short lines crosses in parts under both of Orca\'s limits, and is still its commit\'s diff', () => {
  // 2,600 added lines: about 100 kB, but over 10,000 JSON values (the own-files check before a write reads it).
  const lines = Array.from({ length: 2600 }, (_, i) => `+l${i}`)
  const files = parseUnifiedDiff(['--- a/big.ts', '+++ b/big.ts', '@@ -0,0 +1,2600 @@', ...lines].join('\n'))
  const out = partsOf({ files }) as { parts?: string }
  assert.equal(typeof out.parts, 'string')
  let text = ''
  for (let offset: number | undefined = 0; offset !== undefined; ) {
    const p: { text: string; next?: number } = partOf(out.parts!, offset)
    assert.ok(jsonSize(p).values < 10_000)
    text += p.text
    offset = p.next
  }
  const back = JSON.parse(text) as { files: Review['files'] }
  assert.equal(ownFiles(files, back.files, new Map()), false, 'the write goes out')
})

test('a review\'s files are its commit\'s diff only when every whole text given is that commit\'s, hunks or not', () => {
  const real = [file]
  const withText = [{ ...file, content: { head: 'TEXT' } }]
  assert.equal(ownFiles(withText, real, new Map([['head:a.ts', 'TEXT']])), false)
  assert.equal(ownFiles(withText, real, new Map([['head:a.ts', 'uncommitted']])), true)
  assert.equal(ownFiles(withText, real, new Map()), true, 'unreadable at the commit')
  // The old side too (the walkthrough shows it), under its old path at the merge base.
  const moved = [{ ...file, previousPath: 'old.ts', content: { base: 'OLD' } }]
  assert.equal(ownFiles(moved, [{ ...file, previousPath: 'old.ts' }], new Map([['base:old.ts', 'OLD']])), false)
  assert.equal(ownFiles(moved, [{ ...file, previousPath: 'old.ts' }], new Map([['base:old.ts', 'other']])), true)
})

test('GitHub suggestions turn a scenario and inline fix into a PR comment', () => {
  const finding = {
    file: 'contract.ts', line: 12, id: 'duplicate-ticket', severity: 'blocking', title: '중복 이슈',
    message: '한 장짜리 Contract를 커밋했다 → OnePageContract 이슈 생성 성공 → 같은 이벤트의 AccountContractParsingService가 OpenAI 타임아웃으로 throw → Kafka가 메시지를 재시도 → OnePageContract 이슈가 재시도 횟수만큼 중복 생성된다.',
    thread: [],
  }
  const fix = '티켓 ID(`customfield_10201`)로 이미 있는 Jira 이슈를 찾아 생성을 건너뛴다.'
  const expected = '한 장짜리 Contract를 커밋한 뒤 OnePageContract 이슈 생성에 성공하고, 같은 이벤트의 AccountContractParsingService가 OpenAI 타임아웃으로 throw하고, Kafka가 메시지를 재시도하면 OnePageContract 이슈가 재시도 횟수만큼 중복 생성됩니다. 티켓 ID(`customfield_10201`)로 이미 있는 Jira 이슈를 찾아 생성을 건너뛰면 어떨까요?'
  for (const label of ['Fix:', '**수정:**', 'Suggestion:']) {
    assert.equal(findingDraft({ ...finding, message: `${finding.message}\n\n${label} ${fix}`, commentDraft: finding.message }), expected)
  }
  assert.equal(findingDraft({ ...finding, suggestion: fix }), expected)
})

test('GitHub suggestions preserve literals, authored fixes, impact, and language', () => {
  const finding = { file: 'src/request.ts', line: 12, id: 'invalid-request', severity: 'blocking', title: 'Invalid requests', thread: [] }
  const literal = 'The documented `a → b` separator produces `Error. Fix: unavailable`.'
  assert.equal(findingDraft({ ...finding, message: literal }), literal)
  const drafted = 'The parser rejects `a → b`. Could we accept that separator?'
  assert.equal(findingDraft({ ...finding, message: literal, commentDraft: drafted }), drafted)
  assert.equal(findingDraft({ ...finding, message: literal, commentDraft: 'A missing token produces a 500. Fix: Return 401 before querying the database.' }), 'A missing token produces a 500. Could we return 401 before querying the database?')
  assert.equal(findingDraft({ ...finding, message: literal, commentDraft: 'The handler accepts the request → the job retries → the worker stalls.' }), 'The handler accepts the request, then the job retries, then the worker stalls.')
  assert.equal(findingDraft({ ...finding, message: 'The state cannot transition from pending → failed.' }), 'The state cannot transition from pending → failed.')
  assert.equal(findingDraft({ ...finding, message: literal, suggestion: '~~~\nFix: Use the legacy parser.\n~~~\nReturn the default value.' }), `${literal} Could we return the default value?`)
  assert.equal(findingDraft({ ...finding, message: '空入力では処理が失敗します。', suggestion: '既定値を使用してください。' }), '空入力では処理が失敗します。 既定値を使用してください。')
  assert.equal(findingDraft({ ...finding, message: 'The handler accepts an empty request.', consequence: 'The worker retries indefinitely and blocks valid requests behind it.', suggestion: 'Return an error before the handler enqueues the job and include the missing field in the response so callers can identify the invalid request and safely retry with the corrected payload instead of blindly retrying the original operation.' }), 'The handler accepts an empty request. The worker retries indefinitely and blocks valid requests behind it.')
  const longFix = 'Return an error before the handler enqueues the job and include the missing field in the response so callers can identify the invalid request and safely retry with the corrected payload.'
  const impact = 'The worker retries indefinitely and blocks valid requests behind it until a human removes the job.'
  assert.equal(findingDraft({ ...finding, message: 'Empty requests pass validation.', consequence: impact, suggestion: longFix }), `Empty requests pass validation. ${impact} ${longFix}`)
})

test('GitHub suggestions use code context and exclude private review references', () => {
  const privateDraft = 'Verdict 지적 finding [P1] blocking. ① 2단계에서 에이전트가 승인 결정을 내렸습니다. [리뷰 단계](review.md:4) finding-id: retry-internal. agent decision.'
  const f = {
    file: 'src/retry.ts', line: 42, id: 'retry-internal', severity: 'blocking',
    title: 'Verdict 지적: 재시도', commentDraft: privateDraft,
    message: '서버가 계속 503을 반환하면 `retry()`가 요청을 끝내지 못합니다.',
    consequence: '이 요청이 워커를 계속 점유합니다.',
    suggestion: '재시도를 세 번으로 제한해 주실 수 있을까요?',
    thread: [],
  }
  const expected = '서버가 계속 503을 반환하면 `retry()`가 요청을 끝내지 못합니다. 이 요청이 워커를 계속 점유합니다. 재시도를 세 번으로 제한해 주실 수 있을까요?'
  const privateReferences = ['Verdict', 'finding', '지적', '[P1]', 'blocking', '①', '2단계', '에이전트', 'agent', '판정', 'decision', 'review.md:4', 'ID: retry-internal']
  for (const commentDraft of [privateDraft, ...privateReferences, '가'.repeat(400), '첫 문장입니다. 둘째 문장입니다. 셋째 문장입니다. 넷째 문장입니다.', undefined]) {
    const draft = findingDraft({ ...f, commentDraft })
    assert.equal(draft, expected)
    assert.ok(!/Verdict|finding|지적|blocking|P1|①|단계|에이전트|agent|결정|decision|review\.md:4|retry-internal/i.test(draft))
    assert.ok(draft.length <= 320)
    assert.equal(draft.split(/(?<=[.!?])\s+/).length, 3)
  }
  const valid = '서버가 계속 503을 반환하면 `retry()`가 종료되지 않습니다. 세 번으로 제한하면 어떨까요?'
  assert.equal(findingDraft({ ...f, commentDraft: valid }), valid)
  const code = '인증 단계에서 `config.agent`가 비어 있으면 검증이 생략됩니다. 기본값을 추가하면 어떨까요?'
  assert.equal(findingDraft({ ...f, commentDraft: code }), code)
  assert.equal(findingDraft({ ...f, commentDraft: 'n12와 같은 원인입니다.' }, [f.id, 'n12']), expected)
  assert.equal(findingDraft({ ...f, commentDraft: '빈 배열이면 실패합니다.오류가 전파됩니다.호출이 중단됩니다.기본값을 반환하면 어떨까요?' }), expected)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, suggestion: '- wait = 100\n+ wait = 300' }), '서버가 계속 503을 반환하면 `retry()`가 요청을 끝내지 못합니다. 이 요청이 워커를 계속 점유합니다. 이 경우도 처리할 수 있을까요?')
  const quoted = '`decision`이 없으면 호출자가 오류를 구분할 수 없습니다. 기본값을 반환하면 어떨까요?'
  assert.equal(findingDraft({ ...f, commentDraft: quoted }), quoted)
  assert.equal(findingDraft({ ...f, commentDraft: `\`sample-en${REVIEW_EXT}\`에서 근거를 확인할 수 있습니다.` }), expected)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '빈 값이면 `throw new Error("실패! 다시 시도")`가 실행됩니다.' }), '빈 값이면 `throw new Error("실패! 다시 시도")`가 실행됩니다. 이 요청이 워커를 계속 점유합니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: 'Verdict에서 설명합니다.', consequence: undefined, suggestion: '가'.repeat(400) }), '이 경우도 처리할 수 있을까요?')
  for (const reference of ['`branch.abc.decisions.json`', '`_workspace/code-review/run/10_report.json#L42`', '`_workspace/code-review/retry/03_repro.md`', 'www.docs.example.com/internal-setup']) {
    assert.equal(findingDraft({ ...f, commentDraft: `${reference}에서 원인을 확인할 수 있습니다.` }), expected)
  }
  const expression = '`decision ?? fallback`이 오류를 숨깁니다. 오류를 반환하면 어떨까요?'
  assert.equal(findingDraft({ ...f, commentDraft: expression }), expression)
  const multiline = '`send(\n  body\n)`가 빈 본문도 전송합니다.'
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: multiline, consequence: undefined }), '`send(\n  body\n)`가 빈 본문도 전송합니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  const withoutFix = '서버가 계속 503을 반환하면 `retry()`가 요청을 끝내지 못합니다. 이 요청이 워커를 계속 점유합니다. 이 경우도 처리할 수 있을까요?'
  for (const suggestion of ['가'.repeat(400), '```ts\nconst retryLimit = 3\n```']) {
    assert.equal(findingDraft({ ...f, commentDraft: undefined, suggestion }), withoutFix)
  }
  assert.equal(findingDraft({ ...f, commentDraft: '空です。失敗します。停止します。確認します。' }), expected)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '일시 오류 (e.g. 503)가 계속되면 재시도가 끝나지 않습니다.', consequence: undefined }), '일시 오류 (e.g. 503)가 계속되면 재시도가 끝나지 않습니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  assert.equal(findingDraft({ ...f, commentDraft: 'n12(같은 원인)와 함께 수정해 주세요.' }, [f.id, 'n12']), expected)
  assert.equal(findingDraft({ ...f, commentDraft: 'Codex와 Claude Code가 확인했습니다.' }), expected)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '[재현 로그](https://review.internal/run?runId=private)에서 재현됩니다.', consequence: undefined }), '재시도를 세 번으로 제한해 주실 수 있을까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '빈 입력이면 워커가 멈춥니다. [재현 로그](https://review.internal/run?runId=private)를 확인해 주세요.', consequence: undefined }), '빈 입력이면 워커가 멈춥니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: 'See https://review.internal/run?runId=private. Empty requests crash the worker.', consequence: undefined, suggestion: undefined }), 'Empty requests crash the worker.')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, suggestion: 'signal?.addEventListener("abort", listener);' }), withoutFix)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '-1이면 마지막 배열 요소를 반환합니다.', consequence: undefined, suggestion: '-1이면 기본값을 반환하면 어떨까요?' }), '-1이면 마지막 배열 요소를 반환합니다. -1이면 기본값을 반환하면 어떨까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, suggestion: '  const timer = setTimeout(resolve, ms)\n+ if (signal?.aborted) cancel(timer)' }), withoutFix)
  const option = '`timeout`이 없으면 요청이 끝나지 않습니다. 기본값을 적용하면 어떨까요?'
  assert.equal(findingDraft({ ...f, id: 'timeout', quote: 'send({ timeout })', commentDraft: option }), option)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '서버가 계속 503을 반환하면,\n요청이 끝나지 않습니다.', consequence: undefined }), '서버가 계속 503을 반환하면,\n요청이 끝나지 않습니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  const technical = 'This blocking read stalls the worker when the filesystem is slow. Could we use the async API?'
  assert.equal(findingDraft({ ...f, commentDraft: technical }), technical)
  const englishDraft = 'If the worker agent receives an empty input, it crashes. Could we use a default?'
  assert.equal(findingDraft({ ...f, commentDraft: englishDraft }), englishDraft)
  const decisionDraft = 'When the decision is missing, the worker deletes the queued job. Could we keep the job queued?'
  assert.equal(findingDraft({ ...f, commentDraft: decisionDraft }), decisionDraft)
  const koreanDraft = '런타임 에이전트가 확인했다는 응답을 보내면 작업이 중단됩니다. 기본값을 추가하면 어떨까요?'
  assert.equal(findingDraft({ ...f, commentDraft: koreanDraft }), koreanDraft)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: 'The blocking read stalls in the U.S. region.', consequence: undefined, suggestion: undefined }), 'The blocking read stalls in the U.S. region.')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '空入力では処理が失敗します。', consequence: undefined, suggestion: undefined }), '空入力では処理が失敗します。')
  const japanese = '本文が空なら `throw new Error("빈 요청")` で失敗します。'
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: japanese, consequence: undefined, suggestion: undefined }), japanese)
  assert.equal(findingDraft({ ...f, commentDraft: undefined, title: '空入力', message: '空入力時は [ログ](https://review.internal/run) を確認します。', consequence: undefined, suggestion: undefined }), '')
  for (const internal of ['단계별 설명을 보면 원인을 알 수 있습니다.', '리뷰 요약에 적은 재시도 문제입니다.', '[차단] 서버가 실패합니다.', '차단: 서버가 실패합니다.', '[리뷰 기록](./_workspace/notes.md)을 확인해 주세요.']) {
    assert.equal(findingDraft({ ...f, commentDraft: internal }, [f.id], ['차단']), expected)
  }
  const authorComment = '첫 응답으로 재시도 여부를 결정하면 늦게 도착한 성공 응답도 무시됩니다. [문서의 예시](./README.md#retry)처럼 모든 응답을 확인하면 어떨까요?'
  assert.equal(findingDraft({ ...f, commentDraft: authorComment }), '첫 응답으로 재시도 여부를 결정하면 늦게 도착한 성공 응답도 무시됩니다. 문서의 예시처럼 모든 응답을 확인하면 어떨까요?')
  assert.equal(findingDraft({ ...f, commentDraft: '빈 응답이면 요청이 멈춥니다. [API 문서](https://docs.example.com/api)대로 빈 응답을 처리하면 어떨까요?' }), '빈 응답이면 요청이 멈춥니다. API 문서대로 빈 응답을 처리하면 어떨까요?')
  assert.equal(findingDraft({ ...f, commentDraft: '빈 응답이면 요청이 멈춥니다. [API 문서](https://docs.example.com/Worker_(service)/private-setup)대로 처리하면 어떨까요?' }), '빈 응답이면 요청이 멈춥니다. API 문서대로 처리하면 어떨까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '빈 토큰이면 [문서의 예시](./README.md)와 달리 요청이 실패합니다.', consequence: undefined }), '빈 토큰이면 문서의 예시와 달리 요청이 실패합니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '빈 응답이면 [API 문서](./docs/Worker_(service).md)와 달리 요청이 실패합니다.', consequence: undefined }), '빈 응답이면 API 문서와 달리 요청이 실패합니다. 재시도를 세 번으로 제한해 주실 수 있을까요?')
  assert.equal(findingDraft({ ...f, commentDraft: undefined, message: '[재현 로그](./06_verified_findings.md#details)를 확인해 주세요.', consequence: undefined }), '재시도를 세 번으로 제한해 주실 수 있을까요?')
})

test('a refresh moves a box or question card with its lines, on either side; lines not found again have no place', () => {
  const review = (...lines: string[]) => ({ version: 4, title: 't', summary: '', status: 'open', findings: [], notes: [], files: parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', ...lines].join('\n')) }) as Review
  const was = review('@@ -10,4 +10,5 @@', ' one', '-two', '+TWO', '+new', ' three', ' four')
  const now = review('@@ -1,1 +1,3 @@', ' top', '+a', '+b', '@@ -10,4 +12,5 @@', ' one', '-two', '+TWO', '+new', ' three', ' four')
  const right = (line: number, startLine?: number) => ({ line, side: 'RIGHT' as const, ...(startLine ? { startLine, startSide: 'RIGHT' as const } : {}) })
  assert.deepEqual(carryAnchor(was, now, 'a.ts', right(12)), right(14))
  assert.deepEqual(carryAnchor(was, now, 'a.ts', right(12, 11)), right(14, 13))
  assert.deepEqual(carryAnchor(was, now, 'a.ts', { line: 11, side: 'LEFT' }), { line: 11, side: 'LEFT' })
  const other = review('@@ -10,4 +10,4 @@', ' one', '-2', '+TOO', ' three', ' four')
  assert.equal(carryAnchor(was, other, 'a.ts', right(12)), undefined)
  assert.equal(carryAnchor(was, other, 'a.ts', { line: 11, side: 'LEFT' }), undefined)
  assert.equal(carryAnchor(was, { ...now, files: [] }, 'a.ts', right(12)), undefined)
  // The base moved by two lines: the old side moves with its text, not to what stands at its old number now.
  const on = (r: Review, base: string) => ({ ...r, github: { mergeBase: base } }) as Review
  const based = review('@@ -10,6 +10,7 @@', ' x', '-two', ' y', '-two', '+TWO', '+new', ' three')
  const at = (r: Review) => carryAnchor(on(was, 'a'), on(r, 'b'), 'a.ts', { line: 11, side: 'LEFT' })
  assert.equal(at(based), undefined) // same text, other neighbours
  assert.deepEqual(at(review('@@ -10,6 +10,7 @@', ' x', '-two', ' one', '-two', '+TWO', '+new', ' three')), { line: 13, side: 'LEFT' })
})

test('the keyboard follows the last visible line after a deletion and a shift', () => {
  const review = (hunk: string, ...lines: string[]) => ({ files: parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', hunk, ...lines].join('\n')) }) as Review
  const was = review('@@ -1,0 +1,2 @@', '+removed', '+last')
  const fresh = review('@@ -1,0 +1,3 @@', '+first', '+second', '+last')
  assert.equal(carryReturnLine(was, fresh, 'a.ts', { side: 'RIGHT', line: 1 }), 3)
})

test('the keyboard follows a repeated line when its neighbour identifies it', () => {
  const review = (...lines: string[]) => ({ files: parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', `@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => '+' + line)].join('\n')) }) as Review
  const was = review('start', 'target', 'next', 'witness', 'next', 'different')
  const fresh = review('start', 'extra', 'more', 'next', 'witness', 'next', 'different')
  assert.equal(carryReturnLine(was, fresh, 'a.ts', { side: 'RIGHT', line: 2 }), 4)
})

test('overlapping hunks can repeat a candidate at the same line number', () => {
  const review = (...diff: string[]) => ({ files: parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', ...diff].join('\n')) }) as Review
  const was = review('@@ -0,0 +1,5 @@', '+start', '+target', '+next', '+after', '+last')
  const fresh = review('@@ -0,0 +1,4 @@', '+start', '+extra', '+more', '+wrong', '@@ -0,0 +4,1 @@', '+next', '@@ -0,0 +4,3 @@', '+next', '+after', '+last')
  assert.equal(carryReturnLine(was, fresh, 'a.ts', { side: 'RIGHT', line: 2 }), 5)
})

test('overlapping hunks on both sides use the previous line text by number', () => {
  const review = (...diff: string[]) => ({ files: parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', ...diff].join('\n')) }) as Review
  const was = review('@@ -0,0 +1,3 @@', '+start', '+target', '+next', '@@ -0,0 +3,1 @@', '+wrong', '@@ -0,0 +3,3 @@', '+next', '+after', '+last')
  const fresh = review('@@ -0,0 +1,6 @@', '+start', '+extra', '+more', '+wrong', '+after', '+next', '@@ -0,0 +6,3 @@', '+next', '+after', '+last')
  assert.equal(carryReturnLine(was, fresh, 'a.ts', { side: 'RIGHT', line: 2 }), 7)
})

test('ambiguous neighbouring lines in a large diff keep the old keyboard position', () => {
  const review = (lines: string[]) => ({ files: parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', `@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => '+' + line)].join('\n')) }) as Review
  const lines = Array.from({ length: 8000 }, (_, i) => i % 2 ? 'finish();' : 'step();')
  const was = review(lines)
  const fresh = review(['extra();', 'more();', ...lines.slice(0, 3999), ...lines.slice(4000)])
  assert.equal(carryReturnLine(was, fresh, 'a.ts', { side: 'RIGHT', line: 4000 }), 4000)
})

test('a draft edit verifies the known replacement range', () => {
  assert.deepEqual(editSpan('one two', 'one more two', [4, 4]), { start: 4, end: 4, added: 5 })
  assert.deepEqual(editSpan('fix this', 'fix that', [0, 8]), { start: 0, end: 8, added: 8 })
  assert.equal(editSpan('fix this', 'fix that'), undefined)
  assert.equal(editSpan('fix this', 'fix that', [0, 4]), undefined)
})

test('a remote is a GitHub repo only by its host, in every way git writes it', () => {
  for (const url of ['https://github.com/O/App.git', 'git@github.com:o/app.git', 'ssh://git@github.com/o/app', 'ssh://git@ssh.github.com:443/o/app.git', 'https://x-token:abc@github.com/o/app/', 'github.com:o/app'])
    assert.equal(repoOfRemote(url), 'o/app', url)
  for (const url of ['https://internal-github.com/o/app.git', 'git@internal-github.com:o/app.git', 'https://github.com.evil.io/o/app', 'https://evil.io/github.com/o/app', 'https://evil.io/x@github.com/o/app', 'git@work:o/app.git', '/srv/github.com/o/app', 'file://github.com/o/app', 'git://github.com/o/app.git', 'ext::github.com/o/app', 'github.com/o/app'])
    assert.equal(repoOfRemote(url), undefined, url)
})

test('comment times: relative up to 30 days, then the date; the future is now and an invalid time is empty', () => {
  const was = locale()
  const now = Date.parse('2026-12-21T12:00:00Z')
  const [s, m, h, d] = [1000, 60_000, 3_600_000, 86_400_000]
  const cases: [number, string, string][] = [
    [-2 * m, '지금', 'now'],
    [59 * s, '지금', 'now'],
    [60 * s, '1분 전', '1 minute ago'],
    [59 * m + 59 * s, '59분 전', '59 minutes ago'],
    [h, '1시간 전', '1 hour ago'],
    [24 * h - s, '23시간 전', '23 hours ago'],
    [d, '어제', 'yesterday'],
    [2 * d, '2일 전', '2 days ago'],
    [30 * d, '30일 전', '30 days ago'],
    [30 * d + s, '11월 21일', 'Nov 21'],
    [400 * d, '2025년 11월 16일', 'Nov 16, 2025']
  ]
  try {
    for (const [i, tag] of (['ko', 'en'] as const).entries()) {
      setLocale(tag)
      for (const [age, ...want] of cases) assert.equal(commentTime(new Date(now - age).toISOString(), now), want[i])
      assert.equal(commentTime('not a time', now), '')
    }
  } finally {
    setLocale(was)
  }
})

test('a saved write takes its place among the threads: once, at the end, and only in a thread that is still there', () => {
  const c = (id: string) => ({ id, body: id }) as GhThread['comments'][number]
  const threads = [{ id: 'T1', path: 'a', isResolved: false, comments: [c('1')] }, { id: 'T2', path: 'b', isResolved: false, comments: [c('2')] }] as GhThread[]
  const replied = withSaved(threads, { id: 'T1', comments: [c('3')] })
  assert.deepEqual(replied.map((x) => x.comments.map((y) => y.id)), [['1', '3'], ['2']])
  assert.deepEqual(withSaved(replied, { id: 'T1', comments: [c('3')] }), replied, 'a read brought it already')
  assert.deepEqual(withSaved(threads, { id: 'T2', isResolved: true }).map((x) => [x.isResolved, x.comments.length]), [[false, 1], [true, 1]])
  assert.deepEqual(withSaved(threads, { ...threads[0]!, id: 'T3' }).map((x) => x.id), ['T1', 'T2', 'T3'])
  assert.equal(withSaved(threads, { id: 'gone', comments: [c('4')] }), threads)
})

test('a suggested reply is asked for with who posts it, their role and who opened the thread', () => {
  const by = (author?: string) => thread({ startLine: 1, comments: [{ id: 'c', author, body: 'Why?', createdAt: '', url: '', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false }] })
  const facts = (x: GhThread, pr: { viewer: string; author?: string }) => JSON.parse(/\{.*?\}/.exec(replyRequest(x, pr))![0]) as unknown
  const lines = { suggestionLines: [1, 2] }
  assert.deepEqual(facts(by('park'), { viewer: 'Kim', author: 'kim' }), { poster: 'Kim', role: 'author', prAuthor: 'kim', threadOpenedBy: 'park', ...lines })
  assert.deepEqual(facts(by('kim'), { viewer: 'kim', author: 'lee' }), { poster: 'kim', role: 'reviewer', prAuthor: 'lee', threadOpenedBy: 'kim', ...lines })
  assert.deepEqual(facts(by('park'), { viewer: 'kim', author: 'lee' }), { poster: 'kim', role: 'reviewer', prAuthor: 'lee', threadOpenedBy: 'park', ...lines })
  assert.deepEqual(facts(by('park'), { viewer: '', author: 'lee' }), { role: 'unknown', prAuthor: 'lee', threadOpenedBy: 'park', ...lines })
  assert.deepEqual(facts(by(), { viewer: 'kim' }), { poster: 'kim', role: 'unknown', ...lines })
  // GitHub takes a suggestion block only on the new side of the current diff.
  assert.deepEqual(facts(thread({}), { viewer: '' }), { role: 'unknown', suggestionLines: [2, 2] })
  for (const over of [{ isOutdated: true }, { diffSide: 'LEFT' }, { startDiffSide: 'LEFT' }, { subjectType: 'FILE', line: null }] as Partial<GhThread>[])
    assert.deepEqual(facts(thread(over), { viewer: '' }), { role: 'unknown' })
  assert.match(replyRequest(by('park'), { viewer: 'kim', author: 'lee' }), /Markdown.*HTML/)
})

const said = (id: string, createdAt: string, more: Partial<GhComment> = {}): GhComment => ({ id, body: id, createdAt, url: '', state: 'SUBMITTED', viewerCanUpdate: false, viewerCanDelete: false, ...more })
test('the conversation: oldest first, a review\'s text before its threads, resolved threads apart, hidden comments not counted', () => {
  const { open, resolved, count } = conversationOf(
    [
      // Written while the review was pending: seen by others only from its submission on.
      thread({ id: 'T1', comments: [said('a', '2026-12-10T00:00:00Z', { publishedAt: '2026-12-14T00:00:00Z' }), said('a2', '2026-12-20T00:00:00Z')] }),
      thread({ id: 'T2', isResolved: true, comments: [said('b', '2026-12-11T00:00:00Z')] })
    ],
    [said('late', '2026-12-15T00:00:00Z'), said('first', '2026-12-12T00:00:00Z', { hidden: 'SPAM' }), said('review', '2026-12-14T00:00:00Z', { review: 'COMMENTED' })]
  )
  assert.deepEqual(open.map((x) => x.id), ['first', 'review', 'T1', 'late'])
  assert.deepEqual(resolved.map((x) => x.id), ['T2'])
  assert.equal(count, 4)
})

const oldCode = (...lines: string[]) => [said('c', '2026-12-10T00:00:00Z', { diffHunk: ['@@ -1,3 +1,20 @@', ...lines].join('\n') })]
test("a thread's code is cut to its last lines, numbered as before", () => {
  const added = Array.from({ length: 20 }, (_, i) => `+line ${i + 1}`)
  const t = thread({ line: null, originalLine: 20, comments: oldCode(...added) })
  const tail = hunkTail(t.comments[0].diffHunk!, t).split('\n')
  assert.equal(tail.at(-1), '+line 20')
  assert.ok(tail.length < 13, String(tail.length))
  assert.equal(tail[0], `@@ -1 +${/\d+/.exec(tail[1])![0]} @@`)
  const short = thread({ line: null, originalLine: 2, comments: oldCode('+a', '+b') })
  assert.equal(hunkTail(short.comments[0].diffHunk!, short), '@@ -1,3 +1,20 @@\n+a\n+b')
})

test('a thread on earlier code goes to its line only when that line, below the same three, is there once', () => {
  const z = ['function z(x) {', '  load(x)', '  if (!x) {', '    return null', '  }']
  const now = (...lines: string[]) => parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', `@@ -200,1 +200,${lines.length} @@`, ...lines.map((l) => `+${l}`)].join('\n'))[0]
  const at = (hunk: string[], ...lines: string[]) => lineNow(now(...lines), thread({ line: null, originalLine: hunk.filter((l) => l[0] !== '-').length, comments: oldCode(...hunk) }))
  const old = z.slice(0, 4).map((l) => `+${l}`)
  assert.deepEqual(at(old, ...z), { side: 'RIGHT', line: 203 })
  assert.deepEqual(at([...old.slice(0, 2), '-  gone()', ...old.slice(2)], ...z), { side: 'RIGHT', line: 203 }, 'rows of the other side are not above it')
  assert.equal(at(['+function a(y) {', '+  read(y)', '+  if (!x) {', '+    return null'], ...z), undefined, 'the same words in another function')
  assert.equal(at(old.slice(1), ...z), undefined, 'too little above it to tell')
  assert.equal(at(old, ...z, ...z), undefined, 'there twice')
  assert.equal(at([...old, '+  }'], ...z), undefined, 'a bracket alone')
  const left = parseUnifiedDiff(['--- a/a.ts', '+++ b/a.ts', '@@ -10,4 +10,1 @@', ...z.slice(0, 4).map((l) => `-${l}`), '+x'].join('\n'))[0]
  assert.deepEqual(lineNow(left, thread({ line: null, diffSide: 'LEFT', originalLine: 4, comments: oldCode(...old.map((l) => ` ${l.slice(1)}`)) })), { side: 'LEFT', line: 13 })
})

test('links to a line on github.com: a file at a full commit and a PR\'s own diff; nothing else is one', () => {
  const sha = 'a'.repeat(40)
  const hash = 'b'.repeat(64)
  assert.deepEqual(codeLink(`https://github.com/o/r/blob/${sha}/src/a%20b.ts#L4-L9`), { sha, path: 'src/a b.ts', side: 'RIGHT', line: 4 })
  assert.deepEqual(codeLink(`https://github.com/O/r/pull/7/files#diff-${hash}L12`), { pr: 'o/r#7', hash, side: 'LEFT', line: 12 })
  for (const href of [`https://github.com/o/r/blob/main/a.ts#L4`, `https://github.com/o/r/blob/${sha}/a.ts`, `https://evil.example/o/r/blob/${sha}/a.ts#L4`, 'https://github.com/o/r/pull/7#issuecomment-1', 'nonsense', `https://github.com/o/r/blob/${sha}/%E0#L1`]) assert.equal(codeLink(href), undefined, href)
})

test('unsent comments are new ones, replies and changed edits, not the summary, questions, blank text or the one being sent', () => {
  const drafts: [string, string][] = [
    ['new:a.ts:RIGHT-2', 'On a line'], ['finding:f%3A1:new:a.ts:file', 'From a finding'], ['reply:T1', 'A reply'], ['edit:C1', 'Changed'],
    ['edit:C2', 'As it was\nhere '], ['edit:gone', 'Its comment was deleted'], ['reply:T2', ' \n'], ['reply:T3', 'On its way'],
    ['submit', 'The summary'], ['q:a.ts:RIGHT-2', 'A question'], ['finding:f1:q:a.ts:file', 'One about a finding'], ['ask:T1', 'One in a thread'], ['ask-more:q-1', 'A follow-up']
  ]
  const bodies: Record<string, string> = { C1: 'Before', C2: 'As it was\r\nhere' }
  assert.deepEqual(unsentComments(drafts, 'reply:T3', (id) => bodies[id]), ['new:a.ts:RIGHT-2', 'finding:f%3A1:new:a.ts:file', 'reply:T1', 'edit:C1', 'edit:gone'])
})
