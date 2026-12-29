import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { symbolWorker } from '../scripts/shots/symbol-worker.mjs'

test('a review uses committed TS and JS over the shared socket and recovers with the existing worker', {
  timeout: 15_000, skip: !['darwin', 'linux'].includes(process.platform)
}, async (t) => {
  const home = mkdtempSync(join(realpathSync(process.env.VERDICT_TEST_ROOT ?? process.env.HOME), 'vs-'))
  const previousHome = process.env.HOME
  process.env.HOME = home
  const socketDir = join(home, '.shared-tsserver', 'run')
  mkdirSync(socketDir, { recursive: true, mode: 0o700 })
  const prefix = process.env.npm_config_prefix
  process.env.npm_config_prefix = home
  mkdirSync(join(home, 'bin'))
  writeFileSync(join(home, 'bin', 'shared-tsserver'),
    `#!/bin/sh\nprintf '%s\\n' '{"name":"shared-tsserver","version":"1.2.3","protocol":1}'\n`, { mode: 0o700 })
  const sockets = new Set()
  const viewSockets = []
  const opened = []
  const fallback = []
  let reason
  let references = 0
  let alias = false
  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    let buffer = ''
    socket.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const { id, method, params } = JSON.parse(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        if (method === 'references') references++
        if (method === 'openView') { opened.push(params); viewSockets.push(socket) }
        if (params?.path === 'pkg/nested.ts') assert.equal(params.config, 'pkg/tsconfig.json')
        const at = { uri: 'file:///__tsd__/root/use.js', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } } }
        const declaration = { uri: 'file:///__tsd__/root/main.ts', range: { start: { line: 0, character: 9 }, end: { line: 0, character: 14 } } }
        const result = method === 'hello' ? { version: 1 } : method === 'openView' ? { viewId: 'sample', packagesDiffer: false } : method === 'references' ? { items: params.cursor ? [{ ...at, uri: 'file:///__tsd__/root/second.js' }] : [at], nextCursor: null, truncated: false, incomplete: false, projects: [params.config, ...params.projects] } : method === 'definition' ? [params.path === 'main.ts' ? declaration : at] : { contents: { kind: 'markdown', value: '```typescript\n' + (alias ? '(alias) ' : '') + 'function label(): "committed"\n```\n\nA label.' } }
        const reply = reason && method === 'hover' ? { error: { code: -32001, data: { reason } } } : { result }
        socket.write(JSON.stringify({ jsonrpc: '2.0', id, ...reply }) + '\n')
      }
    })
  })
  t.after(() => {
    for (const socket of sockets) socket.destroy()
    server.close()
    rmSync(home, { recursive: true, force: true })
    if (previousHome === undefined) delete process.env.HOME
    else process.env.HOME = previousHome
    if (prefix === undefined) delete process.env.npm_config_prefix
    else process.env.npm_config_prefix = prefix
  })
  server.listen(join(socketDir, 'server.sock'))
  await once(server, 'listening')
  chmodSync(join(socketDir, 'server.sock'), 0o600)
  const enable = async (worker) => {
    assert.equal((await worker.server('enable')).state, 'confirm-local')
    await worker.server('accept', { version: '1.2.3', sha256: '' })
    for (let i = 0; i < 100; i++) {
      if ((await worker.server('status')).state === 'ready') return
      await new Promise((done) => setTimeout(done, 20))
    }
    assert.fail('shared server was not enabled')
  }
  const worker = symbolWorker({ 'tsconfig.json': '{"include":["*.ts","*.js"],"compilerOptions":{"allowJs":true}}', 'main.ts': 'function label() { return 1 }\nexport { label }\n', 'use.js': "label()\n", 'second.js': "label()\n" }, { 'main.ts': 'export function label() { return 2 }\n' }, (why) => fallback.push(why))
  t.after(() => worker.dispose())
  await enable(worker)
  let id = 0
  const ask = (want, path, panel = 'one', resume) => worker.find({
    id: String(++id), want, resume, where: { ref: worker.before, files: ['use.js'] },
    spot: { path, line: 1, col: path.endsWith('.js') ? 1 : 10, word: 'label' }
  }, panel)
  assert.deepEqual((await ask('type', 'main.ts')).answer, { state: 'type', signature: 'function label(): "committed"', docs: 'A label.' })
  worker.failServerSetting(true)
  assert.deepEqual((await ask('type', 'main.ts')).answer, { state: 'type', signature: 'function label(): "committed"', docs: 'A label.' })
  worker.failServerSetting(false)
  assert.equal(opened[0].commit, worker.before)
  assert.ok(opened[0].gitDir.endsWith('/.git'))
  assert.deepEqual((await ask('definition', 'use.js', 'two')).answer, {
    state: 'found', places: [{ path: 'use.js', line: 1, col: 1, name: 'label', text: 'label()' }], self: true
  })
  await ask('usages', 'main.ts', 'two')
  assert.equal(references, 0)
  alias = true
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: '(alias) label(): "committed"\nimport label', docs: 'A label.' })
  const closed = once(viewSockets[0], 'close')
  worker.close('one')
  await closed
  assert.equal(sockets.size, 1)
  for (reason of ['PACKAGES_DIFFER', 'NOT_READY', 'MEMORY_LIMIT', 'STOPPED']) {
    assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: 'function label(): number', docs: '' })
  }
  reason = undefined
  const nested = symbolWorker({
    'tsconfig.json': '{}', 'pkg/tsconfig.json': '{"files":["nested.ts"]}', 'pkg/nested.ts': 'export const label = 1\n'
  }, undefined, (why) => fallback.push(why))
  t.after(() => nested.dispose())
  await enable(nested)
  const viewCount = opened.length
  assert.deepEqual((await nested.find({
    id: 'nested', want: 'type', where: { ref: nested.after }, spot: { path: 'pkg/nested.ts', line: 1, col: 14, word: 'label' }
  })).answer, { state: 'type', signature: '(alias) label(): "committed"\nimport label', docs: 'A label.' })
  assert.equal(opened.length, viewCount + 1)
  const left = once(viewSockets[1], 'close')
  await worker.server('off')
  await left
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: 'function label(): number', docs: '' })
  assert.equal(references, 0)
  assert.ok(fallback.includes('symbols engine: existing type (type)'))
  assert.deepEqual(fallback.filter((line) => line.startsWith('symbols shared fallback:')), ['PACKAGES_DIFFER', 'NOT_READY', 'MEMORY_LIMIT', 'STOPPED'].map((value) => 'symbols shared fallback: ' + value))
})
