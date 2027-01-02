// 다시 리뷰 요청: a finished round asks the agent session that wrote it for the next one, once, and the new
// round (linked to the earlier one, decisions carried by the ledger) opens by itself.
import { REVIEW_EXT } from './build.mjs'
import { writeFileSync } from 'node:fs'
import { mock } from 'node:test'
import { mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { callTool } from '../mcp/tools'
import { reduce, roundDone, submissionKey } from './decisions'
import { parseReview, serializeReview, type Review } from './format'
import { usedVerdictHost as mockHost, makeRepo, strict, until, tagsOf } from './test-repo'
import * as main from './worker'
import { setLocale } from './i18n'

setLocale('ko')
let worker: TestWorker | undefined
let cleanup: string | undefined
afterEach(async () => {
  mock.timers.reset()
  await worker?.deactivate()
  worker = undefined
  if (cleanup) await rm(cleanup, { recursive: true, force: true, maxRetries: 5 })
})
// Run inside a Claude Code session or not, reviews here record no session of their own.
delete process.env.CLAUDE_CODE_SESSION_ID
const at = '2026-12-18T10:00:00Z'
const caps = (o: Record<string, unknown> = {}) => strict({ id: 'caps', file: 'src/a.ts', line: 2, severity: 'warning', title: '대문자 TWO가 그대로 화면에 나갑니다', shortTitle: 'TWO가 대문자', message: 'm', ...o }, 'TWO')
/** A round the person submitted and its agent finished: the one `review.again` asks a next round for. */
function finished(r: Review, sessionId: string) {
  const sent = { ...reduce(reduce(r, { type: 'dismiss', ids: ['caps'], reason: 'intended', at }).review, { type: 'submit', at }).review, status: 'done' as const }
  return { ...sent, handoff: { at, path: 'live' as const, agent: 'claude', sessionId, terminalId: 't-1', workspace: 'feature', key: submissionKey(sent) } }
}
const call = (root: string, name: string, args: Record<string, unknown>) => callTool(name, args, { cwd: root }) as Promise<{ path: string; dropped?: { id: string }[] }>

test('a finished round: the status item asks the same session for the next round once, which opens by itself and carries the decisions', async () => {
  const { root, git } = await makeRepo()
  cleanup = root
  const first = await call(root, 'review_create', { id: 'self-review-pr-1-0118077b9695', title: 'X', repo: { base: 'main', head: 'feature' }, findings: [caps(), caps({ id: 'four', line: 4, quote: 'four', title: '네 번째 줄이 새로 생겼습니다', shortTitle: 'four' })], createdBy: { agent: 'claude', sessionId: 's-review' } })
  // The person dismisses one, accepts one, hands it over; the agent reports the fix; the round is done.
  const made = parseReview(await readFile(first.path, 'utf8'))
  if (!made.ok) throw new Error(made.errors.join('\n'))
  let r = reduce(made.review, { type: 'dismiss', ids: ['caps'], reason: 'intended', at }).review
  r = reduce(reduce(r, { type: 'accept', ids: ['four'], at }).review, { type: 'submit', at }).review
  r = { ...r, status: 'done', handoff: { at, path: 'live', agent: 'claude', sessionId: 's-review', terminalId: 't-1', workspace: 'feature', key: submissionKey(r) } }
  r = { ...r, findings: r.findings.map((f) => (f.id === 'four' ? { ...f, fix: { base: 'abc1234', at, read: at, hunks: [] } } : f)) }
  await writeFile(first.path, serializeReview(r))
  await call(root, 'review_get_decisions', { id: 'self-review-pr-1-0118077b9695' }) // records the ledger, as the fix agent does
  assert.ok(roundDone(r))
  const sent: { terminalId: string; text: string }[] = []
  let focused = 'ws-1'
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': () => (focused === 'ws-1' ? { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] } : { workspaceId: 'ws-x', branch: 'x', displayName: 'x', terminals: [] }),
      'notifications.show': { delivered: true },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      'agents.list': { agents: [{ terminalId: 't-other', title: 'x', agent: 'codex', state: 'done', stateStartedAt: 9, sessionId: 's-other' }, { terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }] },
      'terminal.sendText': (p: { terminalId: string; text: string }) => (sent.push(p), { accepted: true })
    }
  })
  worker = await mountWorker(main, { host })
  // No editor open: the finished round opens and the item offers the next round.
  assert.match(String(await worker.command('review.openLatest')), /리뷰 다시 요청/)
  assert.equal(sent.length, 0)
  // Its editor reports; the next click asks the session that wrote it (not the newer codex one).
  await worker.request('review.bind', { title: 'X', findingIds: ['caps', 'four'], workspacePath: root, tags: await tagsOf(first.path) }, { panel: 'review-tour' })
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: { title: 'X', findingIds: ['caps', 'four'], tags: await tagsOf(first.path) } }, { panel: 'review-tour' })
  assert.match(String(await worker.command('review.openLatest')), /에이전트가 다시 리뷰하는 중/)
  assert.match(String(await worker.command('review.openLatest')), /에이전트가 다시 리뷰하는 중/, 'a second click while it works sends nothing')
  await until(() => sent.length > 0, 'the next-round prompt is sent')
  await new Promise((r) => setTimeout(r, 50)) // before a "nothing more" check: load can only make it pass wrongly
  assert.equal(sent.length, 1)
  assert.equal(sent[0].terminalId, 't-review')
  const head = (await git('rev-parse', 'HEAD')).trim().slice(0, 12)
  const id = `self-review-pr-1-${head}`
  assert.ok(sent[0].text.includes(`id "${id}" and previous "self-review-pr-1-0118077b9695" (the earlier round), previousPath "${first.path}"`) && sent[0].text.includes('review_get_ledger'), sent[0].text)
  const later = Date.now() + 30 * 60_000 + 1
  mock.timers.enable({ apis: ['Date'] })
  mock.timers.tick(later)
  // The agent follows the prompt: the dismissed finding stays decided (dropped), the new round links back, and it opens.
  const next = await call(root, 'review_create', { id, previous: 'self-review-pr-1-0118077b9695', title: 'X', repo: { base: 'main', head: 'feature' }, findings: [caps({ id: 'upper' }), caps({ id: 'four', line: 4, quote: 'four', title: '네 번째 줄이 새로 생겼습니다', shortTitle: 'four' })] })
  assert.deepEqual(next.dropped?.map((d) => d.id), ['upper'])
  const round2 = parseReview(await readFile(next.path, 'utf8'))
  assert.ok(round2.ok && round2.review.previous === 'self-review-pr-1-0118077b9695')
  const rel = join('.orca', 'reviews', `${id}${REVIEW_EXT}`)
  // Its turn ends while the person is in another workspace: the round opens at once (no 15 s fallback
  // tick), and they are told, once.
  focused = 'ws-x'
  await worker.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state: 'done', receivedAt: Date.now() })
  await until(() => (host.callsOf('editor.open').at(-1) as { path?: string } | undefined)?.path === rel, 'the next round opens on the status event', 5_000)
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-1', path: rel })
  assert.deepEqual(host.callsOf('notifications.show'), [{ title: '에이전트가 새 리뷰를 작성했어요', body: 'X · feature' }])
  assert.equal(sent.length, 1)
  assert.deepEqual(worker.refusals, [])
})

