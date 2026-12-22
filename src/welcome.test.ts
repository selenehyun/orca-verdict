import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import { MCP_NAME, REVIEW_EXT } from './build.mjs'
import { makeRepo, until } from './test-repo'
import * as main from './worker'

const rel = join('.orca', 'reviews', 'Verdict Get Started' + REVIEW_EXT)
const context = { workspaceId: 'welcome-test', branch: 'feature', displayName: 'sample', terminals: [] }
const results = (path: string, focused = true) => ({
  'workspace.list': { workspaces: [{ id: context.workspaceId, kind: 'folder', name: 'sample', path, branch: 'feature', hostId: null }], truncated: false },
  'workspace.readContext': focused ? context : null,
  'workspace.open': { opened: true },
  'editor.open': { opened: true },
  'statusBar.update': { ok: true },
  'agents.list': { agents: [] }
})

test('automatically opens once in a non-git folder and can be opened explicitly after restart', async () => {
  const path = await mkdtemp(join(tmpdir(), 'welcome-folder-'))
  let worker: TestWorker | undefined
  try {
    const host = mockHost({ results: results(path) })
    worker = await mountWorker(main, { host })
    await until(() => host.data().storage['welcome.seen'] === true, 'welcome recorded after opening')
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: context.workspaceId, path: rel }])
    assert.deepEqual(JSON.parse(await readFile(join(path, rel), 'utf8')), { verdict: 'get-started', workspacePath: path })
    await worker.deactivate()
    const reopened = mockHost({ results: results(path), storage: { 'welcome.seen': host.data().storage['welcome.seen'] === true } })
    worker = await mountWorker(main, { host: reopened })
    await until(() => reopened.callsOf('storage.get').some((args) => (args as { key?: string }).key === 'welcome.seen'), 'welcome read after restart')
    assert.deepEqual(reopened.callsOf('editor.open'), [])
    await worker.command('review.getStarted')
    assert.deepEqual(reopened.callsOf('editor.open'), [{ workspaceId: context.workspaceId, path: rel }])
  } finally {
    await worker?.deactivate()
    await rm(path, { recursive: true, force: true })
  }
})

test('usage suppresses the welcome and failing storage reads defer it until restart', async () => {
  const path = await mkdtemp(join(tmpdir(), 'welcome-storage-'))
  let worker: TestWorker | undefined
  try {
    const used = mockHost({ results: results(path), storage: { 'tabs.bound': { saved: { file: 'earlier', real: 'earlier' } } } })
    worker = await mountWorker(main, { host: used })
    await until(() => used.data().storage['welcome.seen'] === true, 'past usage recorded')
    assert.deepEqual(used.callsOf('editor.open'), [])
    await worker.deactivate()
    const unavailable = mockHost({ results: { ...results(path), 'storage.keys': () => { throw new Error('disk unavailable') } } })
    worker = await mountWorker(main, { host: unavailable })
    await until(() => worker!.logs.some((line) => line.includes('disk unavailable')), 'storage failure observed')
    assert.deepEqual(unavailable.callsOf('editor.open'), [])
    assert.equal(unavailable.data().storage['welcome.seen'], undefined)
    await worker.deactivate()
    const recovered = mockHost({ results: results(path) })
    worker = await mountWorker(main, { host: recovered })
    await until(() => recovered.data().storage['welcome.seen'] === true, 'welcome after storage recovered')
  } finally {
    await worker?.deactivate()
    await rm(path, { recursive: true, force: true })
  }
})

test('defers until Review has a focused workspace and retries a refused editor open', async () => {
  const path = await mkdtemp(join(tmpdir(), 'welcome-deferred-'))
  let refused = true
  const host = mockHost({
    results: { ...results(path, false), 'editor.open': () => {
      if (refused) throw new Error('tab refused')
      return { opened: true }
    } }
  })
  const worker = await mountWorker(main, { host })
  try {
    await until(() => host.callsOf('workspace.readContext').length > 0, 'focus checked')
    assert.deepEqual(host.callsOf('editor.open'), [])
    host.respond('workspace.readContext', context)
    await worker.command('review.openLatest')
    assert.equal(host.data().storage['welcome.seen'], false)
    refused = false
    await worker.command('review.openLatest')
    assert.equal(host.data().storage['welcome.seen'], true)
    assert.deepEqual(host.callsOf('editor.open').at(-1), { workspaceId: context.workspaceId, path: rel })
  } finally {
    await worker.deactivate()
    await rm(path, { recursive: true, force: true })
  }
})

