// The focus moves away from the review (a bot chat, a folder without git) while its editor stays open,
// and "open latest" never ends without something on the status item.
import { REVIEW_EXT } from './build.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import type { ReviewFile } from './format'
import { mkdir, mkdtemp, readFile, realpath, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { makeRepo, until, tagsOf, usedVerdictHost } from './test-repo'
import { submissionKey } from './decisions'
import { mock } from 'node:test'
import * as main from './worker'
import { setLocale } from './i18n'

setLocale('ko')

let worker: TestWorker | undefined
const cleanup: string[] = []
const { PATH } = process.env
afterEach(async () => {
  mock.timers.reset()
  process.env.PATH = PATH
  await worker?.deactivate()
  worker = undefined
  for (const d of cleanup.splice(0)) await rm(d, { recursive: true, force: true, maxRetries: 5 })
})

type Ctx = { workspaceId?: string; branch: string; displayName: string; terminals: [] } | null
function hostOn(repo: string, bot: string, focus: { ctx: Ctx }, extra: Record<string, unknown> = {}, storage = {}) {
  return mockHost({
    storage: { 'welcome.seen': true, ...storage },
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
  const { root, git } = await makeRepo()
  const bot = await realpath(await mkdtemp(join(tmpdir(), 'bot-')))
  cleanup.push(root, bot)
  return { root, bot, git }
}

test('an open review keeps the workspace its file is in after the focus moves to a folder without git', async () => {
  const { root, bot } = await setup()
  const sample = JSON.parse(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
  // Like examples/sample review file: no repo.workspacePath, so only the file's place says where it belongs.
  await mkdir(join(root, 'examples'), { recursive: true })
  await writeFile(join(root, 'examples', `sample${REVIEW_EXT}`), JSON.stringify({ ...sample, repo: { base: 'main', head: 'feature' } }))
  const focus = { ctx: inRepo }
  const host = hostOn(root, bot, focus)
  worker = await mountWorker(main, { host })
  const where = { title: sample.title, findingIds: sample.findings.map((f: { id: string }) => f.id), tags: await tagsOf(join(root, 'examples', `sample${REVIEW_EXT}`)) }
  // The editor binds once, while the repo still has the focus...
  const { workspacePath } = await worker.request('review.bind', where, { panel: 'review-tour' })
  assert.equal(workspacePath, root)
  // ...then the person opens a bot chat. Every request names the bound workspace, never the focus.
  focus.ctx = inBot
  const tab = { panel: 'review-tour' }
  const { snap } = await worker.request('delta.snap', {}, tab)
  assert.deepEqual(await worker.request('delta.changes', { snap }, tab), { files: [] })
  assert.deepEqual(((await worker.request('review.refreshDiff', { base: 'main', head: 'feature' }, tab)) as { files: ReviewFile[] }).files.map((f) => f.path), ['src/a.ts'])
  await worker.request('review.openFile', { path: 'src/a.ts' }, tab)
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-repo', path: 'src/a.ts' })
  // Binding again with the bot focused still finds the repo (the file's place), not the bot folder.
  assert.equal((await worker.request('review.bind', where, { panel: 'review-tour' })).workspacePath, root)
  // With the bot chat focused, the open review neither shows on the item nor pulls Orca back to its workspace.
  const opens = host.callsOf('workspace.open').length
  const items = host.callsOf('statusBar.update').length
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: where }, { panel: 'review-tour' })
  assert.equal(host.callsOf('statusBar.update').length, items)
  assert.match(String(await worker.command('review.openLatest')), /열 수 있는 리뷰가 없어요/)
  assert.equal(host.callsOf('workspace.open').length, opens)
  // Back in the repo: the item goes back to the open review and its next finding.
  focus.ctx = inRepo
  assert.equal(await worker.command('review.openLatest'), `Showing ${join('examples', `sample${REVIEW_EXT}`)}`)
  assert.deepEqual(host.callsOf('workspace.open').at(-1), { workspaceId: 'ws-repo' })
  assert.deepEqual(worker.refusals, [])
})

test('a stale open review does not block the newest file and reload keeps its draft', async () => {
  const { root, bot } = await setup()
  const dir = join(root, '.orca', 'reviews')
  const file = join(dir, `first${REVIEW_EXT}`)
  const newer = `newer${REVIEW_EXT}`
  const first = { version: 4, id: 'first', title: 'First', files: [{ path: 'src/a.ts', hunks: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 1, lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }], findings: [] }
  const draft = JSON.stringify({ ...first, summary: 'My unsaved edits' })
  const disk = JSON.stringify({ ...first, summary: 'Saved by another writer' })
  await mkdir(dir, { recursive: true })
  await writeFile(file, JSON.stringify(first))
  const host = hostOn(root, bot, { ctx: inRepo })
  worker = await mountWorker(main, { host })
  const where = { id: 'first', title: 'First', findingIds: [], tags: await tagsOf(file) }
  await worker.request('review.bind', where)
  await worker.request('review.status', { text: '1', tone: 'neutral', review: where })
  await writeFile(file, disk)
  await utimes(file, new Date(0), new Date(0))
  // The editor closed after its last status report. The worker still has the old report.
  assert.equal(await worker.command('review.openLatest'), `Opened ${join('.orca', 'reviews', `first${REVIEW_EXT}`)}`)
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-repo', path: join('.orca', 'reviews', `first${REVIEW_EXT}`) })
  await writeFile(join(dir, newer), JSON.stringify({ ...first, id: 'newer', title: 'Newer' }))
  assert.equal(await worker.command('review.openLatest'), `Opened ${join('.orca', 'reviews', newer)}`)
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-repo', path: join('.orca', 'reviews', newer) })
  const got = await worker.request('review.reload', { ...where, draft })
  assert.ok('text' in got && got.backup)
  assert.equal(got.text, disk)
  assert.equal(await readFile(got.backup, 'utf8'), draft)
  assert.equal(await readFile(file, 'utf8'), disk)
})

test('open latest with no workspace in focus says so on the status item', async () => {
  const { root, bot } = await setup()
  for (const ctx of [null, { workspaceId: 'gone', branch: '', displayName: 'nowhere', terminals: [] as [] }]) {
    const host = hostOn(root, bot, { ctx })
    worker = await mountWorker(main, { host })
    assert.match(String(await worker.command('review.openLatest')), /워크스페이스를 먼저 선택하세요/)
    assert.equal((host.callsOf('statusBar.update').at(-1) as { text: string }).text, '워크스페이스를 먼저 선택하세요')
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
  // Its tab has no file, so its requests are refused, never run in a workspace it names nor the focused one.
  await assert.rejects(worker.request('delta.snap', {}, { panel: 'p' }), /handoff\.rebind/)
  // A local folder (a bot chat) with nothing to open: the tooltip says what needs git.
  focus.ctx = inBot
  assert.match(String(await worker.command('review.openLatest')), /Git 워크트리가 아니에요/)
  assert.deepEqual(host.callsOf('editor.open'), [])
})

test('a Markdown-only self-review goes to the agent once, shows progress, and opens the review it creates', async () => {
  const { root, bot } = await setup()
  const dir = join(root, '_workspace', 'code-review', 'pr-2042')
  await mkdir(dir, { recursive: true })
  for (const n of ['01_requirements.md', '06_verified_findings.md', '07_codex_review.md']) await writeFile(join(dir, n), '# x\n')
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(join(root, '.orca', 'reviews', `older${REVIEW_EXT}`), '{}')
  const old = new Date(Date.now() - 60_000)
  await utimes(join(root, '.orca', 'reviews', `older${REVIEW_EXT}`), old, old)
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
  assert.match(id, /^self-review-pr-2042-1a137766bdab4c45-[0-9a-f]{12}$/)
  assert.equal((host.callsOf('statusBar.update').at(-1) as { text: string }).text, '에이전트가 리뷰를 Verdict로 옮기는 중')
  // The agent writes the review: it opens by itself.
  const rel = join('.orca', 'reviews', `${id}${REVIEW_EXT}`)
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

test('a self-review that came with the branch is said so on the item; one whose folder has no plain name is passed over', async () => {
  const { root, git, bot } = await setup()
  const dir = join(root, '_workspace', 'code-review', 'pr-7')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '06_verified_findings.md'), '# x\n')
  const sent: { text: string }[] = []
  const host = hostOn(root, bot, { ctx: inRepo }, {
    'agents.list': { agents: [{ terminalId: 't-1', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-1' }] },
    'terminal.sendText': (p: { text: string }) => (sent.push(p), { accepted: true })
  })
  worker = await mountWorker(main, { host })
  const tip = () => (host.callsOf('statusBar.update').at(-1) as { tooltip: string }).tooltip
  await worker.command('review.openLatest')
  assert.ok(!tip().includes('브랜치에 들어 있던'), tip())
  await until(() => sent.length === 1, 'the prompt reaches the agent')
  const theirs = join(root, '_workspace', 'code-review', 'pr-8')
  await mkdir(theirs)
  await writeFile(join(theirs, '06_verified_findings.md'), '# y\n')
  await git('add', '_workspace/code-review/pr-8')
  for (const name of ['pr\n9', 'x'.repeat(201)]) {
    await mkdir(join(root, '_workspace', 'code-review', name))
    await writeFile(join(root, '_workspace', 'code-review', name, '06_verified_findings.md'), '# z\n')
  }
  const soon = new Date(Date.now() + 5000)
  await utimes(join(theirs, '06_verified_findings.md'), soon, soon)
  for (const name of ['pr\n9', 'x'.repeat(201)]) await utimes(join(root, '_workspace', 'code-review', name, '06_verified_findings.md'), new Date(+soon + 5000), new Date(+soon + 5000))
  await worker.command('review.openLatest')
  assert.match(tip(), /pr-8 셀프 리뷰는 브랜치에 들어 있던 거예요\./)
})

test('a review editor in another (hidden) workspace never wins over the focused workspace’s Markdown self-review', async () => {
  const { root, bot: other } = await setup()
  // B: a mounted review editor (a restored tab) keeps reporting its status.
  await mkdir(join(other, '.orca', 'reviews'), { recursive: true })
  const sample = JSON.parse(await readFile(fileURLToPath(new URL(`../examples/sample${REVIEW_EXT}`, import.meta.url)), 'utf8'))
  await writeFile(join(other, '.orca', 'reviews', `scratch${REVIEW_EXT}`), JSON.stringify(sample))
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
  const where = { title: sample.title, findingIds: sample.findings.map((f: { id: string }) => f.id) }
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

/** One PR review (id `rev-1`) in the bot folder, where its editor is, and a copy in the repo, where the agents run. */
async function twoCopies(ctx: Ctx, agents: () => { terminalId: string; state: string; sessionId?: string }[], starting: () => string[] = () => []) {
  const { root, bot, git } = await setup()
  // The PR's repo: its agents run in the workspace that has it checked out (the editor sends the PR, never a workspace).
  await git('remote', 'add', 'origin', 'https://github.com/o/r.git')
  const review = { version: 4, id: 'rev-1', title: 'PR', files: [{ path: 'a.ts', hunks: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 1, lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }], findings: [] }
  const file = (dir: string) => join(dir, '.orca', 'reviews', `pr${REVIEW_EXT}`)
  // Not the same text: the editor's tab is one of them (its tags), as a real copy has drifted.
  for (const dir of [root, bot]) {
    await mkdir(join(dir, '.orca', 'reviews'), { recursive: true })
    await writeFile(file(dir), JSON.stringify({ ...review, summary: dir === bot ? 'the editor\'s' : 'a copy' }))
  }
  const sent: { terminalId: string; text: string }[] = []
  // Showing the repo's workspace puts it in focus, as in Orca.
  const focus = { ctx }
  const hostWith = (storage = {}, more: Record<string, unknown> = {}) => hostOn(root, bot, focus, {
    'workspace.open': () => ((focus.ctx = inRepo), { opened: true }),
    'terminal.list': () => ({ terminals: [...agents().map((a) => a.terminalId), ...starting()].map((id) => ({ id })), truncated: false }),
    'agents.list': (p: { workspaceId?: string }) => ({ agents: (p.workspaceId === 'ws-bot' ? [] : agents()).map((a) => ({ title: 'claude', agent: 'claude', stateStartedAt: 1, ...a })) }),
    'agent.listSessions': { sessions: [], truncated: false },
    'terminal.focus': { focused: true },
    'terminal.sendText': (p: { terminalId: string; text: string }) => (sent.push(p), { accepted: true }),
    ...more
  }, storage)
  const host = hostWith()
  const where = { github: { owner: 'o', repo: 'r', headRef: 'feature' }, home: bot, review: { tags: await tagsOf(file(bot)) } }
  const run = async () => JSON.parse(await readFile(file(bot), 'utf8')).skillRun as { items: { status: string; note?: string }[] } | undefined
  // The person picks the editor's file of the two when the tab opens (no panel named: the requests below name none either).
  const bind = async () => void (await worker!.request('review.bind', { title: 'PR', findingIds: [], id: 'rev-1', tags: await tagsOf(file(bot)), chosen: file(bot) }))
  return { root, bot, git, file, focus, host, hostWith, sent, where, run, bind }
}

test('skills: the ask on open leaves the focus alone; a run goes to the chosen session only', async () => {
  let agents = [{ terminalId: 't-1', state: 'done' }, { terminalId: 't-2', state: 'done' }]
  const { bot, file, host, sent, where, run, bind } = await twoCopies(inBot, () => agents)
  worker = await mountWorker(main, { host })
  await bind()
  await assert.rejects(worker.request('skills.ask', { ...where, session: 't-1' }), /handoff\.retryInWorkspace/)
  agents = [{ terminalId: 't-1', state: 'blocked' }]
  await assert.rejects(worker.request('skills.ask', { ...where, session: 't-1' }))
  assert.deepEqual([host.callsOf('workspace.open'), host.callsOf('terminal.focus'), sent], [[], [], []])
  // A press shows the workspace and asks that session, although it has no session id and another agent is there.
  agents = [{ terminalId: 't-2', state: 'done' }, { terminalId: 't-1', state: 'working' }]
  await worker.request('skills.ask', { ...where, session: 't-1', force: true })
  assert.deepEqual(sent.map((x) => x.terminalId), ['t-1'])
  assert.ok(sent[0].text.includes(`workspace: "${bot}", path: "${file(bot)}"`), 'the file of the editor, not the copy beside the agent')
  // Another review takes the file while the session is looked up: its prompt would name that one.
  const own = readFileSync(file(bot), 'utf8')
  const there = agents
  host.respond('agents.list', () => (writeFileSync(file(bot), own.replace('rev-1', 'rev-2')), { agents: there.map((a) => ({ title: 'claude', agent: 'claude', stateStartedAt: 1, ...a })) }))
  await assert.rejects(worker.request('skills.ask', { ...where, session: 't-1', force: true }), /handoff\.otherReview/)
  assert.equal(sent.length, 1)
  writeFileSync(file(bot), own)
  host.respond('agents.list', () => ({ agents: agents.map((a) => ({ title: 'claude', agent: 'claude', stateStartedAt: 1, ...a })) }))
  // The chosen session closed: nothing is sent to the other one, resumed or launched, no run starts, and the focus stays.
  agents = [{ terminalId: 't-2', state: 'done' }]
  const opens = host.callsOf('workspace.open').length
  await assert.rejects(worker.request('skills.run', { ...where, session: 't-1', names: ['code-review'] }), /skills\.noSession/)
  assert.equal(sent.length, 1)
  assert.deepEqual([host.callsOf('agent.resume'), host.callsOf('agent.launch')], [[], []])
  assert.deepEqual([await run(), host.callsOf('workspace.open').length], [undefined, opens])
})

test('skills: an ask whose answer was lost is not repeated when a tab opens, only on a press or for another review', async () => {
  const { bot, file, host, where, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  host.respond('terminal.sendText', () => {
    throw new Error('request timed out')
  })
  worker = await mountWorker(main, { host })
  await bind()
  await assert.rejects(worker.request('skills.ask', { ...where, session: 't-1' }), /timed out/)
  const { now } = Date
  try {
    Date.now = () => now() + 10 * 60_000
    assert.deepEqual(await worker.request('skills.ask', { ...where, session: 't-1' }), { skipped: true })
  } finally {
    Date.now = now
  }
  assert.equal(host.callsOf('terminal.sendText').length, 1)
  await assert.rejects(worker.request('skills.ask', { ...where, session: 't-1', pressed: true }), /timed out/)
  await assert.rejects(worker.request('skills.ask', { ...where, session: 't-1', force: true }), /timed out/)
  assert.equal(host.callsOf('terminal.sendText').length, 3)
  // Another review in the same file: its first ask goes.
  await writeFile(file(bot), JSON.stringify({ ...JSON.parse(await readFile(file(bot), 'utf8')), id: 'rev-2' }))
  await assert.rejects(worker.request('skills.ask', { ...where, review: { tags: await tagsOf(file(bot)) }, session: 't-1' }), /timed out/)
})

test('skills: a session just opened is waited for; the workspace shows only once its agent is there', async () => {
  let agents: { terminalId: string; state: string }[] = []
  const { host, sent, where, bind } = await twoCopies(inBot, () => agents, () => ['t-1'])
  worker = await mountWorker(main, { host })
  await bind()
  const asked = worker.request('skills.run', { ...where, session: 't-1', names: ['code-review'] })
  await until(() => host.callsOf('terminal.list').length > 0, 'it looks for the session')
  assert.deepEqual([sent, host.callsOf('workspace.open')], [[], []])
  agents = [{ terminalId: 't-1', state: 'done' }]
  await asked
  await until(() => sent.length > 0, 'the prompt goes', 5000)
  assert.match(sent[0].text, /Run the review skill "code-review"/)
  assert.equal(host.callsOf('workspace.open').length, 1)
})

test('skills and a question: a review that took the file while the session was looked up gets neither', async () => {
  let agents: { terminalId: string; state: string }[] = []
  const { root, bot, file, host, sent, where, bind } = await twoCopies(inBot, () => agents, () => ['t-1'])
  worker = await mountWorker(main, { host })
  await bind()
  const was = await readFile(file(bot), 'utf8')
  const next = JSON.stringify({ ...JSON.parse(was), id: 'next-round', title: 'Next' })
  const asked = assert.rejects(worker.request('skills.run', { ...where, session: 't-1', names: ['code-review'] }), /handoff\.otherReview/)
  await until(() => host.callsOf('terminal.list').length > 0, 'it looks for the session')
  await writeFile(file(bot), next)
  agents = [{ terminalId: 't-1', state: 'done' }]
  await asked
  assert.equal(await readFile(file(bot), 'utf8'), next)
  // The same for a question: the PR's workspace is looked up after the tab's file was read. Both reviews have an f1.
  const f1 = { id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [] }
  const mine = JSON.stringify({ ...JSON.parse(was), findings: [f1] })
  const theirs = JSON.stringify({ ...JSON.parse(next), findings: [f1] })
  await writeFile(file(bot), mine)
  await bind()
  const list = ['repo', 'bot'].map((n) => ({ id: `ws-${n}`, kind: 'worktree', name: n, path: n === 'bot' ? bot : root, branch: 'feature', hostId: 'local' }))
  let lists = 0
  let lands = ''
  host.respond('workspace.list', () => {
    if (++lists === 2) writeFileSync(file(bot), lands)
    return { workspaces: list, truncated: false }
  })
  // Another review, then the same one whose f1 is another problem by now: elsewhere in the file, then of another file.
  for (lands of [theirs, JSON.stringify({ ...JSON.parse(mine), files: [{ path: 'a.ts', hunks: [{ header: '@@ -0,0 +1,2 @@', lines: [1, 2].map((newNo) => ({ type: 'add', newNo, text: 'x' })) }] }], findings: [{ ...f1, line: 2, title: 'U' }] }), JSON.stringify({ ...JSON.parse(mine), files: [...JSON.parse(mine).files, { path: 'b.ts', hunks: [{ header: '@@ -0,0 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }], findings: [{ ...f1, file: 'b.ts' }] })]) {
    await writeFile(file(bot), mine)
    lists = 0
    await assert.rejects(worker.request('agent.ask', { github: where.github, prompt: 'why?', review: { tags: await tagsOf(file(bot)) }, findingId: 'f1', request: { id: 'q1', kind: 'question', text: 'why?', at: '2026-01-01T00:00:00Z' } }), lands === theirs ? /handoff\.otherReview/ : /agent\.findingGone/)
    assert.deepEqual([await readFile(file(bot), 'utf8'), sent], [lands, []])
  }
})

test('a question about a finding names the file its editor is bound to, not the copy beside the agent', async () => {
  const { bot, file, host, sent, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('agent.ask', { github: { owner: 'o', repo: 'r', headRef: 'feature' }, prompt: 'why?', review: { tags: await tagsOf(file(bot)) }, findingId: 'f1' })
  assert.ok(sent[0].text.includes(`review_answer using {"path":${JSON.stringify(file(bot))},"review":"rev-1","findingId":"f1","workspace":${JSON.stringify(bot)}} plus text.`), sent[0].text)
})

test('a restarted worker goes on with a run once its workspace is in focus, and never moves the focus itself', async () => {
  let state = 'working'
  const { focus, host, hostWith, where, run, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state }])
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review'], typed: ['self-review'] })
  await worker.deactivate() // the session still works on something else: /self-review was not typed yet
  state = 'done'
  focus.ctx = inBot
  // Another process: only the storage is the same.
  const next = hostWith(host.data().storage)
  worker = await mountWorker(main, { host: next })
  await until(async () => /skills\.waitFocus.*feature/.test((await run())!.items[0].note ?? ''), 'the chip says what it waits for', 8000)
  assert.deepEqual([next.callsOf('workspace.open'), next.callsOf('terminal.sendText')], [[], []])
  focus.ctx = inRepo
  await until(() => next.callsOf('terminal.sendText').length > 0, 'the new worker types it', 5000)
  assert.deepEqual(next.callsOf('terminal.sendText')[0], { terminalId: 't-1', text: '/self-review', enter: true })
  assert.deepEqual([next.callsOf('workspace.open').length, (await run())!.items[0].note], [0, undefined])
})

test('a restart between a failed skill and the next one’s prompt still sends that prompt, once', async () => {
  let state = 'done'
  const { host, hostWith, where, run, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state }])
  // The terminal refuses /self-review and shows a question: code-review runs next, and its prompt waits for the answer.
  host.respond('terminal.sendText', () => ((state = 'waiting'), { accepted: false }))
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review', 'code-review'], typed: ['self-review'] })
  await until(async () => (await run())!.items[1].status === 'running', 'the next skill runs', 5000)
  await worker.deactivate()
  state = 'done'
  const next = hostWith(host.data().storage)
  worker = await mountWorker(main, { host: next })
  await until(() => next.callsOf('terminal.sendText').length > 0, 'the new worker sends it', 5000)
  state = 'working'
  await worker.deactivate()
  const third = hostWith(next.data().storage)
  worker = await mountWorker(main, { host: third })
  await new Promise((ok) => setTimeout(ok, 2500))
  assert.match((next.callsOf('terminal.sendText')[0] as { text: string }).text, /Run the review skill "code-review"/)
  assert.deepEqual([next.callsOf('terminal.sendText').length, third.callsOf('terminal.sendText').length], [1, 0])
})

test('a closed session ends the whole run, whichever skill runs, and Orca’s focus stays', async () => {
  for (const [names, typed] of [[['self-review', 'code-review'], ['self-review']], [['code-review', 'self-review'], ['self-review']], [['code-review', 'simplify'], []]]) {
    let agents = [{ terminalId: 't-1', state: 'working' }]
    const { focus, host, where, run, bind } = await twoCopies(inRepo, () => agents)
    worker = await mountWorker(main, { host })
    await bind()
    await worker.request('skills.run', { ...where, session: 't-1', names, typed })
    focus.ctx = inBot
    agents = []
    await until(async () => (await run())!.items.every((x) => x.status === 'failed'), `both skills end: ${names}`, 8000)
    assert.equal(host.callsOf('workspace.open').length, 1) // the press
    assert.deepEqual(worker.refusals, [], 'every save of the runs is taken (no undefined key)')
    await worker.deactivate()
    worker = undefined
  }
})

test('a run its file says is going, with no driver saved, is never sent again: it ends failed, to be run again', async () => {
  const { bot, file, host, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  // A worker went away between writing the run and saving its driver: storage knows nothing of it.
  const review = JSON.parse(await readFile(file(bot), 'utf8'))
  await writeFile(file(bot), JSON.stringify({ ...review, skillRun: { session: 't-1', id: 'orphan01', items: [{ name: 'self-review', status: 'running', typed: true }] } }))
  worker = await mountWorker(main, { host })
  await bind()
  // The bind alone does it: a tab whose session already reported its skills never asks.
  await until(async () => JSON.parse(await readFile(file(bot), 'utf8')).skillRun.items[0].status === 'failed', 'the run ends', 5000)
  assert.match(JSON.parse(await readFile(file(bot), 'utf8')).skillRun.items[0].note, /skills\.fail\.lost/)
  assert.deepEqual(host.callsOf('terminal.sendText').filter((c) => (c as { text: string }).text === '/self-review'), [])
})

test('a run whose records cannot be read is left running: lost is decided only on a read that answered', async () => {
  const { bot, file, hostWith, where, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  const review = JSON.parse(await readFile(file(bot), 'utf8'))
  await writeFile(file(bot), JSON.stringify({ ...review, skillRun: { session: 't-1', id: 'live0001', items: [{ name: 'self-review', status: 'running', typed: true }, { name: 'code-review', status: 'queued' }] } }))
  const host = hostWith({}, { 'storage.get': () => { throw new Error('storage unavailable') } })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.ask', { ...where, review: { ...where.review, tags: await tagsOf(file(bot)) }, session: 't-1' }).catch(() => null)
  await new Promise((ok) => setTimeout(ok, 500))
  assert.deepEqual(JSON.parse(await readFile(file(bot), 'utf8')).skillRun.items.map((x: { status: string }) => x.status), ['running', 'queued'])
})

test('records read after a failed first read are all kept: another review’s run is taken over too, never erased', async () => {
  const { root, bot, file, hostWith, where, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'working' }])
  const ws = { id: 'ws-repo', name: 'feature', path: root }
  for (const [dir, run] of [[bot, 'runa0001'], [root, 'runb0002']]) {
    const review = JSON.parse(await readFile(file(dir), 'utf8'))
    await writeFile(file(dir), JSON.stringify({ ...review, skillRun: { session: 't-1', id: run, items: [{ name: 'self-review', status: 'running', typed: true }] } }))
  }
  const sent = { name: 'self-review', what: 'name', at: Date.now() }
  const stored = { [`${file(bot)}\nruna0001`]: { ws, run: 'runa0001', sent: { ...sent, run: 'runa0001' } }, [`${file(root)}\nrunb0002`]: { ws, run: 'runb0002', sent: { ...sent, run: 'runb0002' } } }
  let reads = 0
  const writes: Record<string, unknown>[] = []
  const get = ({ key }: { key: string }) => {
    if (key === 'skills.drives' && reads++ === 0) throw new Error('storage unavailable')
    return { value: key === 'skills.drives' ? stored : null }
  }
  const host = hostWith({}, { 'storage.get': get, 'storage.set': (p: { key: string; value: Record<string, unknown> }) => (p.key === 'skills.drives' && writes.push(p.value), { ok: true }) })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.ask', { ...where, review: { ...where.review, tags: await tagsOf(file(bot)) }, session: 't-1' }).catch(() => null)
  await until(() => writes.length > 0, 'the records are saved', 5000)
  await new Promise((ok) => setTimeout(ok, 300))
  assert.deepEqual(Object.keys(writes.at(-1)!).sort(), Object.keys(stored).sort())
  assert.deepEqual(JSON.parse(await readFile(file(root), 'utf8')).skillRun.items[0].status, 'running')
})

test('a run in a workspace Orca no longer lists is still cancelled, from the editor’s own copy', async () => {
  const { root, bot } = await setup()
  const file = join(bot, '.orca', 'reviews', `pr${REVIEW_EXT}`)
  await mkdir(join(bot, '.orca', 'reviews'), { recursive: true })
  await writeFile(file, JSON.stringify({ version: 4, id: 'rev-1', title: 'PR', files: [{ path: 'a.ts', hunks: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: 1, lines: [{ type: 'add', newNo: 1, text: 'x' }] }] }], findings: [], skillRun: { session: 't-1', id: 'run00001', items: [{ name: 'code-review', status: 'running' }] } }))
  const host = hostOn(root, bot, { ctx: inBot }, { 'workspace.list': { workspaces: [{ id: 'ws-bot', kind: 'folder', name: '올치', path: bot, branch: null, hostId: 'local' }], truncated: false } }, { 'skills.drives': { [`${file}\nrun00001`]: { ws: { id: 'ws-repo', name: 'feature', path: root }, run: 'run00001', sent: { name: 'code-review', run: 'run00001', what: 'prompt', at: Date.now() } } } })
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'PR', findingIds: [], id: 'rev-1', tags: await tagsOf(file) })
  await worker.request('skills.cancel', { home: bot, bound: bot, review: { tags: await tagsOf(file) }, run: 'run00001' })
  assert.equal(JSON.parse(await readFile(file, 'utf8')).skillRun.items[0].status, 'cancelled')
  // The tab's text is now the original's, which no listed workspace holds: to the bound file (the same review) that is a
  // tab behind its file, so its bind and cancel are refused for now, and neither the bound file's run nor the original's is touched.
  const original = join(root, '.orca', 'reviews', `pr${REVIEW_EXT}`)
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(original, (await readFile(file, 'utf8')).replace('"cancelled"', '"running"'))
  await assert.rejects(worker.request('review.bind', { title: 'PR', findingIds: [], id: 'rev-1', tags: await tagsOf(original) }), /handoff\.notThisFile/)
  await assert.rejects(worker.request('skills.cancel', { home: root, review: { tags: await tagsOf(original) }, run: 'run00001' }), /handoff\.notThisFile/)
  assert.equal(JSON.parse(await readFile(original, 'utf8')).skillRun.items[0].status, 'running')
  // A run a build before run ids wrote has none, so no record can name it: the tab's bind ends it, to be run again.
  const old = JSON.parse(await readFile(file, 'utf8'))
  await writeFile(file, JSON.stringify({ ...old, skillRun: { session: 't-1', items: [{ name: 'code-review', status: 'running' }] } }))
  await worker.request('review.bind', { title: 'PR', findingIds: [], id: 'rev-1', tags: await tagsOf(file) })
  await until(async () => JSON.parse(await readFile(file, 'utf8')).skillRun.items[0].status === 'failed', 'the bind ends it', 5000)
})

test('a restarted worker takes over only the record of the run its file holds', async () => {
  const { root, bot, file, hostWith, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  const review = JSON.parse(await readFile(file(bot), 'utf8'))
  await writeFile(file(bot), JSON.stringify({ ...review, skillRun: { session: 't-1', id: 'runa0001', items: [{ name: 'self-review', status: 'running', typed: true }] } }))
  const ws = { id: 'ws-repo', name: 'feature', path: root }
  // /self-review went out in runa0001; a second tab's runb0002 was saved but never written (the file refused it, the worker went).
  const storage = { 'skills.drives': { [`${file(bot)}\nrunb0002`]: { ws, run: 'runb0002' }, [`${file(bot)}\nruna0001`]: { ws, run: 'runa0001', sent: { name: 'self-review', run: 'runa0001', what: 'name', at: Date.now() } } } }
  const host = hostWith(storage)
  worker = await mountWorker(main, { host })
  await bind()
  // runa0001's record is the one taken over (kept, with its sent skill); runb0002's state never drives anything.
  await until(() => Object.keys((host.data().storage['skills.drives'] ?? {}) as object).join() === `${file(bot)}\nruna0001`, 'only runa0001 is kept', 5000)
  await new Promise((ok) => setTimeout(ok, 2500))
  assert.equal(((host.data().storage['skills.drives'] as Record<string, { sent?: { name: string } }>)[`${file(bot)}\nruna0001`]).sent?.name, 'self-review')
  assert.deepEqual(host.callsOf('terminal.sendText').filter((c) => (c as { text: string }).text === '/self-review'), [])
})

test('a run started in another workspace while the cancelled one’s driver is still there is driven in its own workspace', async () => {
  const { root, bot, file, focus, hostWith, where, bind } = await twoCopies(inRepo, () => [])
  // The PR's own checkout (pr-7), where the second run's agent is: each run's workspace is the PR's, never one the tab names.
  const pr = await makeRepo()
  cleanup.push(pr.root)
  await pr.git('remote', 'add', 'origin', 'https://github.com/o/r.git')
  // gh says nothing of the PR (signed out), so the workspace's branch name stands; never the machine's own gh.
  const bin = await mkdtemp(join(tmpdir(), 'fake-gh-'))
  await writeFile(join(bin, 'gh'), '#!/bin/sh\necho "gh auth login" >&2\nexit 4\n', { mode: 0o755 })
  cleanup.push(bin)
  process.env.PATH = `${bin}:${PATH}`
  const inPr: Ctx = { workspaceId: 'ws-pr', branch: 'pr-7', displayName: 'pr-7', terminals: [] }
  const listed = [
    { id: 'ws-repo', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' },
    { id: 'ws-bot', kind: 'folder', name: '올치', path: bot, branch: null, hostId: 'local' },
    { id: 'ws-pr', kind: 'worktree', name: 'pr-7', path: pr.root, branch: 'pr-7', hostId: 'local' }
  ]
  const of = (p: { workspaceId?: string }) => (p.workspaceId === 'ws-pr' ? { id: 't-b', state: 'done' } : { id: 't-a', state: 'working' })
  const host = hostWith({}, {
    'workspace.list': { workspaces: listed, truncated: false },
    'agents.list': (p: { workspaceId?: string }) => ({ agents: [{ title: 'claude', agent: 'claude', stateStartedAt: 1, terminalId: of(p).id, state: of(p).state }] }),
    'terminal.list': (p: { workspaceId?: string }) => ({ terminals: [{ id: of(p).id }], truncated: false }),
    'workspace.open': (p: { workspaceId: string }) => ((focus.ctx = p.workspaceId === 'ws-pr' ? inPr : inRepo), { opened: true })
  })
  worker = await mountWorker(main, { host })
  await bind()
  const tags = async () => ({ ...where.review, tags: await tagsOf(file(bot)) })
  await worker.request('skills.run', { ...where, session: 't-a', names: ['self-review'], typed: ['self-review'] })
  const first = JSON.parse(await readFile(file(bot), 'utf8')).skillRun.id
  await worker.request('skills.cancel', { ...where, review: await tags(), run: first })
  await worker.request('skills.run', { ...where, github: { owner: 'o', repo: 'r', number: 7, headRef: 'feature' }, review: await tags(), session: 't-b', names: ['self-review'], typed: ['self-review'] })
  await until(() => host.callsOf('terminal.sendText').some((c) => (c as { terminalId: string }).terminalId === 't-b'), '/self-review goes to the new run’s session', 5000)
})

test('a skill whose sent mark cannot be saved is not typed: it fails, so a restart never sends it again', async () => {
  const { hostWith, where, run, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  const set = (p: { value: Record<string, { sent?: unknown }> }) => {
    if (Object.values(p.value ?? {}).some((d) => d.sent)) throw new Error('disk full')
    return { ok: true }
  }
  const host = hostWith({}, { 'storage.set': set })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review'], typed: ['self-review'] })
  await until(async () => (await run())!.items[0].status === 'failed', 'the skill fails', 5000)
  assert.deepEqual(host.callsOf('terminal.sendText'), [])
})

test('neither the sent mark nor what the next skill is owed can be saved: the run ends with why, nothing left running', async () => {
  const { hostWith, where, run, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  const set = (p: { value: Record<string, { sent?: unknown; owed?: unknown }> }) => {
    if (Object.values(p.value ?? {}).some((d) => d.sent || d.owed)) throw new Error('disk full')
    return { ok: true }
  }
  const host = hostWith({}, { 'storage.set': set })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review', 'code-review'], typed: ['self-review'] })
  await until(async () => (await run())!.items.map((x) => x.status).join() === 'failed,cancelled', 'the run ends', 5000)
  assert.deepEqual(host.callsOf('terminal.sendText'), [])
})

test('a permission prompt that appears while the sent mark is saved is not answered by the skill’s text: it goes once the agent is idle again', async () => {
  let state = 'done'
  const { hostWith, where, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state }])
  let marks = 0
  const set = (p: { value: Record<string, { sent?: unknown }> }) => {
    if (Object.values(p.value ?? {}).some((d) => d.sent) && !marks++) state = 'waiting'
    return { ok: true }
  }
  const host = hostWith({}, { 'storage.set': set })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review'], typed: ['self-review'] })
  await until(() => marks > 0, 'the mark is saved', 5000)
  await new Promise((ok) => setTimeout(ok, 300)) // before a "nothing typed" check
  assert.deepEqual(host.callsOf('terminal.sendText'), [])
  state = 'done'
  await until(() => host.callsOf('terminal.sendText').length > 0, 'it goes after the answer', 5000)
  assert.deepEqual(host.callsOf('terminal.sendText')[0], { terminalId: 't-1', text: '/self-review', enter: true })
})

test('a run cancelled while the agent’s state is read once more is not typed, and its mark is taken back', async () => {
  const { bot, file, hostWith, where, run, bind } = await twoCopies(inRepo, () => [])
  const saved: Record<string, { sent?: unknown }>[] = []
  const marked = () => saved.some((v) => Object.values(v).some((d) => d.sent))
  let cancelled = false
  const host = hostWith({}, {
    'storage.set': (p: { key: string; value: Record<string, { sent?: unknown }> }) => (p.key === 'skills.drives' && saved.push(JSON.parse(JSON.stringify(p.value))), { ok: true }),
    // The read right before typing: the person cancels while it is on its way.
    'agents.list': async () => {
      if (marked() && !cancelled) {
        cancelled = true
        const { id } = JSON.parse(await readFile(file(bot), 'utf8')).skillRun
        void worker!.request('skills.cancel', { ...where, review: { tags: await tagsOf(file(bot)) }, run: id })
        await new Promise((ok) => setTimeout(ok, 50)) // the request is there, its write on the way or done
      }
      return { agents: [{ terminalId: 't-1', title: null, agent: 'claude', state: 'done', stateStartedAt: 1 }] }
    }
  })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review'], typed: ['self-review'] })
  await until(() => marked() && !Object.values(saved.at(-1)!).some((d) => d.sent), 'the mark is taken back', 5000)
  await new Promise((ok) => setTimeout(ok, 300)) // before a "nothing typed" check
  assert.deepEqual([host.callsOf('terminal.sendText'), (await run())!.items[0].status], [[], 'cancelled'])
})

test('a second run pressed while one runs is saved beside it: the first run’s sent skill is never overwritten', async () => {
  const { bot, file, hostWith, where, bind } = await twoCopies(inRepo, () => [{ terminalId: 't-1', state: 'done' }])
  const writes: { key: string; value: Record<string, { sent?: unknown }> }[] = []
  const host = hostWith({}, { 'storage.set': (p: { key: string; value: Record<string, { sent?: unknown }> }) => (writes.push(JSON.parse(JSON.stringify(p))), { ok: true }) })
  worker = await mountWorker(main, { host })
  await bind()
  await worker.request('skills.run', { ...where, session: 't-1', names: ['self-review'], typed: ['self-review'] })
  await until(() => writes.some((w) => Object.values(w.value ?? {}).some((d) => d.sent)), 'the first run’s /self-review is recorded', 5000)
  // Another tab, not yet showing the run, presses 실행: its record is saved before the file refuses it.
  await assert.rejects(worker.request('skills.run', { ...where, review: { ...where.review, tags: await tagsOf(file(bot)) }, session: 't-1', names: ['self-review'], typed: ['self-review'] }))
  const both = writes.find((w) => Object.keys(w.value ?? {}).filter((k) => k.startsWith(file(bot))).length === 2)
  assert.ok(both && Object.values(both.value).some((d) => d.sent), JSON.stringify(writes.map((w) => Object.keys(w.value ?? {}))))
})

/** Orca as it is: workspace.open only asks the window to switch, the focus changes a moment later, and a terminal outside the
 *  focused workspace is refused until then. */
async function slowSwitch(agents: () => { terminalId: string; state: string }[], more: { stuck?: true } = {}) {
  const x = await twoCopies(inBot, agents)
  let switching: ReturnType<typeof setTimeout> | undefined
  const refusals: string[] = []
  const host = x.hostWith({}, {
    'workspace.open': (p: { workspaceId: string }) => {
      clearTimeout(switching)
      if (!more.stuck) switching = setTimeout(() => (x.focus.ctx = p.workspaceId === 'ws-repo' ? inRepo : inBot), 150)
      return { opened: true }
    },
    'terminal.sendText': (p: { terminalId: string; text: string }) => {
      if (x.focus.ctx !== inRepo) throw (refusals.push(p.terminalId), new Error('terminal is outside the active worktree'))
      x.sent.push(p)
      return { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  await x.bind()
  return { ...x, host, refusals }
}

test('a question about lines reaches the agent of another workspace once, and the person is back in the review', async () => {
  const { focus, host, sent, refusals } = await slowSwitch(() => [{ terminalId: 't-1', state: 'done' }])
  const out = await worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', headRef: 'feature' }, prompt: 'why this line?' })
  assert.deepEqual([out.terminalId, sent.map((x) => x.text), refusals], ['t-1', ['why this line?'], []])
  await until(() => focus.ctx === inBot, 'the review is shown again')
  assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'ws-repo' }, { workspaceId: 'ws-bot' }])
})

test('a tab that lost sight of its question hears how it ended, and the question never goes twice', async () => {
  const { focus, sent } = await slowSwitch(() => [{ terminalId: 't-1', state: 'done' }])
  const ask = { id: 'q-lines', github: { owner: 'o', repo: 'r', headRef: 'feature' }, prompt: 'why this line?' }
  // Orca drops the frame while the agent's workspace shows: nobody hears this answer.
  void worker!.request('agent.ask', ask, { panel: 'gone' })
  await until(() => focus.ctx === inRepo, 'the agent’s workspace shows')
  const ended = await worker!.request('agent.asked', { id: 'q-lines' }, { panel: 'reopened' })
  assert.deepEqual([ended.terminalId, sent.length], ['t-1', 1])
  await worker!.request('agent.ask', ask, { panel: 'reopened' })
  assert.equal(sent.length, 1)
  await assert.rejects(worker!.request('agent.asked', { id: 'q-other' }), /agent\.askUnknown/)
})

test('a question that failed before anything was typed says it was not sent, and why', async () => {
  const { sent } = await slowSwitch(() => { throw new Error('the window is closing') })
  const ask = { id: 'q-failed', github: { owner: 'o', repo: 'r', headRef: 'feature' }, prompt: 'why this line?' }
  await assert.rejects(worker!.request('agent.ask', ask), /handoff\.notTyped.*the window is closing/)
  await assert.rejects(worker!.request('agent.asked', { id: 'q-failed' }), /handoff\.notTyped.*the window is closing/)
  assert.deepEqual(sent, [])
})

test('a person who went to a third workspace while Orca was slow stays there', async () => {
  const { focus, host, sent } = await slowSwitch(() => [{ terminalId: 't-1', state: 'done' }], { stuck: true })
  const asked = assert.rejects(worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', headRef: 'feature' }, prompt: 'why this line?' }), /agent\.notShown/)
  await until(() => host.callsOf('workspace.open').length === 1, 'the switch was asked for')
  focus.ctx = { ...inBot, workspaceId: 'ws-third', displayName: 'third' }
  await asked
  assert.deepEqual([sent, host.callsOf('workspace.open')], [[], [{ workspaceId: 'ws-repo' }]])
})

test('a question whose workspace Orca does not show is not sent, says so in the review, and leaves the review on screen', async () => {
  const { bot, file, focus, host, sent } = await slowSwitch(() => [{ terminalId: 't-1', state: 'done' }], { stuck: true })
  const f1 = { id: 'f1', severity: 'major', file: 'a.ts', line: 1, title: 'T', message: 'M', thread: [] }
  await writeFile(file(bot), JSON.stringify({ ...JSON.parse(await readFile(file(bot), 'utf8')), findings: [f1] }))
  await worker!.request('review.bind', { title: 'PR', findingIds: ['f1'], id: 'rev-1', tags: await tagsOf(file(bot)), chosen: file(bot) })
  const github = { owner: 'o', repo: 'r', headRef: 'feature' }
  const tags = await tagsOf(file(bot))
  await Promise.all([
    assert.rejects(worker!.request('agent.ask', { id: 'q-lines', github, prompt: 'why this line?' }), /agent\.notShown/),
    assert.rejects(worker!.request('agent.ask', { github, prompt: 'why?', review: { tags }, findingId: 'f1', request: { id: 'q1', kind: 'question', text: 'why?', at: '2026-01-01T00:00:00Z' } }), /agent\.notShown/)
  ])
  await assert.rejects(worker!.request('agent.asked', { id: 'q-lines' }), /agent\.notShown/)
  const [q] = JSON.parse(await readFile(file(bot), 'utf8')).findings[0].explain.requests
  assert.deepEqual([q.id, /agent\.notShown/.test(q.error)], ['q1', true])
  assert.deepEqual([sent, focus.ctx, host.callsOf('workspace.open').at(-1)], [[], inBot, { workspaceId: 'ws-bot' }])
})

type Seat = { terminalId: string; /** `starting`: its terminal is open, and Orca lists no agent there yet. */ state: string; sessionId?: string; stateStartedAt?: number }
type Past = { sessionId: string; branch: string; running?: boolean; agent?: string }
type PrCase = {
  live?: Record<string, Seat[]>; past?: Record<string, Past[]>; review?: object; noCheckout?: true
  /** The worktree `pr` is another PR's: listed first, and called `other`. */ other?: true
  /** The branch of the PR's checkout, `fix/cart` otherwise. */ branch?: string
  /** The branch of the main folder, `feature` otherwise. */ on?: string
  /** The review's head commit is the main folder's, or that of the worktree `pr`. */ atHead?: true | 'pr'
  /** The main folder's remote. */ remote?: string
  /** What GitHub said of the PR's branch before; null when it never answered. */ headRef?: string | null
  /** The terminal of the agent started for the PR before, from its chip or a question. */ chat?: string
  /** Answers agent.launch. */ launch?: () => unknown
  /** A resumed agent has its terminal, and does not report to Orca yet. */ slowStart?: true
  workspaceListUnavailable?: () => boolean
}
/** A PR's review open in the repo's main folder (`main`); the PR's branch is checked out in another worktree (`pr`), unless `noCheckout`. */
async function prReview(o: PrCase) {
  const main_ = await makeRepo()
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'pr-checkout-')))
  const bin = await mkdtemp(join(tmpdir(), 'fake-gh-'))
  cleanup.push(main_.root, dir, bin)
  await main_.git('remote', 'add', 'origin', o.remote ?? 'https://github.com/o/r.git')
  const branch = o.branch ?? (o.other ? 'fix/other' : 'fix/cart')
  await main_.git('worktree', 'add', '-q', '-b', branch, join(dir, 'cart'))
  await main_.git('-C', join(dir, 'cart'), 'commit', '-q', '--allow-empty', '-m', 'its own')
  // gh is signed out: the branch name stands; never the machine's own gh.
  await writeFile(join(bin, 'gh'), '#!/bin/sh\necho "gh auth login" >&2\nexit 4\n', { mode: 0o755 })
  process.env.PATH = `${bin}:${PATH}`
  const finding = { id: 'f1', severity: 'major', file: 'src/a.ts', line: 2, title: 'T', message: 'M', thread: [] }
  const review = {
    version: 4, id: 'rev-7', title: 'PR 7', findings: [finding],
    files: [{ path: 'src/a.ts', hunks: [{ oldStart: 2, oldLines: 0, newStart: 2, newLines: 1, lines: [{ type: 'add', newNo: 2, text: 'TWO' }] }] }],
    github: { url: 'https://github.com/o/r/pull/7', owner: 'o', repo: 'r', number: 7, headSha: o.atHead ? (await main_.git('-C', o.atHead === 'pr' ? join(dir, 'cart') : main_.root, 'rev-parse', 'HEAD')).trim() : 'a'.repeat(40), baseSha: 'b'.repeat(40), baseRef: 'main' }, ...o.review
  }
  const file = join(main_.root, '.orca', 'reviews', `pr-7${REVIEW_EXT}`)
  await mkdir(join(main_.root, '.orca', 'reviews'), { recursive: true })
  const base = JSON.stringify(review)
  await writeFile(file, base)
  const listed = [
    { id: 'main', kind: 'worktree', name: 'main folder', path: main_.root, branch: o.on ?? 'feature', hostId: 'local' },
    ...(o.noCheckout ? [] : [{ id: o.other ? 'other' : 'pr', kind: 'worktree', name: 'cart', path: join(dir, 'cart'), branch: `refs/heads/${branch}`, hostId: 'local' }])
  ]
  if (o.other) listed.reverse()
  const focus = { on: 'main' }
  const live: Record<string, Seat[]> = { ...o.live }
  const sent: { terminalId: string; text: string }[] = []
  const seats = (id?: string) => (live[id ?? ''] ?? []).map((a) => ({ title: 'claude', agent: 'claude', stateStartedAt: 1, ...a }))
  const host = usedVerdictHost({
    storage: o.chat ? { 'pr-agent:o/r#7': { terminalId: o.chat } } : {},
    results: {
      'workspace.list': () => {
        if (o.workspaceListUnavailable?.()) throw new Error('workspace list unavailable')
        return { workspaces: listed, truncated: false }
      },
      'workspace.readContext': () => ({ workspaceId: focus.on, branch: '', displayName: focus.on, terminals: [] }),
      'workspace.open': (p: { workspaceId: string }) => (setTimeout(() => (focus.on = p.workspaceId), 50), { opened: true }),
      'statusBar.update': { ok: true },
      'editor.open': { opened: true },
      'notifications.show': { delivered: true },
      'agents.list': (p: { workspaceId?: string }) => ({ agents: seats(p.workspaceId).filter((a) => a.state !== 'starting') }),
      'terminal.list': (p: { workspaceId?: string }) => ({ terminals: seats(p.workspaceId).map((a) => ({ id: a.terminalId })), truncated: false }),
      'agent.listSessions': (p: { workspaceId: string }) => ({ sessions: (o.past?.[p.workspaceId] ?? []).map((s) => ({ agent: 'claude', running: false, title: 't', workspaceId: p.workspaceId, hostId: 'local', createdAt: 1, updatedAt: 1, messageCount: 1, totalTokens: 1, ...s })), truncated: false }),
      'agent.resume': (p: { workspaceId: string; sessionId: string }) => ((live[p.workspaceId] ??= []).push({ terminalId: 't-resumed', state: o.slowStart ? 'starting' : 'done', sessionId: p.sessionId }), { terminalId: 't-resumed', started: true }),
      'agent.launch': o.launch ?? { terminalId: 't-new' },
      'terminal.focus': { focused: true },
      'terminal.sendText': (p: { terminalId: string; text: string }) => {
        if (!seats(focus.on).some((a) => a.terminalId === p.terminalId)) throw new Error('terminal is outside the active worktree')
        sent.push(p)
        return { accepted: true }
      }
    }
  })
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'PR 7', findingIds: (review.findings as unknown[]).length ? ['f1'] : [], id: 'rev-7', tags: await tagsOf(file) })
  // As the page asks once GitHub has answered: the worker keeps the branch for those that ask without it.
  if (o.headRef !== null) await worker.request('agent.attach', { github: { owner: 'o', repo: 'r', number: 7, headRef: o.headRef ?? 'fix/cart' }, start: false })
  const at = '2026-01-01T00:00:00Z'
  const text = JSON.stringify({ ...review, status: 'submitted', findings: [{ ...finding, decision: { state: 'accepted', at, sentAt: at, submitted: true } }] })
  const handOver = async () => {
    await worker!.request('review.handoff', { tags: await tagsOf(file), submitted: { text, base } })
    await until(() => worker!.posts.some((p) => p.event === 'handoff.done'), 'the hand-off ends', 8000)
    return (worker!.posts.find((p) => p.event === 'handoff.done')!.payload as { result?: { path: string; terminalId: string; workspace: string }; error?: string })
  }
  return { root: main_.root, pr: join(dir, 'cart'), file, focus, host, sent, live, handOver }
}
const otherPr = [{ sessionId: 's-other-pr', branch: 'fix/other' }]

test('a PR review’s findings go to the PR’s live session in its own checkout, not to an old session of another PR beside the review', async () => {
  const { root, pr, focus, host, sent, handOver } = await prReview({ live: { pr: [{ terminalId: 't-pr', state: 'done' }] }, past: { main: otherPr } })
  const { result, error } = await handOver()
  assert.deepEqual([error, result?.path, result?.terminalId, result?.workspace], [undefined, 'live', 't-pr', 'cart'])
  assert.deepEqual([host.callsOf('agent.resume'), sent.map((x) => x.terminalId)], [[], ['t-pr']])
  // The review is not in the agent's folder: the prompt says where it is, and where the fix is read from.
  assert.ok(sent[0].text.includes(`workspace: "${root}"`) && sent[0].text.includes(`checkout: "${pr}"`))
  await until(() => focus.on === 'main', 'the review is shown again')
})

test('with no live session, a PR review’s findings go to a session of this review, else to a new agent in the PR’s checkout', async () => {
  const past = { main: [...otherPr, { sessionId: 's-mine', branch: 'feature' }], pr: [{ sessionId: 's-unknown', branch: 'fix/cart' }] }
  const none = await prReview({ past })
  assert.equal((await none.handOver()).result?.path, 'launch')
  assert.deepEqual([none.host.callsOf('agent.resume'), none.host.callsOf('agent.launch').map((c) => (c as { workspaceId: string }).workspaceId)], [[], ['pr']])
  await worker!.deactivate()
  const mine = await prReview({ past, review: { createdBy: { agent: 'claude', sessionId: 's-mine' } } })
  assert.equal((await mine.handOver()).result?.path, 'resume')
  assert.deepEqual(mine.host.callsOf('agent.resume').map((c) => (c as { sessionId: string }).sessionId), ['s-mine'])
})

test('the chip of a PR names the closed session a press resumes: one of this review, never another PR’s', async () => {
  const next = async (o: PrCase) => {
    await prReview({ noCheckout: true, ...o })
    const { next } = await worker!.request('agent.attach', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, start: false })
    await worker!.deactivate()
    return next
  }
  assert.equal(await next({ past: { main: otherPr } }), null)
  assert.equal(await next({ past: { main: [...otherPr, { sessionId: 's-mine', branch: 'feature' }] }, review: { createdBy: { agent: 'claude', sessionId: 's-mine' } } }), 'claude')
})

test('a question about a PR without a checkout of its own never resumes the session of another PR', async () => {
  const { host } = await prReview({ past: { main: otherPr }, noCheckout: true })
  const github = { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }
  assert.equal((await worker!.request('agent.ask', { github, prompt: 'why?' })).path, 'launch')
  assert.deepEqual(host.callsOf('agent.resume'), [])
})

const live = (terminalId: string, sessionId?: string): Seat => ({ terminalId, state: 'done', ...(sessionId ? { sessionId } : {}) })
const by = (sessionId: string) => ({ createdBy: { agent: 'claude', sessionId } })
/** Where the decisions of PR 7's review go: [path, terminal, workspace], and what a new agent is told: its folder is `not` on the PR's branch, or that is not known (`check`). */
const CASES: [string, PrCase, [string, string, string], told?: 'not' | 'check'][] = [
  ['no checkout of the PR: never the live agent of another PR beside the review', { noCheckout: true, live: { main: [live('t-other-pr')] } }, ['launch', 't-new', 'main folder'], 'not'],
  ['no checkout, and the session that wrote the review is closed beside another PR’s live one', { noCheckout: true, live: { main: [live('t-other-pr')] }, past: { main: [{ sessionId: 's-mine', branch: 'feature' }] }, review: by('s-mine') }, ['resume', 't-resumed', 'main folder']],
  ['open in the PR’s own checkout, another PR’s listed first, GitHub not loaded', { other: true, atHead: true, headRef: null, live: { other: [live('t-other-pr')], main: [live('t-pr')] } }, ['live', 't-pr', 'main folder']],
  ['another PR’s checkout listed first, and none known to be the PR’s', { other: true, headRef: null, live: { other: [live('t-other-pr')] } }, ['launch', 't-new', 'main folder'], 'check'],
  ['GitHub never loaded: the PR’s checkout is unknown, and the agent beside the review is not taken for the PR’s', { headRef: null, live: { main: [live('t-other-pr')], pr: [live('t-pr')] } }, ['launch', 't-new', 'main folder'], 'check'],
  ['open in the PR’s own checkout, one commit on, GitHub never loaded', { noCheckout: true, on: 'fix/cart', headRef: null }, ['launch', 't-new', 'main folder'], 'check'],
  ['on the PR’s branch, in a clone of the repository’s old name', { noCheckout: true, on: 'fix/cart', remote: 'https://github.com/o/old-name.git' }, ['launch', 't-new', 'main folder'], 'check'],
  ['a checkout known by its commit, on a branch of another name', { branch: 'work', atHead: 'pr' }, ['launch', 't-new', 'cart']],
  ['signed out since: the branch GitHub named before still finds the checkout', { live: { main: [live('t-other-pr')], pr: [live('t-pr')] } }, ['live', 't-pr', 'cart']],
  ['a repository renamed since the clone', { noCheckout: true, remote: 'https://github.com/o/old-name.git', live: { main: [live('t-mine', 's-mine')] }, review: by('s-mine') }, ['live', 't-mine', 'main folder']],
  ['a fork’s PR from its main: our main is not its checkout', { noCheckout: true, on: 'main', headRef: 'main', live: { main: [live('t-other-pr')] } }, ['launch', 't-new', 'main folder'], 'not'],
  ['two live agents in the checkout: the one that wrote the review', { live: { pr: [live('t-new-one'), live('t-mine', 's-mine')] }, review: by('s-mine') }, ['live', 't-mine', 'cart']],
  ['the one that wrote the review works, and the agent started from the chip is free', { noCheckout: true, chat: 't-chat', live: { main: [live('t-chat'), { ...live('t-mine', 's-mine'), state: 'working' }] }, review: by('s-mine') }, ['live', 't-mine', 'main folder']],
  ['the one that wrote the review is free, and so is a newer agent started from the chip', { chat: 't-chat', live: { pr: [{ ...live('t-chat'), stateStartedAt: 2 }, live('t-mine', 's-mine')] }, review: by('s-mine') }, ['live', 't-mine', 'cart']],
  ['the one that wrote the review is closed, and the agent started from the chip is live', { noCheckout: true, chat: 't-chat', live: { main: [live('t-chat')] }, past: { main: [{ sessionId: 's-mine', branch: 'feature' }] }, review: by('s-mine') }, ['resume', 't-resumed', 'main folder']],
  ['a live agent in the checkout whose session is of another branch', { live: { pr: [live('t-old', 's-other-pr')] }, past: { pr: [{ sessionId: 's-other-pr', branch: 'fix/other', running: true }] } }, ['launch', 't-new', 'cart']],
  ['a closed session of another branch in the checkout', { past: { pr: [{ sessionId: 's-other-pr', branch: 'fix/other' }] } }, ['launch', 't-new', 'cart']]
]
for (const [name, given, to, told] of CASES)
  test(`the agent of a PR review: ${name}`, async () => {
    const { host, handOver } = await prReview(given)
    const { result, error } = await handOver()
    assert.deepEqual([error, result?.path, result?.terminalId, result?.workspace], [undefined, ...to])
    const [start] = host.callsOf('agent.launch') as { prompt: string }[]
    const said = /(is not|not known to be) on the PR's branch: the review is about o\/r#7.*commit [0-9a-f]{40}/.exec(start?.prompt ?? '')
    assert.equal(said?.[1], told && { not: 'is not', check: 'not known to be' }[told])
  })

test('a question about a PR never resumes a session known to be of another branch, though its folder is on the PR’s now', async () => {
  const { host } = await prReview({ past: { pr: otherPr } })
  const github = { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }
  assert.equal((await worker!.request('agent.ask', { github, prompt: 'why?' })).path, 'launch')
  assert.deepEqual(host.callsOf('agent.resume'), [])
})

test('a session just resumed beside the review is waited for there, not looked for in the PR’s checkout', async () => {
  const seat = { ...live('t-resumed', 's-mine'), state: 'starting' }
  const { host, sent } = await prReview({ live: { main: [seat] } })
  const asked = worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?', terminalId: 't-resumed' })
  asked.catch(() => {})
  await until(() => host.callsOf('terminal.list').length > 0, 'it looks for the session')
  seat.state = 'done'
  assert.equal((await asked).terminalId, 't-resumed')
  assert.deepEqual(sent.map((x) => x.terminalId), ['t-resumed'])
})

/** PR 7 with its codex author closed beside the review, and "Open agent" just pressed: the author is resumed and does not report yet. */
async function justOpened(noCheckout?: true) {
  const main: (Seat & { agent?: string })[] = []
  const mine: Past = { sessionId: 's-mine', branch: 'feature', agent: 'codex' }
  const rig = await prReview({ ...(noCheckout ? { noCheckout } : {}), slowStart: true, live: { main }, past: { main: [mine] }, review: by('s-mine') })
  const github = { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }
  await worker!.request('agent.attach', { github, start: true })
  // As Orca tells it: the status, then a terminal with no agent in it once that ended.
  const status = (state: string) => worker!.emit('agent.status.changed', { workspaceId: 'main', paneKey: 'p', terminalId: 't-resumed', state: state as 'done', receivedAt: Date.now() })
  return { ...rig, github, mine, reports: () => (Object.assign(main[0]!, { state: 'done', agent: 'codex' }), status('done')), ends: () => void Object.assign(main[0]!, { state: 'starting' }) }
}
for (const noCheckout of [undefined, true] as const)
  test(`a question right after “Open agent” waits for the agent that was resumed, and the chip names it meanwhile (${noCheckout ? 'no checkout' : 'a checkout'} of the PR)`, async () => {
    const { host, sent, github, mine, reports } = await justOpened(noCheckout)
    mine.running = true
    assert.deepEqual((await worker!.request('agent.attach', { github, start: false })).agent, { terminalId: 't-resumed', agent: 'codex', state: 'working' })
    setTimeout(reports, 300)
    const { agent, terminalId } = await worker!.request('agent.ask', { github, prompt: 'why?' })
    assert.deepEqual([agent, terminalId, sent.map((x) => x.terminalId), host.callsOf('agent.launch')], ['codex', 't-resumed', ['t-resumed'], []])
  })

test('the agent just chosen opens anew, and not the closed session of another one or of another model; the same agent is resumed', async () => {
  // A launch with a model goes through Orca's command line: none here.
  const cli = process.env.ORCA_CLI_COMMAND
  process.env.ORCA_CLI_COMMAND = '/usr/bin/false'
  for (const [fresh, launches, resumes] of [[{ id: 'claude' }, 1, 0], [{ id: 'codex' }, 0, 1], [{ id: 'codex', model: 'gpt-5' }, 0, 0]] as const) {
    const mine: Past = { sessionId: 's-mine', branch: 'feature', agent: 'codex' }
    const { host } = await prReview({ slowStart: true, live: { main: [] }, past: { main: [mine] }, review: by('s-mine') })
    await worker!.request('agent.attach', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, start: true, agent: fresh.id, fresh }).catch((e: Error) => assert.match(e.message, /launchUnconfirmed/))
    assert.deepEqual([host.callsOf('agent.launch').length, host.callsOf('agent.resume').length], [launches, resumes], JSON.stringify(fresh))
    await worker!.deactivate()
  }
  if (cli === undefined) delete process.env.ORCA_CLI_COMMAND
  else process.env.ORCA_CLI_COMMAND = cli
})

const why = { id: 'q1', kind: 'question' as const, text: 'why?', at: '2026-01-01T00:00:00Z' }
const savedQuestion = async (file: string) => JSON.parse(await readFile(file, 'utf8')).findings[0].explain?.requests[0]
test('a finding’s question right after “Open agent” is in the file while it waits for the agent, and goes once', async () => {
  const { file, sent, github, reports } = await justOpened()
  const asked = worker!.request('agent.ask', { github, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: why, terminalId: 't-resumed' })
  asked.catch(() => {})
  await until(async () => !!(await savedQuestion(file)), 'the question is saved')
  assert.deepEqual([sent, (await savedQuestion(file)).recipientId], [[], 'codex'])
  await reports()
  await asked
  assert.deepEqual([sent.map((x) => x.terminalId), JSON.parse(await readFile(file, 'utf8')).findings[0].explain.requests.length], [['t-resumed'], 1])
})

test('a finding’s question that waited for an agent whose terminal then closed stays in the file, with why', async () => {
  const { file, sent, github, live } = await justOpened()
  const asked = assert.rejects(worker!.request('agent.ask', { github, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: why, terminalId: 't-resumed' }), /agent\.questionNoSession/)
  const aboutLines = assert.rejects(worker!.request('agent.ask', { github, prompt: 'why?' }), /agent\.questionNoSession/)
  await until(async () => !!(await savedQuestion(file)), 'the question is saved')
  await new Promise((ok) => setTimeout(ok, 500)) // both wait now
  live.main = []
  await Promise.all([asked, aboutLines])
  assert.deepEqual([sent, (await savedQuestion(file)).text], [[], 'why?'])
  assert.match((await savedQuestion(file)).error, /agent\.questionNoSession/)
})

test('a finding’s question to an agent that ended, its terminal still open, is refused at once', async () => {
  const { file, sent, github, reports, ends } = await justOpened()
  await reports()
  ends()
  const asked = worker!.request('agent.ask', { github, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: why, terminalId: 't-resumed' }).then(() => 'sent', (e: Error) => e.message)
  assert.match(await Promise.race([asked, new Promise<string>((ok) => setTimeout(ok, 4000, 'still waiting'))]), /agent\.questionNoSession/)
  assert.deepEqual(sent, [])
})

test('a question after the agent just opened has ended is not held up: its session is resumed again', async () => {
  const { host, github, reports, ends } = await justOpened()
  await reports()
  ends()
  await worker!.request('agent.attach', { github, start: true })
  assert.equal(host.callsOf('agent.resume').length, 2)
})

test('a hand-off right after “Open agent” goes to the author that was resumed, not to a second copy of it', async () => {
  const { host, handOver, reports } = await justOpened()
  setTimeout(reports, 300)
  assert.equal((await handOver()).result?.terminalId, 't-resumed')
  assert.equal(host.callsOf('agent.resume').length, 1)
})

test('a hand-off sent while the agent is on its way goes to that one, not to a second one', async () => {
  let opened!: (out: object) => void
  const main: Seat[] = []
  const { host, handOver } = await prReview({ noCheckout: true, live: { main }, launch: () => new Promise((ok) => { opened = ok }) })
  const first = worker!.request('agent.attach', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, start: true })
  await until(() => host.callsOf('agent.launch').length === 1, 'agent.launch')
  const handed = handOver()
  await new Promise((ok) => setTimeout(ok, 300))
  main.push(live('t-new'))
  opened({ terminalId: 't-new' })
  await first
  assert.equal((await handed).result?.terminalId, 't-new')
  assert.equal(host.callsOf('agent.launch').length, 1)
})

/** PR 7 with its claude author attached and at work, and Codex just chosen in the menu. */
async function switched(before?: (rig: Awaited<ReturnType<typeof prReview>>) => Promise<unknown>) {
  const main: (Seat & { agent?: string })[] = [{ ...live('t-old', 's-author'), state: 'working' }]
  const rig = await prReview({ noCheckout: true, live: { main }, review: by('s-author'), launch: () => (main.push({ ...live('t-new'), agent: 'codex' }), { terminalId: 't-new' }) })
  await before?.(rig)
  const github = { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }
  const attach = async (fresh?: { id: string; model?: string }) => (await worker!.request('agent.attach', { github, start: !!fresh, ...(fresh ? { fresh } : {}) })).agent?.terminalId
  await attach({ id: 'codex' })
  return { ...rig, main, github, attach, ask: async (more = {}) => (await worker!.request('agent.ask', { github, prompt: 'why?', ...more })).terminalId }
}
test('with an agent attached, the one chosen opens new and gets the questions about lines; the old one stays', async () => {
  const { ask, attach, main, host } = await switched()
  assert.deepEqual([await attach(), await ask(), main.map((a) => a.terminalId), host.callsOf('agent.resume')], ['t-new', 't-new', ['t-old', 't-new'], []])
})
test('the agent chosen gets the question about a finding', async () => {
  const { ask, file, sent } = await switched()
  assert.equal(await ask({ review: { tags: await tagsOf(file) }, findingId: 'f1', request: why }), 't-new')
  // It knows nothing of the talk before: the text names the review's file and the finding.
  assert.ok(sent[0].text.includes(JSON.stringify(file)) && sent[0].text.includes('"findingId":"f1"'))
})
test('the agent chosen gets the decisions, not the review’s author', async () => {
  const { handOver, sent, file } = await switched()
  assert.equal((await handOver()).result?.terminalId, 't-new')
  assert.ok(sent[0].text.includes(file))
})
test('the agent chosen is still the review’s in a tab opened again and after the worker started again', async () => {
  const { attach, host, file } = await switched()
  await worker!.deactivate()
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
  assert.equal(await attach(), 't-new')
})
test('an answer the old agent still owes comes in after another one was chosen', async () => {
  const { file, ask } = await switched(async ({ file }) => {
    await worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: why, terminalId: 't-old' })
  })
  assert.equal(await ask(), 't-new')
  const r = JSON.parse(await readFile(file, 'utf8'))
  Object.assign(r.findings[0].explain.requests[0], { answeredAt: '2026-01-01T00:01:00Z' })
  await writeFile(file, JSON.stringify(r))
  const tag = (await tagsOf(file))[0]
  worker!.emit('agent.status.changed', { workspaceId: 'main', paneKey: 'p', terminalId: 't-old', state: 'done', receivedAt: Date.now() })
  await until(() => worker!.posts.some((p) => p.event === 'review.diskChanged' && (p.payload as { tag: string }).tag === tag), 'the page is told of the answer')
  assert.equal((await savedQuestion(file)).error, undefined)
})
test('once the terminal of the agent chosen is closed, the review’s author gets the questions again', async () => {
  const { ask, main } = await switched()
  assert.equal(await ask(), 't-new')
  main.pop()
  assert.equal(await ask(), 't-old')
})
test('the agent chosen again while it is attached is shown, and no second one opens; another model opens anew', async () => {
  const { attach, host } = await switched()
  assert.equal(await attach({ id: 'codex' }), 't-new')
  assert.deepEqual([host.callsOf('agent.launch').length, host.callsOf('terminal.focus')], [1, [{ terminalId: 't-new' }]])
  const cli = process.env.ORCA_CLI_COMMAND
  process.env.ORCA_CLI_COMMAND = '/usr/bin/false'
  await assert.rejects(attach({ id: 'codex', model: 'gpt-5' }), /launchUnconfirmed/)
  if (cli === undefined) delete process.env.ORCA_CLI_COMMAND
  else process.env.ORCA_CLI_COMMAND = cli
})

test('back to the agent attached before, still open in its terminal: it is attached again, and no new one opens', async () => {
  const { attach, ask, host, sent } = await switched()
  assert.deepEqual([await attach({ id: 'claude' }), [...sent], await ask(), host.callsOf('agent.launch').length], ['t-old', [], 't-old', 1])
  assert.deepEqual([await attach({ id: 'codex' }), await ask(), host.callsOf('agent.launch').length], ['t-new', 't-new', 1])
})

test('a terminal in which no agent reported for a minute is not waited for', async () => {
  const { host, github } = await justOpened()
  const now = Date.now
  Date.now = () => now() + 61_000
  try {
    await worker!.request('agent.attach', { github, start: true })
  } finally {
    Date.now = now
  }
  assert.equal(host.callsOf('agent.resume').length, 2)
})

test('the second question goes to the agent the first one started, not to one more', async () => {
  const seats: Record<string, Seat[]> = { main: [live('t-other-pr')] }
  const { host, sent } = await prReview({ noCheckout: true, live: seats })
  const ask = () => worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?' })
  assert.equal((await ask()).terminalId, 't-new')
  seats.main!.push(live('t-new'))
  assert.equal((await ask()).terminalId, 't-new')
  assert.deepEqual([host.callsOf('agent.launch').length, sent.map((x) => x.terminalId)], [1, ['t-new']])
})

test('asking again waits for the first agent while it works, also in another folder than the PR’s checkout', async () => {
  const at = '2026-01-01T00:00:00Z'
  const asked = { id: 'f1', severity: 'major', file: 'src/a.ts', line: 2, title: 'T', message: 'M', thread: [], decision: { state: 'accepted', at, sentAt: at, submitted: true } }
  const { file, sent } = await prReview({
    branch: 'pr-7', // found by its name alone
    live: { main: [{ terminalId: 't-first', state: 'working' }], pr: [live('t-pr')] },
    review: { status: 'submitted', findings: [asked], handoff: { at, path: 'live', agent: 'claude', terminalId: 't-first', workspace: 'main folder', key: submissionKey({ findings: [asked] } as never) } }
  })
  await worker!.request('review.handoff', { tags: await tagsOf(file), again: true, of: { id: 'rev-7', title: 'PR 7' } as never })
  await until(() => worker!.posts.some((p) => p.event === 'handoff.done'), 'the hand-off ends', 8000)
  assert.match((worker!.posts.find((p) => p.event === 'handoff.done')!.payload as { error?: string }).error ?? '', /handoff\.working/)
  assert.deepEqual(sent, [])
})

test('a worker starting with a handed-over question asks again only once the agent stopped', async () => {
  const at = '2026-01-01T00:00:00Z'
  const f = { id: 'f1', severity: 'major', file: 'src/a.ts', line: 2, title: 'T', message: 'M', thread: [{ id: 'q', from: 'human', text: 'Why?', at, handoff: true }] }
  const { file, sent, live: seats } = await prReview({
    live: { pr: [{ terminalId: 't-pr', state: 'working' }] },
    review: { status: 'done', findings: [f], handoff: { at, path: 'live', agent: 'claude', terminalId: 't-pr', workspace: 'cart', key: 'v6;f1:open:ask@q', send: 'first' } }
  })
  const retry = async () => {
    const before = worker!.posts.length
    await worker!.request('review.handoff', { tags: await tagsOf(file), again: true, of: { id: 'rev-7', title: 'PR 7' } as never })
    const done = () => worker!.posts.slice(before).find((p) => p.event === 'handoff.done')
    await until(() => !!done(), 'the question hand-off ends', 8000)
    return done()!.payload as { error?: string; result?: { already?: boolean } }
  }
  assert.match((await retry()).error ?? '', /handoff\.working/)
  assert.equal(sent.length, 0)
  seats.pr = [live('t-pr')]
  const done = await retry()
  assert.equal(done.error, undefined)
  assert.equal(done.result?.already, undefined)
  assert.deepEqual(sent.map((s) => s.terminalId), ['t-pr'])
})

test('the status item asks the PR’s agent for the next round, and tells it which folder the earlier one is in', async () => {
  const at = '2026-01-01T00:00:00Z'
  const { root, file, sent } = await prReview({ live: { main: [live('t-other-pr')], pr: [live('t-pr')] }, review: { status: 'done', findings: [], handoff: { at, path: 'launch', agent: 'claude', terminalId: 't-gone', workspace: 'main folder', key: '' } } })
  await worker!.request('review.status', { text: '0/0', review: { title: 'PR 7', findingIds: [], id: 'rev-7', tags: await tagsOf(file) }, tone: 'success' })
  await worker!.command('review.openLatest')
  await until(() => sent.length > 0, 'an agent is asked')
  assert.deepEqual([sent[0]!.terminalId, sent[0]!.text.includes(`previousWorkspace "${root}"`)], ['t-pr', true])
})

test('the next round of a PR review is asked of the PR’s live session, not of another PR’s', async () => {
  const at = '2026-01-01T00:00:00Z'
  const done = { status: 'done', findings: [], handoff: { at, path: 'resume', agent: 'claude', sessionId: 's-other-pr', terminalId: 't-gone', workspace: 'main folder', key: '' } }
  const { file, host, sent } = await prReview({ live: { pr: [{ terminalId: 't-pr', state: 'done' }] }, past: { main: otherPr }, review: done })
  await worker!.request('review.bind', { title: 'PR 7', findingIds: [], id: 'rev-7', tags: await tagsOf(file) })
  await worker!.request('review.again', { tags: await tagsOf(file) })
  await until(() => sent.length > 0 || host.callsOf('agent.resume').length > 0, 'an agent is asked')
  assert.deepEqual([host.callsOf('agent.resume'), sent.map((x) => x.terminalId)], [[], ['t-pr']])
})

test('a next round with no checkout of the PR is asked for its current head, not for the commit before the fixes', async () => {
  const done = { status: 'done', findings: [], handoff: { at: '2026-01-01T00:00:00Z', path: 'launch', agent: 'claude', terminalId: 't-gone', workspace: 'main folder', key: '' } }
  const { file, host } = await prReview({ noCheckout: true, review: done })
  await worker!.request('review.again', { tags: await tagsOf(file) })
  await until(() => host.callsOf('agent.launch').length > 0, 'an agent is started')
  const { prompt } = host.callsOf('agent.launch')[0] as { prompt: string }
  assert.deepEqual([/current head of o\/r#7/.test(prompt), prompt.includes('a'.repeat(40)), prompt.includes('make any change')], [true, false, false])
})

const HOUR = 3600_000
/** The clock an hour on; Orca then tells of a status, which wakes every wait. */
async function hourLater(since: number) {
  mock.timers.reset()
  mock.timers.enable({ apis: ['Date'] }); mock.timers.tick(since + HOUR)
  for (let i = 0; i < 3; i++) {
    await worker!.emit('agent.status.changed', { workspaceId: 'main', paneKey: 'p', terminalId: 't-a', state: 'done', receivedAt: Date.now() })
    await new Promise((ok) => setTimeout(ok, 100))
  }
}
for (const [name, seat, restart, error] of [
  ['its session still works', { state: 'working' }, false, undefined],
  ['its session still works and the worker started again', { state: 'working' }, true, undefined],
  ['its session asks the person', { state: 'blocked' }, false, undefined],
  ['its turn ended a moment ago', { stateStartedAt: HOUR - 2000 }, false, undefined],
  ['its turn ended', { stateStartedAt: HOUR - 6000 }, false, /live\.noAnswer/],
  ['the text started no turn', {}, false, /live\.noAnswer/],
  ['the agent left its terminal before it was seen at work', { state: 'starting' }, false, /agent\.questionNoSession/],
  ['the worker started again and the terminal is gone', undefined, true, /agent\.questionNoSession/]
] as const)
  test(`a finding’s question after an hour: ${name}`, async () => {
    const seats: Seat[] = [live('t-a', 's-a')]
    const { file, host } = await prReview({ noCheckout: true, live: { main: seats }, review: by('s-a') })
    const since = Date.now()
    await worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: { ...why, agent: true }, terminalId: 't-a' })
    if (seat) Object.assign(seats[0]!, seat, 'stateStartedAt' in seat ? { stateStartedAt: since + seat.stateStartedAt } : {})
    else seats.length = 0
    if (restart) {
      await worker!.deactivate()
      worker = await mountWorker(main, { host })
      await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
    }
    await hourLater(since)
    // Counted: the clock stands still here, so a wait by time would never end.
    for (let i = 0; error && i < 40 && !(await savedQuestion(file)).error; i++) await new Promise((ok) => setTimeout(ok, 50))
    const ended = (await savedQuestion(file)).error
    if (error) assert.match(ended ?? 'still waiting', error)
    else assert.equal(ended, undefined)
  })

/** PR 7 with two agents at work, and its finding's question sent to `t-a`. */
async function questionToA() {
  const a: Seat = { ...live('t-a', 's-a'), state: 'working' }, b: Seat = { ...live('t-b', 's-b'), state: 'working' }
  const { file, host } = await prReview({ noCheckout: true, live: { main: [b, a] }, review: by('s-a') })
  await worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: { ...why, agent: true }, terminalId: 't-a' })
  const turns = async (seat: Seat, state: string) => {
    seat.state = state
    await worker!.emit('agent.status.changed', { workspaceId: 'main', paneKey: 'p', terminalId: seat.terminalId, state: state as 'working', receivedAt: Date.now() })
  }
  const told = () => worker!.posts.filter((p) => p.event === 'ask.asking').map((p) => p.payload)
  return { a, b, file, host, turns, told }
}
const ASKING = { id: why.id, terminalId: 't-a' }, GOES_ON = { id: why.id }
test('a finding’s question says that its own agent asks the person, not another one, and when that is over', async () => {
  const { a, b, turns, told } = await questionToA()
  const next = async (what: string) => {
    const before = told().length
    await until(() => told().length > before, what, 9000)
    return told().at(-1)
  }
  await turns(b, 'waiting')
  assert.deepEqual(await next('a look while another agent asks'), GOES_ON)
  for (const state of ['waiting', 'blocked']) {
    await turns(a, state)
    await until(() => 'terminalId' in (told().at(-1) as object), `told of ${state}`)
    assert.deepEqual(told().at(-1), ASKING)
    await turns(a, 'working')
    await until(() => !('terminalId' in (told().at(-1) as object)), 'told that it is over')
    assert.deepEqual(told().at(-1), GOES_ON)
  }
  // An editor that missed it hears it again, without an event.
  assert.deepEqual(await next('the next look'), GOES_ON)
})
test('an agent that asks without an event is found at the next look, stays so while Orca cannot tell, and the sign goes with the answer', async () => {
  const { a, file, host, told } = await questionToA()
  a.state = 'waiting'
  await until(() => told().length > 0, 'told without an event', 9000)
  assert.deepEqual(told()[0], ASKING)
  let looks = 0
  host.respond('agents.list', () => { looks++; throw new Error('not now') })
  await until(() => looks > 0, 'a look that Orca does not answer', 9000)
  await new Promise((ok) => setTimeout(ok, 100))
  assert.ok(told().every((x) => 'terminalId' in (x as object)), 'not knowing is not going on')
  const review = JSON.parse(await readFile(file, 'utf8'))
  review.findings[0].explain.requests[0].answeredAt = new Date().toISOString()
  await writeFile(file, JSON.stringify(review))
  await until(() => !('terminalId' in (told().at(-1) as object)), 'told that it is over', 9000)
})
test('a question that ends before the next worker looked at it is said to ask no more', async () => {
  const { file, host } = await questionToA()
  await worker!.deactivate()
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
  const review = JSON.parse(await readFile(file, 'utf8'))
  review.findings[0].explain.requests[0].answeredAt = new Date().toISOString()
  await writeFile(file, JSON.stringify(review))
  const told = () => worker!.posts.filter((p) => p.event === 'ask.asking').map((p) => p.payload)
  await until(() => told().length > 0, 'told at its end', 9000)
  assert.deepEqual(told(), [GOES_ON])
})
test('the next worker says of a question sent before it whether its agent asks', async () => {
  const { a, file, host } = await questionToA()
  await worker!.deactivate()
  worker = await mountWorker(main, { host })
  a.state = 'waiting'
  await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
  const told = () => worker!.posts.filter((p) => p.event === 'ask.asking').map((p) => p.payload)
  await until(() => told().length > 0, 'told by the next worker', 9000)
  assert.deepEqual(told()[0], ASKING)
})
test('a question about lines learns at its next look whether its own agent asks the person, or that Orca cannot tell', async () => {
  const { a, b, host, turns } = await questionToA()
  const look = async () => (await worker!.request('ask.replies', { ids: ['q-a', 'q-b'], sessions: [{ id: 'q-a', terminalId: 't-a', since: Date.now() }, { id: 'q-b', terminalId: 't-b', since: Date.now() }] }) as { asking?: Record<string, boolean> }).asking
  assert.deepEqual(await look(), { 'q-a': false, 'q-b': false })
  await turns(a, 'waiting')
  assert.deepEqual(await look(), { 'q-a': true, 'q-b': false })
  await turns(b, 'blocked')
  await turns(a, 'working')
  assert.deepEqual(await look(), { 'q-a': false, 'q-b': true })
  host.respond('agents.list', () => { throw new Error('not now') })
  await turns(a, 'working')
  await turns(b, 'blocked')
  assert.deepEqual(await look(), {})
})

test('a question about lines ends once nobody works on it, also when its worker is gone or no agent ever reported', async () => {
  const seats: Seat[] = []
  let unavailable = false
  const { host, file } = await prReview({ noCheckout: true, live: { main: seats }, workspaceListUnavailable: () => unavailable, launch: () => (seats.push({ terminalId: 't-a', state: 'starting' }), { terminalId: 't-a' }) })
  const since = Date.now()
  await worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?', id: 'q-1' })
  const ended = async () => (await worker!.request('ask.replies', { ids: ['q-1'], sessions: [{ id: 'q-1', terminalId: 't-a', since }] }) as { ended?: string[] }).ended
  assert.deepEqual(await ended(), [], 'it starts')
  await hourLater(since)
  assert.deepEqual(await ended(), ['q-1'], 'no agent reported')
  Object.assign(seats[0]!, { state: 'working' })
  for (const on of [[], ['q-1']]) {
    await worker!.deactivate()
    mock.timers.reset()
    worker = await mountWorker(main, { host })
    await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
    await hourLater(since + HOUR * (1 + on.length)) // past the last round's shared look
    if (!on.length) {
      unavailable = true
      assert.deepEqual(await ended(), [], 'a failed workspace lookup leaves the question waiting')
      unavailable = false
    }
    assert.deepEqual(await ended(), on)
    seats.length = 0
    mock.timers.tick(5000)
  }
})

test('after a worker restart, a remote workspace Orca cannot look into, or a list it cuts, does not keep a question about lines waiting', async () => {
  const { root, host, file } = await prReview({ noCheckout: true, live: { main: [] } })
  await worker!.deactivate()
  host.respond('workspace.list', { workspaces: [{ id: 'far', kind: 'worktree', name: 'far', path: '/far', branch: 'x', hostId: 'ssh:box' }, { id: 'main', kind: 'worktree', name: 'main folder', path: root, branch: 'feature', hostId: 'local' }], truncated: true })
  host.respond('agents.list', ({ workspaceId }: { workspaceId?: string }) => { if (workspaceId === 'far') throw new Error('not connected'); return { agents: [] } })
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
  const out = await worker.request('ask.replies', { ids: ['q-1'], sessions: [{ id: 'q-1', terminalId: 't-gone', since: 1 }] }) as { ended?: string[] }
  assert.deepEqual(out.ended, ['q-1'])
})

test('a question about lines whose session cannot be looked up is not searched for again by every tab each second', async () => {
  const { host, file } = await prReview({ noCheckout: true, live: { main: [] } })
  await worker!.deactivate()
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
  host.respond('agents.list', () => { throw new Error('unavailable') })
  const look = async () => (await worker!.request('ask.replies', { ids: ['q-2'], sessions: [{ id: 'q-2', terminalId: 't-lost', since: 1 }] }) as { ended?: string[] }).ended
  assert.deepEqual(await look(), [])
  const calls = host.callsOf('agents.list').length
  assert.deepEqual([await look(), await look(), host.callsOf('agents.list').length], [[], [], calls])
})

test('a finding’s question whose record cannot be read waits, and is watched again once the tab binds', async () => {
  const seats: Seat[] = [live('t-a', 's-a')]
  const { file, host } = await prReview({ noCheckout: true, live: { main: seats }, review: by('s-a') })
  await worker!.request('agent.ask', { github: { owner: 'o', repo: 'r', number: 7, headRef: 'fix/cart' }, prompt: 'why?', review: { tags: await tagsOf(file) }, findingId: 'f1', request: { ...why, agent: true }, terminalId: 't-a' })
  await worker!.deactivate()
  seats.length = 0
  worker = await mountWorker(main, { host })
  host.respond('storage.get', () => { throw new Error('storage unavailable') })
  const bind = async () => worker!.request('review.bind', { title: 'PR 7', findingIds: ['f1'], id: 'rev-7', tags: await tagsOf(file) })
  await bind()
  await new Promise((ok) => setTimeout(ok, 300))
  assert.equal((await savedQuestion(file)).error, undefined)
  host.respond('storage.get', ({ key }: { key: string }) => ({ value: host.data().storage[key] ?? null }))
  await bind()
  await until(async () => /questionNoSession/.test((await savedQuestion(file)).error), 'the question ends', 9000)
})

test('a next round whose workspace was deleted meanwhile is given up', async () => {
  const done = { status: 'done', findings: [], handoff: { at: '2026-01-01T00:00:00Z', path: 'launch', agent: 'claude', terminalId: 't-pr', workspace: 'cart', key: '' } }
  const { file, host, sent, pr } = await prReview({ live: { pr: [live('t-pr')] }, review: done })
  await worker!.request('review.again', { tags: await tagsOf(file) })
  await until(() => sent.length > 0, 'the agent is asked')
  await rm(pr, { recursive: true })
  host.respond('agents.list', () => { throw new Error('no such workspace') })
  await worker!.emit('agent.status.changed', { workspaceId: 'pr', paneKey: 'p', terminalId: 't-pr', state: 'done', receivedAt: Date.now() })
  await until(() => worker!.posts.some((p) => p.event === 'review.againEnded' && !!(p.payload as { error?: string }).error), 'the wait ends', 5000)
})