test('a re-review agent that waits for input, then exits without the review: the item says so with its last lines, and its click opens that terminal', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const first = await call(root, 'review_create', { id: 'self-review-pr-2-0118077b9695', title: 'Y', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const made = parseReview(await readFile(first.path, 'utf8'))
  if (!made.ok) throw new Error(made.errors.join('\n'))
  await writeFile(first.path, serializeReview(finished(made.review, 's-review')))
  type State = 'blocked' | 'done' | 'waiting' | 'working'
  let agents = [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done' as State, stateStartedAt: 1, sessionId: 's-review' }]
  let shown = false
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'notifications.show': { delivered: true },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      'terminal.focus': () => ({ focused: shown }),
      'terminal.read': { lines: ['╭────╮', '│ > │', 'Error: review_create failed: quote mismatch', '? for shortcuts', ''], truncated: false },
      'agents.list': () => ({ agents }),
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  const review = { title: 'Y', findingIds: ['caps'], tags: await tagsOf(first.path) }
  await worker.request('review.bind', review, { panel: 'review-tour' })
  await assert.rejects(worker.request('review.again', { ...review, of: { id: 'round-0', title: 'Y', findings: [] } }, { panel: 'review-tour' }), /handoff\.otherReview/)
  await worker.request('review.again', review, { panel: 'review-tour' })
  type Item = { text: string; tone?: string; tooltip: string }
  const last = () => host.callsOf('statusBar.update').at(-1) as Item | undefined
  const itemWhen = async (ok: (i: Item | undefined) => boolean) => {
    await until(() => ok(last()), 'the status item changes')
    return last()!
  }
  const status = (state: State) => worker!.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state, receivedAt: Date.now() })
  // The prompt is in its terminal before the agent stops on a question (one asking before it would not be typed into).
  await until(() => host.callsOf('terminal.sendText').length > 0, 'the prompt is typed')
  agents = [{ ...agents[0], state: 'blocked' as State }]
  await status('blocked')
  const blocked = await itemWhen((i) => i?.tone === 'warning')
  assert.match(blocked.text, /claude/)
  // An editor's report doesn't cover it.
  const calls = host.callsOf('statusBar.update').length
  await worker.request('review.status', { text: 'x', tone: 'neutral', review }, { panel: 'review-tour' })
  assert.equal(host.callsOf('statusBar.update').length, calls)
  agents = [{ ...agents[0], state: 'working' as State }]
  await status('working')
  agents = []
  await status('done')
  // The agent's last lines with letters in them, the TUI's box and prompt left out.
  const said = await itemWhen((i) => !!i?.tooltip.includes('quote mismatch'))
  assert.ok(said.tooltip.includes('Error: review_create failed: quote mismatch / ? for shortcuts') && !said.tooltip.includes('╭'), said.tooltip)
  assert.ok((worker.posts.find((p) => p.event === 'review.againEnded')?.payload as { error?: string } | undefined)?.error, 'the editor that asked is told')
  // A newer focus wins: the click stays on the call and asks for nothing else (no new round).
  const typed = host.callsOf('terminal.sendText').length
  assert.equal(await worker.command('review.openLatest'), 'The agent terminal was not shown')
  assert.equal(host.callsOf('terminal.sendText').length, typed)
  shown = true
  await worker.command('review.openLatest')
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 't-review' }, { terminalId: 't-review' }])
})