test('first review starts one agent for simultaneous requests and opens only when asked', async () => {
  const { root, git } = await makeRepo()
  const bin = join(root, '.git', 'orca-stub')
  await writeFile(bin, '#!/bin/sh\nprintf \'%s\\n\' \'{"ok":true,"result":{"agents":[{"id":"claude","name":"Claude","default":true}]}}\'\n')
  await chmod(bin, 0o755)
  const cli = process.env.ORCA_CLI_COMMAND
  process.env.ORCA_CLI_COMMAND = bin
  const host = mockHost({ results: { ...results(root), 'agent.launch': { terminalId: 'review-agent' } }, storage: { 'welcome.seen': true } })
  const worker = await mountWorker(main, { host, events: ['agent.status.changed'] })
  try {
    await git('reset', '--hard', 'main')
    assert.match((await worker.request('welcome.review', { workspacePath: root })).error ?? '', /welcome.noChanges/)
    await writeFile(join(root, 'src', 'a.ts'), 'updated\n')
    const start = { workspacePath: root, action: 'start' as const }
    assert.deepEqual(await Promise.all([worker.request('welcome.review', start), worker.request('welcome.review', start)]), [{ state: 'working' }, { state: 'working' }])
    await until(() => host.callsOf('agent.launch').length > 0, 'agent launched')
    const launches = host.callsOf('agent.launch') as { prompt: string }[]
    assert.equal(launches.length, 1)
    assert.match(launches[0]!.prompt ?? '', new RegExp(`${MCP_NAME} MCP tool review_guide`))
    const id = /using id "([^"]+)"/.exec(launches[0]!.prompt ?? '')![1]
    const review = join('.orca', 'reviews', id + REVIEW_EXT)
    await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
    await writeFile(join(root, review), JSON.stringify({ version: 4, title: 'First review', files: [], findings: [] }))
    await worker.emit('agent.status.changed', { terminalId: 'review-agent', workspaceId: context.workspaceId, state: 'working', paneKey: 'review-pane', receivedAt: Date.now() })
    await until(() => worker.posts.some((post) => post.event === 'welcome.done'), 'review detected')
    assert.deepEqual(host.callsOf('editor.open'), [])
    assert.equal(host.callsOf('agent.launch').length, 1)
    await worker.request('welcome.review', { workspacePath: root, action: 'open' })
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: context.workspaceId, path: review }])
  } finally {
    await worker.deactivate()
    if (cli === undefined) delete process.env.ORCA_CLI_COMMAND
    else process.env.ORCA_CLI_COMMAND = cli
    await rm(root, { recursive: true, force: true })
  }
})

test('the GitHub card checks again after gh authentication is restored', async () => {
  const root = await mkdtemp(join(tmpdir(), 'welcome-gh-'))
  const path = join(root, 'workspace')
  const bin = join(root, 'gh')
  await mkdir(path)
  const before = process.env.PATH
  process.env.PATH = root + ':' + before
  const worker = await mountWorker(main, { host: mockHost({ results: results(path), storage: { 'welcome.seen': true } }) })
  try {
    await writeFile(bin, '#!/bin/sh\nexit 1\n', { mode: 0o700 })
    assert.match((await worker.request('welcome.github', { workspacePath: path })).error ?? '', /gh.err.auth/)
    await writeFile(bin, '#!/bin/sh\nexit 0\n')
    assert.deepEqual(await worker.request('welcome.github', { workspacePath: path }), {})
  } finally {
    process.env.PATH = before
    await worker.deactivate()
    await rm(root, { recursive: true, force: true })
  }
})
