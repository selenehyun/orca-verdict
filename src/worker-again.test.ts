// 다시 리뷰 요청: a finished round asks the agent session that wrote it for the next one, once, and the new
// round (linked to the earlier one, decisions carried by the ledger) opens by itself.
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { callTool } from '../mcp/tools'
import { reduce, roundDone, submissionKey } from './decisions'
import { parseReview, serializeReview } from './format'
import { makeRepo, strict } from './test-repo'
import * as main from './worker'
import { setLocale } from './i18n'

setLocale('ko')
let worker: TestWorker | undefined
let cleanup: string | undefined
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  if (cleanup) await rm(cleanup, { recursive: true, force: true })
})
const at = '2026-12-18T10:00:00Z'
const caps = (o: Record<string, unknown> = {}) => strict({ id: 'caps', file: 'src/a.ts', line: 2, severity: 'warning', title: '대문자 TWO가 그대로 화면에 나갑니다', shortTitle: 'TWO가 대문자', message: 'm', ...o }, 'TWO')
const call = (root: string, name: string, args: Record<string, unknown>) => callTool(name, args, { cwd: root, env: {}, now: () => at }) as Promise<{ path: string; dropped?: { id: string }[] }>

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
  assert.match(String(await worker.command('review.openLatest')), /다시 리뷰 요청/)
  assert.equal(sent.length, 0)
  // Its editor reports; the next click asks the session that wrote it (not the newer codex one).
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: { title: 'X', findingIds: ['caps', 'four'], workspacePath: root } }, { panel: 'review-tour' })
  assert.match(String(await worker.command('review.openLatest')), /에이전트가 다시 리뷰하는 중/)
  assert.match(String(await worker.command('review.openLatest')), /에이전트가 다시 리뷰하는 중/, 'a second click while it works sends nothing')
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(sent.length, 1)
  assert.equal(sent[0].terminalId, 't-review')
  const head = (await git('rev-parse', 'HEAD')).trim().slice(0, 12)
  const id = `self-review-pr-1-${head}`
  assert.ok(sent[0].text.includes(`id "${id}" and previous "self-review-pr-1-0118077b9695"`) && sent[0].text.includes('review_get_ledger'), sent[0].text)
  // The agent follows the prompt: the dismissed finding stays decided (dropped), the new round links back, and it opens.
  const next = await call(root, 'review_create', { id, previous: 'self-review-pr-1-0118077b9695', title: 'X', repo: { base: 'main', head: 'feature' }, findings: [caps({ id: 'upper' }), caps({ id: 'four', line: 4, quote: 'four', title: '네 번째 줄이 새로 생겼습니다', shortTitle: 'four' })] })
  assert.deepEqual(next.dropped?.map((d) => d.id), ['upper'])
  const round2 = parseReview(await readFile(next.path, 'utf8'))
  assert.ok(round2.ok && round2.review.previous === 'self-review-pr-1-0118077b9695')
  const rel = join('.orca', 'reviews', `${id}.orcareview`)
  // Its turn ends while the person is in another workspace: the round opens at once (no 15 s fallback
  // tick), and they are told, once.
  focused = 'ws-x'
  await worker.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state: 'done', receivedAt: Date.now() })
  for (let i = 0; i < 10 && (host.callsOf('editor.open').at(-1) as { path?: string } | undefined)?.path !== rel; i++) await new Promise((r) => setTimeout(r, 20))
  assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: 'ws-1', path: rel })
  assert.deepEqual(host.callsOf('notifications.show'), [{ title: '에이전트의 새 리뷰 라운드가 준비됐어요', body: 'X · feature' }])
  assert.equal(sent.length, 1)
  assert.deepEqual(worker.refusals, [])
})

test('a re-review agent that waits for input, then exits without the review: the item says so with its last lines, and its click opens that terminal', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const first = await call(root, 'review_create', { id: 'self-review-pr-2-0118077b9695', title: 'Y', repo: { base: 'main', head: 'feature' }, findings: [caps()], createdBy: { agent: 'claude', sessionId: 's-review' } })
  const made = parseReview(await readFile(first.path, 'utf8'))
  if (!made.ok) throw new Error(made.errors.join('\n'))
  const r = { ...reduce(reduce(made.review, { type: 'accept', ids: ['caps'], at }).review, { type: 'submit', at }).review, status: 'done' as const }
  await writeFile(first.path, serializeReview(r))
  type State = 'blocked' | 'done' | 'waiting' | 'working'
  let agents = [{ terminalId: 't-review', title: 'claude', agent: 'claude', state: 'done' as State, stateStartedAt: 1, sessionId: 's-review' }]
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'notifications.show': { delivered: true },
      'workspace.open': { opened: true },
      'editor.open': { opened: true },
      'statusBar.update': { ok: true },
      'terminal.focus': { focused: true },
      'terminal.read': { lines: ['╭────╮', '│ > │', 'Error: review_create failed: quote mismatch', '? for shortcuts', ''], truncated: false },
      'agents.list': () => ({ agents }),
      'terminal.sendText': { accepted: true }
    }
  })
  worker = await mountWorker(main, { host })
  const review = { title: 'Y', findingIds: ['caps'], workspacePath: root }
  await worker.request('review.again', review, { panel: 'review-tour' })
  type Item = { text: string; tone?: string; tooltip: string }
  const last = () => host.callsOf('statusBar.update').at(-1) as Item | undefined
  const until = async (ok: (i: Item | undefined) => boolean) => {
    for (let i = 0; i < 20 && !ok(last()); i++) await new Promise((r) => setTimeout(r, 20))
    return last()!
  }
  const status = (state: State) => worker!.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-review', state, receivedAt: Date.now() })
  agents = [{ ...agents[0], state: 'blocked' as State }]
  await status('blocked')
  const blocked = await until((i) => i?.tone === 'warning')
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
  const said = await until((i) => !!i?.tooltip.includes('quote mismatch'))
  assert.ok(said.tooltip.includes('Error: review_create failed: quote mismatch / ? for shortcuts') && !said.tooltip.includes('╭'), said.tooltip)
  assert.ok((worker.posts.find((p) => p.event === 'review.againEnded')?.payload as { error?: string } | undefined)?.error, 'the editor that asked is told')
  await worker.command('review.openLatest')
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 't-review' }])
})