test('two agents need the person: the item shows the blocked one first and how many more, and each click reaches the next', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const out = await call(root, 'review_create', { id: 'self-review-pr-3-0118077b9695', title: 'A', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-a' } })
  const p = parseReview(await readFile(out.path, 'utf8'))
  if (!p.ok) throw new Error(p.errors.join('\n'))
  await writeFile(out.path, serializeReview(finished(p.review, 's-a')))
  // A Markdown-only self-review newer than it: the status item hands it to the newest idle agent (b).
  const dir = join(root, '_workspace', 'code-review', 'pr-4')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '06_verified_findings.md'), '# x\n')
  const later = new Date(Date.now() + 5000)
  await utimes(join(dir, '06_verified_findings.md'), later, later)
  type State = 'blocked' | 'done' | 'waiting' | 'working'
  const row = (id: string, state: State) => ({ terminalId: `t-${id}`, title: 'claude', agent: 'claude', state, stateStartedAt: id === 'b' ? 2 : 1, sessionId: `s-${id}` })
  let agents = [row('a', 'done'), row('b', 'done')]
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'notifications.show': { delivered: true },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      'terminal.focus': { focused: true },
      'terminal.read': { lines: ['done'], truncated: false },
      'agents.list': () => ({ agents }),
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  // A's tab asks for its next round (session a); the item's click converts the Markdown (b). One worker has one tab here.
  const tab = { title: 'A', findingIds: ['caps'], tags: await tagsOf(out.path) }
  await worker.request('review.bind', tab)
  await worker.request('review.again', tab)
  await worker.command('review.openLatest')
  const status = () => worker!.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-a', state: 'working', receivedAt: Date.now() })
  const tip = async (ok: (s: string) => boolean) => {
    await until(() => ok(String((host.callsOf('statusBar.update').at(-1) as { tooltip?: string } | undefined)?.tooltip)), 'the status item tooltip changes')
    return String((host.callsOf('statusBar.update').at(-1) as { tooltip?: string }).tooltip)
  }
  // Each job looks once per change (the next change waits for that), as Orca's status events are spaced.
  const looked = async (n: number) => {
    await until(() => host.callsOf('agents.list').length >= n, `${n} agents.list looks`)
  }
  await looked(6) // two deliveries (a look to find the agent, one right before typing), then each job's first look
  // a blocks, then b (newer) exits without its review.
  agents = [row('a', 'blocked'), row('b', 'working')]
  await status()
  await looked(8)
  agents = [row('a', 'blocked')]
  await status()
  const both = await tip((s) => s.split('\n').length === 2)
  assert.equal(both.split('\n').length, 2, 'the second one is listed under the first')
  await worker.command('review.openLatest')
  await worker.command('review.openLatest')
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 't-a' }, { terminalId: 't-b' }])
})

