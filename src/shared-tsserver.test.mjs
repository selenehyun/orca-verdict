import { offSettings } from '../scripts/test-settings.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chmodSync, globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { symbolWorker } from '../scripts/shots/symbol-worker.mjs'
import { sharedTypeScript } from './shared-tsserver.ts'
import { symbolRequests } from './symbols.ts'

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
  let stopped = 0
  let holdHover
  let disconnectOnHover = false
  let references = 0
  let alias = false
  let hover
  let changeInstall
  let watchSettings
  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', (error) => {
      if (error.code !== 'EPIPE' && error.code !== 'ECONNRESET') throw error
    })
    let buffer = ''
    socket.setEncoding('utf8').on('data', (chunk) => {
      buffer += chunk
      let end
      while ((end = buffer.indexOf('\n')) >= 0) {
        const { id, method, params } = JSON.parse(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        if (method === 'references') references++
        if (method === 'openView') {
          opened.push({ ...params, ...(watchSettings && { settings: readFileSync(watchSettings, 'utf8') }) })
          viewSockets.push(socket)
        }
        if (params?.path === 'pkg/nested.ts') assert.equal(params.config, 'pkg/tsconfig.json')
        const at = { uri: 'file:///__tsd__/root/use.js', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } } }
        const declaration = { uri: 'file:///__tsd__/root/main.ts', range: { start: { line: 0, character: 9 }, end: { line: 0, character: 14 } } }
        const result = method === 'hello' ? { version: 1 } : method === 'openView' ? { viewId: 'sample', packagesDiffer: false } : method === 'references' ? { items: params.cursor ? [{ ...at, uri: 'file:///__tsd__/root/second.js' }] : [at], nextCursor: null, truncated: false, incomplete: false, projects: [params.config, ...params.projects] } : method === 'definition' ? [params.path === 'main.ts' ? declaration : at] : { contents: { kind: 'markdown', value: '```typescript\n' + (hover ?? (alias ? '(alias) ' : '') + 'function label(): "committed"') + '\n```\n\nA label.' } }
        if (method === 'hover' && changeInstall) {
          changeInstall()
          changeInstall = undefined
        }
        if (method === 'hover' && disconnectOnHover) {
          disconnectOnHover = false
          socket.destroy()
          return
        }
        const reply = method === 'hover' && (reason || stopped) ? { error: { code: -32001, data: { reason: reason ?? 'STOPPED' } } } : { result }
        if (method === 'hover' && stopped) stopped--
        const send = () => socket.write(JSON.stringify({ jsonrpc: '2.0', id, ...reply }) + '\n')
        if (method === 'hover' && holdHover) holdHover(send)
        else send()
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
  const worker = symbolWorker({ 'tsconfig.json': '{"include":["*.ts","*.js"],"compilerOptions":{"allowJs":true}}', 'main.ts': 'function label() { return 1 }\nexport { label }\n', 'use.js': "label()\n", 'second.js': "label()\n", 'gone.ts': 'let      label = gone()\nexport {}\n', 'from.ts': "import { label } from 'gone'\nlabel(1)\n" }, { 'main.ts': 'export function label() { return 2 }\n' }, (why) => fallback.push(why))
  t.after(() => worker.dispose())
  await enable(worker)
  let id = 0
  const ask = (want, path, panel = 'one', resume, loaded) => worker.find({
    id: String(++id), want, resume, loaded, where: { ref: worker.before, files: ['use.js'] },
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
  for (reason of ['PACKAGES_DIFFER', 'NOT_READY', 'MEMORY_LIMIT']) {
    assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: 'function label(): number', docs: '' })
  }
  reason = undefined
  const sharedType = { state: 'type', signature: '(alias) label(): "committed"\nimport label', docs: 'A label.' }
  stopped = 1
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, sharedType)
  stopped = 2
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: 'function label(): number', docs: '' })
  assert.equal(stopped, 0)
  disconnectOnHover = true
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, sharedType)
  const secondPanelSocket = viewSockets.at(-1)
  // An `any` of the server is asked of the own engine, too: one of the two answers is taken, whole, and a type goes before a bare `any`.
  for (const [path, said, want] of [
    ['main.ts', 'const label: any', { state: 'type', signature: 'function label(): number', docs: '' }],
    ['gone.ts', 'const label: any[]', { state: 'type', signature: 'const label: any[]', docs: 'A label.' }],
    ['from.ts', '(method) label(x: any): number', { state: 'type', signature: '(method) label(x: any): number', docs: 'A label.' }],
    ['from.ts', 'const label: any', { state: 'type', signature: 'import label', docs: '', unsure: true }],
    ['gone.ts', 'const label: any', { state: 'type', signature: 'let label: any', docs: '', unsure: true }]
  ]) {
    hover = said
    assert.deepEqual((await ask('type', path, 'two')).answer, want)
  }
  hover = undefined

  await t.test('idle panels release their connection after the last answer', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
    try {
      const idle = 300_000
      assert.deepEqual((await ask('type', 'main.ts', 'idle')).answer, sharedType)
      const old = viewSockets.at(-1)
      t.mock.timers.tick(idle - 1)
      const held = Promise.withResolvers()
      holdHover = (send) => { holdHover = undefined; held.resolve(send) }
      const running = ask('type', 'main.ts', 'idle')
      const send = await held.promise
      t.mock.timers.tick(idle + 1)
      send()
      assert.deepEqual((await running).answer, sharedType)

      t.mock.timers.tick(idle - 1)
      assert.deepEqual((await ask('type', 'main.ts', 'other')).answer, sharedType)
      const other = viewSockets.at(-1)
      assert.equal((await ask('definition', 'main.ts', 'idle', undefined, true)).answer.state, 'found')
      const ending = once(old, 'close')
      t.mock.timers.tick(1)
      const before = opened.length
      const pair = [ask('type', 'main.ts', 'idle'), ask('type', 'main.ts', 'idle')]
      assert.deepEqual((await Promise.all(pair)).map(({ answer }) => answer), [sharedType, sharedType])
      await ending
      assert.equal(opened.length, before + 1)
      assert.equal(other.destroyed, false)

      const late = Promise.withResolvers()
      holdHover = (send) => { holdHover = undefined; late.resolve(send) }
      const outdated = ask('type', 'main.ts', 'idle')
      const sendLate = await late.promise
      worker.close('idle')
      sendLate()
      assert.equal((await outdated).answer.state, 'cancelled')
      assert.deepEqual((await ask('type', 'main.ts', 'idle')).answer, sharedType)
      worker.close('idle')
      t.mock.timers.tick(1)
      assert.deepEqual((await ask('type', 'main.ts', 'idle')).answer, sharedType)
      const replacement = viewSockets.at(-1)
      t.mock.timers.tick(idle - 1)
      assert.equal(replacement.destroyed, false)
      worker.close('idle')
      worker.close('other')
    } finally {
      holdHover = undefined
      t.mock.timers.reset()
    }
  })

  const checkoutSource = {
    key: worker.before, sha: worker.before, gitRoot: opened[0].checkout, disk: opened[0].checkout,
    tree: async () => ['tsconfig.json', 'main.ts'],
    read: async (paths) => paths.map((path) => path === 'tsconfig.json' ? '{"files":["main.ts"]}' : 'function label() { return 1 }\n')
  }
  const direct = (t, enabled = () => true) => {
    const life = new AbortController()
    t.after(() => life.abort())
    const service = sharedTypeScript(life.signal, () => {}, {
      enabled,
      choose: async () => ({ home, path: join(home, 'bin', 'shared-tsserver') }),
      connect: async (_choice, _stop, open) => open(() => {})
    })
    const spot = { path: 'main.ts', line: 1, col: 10, word: 'label' }
    return { service, find: (source, want = 'definition') => service.find('direct', source.key, source, want, spot, life.signal) }
  }
  await t.test('a definition reply survives the socket closing before its line is read', async (t) => {
    const { service, find } = direct(t)
    const reading = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const source = { ...checkoutSource, read: async (paths) => {
      if (paths.includes('main.ts')) { reading.resolve(); await resume.promise }
      return checkoutSource.read(paths)
    } }
    const answer = find(source)
    await reading.promise
    viewSockets.at(-1).end()
    while (service.loaded('direct', source.key)) await setImmediate()
    resume.resolve()
    assert.deepEqual(await answer, { state: 'found', self: true, places: [
      { path: 'main.ts', line: 1, col: 10, name: 'label', text: 'function label() { return 1 }' }
    ] })
  })
  await t.test('disabling the server during project selection lets the existing engine answer', async (t) => {
    let enabled = true
    const { service, find } = direct(t, () => enabled)
    assert.deepEqual(await find(checkoutSource, 'type'), sharedType)
    const selecting = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const source = { ...checkoutSource, tree: async () => {
      selecting.resolve()
      await resume.promise
      return checkoutSource.tree()
    } }
    const answer = find(source)
    await selecting.promise
    service.disable()
    enabled = false
    resume.resolve()
    assert.equal(await answer, undefined)
  })

  const nested = symbolWorker({
    'tsconfig.json': '{"files":["base.ts"]}', 'base.ts': 'export const label = 0\n',
    'pkg/tsconfig.json': '{"extends":"fixture-preset"}', 'pkg/nested.ts': 'export const label = 1\n'
  }, undefined, (why) => fallback.push(why))
  t.after(() => nested.dispose())
  await enable(nested)
  const nest = (path, want = 'type', loaded, panel) => nested.find({
    id: String(++id), want, loaded, where: { ref: nested.after },
    spot: { path, line: 1, col: 14, word: 'label' }
  }, panel)
  await nest('base.ts', 'type', undefined, 'seed')
  const checkout = opened.at(-1).checkout
  nested.close('seed')
  const preset = join(checkout, 'node_modules', 'fixture-preset')
  mkdirSync(preset)
  const settings = join(preset, 'tsconfig.json')
  writeFileSync(settings, '{"files":["${configDir}/nested.ts"]}')
  const shared = { state: 'type', signature: '(alias) label(): "committed"\nimport label', docs: 'A label.' }
  const viewCount = opened.length
  assert.deepEqual((await nest('pkg/nested.ts')).answer, shared)
  assert.deepEqual((await nest('base.ts')).answer, shared)
  assert.deepEqual((await nest('pkg/nested.ts')).answer, shared)
  assert.equal(opened.length, viewCount + 2)
  assert.equal((await nest('pkg/nested.ts', 'definition', true)).answer.state, 'found')
  assert.equal(opened.length, viewCount + 2)

  writeFileSync(join(checkout, 'unrelated.txt'), 'new')
  assert.deepEqual((await nest('pkg/nested.ts')).answer, shared)
  mkdirSync(join(checkout, 'node_modules', '.fixture-cache'))
  assert.deepEqual((await nest('pkg/nested.ts')).answer, shared)
  assert.equal(opened.length, viewCount + 2)

  const updated = '{"files":["${configDir}/nested.ts"],"compilerOptions":{"checkJs":true}}'
  watchSettings = settings
  changeInstall = () => writeFileSync(settings, updated)
  assert.deepEqual((await nest('pkg/nested.ts')).answer, { state: 'type', signature: 'const label: 1', docs: '' })
  assert.equal(opened.length, viewCount + 2)
  assert.deepEqual((await nest('pkg/nested.ts')).answer, shared)
  assert.equal(opened.length, viewCount + 3)
  assert.equal(opened.at(-1).settings, updated)
  writeFileSync(join(checkout, 'package-lock.json'), '{}')
  assert.deepEqual((await nest('pkg/nested.ts')).answer, { state: 'type', signature: 'const label: 1', docs: '' })
  assert.equal(opened.length, viewCount + 3)
  assert.deepEqual((await nest('pkg/nested.ts')).answer, shared)
  assert.equal(opened.length, viewCount + 4)
  const left = once(secondPanelSocket, 'close')
  await worker.server('off')
  await left
  assert.deepEqual((await ask('type', 'main.ts', 'two')).answer, { state: 'type', signature: 'function label(): number', docs: '' })

  // The person turns the setting on in Settings while an off from the panel is still being saved.
  let on = false, settingsServer, tell, notification, holdRead
  let beforeWrite
  let saved = Promise.withResolvers(), finishSave = Promise.withResolvers()
  const initialRead = Promise.withResolvers(), checking = Promise.withResolvers(), finishCheck = Promise.withResolvers()
  holdRead = initialRead.promise
  const life = new AbortController()
  t.after(() => life.abort())
  const change = (value) => { on = value; notification = tell({ key: 'symbolServerBeta' }) }
  symbolRequests({
    log() {},
    storage: offSettings,
    panels: { handle: (method, fn) => { if (method === 'symbols.server') settingsServer = fn }, post() {} },
    settings: {
      get: async () => { const value = on; await holdRead; return value },
      onDidChange: (fn) => { tell = fn; return { dispose() {} } },
      set: async (_, value) => {
        await beforeWrite?.(value)
        change(value)
        if (!value) { saved.resolve(); await finishSave.promise }
      }
    }
  }, { tabWs: async () => undefined, workspaces: async () => { checking.resolve(); await finishCheck.promise; return [] } }, life.signal)
  const panel = { server: (action, agreement) => settingsServer({ action, agreement }, { panel: { id: 'settings' } }) }
  await t.test('the initial off setting does not cancel an enable already checking the install', async () => {
    holdRead = undefined
    const enabling = panel.server('enable')
    await checking.promise
    initialRead.resolve()
    await setImmediate()
    finishCheck.resolve()
    assert.equal((await enabling).state, 'confirm-local')
  })
  assert.equal((await panel.server('enable')).state, 'confirm-local')
  const turnedOff = panel.server('off')
  await saved.promise
  change(true)
  finishSave.resolve()
  await turnedOff
  for (let i = 0; i < 100 && (await panel.server('status')).state !== 'ready'; i++) await new Promise((done) => setTimeout(done, 20))
  assert.equal(on, true)
  assert.equal((await panel.server('status')).state, 'ready')
  const epoch = () => JSON.parse(readFileSync(globSync('{.verdict,.verdict-dev}/tsd/state.json', { cwd: home }).map((path) => join(home, path))[0], 'utf8')).epoch
  await t.test('a delayed panel off notification leaves the next confirmation and epoch in place', async () => {
    const before = epoch()
    saved = Promise.withResolvers()
    finishSave = Promise.withResolvers()
    const echoRead = Promise.withResolvers()
    holdRead = echoRead.promise
    const off = panel.server('off')
    await saved.promise
    const echo = notification
    finishSave.resolve()
    await off
    holdRead = undefined
    assert.equal((await panel.server('enable')).state, 'confirm-local')
    echoRead.resolve()
    await echo
    await setImmediate()
    assert.equal((await panel.server('status')).state, 'confirm-local')
    assert.equal(epoch(), before + 1)

    // A separate write from Settings still closes the confirmation and saves off.
    change(false)
    await notification
    assert.equal((await panel.server('status')).state, 'off')
    assert.equal(epoch(), before + 2)
  })
  await t.test('cancel during confirmation save leaves both the setting and server off', async () => {
    const writes = [Promise.withResolvers(), Promise.withResolvers()]
    const reached = [Promise.withResolvers(), Promise.withResolvers()]
    const onRead = Promise.withResolvers()
    beforeWrite = (value) => { const i = Number(value); reached[i].resolve(); return writes[i].promise }
    await panel.server('enable')
    await panel.server('accept', { version: '1.2.3', sha256: '' })
    await reached[1].promise
    const off = panel.server('off')
    holdRead = onRead.promise
    writes[1].resolve()
    await reached[0].promise
    const restoring = notification
    onRead.resolve()
    await setImmediate()
    writes[0].resolve()
    await off
    await restoring
    beforeWrite = holdRead = undefined
    assert.equal(on, false)
    assert.equal((await panel.server('status')).enabled, false)
  })
  await t.test('a lookup retry cannot dismiss a Settings off during confirmation', async (t) => {
    const before = epoch()
    const session = new AbortController()
    t.after(() => session.abort())
    const handlers = new Map()
    const reads = Promise.withResolvers()
    const checking = Promise.withResolvers(), finishCheck = Promise.withResolvers()
    let on = false, watch, initial = true, inspect = false
    symbolRequests({ log() {}, storage: offSettings, panels: { handle: (method, fn) => handlers.set(method, fn), post() {} }, settings: {
      get: async () => {
        if (initial) { initial = false; throw new Error('Settings not available yet') }
        const value = on
        await reads.promise
        return value
      },
      onDidChange: (fn) => { watch = fn; return { dispose() {} } },
      set: async (_, value) => { on = value; watch({ key: 'symbolServerBeta' }) }
    } }, { tabWs: async () => undefined, workspaces: async () => {
      if (inspect) { checking.resolve(); await finishCheck.promise }
      return []
    } }, session.signal)
    const context = { panel: { id: 'settings' }, signal: session.signal }
    const server = (action, agreement) => handlers.get('symbols.server')({ action, agreement }, context)
    assert.equal((await server('enable')).state, 'confirm-local')
    inspect = true
    await server('accept', { version: '1.2.3', sha256: '' })
    await checking.promise
    const off = watch({ key: 'symbolServerBeta' })
    // The empty ref stops the lookup locally after it has retried the setting read.
    const lookup = assert.rejects(handlers.get('symbols.find')({ want: 'type', where: { ref: '' },
      spot: { path: 'a.ts', line: 1, col: 1, word: 'a' } }, context), /git ref/)
    reads.resolve()
    await lookup
    finishCheck.resolve()
    await off
    while ((await server('status')).state === 'checking') await setImmediate()
    assert.equal(on, false)
    assert.equal((await server('status')).enabled, false)
    assert.equal(epoch(), before + 1)
  })
  assert.equal(references, 0)
  assert.ok(fallback.includes('symbols engine: existing type (type)'))
  assert.deepEqual(fallback.filter((line) => line.startsWith('symbols shared fallback:')), ['PACKAGES_DIFFER', 'NOT_READY', 'MEMORY_LIMIT', 'STOPPED', 'PROJECT_SCOPE', 'PROJECT_SCOPE'].map((value) => 'symbols shared fallback: ' + value))
  await t.test('npm types check the shared hover after the first answer', async (t) => {
    const files = {
      'package.json': '{"dependencies":{"sample":"1.2.3"}}',
      'tsconfig.json': '{"include":["main.ts"]}',
      'main.ts': "import { n } from 'sample'\nexport const value = -n\nexport const plain = { a: 1, b: 'x' }"
    }
    let consent = 1, changed
    const checking = symbolWorker(files, files, undefined, false, undefined, {
      get: async () => ({ on: true, consent }),
      onDidChange: (fn) => { changed = fn; return { dispose() {} } }
    })
    t.after(() => checking.dispose())
    await enable(checking)
    hover = 'const value: number'
    try {
      const { answer } = await checking.find({ id: 'npm-shared', want: 'type', where: { ref: checking.before, owners: ['team'] },
        spot: { path: 'main.ts', line: 2, col: 14, word: 'value' } })
      assert.equal(answer.signature, 'const value: number')
      assert.equal(answer.cause, undefined)
      assert.equal(answer.npmOffer, true)
      assert.deepEqual(await checking.npmTypes('npm-shared'), { reason: 'npmVersion' })
      consent = 0
      changed({ key: 'npmTypes' })
      await setImmediate()
      const old = await checking.find({ id: 'npm-consent', want: 'type', where: { ref: checking.before, owners: ['team'] },
        spot: { path: 'main.ts', line: 2, col: 14, word: 'value' } })
      assert.equal(old.answer.signature, 'const value: number')
      assert.deepEqual(await checking.npmTypes('npm-consent'), { reason: 'npmConsent' })
      hover = 'const plain: { a: number; b: string }'
      const plain = { id: 'npm-certain', want: 'type', where: { ref: checking.before, owners: ['team'] }, spot: { path: 'main.ts', line: 3, col: 14, word: 'plain' } }
      assert.equal((await checking.find(plain)).answer.npmOffer, true)
      assert.deepEqual(await checking.npmTypes('npm-certain'), { confirmed: true })
      consent = 1
      changed({ key: 'npmTypes' })
      await setImmediate()
      hover = 'const plain: any'
      const own = (await checking.find({ ...plain, id: 'npm-escalated' })).answer
      assert.equal(own.signature.replace(/\s+/g, ' '), 'const plain: { a: number; b: string; }')
      assert.equal(own.npmOffer, undefined)

    } finally { hover = undefined }
  })

})
