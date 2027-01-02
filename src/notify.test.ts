// Notifications: an agent answer or fix while the person is elsewhere is told once; while they look, nothing.
import { readFile, rm, writeFile } from 'node:fs/promises'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { callTool } from '../mcp/tools'
import { parseReview, serializeReview } from './format'
import { marksOf, newsSince } from './decisions'
import { usedVerdictHost as mockHost, ends, makeRepo, strict, until, tagsOf } from './test-repo'
import * as main from './worker'
import { setLocale } from './i18n'
// Run inside a Claude Code session or not, reviews here record no session of their own.
delete process.env.CLAUDE_CODE_SESSION_ID

setLocale('en')
let worker: TestWorker | undefined
let cleanup: string | undefined
afterEach(async () => {
  await worker?.deactivate()
  worker = undefined
  if (cleanup) await rm(cleanup, { recursive: true, force: true })
})

const finding = (id: string) => strict({ id, file: 'src/a.ts', line: 2, severity: 'warning', title: 'Why caps?', message: 'TWO is shouting.' }, 'TWO')

test('news: agent answers and fixes count once by id; human entries are not news', () => {
  const thread = (from: 'human' | 'agent', id: string) => ({ id, from, text: 't', at: 'x' })
  const r = (entries: ReturnType<typeof thread>[], fix?: string) => ({ findings: [{ id: 'f', thread: entries, ...(fix ? { fix: { hunks: [], at: fix } } : {}) }] }) as never
  const before = marksOf(r([thread('human', 'h1'), thread('agent', 'a1')]))
  assert.deepEqual(newsSince(before, marksOf(r([thread('human', 'h1'), thread('agent', 'a1'), thread('human', 'h2')]))), { answers: 0, fixes: 0 })
  assert.deepEqual(newsSince(before, marksOf(r([thread('agent', 'a1'), thread('agent', 'a2')], 't1'))), { answers: 1, fixes: 1 })
  assert.deepEqual(newsSince(marksOf(r([], 't1')), marksOf(r([], 't2'))), { answers: 0, fixes: 1 }, 'a fix attached again')
})

