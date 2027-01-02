import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { npmTypeLock } from './npm-type-locks.ts'
import { npmTypesCache, unpackTypes } from './npm-types.ts'

function tar(entries) {
  return gzipSync(Buffer.concat([...entries.flatMap(([path, text, kind]) => {
    const head = Buffer.alloc(512)
    const body = Buffer.from(text)
    head.write(path)
    head.write(body.length.toString(8).padStart(11, '0'), 124)
    head.write(kind ?? '0', 156)
    return [head, body, Buffer.alloc((512 - body.length % 512) % 512)]
  }), Buffer.alloc(1024)]))
}
const packed = tar([['package/package.json', '{"name":"sample","version":"1.2.3","types":"index.d.ts"}'], ['package/index.d.ts', 'export declare const n: number'], ['package/index.js', 'ignored']])
const checksum = (bytes) => 'sha512-' + createHash('sha512').update(bytes).digest('base64')
const integrity = checksum(packed)
const pkg = { name: 'sample', version: '1.2.3', integrity }
const fixtures = [
  ['package-lock.json', JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/sample': { version: '1.2.3', integrity } } }), '^1', false],
  ['package-lock.json', JSON.stringify({ lockfileVersion: 1, dependencies: { sample: { version: '1.2.3', integrity } } }), '^1', false],
  ['pnpm-lock.yaml', `lockfileVersion: '9.0'\nimporters:\n  .:\n    dependencies:\n      sample:\n        specifier: ^1\n        version: 1.2.3\npackages:\n  sample@1.2.3:\n    resolution: {integrity: ${integrity}}\n  sample@2.0.0:\n    resolution: {integrity: ${integrity}}\n`, '^1', false],
  ['yarn.lock', `# yarn lockfile v1\nsample@^1:\n  version "1.2.3"\n  resolved "https://registry.yarnpkg.com/sample/-/sample-1.2.3.tgz"\n  integrity ${integrity}\n`, '^1', false],
  ['yarn.lock', `sample@^1:\n  version "1.2.3"\n  resolved "https://registry.npmjs.org/sample/-/sample-1.2.3.tgz#aabbccddeeaabbccddeeaabbccddeeaabbccddee"\n`, '^1', true],
  ['yarn.lock', `__metadata:\n  version: 8\n"sample@npm:^1":\n  version: 1.2.3\n  resolution: "sample@npm:1.2.3"\n  checksum: 10c0/123\n`, '^1', true],
  ['bun.lock', `{ "packages": { "sample": ["sample@1.2.3", "", {}, "${integrity}"], }, }`, '^1', false]
]
for (const [lock, source, version, metadata] of fixtures) test(`reads ${lock} (${source.length} bytes)`, () => {
  assert.deepEqual(npmTypeLock(lock, source, 'team', [])?.('sample', version, ''), metadata ? { name: 'sample', version: '1.2.3', metadata: true } : pkg)
})

test('repository, workspace, and foreign registry names never become download candidates', () => {
  const row = (resolved) => ({ version: '1.2.3', integrity, resolved })
  const lock = JSON.stringify({ lockfileVersion: 3, packages: {
    'node_modules/@team/tool': row(), 'node_modules/@types/team__tool': row(), 'node_modules/@fork/tool': row(),
    'node_modules/linked': { ...row(), link: true }, 'node_modules/@workspace/tool': row(), 'node_modules/local': row(),
    'node_modules/@foreign/private': row('https://private.invalid/tool.tgz'), 'node_modules/@foreign/other': row(),
    'node_modules/foreign': row('https://private.invalid/tool.tgz'), 'node_modules/sample': row(),
    'node_modules/masked': { ...row('https://private.invalid/pkg.tgz'), name: '@masked/pkg' }, 'node_modules/@masked/other': row()
  } })
  const get = npmTypeLock('package-lock.json', lock, ['team', 'fork'], ['@workspace/one', 'local'])
  assert.deepEqual(['@team/tool', '@types/team__tool', '@fork/tool', 'linked', '@workspace/tool', 'local', '@foreign/private', '@foreign/other', 'foreign', '@masked/other'].flatMap((name) => get(name, '^1', '') ?? []), [])
  assert.deepEqual(get('sample', '^1', ''), pkg)
})

const manifestEntry = ['package/package.json', '{"name":"sample","version":"1.2.3","types":"index.d.ts"}']
const declarationEntry = ['package/index.d.ts', 'export declare const n: number']
test('checks archive entries independently of package identity', async () => {
  for (const entry of [
    ['package/link.d.ts', '', '2'], ['package/hard.d.ts', '', '1'],
    ['package/../out.d.ts', '', '0'], ['package/big.d.ts', 'a'.repeat(512 * 1024 + 1), '0'],
    declarationEntry, ['package/big.js', 'a'.repeat(24 * 1024 ** 2), '0']
  ]) await assert.rejects(unpackTypes(tar([manifestEntry, declarationEntry, entry]), pkg))
  for (const manifest of [{ name: 'other', version: '1.2.3' }, { name: 'sample', version: '2.0.0' }]) {
    await assert.rejects(unpackTypes(tar([[manifestEntry[0], JSON.stringify(manifest)], declarationEntry]), pkg), /identity/)
  }
  await assert.rejects(unpackTypes(tar([manifestEntry, ['/tmp/out.d.ts', '']]), pkg))
})

test('reads lockfile sections and skips a patched Berry package', () => {
  const count = 2500
  const pnpm = 'patchedDependencies:\n' + Array.from({ length: count }, (_, i) => `  item${i}@1.2.3: patch\n`).join('') +
    'packages:\n' + Array.from({ length: count }, (_, i) => `  item${i}@1.2.3:\n    resolution: {integrity: ${integrity}}\n`).join('')
  assert.equal(npmTypeLock('pnpm-lock.yaml', pnpm, 'team', [])?.('item2499', undefined, ''), undefined)
  const yarn = fixtures[5][1] + '"sample@patch:sample@npm%3A1.2.3#./sample.patch":\n  version: 1.2.3\n  resolution: "sample@patch:sample@npm%3A1.2.3#./sample.patch"\n'
  assert.equal(npmTypeLock('yarn.lock', yarn, 'team', [])?.('sample', '^1', ''), undefined)
  const bun = fixtures[6][1]
  assert.deepEqual(npmTypeLock('bun.lock', '// comment\n' + bun.replace('{},', '{"note":"/* keep */\\""}, /* remove */'), 'team', [])?.('sample', '^1', ''), pkg)
})

test('reads a scoped DefinitelyTyped archive rooted at the package basename', async () => {
  const archive = tar([['node/package.json', '{"name":"@types/node","version":"1.2.3"}'], ['node/index.d.ts', 'declare const example: true']])
  assert.equal((await unpackTypes(archive, { name: '@types/node', version: '1.2.3' }))['index.d.ts'], 'declare const example: true')
})

test('downloads verified declarations and handles redirects, offline, and turning off', async () => {
  const root = await mkdtemp(join(tmpdir(), 'verdict-npm-types-'))
  const directory = join(root, 'cache')
  const why = new AbortController()
  let mode = 'good'
  let begin, requestSignal
  let redirected = 0
  const large = Buffer.concat([packed, Buffer.alloc(4 * 1024 ** 2)])
  const server = createServer((req, res) => {
    if (req.url === '/forbidden') { redirected++; return void res.end(packed) }
    if (mode === 'redirect') return void res.writeHead(302, { location: '/forbidden' }).end()
    if (mode === 'wait') { res.writeHead(200); res.flushHeaders(); begin?.(); return }
    if (mode === 'large') return void res.end(large)
    if (req.url === '/sample/1.2.3') return void res.end(JSON.stringify({
      name: mode === 'metadata-name' ? 'wrong' : 'sample',
      version: mode === 'metadata-version' ? '2.0.0' : '1.2.3', dist: { integrity }
    }))
    res.end(packed)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  try {
    const target = server.address()
    assert.ok(target && typeof target !== 'string')
    const cache = npmTypesCache(directory, (url, options) => {
      requestSignal = options.signal
      if (mode === 'offline') throw new Error('offline')
      return fetch(`http://127.0.0.1:${target.port}${new URL(String(url)).pathname}`, options)
    })
    assert.equal((await cache.get(pkg, why.signal))?.['index.d.ts'], 'export declare const n: number')
    mode = 'offline'
    assert.equal((await cache.get(pkg, why.signal))?.['index.js'], undefined)
    assert.equal(await cache.get({ ...pkg, version: '2.0.0' }, why.signal), undefined)
    mode = 'good'
    assert.equal(await cache.get({ ...pkg, integrity: 'sha512-' + Buffer.alloc(64).toString('base64') }, why.signal), undefined)
    mode = 'redirect'
    assert.equal(await cache.get({ ...pkg, version: '3.0.0' }, why.signal), undefined)
    assert.equal(redirected, 0)
    mode = 'large'
    assert.equal(await cache.get({ ...pkg, integrity: checksum(large) }, why.signal), undefined)
    for (const modeName of ['metadata-name', 'metadata-version']) {
      mode = modeName
      const isolated = npmTypesCache(join(root, modeName), (url, options) => fetch(`http://127.0.0.1:${target.port}${new URL(String(url)).pathname}`, options))
      assert.equal(await isolated.get({ name: 'sample', version: '1.2.3', metadata: true }, why.signal), undefined)
    }
    mode = 'good'
    const [saved] = await readdir(directory)
    await writeFile(join(directory, saved), '{invalid')
    assert.equal((await cache.get(pkg, why.signal))?.['index.d.ts'], 'export declare const n: number')
    mode = 'wait'
    const started = new Promise((done) => { begin = done })
    const pending = cache.get({ ...pkg, version: '5.0.0' }, why.signal)
    await started
    const off = cache.off()
    assert.equal(requestSignal.aborted, true)
    await off
    assert.equal(await pending, undefined)
    await assert.rejects(stat(directory), { code: 'ENOENT' })
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(() => done()))
    await rm(root, { recursive: true, force: true })
  }
})

test('the project resolves locked declaration dependencies and never overlays workspace packages', async () => {
  const { npmDeclarations } = await import('./npm-type-project.ts')
  const { Finder } = await import('./symbols-thread.mjs')
  const files = {
    'src/app.ts': "import { n } from 'sample'\nexport const amount = n\n",
    'tsconfig.json': '{"include":["src/**/*.ts"]}',
    'package.json': '{"name":"app","dependencies":{"sample":"^1","@space/internal":"1.2.3"},"workspaces":["packages/*"]}',
    'packages/lib/package.json': '{"name":"@space/lib"}',
    'package-lock.json': JSON.stringify({ lockfileVersion: 3, packages: Object.fromEntries(
      ['sample', 'sample/node_modules/inner', '@space/internal'].map((name) => ['node_modules/' + name, { version: '1.2.3', integrity }])
    ) })
  }
  const source = { tree: async () => Object.keys(files), read: async (names) => names.map((name) => files[name]), grep: async () => [] }
  const calls = []
  const cache = { get: async ({ name }) => {
    calls.push(name)
    return name === 'sample'
      ? { 'package.json': '{"name":"sample","version":"1.2.3","types":"index.d.ts","dependencies":{"inner":"1.2.3"}}', 'index.d.ts': "import type { Value } from 'inner'; export declare const n: Value" }
      : { 'package.json': '{"name":"inner","version":"1.2.3","types":"index.d.ts"}', 'index.d.ts': 'export type Value = 17' }
  } }
  const spot = { path: 'src/app.ts', line: 2, col: 14, word: 'amount' }
  const before = new Finder(source, { types: true })
  assert.equal((await before.type(spot)).npmMissing, undefined)
  const old = await before.type(spot, true)
  before.dispose()
  assert.equal(old.signature, 'const amount: any')
  assert.deepEqual(old.npmMissing, ['sample'])
  const reasons = []
  const declarations = await npmDeclarations(source, 'owner', spot.path, [...old.npmMissing, '@space/internal'], cache, new AbortController().signal, () => {}, undefined, (reason) => reasons.push(reason))
  assert.deepEqual(reasons, ['npmExcluded'])
  assert.deepEqual(calls, ['sample', 'inner'])
  const after = new Finder(source, { types: true })
  after.declarations = new Map(Object.entries(declarations))
  const improved = await after.type(spot)
  after.dispose()
  assert.equal(improved.signature, 'const amount: 17')
})

test('only the package that changes the hovered type is offered even after unrelated imports', async () => {
  const { Finder } = await import('./symbols-thread.mjs')
  const dependencies = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['pkg' + i, '1.2.3']))
  const files = {
    'package.json': JSON.stringify({ dependencies, devDependencies: { '@types/node': '1.2.3' } }),
    'tsconfig.json': '{"compilerOptions":{"types":["node"]},"include":["app.ts"]}',
    'app.ts': Object.keys(dependencies).map((name, i) => `import { n${i} } from '${name}'`).join('\n') + '\nexport const amount = n11\nexport const plain = 17\nexport const cwd = process.cwd()\n'
  }
  const finder = new Finder({ tree: async () => Object.keys(files), read: async (paths) => paths.map((name) => files[name]), grep: async () => [] }, { types: true })
  assert.deepEqual((await finder.type({ path: 'app.ts', line: 13, col: 14, word: 'amount' }, true)).npmMissing, ['pkg11'])
  assert.equal((await finder.type({ path: 'app.ts', line: 14, col: 14, word: 'plain' })).npmMissing, undefined)
  assert.deepEqual((await finder.type({ path: 'app.ts', line: 15, col: 14, word: 'cwd' }, true)).npmMissing, ['@types/node'])
  let gone = false
  finder.stopped = () => gone
  setImmediate(() => { gone = true })
  await assert.rejects(finder.type({ path: 'app.ts', line: 13, col: 14, word: 'amount' }, true))
  finder.dispose()
})

