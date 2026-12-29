import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { sharedServerRelease } from './shared-server-release.ts'

test('consent, one download, verified staging, update and rollback', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'verdict-release-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let now = 100_000_000, release = '1.0.0', bad = false, foreign = false
  let metadata = 0, assets = 0
  const expected = (version) => ({ name: 'shared-tsserver', protocol: 1, version })
  const client = sharedServerRelease({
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
  })
  async function until(fn) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await fn()) return
      await new Promise((done) => setTimeout(done, 10))
    }
    assert.fail('release job did not settle')
  }
  assert.equal(await client.choose(), undefined)
  assert.equal((await client.action('enable')).state, 'confirm')
  assert.equal(assets, 0)
  assert.equal((await client.action('cancel')).state, 'off')
  foreign = true
  assert.deepEqual(await client.action('enable'), { state: 'failed', reason: 'download' })
  assert.equal(assets, 0)
  foreign = false
  bad = true
  await client.action('enable')
  await client.action('accept')
  await until(async () => (await client.action('status')).state === 'failed')
  await assert.rejects(access(join(directory, 'v1.0.0', 'shared-tsserver')))
  bad = false
  await client.action('enable')
  await Promise.all([client.action('accept'), client.action('accept')])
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
  await client.failed(pending)
  assert.deepEqual(await client.action('status'), { state: 'failed', reason: 'start' })
  assert.equal((await client.choose()).version, old.version)
  assert.equal(metadata, before + 1)
  assert.equal((await client.action('off')).state, 'off')
  await assert.rejects(access(directory))
})

test('global precedence and unavailable platforms never request a release', async () => {
  let installedProtocol = 1, present = true
  const request = () => { assert.fail('unexpected network request') }
  const client = sharedServerRelease({ platform: 'linux', arch: 'x64', request,
    global: () => present ? '/usr/local/bin/shared-tsserver' : undefined,
    version: async () => ({ name: 'shared-tsserver', protocol: installedProtocol, version: '1.0.0' }) })
  assert.deepEqual(await client.action('enable'), { state: 'ready', version: '1.0.0', installed: true })
  assert.equal((await client.choose()).installed, true)
  installedProtocol = 2
  assert.equal(await client.choose(), undefined)
  assert.equal((await client.action('status')).state, 'incompatible')
  present = false
  assert.equal(await client.choose(), undefined)
  const windows = sharedServerRelease({ platform: 'win32', arch: 'x64', request })
  assert.equal((await windows.action('enable')).state, 'unavailable')
})