test('the status item on a tab whose file is gone opens the newest review without asking for a round', async () => {
  const { root } = await makeRepo()
  cleanup = root
  // B: a finished round in the same workspace. It opens without another round.
  const b = await call(root, 'review_create', { id: 'rev-b', title: 'B', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const made = parseReview(await readFile(b.path, 'utf8'))
  if (!made.ok) throw new Error(made.errors.join('\n'))
  const done = reduce(reduce(made.review, { type: 'dismiss', ids: ['caps'], reason: 'intended', at }).review, { type: 'submit', at }).review
  await writeFile(b.path, serializeReview({ ...done, status: 'done', handoff: { at, path: 'live', agent: 'claude', sessionId: 's-review', terminalId: 't-1', workspace: 'feature', key: submissionKey(done) } }))
  const a = await call(root, 'review_create', { id: 'rev-a', title: 'A', repo: { base: 'main', head: 'feature' }, findings: [caps()] })
  const sent: unknown[] = []
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'notifications.show': { delivered: true },
      'editor.open': { opened: true },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true },
      'agents.list': { agents: [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }] },
      'terminal.sendText': (p: unknown) => (sent.push(p), { accepted: true })
    }
  })
  worker = await mountWorker(main, { host })
  const tab = { title: 'A', findingIds: ['caps'], id: 'rev-a', workspacePath: root, tags: await tagsOf(a.path) }
  await worker.request('review.bind', tab, { panel: 'review-tour' })
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: tab }, { panel: 'review-tour' })
  await rm(a.path)
  await worker.command('review.openLatest')
  assert.ok(worker.posts.some((p) => p.event === 'review.rebind'), 'the tab is asked to bind again')
  assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'ws-1', path: `.orca/reviews/rev-b${REVIEW_EXT}` }])
  assert.deepEqual(sent, [])
})

test('a round that is not over is not asked again: the tab\'s button and the status item share one condition', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const open = await call(root, 'review_create', { id: 'rev-open', title: 'Open', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'editor.open': { opened: true },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true },
      'agents.list': { agents: [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }] },
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  const tab = { title: 'Open', findingIds: ['caps'], id: 'rev-open', tags: await tagsOf(open.path) }
  await worker.request('review.bind', tab)
  await assert.rejects(worker.request('review.again', tab), /again\.notDone/)
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: tab })
  await worker.command('review.openLatest')
  assert.deepEqual([host.callsOf('terminal.sendText'), host.callsOf('editor.open').length], [[], 1])
})

