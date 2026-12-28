import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { REVIEW_EXT } from './build.mjs'
import { notReview } from './format'
import { parseCommitTab } from './history-tab'
import { newestReviewFile } from './handoff'
import { syncedLedger } from './ledger-io'
import type { CommitTab } from './protocol'
import { cliGone, makeRepo, tagsOf, until, usedVerdictHost } from './test-repo'
import * as main from './worker'

let worker: TestWorker | undefined
const cleanup: string[] = []
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  await cliGone()
  for (const d of cleanup.splice(0)) await rm(d, { recursive: true, force: true })
})

const DAY = 24 * 3600_000
const OLD_ID = '11111111-1111-4111-8111-111111111111'
const NEW_ID = '22222222-2222-4222-8222-222222222222'
const text = (id: string, more: object = {}, lines: object = {}, row: object = {}) => JSON.stringify({
  verdict: 'line-history', id, at: 1, split: true, ...more,
  lines: { path: 'src/a.ts', line: 2, endLine: 2, ref: 'feature', ...lines },
  row: { sha: 'a'.repeat(40), path: 'src/a.ts', author: 'Ada', date: '2026-01-01T00:00:00Z', subject: 'change', ...row }
})

/** A review open in a workspace that is not the focused one. */
async function opened(files: (dir: string) => Record<string, string> = () => ({}), storage: (dir: string) => Record<string, never> = () => ({})) {
  const { root, git } = await makeRepo()
  const other = await realpath(await mkdtemp(join(tmpdir(), 'other-')))
  cleanup.push(root, other)
  const dir = join(root, '.orca', 'reviews')
  await mkdir(dir, { recursive: true })
  const sample = JSON.parse(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
  const review = join(dir, `mine${REVIEW_EXT}`)
  await writeFile(review, JSON.stringify({ ...sample, repo: { base: 'main', head: 'feature' } }))
  for (const [name, body] of Object.entries(files(dir))) await writeFile(join(dir, name), body)
  const host = usedVerdictHost({
    storage: storage(dir),
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-other', kind: 'folder', name: 'other', path: other, branch: null, hostId: 'local' }, { id: 'ws-repo', kind: 'worktree', name: 'repo', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-other', branch: '', displayName: 'other', terminals: [] },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true }
    }
  })
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: sample.title, findingIds: sample.findings.map((f: { id: string }) => f.id), tags: await tagsOf(review) }, { panel: 'review' })
  const sha = (await git('rev-parse', 'feature')).trim()
  const open = (lines: object = {}, row: object = {}) => worker!.request('history.open', {
    lines: { path: 'src/a.ts', line: 2, endLine: 2, ref: 'feature', ...lines }, split: true, row: { sha, path: 'src/a.ts', author: 'Ada', date: '2026-01-01T00:00:00Z', subject: 'change', ...row }
  } as never, { panel: 'review' })
  const tab = (body: string, panel = 'commit') => worker!.request('history.tab', { text: body }, { panel }) as Promise<CommitTab>
  const tabFiles = async () => (await readdir(dir)).filter((n) => n !== `mine${REVIEW_EXT}`).sort()
  return { root, git, dir, host, sha, open, tab, tabFiles, read: (name: string) => readFile(join(dir, name), 'utf8') }
}

test('a commit opens in the workspace of its review, and the same lines take the same tab again', async () => {
  const { root, git, dir, host, sha, open, tab, tabFiles, read } = await opened()
  await open()
  const name = `a.ts (line 2, commits)${REVIEW_EXT}`
  assert.deepEqual(await tabFiles(), [name])
  assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'ws-repo', path: join('.orca', 'reviews', name) }])
  const rights = async () => ((await stat(join(dir, name))).mode & 0o777).toString(8)
  assert.equal(await rights(), '600')
  const was = await read(name)
  const first = await tab(was)
  assert.deepEqual([first.row.sha, first.lines.line, first.split], [sha, 2, true])
  // It reads from the review's repository.
  const { rows } = await worker!.request('history.find', { id: 'h', ...first.lines } as never, { panel: 'commit' }) as { rows: { sha: string }[] }
  assert.equal(rows[0]?.sha, sha)

  const base = (await git('rev-parse', 'main')).trim()
  await open({}, { sha: base, subject: 'base' })
  assert.deepEqual(await tabFiles(), [name])
  // The tab may still have the text from before.
  const second = await tab(was)
  assert.deepEqual([second.id, second.row.sha, second.at > first.at], [first.id, base, true])
  assert.equal(await rights(), '600', 'written again')

  await open({ line: 1, endLine: 1 })
  assert.deepEqual(await tabFiles(), [`a.ts (line 1, commits)${REVIEW_EXT}`, name])
  // None of them is a review, nor one that cannot be read.
  assert.equal((await syncedLedger(root, 'feature')).unread, undefined)
  assert.equal((await newestReviewFile(root))?.file, join(dir, `mine${REVIEW_EXT}`))
})