test('a nested pnpm project uses the root lock entry for root dependencies and their declared types', async () => {
  const { npmDeclarations } = await import('./npm-type-project.ts')
  const files = {
    'package.json': '{"packageManager":"pnpm@9","dependencies":{"sample":"^1"},"devDependencies":{"@types/plain":"^2"}}',
    'packages/app/package.json': '{"name":"app"}',
    'pnpm-lock.yaml': `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      sample:
        specifier: ^1
        version: 1.2.3
    devDependencies:
      '@types/plain':
        specifier: ^2
        version: 2.3.4
  packages/app: {}
packages:
  sample@1.2.3:
    resolution: {integrity: ${integrity}}
  '@types/plain@2.3.4':
    resolution: {integrity: ${integrity}}
  unlisted@1.2.3:
    resolution: {integrity: ${integrity}}
`
  }
  const source = { tree: async () => Object.keys(files), read: async paths => paths.map(path => files[path]) }
  const requests = []
  const declarations = await npmDeclarations(source, 'team', 'packages/app/index.ts', ['sample', 'plain', 'unlisted'], { get: async ({ name, version }) => {
    requests.push(`${name}@${version}`)
    return { 'index.d.ts': 'export declare const n: number' }
  } }, new AbortController().signal, () => {})
  assert.deepEqual(requests, ['sample@1.2.3', '@types/plain@2.3.4'])
  assert.equal(Object.keys(declarations).length, 2)
})

