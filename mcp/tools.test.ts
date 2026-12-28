import { REVIEW_EXT } from '../src/build.mjs'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, assert, test } from 'orca/testing'
import { frontmatter } from '../src/agent-session'
import { rememberOwn } from '../src/ask-reply'
import { ownMarks, reduce } from '../src/decisions'
import { parseReview, serializeReview } from '../src/format'
import { diffAt } from '../src/gh-model'
import { gitChangedSince, gitDiff, gitSnapshot } from '../src/git'
import { forAgent } from '../src/ledger-io'
import { makeRepo, strict } from '../src/test-repo'
import { callTool, TOOLS, updateReview } from './tools'

const now = () => '2026-12-17T10:00:00Z'
const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})
async function repo() {
  const r = await makeRepo()
  dirs.push(r.root)
  return r
}
const call = (root: string, name: string, args: Record<string, unknown>) => callTool(name, args, { cwd: root }) as Promise<Record<string, unknown>>
/** The person accepts `ids` and submits, as the editor writes it. */
async function judge(file: string, ids = ['caps']) {
  const r = parseReview(await readFile(file, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  await writeFile(file, serializeReview(reduce(reduce(r.review, { type: 'accept', ids, at: now() }).review, { type: 'submit', at: now() }).review))
}
const FINDINGS = [
  strict({ id: 'caps', file: 'src/a.ts', line: 2, severity: 'warning', title: 'Why caps?', shortTitle: '왜 대문자?', message: 'TWO is shouting.', suggestion: '-TWO\n+two', decision: { state: 'accepted', at: 'x' } }, 'TWO'),
  strict({ id: 'four', file: 'src/a.ts', line: 4, severity: 'nit', title: 'New line', message: 'Needed?' }, 'four')
]

/** `lines` lines of `length` letters. */
const rows = (lines: number, length: number) => `${'x'.repeat(length)}\n`.repeat(lines)
test('a file too big for a review, or for one read of git, is listed without its lines; the rest of the change is reviewed', async () => {
  for (const [lines, held] of [[9_000, { path: 'data.json', status: 'added' }], [18_000, { path: 'data.json', status: 'added', hunks: [], note: 'missing' }]] as const) {
    const { root, git } = await repo()
    await writeFile(join(root, 'data.json'), rows(lines, 1000))
    await git('add', '.')
    await git('commit', '-q', '-m', 'data')
    const created = await call(root, 'review_create', { id: 'big', title: 'Big', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })
    assert.match(String(created.warnings), /does not hold the lines of 1 file\(s\): data\.json/)
    const r = parseReview(await readFile(created.path as string, 'utf8'))
    assert.ok(r.ok)
    assert.deepEqual(r.review.files[0], held)
    assert.deepEqual([r.review.files[1]!.path, r.review.files[1]!.hunks!.length, r.review.findings.length], ['src/a.ts', 1, 2])
  }
})
test('a diff over 16 MiB is read file by file, the smallest first; since the last look, each has its lines or its size', async () => {
  const { root, git } = await repo()
  await git('switch', '-q', 'main')
  await writeFile(join(root, 'old name.txt'), rows(300, 10))
  await git('add', '.')
  await git('commit', '-q', '-m', 'more')
  const before = (await git('rev-parse', 'HEAD')).trim()
  await git('mv', 'old name.txt', 'new name.txt')
  await writeFile(join(root, 'new name.txt'), `${rows(300, 10)}y\n`)
  await writeFile(join(root, 'src/a.ts'), 'one\nthree\n')
  for (const [name, lines] of [['a.txt', 8_000], ['b.txt', 7_000], ['c.txt', 6_000], ['huge.txt', 18_000]] as const) await writeFile(join(root, name), rows(lines, 1000))
  await git('add', '.')
  await git('commit', '-q', '-m', 'big')
  const said = (files: Awaited<ReturnType<typeof gitDiff>>) => files.map((f) => [f.path, f.previousPath, f.status, f.note, f.hunks!.reduce((n, h) => n + h.lines.length, 0)])
  assert.deepEqual(said(await gitDiff(root, before, 'main')), [
    ['a.txt', undefined, 'added', 'missing', 0],
    ['b.txt', undefined, 'added', undefined, 7_000],
    ['c.txt', undefined, 'added', undefined, 6_000],
    ['huge.txt', undefined, 'added', 'missing', 0],
    ['new name.txt', 'old name.txt', undefined, undefined, 4],
    ['src/a.ts', undefined, undefined, undefined, 3]
  ])
  const since = await gitChangedSince(root, before)
  assert.deepEqual(since.map((f) => [f.path, f.previousPath, f.hunks![0]!.lines.length]), [['a.txt', undefined, 8_000], ['b.txt', undefined, 7_000], ['c.txt', undefined, 6_000], ['huge.txt', undefined, 0], ['new name.txt', 'old name.txt', 1], ['src/a.ts', undefined, 1]])
  assert.equal(since[3]!.hunks![0]!.header, `@@ -1,0 +1,18000 @@ ${(await git('rev-parse', 'HEAD:huge.txt')).slice(0, 12)}`)
})
test('past 16 MiB one large file of a single line goes without it, and neither the code nor a small edit of a large file does', async () => {
  const { root, git } = await repo()
  await git('switch', '-q', 'main')
  await writeFile(join(root, 'lock.txt'), rows(9_000, 1000))
  await git('add', '.')
  await git('commit', '-q', '-m', 'lock')
  await git('switch', '-q', 'feature')
  await git('merge', '-q', 'main')
  await writeFile(join(root, 'lock.txt'), `${rows(9_000, 1000)}y\n`)
  await writeFile(join(root, 'bundle.js'), rows(1, 16 * 1024 * 1024 - 100_000))
  await writeFile(join(root, 'src/b.ts'), rows(200, 1000))
  await git('add', '.')
  await git('commit', '-q', '-m', 'dist')
  const created = await call(root, 'review_create', { id: 'dist', title: 'Dist', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })
  assert.match(String(created.warnings), /does not hold the lines of 1 file\(s\): bundle\.js/)
  const r = parseReview(await readFile(created.path as string, 'utf8'))
  assert.ok(r.ok)
  assert.deepEqual(r.review.files.map((f) => [f.path, f.hunks!.length]), [['bundle.js', 0], ['lock.txt', 1], ['src/a.ts', 1], ['src/b.ts', 1]])
})
test('a finding, and a fix, in a file too large to read here are told so', async () => {
  const { root, git } = await repo()
  await writeFile(join(root, 'data.json'), 'row\n')
  await git('add', '.')
  await git('commit', '-q', '-m', 'small')
  const big = strict({ id: 'row', file: 'data.json', line: 1, severity: 'warning', title: 'Bad row', message: 'm' }, 'row')
  const create = (id: string) => call(root, 'review_create', { id, title: 'Data', repo: { base: 'main', head: 'feature' }, findings: [big] })
  const { path } = await create('small')
  await judge(path as string, ['row'])
  await writeFile(join(root, 'data.json'), `row\n${rows(18_000, 1000)}`)
  await git('commit', '-q', '-am', 'large')
  await assert.rejects(call(root, 'review_attach_fix', { path, read: now(), commit: 'HEAD', fixes: [{ findingId: 'row', changes: [{ line: 1, findingId: 'row' }] }] }), /the change to data\.json for row in \w+ is too large to read here/)
  await assert.rejects(create('large'), /findings\[0\] \(row\)\.file: the diff of data\.json is too large/)
  const item = (file: string, line: number) => ({ file, line, summary: `Bad ${file}`, failure_scenario: 'x', severity: 'important', verdict: 'CONFIRMED' })
  const imported = await call(root, 'review_import', { id: 'imported', title: 'Import', repo: { base: 'main', head: 'feature' }, data: [item('data.json', 1), item('src/a.ts', 2)] })
  assert.equal(imported.findings, 1)
  assert.match((imported.dropped as { why: string }[])[0]!.why, /^the diff of data\.json is too large/)
})
test('the working tree is kept as a commit while another git holds the index', async () => {
  const { root, git } = await repo()
  await writeFile(join(root, 'src/a.ts'), 'changed\n')
  await writeFile(join(root, '.git/index.lock'), '')
  const snap = await gitSnapshot(root)
  await rm(join(root, '.git/index.lock'))
  assert.equal(await git('show', `${snap}:src/a.ts`), 'changed\n')
  assert.equal(await git('status', '--porcelain'), ' M src/a.ts\n')
})
test('a snapshot holds an edit of the same length made in the second of the last git add', async () => {
  const { root, git } = await repo()
  const [file, second] = [join(root, 'src/a.ts'), new Date('2026-12-17T10:00:00Z')]
  await git('config', 'core.trustctime', 'false')
  await writeFile(file, 'aaa\n')
  await utimes(file, second, second)
  await git('add', '.')
  await writeFile(file, 'bbb\n')
  for (const path of [file, join(root, '.git/index')]) await utimes(path, second, second)
  assert.equal(await git('show', `${await gitSnapshot(root)}:src/a.ts`), 'bbb\n')
})
test('an argument sent as null is one left out', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'r1', title: 'Caps', repo: { base: 'main', head: 'feature' }, findings: FINDINGS, previous: null, summary: null })
  assert.equal((await call(root, 'review_get_ledger', { branch: null })).branch, 'feature')
  assert.equal((await call(root, 'review_get_decisions', { path, review: null })).status, 'open')
})