test('a tab opens only what Verdict made, and says so when that is gone', async () => {
  const forged = text(OLD_ID)
  const { dir, open, tab, tabFiles, read } = await opened(() => ({ [`a.ts (line 2, commits)${REVIEW_EXT}`]: forged }))
  await assert.rejects(tab(forged), /history\.tabGone/)
  await assert.rejects(tab('{"verdict":"line-history"}'), /history\.tabGone/)
  // Its name was taken: the file that is there stays as it is.
  await open()
  const mine = `a.ts (line 2, commits) 2${REVIEW_EXT}`
  assert.deepEqual(await tabFiles(), [mine, `a.ts (line 2, commits)${REVIEW_EXT}`].sort())
  assert.equal(await read(`a.ts (line 2, commits)${REVIEW_EXT}`), forged)
  const was = await read(mine)
  await tab(was)
  await rm(join(dir, mine))
  await assert.rejects(tab(was), /history\.tabGone/)
})

test('files whose tabs were not shown for a month go, but never one Verdict did not write', async () => {
  const [old, taken, brought, recent] = ['old', 'taken', 'brought', 'recent'].map((n) => n + REVIEW_EXT) as [string, string, string, string]
  const [locked, other] = ['44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555']
  const { open, tabFiles, host, dir } = await opened(
    // `brought`: another tab's file, as a branch can carry one, where Verdict's own was.
    () => ({ [old]: text(OLD_ID), [taken]: '{"mine":true}', [brought]: text('66666666-6666-4666-8666-666666666666'), [recent]: text(NEW_ID) }),
    (dir) => ({ 'commit-tabs': {
      [locked]: { file: join(dir, 'locked', old), of: 'd', at: Date.now() - 31 * DAY },
      [OLD_ID]: { file: join(dir, old), of: 'a', at: Date.now() - 31 * DAY },
      '33333333-3333-4333-8333-333333333333': { file: join(dir, taken), of: 'b', at: Date.now() - 31 * DAY },
      [other]: { file: join(dir, brought), of: 'e', at: Date.now() - 31 * DAY },
      [NEW_ID]: { file: join(dir, recent), of: 'c', at: Date.now() - 29 * DAY }
    } }) as never
  )
  // One that cannot be deleted now keeps none of the others.
  await mkdir(join(dir, 'locked'))
  await writeFile(join(dir, 'locked', old), text(locked))
  await chmod(join(dir, 'locked'), 0o500)
  await open()
  const listed = () => Object.values(host.data().storage['commit-tabs'] as Record<string, { file: string }>).map((x) => x.file.split('/').at(-1)).sort()
  await until(() => !listed().includes(taken), 'the clean-up ends', 5000) // its list is saved last
  await worker!.deactivate()
  worker = undefined
  await chmod(join(dir, 'locked'), 0o700)
  assert.deepEqual(await tabFiles(), [`a.ts (line 2, commits)${REVIEW_EXT}`, brought, 'locked', recent, taken])
  assert.deepEqual(listed(), [`a.ts (line 2, commits)${REVIEW_EXT}`, old, recent])
})

test('a file of a commit tab may hold only what a request may', () => {
  assert.equal(parseCommitTab(text(OLD_ID))?.row.author, 'Ada')
  assert.equal(notReview(text(OLD_ID)), true)
  assert.equal(notReview('{"verdict":"line-history","findings":[]}'), false, 'a review may say so of itself')
  for (const bad of [
    text('../../x'), text(OLD_ID, { at: 'now' }), text(OLD_ID, { split: 1 }),
    text(OLD_ID, {}, { path: '../secret' }), text(OLD_ID, {}, { path: '/etc/passwd' }), text(OLD_ID, {}, { line: 3 }), text(OLD_ID, {}, { ref: '--output=x' }), text(OLD_ID, {}, { since: '-x' }), text(OLD_ID, {}, { github: { owner: '..', repo: 'a/b' } }),
    text(OLD_ID, {}, {}, { sha: 'HEAD' }), text(OLD_ID, {}, {}, { path: '../secret' }), text(OLD_ID, {}, {}, { date: 'soon' }), text(OLD_ID, {}, {}, { subject: 'x'.repeat(501) }), 'null', '{'
  ]) assert.equal(parseCommitTab(bad), undefined, bad.slice(0, 200))
})