test('declaration downloads stop at two levels and eight packages', async () => {
  const { npmDeclarations } = await import('./npm-type-project.ts')
  const names = ['sample', ...Array.from({ length: 9 }, (_, i) => 'child' + i)]
  const files = { 'package.json': '{"dependencies":{"sample":"1.2.3"}}', 'package-lock.json': JSON.stringify({
    lockfileVersion: 3, packages: Object.fromEntries(names.map((name) => ['node_modules/' + name, { version: '1.2.3', integrity }]))
  }) }
  const source = { tree: async () => Object.keys(files), read: async (paths) => paths.map((name) => files[name]) }
  const check = async (dependencies, expected) => {
    const calls = [], reasons = []
    await npmDeclarations(source, 'team', 'app.ts', ['sample'], { get: async ({ name }) => {
      calls.push(name)
      const next = dependencies[name] ?? []
      const deps = Object.fromEntries(next.map((name) => [name, '1.2.3']))
      return { 'package.json': JSON.stringify({ dependencies: deps }), 'index.d.ts': next.map((name) => `import '${name}'`).join('\n') || 'export {}' }
    } }, new AbortController().signal, () => {}, undefined, (reason) => reasons.push(reason))
    assert.deepEqual(calls, expected)
    assert.ok(reasons.includes('npmLimit'))
  }
  await check({ sample: names.slice(1) }, names.slice(0, 8))
  await check({ sample: ['child0'], child0: ['child1'], child1: ['child2'] }, ['sample', 'child0', 'child1'])
})