test('the whole loop: create from git, human decides, read back, answer, attach fix', async () => {
  const { root, git } = await repo()
  const created = await call(root, 'review_create', { id: 'r1', title: 'Caps', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })
  assert.equal(created.path, join(root, `.orca/reviews/r1${REVIEW_EXT}`))
  const file = created.path as string
  let r = parseReview(await readFile(file, 'utf8'))
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.review.repo?.workspacePath, root)
  assert.equal(r.review.findings[0].decision, undefined, 'an agent cannot pre-decide')
  assert.equal(r.review.findings[0].shortTitle, '왜 대문자?')
  assert.equal(r.review.findings[1].shortTitle, 'New line', 'summary is the list title')

  // The human, as the editor writes it: a question, an accept, then finish.
  let human = reduce(r.review, { type: 'ask', handoff: true, id: 'four', entryId: 'q1', text: '필요해요?', at: now() }).review
  human = reduce(human, { type: 'ask', handoff: false, id: 'caps', entryId: 'c1', text: '소문자로 바꿔 주세요', at: now() }).review
  human = reduce(human, { type: 'accept', ids: ['caps'], at: now() }).review
  human = reduce(human, { type: 'submit', at: now() }).review
  human = reduce(human, { type: 'request', id: 'four', request: { id: 'inline', kind: 'question', text: 'Any callers?', at: now() } }).review
  await writeFile(file, serializeReview(human))
  await call(root, 'review_answer', { path: file, findingId: 'four', requestId: 'inline', text: 'Two callers.' })

  const got = await call(root, 'review_get_decisions', { path: file })
  assert.equal(got.status, 'submitted')
  assert.deepEqual(got.pendingQuestions, [{ findingId: 'four', question: '필요해요?' }])
  // One comment box: both reach the agent, which tells a question from an instruction; only one was handed over.
  assert.deepEqual((got.comments as { entryId: string; handedOver: boolean }[]).map((c) => [c.entryId, c.handedOver]), [['c1', false], ['q1', true]])
  assert.deepEqual((got.findings as { id: string; state: string }[]).map((f) => [f.id, f.state]), [['caps', 'accepted'], ['four', 'question']])

  await call(root, 'review_answer', { id: 'r1', findingId: 'four', text: '네, 마지막 줄입니다.' })
  const after = await call(root, 'review_get_decisions', { id: 'r1' })
  assert.deepEqual(after.pendingQuestions, [])
  assert.deepEqual((after.comments as { entryId: string }[]).map((c) => c.entryId), ['c1'], 'the answered one is done; the note stays for the fix')

  await writeFile(join(root, 'src/a.ts'), 'one\ntwo\nthree\nfour\n')
  await git('commit', '-q', '-am', 'fix caps')
  const sha = (await git('rev-parse', 'HEAD')).trim()
  assert.deepEqual(await call(root, 'review_attach_fix', { read: now(), id: 'r1', commit: sha, fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], status: 'done' }), { status: 'done', fixed: ['caps'] })
  r = parseReview(await readFile(file, 'utf8'))
  assert.ok(r.ok)
  if (!r.ok) return
  const caps = r.review.findings.find((f) => f.id === 'caps')!
  assert.equal(caps.fix?.commit, sha)
  assert.deepEqual(caps.fix?.hunks[0].lines.filter((l) => l.type !== 'ctx').map((l) => l.type + ':' + l.text), ['del:TWO', 'add:two'])
  assert.equal(caps.decision?.submitted, true, 'the human’s decision survives the agent’s write')
})

test('create from explicit files, and refuses to overwrite', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'review-ws-')))
  dirs.push(root)
  const files = [{ path: 'x.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }]
  const args = { id: 'r2', title: 'X', files, findings: [strict({ id: 'f', file: 'x.ts', line: 1, severity: 'info', title: 't', message: 'm' }, 'x')] }
  assert.equal((await call(root, 'review_create', args)).findings, 1)
  await assert.rejects(call(root, 'review_create', args), /already exists/)
  await assert.rejects(call(root, 'review_create', { ...args, id: 'r3', findings: [{ ...args.findings[0], line: 40 }] }), /quote: "x" is not at x.ts:40/)
  await assert.rejects(call(root, 'review_create', { ...args, id: 'r3', files: [{ ...files[0], content: { head: 'x\nkeep\n' } }], findings: [{ ...args.findings[0], quote: 'keep', line: 2 }] }), /not a new-side line/)
})

