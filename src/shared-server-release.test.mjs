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

const noRequest = () => assert.fail('unexpected request')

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
    directory, global: () => launcher, request: noRequest,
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
    platform: 'linux', arch: 'x64', request: noRequest,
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
  await malformed.action('accept', await malformed.action('enable'))
  for (let i = 0; i < 200 && (await malformed.action('status')).state !== 'failed'; i++) await delay(10)
  assert.deepEqual(await malformed.action('status'), { state: 'failed', reason: 'download' })
  assert.equal(logs.at(-1), 'shared-tsserver download: FAILED')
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
    request: noRequest
  })
  assert.equal((await release.action('restore')).state, 'confirm')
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
  let elapsed = 0, bad = false, foreign = false
  let assets = 0, pauseDownload, downloaded
  const expected = (version) => ({ name: 'shared-tsserver', protocol: 1, version })
  const pin = (version) => {
    const packed = gzipSync(version)
    return { version, files: { 'darwin-arm64': { name: 'shared-tsserver-darwin-arm64.gz', size: packed.length, sha256: createHash('sha256').update(packed).digest('hex') } } }
  }
  const options = {
    directory, platform: 'darwin', arch: 'arm64', global: () => undefined, steadyClock: () => elapsed,
    version: async (path) => expected(await readFile(path, 'utf8')),
    request: async (url, options) => {
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'manual')
      // Never `latest`: only the file of a named version.
      const [, version] = /^https:\/\/github\.com\/selenehyun\/shared-tsserver\/releases\/download\/v(\d+\.\d+\.\d+)\/shared-tsserver-darwin-arm64\.gz$/.exec(url) ?? assert.fail(url)
      if (foreign) return new Response(null, { status: 302, headers: { location: 'https://example.invalid/release' } })
      assets++
      downloaded?.()
      if (pauseDownload) await pauseDownload
      const packed = gzipSync(version)
      if (bad) packed[9] ^= 1
      return new Response(packed)
    },
  }
  /** Verdict with these pinned versions, newest first. */
  const verdict = (versions, more) => sharedServerRelease({ ...options, pins: versions.map(pin), ...more })
  let setting = false
  let pause
  let finishing
  const onEnabled = async () => {
    finishing?.()
    if (pause) await pause
    setting = true
  }
  let client = verdict(['1.0.0'], { onEnabled })
  const turnOff = verdict(['1.0.0'], { onDisabled: async () => { setting = false } })
  const accept = async (manager) => {
    const { version, sha256 } = await manager.action('status')
    return manager.action('accept', { version, sha256 })
  }
  const cannotSave = verdict(['1.0.0'], { onEnabled: async () => { throw new Error('setting unavailable') } })
  const other = verdict(['1.0.0'])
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
  const agreed = { version: '1.0.0', sha256: pin('1.0.0').files['darwin-arm64'].sha256 }
  for (const wrong of [() => { foreign = true }, () => { foreign = false; bad = true }]) {
    wrong()
    await client.action('enable')
    await client.action('accept', agreed)
    await until(async () => (await client.action('status')).state === 'failed')
    assert.deepEqual(await client.action('status'), { state: 'failed', reason: 'download' })
    assert.equal(client.enabled(), false)
  }
  bad = false
  await client.action('enable')
  await client.action('accept', { version: '1.0.0', sha256: '0'.repeat(64) })
  await until(async () => (await client.action('status')).state === 'confirm')
  assert.equal(assets, 1)
  await Promise.all([client.action('enable'), other.action('enable')])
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
  assert.equal((await verdict(['1.0.0']).action('restore')).state, 'confirm')
  await Promise.all([accept(client), accept(other)])
  await until(async () => (await other.action('status')).state === 'ready')
  await until(async () => (await client.action('status')).state === 'ready')
  assert.ok(assets === 3 || assets === 4)
  const old = await client.choose()
  assert.equal(old.version, '1.0.0')
  const stateFile = join(directory, 'state.json')
  const saved = async () => JSON.parse(await readFile(stateFile, 'utf8'))
  let before = assets
  // A later Verdict names 1.1.0. The copy of the earlier one goes on, and nothing is fetched until the person presses Update.
  client = verdict(['1.1.0', '1.0.0'])
  assert.deepEqual(await client.action('restore'), { state: 'ready', version: '1.0.0', installed: false, update: true })
  await client.tick()
  assert.equal((await client.choose()).path, old.path)
  assert.equal(assets, before)
  bad = true
  assert.equal((await client.action('update')).update, true)
  await until(async () => (await client.action('status')).state === 'failed')
  assert.deepEqual(await client.action('status'), { state: 'failed', reason: 'download', update: true })
  assert.equal(client.enabled(), true)
  assert.equal((await client.choose()).path, old.path)
  bad = false
  let resume
  const hold = () => {
    pauseDownload = new Promise((done) => { resume = () => { pauseDownload = downloaded = undefined; done() } })
    return new Promise((done) => { downloaded = done })
  }
  let started = hold()
  await client.action('update')
  await started
  const cancelled = client.action('cancel-update')
  resume()
  await cancelled
  assert.equal(client.enabled(), true)
  assert.equal((await client.choose()).path, old.path)
  await client.action('update')
  await until(async () => (await client.action('status')).state === 'ready')
  assert.deepEqual(await client.action('status'), { state: 'ready', version: '1.1.0', installed: false })
  assert.equal(assets, before + 3)
  const pending = await client.choose()
  assert.equal(pending.version, '1.1.0')
  const { current: oldInstall } = await saved()
  assert.equal(oldInstall.version, '1.0.0')
  await client.connect(pending, new AbortController().signal, async () => ({ close() {} }))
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
  client = verdict(['1.2.0', '1.1.0', '1.0.0'], { onEnabled })
  await client.action('restore')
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
  started = hold()
  await client.action('update')
  await started
  const during = AbortSignal.timeout(2000)
  try {
    const lookup = await Promise.race([
      definition(undefined, 'during-download'),
      new Promise((_, reject) => during.addEventListener('abort', () => reject(during.reason), { once: true })),
    ])
    assert.equal(lookup.places[0].line, 1)
    // The lookup’s connection does not take the place of the download’s status.
    assert.deepEqual(await client.action('status'), { state: 'checking', update: true })
  } finally { resume() }
  await until(async () => (await client.action('status')).state === 'ready')
  const newer = await client.choose()
  assert.equal(newer.version, '1.2.0')
  await assert.rejects(client.connect(newer, life.signal, async () => { throw new Error('startup failed') }), /startup failed/)
  assert.equal((await client.choose(newer)).path, pending.path)
  assert.equal((await client.choose()).path, newer.path)
  await writeFile(newer.path, 'damaged update')
  assert.equal((await definition(true)).places[0].line, 1)
  assert.equal((await definition(undefined, 'damaged-update')).places[0].line, 1)
  assert.equal((await client.choose()).path, pending.path)
  shared.close('during-download')
  shared.close('damaged-update')
  assert.deepEqual(await client.action('status'), { state: 'ready', version: '1.1.0', installed: false, update: true })
  const state = await saved()
  assert.equal(state.pending, undefined)
  await client.action('update')
  await until(async () => (await client.action('status')).state === 'ready')
  const replacement = await client.choose()
  assert.equal(replacement.version, '1.2.0')
  assert.notEqual(replacement.path, newer.path)
  await serve(replacement, 1)
  assert.equal((await definition()).places[0].line, 1)
  assert.equal((await definition(undefined, 'new-review')).places[0].line, 2)
  assert.equal((await definition(true)).places[0].line, 1)
  shared.close('new-review')
  // Roll back the fixture setup for the existing failed-start and cleanup assertions.
  // `checked` is what 0.18.1 kept there.
  await writeFile(stateFile, JSON.stringify({ ...state, checked: 1, current: { ...oldInstall, asset: 'f'.repeat(64) } }))
  before = assets
  const unknown = verdict(['1.2.0', '1.1.0', '1.0.0'])
  assert.equal((await unknown.action('restore')).state, 'confirm')
  assert.equal(await unknown.choose(), undefined)
  assert.equal(await client.choose(), undefined)
  await writeFile(stateFile, JSON.stringify({ ...state, checked: 1, current: oldInstall }))
  assert.equal((await client.choose()).version, old.version)
  const connection = new AbortController().signal
  await client.connect(old, connection, async () => ({ close() {} }))
  await chmod(old.path, 0o722)
  await assert.rejects(client.connect(old, connection, () => assert.fail('untrusted current dialed')))
  assert.equal(await client.choose(), undefined)
  await chmod(old.path, 0o700)
  assert.equal((await client.action('enable')).state, 'confirm')
  assert.equal(assets, before)
  let finish
  pause = new Promise((done) => { finish = done })
  const aboutToEnable = new Promise((done) => { finishing = done })
  await accept(client)
  await aboutToEnable
  const reinstalled = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8')).current
  assert.equal(reinstalled.version, '1.2.0')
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
  client = verdict(['1.3.0', '1.2.0'])
  const second = verdict(['1.3.0', '1.2.0'])
  await client.action('restore')
  await second.action('restore')
  await client.action('update')
  await until(async () => (await client.action('status')).state === 'ready')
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
    const socket = { close() {} }
    assert.equal(await within(second.connect(current, life.signal, async () => socket)), socket)
    assert.equal((await within(turnOff.action('off'))).state, 'off')
    withdrawn = await readFile(stateFile, 'utf8')
    assert.deepEqual(Object.keys(JSON.parse(withdrawn)), ['epoch'])
  } finally { resumeStart() }
  assert.match((await opening)?.message ?? '', /Server is off/)
  assert.equal(closed, true)
  assert.equal(await readFile(stateFile, 'utf8'), withdrawn)

  // Off is saved at once, also while the check of a downloaded update hangs.
  client = verdict(['1.0.0'], { onEnabled })
  await client.action('enable')
  await accept(client)
  await until(async () => (await client.action('status')).state === 'ready')
  assert.equal(setting, true)
  let checked, checking
  const hanging = new Promise((done) => { checking = done })
  const installed = join(directory, 'installed')
  await writeFile(installed, '', { mode: 0o700 })
  let present = false, choosing, timeOut
  const updater = verdict(['1.1.0', '1.0.0'], {
    onDisabled: async () => { setting = false },
    global: () => present ? installed : undefined,
    version: async (path) => {
      if (path === installed) await new Promise((_, fail) => {
        timeOut = () => fail(Object.assign(new Error('version check'), { code: null, killed: true }))
        choosing()
      })
      const version = await readFile(path, 'utf8')
      if (version === '1.1.0') await new Promise((done) => { checked = done; checking() })
      return expected(version)
    }
  })
  assert.equal((await updater.action('restore')).state, 'ready')
  await updater.action('update')
  await hanging
  // Another review is choosing its server meanwhile, and its check of an installed one times out after the off.
  present = true
  const asked = new Promise((done) => { choosing = done })
  const choice = updater.choose()
  await asked
  try {
    updater.stop()
    assert.equal((await Promise.race([updater.action('off'), delay(3000, undefined, { ref: false })]))?.state, 'off')
    assert.equal(setting, false)
    assert.equal((await verdict(['1.0.0']).action('restore')).state, 'confirm')
    timeOut()
    assert.equal(await choice, undefined)
    assert.deepEqual(await updater.action('status'), { state: 'failed', reason: 'start' })
  } finally { checked() }
  // The update that ends last has no answer of its own.
  await updater.action('cancel-update')
  assert.deepEqual(await updater.action('status'), { state: 'failed', reason: 'start' })
})

