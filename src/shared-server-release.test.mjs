import assert from 'node:assert/strict'
import childProcess, { execFileSync } from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { createHash } from 'node:crypto'
import fsPromises, { access, chmod, chown, lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'
import { sharedServerRelease } from './shared-server-release.ts'
import { sharedTypeScript } from './shared-tsserver.ts'

const fixtureManifest = (platform, arch) => Response.json({
  version: '1.0.0', protocol: 1, files: { [platform + '-' + arch]: {
    name: `shared-tsserver-${platform}-${arch}.gz`, size: 1, sha256: 'a'.repeat(64)
  } }
})

test('allows only the macOS admin group to write an installed server directory', {
  skip: process.platform !== 'darwin' || !process.getgroups().includes(80) || !process.getgroups().some((gid) => gid !== 80)
}, async (t) => {
  const directory = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'va-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const bin = join(directory, 'bin')
  const launcher = join(bin, 'shared-tsserver')
  await mkdir(bin)
  await writeFile(launcher, '', { mode: 0o700 })
  await chown(bin, process.getuid(), 80)
  await chmod(bin, 0o770)
  const release = sharedServerRelease({
    directory, global: () => launcher, request: async () => fixtureManifest('darwin', process.arch),
    version: async () => ({ name: 'shared-tsserver', version: '1.2.3', protocol: 1 })
  })
  assert.deepEqual(await release.action('restore'), { state: 'ready', version: '1.2.3', installed: true })
  await chown(bin, process.getuid(), process.getgroups().find((gid) => gid !== 80))
  assert.equal((await release.action('restore')).state, 'confirm')
  await chown(bin, process.getuid(), 80)
  await chmod(bin, 0o772)
  assert.equal((await release.action('restore')).state, 'confirm')
  await chmod(bin, 0o770)
  await chown(launcher, process.getuid(), 80)
  await chmod(launcher, 0o770)
  assert.equal((await release.action('restore')).state, 'confirm')
})

test('accepts only a proven private Linux group without changing folder modes', async (t) => {
  const root = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vl-'))
  const uid = process.getuid(), gid = process.getgid()
  const home = join(root, 'home')
  const owned = join(home, '.verdict')
  const bin = join(home, 'bin\t\u061c\u200e\u200f')
  const launcher = join(bin, 'shared-tsserver')
  const previous = process.env.HOME
  t.after(async () => { process.env.HOME = previous; await rm(root, { recursive: true, force: true }) })
  process.env.HOME = home
  await mkdir(bin, { recursive: true })
  await mkdir(owned)
  for (const path of [home, bin, owned]) {
    await chown(path, uid, gid)
    await chmod(path, 0o775)
  }
  await writeFile(launcher, '', { mode: 0o700 })
  const own = `owner:x:${uid}:${gid}::/home/owner:/bin/sh\n`
  let passwd = own, group = `private:x:${gid}:\n`
  const localSources = 'passwd: files systemd\ngroup: files systemd\n'
  let nsswitch = localSources
  const logs = []
  const release = sharedServerRelease({
    global: () => launcher, linuxAccounts: async () => ({ passwd, group, nsswitch }), log: (message) => logs.push(message),
    platform: 'linux', arch: 'x64', request: async () => fixtureManifest('linux', 'x64'),
    version: async () => ({ name: 'shared-tsserver', version: '1.2.3', protocol: 1 })
  })
  assert.equal((await release.action('restore')).state, 'ready')
  const mode = async (path) => (await lstat(path)).mode & 0o777
  assert.equal(await mode(owned), 0o775)
  assert.equal(await mode(join(owned, 'tsd')), 0o700)
  assert.equal(await mode(home), 0o775)
  assert.equal(await mode(bin), 0o775)
  await chmod(home, 0o700)
  const parentRefused = async () => {
    assert.deepEqual(await release.action('enable'), { state: 'failed', reason: 'enable' })
    assert.equal(await mode(owned), 0o775)
  }
  group = `private:x:${gid}:someone\n`
  await parentRefused()
  group = `private:x:${gid}:\n`
  for (const sources of [
    localSources + 'initgroups: files sss\n',
    localSources.replace('group: files systemd', 'group: files ldap'),
    localSources.replace('passwd: files systemd', 'passwd: files [SUCCESS=return]'),
    localSources + 'initgroups: files # comment\n',
    'passwd: files\n',
  ]) {
    nsswitch = sources
    await parentRefused()
  }
  nsswitch = localSources
  passwd += `owner:x:${uid + 1}:${gid + 1}::/home/another:/bin/sh\n`
  await parentRefused()
  passwd = own
  await chmod(join(owned, 'tsd'), 0o775)
  await parentRefused()
  assert.equal(await mode(join(owned, 'tsd')), 0o775)
  await chmod(join(owned, 'tsd'), 0o700)
  // Make the parent private so the remaining cases isolate the program directory.
  await chmod(owned, 0o700)
  const refused = async () => {
    const count = logs.length
    assert.equal((await release.action('enable')).state, 'confirm')
    assert.deepEqual(logs.slice(count), ['shared-tsserver setup: PATH_REFUSED ' + JSON.stringify(bin).replace(/\u061c/g, '\\u061c').replace(/\u200e/g, '\\u200e').replace(/\u200f/g, '\\u200f')])
  }
  group = `private:x:${gid}:someone\n`
  await refused()
  group = `private:x:${gid}:owner\n`
  passwd += `someone:x:${uid + 1}:${gid}::/home/someone:/bin/sh\n`
  await refused()
  passwd = own
  group = ''
  await refused()
  group = `private:x:${gid}:owner\n`
  passwd = ''
  await refused()
  passwd = own
  await chmod(bin, 0o777)
  await refused()
  await chmod(bin, 0o775)
  const malformed = sharedServerRelease({
    directory: root, global: () => undefined, request: async () => new Response('fixture-private-value'),
    log: (message) => logs.push(message),
  })
  assert.deepEqual(await malformed.action('enable'), { state: 'failed', reason: 'download' })
  assert.equal(logs.at(-1), 'shared-tsserver manifest: FAILED')
})

test('retries a racing hello through the npm launcher and rechecks after removal', {
  timeout: 12_000, skip: !['darwin', 'linux'].includes(process.platform)
}, async (t) => {
  const home = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vn-'))
  const bin = join(home, '.nvm', 'versions', 'node', 'v24.0.0', 'bin')
  const launcher = join(bin, 'shared-tsserver')
  const life = new AbortController()
  const env = { HOME: home, PATH: '/usr/bin:/bin', NVM_BIN: undefined, NVM_DIR: undefined,
    npm_config_prefix: undefined }
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]))
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  t.after(async () => {
    life.abort()
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    await rm(home, { recursive: true, force: true })
  })
  await mkdir(bin, { recursive: true })
  await symlink(process.execPath, join(bin, 'node'))
  await writeFile(launcher, '#!/bin/sh\nexec node "$(dirname "$0")/server.cjs" "$@"\n', { mode: 0o700 })
  await writeFile(join(bin, 'server.cjs'), `
const { chmodSync, existsSync, mkdirSync, writeFileSync } = require('node:fs')
const { createServer } = require('node:net')
const path = process.env.HOME + '/.shared-tsserver/run'
if (process.argv.slice(2).join(' ') === 'version --json') {
  console.log(JSON.stringify({ name: 'shared-tsserver', version: '1.2.3', protocol: 1 }))
} else if (process.argv[2] === 'serve') {
  process.umask(0o077)
  mkdirSync(path, { recursive: true, mode: 0o700 })
  const raced = process.env.HOME + '/raced'
  const server = createServer((socket) => {
    if (!existsSync(raced)) {
      writeFileSync(raced, 'EOF')
      server.close(() => writeFileSync(process.env.HOME + '/first-closed', 'EOF'))
      return socket.destroy()
    }
    socket.once('data', (data) => {
      const { id, method } = JSON.parse(data)
      if (method !== 'hello') return socket.destroy()
      socket.write(JSON.stringify({ jsonrpc: '2.0', id, result: { version: 1 } }) + '\\n')
    })
    socket.on('close', () => server.close(() => writeFileSync(process.env.HOME + '/served', 'hello')))
  })
  server.listen(path + '/server.sock', () => chmodSync(path + '/server.sock', 0o600))
  setTimeout(() => server.close(), 4000).unref()
}
`)
  let excluded = [home]
  let writes = 0
  const release = sharedServerRelease({
    onEnabled: async () => { writes++ },
    workspaces: async () => excluded,
    request: () => assert.fail('unexpected download')
  })
  assert.equal((await release.action('restore')).state, 'failed')
  excluded = []
  assert.deepEqual(await release.action('restore'), { state: 'ready', version: '1.2.3', installed: true })
  assert.equal(writes, 0)
  release.stop()
  assert.deepEqual(await release.action('enable'), { state: 'confirm-local', version: '1.2.3', installed: true })
  assert.equal(release.enabled(), false)
  await release.action('accept', { version: '1.2.3', sha256: '' })
  for (let i = 0; i < 80 && !release.enabled(); i++) await delay(10)
  assert.equal(release.enabled(), true)
  assert.equal(writes, 1)
  assert.equal((await release.choose()).path, launcher)
  const socketPath = join(home, '.shared-tsserver', 'run', 'server.sock')
  const stat = fsPromises.lstat
  let firstCheck = false
  const restoreStat = () => { fsPromises.lstat = stat; syncBuiltinESMExports() }
  fsPromises.lstat = async (path, ...args) => {
    if (path === socketPath) {
      if (firstCheck) {
        restoreStat()
        // The peer can close while the client is checking the connected socket.
        const deadline = AbortSignal.timeout(2000)
        while (!await access(join(home, 'first-closed')).then(() => true, () => false))
          await delay(10, undefined, { signal: deadline })
      } else {
        const info = await stat(path, ...args)
        firstCheck = true
        return info
      }
    }
    return stat(path, ...args)
  }
  syncBuiltinESMExports()
  t.after(restoreStat)
  sharedTypeScript(life.signal, () => {}, release).warm()
  let served
  for (let i = 0; i < 80 && !served; i++) {
    await delay(50)
    served = await readFile(join(home, 'served'), 'utf8').catch(() => undefined)
  }
  assert.equal(served, 'hello')
  let received = false
  const server = createServer((socket) => {
    socket.on('data', () => { received = true })
    socket.end()
  })
  await new Promise((done) => server.listen(socketPath, done))
  t.after(() => server.close())
  await chmod(socketPath, 0o666)
  sharedTypeScript(life.signal, () => {}, release).warm()
  for (let i = 0; i < 80 && (await release.action('status')).state !== 'failed'; i++) await delay(10)
  assert.deepEqual(await release.action('status'), { state: 'failed', reason: 'start' })
  assert.equal(received, false)
  await rm(launcher)
  assert.equal(await release.choose(), undefined)
})