test('a current consent is required to enable npm requests', async () => {
  const { npmTypesEnabled } = await import('./npm-types-setting.ts')
  assert.equal(npmTypesEnabled({ on: true }), false)
  assert.equal(npmTypesEnabled({ on: false, consent: 1 }), false)
  assert.equal(npmTypesEnabled({ on: true, consent: 1 }), true)
})

test('the next request retries a temporary registry failure', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'verdict-npm-retry-'))
  let requests = 0
  const cache = npmTypesCache(join(directory, 'cache'), async () => ++requests === 1 ? new Response(null, { status: 503 }) : new Response(packed))
  try {
    const signal = new AbortController().signal
    const reasons = []
    assert.equal(await cache.get(pkg, signal, undefined, (reason) => reasons.push(reason)), undefined)
    assert.deepEqual(reasons, ['npmNetwork'])
    assert.equal((await cache.get(pkg, signal))?.['index.d.ts'], 'export declare const n: number')
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test('remote paths exclude all possible organizations', async () => {
  const { npmRemoteOwners } = await import('./npm-type-project.ts')
  assert.deepEqual(npmRemoteOwners('https://reader@github.com/Group/project.git'), ['Group'])
  assert.deepEqual(npmRemoteOwners('git@work-alias:outer/inner/project.git'), ['outer', 'inner', 'work-alias'])
  assert.deepEqual(npmRemoteOwners('https://forge.team.example/group/project'), ['group', 'forge', 'team', 'example'])
  assert.equal(npmRemoteOwners('https://127.0.0.1/group/project'), undefined)
  assert.equal(npmRemoteOwners('ssh://work/group/project'), undefined)
  assert.equal(npmRemoteOwners('https://git.example.amazonaws.com/v1/repos/project'), undefined)
  assert.equal(npmRemoteOwners('https://git.example.amazonaws.com.cn/v1/repos/project'), undefined)
  assert.equal(npmRemoteOwners('/work/group/project'), undefined)
  assert.equal(npmRemoteOwners('https://host/outer/../project'), undefined)
})

test('an exact workspace requirement cannot use a different root version', () => {
  const found = npmTypeLock('package-lock.json', fixtures[0][1], 'team', [])
  assert.equal(found('sample', '2.0.0', 'packages/child'), undefined)
  assert.equal(found('sample', '1.2.3', 'packages/child')?.version, '1.2.3')
})


for (const [kind, expected, project] of [
  ['a missing lockfile', 'npmVersion', {}],
  ['an unreadable lockfile', 'npmVersion', { 'package-lock.json': '{broken' }],
  ['an absent locked version', 'npmVersion', { 'package-lock.json': '{"lockfileVersion":3,"packages":{}}' }],
  ['an undeclared PnP import', 'npmProject', { 'package.json': '{}', 'yarn.lock': '__metadata:\n  version: 8\n', '.pnp.cjs': 'fixture' }],
  ...[['workspace:*', 'npmExcluded'], ['github:group/project', 'npmExcluded'], ['npm:real@1', 'npmProject'], ['patch:sample@1', 'npmProject']].map(([range, reason]) =>
    [range, reason, { 'package.json': JSON.stringify({ dependencies: { sample: range } }), 'package-lock.json': '{"lockfileVersion":3,"packages":{}}' }]),

]) test(`reports unclear packages for ${kind}`, async () => {
  const { npmDeclarations } = await import('./npm-type-project.ts')
  const files = { 'package.json': '{"dependencies":{"sample":"1.2.3"}}', ...project }
  const source = { tree: async () => Object.keys(files), read: async (paths) => paths.map((name) => files[name]) }
  const reasons = []
  const result = await npmDeclarations(source, 'team', 'app.ts', ['sample'], { get: async () => assert.fail('no version to request') },
    new AbortController().signal, () => {}, undefined, (reason) => reasons.push(reason))
  assert.equal(result, undefined)
  assert.ok(reasons.includes(expected))
  if (expected === 'npmProject') assert.deepEqual(reasons, ['npmProject'])
})

test('reports when npm has no package at the locked version', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'verdict-no-npm-types-'))
  const cache = npmTypesCache(join(directory, 'cache'), async () => new Response(null, { status: 404 }))
  try {
    const reasons = []
    assert.equal(await cache.get(pkg, new AbortController().signal, undefined, (reason) => reasons.push(reason)), undefined)
    assert.deepEqual(reasons, ['npmNoTypes'])
  } finally { await rm(directory, { recursive: true, force: true }) }
})