test('a review with no id, in a file whose name is no id: the next round gets an id review_create takes; when it lands the item says the open review\'s progress again', async () => {
  const { root, git } = await makeRepo()
  cleanup = root
  const made = await call(root, 'review_create', { id: 'r', title: 'N', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const p = parseReview(await readFile(made.path, 'utf8'))
  if (!p.ok) throw new Error(p.errors.join('\n'))
  const { id: _id, ...noId } = finished(p.review, 's-review')
  const file = join(root, '.orca', 'reviews', `_리뷰 1차${REVIEW_EXT}`)
  await writeFile(file, serializeReview(noId))
  await rm(made.path)
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'editor.open': { opened: true },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true },
      'agents.list': { agents: [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }] },
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  const tab = { title: 'N', findingIds: ['caps'], tags: await tagsOf(file) }
  await worker.request('review.bind', tab)
  await worker.request('review.status', { text: 'progress', tone: 'neutral', review: tab })
  // Two presses at once are one round.
  await Promise.all([worker.request('review.again', tab), worker.request('review.again', tab)])
  await until(() => host.callsOf('terminal.sendText').length > 0, 'the prompt is typed')
  const id = `1-${(await git('rev-parse', 'HEAD')).trim().slice(0, 12)}`
  const typed = host.callsOf('terminal.sendText') as { text: string }[]
  assert.equal(typed.length, 1)
  assert.match(typed[0]!.text, new RegExp(`review_create with id "${id}" and previous "review-\\d{14}-[0-9a-f]{6}" \\(the earlier round\\), previousPath .*?, with the same`))
  const last = () => (host.callsOf('statusBar.update').at(-1) as { text: string }).text
  assert.match(last(), /다시 리뷰하는 중/)
  await call(root, 'review_create', { id, title: 'N2', repo: { base: 'main', head: 'feature' }, findings: [] })
  await worker.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state: 'done', receivedAt: Date.now() })
  await until(() => last() === 'progress', 'the progress is back')
})

test('rounds whose file names differ only in letter case write two files; one that ended leaves nothing to join; a report does not cover a running one', async () => {
  const { root, git } = await makeRepo()
  cleanup = root
  const made = await call(root, 'review_create', { id: 'r', title: 'N', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const p = parseReview(await readFile(made.path, 'utf8'))
  if (!p.ok) throw new Error(p.errors.join('\n'))
  const { id: _id, ...noId } = finished(p.review, 's-review')
  await rm(made.path)
  let agents = [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }]
  let observedAfterSend = false
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'notifications.show': { delivered: true },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      'terminal.focus': { focused: true },
      'terminal.read': { lines: ['bye'], truncated: false },
      'agents.list': () => {
        observedAfterSend = true
        return { agents }
      },
      'terminal.sendText': () => {
        observedAfterSend = false
        return { accepted: true }
      }
    }
  })
  worker = await mountWorker(main, { host })
  const tabs = await Promise.all(['Foo one', 'foo@one'].map(async (name) => {
    const file = join(root, '.orca', 'reviews', `${name}${REVIEW_EXT}`)
    await writeFile(file, serializeReview({ ...noId, title: name }))
    return { title: name, findingIds: ['caps'], tags: await tagsOf(file), chosen: file }
  }))
  // The test host has one panel: it is the tab of the file picked last.
  const press = async (n: number) => {
    const { chosen, ...was } = tabs[n]!
    const tab = { ...was, tags: await tagsOf(chosen) } // the first round gave the file its id
    await worker!.request('review.bind', { ...tab, chosen })
    await worker!.request('review.again', tab)
  }
  const ids = () => (host.callsOf('terminal.sendText') as { text: string }[]).map((x) => /review_create with id "([^"]+)"/.exec(x.text)![1])
  const head = (await git('rev-parse', 'HEAD')).trim().slice(0, 12)
  await press(0)
  await until(() => ids().length === 1 && observedAfterSend, 'the first prompt and its agent check')
  await worker.request('review.status', { text: 'progress', tone: 'neutral', review: { title: 'Foo one', findingIds: ['caps'], tags: await tagsOf(tabs[0]!.chosen) } })
  assert.match((host.callsOf('statusBar.update').at(-1) as { text: string }).text, /다시 리뷰하는 중/)
  await press(1)
  await until(() => ids().length === 2 && observedAfterSend, 'the second prompt and its agent check')
  assert.deepEqual(ids(), [`Foo-one-${head}`, `foo-one-${head}-2`])
  // The agent is gone without a file: both rounds end. The next press asks again, under the free name.
  const status = () => worker!.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state: 'done', receivedAt: Date.now() })
  await status()
  agents = []
  await status()
  const ended = () => worker!.posts.filter((x) => x.event === 'review.againEnded').length
  await until(() => ended() === 2, 'both end')
  agents = [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }]
  await press(1)
  await until(() => ids().length === 3, 'a new prompt')
  await press(0)
  await until(() => ids().length === 4, 'another round, not the one the other file waits for')
  assert.deepEqual(ids().slice(2), [`foo-one-${head}`, `Foo-one-${head}-2`])
})