test('consent, verified staging, independent review connections and rollback', { timeout: 20000 }, async (t) => {
  const directory = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vr-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let now = 100_000_000, elapsed = 0, release = '1.0.0', bad = false, foreign = false
  let metadata = 0, assets = 0, pauseDownload, downloaded
  const expected = (version) => ({ name: 'shared-tsserver', protocol: 1, version })
  const options = {
    directory, platform: 'darwin', arch: 'arm64', global: () => undefined, clock: () => now, steadyClock: () => elapsed,
    version: async (path) => expected(await readFile(path, 'utf8')),
    request: async (url, options) => {
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'manual')
      assert.ok(url.startsWith('https://github.com/selenehyun/shared-tsserver/releases/'))
      const packed = gzipSync(release)
      if (url.endsWith('/latest.json')) {
        metadata++
        if (foreign) return new Response(null, { status: 302, headers: { location: 'https://example.invalid/release' } })
        return Response.json({ version: release, protocol: 1, files: { 'darwin-arm64': {
          name: 'shared-tsserver-darwin-arm64.gz', size: packed.length,
          sha256: bad ? '0'.repeat(64) : createHash('sha256').update(packed).digest('hex')
        } } })
      }
      assets++
      downloaded?.()
      if (pauseDownload) await pauseDownload
      assert.match(url, /\/download\/v[\d.]+\/shared-tsserver-darwin-arm64.gz$/)
      return new Response(packed)
    },
  }
  let setting = false
  let pause
  let finishing
  const client = sharedServerRelease({ ...options, onEnabled: async () => {
    finishing?.()
    if (pause) await pause
    setting = true
  } })
  const turnOff = sharedServerRelease({ ...options, onDisabled: async () => { setting = false } })
  const accept = async (manager) => {
    const { version, sha256 } = await manager.action('status')
    return manager.action('accept', { version, sha256 })
  }
  const cannotSave = sharedServerRelease({ ...options, onEnabled: async () => { throw new Error('setting unavailable') } })
  const other = sharedServerRelease(options)
  const lagging = sharedServerRelease(options)
  async function until(fn) {
    for (let attempt = 0; attempt < 250; attempt++) {
      if (await fn()) return
      await new Promise((done) => setTimeout(done, 10))
    }
    assert.fail('release job did not settle')
  }
  assert.equal(await client.choose(), undefined)
  assert.equal((await client.action('enable')).state, 'confirm')
  assert.equal(assets, 0)
  client.stop()
  await client.action('accept', { version: '1.0.0', sha256: '0'.repeat(64) })
  await until(async () => (await client.action('status')).state === 'confirm')
  assert.equal(assets, 0)
  assert.equal((await client.action('cancel')).state, 'off')
  foreign = true
  assert.deepEqual(await client.action('enable'), { state: 'failed', reason: 'download' })
  assert.equal(assets, 0)
  foreign = false
  bad = true
  await client.action('enable')
  await accept(client)
  await until(async () => (await client.action('status')).state === 'failed')

  bad = false
  await client.action('enable')
  await client.action('accept', { version: '1.0.0', sha256: '0'.repeat(64) })
  await until(async () => (await client.action('status')).state === 'confirm')
  assert.equal(assets, 1)
  await Promise.all([client.action('enable'), other.action('enable'), lagging.action('enable')])
  const orphan = join(directory, 'server-orphan')
  await mkdir(orphan)
  await client.tick()
  await access(orphan)
  elapsed += 16 * 60_000
  await client.tick()
  await assert.rejects(access(join(directory, 'server-orphan')))
  await cannotSave.action('enable')
  await accept(cannotSave)
  await until(async () => (await cannotSave.action('status')).state === 'failed')
  assert.deepEqual(await cannotSave.action('status'), { state: 'failed', reason: 'enable' })
  assert.equal(cannotSave.enabled(), false)
  assert.equal((await sharedServerRelease(options).action('restore')).state, 'confirm')
  await Promise.all([accept(client), accept(other)])
  await until(async () => (await other.action('status')).state === 'ready')
  await until(async () => (await client.action('status')).state === 'ready')
  assert.ok(assets === 3 || assets === 4)
  const old = await client.choose()
  assert.equal(old.version, '1.0.0')
  const before = metadata
  release = '1.1.0'
  await client.tick()
  assert.equal(metadata, before)
  now += 86_400_000
  await client.tick()
  await until(async () => (await client.choose()).version === '1.1.0')
  const pending = await client.choose()
  const { current: oldInstall } = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8'))
  await accept(lagging)
  await until(async () => (await lagging.action('status')).state === 'ready')
  assert.equal((await lagging.choose()).version, '1.1.0')
  // A damaged newer candidate must not make an older consent replace the valid install.
  await client.connect(pending, new AbortController().signal, async () => ({ close() {} }))
  const stateFile = join(directory, 'state.json')
  if (process.platform === 'darwin') {
    const saved = await readFile(stateFile, 'utf8')
    const exec = childProcess.execFile
    childProcess.execFile = (file, args, ...rest) => {
      if (file === '/bin/ls' && args.includes(pending.path)) {
        queueMicrotask(() => rest.at(-1)(Object.assign(new Error('spawn'), { code: 'ENOENT' })))
      } else return exec(file, args, ...rest)
    }
    syncBuiltinESMExports()
    try {
      await assert.rejects(client.connect(pending, new AbortController().signal, () => assert.fail('unchecked server dialed')))
    } finally {
      childProcess.execFile = exec
      syncBuiltinESMExports()
    }
    assert.equal(await readFile(stateFile, 'utf8'), saved)
    await access(pending.path)
  }
  const life = new AbortController()
  const shared = sharedTypeScript(life.signal, () => {}, client)
  t.after(() => life.abort())
  execFileSync('git', ['init', '--quiet', '--template=', directory])
  const sha = 'a'.repeat(40)
  const source = { sha, key: sha, commit: sha, gitRoot: directory, disk: directory,
    tree: async () => ['sample.ts'], read: async () => ['const first = 1\nconst second = 2'] }
  const definition = (loaded, panel = 'review') => shared.find(panel, 'head', source, 'definition',
    { path: 'sample.ts', line: 1, col: 7, word: 'first' }, life.signal, loaded)
  async function serve(choice, line) {
    const dir = join(choice.home, '.shared-tsserver', 'run')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const socketPath = join(dir, 'server.sock')
    const peers = new Set()
    const server = createServer((socket) => {
      peers.add(socket)
      socket.on('close', () => peers.delete(socket))
      let input = ''
      socket.setEncoding('utf8').on('data', async (chunk) => {
        input += chunk
        let end
        while ((end = input.indexOf('\n')) >= 0) {
          const { id, method } = JSON.parse(input.slice(0, end))
          input = input.slice(end + 1)
            const result = method === 'hello' ? { version: 1 } : method === 'openView' ? { viewId: 'sample' } :
            [{ uri: 'file:///__tsd__/root/sample.ts', range: { start: { line, character: 6 }, end: { line, character: 11 } } }]
          socket.write(JSON.stringify({ id, result }) + '\n')
        }
      })
    })
    await new Promise((done) => server.listen(socketPath, done))
    await chmod(socketPath, 0o600)
    t.after(() => { for (const peer of peers) peer.destroy(); server.close() })
    return { peers, close: () => new Promise((done) => server.close(done)) }
  }
  const older = await serve(pending, 0)
  assert.equal((await definition()).places[0].line, 1)
  release = '1.2.0'
  now += 86_400_000
  let resume
  pauseDownload = new Promise((done) => { resume = done })
  const started = new Promise((done) => { downloaded = done })
  const update = client.tick()
  await started
  const during = AbortSignal.timeout(2000)
  try {
    const lookup = await Promise.race([
      definition(undefined, 'during-download'),
      new Promise((_, reject) => during.addEventListener('abort', () => reject(during.reason), { once: true })),
    ])
    assert.equal(lookup.places[0].line, 1)
  } finally { resume(); pauseDownload = undefined; downloaded = undefined }
  await update
  const newer = await client.choose()
  assert.equal(newer.version, '1.2.0')
  const damagedPending = JSON.parse(await readFile(stateFile, 'utf8')).pending
  await assert.rejects(client.connect(newer, life.signal, async () => { throw new Error('startup failed') }), /startup failed/)
  assert.equal((await client.choose(newer)).path, pending.path)
  assert.equal((await client.choose()).path, newer.path)
  await writeFile(newer.path, 'damaged update')
  assert.equal((await definition(true)).places[0].line, 1)
  assert.equal((await definition(undefined, 'damaged-update')).places[0].line, 1)
  assert.equal((await client.choose()).path, pending.path)
  shared.close('during-download')
  shared.close('damaged-update')
  release = '1.0.0'
  const stale = sharedServerRelease(options)
  const state = JSON.parse(await readFile(stateFile, 'utf8'))
  assert.equal(state.pending, undefined)
  await writeFile(stateFile, JSON.stringify({ ...state, consent: false }))
  await stale.action('enable')
  await writeFile(stateFile, JSON.stringify({ ...state, pending: damagedPending }))
  await accept(stale)
  await until(async () => (await stale.action('status')).state === 'ready')
  assert.equal((await stale.choose()).version, '1.1.0')
  release = '1.2.0'
  now += 86_400_000
  await stale.tick()
  await until(async () => (await stale.choose()).version === '1.2.0')
  const replacement = await stale.choose()
  assert.notEqual(replacement.path, newer.path)
  await serve(replacement, 1)
  assert.equal((await definition()).places[0].line, 1)
  assert.equal((await definition(undefined, 'new-review')).places[0].line, 2)
  assert.equal((await definition(true)).places[0].line, 1)
  shared.close('new-review')
  // Roll back the fixture setup for the existing failed-start and cleanup assertions.
  await writeFile(stateFile, JSON.stringify({ ...state, checked: now, current: oldInstall }))
  assert.equal((await client.choose()).version, old.version)
  const connection = new AbortController().signal
  await client.connect(old, connection, async () => ({ close() {} }))
  await chmod(old.path, 0o722)
  await assert.rejects(client.connect(old, connection, () => assert.fail('untrusted current dialed')))
  assert.equal(await client.choose(), undefined)
  await chmod(old.path, 0o700)
  release = '1.0.0'
  assert.equal((await client.action('enable')).state, 'confirm')
  assert.ok(metadata >= before + 2)
  let finish
  pause = new Promise((done) => { finish = done })
  const aboutToEnable = new Promise((done) => { finishing = done })
  await accept(client)
  await aboutToEnable
  const reinstalled = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8')).current
  assert.equal(reinstalled.version, old.version)
  assert.notEqual(join(directory, reinstalled.folder), old.home)
  const off = turnOff.action('off')
  finish()
  assert.equal((await off).state, 'off')
  assert.equal(setting, false)
  assert.equal(await other.choose(), undefined)
  // A launch was accepted under the lock, but its socket has not appeared yet.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  try {
    t.mock.timers.tick(60 * 60_000)
    await turnOff.tick()
    await access(old.path)
  } finally { t.mock.timers.reset() }
  const socket = join(old.home, '.shared-tsserver', 'run', 'server.sock')
  await mkdir(join(old.home, '.shared-tsserver', 'run'), { recursive: true })
  const server = createServer((client) => client.end())
  await new Promise((done) => server.listen(socket, done))
  t.after(() => server.close())
  elapsed += 16 * 60_000
  await turnOff.tick()
  await access(old.path)
  await new Promise((done) => server.close(done))
  await turnOff.tick()
  await assert.rejects(access(old.path))
  await turnOff.tick()
  elapsed += 16 * 60_000
  await turnOff.tick()
  await access(pending.path)
  shared.close('review')
  await older.close()
  await turnOff.tick()
  await assert.rejects(access(pending.path))

  await client.action('enable')
  await accept(client)
  await until(async () => (await client.action('status')).state === 'ready')
  const current = await client.choose()
  release = '1.3.0'
  now += 86_400_000
  await client.tick()
  const candidate = await client.choose()
  assert.equal(candidate.version, '1.3.0')
  let resumeStart, startedStart
  const starting = new Promise((done) => { startedStart = done })
  const paused = new Promise((done) => { resumeStart = done })
  let closed = false
  const opening = client.connect(candidate, life.signal, async () => {
    startedStart()
    await paused
    return { close() { closed = true } }
  }).then(() => undefined, (error) => error)
  await starting
  const deadline = AbortSignal.timeout(2000)
  const within = (work) => Promise.race([work, delay(3000, undefined, { signal: deadline, ref: false })])
  let withdrawn
  try {
    const second = { close() {} }
    assert.equal(await within(other.connect(current, life.signal, async () => second)), second)
    assert.equal((await within(turnOff.action('off'))).state, 'off')
    withdrawn = await readFile(stateFile, 'utf8')
    assert.deepEqual(Object.keys(JSON.parse(withdrawn)), ['epoch'])
  } finally { resumeStart() }
  assert.match((await opening)?.message ?? '', /Server is off/)
  assert.equal(closed, true)
  assert.equal(await readFile(stateFile, 'utf8'), withdrawn)

})