test('a type that needs two missing packages stays uncertain without an individual download candidate', async () => {
  const { Finder } = await import('./symbols-thread.mjs')
  const files = {
    'package.json': '{"dependencies":{"first":"1.0.0","second":"1.0.0"}}',
    'tsconfig.json': '{"compilerOptions":{"strict":true}}',
    'app.ts': "import { left } from 'first'\nimport { right } from 'second'\ndeclare function combine<A, B>(a: A, b: B): 0 extends (1 & A) | (1 & B) ? any : [A, B]\nexport const joint = combine(left, right)"
  }
  const source = { tree: async () => Object.keys(files), read: async (paths) => paths.map((name) => files[name]), grep: async () => [] }
  const spot = { path: 'app.ts', line: 4, col: 14, word: 'joint' }
  const read = async (names) => {
    const finder = new Finder(source, { types: true })
    if (names.length) finder.declarations = new Map(names.flatMap((name) => [
      [`/r/node_modules/${name}/package.json`, '{"types":"index.d.ts"}'],
      [`/r/node_modules/${name}/index.d.ts`, name === 'first' ? 'export declare const left: 2' : 'export declare const right: 3']
    ]))
    try { return await finder.type(spot, true) }
    finally { finder.dispose() }
  }
  const missing = await read([])
  assert.deepEqual([missing.signature, missing.cause, missing.npmMissing], ['const joint: any', 'packages', undefined])
  assert.equal((await read(['first'])).signature, 'const joint: any')
  assert.equal((await read(['second'])).signature, 'const joint: any')
  assert.equal((await read(['first', 'second'])).signature, 'const joint: [2, 3]')
})


