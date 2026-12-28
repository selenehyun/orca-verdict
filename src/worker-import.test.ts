// "Verdict: open latest review" picks up a self-review report (10_report.json) newer than every
// review: imported once, again as its own review when the report changed, then opened.
import { REVIEW_EXT } from './build.mjs'
import { mkdir, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { usedVerdictHost as mockHost, makeRepo, tagsOf } from './test-repo'
import { parseReview, serializeReview } from './format'
import * as main from './worker'

let worker: TestWorker | undefined
let cleanup: string | undefined
afterEach(async () => {
  await worker?.deactivate()
  if (cleanup) await rm(cleanup, { recursive: true, force: true })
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
    await rm(root, { recursive: true, force: true })
  }
})

test('an open review that came with the branch says how many decisions and comments came in it; a bare list of findings, an untracked file and what is decided here since say nothing', async () => {
  const at = '2026-12-20T10:00:00.000Z'
  const finding = { id: 'a', file: 'src/a.ts', line: 2, severity: 'note', title: 'Two', message: 'm', thread: [] as object[] }
  const decided = { ...finding, decision: { state: 'dismissed', reason: 'intended', at }, thread: [{ id: 'c1', from: 'human', text: 'Why?', at }] }
  for (const [tracked, git_, disk, came] of [
    [true, decided, decided, { decisions: 1, comments: 1 }],
    [true, finding, finding, undefined],
    [false, decided, decided, undefined],
    [true, finding, decided, undefined],
    [true, decided, { ...decided, decision: { ...decided.decision, at: '2026-12-21T10:00:00.000Z' } }, { decisions: 0, comments: 1 }]
  ] as const) {
    const { root, git } = await makeRepo()
    cleanup = root
    const file = join(root, '.orca', 'reviews', `r1${REVIEW_EXT}`)
    await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
    const write = async (f: object) => {
      const r = parseReview(JSON.stringify({ version: 4, id: 'r1', title: 'R', repo: { base: 'main', head: 'feature' }, files: [{ path: 'src/a.ts' }], findings: [f], notes: [] }))
      if (!r.ok) throw new Error(r.errors.join())
      await writeFile(file, serializeReview(r.review))
    }
    await write(git_)
    if (tracked) await git('add', '-f', file)
    await write(disk)
    const host = hostFor(root)
    worker = await mountWorker(main, { host })
    const tab = { id: 'r1', title: 'R', findingIds: ['a'], tags: await tagsOf(file) }
    assert.deepEqual(((await worker.request('review.bind', tab)) as { came?: object }).came, came)
    await worker.request('review.status', { text: '1/2', tone: 'neutral', locale: 'en', review: tab })
    assert.equal((host.callsOf('statusBar.update').at(-1) as { tooltip: string }).tooltip, !came ? '1/2' : `This review came with the branch: ${came.decisions ? '1 decision and 1 comment' : '1 comment'} in it. 1/2`)
    await worker.deactivate()
    await rm(root, { recursive: true, force: true })
  }
})