test('another review that takes the file while the re-review looks for its session: no next round is asked for', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const first = await call(root, 'review_create', { id: 'self-review-pr-3-0118077b9695', title: 'Z', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const made = parseReview(await readFile(first.path, 'utf8'))
  if (!made.ok) throw new Error(made.errors.join('\n'))
  const round = finished(made.review, 's-review')
  await writeFile(first.path, serializeReview(round))
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'statusBar.update': { ok: true },
      'agents.list': () => (writeFileSync(first.path, serializeReview({ ...round, id: 'other' })), { agents: [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }] }),
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  const review = { title: 'Z', findingIds: ['caps'], tags: await tagsOf(first.path) }
  await worker.request('review.bind', review, { panel: 'review-tour' })
  await worker.request('review.again', review, { panel: 'review-tour' })
  await until(() => worker!.posts.some((p) => p.event === 'review.againEnded'), 'the job ends')
  assert.match(JSON.stringify(worker.posts.filter((p) => p.event === 'review.againEnded')), /handoff\.otherReview/)
  assert.equal(host.callsOf('terminal.sendText').length, 0)
})

test('the next round names an earlier one whose id an older build wrote', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const made = await call(root, 'review_create', { id: 'r', title: 'N', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const p = parseReview(await readFile(made.path, 'utf8'))
  if (!p.ok) throw new Error(p.errors.join('\n'))
  const file = join(root, `old${REVIEW_EXT}`)
  await writeFile(file, serializeReview({ ...finished(p.review, 's-review'), id: '_round' }))
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'statusBar.update': { ok: true },
      'agents.list': { agents: [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }] },
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  const tab = { title: 'N', findingIds: ['caps'], id: '_round', tags: await tagsOf(file) }
  await worker.request('review.bind', tab)
  await worker.request('review.again', tab)
  await until(() => host.callsOf('terminal.sendText').length > 0, 'the prompt is typed')
  const { text } = host.callsOf('terminal.sendText')[0] as { text: string }
  assert.ok(text.includes(`and previous "_round" (the earlier round), previousPath "${file}"`), text)
})

test('the agent chosen for a review without a PR is still its agent in the next round, which is a new file', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const first = await call(root, 'review_create', { id: 'r', title: 'C', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const p = parseReview(await readFile(first.path, 'utf8'))
  if (!p.ok) throw new Error(p.errors.join('\n'))
  await writeFile(first.path, serializeReview(finished(p.review, 's-review')))
  const seat = (terminalId: string, agent: string, sessionId: string | null) => ({ terminalId, title: agent, agent, state: 'done', stateStartedAt: 1, sessionId })
  const agents = [seat('t-old', 'claude', 's-review')]
  const sent: { terminalId: string; text: string }[] = []
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      'agents.list': () => ({ agents }),
      'agent.launch': () => (agents.push(seat('t-new', 'codex', null)), { terminalId: 't-new' }),
      'terminal.sendText': (p: { terminalId: string; text: string }) => (sent.push(p), { accepted: true })
    }
  })
  worker = await mountWorker(main, { host })
  const panel = { panel: 'review-tour' }
  const tab = { title: 'C', findingIds: ['caps'], id: 'r', tags: await tagsOf(first.path) }
  await worker.request('review.bind', tab, panel)
  await worker.request('agent.attach', { start: true, fresh: { id: 'codex' } }, panel)
  await worker.request('review.again', tab, panel)
  await until(() => sent.length > 0, 'the next round is asked for')
  // The agent writes it. Codex's reviews name no session.
  const id = /id "([^"]+)" and previous/.exec(sent[0]!.text)![1]!
  const next = await call(root, 'review_create', { id, previous: 'r', title: 'C2', repo: { base: 'main', head: 'feature' }, findings: [caps({ id: 'more', line: 4, quote: 'four' })] })
  await worker.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-new', state: 'done', receivedAt: Date.now() })
  await until(() => host.callsOf('editor.open').length > 0, 'the next round opens', 5_000)
  // Its tab, in a worker started anew: the kit has one tab for each worker.
  await worker.deactivate()
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'C2', findingIds: ['more'], id, tags: await tagsOf(next.path) }, panel)
  assert.equal(((await worker.request('agent.attach', { start: false }, panel)) as { agent?: { terminalId: string } }).agent?.terminalId, 't-new')
  await worker.request('agent.ask', { prompt: 'why?' }, panel)
  assert.deepEqual(sent.map((x) => x.terminalId), ['t-new', 't-new'])
})