test('create pins the head as the shown diff only when the agent’s own files are exactly its diff', async () => {
  const { root, git } = await repo()
  const sha = (await git('rev-parse', 'feature')).trim()
  const real = await gitDiff(root, 'main', 'feature')
  const pins = async (id: string, files: unknown, ws = root) => {
    const { path } = await call(ws, 'review_create', { id, title: 'X', repo: { base: 'main', head: 'feature' }, ...(files ? { files } : {}), findings: [] })
    const r = parseReview(await readFile(path as string, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join('\n'))
    const { headSha, readAt } = r.review.repo!
    return { headSha, readAt, shows: diffAt(r.review).head }
  }
  const exact = { headSha: sha, readAt: undefined, shows: sha }
  assert.deepEqual(await pins('git', undefined), exact)
  assert.deepEqual(await pins('same', real), exact)
  assert.deepEqual(await pins('paths', real.map(({ path }) => ({ path }))), exact)
  // Paths given from a workspace below the repo's top are compared from the top, as git's are.
  assert.deepEqual(await pins('below', real.map((f) => ({ ...f, path: f.path.replace(/^src\//, '') })), join(root, 'src')), exact)
  // An uncommitted line: the code is still read at that commit, but no GitHub write may take the diff for its own.
  const [f, ...rest] = structuredClone(real)
  f!.hunks![0]!.lines.find((l) => l.type === 'add')!.text += ' // not committed'
  const own = { headSha: undefined, readAt: sha, shows: undefined }
  assert.deepEqual(await pins('edited', [f, ...rest]), own)
  assert.deepEqual(await pins('more', [...real, { path: 'new.ts', status: 'untracked', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }]), own)
  // Only the whole text, no hunks: the commit's own only when that text is the file at the commit.
  const atSha = await git('show', `${sha}:${real[0]!.path}`)
  assert.deepEqual(await pins('text', real.map(({ path }, i) => ({ path, ...(i ? {} : { content: { head: atSha } }) }))), exact)
  assert.deepEqual(await pins('textOwn', real.map(({ path }, i) => ({ path, ...(i ? {} : { content: { head: `${atSha}uncommitted\n` } }) }))), own)
})

test('create: file status and whole-file content go through; groupId is kept; old files stay valid', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'review-ws-')))
  dirs.push(root)
  const add = (n: number) => ({ type: 'add', newNo: n, text: `n${n}` })
  const files = [
    { path: 'new.ts', status: 'untracked', hunks: [{ header: '@@ -0,0 +1,2 @@', lines: [add(1), add(2)] }], content: { head: 'n1\nn2\n' } },
    { path: 'gone.ts', hunks: [{ header: '@@ -1,2 +0,0 @@', lines: [1, 2].map((n) => ({ type: 'del', oldNo: n, text: `o${n}` })) }], content: { base: 'o1\no2\n' } }
  ]
  const findings = [
    strict({ id: 'a', file: 'new.ts', line: 2, severity: 'warning', title: 'One', groupId: 'same-cause', message: 'm' }, 'n2'),
    strict({ id: 'b', file: 'gone.ts', line: 2, severity: 'warning', title: 'Two', groupId: 'same-cause', message: 'm' }, 'o2')
  ]
  const out = await call(root, 'review_create', { id: 'r4', title: 'X', files, findings })
  const r = parseReview(await readFile(out.path as string, 'utf8'))
  assert.ok(r.ok)
  if (!r.ok) return
  assert.deepEqual(r.review.files.map((f) => [f.path, f.status, f.content]), [['new.ts', 'untracked', { head: 'n1\nn2\n' }], ['gone.ts', undefined, { base: 'o1\no2\n' }]])
  assert.deepEqual(r.review.findings.map((f) => f.groupId), ['same-cause', 'same-cause'])
  await assert.rejects(call(root, 'review_create', { id: 'r5', title: 'X', files: [{ ...files[0], status: 'renamed' }], findings: [] }), /status: expected one of/)
  await assert.rejects(call(root, 'review_create', { id: 'r6', title: 'X', files: [{ ...files[0], content: { head: 1 } }], findings: [] }), /content: expected/)
})

test('rejects path traversal, links and bad input', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'review-ws-')))
  const outside = await realpath(await mkdtemp(join(tmpdir(), 'review-out-')))
  dirs.push(root, outside)
  const files = [{ path: 'x.ts', hunks: [{ lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }]
  const base = { title: 'X', files, findings: [] }
  await call(root, 'review_create', { ...base, id: 'ok' })
  for (const id of ['../evil', 'a/b', '.hidden', '', 'x'.repeat(81)])
    await assert.rejects(call(root, 'review_create', { ...base, id }), /id:/)
  await assert.rejects(call(root, 'review_get_decisions', { id: '../../etc/passwd' }), /id:/)
  await assert.rejects(call(root, 'review_get_decisions', { path: join(outside, `ok${REVIEW_EXT}`) }), /inside the workspace/)
  // A review file elsewhere in the workspace is fine by path; a link there to outside is not.
  await mkdir(join(root, 'examples'))
  await writeFile(join(root, `examples/ok${REVIEW_EXT}`), await readFile(join(root, `.orca/reviews/ok${REVIEW_EXT}`), 'utf8'))
  assert.equal((await call(root, 'review_get_decisions', { path: join(root, `examples/ok${REVIEW_EXT}`) })).path, join(root, `examples/ok${REVIEW_EXT}`))
  await writeFile(join(outside, `ok${REVIEW_EXT}`), await readFile(join(root, `.orca/reviews/ok${REVIEW_EXT}`), 'utf8'))
  await symlink(join(outside, `ok${REVIEW_EXT}`), join(root, `examples/out${REVIEW_EXT}`))
  await assert.rejects(call(root, 'review_get_decisions', { path: join(root, `examples/out${REVIEW_EXT}`) }), /not a link/)
  await symlink(outside, join(root, 'linked'))
  await assert.rejects(call(root, 'review_get_decisions', { path: join(root, `linked/ok${REVIEW_EXT}`) }), /inside the workspace/)
  await assert.rejects(call(root, 'review_get_decisions', { path: join(root, `.orca/reviews/../../ok${REVIEW_EXT}`) }), /must be a file in|does not exist/)
  await assert.rejects(call(root, 'review_get_decisions', { path: `relative/ok${REVIEW_EXT}` }), /absolute/)
  await assert.rejects(call(root, 'review_get_decisions', { workspace: 'relative', id: 'ok' }), /absolute path/)
  await assert.rejects(call(root, 'review_get_decisions', { id: 'missing' }), /not found/)
  // A review file that is a link to somewhere else is refused.
  await writeFile(join(outside, `secret${REVIEW_EXT}`), 'secret')
  await symlink(join(outside, `secret${REVIEW_EXT}`), join(root, `.orca/reviews/link${REVIEW_EXT}`))
  await assert.rejects(call(root, 'review_get_decisions', { id: 'link' }), /not a link/)
  // A reviews folder that is a link out of the workspace is refused, for reads and creates.
  const ws2 = await realpath(await mkdtemp(join(tmpdir(), 'review-ws2-')))
  dirs.push(ws2)
  await mkdir(join(ws2, '.orca'))
  await symlink(outside, join(ws2, '.orca/reviews'))
  await assert.rejects(call(ws2, 'review_create', { ...base, id: 'x' }), /real folder/)
  await assert.rejects(call(root, 'review_answer', { id: 'ok', findingId: 'nope', text: 'hi' }), /no finding/)
  await assert.rejects(call(root, 'review_answer', { id: 'ok', findingId: 'f', text: '' }), /text/)
  await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'ok', commit: '--exec=x', fixes: [{ findingId: 'f' }] }), /commit/)
  await assert.rejects(callTool('review_get_decisions', [], { cwd: root }), /arguments/)
  await assert.rejects(callTool('rm_rf', {}, { cwd: root }), /unknown tool/)
})

test('parallel writes to one review (an agent’s parallel tool calls) keep every change', async () => {
  const { root } = await repo()
  await call(root, 'review_create', { id: 'p', title: 'Caps', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })
  await Promise.all([call(root, 'review_answer', { id: 'p', findingId: 'caps', text: 'one' }), call(root, 'review_answer', { id: 'p', findingId: 'four', text: 'two' })])
  const r = parseReview(await readFile(join(root, `.orca/reviews/p${REVIEW_EXT}`), 'utf8'))
  assert.ok(r.ok)
  if (r.ok) assert.deepEqual(r.review.findings.map((f) => f.thread.map((e) => e.text)), [['one'], ['two']])
})