test('large downloads are refused once per cache', async () => {
  let requests = 0
  const root = await mkdtemp(join(tmpdir(), 'verdict-large-'))
  const cache = npmTypesCache(join(root, 'cache'), async () => { requests++; return new Response(new Uint8Array(4 * 1024 ** 2 + 1)) })
  try {
    const reasons = []
    for (let n = 0; n < 2; n++) await cache.get(pkg, new AbortController().signal, undefined, (reason) => reasons.push(reason))
    assert.equal(requests, 1)
    assert.deepEqual(reasons, ['npmLimit', 'npmLimit'])
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('registry refusals and login pages can recover even without a cache folder', async () => {
  const root = await mkdtemp(join(tmpdir(), 'verdict-registry-'))
  const path = join(root, 'cache')
  await writeFile(path, '')
  try {
    const responses = [new Response(null, { status: 403 }), new Response(null, { status: 408 }), new Response('<html>Sign in</html>'), new Response(packed)]
    const cache = npmTypesCache(path, async () => responses.shift())
    const reasons = []
    const get = () => cache.get(pkg, new AbortController().signal, undefined, (reason) => reasons.push(reason))
    for (let n = 0; n < 3; n++) assert.equal(await get(), undefined)
    assert.deepEqual(reasons, ['npmNetwork', 'npmNetwork', 'npmNetwork'])
    assert.equal((await get())?.['index.d.ts'], 'export declare const n: number')
  } finally { await rm(root, { recursive: true, force: true }) }
})