test('a review the agent writes in a later turn opens by itself', async () => {
  const { root, git } = await makeRepo()
  cleanup = root
  const first = await call(root, 'review_create', { id: 'self-review-pr-2-0118077b9695', title: 'Y', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const made = parseReview(await readFile(first.path, 'utf8'))
  if (!made.ok) throw new Error(made.errors.join('\n'))
  await writeFile(first.path, serializeReview(finished(made.review, 's-review')))
  const agents = [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done', stateStartedAt: 1, sessionId: 's-review' }]
  let unavailable = false
  const host = mockHost({ results: {
    'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
    'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
    'notifications.show': { delivered: true }, 'workspace.open': { opened: true }, 'editor.open': { opened: true }, 'statusBar.update': { ok: true },
    'terminal.focus': { focused: true }, 'terminal.read': { lines: ['waiting for the reviewers'], truncated: false },
    'agents.list': () => {
      if (unavailable) throw new Error('agent status unavailable')
      return { agents }
    }, 'terminal.sendText': { accepted: true } } })
  worker = await mountWorker(main, { host })
  const review = { title: 'Y', findingIds: ['caps'], tags: await tagsOf(first.path) }
  await worker.request('review.bind', review, { panel: 'review-tour' })
  await worker.request('review.again', review, { panel: 'review-tour' })
  await until(() => host.callsOf('terminal.sendText').length > 0, 'typed')
  const t0 = Date.now()
  const go = async (state: string, ms: number) => { agents[0]!.state = state; mock.timers.reset(); mock.timers.enable({ apis: ['Date'] }); mock.timers.tick(t0 + ms); await worker!.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state: state as 'done', receivedAt: Date.now() }); await new Promise((ok) => setTimeout(ok, 200)) }
  const ended = () => worker!.posts.filter((p) => p.event === 'review.againEnded').map((p) => (p.payload as { error?: string }).error?.slice(0, 60) ?? 'ok')
  await go('working', 1000)
  await go('done', 60_000)
  await go('done', 71_000)
  assert.deepEqual(ended(), [], 'its next turn may write it')
  await go('working', 75_000)
  unavailable = true
  await go('working', 3_600_000)
  assert.deepEqual(ended(), [], 'a failed status lookup leaves the review waiting')
  unavailable = false
  const head = (await git('rev-parse', 'HEAD')).trim().slice(0, 12)
  const opens = host.callsOf('editor.open').length
  await call(root, 'review_create', { id: `self-review-pr-2-${head}`, previous: 'self-review-pr-2-0118077b9695', title: 'Y', repo: { base: 'main', head: 'feature' }, findings: [caps({ id: 'upper' })] })
  await go('done', 3_601_000)
  mock.timers.reset()
  await until(() => ended().length > 0, 'the review opens')
  assert.deepEqual([ended(), host.callsOf('editor.open').length > opens], [['ok'], true])
})
