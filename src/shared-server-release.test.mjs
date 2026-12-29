import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { access, chmod, chown, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'
import { sharedServerRelease } from './shared-server-release.ts'
import { sharedTypeScript } from './shared-tsserver.ts'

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
    directory, global: () => launcher,
    version: async () => ({ name: 'shared-tsserver', version: '1.2.3', protocol: 1 })
  })
  assert.deepEqual(await release.action('enable'), { state: 'ready', version: '1.2.3', installed: true })
  await chown(bin, process.getuid(), process.getgroups().find((gid) => gid !== 80))
  assert.equal((await release.action('enable')).state, 'incompatible')
  await chown(bin, process.getuid(), 80)
  await chmod(bin, 0o772)
  assert.equal((await release.action('enable')).state, 'incompatible')
  await chmod(bin, 0o770)
  await chown(launcher, process.getuid(), 80)
  await chmod(launcher, 0o770)
  assert.equal((await release.action('enable')).state, 'incompatible')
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
const { existsSync, mkdirSync, writeFileSync } = require('node:fs')
const { createServer } = require('node:net')
const path = process.env.HOME + '/.shared-tsserver/run'
if (process.argv.slice(2).join(' ') === 'version --json') {
  console.log(JSON.stringify({ name: 'shared-tsserver', version: '1.2.3', protocol: 1 }))
} else if (process.argv[2] === 'serve') {
  mkdirSync(path, { recursive: true })
  const raced = process.env.HOME + '/raced'
  const server = createServer((socket) => {
    if (!existsSync(raced)) {
      writeFileSync(raced, 'EOF')
      server.close()
      return socket.destroy()
    }
    socket.once('data', (data) => {
      const { id, method } = JSON.parse(data)
      if (method !== 'hello') return socket.destroy()
      socket.write(JSON.stringify({ jsonrpc: '2.0', id, result: { version: 1 } }) + '\\n')
    })
    socket.on('close', () => server.close(() => writeFileSync(process.env.HOME + '/served', 'hello')))
  })
  server.listen(path + '/server.sock')
  setTimeout(() => server.close(), 4000).unref()
}
`)
  let excluded = [home]
  const release = sharedServerRelease({
    workspaces: async () => excluded,
    request: () => assert.fail('unexpected download')
  })
  assert.equal((await release.action('enable')).state, 'failed')
  excluded = []
  assert.deepEqual(await release.action('enable'), { state: 'ready', version: '1.2.3', installed: true })
  assert.equal((await release.choose()).path, launcher)
  sharedTypeScript(life.signal, () => {}, release).warm()
  let served
  for (let i = 0; i < 80 && !served; i++) {
    await delay(50)
    served = await readFile(join(home, 'served'), 'utf8').catch(() => undefined)
  }
  assert.equal(served, 'hello')
  await rm(launcher)
  assert.equal(await release.choose(), undefined)
})

test('consent, one download, verified staging, update and rollback', { timeout: 20000 }, async (t) => {
  const directory = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vr-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let now = 100_000_000, release = '1.0.0', bad = false, foreign = false
  let metadata = 0, assets = 0
  const expected = (version) => ({ name: 'shared-tsserver', protocol: 1, version })
  const options = {
    directory, platform: 'darwin', arch: 'arm64', global: () => undefined, clock: () => now,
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
  await mkdir(join(directory, 'server-orphan'), { recursive: true })
  await client.tick()
  await assert.rejects(access(join(directory, 'server-orphan')))
  await Promise.all([accept(client), accept(other)])
  await until(async () => (await other.action('status')).state === 'ready')
  await until(async () => (await client.action('status')).state === 'ready')
  assert.equal(assets, 2)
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
  await accept(lagging)
  await until(async () => (await lagging.action('status')).state === 'ready')
  assert.equal((await lagging.choose()).version, '1.1.0')
  await client.failed(pending)
  assert.deepEqual(await client.action('status'), { state: 'failed', reason: 'start' })
  assert.equal((await client.choose()).version, old.version)
  await chmod(old.path, 0o722)
  assert.equal(await client.choose(), undefined)
  await chmod(old.path, 0o700)
  await writeFile(old.path, 'changed bytes')
  assert.equal(await client.choose(), undefined)
  release = '1.0.0'
  assert.equal((await client.action('enable')).state, 'confirm')
  assert.ok(metadata >= before + 2)
  const socket = join(old.home, '.shared-tsserver', 'run', 'server.sock')
  await mkdir(join(old.home, '.shared-tsserver', 'run'), { recursive: true })
  const server = createServer((client) => client.end())
  await new Promise((done) => server.listen(socket, done))
  t.after(() => server.close())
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
  await access(old.path)
  assert.equal(await other.choose(), undefined)
  await new Promise((done) => server.close(done))
  await client.tick()
  await assert.rejects(access(old.path))

})

test('global precedence and unavailable platforms never request a release', async (t) => {
  const directory = await mkdtemp(join(await realpath(process.env.VERDICT_TEST_ROOT ?? homedir()), 'vg-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const launcher = join(directory, 'launcher')
  await writeFile(launcher, '', { mode: 0o700 })
  let installedProtocol = 1, present = true
  const request = () => { assert.fail('unexpected network request') }
  const client = sharedServerRelease({ platform: 'linux', arch: 'x64', request,
    directory, global: () => present ? launcher : undefined,
    version: async () => ({ name: 'shared-tsserver', protocol: installedProtocol, version: '1.0.0' }) })
  assert.deepEqual(await client.action('enable'), { state: 'ready', version: '1.0.0', installed: true })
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
  const rejected = sharedServerRelease({ directory, request,
    global: () => candidate, version: () => assert.fail('unexpected version probe') })
  assert.equal((await rejected.action('enable')).state, 'incompatible')
  const windows = sharedServerRelease({ platform: 'win32', arch: 'x64', request })
  assert.equal((await windows.action('enable')).state, 'unavailable')
})
