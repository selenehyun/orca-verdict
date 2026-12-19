// The focus moves away from the review (a bot chat, a folder without git) while its editor stays open,
// and "open latest" never ends without something on the status item.
import type { ReviewFile } from './format'
import { mkdir, mkdtemp, readFile, realpath, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { makeRepo, until } from './test-repo'
import * as main from './worker'
import { setLocale } from './i18n'

setLocale('ko')

let worker: TestWorker | undefined
const cleanup: string[] = []
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  for (const d of cleanup.splice(0)) await rm(d, { recursive: true, force: true })
})

type Ctx = { workspaceId?: string; branch: string; displayName: string; terminals: [] } | null
function hostOn(repo: string, bot: string, focus: { ctx: Ctx }, extra: Record<string, unknown> = {}) {
  return mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          { id: 'ws-repo', kind: 'worktree', name: 'feature', path: repo, branch: 'feature', hostId: 'local' },
          { id: 'ws-bot', kind: 'folder', name: '올치', path: bot, branch: null, hostId: 'local' }
        ],
        truncated: false
      },
      'workspace.readContext': () => focus.ctx,
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      ...extra
    }
  })
}
const inRepo: Ctx = { workspaceId: 'ws-repo', branch: 'feature', displayName: 'feature', terminals: [] }
const inBot: Ctx = { workspaceId: 'ws-bot', branch: '', displayName: '올치', terminals: [] }

async function setup() {
  const { root } = await makeRepo()
  const bot = await realpath(await mkdtemp(join(tmpdir(), 'bot-')))
  cleanup.push(root, bot)
  return { root, bot }
}

test('an open review keeps the workspace its file is in after the focus moves to a folder without git', async () => {
  const { root, bot } = await setup()
  const sample = JSON.parse(await readFile(fileURLToPath(new URL('../examples/sample.orcareview', import.meta.url)), 'utf8'))
  // Like examples/sample.orcareview: no repo.workspacePath, so only the file's place says where it belongs.
  await mkdir(join(root, 'examples'), { recursive: true })
  await writeFile(join(root, 'examples', 'sample.orcareview'), JSON.stringify({ ...sample, repo: { base: 'main', head: 'feature' } }))
  const focus = { ctx: inRepo }
  const host = hostOn(root, bot, focus)
  worker = await mountWorker(main, { host })
  const where = { title: sample.title, findingIds: sample.findings.map((f: { id: string }) => f.id) }
  // The editor binds once, while the repo still has the focus...
  const { workspacePath } = await worker.request('review.bind', where, { panel: 'review-tour' })
  assert.equal(workspacePath, root)
  // ...then the person opens a bot chat. Every request names the bound workspace, never the focus.
  focus.ctx = inBot
  const { snap } = await worker.request('delta.snap', { workspacePath })
  assert.deepEqual(await worker.request('delta.changes', { workspacePath, snap }), { files: [] })
  assert.deepEqual(((await worker.request('review.refreshDiff', { workspacePath, base: 'main', head: 'feature' })) as { files: ReviewFile[] }).files.map((f) => f.path), ['src/a.ts'])
  await worker.request('review.openFile', { workspacePath, path: 'src/a.ts' })
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-repo', path: 'src/a.ts' })
  // Binding again with the bot focused still finds the repo (the file's place), not the bot folder.
  assert.equal((await worker.request('review.bind', where, { panel: 'review-tour' })).workspacePath, root)
  // With the bot chat focused, the open review neither shows on the item nor pulls Orca back to its workspace.
  const opens = host.callsOf('workspace.open').length
  const items = host.callsOf('statusBar.update').length
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: { ...where, workspacePath } }, { panel: 'review-tour' })
  assert.equal(host.callsOf('statusBar.update').length, items)
  assert.match(String(await worker.command('review.openLatest')), /열 리뷰가 없어요/)
  assert.equal(host.callsOf('workspace.open').length, opens)
  // Back in the repo: the item goes back to the open review and its next finding.
  focus.ctx = inRepo
  assert.equal(await worker.command('review.openLatest'), `Showing ${join('examples', 'sample.orcareview')}`)
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: 'ws-repo' })
  assert.deepEqual(worker.refusals, [])
})

