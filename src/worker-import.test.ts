// "Verdict: open latest review" picks up a self-review report (10_report.json) newer than every
// review: imported once, again as its own review when the report changed, then opened.
import { DATA_DIR, REVIEW_EXT } from './build.mjs'
import { access, mkdir, mkdtemp, readdir, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { type Action, newMarks, reduce } from './decisions'
import { ends, usedVerdictHost as mockHost, makeRepo, tagsOf, until } from './test-repo'
import { parseReview, serializeReview } from './format'
import * as main from './worker'

let worker: TestWorker | undefined
let cleanup: string | undefined
const env = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, PATH: process.env.PATH }
afterEach(async () => {
  await worker?.deactivate()
  for (const [name, value] of Object.entries(env)) value === undefined ? delete process.env[name] : (process.env[name] = value)
  // Retried: a bind does not wait for its line in .git/info/exclude, which can land while the folder is removed.
  if (cleanup) await rm(cleanup, { recursive: true, force: true, maxRetries: 5 })
})
const hostFor = (path: string) =>
  mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', displayName: 'feature', branch: 'feature', terminals: [] },
      'editor.open': { opened: true },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true }
    }
  })

test('open latest imports a newer self-review report once and opens it; a changed one becomes its own review, and a failed import is said', async () => {
  const { root, git } = await makeRepo()
  cleanup = root
  const reviews = join(root, '.orca', 'reviews')
  await mkdir(reviews, { recursive: true })
  await writeFile(join(reviews, `older${REVIEW_EXT}`), '{}')
  const head = (await git('rev-parse', 'feature')).trim()
  const report = join(root, '_workspace', 'code-review', 'feature', '10_report.json')
  await mkdir(join(root, '_workspace', 'code-review', 'feature_prev'), { recursive: true })
  await mkdir(join(root, '_workspace', 'code-review', 'feature'), { recursive: true })
  const item = { n: 1, section: 'fix', severity: 'yellow', title: 'TWO가 대문자로 나갑니다', isVerified: true, agreement: { codex: false, claudeCode: false, isFocusArea: false }, locations: [{ path: 'src/a.ts', line: 2 }], what: '무슨 일', fix: { text: '소문자로', edits: [] }, ids: [] }
  const write = (o: object) => writeFile(report, JSON.stringify({ schema: 'self-review-report/1', target: 'feature', root: 'r', base: 'main', head, summary: 's', items: [{ ...item, commentDraft: '소문자로 바꿔야 하지 않을까요?' }], ...o }))
  await write({})
  const later = new Date(Date.now() + 5000)
  await utimes(report, later, later)
  const host = hostFor(root)
  worker = await mountWorker(main, { host })
  const first = String(await worker.command('review.openLatest'))
  const rel = first.replace('Imported and opened ', '')
  assert.match(first, new RegExp(`^Imported and opened .*self-review-feature-[0-9a-z-]+-${head.slice(0, 12)}${REVIEW_EXT.replace('.', '\\.')}$`))
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-1', path: rel })
  const r = parseReview(await readFile(join(root, rel), 'utf8'))
  assert.ok(r.ok && r.review.findings[0].id === 'n1' && r.review.findings[0].suggestion === '소문자로')
  assert.equal(r.review.findings[0].commentDraft, '소문자로 바꿔야 하지 않을까요?')
  // The same report written later: the earlier import is opened, not duplicated.
  const touch = (s: number) => utimes(report, new Date(Date.now() + s * 1000), new Date(Date.now() + s * 1000))
  await touch(10)
  assert.equal(await worker.command('review.openLatest'), `Opened ${rel}`)
  const files = async () => (await readdir(reviews)).filter((n) => n.endsWith(REVIEW_EXT)).length
  assert.equal(await files(), 2)
  // Run again on the same head with another finding: its own review; the first one stays as it was.
  const before = await readFile(join(root, rel), 'utf8')
  await write({ items: [item, { ...item, n: 2, title: 'four', locations: [{ path: 'src/a.ts', line: 4 }] }] })
  await touch(20)
  const second = String(await worker.command('review.openLatest'))
  assert.match(second, /^Imported and opened /)
  assert.deepEqual([second === first, await files(), await readFile(join(root, rel), 'utf8') === before], [false, 3, true])
  // An import that fails is said on the status item; the next click opens the newest review instead.
  await write({ base: 'no-such-branch' })
  await touch(30)
  await worker.command('review.openLatest')
  assert.match((host.callsOf('statusBar.update').at(-1) as { text: string }).text, /셀프 리뷰를 가져오지 못했어요|Couldn't import the self-review/)
  assert.match(String(await worker.command('review.openLatest')), /^Opened /)
  // So is a report of another schema, and Markdown that cannot be read.
  const said = async () => {
    await worker!.command('review.openLatest')
    return (host.callsOf('statusBar.update').at(-1) as { text: string; tooltip: string })
  }
  await write({ schema: 'self-review-report/2' })
  await touch(40)
  assert.match((await said()).tooltip, /self-review-report\/2/)
  await mkdir(join(root, '_workspace', 'code-review', 'other', '01_a.md'), { recursive: true })
  await utimes(join(root, '_workspace', 'code-review', 'other', '01_a.md'), new Date(Date.now() + 50_000), new Date(Date.now() + 50_000))
  assert.match((await said()).tooltip, /EISDIR/)
  assert.match(String(await worker.command('review.openLatest')), /^Opened /, 'both were said')
  assert.deepEqual(worker.refusals, [])
})

test('a review imported from a report that came with the branch says so on the item, with its progress', async () => {
  for (const [tracked, said] of [[false, '1/2'], [true, 'The self-review pr-8 came with the branch. 1/2']] as const) {
    const { root, git } = await makeRepo()
    cleanup = root
    const dir = join(root, '_workspace', 'code-review', 'pr-8')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, '10_report.json'), JSON.stringify({ schema: 'self-review-report/1', target: 'pr-8', root: 'r', base: 'main', head: 'feature', summary: 's', items: [] }))
    if (tracked) await git('add', '_workspace')
    const host = hostFor(root)
    worker = await mountWorker(main, { host })
    await worker.request('review.status', { text: '', tone: 'neutral', locale: 'en' })
    const file = join(root, String(await worker.command('review.openLatest')).replace('Imported and opened ', ''))
    const r = parseReview(await readFile(file, 'utf8'))
    if (!r.ok) throw new Error(r.errors.join())
    const tab = { id: r.review.id, title: r.review.title, findingIds: [], tags: await tagsOf(file) }
    await worker.request('review.bind', tab)
    await worker.request('review.status', { text: '1/2', tone: 'neutral', review: tab })
    assert.equal((host.callsOf('statusBar.update').at(-1) as { tooltip: string }).tooltip, said)
    await worker.deactivate()
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
})