test('explain loop: claim at create, the human asks, the agent appends checked steps and answers', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'review-ws-')))
  dirs.push(root)
  const files = [{ path: 'x.ts', hunks: [{ header: '@@ -0,0 +1,2 @@', lines: [{ type: 'add', newNo: 1, text: 'a()' }, { type: 'add', newNo: 2, text: 'b()' }] }] }]
  const claim = { kind: 'claim', text: 'b()를 두 번 부르지 않나요?' }
  const finding = strict({ id: 'f', file: 'x.ts', line: 2, severity: 'warning', title: 't', message: 'm', explain: { steps: [claim], requests: [{ id: 'sneaky', kind: 'more', at: 'x' }] } }, 'b()')
  const { path } = await call(root, 'review_create', { id: 'e1', title: 'E', files, findings: [finding] })
  assert.deepEqual(await call(root, 'review_get_explain_requests', { id: 'e1' }), { id: 'e1', requests: [] }, 'an agent cannot pre-write requests')

  // The human presses "이해 안 됨", as the editor writes it.
  const r = parseReview(await readFile(path as string, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join())
  await writeFile(path as string, serializeReview(reduce(r.review, { type: 'request', id: 'f', request: { id: 'q1', kind: 'more', at: now() } }).review))
  const open = await call(root, 'review_get_explain_requests', { id: 'e1' })
  assert.deepEqual((open.requests as { requestId: string; findingId: string }[]).map((q) => [q.findingId, q.requestId]), [['f', 'q1']])

  const step = { kind: 'code', path: 'x.ts', ref: 'head', line: 2, note: '여기', snippet: 'b()' }
  assert.deepEqual(await call(root, 'review_add_explain_steps', { id: 'e1', findingId: 'f', steps: [step], answers: ['q1'] }), { findingId: 'f', steps: 2, answered: ['q1'] })
  assert.deepEqual((await call(root, 'review_get_explain_requests', { id: 'e1' })).requests, [])
  const after = parseReview(await readFile(path as string, 'utf8'))
  assert.ok(after.ok)
  if (after.ok) {
    const ex = after.review.findings[0].explain!
    assert.match(ex.requests[0].answeredAt ?? '', /^\d{4}-\d\d-\d\dT/)
    assert.equal(ex.steps[1].kind, 'code')
    assert.deepEqual(ex.requests[0].stepIds, [ex.steps[1].id])
    assert.ok(ex.steps[1].id.length > 8, 'new steps get an id')
  }

  await assert.rejects(call(root, 'review_add_explain_steps', { id: 'e1', findingId: 'f', steps: [{ ...step, path: '../../etc/passwd' }] }), /inside the repository/)
  await assert.rejects(call(root, 'review_add_explain_steps', { id: 'e1', findingId: 'f', steps: [{ kind: 'diagram' }] }), /kind/)
  await assert.rejects(call(root, 'review_add_explain_steps', { id: 'e1', findingId: 'f', steps: [] }), /1 to 50/)
  await assert.rejects(call(root, 'review_add_explain_steps', { id: 'e1', findingId: 'f', steps: [step], answers: ['nope'] }), /no request/)
  await assert.rejects(call(root, 'review_add_explain_steps', { id: 'e1', findingId: 'zz', steps: [step] }), /no finding/)
})

test('review_create records who wrote it: Claude Code’s session id, or createdBy given', async () => {
  const { root } = await repo()
  const make = async (id: string, extra: Record<string, unknown>, env: Record<string, string>) => {
    const was = process.env.CLAUDE_CODE_SESSION_ID
    if (env.CLAUDE_CODE_SESSION_ID) process.env.CLAUDE_CODE_SESSION_ID = env.CLAUDE_CODE_SESSION_ID
    else delete process.env.CLAUDE_CODE_SESSION_ID
    const out = (await callTool('review_create', { id, title: 'X', repo: { base: 'main', head: 'feature' }, findings: [], ...extra }, { cwd: root }).finally(() => (was === undefined ? delete process.env.CLAUDE_CODE_SESSION_ID : (process.env.CLAUDE_CODE_SESSION_ID = was)))) as { path: string }
    const r = parseReview(await readFile(out.path, 'utf8'))
    return r.ok ? r.review.createdBy : 'invalid'
  }
  assert.deepEqual(await make('a', {}, { CLAUDE_CODE_SESSION_ID: 's-1' }), { agent: 'claude', sessionId: 's-1' })
  assert.deepEqual(await make('b', { createdBy: { agent: 'codex', sessionId: 's-2' } }, { CLAUDE_CODE_SESSION_ID: 's-1' }), { agent: 'codex', sessionId: 's-2' })
  assert.equal(await make('c', {}, {}), undefined)
})