test('open latest with no workspace in focus says so on the status item', async () => {
  const { root, bot } = await setup()
  for (const ctx of [null, { workspaceId: 'gone', branch: '', displayName: 'nowhere', terminals: [] as [] }]) {
    const host = hostOn(root, bot, { ctx })
    worker = await mountWorker(main, { host })
    assert.match(String(await worker.command('review.openLatest')), /작업 공간을 먼저 고르세요/)
    assert.equal((host.callsOf('statusBar.update').at(-1) as { text: string }).text, '작업 공간을 먼저 고르세요')
    assert.deepEqual(host.callsOf('editor.open'), [])
    await worker.deactivate()
    worker = undefined
  }
})

test('a remote workspace is named as unsupported (status item and editor bind); a folder says what needs git', async () => {
  const { root, bot } = await setup()
  const far = { id: 'ws-far', kind: 'worktree', name: 'box-feature', path: '/home/me/repo', branch: 'feature', hostId: 'ssh:box' }
  const focus = { ctx: { workspaceId: 'ws-far', branch: 'feature', displayName: 'box-feature', terminals: [] as [] } as Ctx }
  const local = [
    { id: 'ws-repo', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' },
    { id: 'ws-bot', kind: 'folder', name: '올치', path: bot, branch: null, hostId: 'local' }
  ]
  const host = hostOn(root, bot, focus, { 'workspace.list': { workspaces: [...local, far], truncated: false } })
  worker = await mountWorker(main, { host })
  assert.match(String(await worker.command('review.openLatest')), /원격 워크스페이스는 아직 지원하지 않아요\. box-feature은\(는\) ssh:box에 있어요/)
  await assert.rejects(worker.request('review.bind', { title: 'x', findingIds: ['f1'], workspacePath: '/home/me/repo' }, { panel: 'p' }), /box-feature/)
  await assert.rejects(worker.request('delta.snap', { workspacePath: '/home/me/repo' }), /ssh:box/)
  // A local folder (a bot chat) with nothing to open: the tooltip says what needs git.
  focus.ctx = inBot
  assert.match(String(await worker.command('review.openLatest')), /git 워크트리가 아닌 폴더예요/)
  assert.deepEqual(host.callsOf('editor.open'), [])
})

test('a Markdown-only self-review goes to the agent once, shows progress, and opens the review it creates', async () => {
  const { root, bot } = await setup()
  const dir = join(root, '_workspace', 'code-review', 'pr-2042')
  await mkdir(dir, { recursive: true })
  for (const n of ['01_requirements.md', '06_verified_findings.md', '07_codex_review.md']) await writeFile(join(dir, n), '# x\n')
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(join(root, '.orca', 'reviews', 'older.orcareview'), '{}')
  const old = new Date(Date.now() - 60_000)
  await utimes(join(root, '.orca', 'reviews', 'older.orcareview'), old, old)
  const sent: { terminalId: string; text: string }[] = []
  const host = hostOn(root, bot, { ctx: inRepo }, {
    'agents.list': { agents: [{ terminalId: 't-1', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-1' }] },
    'terminal.sendText': (p: { terminalId: string; text: string }) => (sent.push(p), { accepted: true })
  })
  worker = await mountWorker(main, { host })
  const busy = /에이전트가 리뷰를 Verdict로 옮기는 중/
  assert.match(String(await worker.command('review.openLatest')), busy)
  // A second click while the agent works: the same notice, no second prompt.
  assert.match(String(await worker.command('review.openLatest')), busy)
  await until(() => sent.length > 0, 'the prompt reaches the agent')
  await new Promise((r) => setTimeout(r, 50)) // before a "nothing more" check: load can only make it pass wrongly
  assert.equal(sent.length, 1)
  assert.equal(sent[0].terminalId, 't-1')
  assert.match(sent[0].text, /06_verified_findings\.md/)
  const id = /id "([^"]+)"/.exec(sent[0].text)![1]
  assert.match(id, /^self-review-pr-2042-[0-9a-f]{12}$/)
  assert.equal((host.callsOf('statusBar.update').at(-1) as { text: string }).text, '에이전트가 리뷰를 Verdict로 옮기는 중')
  // The agent writes the review: it opens by itself.
  const rel = join('.orca', 'reviews', `${id}.orcareview`)
  await writeFile(join(root, rel), '{}')
  // Its turn ends: that status change opens the review at once (no 15 s fallback tick).
  await worker.emit('agent.status.changed', { workspaceId: 'ws-repo', workspaceListId: 'ws-repo', paneKey: 'p', terminalId: 't-1', state: 'done', receivedAt: Date.now() })
  // Well under the 15 s fallback tick: only the status event opens it this soon.
  await until(() => host.callsOf('editor.open').length > 0, 'the review opens on the status event', 5_000)
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-repo', path: rel })
  // Later clicks open that import; the agent is not asked again.
  assert.equal(await worker.command('review.openLatest'), `Opened ${rel}`)
  // The Markdown is touched again (same head): the import for that target and head is opened, no new prompt.
  const later = new Date(Date.now() + 5000)
  await utimes(join(dir, '06_verified_findings.md'), later, later)
  assert.equal(await worker.command('review.openLatest'), `Opened ${rel}`)
  assert.equal(sent.length, 1)
  assert.deepEqual(worker.refusals, [])
})

test('a review editor in another (hidden) workspace never wins over the focused workspace’s Markdown self-review', async () => {
  const { root, bot: other } = await setup()
  // B: a mounted review editor (a restored tab) keeps reporting its status.
  await mkdir(join(other, '.orca', 'reviews'), { recursive: true })
  const sample = JSON.parse(await readFile(fileURLToPath(new URL('../examples/sample.orcareview', import.meta.url)), 'utf8'))
  await writeFile(join(other, '.orca', 'reviews', 'scratch.orcareview'), JSON.stringify(sample))
  // A (focused): a fresh Markdown-only self-review, no reviews.
  const dir = join(root, '_workspace', 'code-review', 'pr-2042')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '06_verified_findings.md'), '# x\n')
  const sent: { terminalId: string; text: string }[] = []
  const host = hostOn(root, other, { ctx: inRepo }, {
    'agents.list': { agents: [{ terminalId: 't-a', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-a' }] },
    'terminal.sendText': (p: { terminalId: string; text: string }) => (sent.push(p), { accepted: true })
  })
  worker = await mountWorker(main, { host })
  const where = { title: sample.title, findingIds: sample.findings.map((f: { id: string }) => f.id), workspacePath: other }
  await worker.request('review.status', { text: '리뷰 · 판단 0/7', tone: 'warning', review: where }, { panel: 'review-tour' })
  // B's status does not reach the item while A has the focus.
  assert.deepEqual(host.callsOf('statusBar.update'), [])
  assert.match(String(await worker.command('review.openLatest')), /에이전트가 리뷰를 Verdict로 옮기는 중/)
  await until(() => sent.length > 0, 'the prompt reaches the agent')
  await new Promise((r) => setTimeout(r, 50)) // before a "nothing more" check: load can only make it pass wrongly
  assert.equal(sent.length, 1)
  assert.equal(sent[0].terminalId, 't-a')
  // Orca never went to B.
  assert.ok(host.callsOf('workspace.open').every((c) => (c as { workspaceId: string }).workspaceId !== 'ws-bot'))
  assert.deepEqual(host.callsOf('editor.open'), [])
  assert.deepEqual(worker.refusals, [])
})