/** A repo with an empty home of its own, and the review `r1` in it. */
async function reviewed() {
  const { root, git } = await makeRepo()
  cleanup = root
  process.env.HOME = process.env.USERPROFILE = join(root, 'home')
  const file = join(root, '.orca', 'reviews', `r1${REVIEW_EXT}`)
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  const write = async (f: object, id = 'r1') => {
    const r = parseReview(JSON.stringify({ version: 4, id, title: 'R', repo: { base: 'main', head: 'feature' }, files: [{ path: 'src/a.ts' }, { path: 'src/b.ts' }], findings: [f], notes: [] }))
    if (!r.ok) throw new Error(r.errors.join())
    await writeFile(file, serializeReview(r.review))
    return r.review
  }
  const open = async () => {
    const host = hostFor(root)
    worker = await mountWorker(main, { host })
    const tab = { id: 'r1', title: 'R', findingIds: ['a'], tags: await tagsOf(file) }
    await worker.request('review.bind', tab)
    const came = async () => ((await worker!.request('review.came', {})) as { came?: object }).came
    return { host, tab, came, worker }
  }
  return { root, git, file, write, open }
}
const at = '2026-12-20T10:00:00.000Z'
const finding = { id: 'a', file: 'src/a.ts', line: 2, severity: 'note', title: 'Two', message: 'm', thread: [] as object[] }
const decided = { ...finding, decision: { state: 'dismissed', reason: 'intended', at }, thread: [{ id: 'c1', from: 'human', text: 'Why?', at }] }