test('global precedence, refused paths and unavailable platforms', async (t) => {
  const directory = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vg-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const launcher = join(directory, 'launcher')
  await writeFile(launcher, '', { mode: 0o700 })
  let installedProtocol = 1, present = true
  const request = () => { assert.fail('unexpected network request') }
  const client = sharedServerRelease({ platform: 'linux', arch: 'x64', request,
    directory, global: () => present ? launcher : undefined,
    version: async () => ({ name: 'shared-tsserver', protocol: installedProtocol, version: '1.0.0' }) })
  assert.deepEqual(await client.action('restore'), { state: 'ready', version: '1.0.0', installed: true })
  assert.equal((await client.choose()).installed, true)
  installedProtocol = 2
  assert.equal(await client.choose(), undefined)
  assert.equal((await client.action('status')).state, 'incompatible')
  present = false
  assert.equal(await client.choose(), undefined)
  const sticky = await mkdtemp('/tmp/verdict-mode-')
  t.after(() => rm(sticky, { recursive: true, force: true }))
  const candidate = join(sticky, 'shared-tsserver')
  await writeFile(candidate, '', { mode: 0o700 })
  const rejected = sharedServerRelease({ directory, request: async () => fixtureManifest(process.platform, process.arch),
    global: () => candidate, version: () => assert.fail('unexpected version probe') })
  assert.equal((await rejected.action('enable')).state, 'confirm')
  const windows = sharedServerRelease({ platform: 'win32', arch: 'x64', request })
  assert.equal((await windows.action('enable')).state, 'unavailable')
})
