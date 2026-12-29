import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { symbolWorker } from '../scripts/shots/symbol-worker.mjs'

test('a review uses committed TS and JS over the shared socket and recovers with the existing worker', {
  timeout: 15_000, skip: !['darwin', 'linux'].includes(process.platform)
}, async (t) => {
  const home = mkdtempSync('/tmp/verdict-ts-test-')
  const previousHome = process.env.HOME
  process.env.HOME = home
  const socketDir = join(home, '.shared-tsserver', 'run')
  mkdirSync(socketDir, { recursive: true, mode: 0o700 })
  const executable = process.env.VERDICT_SHARED_TSSERVER
  process.env.VERDICT_SHARED_TSSERVER = join(socketDir, 'unused-binary')
  const sockets = new Set()
  const accepted = []
  const opened = []
  const fallback = []
  let reason
  let pageLimit = false
  let twoPages = false
  let alias = false
  const server = createServer((socket) => {
    sockets.add(socket)
    accepted.push(socket)
    socket.on('close', () => sockets.delete(socket))
    let buffer = ''
    socket.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const { id, method, params } = JSON.parse(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        if (method === 'openView') opened.push(params)
        if (params?.path === 'pkg/nested.ts') assert.equal(params.config, 'pkg/tsconfig.json')
        const at = { uri: 'file:///__tsd__/root/use.js', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } } }
        const declaration = { uri: 'file:///__tsd__/root/main.ts', range: { start: { line: 0, character: 16 }, end: { line: 0, character: 21 } } }
        const result = method === 'hello' ? { version: 1 } : method === 'openView' ? { viewId: 'sample', packagesDiffer: false } : method === 'references' ? { items: params.cursor ? [{ ...at, uri: 'file:///__tsd__/root/second.js' }] : [at], nextCursor: twoPages && !params.cursor ? 'page-2' : null, truncated: pageLimit, incomplete: pageLimit, projects: [params.config, ...params.projects] } : method === 'definition' ? [params.path === 'main.ts' ? declaration : at] : { contents: { kind: 'markdown', value: '```typescript\n' + (alias ? '(alias) ' : '') + 'function label(): "committed"\n```\n\nA label.' } }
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
    if (executable === undefined) delete process.env.VERDICT_SHARED_TSSERVER
    else process.env.VERDICT_SHARED_TSSERVER = executable
  })
  server.listen(join(socketDir, 'server.sock'))
  await once(server, 'listening')
  const worker = symbolWorker({ 'tsconfig.json': '{"include":["*.ts","*.js"],"compilerOptions":{"allowJs":true}}', 'main.ts': 'export function label() { return 1 }\n', 'use.js': "label()\n", 'second.js': "label()\n" }, { 'main.ts': 'export function label() { return 2 }\n' }, (why) => fallback.push(why))
  t.after(() => worker.dispose())
  let id = 0
  const ask = (want, path, panel = 'one', resume) => worker.find({
    id: String(++id), want, resume, where: { ref: worker.before, files: ['use.js'] },
    spot: { path, line: 1, col: path.endsWith('.js') ? 1 : 17, word: 'label' }
  }, panel)
  assert.deepEqual((await ask('type', 'main.ts')).answer, { state: 'type', signature: 'function label(): "committed"', docs: 'A label.' })
  assert.equal(opened[0].commit, worker.before)
  assert.ok(opened[0].gitDir.endsWith('/.git'))
  assert.deepEqual((await ask('definition', 'use.js', 'two')).answer, {
    state: 'found', places: [{ path: 'use.js', line: 1, col: 1, name: 'label', text: 'label()' }], self: true
  })
  assert.deepEqual((await ask('usages', 'main.ts', 'two')).rows.flatMap((batch) => batch.rows.map((row) => row.path)), ['use.js'])
  twoPages = true
  const first = await ask('usages', 'main.ts', 'two')
  assert.equal(first.answer.more, true)
  const second = await ask('usages', 'main.ts', 'two', first.answer.resume)
  assert.deepEqual(second.rows.flatMap((batch) => batch.rows.map((row) => row.path)), ['second.js'])
  assert.equal(second.answer.more, undefined)
  twoPages = false
  alias = true
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: '(alias) label(): "committed"\nimport label', docs: 'A label.' })
  pageLimit = true
  assert.deepEqual((await ask('usages', 'main.ts', 'two')).rows.flatMap((batch) => batch.rows), [])
  const closed = once(accepted[0], 'close')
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
  const viewCount = opened.length
  assert.deepEqual((await nested.find({
    id: 'nested', want: 'type', where: { ref: nested.after }, spot: { path: 'pkg/nested.ts', line: 1, col: 14, word: 'label' }
  })).answer, { state: 'type', signature: '(alias) label(): "committed"\nimport label', docs: 'A label.' })
  assert.equal(opened.length, viewCount + 1)
  assert.ok(fallback.includes('symbols engine: shared usages (found)'))
  assert.ok(fallback.includes('symbols engine: existing type (type)'))
  assert.deepEqual(fallback.filter((line) => line.startsWith('symbols shared fallback:')), ['PAGE_SCOPE', 'PACKAGES_DIFFER', 'NOT_READY', 'MEMORY_LIMIT', 'STOPPED'].map((value) => 'symbols shared fallback: ' + value))
})