test('an agent answer while the person is in another workspace: one notification; the same file again, none; while looking, none', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const made = (await callTool('review_create', { id: 'r1', title: 'Caps', repo: { base: 'main', head: 'feature' }, findings: [finding('caps')] }, { cwd: root })) as { path: string }
  let focused = 'ws-other'
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }, { id: 'ws-other', kind: 'worktree', name: 'other', path: '/nowhere', branch: 'x', hostId: 'local' }], truncated: false },
      'workspace.readContext': () => (focused === 'ws-1' ? { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] } : { workspaceId: 'ws-other', branch: 'x', displayName: 'other', terminals: [] }),
      'statusBar.update': { ok: true },
      'notifications.show': { delivered: true }
    }
  })
  worker = await mountWorker(main, { host })
  await worker.request('review.bind', { title: 'Caps', findingIds: ['caps'], workspacePath: root, tags: await tagsOf(made.path) }, { panel: 'review-tour' })
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: { title: 'Caps', findingIds: ['caps'], tags: await tagsOf(made.path) } }, { panel: 'review-tour' })
  const event = { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-1', state: 'done' as const, receivedAt: Date.now() }
  // Before a "nothing" check only: a slow machine can make it pass wrongly, never fail.
  const settle = () => new Promise((r) => setTimeout(r, 100))

  await callTool('review_answer', { id: 'r1', findingId: 'caps', text: 'Because.' }, { cwd: root })
  const builtin = (process as unknown as { getBuiltinModule(name: string): Record<string, (...a: any[]) => any> }).getBuiltinModule
  const fs = builtin('fs/promises')
  const sync = () => builtin('module').syncBuiltinESMExports!()
  const realRead = fs.readFile!
  let entered!: () => void
  let release!: () => void
  const reading = new Promise<void>((resolve) => (entered = resolve))
  const released = new Promise<void>((resolve) => (release = resolve))
  try {
    fs.readFile = async (path: string, ...args: unknown[]) => {
      if (path === made.path) {
        fs.readFile = realRead
        sync()
        entered()
        await released
      }
      return realRead(path, ...args)
    }
    sync()
    await worker.emit('agent.status.changed', event)
    await ends(reading)
    const tags = await tagsOf(made.path)
    const frame = { verdictFrame: 'frame-other-review-tab' }
    await worker.request('review.bind', { title: 'Caps', findingIds: ['caps'], workspacePath: root, tags, ...frame } as never)
    await worker.request('review.status', { text: 'x', tone: 'neutral', review: { title: 'Caps', findingIds: ['caps'], tags }, ...frame } as never)
    await worker.emit('agent.status.changed', event)
  } finally {
    fs.readFile = realRead
    sync()
    release()
  }
  await until(() => host.callsOf('notifications.show').length > 0, 'the answer is told')
  assert.deepEqual(host.callsOf('notifications.show'), [{ title: 'The agent answered', body: 'Caps · feature' }])
  await worker.emit('agent.status.changed', { ...event, state: 'working' })
  await settle()
  assert.equal(host.callsOf('notifications.show').length, 1, 'nothing new: not told again')

  // A fix lands while the person is on the review (its workspace focused, its editor reporting): no notification.
  focused = 'ws-1'
  await worker.request('review.status', { text: 'x', tone: 'neutral', review: { title: 'Caps', findingIds: ['caps'], tags: await tagsOf(made.path) } }, { panel: 'review-tour' })
  const r = parseReview(await readFile(made.path, 'utf8'))
  if (!r.ok) throw new Error(r.errors.join('\n'))
  r.review.findings[0].fix = { hunks: [], at: '2026-12-19T00:00:00Z' }
  await writeFile(made.path, serializeReview(r.review))
  await worker.emit('agent.status.changed', event)
  await settle()
  assert.equal(host.callsOf('notifications.show').length, 1, 'looking: not told')
  assert.deepEqual(worker.refusals, [])
})

test('an answer in a review is told after 20 other reviews were shown', async () => {
  const { root } = await makeRepo()
  cleanup = root
  const host = mockHost({
    results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }, { id: 'ws-other', kind: 'worktree', name: 'other', path: '/nowhere', branch: 'x', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-other', branch: 'x', displayName: 'other', terminals: [] },
      'statusBar.update': { ok: true },
      'notifications.show': { delivered: true }
    }
  })
  worker = await mountWorker(main, { host })
  for (let n = 0; n <= 20; n++) {
    const made = (await callTool('review_create', { id: `r${n}`, title: `Review ${n}`, repo: { base: 'main', head: 'feature' }, findings: [finding('caps')] }, { cwd: root })) as { path: string }
    const frame = { verdictFrame: `frame-tab-${n}` }
    const review = async () => ({ id: `r${n}`, title: `Review ${n}`, findingIds: ['caps'], tags: await tagsOf(made.path) })
    await worker.request('review.bind', { ...(await review()), workspacePath: root, ...frame } as never, { panel: 'window' })
    await worker.request('review.status', { text: 'x', tone: 'neutral', review: await review(), ...frame } as never, { panel: 'window' })
  }
  await callTool('review_answer', { id: 'r0', findingId: 'caps', text: 'Because.' }, { cwd: root })
  await worker.emit('agent.status.changed', { workspaceId: 'ws-1', workspaceListId: 'ws-1', paneKey: 'p', terminalId: 't-1', state: 'done', receivedAt: Date.now() })
  await until(() => host.callsOf('notifications.show').length > 0, 'the answer is told', 10_000)
  assert.deepEqual(host.callsOf('notifications.show'), [{ title: 'The agent answered', body: 'Review 0 · feature' }])
})