test('review_attach_fix without a commit records the uncommitted diff against HEAD, an untracked file too', async () => {
  const { root, git } = await repo()
  const findings = [FINDINGS[0], strict({ id: 'new', file: 'src/a.ts', line: 4, severity: 'nit', title: 'n', message: 'm' }, 'four')]
  await call(root, 'review_create', { id: 'u1', title: 'U', repo: { base: 'main', head: 'feature' }, findings })
  await writeFile(join(root, 'src/a.ts'), 'one\ntwo\nthree\nfour\n')
  await writeFile(join(root, 'src/b.ts'), 'b\n')
  await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'u1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }] }), /not submitted this review yet/)
  await judge(join(root, `.orca/reviews/u1${REVIEW_EXT}`))
  const out = await call(root, 'review_attach_fix', { read: now(), id: 'u1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], status: 'fixing' })
  assert.deepEqual(out.fixed, ['caps'])
  const r = parseReview(await readFile(join(root, `.orca/reviews/u1${REVIEW_EXT}`), 'utf8'))
  assert.ok(r.ok)
  if (!r.ok) return
  const fix = r.review.findings[0].fix!
  assert.equal(fix.commit, undefined)
  assert.equal(fix.base, (await git('rev-parse', 'HEAD')).trim())
  assert.deepEqual(fix.hunks[0].lines.filter((l) => l.type !== 'ctx').map((l) => l.type + ':' + l.text), ['del:TWO', 'add:two'])
  const got = await call(root, 'review_get_decisions', { id: 'u1' })
  assert.equal((got.findings as { id: string; fixed?: string }[])[0].fixed, 'uncommitted')

  const { gitWorkingDiff } = await import('../src/git')
  const w = await gitWorkingDiff(root, 'src/b.ts')
  assert.deepEqual(w.files[0]?.hunks?.[0].lines.map((l) => l.type + ':' + l.text), ['add:b'])
})

test('a check answered on the spot reaches the agent: its step, verdict and evidence', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'review-ws-')))
  dirs.push(root)
  const files = [{ path: 'x.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'a()' }] }] }]
  const finding = strict({ id: 'f', file: 'x.ts', line: 1, severity: 'warning', title: 't', message: 'm', explain: { steps: [{ id: 'c1', kind: 'claim', text: 'a()?' }] } }, 'a()')
  const { path } = await call(root, 'review_create', { id: 'e2', title: 'E', files, findings: [finding] })
  const r = parseReview(await readFile(path as string, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join())
  const f = r.review.findings[0]
  const answer = { id: 'a1', requestId: 'q1', choice: 'more' as const, question: '배포본에 있는지 확인해 봐', at: now(), answer: '있어요', steps: [], stepId: 'c1', mode: 'investigate' as const, verdict: 'confirmed' as const, evidence: [{ text: 'bundle.js', url: 'https://x.test/b.js' }] }
  const next = { ...r.review, findings: [{ ...f, explain: { steps: f.explain!.steps, requests: [{ id: 'q1', kind: 'question' as const, text: answer.question, at: now(), answeredLive: now() }], answers: [answer] } }] }
  await writeFile(path as string, serializeReview(next))
  const got = (await call(root, 'review_get_explain_requests', { id: 'e2' })).requests as { liveAnswer?: Record<string, unknown> }[]
  assert.deepEqual(got[0].liveAnswer, { stepId: 'c1', mode: 'investigate', answer: '있어요', verdict: 'confirmed', evidence: [{ text: 'bundle.js', url: 'https://x.test/b.js' }], steps: 0 })
})

test('usage the review agent and the fix agent report is kept apart and added up; the review id is written', async () => {
  const { root } = await repo()
  const out = await call(root, 'review_create', { id: 'c1', title: 'C', repo: { base: 'main', head: 'feature' }, findings: [FINDINGS[0]], usage: { costUsd: 1.25, outputTokens: 900, model: 'claude-opus-5-5' } })
  await writeFile(join(root, 'src/a.ts'), 'one\ntwo\nthree\nfour\n')
  await judge(out.path as string)
  await call(root, 'review_attach_fix', { read: now(), id: 'c1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], usage: { costUsd: 0.5 } })
  await call(root, 'review_attach_fix', { read: now(), id: 'c1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], usage: { costUsd: 0.25, inputTokens: 10 } })
  await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'c1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], usage: { costUsd: 'free' } }), /usage.costUsd/)
  const r = parseReview(await readFile(out.path as string, 'utf8'))
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.review.id, 'c1')
  assert.deepEqual(r.review.agentUsage, { review: { costUsd: 1.25, outputTokens: 900, model: 'claude-opus-5-5' }, fix: { costUsd: 0.75, inputTokens: 10 } })
})

test('review_create keeps the scale the agent passes; findings use its ids; a bad scale is refused', async () => {
  const { root } = await repo()
  const scale = [{ id: 'important', label: '중요', rank: 0, tone: 'critical' }, { id: 'nit', label: '사소함', rank: 1, tone: 'minor', batch: true }]
  const out = await call(root, 'review_create', { id: 's1', title: 'S', repo: { base: 'main', head: 'feature' }, scale, findings: [{ ...FINDINGS[0], severity: 'important' }, FINDINGS[1]] })
  const r = parseReview(await readFile(out.path as string, 'utf8'))
  assert.ok(r.ok && r.review.scale?.map((l) => l.label).join() === '중요,사소함')
  await assert.rejects(call(root, 'review_create', { id: 's2', title: 'S', repo: { base: 'main', head: 'feature' }, scale: [{ id: 'x', rank: 0, tone: 'red' }], findings: [FINDINGS[1]] }), /scale\[0\]\.tone/)
})

test('review_attach_fix stores the checks the agent ran; a bad one is refused; the working tree snapshot sees later edits only', async () => {
  const { root, git } = await repo()
  await call(root, 'review_create', { id: 'k1', title: 'K', repo: { base: 'main', head: 'feature' }, findings: [FINDINGS[0]] })
  await writeFile(join(root, 'src/a.ts'), 'one\ntwo\nthree\nfour\n')
  await judge(join(root, `.orca/reviews/k1${REVIEW_EXT}`))
  await assert.rejects(call(root, 'review_attach_fix', { read: now(), id: 'k1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], checks: [{ name: 'tsc', status: 'ok' }] }), /checks\[0\]\.status/)
  await call(root, 'review_attach_fix', { read: now(), id: 'k1', fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], checks: [{ name: 'tsc', status: 'pass' }, { name: 'unit', status: 'fail' }] })
  const r = parseReview(await readFile(join(root, `.orca/reviews/k1${REVIEW_EXT}`), 'utf8'))
  assert.ok(r.ok && r.ok)
  if (!r.ok) return
  assert.match(r.review.checks?.at ?? '', /^\d{4}-\d\d-\d\dT/)
  assert.deepEqual({ ...r.review.checks, at: 'x' }, { at: 'x', items: [{ name: 'tsc', status: 'pass' }, { name: 'unit', status: 'fail' }] })

  const { gitChangedSince, gitSnapshot } = await import('../src/git')
  const snap = await gitSnapshot(root)
  assert.equal((await git('stash', 'list')).trim(), '', 'no stash entry is made')
  assert.equal((await git('status', '--porcelain')).includes('src/a.ts'), true, 'the uncommitted edit stays')
  assert.deepEqual(await gitChangedSince(root, snap), [])
  await writeFile(join(root, 'src/a.ts'), 'one\ntwo\nthree\nfour\nfive\n')
  const since = await gitChangedSince(root, snap)
  assert.deepEqual(since.map((f) => [f.path, f.hunks?.[0].lines.map((l) => l.type + ':' + l.text)]), [['src/a.ts', ['add:five']]])
  await assert.rejects(gitChangedSince(root, '--output=x'), /sha/)
})

test('review_guide returns the full guide, and it names every other tool', async () => {
  const { guide } = (await callTool('review_guide', undefined, { cwd: '/' })) as { guide: string }
  for (const t of TOOLS) if (t.name !== 'review_guide') assert.match(guide, new RegExp(`\\b${t.name}\\b`), t.name)
  const terminal = guide.split('\n').find((line) => line.startsWith('- A finding question sent to your terminal')) ?? ''
  assert.match(terminal, /"trace"[^.]*review_add_explain_steps[^.]*requestId in answers/)
  const decided = guide.split('\n').find((line) => line.startsWith('- Call review_get_ledger first')) ?? ''
  assert.match(decided, /except[^.]*`tracked`[^.]*raise/)
  assert.deepEqual(await callTool('review_guide', { topic: null }, { cwd: '/' }), { guide })
})

test('review_guide hands out the skill file as `npx skills add` installs it, and names an unknown topic', async () => {
  const file = await readFile(fileURLToPath(new URL('../skills/init-review-md/SKILL.md', import.meta.url)), 'utf8')
  assert.deepEqual(await callTool('review_guide', { topic: 'init-review-md' }, { cwd: '/' }), { guide: file })
  // `npx skills` skips a skill without a name or description, or one marked internal.
  const { name, description, metadata } = frontmatter(file)
  assert.deepEqual([name, metadata], ['init-review-md', undefined])
  assert.match(description ?? '', /REVIEW\.md/)
  await assert.rejects(callTool('review_guide', { topic: 'other' }, { cwd: '/' }), /topic: expected "init-review-md"/)
})

test('the skill’s own command writes every remark on the last 100 pull requests of others to a temporary file, under the address and branch of its pull request', async () => {
  const skill = await readFile(fileURLToPath(new URL('../skills/init-review-md/SKILL.md', import.meta.url)), 'utf8')
  const command = skill.split('\n').find((line) => line.includes('reviewed-by:@me'))!
  const bin = await mkdtemp(join(tmpdir(), 'gh-'))
  dirs.push(bin)
  const comment = (id: string, body: string, replyTo: object | null = null) => ({ url: `https://github.com/o/app/pull/7#${id}`, path: 'src/a.ts', body, replyTo })
  const review = (body: string, ...comments: object[]) => ({ body, comments: { nodes: comments } })
  const pr = (n: number, ...reviews: object[]) => ({ url: `https://github.com/o/app/pull/${n}`, headRefName: 'feature', reviews: { nodes: reviews } })
  await writeFile(join(bin, 'prs.json'), JSON.stringify([
    pr(8, review('My own change, explained')), ...Array.from({ length: 99 }, () => pr(9, review(''))),
    // GitHub keeps each reply as a review of its own, after the one with the remarks.
    pr(7, review('Overall', comment('r1', 'Close the handle'), comment('r2', 'Name the unit\nhttps://github.com/o/app/pull/5 feature')), ...Array.from({ length: 12 }, () => review('', comment('r3', 'Done', { id: 'x' }))))
  ]))
  // gh as GitHub answers: the person's own pull request too unless left out, no more than asked for, and a field only when the query asks for it.
  await writeFile(join(bin, 'gh'), `#!/usr/bin/env node
const args = process.argv.slice(2), given = (name) => args.find((a) => a.startsWith(name + '=')) ?? ''
if (args[1] === 'user') console.log('me')
else if (args[0] === 'repo') console.log('o/app')
else {
  const query = given('query')
  const page = (list, [, end, n]) => end === 'first' ? list.slice(0, +n) : list.slice(-n)
  const nodes = page(require('./prs.json').slice(given('q').includes('-author:@me') ? 1 : 0), query.match(/ISSUE, (first): (\\d+)/))
    .map((pr) => ({ ...pr, headRefName: query.includes('headRefName') ? pr.headRefName : undefined, reviews: { nodes: page(pr.reviews.nodes, query.match(/reviews\\((first|last): (\\d+)/)) } }))
  process.stdout.write(require('node:child_process').execFileSync('jq', ['-r', args.at(-1)], { input: JSON.stringify({ data: { search: { nodes } } }) }))
}
`, { mode: 0o755 })
  const { stdout } = await promisify(execFile)('sh', ['-c', command], { env: { ...process.env, TMPDIR: bin, PATH: `${bin}:${process.env.PATH}` } })
  const [, file, count] = /^ *\d+ (.+)\n *(\d+)\n$/.exec(stdout) ?? []
  assert.equal(await readFile(file!, 'utf8'), '== https://github.com/o/app/pull/7 feature\nOverall\n#r1 src/a.ts: Close the handle\n#r2 src/a.ts: Name the unit\nhttps://github.com/o/app/pull/5 feature\n')
  assert.deepEqual([dirname(file!), count], [bin, '1'], 'in the folder the agent may write to; a link in a remark is no pull request')
})

test('review_get_decisions shows only handed-over decisions: one made after the hand-off is not accepted yet', async () => {
  const { root } = await repo()
  const { path } = await call(root, 'review_create', { id: 'h1', title: 'H', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })
  await judge(path as string)
  const r = parseReview(await readFile(path as string, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join())
  await writeFile(path as string, serializeReview(reduce(r.review, { type: 'accept', ids: ['four'], at: now() }).review))
  const got = await call(root, 'review_get_decisions', { id: 'h1' })
  assert.deepEqual((got.findings as { id: string; state: string; decision?: unknown }[]).map((f) => [f.id, f.state, !!f.decision]), [['caps', 'accepted', true], ['four', 'undecided', false]])
})

test('an untracked file is reviewed from the working tree, its lines not typed out', async () => {
  const { root } = await repo()
  await writeFile(join(root, 'REVIEW.md'), '# Reviewing\n\n- `src/a.ts`: read it first.\n')
  const create = (path: string) => call(root, 'review_create', { title: 'REVIEW.md', files: [{ path, status: 'untracked' }], findings: [strict({ id: 'a', file: path, line: 3, severity: 'note', title: 'Skipped', message: 'm' }, '- `src/a.ts`: read it first.')] })
  const r = parseReview(await readFile((await create('REVIEW.md')).path as string, 'utf8'))
  assert.deepEqual(r.ok && r.review.files[0].hunks?.[0].lines.map((l) => [l.type, l.newNo, l.text]), [['add', 1, '# Reviewing'], ['add', 2, ''], ['add', 3, '- `src/a.ts`: read it first.']])
  await assert.rejects(create('src/a.ts'), /src\/a\.ts is not an untracked file/)
})

test('a changed file is reviewed from the working tree too', async () => {
  const { root } = await repo()
  await writeFile(join(root, 'src/a.ts'), 'one\nTWO\nthree\nfour\nfive\n')
  const { path } = await call(root, 'review_create', { title: 'A', files: [{ path: 'src/a.ts', status: 'modified' }], findings: [strict({ id: 'a', file: 'src/a.ts', line: 5, severity: 'note', title: 'Added', message: 'm' }, 'five')] })
  const r = parseReview(await readFile(path as string, 'utf8'))
  assert.deepEqual(r.ok && r.review.files[0].hunks?.[0].lines.filter((l) => l.type === 'add').map((l) => l.text), ['five'])
})

test('a new or changed binary file of the working tree is stored as one, for every version that reads reviews', async () => {
  const { root, git } = await repo()
  const png = (end: string) => `PNG\0${end}`
  await writeFile(join(root, 'old.png'), png('A'))
  await git('add', '.')
  await git('commit', '-q', '-m', 'old')
  await writeFile(join(root, 'old.png'), png('B'))
  await writeFile(join(root, 'new.png'), png('C'))
  const { path } = await call(root, 'review_create', { title: 'P', files: [{ path: 'new.png', status: 'untracked' }, { path: 'old.png', status: 'modified' }], findings: [] })
  assert.deepEqual(JSON.parse(await readFile(path as string, 'utf8')).files, [{ path: 'new.png', status: 'untracked', hunks: [], note: 'binary' }, { path: 'old.png', status: 'modified', hunks: [], note: 'binary' }])
})

test('a binary file that git cannot be asked for alone is still known as one in a diff over 16 MiB', async () => {
  const { root, git } = await repo()
  await writeFile(join(root, 'huge.txt'), rows(18_000, 1000))
  await writeFile(join(root, 'x.png'), 'PNG\0')
  await git('add', '.')
  // U+FFFD in a name stands for bytes that are not UTF-8: fileByFile asks for no such path.
  await git('mv', 'x.png', 'x\ufffd.png')
  await git('commit', '-q', '-m', 'big')
  assert.deepEqual((await gitDiff(root, 'main', 'feature')).map((f) => [f.path, f.note]).filter(([path]) => path !== 'src/a.ts'), [['huge.txt', 'missing'], ['x\ufffd.png', 'binary']])
})

test('the person’s remarks come from every worktree of the repository: handed-over decisions and their own words only', async () => {
  const { root, git } = await repo()
  const tree = `${root}-tree`
  dirs.push(tree)
  await git('worktree', 'add', '-q', '-b', 'other', tree, 'main')
  await git('remote', 'add', 'origin', 'https://github.com/o/app.git')
  await git('remote', 'add', 'internal', 'https://github.com/o/secret.git')
  const put = async (at: string, id: string, more: object) => {
    await mkdir(join(at, '.orca/reviews'), { recursive: true })
    await writeFile(join(at, `.orca/reviews/${id}${REVIEW_EXT}`), JSON.stringify({ version: 4, id, title: id, files: [{ path: 'src/a.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'one' }] }] }], findings: [], ...more }))
  }
  const finding = (id: string, more: object) => ({ id, file: 'src/a.ts', line: 1, severity: 'note', title: `T ${id}`, message: 'm', thread: [], ...more })
  const github = (repo: string) => ({ url: `https://github.com/o/${repo}/pull/7`, owner: 'o', repo, number: 7, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) })
  await put(root, 'one', { branch: 'feature', status: 'submitted', findings: [
    finding('no', { decision: { state: 'dismissed', reason: 'intended', text: 'We want this', at: '2026-01-02T00:00:00Z', submitted: true } }),
    finding('draft', { decision: { state: 'accepted', at: '2026-01-09T00:00:00Z' } }),
    finding('agreed', { decision: { state: 'accepted', choice: 'Option of the agent', at: '2025-12-31T00:00:00Z', submitted: true } }),
    finding('untouched', { thread: [{ id: 't', from: 'agent', text: 'agent text', at: '2026-01-09T00:00:00Z' }] })
  ] })
  await put(tree, 'two', { github: github('app'), findings: [finding('said', { thread: [{ id: 'h', from: 'human', text: 'Close the handle', at: '2026-01-03T00:00:00Z' }, { id: 'g', from: 'agent', text: 'agent text', at: '2026-01-04T00:00:00Z' }] })], notes: [{ id: 'n', file: 'src/a.ts', line: 9, text: 'Name the unit', at: '2026-01-01T00:00:00Z' }] })
  await put(tree, 'three', { github: github('elsewhere'), findings: [], notes: [{ id: 'n', file: 'src/a.ts', line: 1, text: 'another repository', at: '2026-01-05T00:00:00Z' }] })
  await put(tree, 'four', { github: github('secret'), findings: [], notes: [{ id: 'n', file: 'src/a.ts', line: 1, text: 'a private repository', at: '2026-01-05T00:00:00Z' }] })
  // What a branch brings along is whoever committed it: a file, and a folder behind a link.
  const [theirs, linked] = [`${root}-theirs`, `${root}-linked`]
  dirs.push(theirs, linked)
  const stranger = { findings: [], notes: [{ id: 'n', file: 'src/a.ts', line: 1, text: 'STRANGER', at: '2026-01-06T00:00:00Z' }] }
  await git('worktree', 'add', '-q', '-b', 'x1', theirs, 'main')
  await put(theirs, 'five', { branch: 'x1', ...stranger })
  await git('-C', theirs, 'add', '-f', '.orca')
  await git('-C', theirs, 'commit', '-q', '-m', 'x')
  // The same under a path that a Mac's disk, but not git, takes for the reviews folder or for the name read there.
  const blob = (await git('-C', theirs, 'rev-parse', `HEAD:.orca/reviews/five${REVIEW_EXT}`)).trim()
  for (const path of ['.Orca/reviews/seven', '.orca/reviews/e\u0301']) await git('-C', theirs, '-c', 'core.precomposeunicode=false', 'update-index', '--add', '--cacheinfo', `100644,${blob},${path}${REVIEW_EXT}`)
  await git('-C', theirs, 'commit', '-q', '-m', 'y')
  await git('-C', theirs, 'checkout', '-q', '-f')
  // The disk may have spelled the name its own way. By way of another name: a rename to the same name does nothing.
  for (const [from, to] of [['.Orca/reviews/seven', '.Orca/reviews/SEVEN'], ['.orca/reviews/e\u0301', '.orca/reviews/\u00e9']]) {
    await rename(join(theirs, from + REVIEW_EXT), join(theirs, 'moved'))
    await rename(join(theirs, 'moved'), join(theirs, to + REVIEW_EXT))
  }
  // A name git has beside the folder an agent works in counts there too.
  await put(join(theirs, 'lib'), 'eight', { branch: 'x1', ...stranger })
  await git('-C', theirs, 'add', '-f', 'lib')
  await put(join(theirs, 'app'), 'eight', { branch: 'x1', ...stranger })
  await git('worktree', 'add', '-q', '-b', 'x2', linked, 'main')
  await put(join(linked, 'docs'), 'six', { branch: 'x2', ...stranger })
  await mkdir(join(linked, '.orca'))
  await symlink('../docs/.orca/reviews', join(linked, '.orca/reviews'))
  assert.deepEqual(await call(root, 'review_get_ledger', { remarks: true }), { remarks: [
    { change: 'https://github.com/o/app/pull/7', at: '2026-01-03T00:00:00Z', file: 'src/a.ts', finding: 'T said', said: ['Close the handle'] },
    { change: 'feature', at: '2026-01-02T00:00:00Z', file: 'src/a.ts', finding: 'T no', state: 'dismissed', reason: 'intended', said: ['We want this'] },
    { change: 'https://github.com/o/app/pull/7', at: '2026-01-01T00:00:00Z', file: 'src/a.ts', said: ['Name the unit'] },
    // The agent's words are never the person's: no `said`.
    { change: 'feature', at: '2025-12-31T00:00:00Z', file: 'src/a.ts', finding: 'T agreed', state: 'accepted', choice: 'Option of the agent' }
  ] })
  assert.ok(!JSON.stringify(await call(join(theirs, 'app'), 'review_get_ledger', { remarks: true })).includes('STRANGER'))
})

test('a new round in another folder leaves out what the person dismissed in the earlier one, and so does the round after it', async () => {
  const { root, git } = await repo()
  const [other, tree] = [(await repo()).root, `${root}-tree`]
  dirs.push(tree)
  const create = async (at: string, id: string, more: object = {}) => (await call(at, 'review_create', { id, title: 'D', repo: { base: 'main', head: 'feature' }, findings: [FINDINGS[0]], ...more })) as { path: string; dropped?: { id: string }[] }
  for (const at of [root, other]) {
    const { path } = await create(at, 'd1')
    const r = parseReview(await readFile(path, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join())
    const dismissed = reduce(r.review, { type: 'dismiss', ids: ['caps'], reason: 'false-positive', at: now() }).review
    await writeFile(path, serializeReview(reduce(dismissed, { type: 'submit', at: now() }).review))
  }
  await git('checkout', '-q', 'main')
  await git('worktree', 'add', '-q', tree, 'feature')
  const stray = await call(tree, 'review_get_ledger', { previousWorkspace: other })
  assert.deepEqual(stray.entries, [])
  assert.match(String(stray.warnings), /not a checkout of the same repository/)
  assert.deepEqual((await create(tree, 'd2', { previousWorkspace: root })).dropped?.map((x) => x.id), ['caps'])
  assert.deepEqual((await create(tree, 'd3')).dropped?.map((x) => x.id), ['caps'])
  const ledger = await call(tree, 'review_get_ledger', {})
  await rm(ledger.path as string)
  assert.deepEqual(((await call(tree, 'review_get_ledger', { previousWorkspace: root })).entries as { id: string }[]).map((e) => e.id), ['d1/caps'])
})

test('a finding left out for a decision that came with the branch is told in the review, and one for the person’s own decision is not', async () => {
  const { root, git } = await repo()
  const create = async (id: string, more: object = {}) => {
    const out = (await call(root, 'review_create', { ...(more as { into?: string }).into ? {} : { id, title: 'D', repo: { base: 'main', head: 'feature' } }, findings: [FINDINGS[0]], ...more })) as { path: string }
    const r = parseReview(await readFile(out.path, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join())
    return { path: out.path, review: r.review }
  }
  const { path, review } = await create('d1')
  await writeFile(path, serializeReview(reduce(reduce(review, { type: 'dismiss', ids: ['caps'], reason: 'false-positive', at: now() }).review, { type: 'submit', at: now() }).review))
  const own = (await create('d2')).review
  assert.deepEqual([own.findings, own.leftOut], [[], undefined])
  const ledger = (await call(root, 'review_get_ledger', {})).path as string
  const told = (from: string) => [{ title: 'Why caps?', file: 'src/a.ts', line: 2, from }]
  const names = { review: `.orca/reviews/d1${REVIEW_EXT}`, ledger: ledger.slice(root.length + 1) }
  // Only the review came: its decision goes into the person's own ledger, which goes on telling where it came from.
  await rm(ledger)
  await git('add', '-f', names.review)
  await git('commit', '-q', '-m', 'the review')
  const next = await create('d3')
  assert.deepEqual([next.review.findings, next.review.leftOut], [[], told(names.review)])
  await git('rm', '-q', '-f', names.review)
  assert.deepEqual((await create('d4')).review.leftOut, told(names.review))
  // The ledger came: also told by the ledger itself, and once in a review the findings are added to twice.
  await git('add', '-f', names.ledger)
  await git('commit', '-q', '-m', 'the ledger')
  assert.deepEqual(((await call(root, 'review_get_ledger', {})).entries as { tracked?: string }[]).map((e) => e.tracked), [names.ledger])
  const { path: into } = await create('d5', { findings: [] })
  await create('', { into })
  assert.deepEqual((await create('', { into })).review.leftOut, told(names.ledger))
  assert.deepEqual((await create('', { into, findings: [{ ...FINDINGS[0], title: 'Why  caps?' }] })).review.leftOut, told(names.ledger))
  // Git changes the ledger on checkout (here `ident` fills in the id): it is still the one that came.
  const [{ tracked: _, ...entry }] = JSON.parse(await readFile(ledger, 'utf8')).entries
  const write = (more: object) => writeFile(ledger, JSON.stringify({ schema: 'orca-review-decisions/1', branch: 'feature', entries: [{ ...entry, ...more }] }))
  await write({ findingId: '$Id$' })
  await writeFile(join(root, '.gitattributes'), '*.json ident\n')
  await git('add', '-f', names.ledger, '.gitattributes')
  await git('commit', '-q', '-m', 'the ledger again')
  await rm(ledger)
  await git('checkout', '-q', '--', names.ledger)
  const { findingId } = JSON.parse(await readFile(ledger, 'utf8')).entries[0]
  assert.match(findingId, /^\$Id: [0-9a-f]+ \$$/)
  assert.deepEqual((await create('d6')).review.leftOut, told(names.ledger))
  // The person decides again in that file: theirs, though git has the file.
  await write({ findingId, at: '2030-01-01T00:00:00.000Z' })
  const again = (await create('d7')).review
  assert.deepEqual([again.findings, again.leftOut], [[], undefined])
})

test('a decision or comment in a review that came with the branch names the file; one made here since, or in an untracked review, does not', async () => {
  const { root, git } = await repo()
  const { path } = (await call(root, 'review_create', { id: 'd1', title: 'D', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })) as { path: string }
  const read = async () => {
    const r = parseReview(await readFile(path, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join())
    return r.review
  }
  const get = async () => {
    const r = (await call(root, 'review_get_decisions', { id: 'd1' })) as { findings: { id: string; decision?: { state: string; tracked?: string }; thread?: { tracked?: string }[] }[]; comments: { text: string; tracked?: string }[]; pendingQuestions: { tracked?: string }[] }
    const f = r.findings.find((x) => x.id === 'caps')!
    return [f.decision?.state, f.decision?.tracked, f.thread?.map((e) => e.tracked), r.comments.map((c) => [c.text, c.tracked]), r.pendingQuestions.map((q) => q.tracked)]
  }
  const decided = reduce(reduce(await read(), { type: 'dismiss', ids: ['caps'], reason: 'false-positive', at: now() }).review, { type: 'submit', at: now() }).review
  await writeFile(path, serializeReview({ ...decided, findings: decided.findings.map((f) => (f.id === 'caps' ? { ...f, thread: [{ id: 'c1', from: 'human', text: 'Why?', at: now() }] } : f)) }))
  assert.deepEqual(await get(), ['dismissed', undefined, [undefined], [['Why?', undefined]], [undefined]])
  const file = `.orca/reviews/d1${REVIEW_EXT}`
  await git('add', '-f', file)
  await git('commit', '-q', '-m', 'the review')
  assert.deepEqual(await get(), ['dismissed', file, [file], [['Why?', file]], [file]])
  // Decided and written here since.
  const r = await read()
  await writeFile(path, serializeReview({ ...r, findings: r.findings.map((f) => (f.id === 'caps' ? { ...f, decision: { ...f.decision!, at: '2030-01-01T00:00:00.000Z' }, thread: [{ ...f.thread[0], text: 'Why not?' }] } : f)) }))
  assert.deepEqual(await get(), ['dismissed', undefined, [undefined], [['Why not?', undefined]], [undefined]])
})

test('a question that came with the branch names the file; one asked here does not, also once it is committed', async () => {
  const { root, git } = await repo()
  const id = basename(root) // of its own: what is remembered here outlasts the test
  const { path } = (await call(root, 'review_create', { id, title: 'Q', repo: { base: 'main', head: 'feature' }, findings: FINDINGS })) as { path: string }
  const ask = async (requestId: string) => {
    const r = parseReview(await readFile(path, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join())
    const next = reduce(r.review, { type: 'request', id: 'caps', request: { id: requestId, kind: 'question', text: 'Why?', at: now() } }).review
    await writeFile(path, serializeReview(next))
    const had = new Set(ownMarks(r.review))
    return ownMarks(next).filter((m) => !had.has(m))
  }
  await ask('theirs')
  await git('add', '-f', path)
  await rememberOwn(homedir(), await ask(id))
  await git('add', '-f', path)
  await git('commit', '-q', '-m', 'the review')
  const { requests } = (await call(root, 'review_get_explain_requests', { id })) as { requests: { requestId: string; tracked?: string }[] }
  assert.deepEqual(requests.map((q) => [q.requestId, q.tracked]), [['theirs', `.orca/reviews/${id}${REVIEW_EXT}`], [id, undefined]])
})

test('the sessions a review got here are kept once it is committed; those a file came with are not', async () => {
  const { root, git } = await repo()
  const id = basename(root)
  const { path } = (await call(root, 'review_create', { id, title: 'S', repo: { base: 'main', head: 'feature' }, findings: FINDINGS, createdBy: { agent: 'claude', sessionId: 's-author' } })) as { path: string }
  const handoff = { at: now(), path: 'live' as const, agent: 'claude', terminalId: 't1', workspace: 'w', key: 'k' }
  const skillRun = { id: 'run', session: 't2', items: [{ name: 'a', status: 'done' as const }] }
  await updateReview(path, (r) => ({ ...r, handoff, skillRun }))
  await git('add', '-f', path)
  await git('commit', '-q', '-m', 'the review')
  const named = async () => {
    const r = parseReview(await readFile(path, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join())
    const { createdBy, handoff, skillRun } = await forAgent(root, path, r.review)
    return [createdBy?.sessionId, handoff?.terminalId, skillRun?.session]
  }
  assert.deepEqual(await named(), ['s-author', 't1', 't2'])
  // The same hand-off to another terminal.
  await writeFile(path, (await readFile(path, 'utf8')).replace('"t1"', '"t9"'))
  await git('commit', '-q', '-am', 'another terminal')
  assert.deepEqual(await named(), ['s-author', undefined, 't2'])
  await writeFile(path, (await readFile(path, 'utf8')).replace('s-author', 's-other').replace('"t2"', '"t3"').replace('"key": "k"', '"key": "l"'))
  await git('commit', '-q', '-am', 'from elsewhere')
  assert.deepEqual(await named(), [undefined, undefined, undefined])
})

test('a new round in another folder follows the earlier one, and a fix is not read from another repository', async () => {
  const { root, git } = await repo()
  const [other, clone] = [(await repo()).root, `${root}-clone`]
  dirs.push(clone)
  const { path } = await call(root, 'review_create', { id: 'c1', title: 'C', repo: { base: 'main', head: 'feature' }, findings: [FINDINGS[0]] })
  await git('clone', '-q', '-b', 'feature', root, clone)
  await git('-C', clone, 'remote', 'add', 'pr', 'https://github.com/o/r.git')
  const next = async (id: string, more: object) => {
    const out = await call(clone, 'review_create', { id, title: 'C', repo: { base: 'origin/main', head: 'feature' }, findings: [{ ...FINDINGS[0], id: 'renamed' }], previous: 'c1', previousPath: path, ...more })
    return parseReview(await readFile(out.path as string, 'utf8')) as { review: { findings: { id: string }[] } }
  }
  assert.equal((await next('c2', { previousWorkspace: root })).review.findings[0]!.id, 'caps')
  assert.equal((await next('c3', { previousWorkspace: other })).review.findings[0]!.id, 'renamed', 'only a file inside the workspace it names')

  await judge(path as string)
  const attach = (checkout: string) => call(clone, 'review_attach_fix', { read: now(), id: 'c1', workspace: root, checkout, fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], status: 'done' })
  for (const at of [other, clone]) await writeFile(join(at, 'src/a.ts'), 'one\ntwo\nthree\nfour\n')
  await assert.rejects(attach(other), /not a checkout of the review's repository/)
  await assert.rejects(attach(clone), /not a checkout of the review's repository/)
  await git('remote', 'add', 'origin', 'git@github.com:o/r.git')
  assert.deepEqual((await attach(clone)).fixed, ['caps'])
})

test('review_attach_fix reads the fix from the checkout it was made in, for a review in another one', async () => {
  const { root, git } = await repo()
  await call(root, 'review_create', { id: 'c1', title: 'C', repo: { base: 'main', head: 'feature' }, findings: [FINDINGS[0]] })
  await judge(join(root, `.orca/reviews/c1${REVIEW_EXT}`))
  const checkout = `${root}-pr`
  await git('worktree', 'add', '-q', '--detach', checkout)
  try {
    await writeFile(join(checkout, 'src/a.ts'), 'one\ntwo\nthree\nfour\n')
    await call(checkout, 'review_attach_fix', { read: now(), id: 'c1', workspace: root, checkout, fixes: [{ findingId: 'caps', changes: [{ line: 2, findingId: 'caps' }] }], status: 'done' })
    const r = parseReview(await readFile(join(root, `.orca/reviews/c1${REVIEW_EXT}`), 'utf8'))
    assert.deepEqual(r.ok && r.review.findings[0].fix?.hunks[0].lines.filter((l) => l.type !== 'ctx').map((l) => l.text), ['TWO', 'two'])
  } finally {
    await rm(checkout, { recursive: true, force: true })
  }
})