test('global precedence, refused paths and unavailable platforms', async (t) => {
  const directory = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vg-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const launcher = join(directory, 'launcher')
  await writeFile(launcher, '', { mode: 0o700 })
  let installedProtocol = 1, present = true
  const client = sharedServerRelease({ platform: 'linux', arch: 'x64', request: noRequest,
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
  const rejected = sharedServerRelease({ directory, request: noRequest,
    global: () => candidate, version: () => assert.fail('unexpected version probe') })
  assert.equal((await rejected.action('enable')).state, 'confirm')
  const windows = sharedServerRelease({ platform: 'win32', arch: 'x64', request: noRequest })
  assert.equal((await windows.action('enable')).state, 'unavailable')
})

test('an installed server that does not work gives way to the pinned download until it is repaired', {
  skip: !['darwin', 'linux'].includes(process.platform)
}, async (t) => {
  const root = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vb-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const program = (version, protocol = 1) => `#!/bin/sh\necho '{"name":"shared-tsserver","protocol":${protocol},"version":"${version}"}'\n`
  const launcher = join(root, 'installed')
  const install = (text) => writeFile(launcher, text, { mode: 0o700 })
  const packed = gzipSync(program('1.0.0'))
  const sha256 = createHash('sha256').update(packed).digest('hex')
  const file = { name: 'shared-tsserver-linux-x64.gz', size: packed.length, sha256 }
  let requests = 0
  const release = sharedServerRelease({
    directory: join(root, 'tsd'), platform: 'linux', arch: 'x64', global: () => launcher,
    pins: [{ version: '1.0.0', files: { 'linux-x64': file } }], request: async () => { requests++; return new Response(packed) }
  })
  const settled = async () => {
    for (let i = 0; i < 500 && ['checking', 'download'].includes((await release.action('status')).state); i++) await delay(10)
    return release.action('status')
  }
  const offer = { state: 'confirm', version: '1.0.0', size: packed.length, sha256, unusable: true }
  // What the npm launcher does when it finds no program for this computer.
  const broken = '#!/bin/sh\nexit 1\n'
  for (const text of [broken, program('2.0.0', 2)]) {
    await install(text)
    assert.deepEqual(await release.action('enable'), offer)
    // With the feature on, a start or another window only says so: the person asks for the offer.
    assert.deepEqual(await release.action('restore'), { state: 'incompatible' })
    assert.deepEqual(await release.action('enable'), offer)
  }
  assert.equal(release.enabled(), false)
  assert.equal(requests, 0)
  await release.action('accept', { version: '1.0.0', sha256 })
  const copy = { state: 'ready', version: '1.0.0', installed: false, unusable: true }
  assert.deepEqual(await settled(), copy)
  assert.equal(requests, 1)
  const chosen = await release.choose()
  assert.equal(chosen.installed, false)
  await release.connect(chosen, new AbortController().signal, async () => ({ close() {} }))
  assert.deepEqual(await release.action('status'), copy)

  release.stop()
  assert.deepEqual(await release.action('enable'), { state: 'confirm-local', version: '1.0.0', installed: false, unusable: true })
  await release.action('accept', { version: '1.0.0', sha256: '' })
  assert.deepEqual(await settled(), copy)
  assert.equal(requests, 1)

  await install(program('1.2.3'))
  const repaired = await release.choose()
  assert.deepEqual([repaired.path, repaired.version, repaired.installed], [launcher, '1.2.3', true])
  assert.deepEqual(await release.action('restore'), { state: 'ready', version: '1.2.3', installed: true })
  await install(broken)
  assert.equal((await release.choose()).path, chosen.path)
})

test('only a proven failure of the installed server offers a download, and one that works by then is used', async (t) => {
  const root = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vt-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const launcher = join(root, 'installed')
  await writeFile(launcher, '', { mode: 0o700 })
  const packed = gzipSync('copy')
  const sha256 = createHash('sha256').update(packed).digest('hex')
  const works = async () => ({ name: 'shared-tsserver', protocol: 1, version: '1.2.3' })
  const fails = (error) => async () => { throw Object.assign(new Error('version check'), error) }
  const exited = fails({ code: 1, killed: false })
  let answer, online = false, requests = 0
  const release = sharedServerRelease({
    directory: join(root, 'tsd'), platform: 'linux', arch: 'x64', global: () => launcher,
    pins: [{ version: '1.0.0', files: { 'linux-x64': { name: 'shared-tsserver-linux-x64.gz', size: packed.length, sha256 } } }],
    version: async (path) => path === launcher ? answer() : { name: 'shared-tsserver', protocol: 1, version: '1.0.0' },
    request: async () => { requests++; if (!online) throw new Error('offline'); return new Response(packed) }
  })
  const settled = async () => {
    for (let i = 0; i < 500 && ['checking', 'download'].includes((await release.action('status')).state); i++) await delay(10)
    return release.action('status')
  }
  const ready = { state: 'ready', version: '1.2.3', installed: true }
  const uncertain = [
    fails({ code: null, killed: true }), fails({ code: 143, killed: true }),
    fails({ code: 'EAGAIN', syscall: 'spawn shared-tsserver' }), fails({ code: 'EMFILE', syscall: 'spawn shared-tsserver' })
  ]
  for (const failure of uncertain) {
    answer = failure
    for (const action of ['enable', 'restore']) assert.deepEqual(await release.action(action), { state: 'failed', reason: 'start' })
    // The same after the person was asked about the installed one.
    answer = works
    assert.equal((await release.action('enable')).state, 'confirm-local')
    answer = failure
    await release.action('accept', { version: '1.2.3', sha256: '' })
    assert.deepEqual(await settled(), { state: 'failed', reason: 'start' })
  }
  answer = fails({ code: 'EACCES', syscall: 'spawn shared-tsserver' })
  assert.equal((await release.action('enable')).state, 'confirm')
  answer = exited
  assert.equal((await release.action('enable')).state, 'confirm')
  answer = works
  await release.action('accept', { version: '1.0.0', sha256 })
  assert.deepEqual(await settled(), ready)
  assert.equal(requests, 0)

  release.stop()
  answer = exited
  online = true
  await release.action('enable')
  await release.action('accept', { version: '1.0.0', sha256 })
  assert.equal((await settled()).unusable, true)
  assert.equal(requests, 1)
  // The reason stays with the choice it explains, whatever a later check finds.
  const because = await release.choose()
  answer = works
  assert.equal((await release.choose()).installed, true)
  const connect = (choice) => release.connect(choice, new AbortController().signal, async () => ({ close() {} }))
  await connect(because)
  assert.deepEqual(await release.action('status'), { state: 'ready', version: '1.0.0', installed: false, unusable: true })
  answer = uncertain[0]
  const without = await release.choose()
  answer = exited
  await release.choose()
  await connect(without)
  assert.deepEqual(await release.action('status'), { state: 'ready', version: '1.0.0', installed: false })
})

test('a press on an answer is never lost, and a later off or cancel stays', async (t) => {
  const root = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vp-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const launcher = join(root, 'installed')
  await writeFile(launcher, '', { mode: 0o700 })
  // A busy computer: the helper that holds the state lock takes its time to leave, and at times to come.
  const spawn = childProcess.spawn
  let late
  childProcess.spawn = (file, args, options) => {
    const slow = args.map((arg) => arg.startsWith('printf ready') ? arg + '; sleep 0.2' : arg)
    if (!late) return spawn(file, slow, options)
    late()
    late = undefined
    return spawn('/bin/sh', ['-c', 'sleep 0.3; exec "$0" "$@"', file, ...slow], options)
  }
  syncBuiltinESMExports()
  t.after(() => { childProcess.spawn = spawn; syncBuiltinESMExports() })
  let works = true, saving, saved
  const release = sharedServerRelease({
    directory: join(root, 'tsd'), platform: 'linux', arch: 'x64', global: () => launcher, request: noRequest,
    version: async () => {
      if (!works) throw Object.assign(new Error('version check'), { code: null, killed: true })
      return { name: 'shared-tsserver', protocol: 1, version: '1.2.3' }
    },
    onDisabled: async () => { saving?.(); await saved }
  })
  const offer = { state: 'confirm-local', version: '1.2.3', installed: true }
  const off = { state: 'off' }
  const fail = async () => {
    works = true
    assert.deepEqual(await release.action('enable'), offer)
    works = false
    await release.action('accept', { version: '1.2.3', sha256: '' })
    while ((await release.action('status')).state === 'checking') await delay(1)
    assert.deepEqual(await release.action('status'), { state: 'failed', reason: 'start' })
    works = true
  }
  await fail()
  assert.deepEqual(await release.action('enable'), offer)

  for (const later of ['cancel', 'off']) for (const behind of [false, true]) {
    await fail()
    const asked = behind && new Promise((done) => { late = done })
    const retry = release.action('enable')
    await asked
    release.stop()
    assert.deepEqual(await release.action(later), off, later)
    await retry
    assert.deepEqual(await release.action('status'), off, later)
  }

  // On again while an off is being saved may have to be pressed again, but it never stays busy.
  let done
  saved = new Promise((resolve) => { done = resolve })
  const started = new Promise((resolve) => { saving = resolve })
  release.stop()
  const turnedOff = release.action('off')
  await started
  const again = release.action('enable')
  done()
  await Promise.all([turnedOff, again])
  assert.notEqual((await release.action('status')).state, 'checking')
  assert.deepEqual(await release.action('enable'), offer)
})

test('a press in another worker can offer consent while an earlier off saves', { timeout: 5000 }, async (t) => {
  const root = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 've-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const launcher = join(root, 'installed')
  await writeFile(launcher, '', { mode: 0o700 })
  const options = {
    directory: join(root, 'tsd'), platform: 'linux', arch: 'x64', global: () => launcher, request: noRequest,
    version: async () => ({ name: 'shared-tsserver', protocol: 1, version: '1.2.3' })
  }
  const old = sharedServerRelease(options)
  const panel = sharedServerRelease(options)
  const saving = Promise.withResolvers()
  const finishSave = Promise.withResolvers()
  const off = old.action('off', undefined, async () => {
    saving.resolve()
    await finishSave.promise
    return true
  })
  const locking = Promise.withResolvers()
  try {
    await saving.promise
    const spawn = childProcess.spawn
    t.mock.method(childProcess, 'spawn', (...args) => {
      locking.resolve()
      return spawn(...args)
    })
    syncBuiltinESMExports()
    const enable = panel.action('enable')
    // The enable has reached the lock while the off still holds it, before the epoch changes.
    await Promise.race([locking.promise, enable.then(() => assert.fail('enable finished before taking the lock'))])
    finishSave.resolve()
    assert.deepEqual(await enable, { state: 'confirm-local', version: '1.2.3', installed: true })
  } finally {
    finishSave.resolve()
    await off
    t.mock.restoreAll()
    syncBuiltinESMExports()
  }
})