test('an open review that came with the branch says how many decisions and comments came in it; a bare list of findings, an untracked file and what is decided here since say nothing', async () => {
  for (const [tracked, git_, disk, came] of [
    [true, decided, decided, { decisions: 1, comments: 1 }],
    [true, finding, finding, undefined],
    [false, decided, decided, undefined],
    [true, finding, decided, undefined],
    [true, decided, { ...decided, decision: { ...decided.decision, at: '2026-12-21T10:00:00.000Z' } }, { decisions: 0, comments: 1 }]
  ] as const) {
    const { root, git, file, write, open } = await reviewed()
    await write(git_)
    if (tracked) await git('add', '-f', file)
    await write(disk)
    const { host, tab, came: ask, worker } = await open()
    await worker.request('review.status', { text: '1/2', tone: 'neutral', locale: 'en', review: tab })
    assert.deepEqual(await ask(), came)
    const tooltip = !came ? '1/2' : `This review came with the branch: ${came.decisions ? '1 decision and 1 comment' : '1 comment'} in it. 1/2`
    await until(() => (host.callsOf('statusBar.update').at(-1) as { tooltip: string }).tooltip === tooltip, tooltip)
    await worker.deactivate()
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('what the person decided and wrote here stays theirs after git add and after a commit, and only for the finding as it was', async () => {
  const { root, git, file, write, open } = await reviewed()
  const edits = [{ path: 'src/a.ts', line: 2, before: 'TWO', after: 'two' }]
  const before = await write({ ...finding, edits })
  await git('add', '-f', file)
  await git('commit', '-q', '-m', 'the review')
  const { came, worker } = await open()
  const now = await write({ ...decided, edits })
  await worker.request('review.own', { marks: newMarks(before, now) })
  await git('add', '-f', file)
  assert.equal(await came(), undefined, 'added')
  await git('commit', '-q', '-m', 'decided')
  assert.equal(await came(), undefined, 'committed')
  const kept = await readdir(join(root, 'home', DATA_DIR, 'own'))
  assert.deepEqual([kept.length, kept.every((n) => /^[0-9a-f]{64}$/.test(n))], [2, true], 'hashes, no text')
  // The same decision under another finding came with the branch.
  for (const other of [{ title: 'Three' }, { file: 'src/b.ts' }, { edits: [{ ...edits[0], path: 'src/b.ts' }] }, { edits: [{ ...edits[0], before: 'if (ok)' }] }]) {
    await write({ ...decided, edits, ...other })
    await git('commit', '-q', '-am', 'another finding')
    assert.deepEqual(await came(), { decisions: 1, comments: 1 }, JSON.stringify(other))
  }
})

test('a decision that came with the branch is the person’s once they press the same one; what they did not press is not', async () => {
  for (const action of [{ type: 'accept', ids: ['a'], at }, { type: 'dismiss', ids: ['a'], reason: 'intended', at }, { type: 'choose', ids: ['a'], choice: 'Keep', at }] satisfies Action[]) {
    const { root, git, file, write, open } = await reviewed()
    const { decision } = reduce(await write({ ...decided, options: ['Keep', 'Drop'], decision: undefined }), action).review.findings[0]!
    const theirs = await write({ ...decided, options: ['Keep', 'Drop'], decision })
    await git('add', '-f', file)
    const { came, worker } = await open()
    assert.deepEqual(await came(), { decisions: 1, comments: 1 })
    const pressed = { ...action, at: '2026-12-21T10:00:00.000Z' }
    await worker.request('review.own', { marks: newMarks(theirs, reduce(theirs, pressed).review, pressed) })
    assert.deepEqual(await came(), { decisions: 0, comments: 1 }, action.type)
    await worker.deactivate()
    await rm(root, { recursive: true, force: true, maxRetries: 5 })
  }
})

test('a pull that brings decisions into an open tab is counted, also while git still writes; another review in the file is not', async () => {
  const { root, git, file, write, open } = await reviewed()
  await write(finding)
  await git('add', '-f', file)
  await git('commit', '-q', '-m', 'the review')
  const { came } = await open()
  assert.equal(await came(), undefined)
  await write(decided)
  await git('commit', '-q', '-am', 'their decisions')
  assert.deepEqual(await came(), { decisions: 1, comments: 1 })
  // git writes the files first: until its lock is gone, its index is the one of before.
  const index = join(root, '.git', 'index')
  await git('read-tree', `--index-output=${index}.next`, 'HEAD')
  await git('read-tree', 'HEAD~1')
  await rename(`${index}.next`, `${index}.lock`)
  const asked = came()
  await new Promise((ok) => setTimeout(ok, 500))
  await rename(`${index}.lock`, index)
  assert.deepEqual(await asked, { decisions: 1, comments: 1 })
  await write(finding, 'r2')
  await git('commit', '-q', '-am', 'the next review')
  assert.equal(await came(), undefined)
})

test('a tab is bound without waiting for git', async () => {
  if (process.platform === 'win32') return // the late git is a shell script
  const { root, write, open } = await reviewed()
  await write(finding)
  const bin = await mkdtemp(join(tmpdir(), 'late-git-')) // not in the checkout: a program there is never started
  const [go, waits] = [join(bin, 'go'), join(bin, 'waits')]
  // It gives up by itself after 25 s, later than `ends` does: one that still waits keeps the test run open.
  await writeFile(join(bin, 'git'), `#!/bin/sh\nn=0\nuntil [ -e '${go}' ]; do\n  : > '${waits}'\n  n=$((n + 1))\n  [ $n -gt 50 ] && exit 1\n  sleep 0.5\ndone\nPATH='${env.PATH}'\nexec git "$@"\n`, { mode: 0o755 })
  process.env.PATH = `${bin}:${env.PATH}`
  const { came } = await ends(open())
  await until(() => access(waits).then(() => true, () => false), 'git is asked', 5000)
  await writeFile(go, '')
  assert.equal(await came(), undefined)
  // What it was asked in the bind is still done; only then is `go` taken away.
  await until(async () => (await readFile(join(root, '.git', 'info', 'exclude'), 'utf8')).includes('.orca/reviews/'), 'the late git ends its work', 5000)
  await rm(bin, { recursive: true, force: true })
})
