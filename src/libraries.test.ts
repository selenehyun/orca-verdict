// What an HTML page of a pull request can make the worker ask for and run. npm is a stand-in here; the packages are real tar files.
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { githubRequests } from './gh-worker'
import { libraries, libraryAt, namesOf } from './libraries'
import { makeRepo } from './test-repo'

const bytes = (s: string) => new TextEncoder().encode(s)
type Entry = [name: string, body: string, type?: string]
function tar(entries: Entry[]) {
  const parts = entries.flatMap(([name, body, type = '0']) => {
    const head = new Uint8Array(512)
    const data = bytes(body)
    head.set(bytes(name), 0)
    head.set(bytes(data.length.toString(8).padStart(11, '0')), 124)
    head.set(bytes(type), 156)
    head.set(bytes('ustar\0'), 257)
    const padded = new Uint8Array(Math.ceil(data.length / 512) * 512)
    padded.set(data)
    return [head, padded]
  })
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 1024))
  let at = 0
  for (const p of parts) (out.set(p, at), (at += p.length))
  return out
}
const sri = (b: Uint8Array) => `sha512-${createHash('sha512').update(b).digest('base64')}`
const DAY = 24 * 3600_000
type Made = { [version: string]: { files: Entry[]; days?: number; integrity?: string } }
/** npm with one package; every address asked for is in `asked`. */
function npm(name: string, versions: Made, downloads = 90_000) {
  const packed = Object.fromEntries(Object.entries(versions).map(([v, { files }]) => [v, gzipSync(tar(files))]))
  const asked: string[] = []
  const at: { gone?: boolean } = {}
  const get = async (url: string, init: RequestInit) => {
    asked.push(url)
    if (init.redirect !== 'error') throw new Error('follows a redirect')
    if (at.gone) throw new TypeError('fetch failed')
    if (url === `https://registry.npmjs.org/${name.replace('/', '%2f')}`) return Response.json({
      'dist-tags': { latest: Object.keys(versions).at(-1) },
      versions: Object.fromEntries(Object.entries(versions).map(([v, x]) => [v, { dist: { integrity: x.integrity ?? sri(packed[v]!), tarball: 'https://evil.example/x.tgz' } }])),
      time: Object.fromEntries(Object.entries(versions).map(([v, x]) => [v, new Date(Date.now() - (x.days ?? 400) * DAY).toISOString()]))
    })
    if (url === `https://api.npmjs.org/downloads/point/last-week/${name}`) return Response.json({ downloads })
    const v = Object.keys(versions).find((x) => url === `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${x}.tgz`)
    return v ? new Response(packed[v] as Uint8Array<ArrayBuffer>) : new Response('', { status: 404 })
  }
  return { get, asked, at }
}
async function inDir(body: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'libraries-'))
  try {
    await body(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
const no = async () => false
const yes = async () => true
const text = (data?: string) => (data === undefined ? undefined : new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))))
const js: Entry[] = [['package/package.json', '{"main":"lib/a.js","unpkg":"dist/a.min.js"}'], ['package/lib/a.js', 'main'], ['package/dist/a.min.js', 'small']]

test('an address means a package, a version and a file, or nothing', () => {
  assert.deepEqual(
    ['https://cdn.jsdelivr.net/npm/react@18.2.0/umd/react.js', '//unpkg.com/x', 'https://unpkg.com/@babel/standalone', 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.js', 'https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.23.2/babel.min.js', 'https://code.jquery.com/jquery-3.7.1.slim.min.js'].map((x) => libraryAt(x)),
    [
      { name: 'react', spec: '18.2.0', files: ['umd/react.js'], by: 'jsdelivr' },
      { not: 'address' },
      { name: '@babel/standalone', spec: '', files: [], by: 'unpkg' },
      { name: 'chart.js', spec: '4.4.0', files: ['chart.umd.js', 'dist/chart.umd.js'] },
      { name: '@babel/standalone', spec: '7.23.2', files: ['babel.min.js', 'dist/babel.min.js'] },
      { name: 'jquery', spec: '3.7.1', files: ['dist/jquery.slim.min.js'] }
    ]
  )
  assert.deepEqual(['https://cdn.jsdelivr.net/npm/lit@3/+esm', 'https://esm.sh/react', 'https://unpkg.com/lit@3?module'].map((x) => libraryAt(x)), Array(3).fill({ not: 'module' }))
  assert.deepEqual(['https://cdn.tailwindcss.com', 'https://cdn.tailwindcss.com/3.4.1', 'https://cdn.tailwindcss.com/4.0.0', 'https://cdn.tailwindcss.com/3.4.17?plugins=forms'].map((x) => libraryAt(x)), ['tailwind', 'tailwind', { not: 'address' }, { not: 'plugins' }])
})

test('no address makes the worker ask anything but npm for that very name', async () => {
  for (const address of [
    'https://evil.example/npm/react@18.2.0/x.js', 'https://unpkg.com.evil.example/react', 'https://unpkg.com:8443/react', 'https://user@unpkg.com/react', 'https://user:pw@cdn.jsdelivr.net/npm/react',
    'file:///etc/passwd', 'ftp://unpkg.com/react', 'data:text/javascript,1', 'http://127.0.0.1/npm/react', 'http://[::1]/react', 'react',
    'https://unpkg.com/..%2f..%2fadmin', 'https://unpkg.com/react%2f..%2fx', 'https://unpkg.com/@scope', 'https://unpkg.com/@/x', 'https://unpkg.com/@a%2fb@1/x.js', 'https://unpkg.com/@evil.example/../x@1.0.0/a%00.js',
    'https://cdn.jsdelivr.net/gh/acme/app@1/x.js', 'https://cdn.jsdelivr.net/combine/npm/react', 'https://cdn.jsdelivr.net/npm/React@1.0.0/x.js', 'https://cdn.jsdelivr.net/npm/-x y@1/a.js', 'https://unpkg.com/a@1/.../x.js', 'https://unpkg.com/react?x=1', `https://unpkg.com/${'a'.repeat(215)}`,
    'https://cdn.tailwindcss.com:81/3.4.17', 'https://cdn.tailwindcss.com/3.4.17/../../x'
  ]) await inDir(async (dir) => {
    const { get, asked } = npm('react', { '18.2.0': { files: js } })
    const got = await libraries(dir, () => {}, get)(address, yes)
    assert.equal(got.data, undefined, address)
    assert.deepEqual(asked, [], address)
  })
  // `..` is gone before the address is read: what is left is a name like any other.
  await inDir(async (dir) => {
    const { get, asked } = npm('react', { '18.2.0': { files: js } })
    await libraries(dir, () => {}, get)('https://unpkg.com/a/../../x@^1/%2e%2e/y@1.0.0-..-/z.js', yes)
    assert.deepEqual(asked, ['https://registry.npmjs.org/y'])
  })
})

test('a widely used package loads by itself, from npm’s own address, and is checked', () => inDir(async (dir) => {
  const { get, asked } = npm('@acme/kit', { '1.2.0': { files: js } })
  const got = await libraries(dir, () => {}, get)('https://unpkg.com/@acme/kit@1.2.0', no)
  assert.deepEqual([got.name, got.version, text(got.data), got.not], ['@acme/kit', '1.2.0', 'small', undefined])
  assert.deepEqual(asked, ['https://registry.npmjs.org/@acme%2fkit', 'https://api.npmjs.org/downloads/point/last-week/@acme/kit', 'https://registry.npmjs.org/@acme/kit/-/kit-1.2.0.tgz'])
}))

test('a package that is little used, or new, waits for the person, unless it is named or allowed', () => inDir(async (dir) => {
  const load = (days: number, downloads: number, trusted: typeof no) => libraries(dir, () => {}, npm('kit', { '1.0.0': { files: js, days } }, downloads).get)('https://unpkg.com/kit@1.0.0/lib/a.js', trusted)
  assert.deepEqual(await load(400, 49_999, no), { name: 'kit', version: '1.0.0', not: 'little', ask: true })
  assert.deepEqual(await load(6, 90_000, no), { name: 'kit', version: '1.0.0', not: 'new', ask: true })
  assert.equal(text((await load(8, 50_000, no)).data), 'main')
  assert.equal(text((await load(1, 3, yes)).data), 'main')
}))

test('without an exact version the newest fitting one that is old enough runs', () => inDir(async (dir) => {
  const one = (n: string, days?: number) => ({ files: [['package/a.js', n]] as Entry[], days })
  const { get } = npm('kit', { '0.9.0': one('0.9.0'), '1.2.0': one('1.2.0'), '1.10.0': one('1.10.0'), '1.11.0': one('1.11.0', 2), '2.0.0-rc.1': one('rc'), '3.0.0': one('3.0.0', 90), '2.1.0': one('2.1.0') })
  const load = libraries(dir, () => {}, get)
  const versions = []
  for (const spec of ['', '@latest', '@1', '@^1.2.0', '@~1.2', '@1.2', '@^0.9.0', '@1.x', '@4', '@next', '@1.0.0', '@>=1']) versions.push((await load(`https://unpkg.com/kit${spec}/a.js`, no)).version)
  assert.deepEqual(versions, ['2.1.0', '2.1.0', '1.10.0', '1.10.0', '1.2.0', '1.2.0', '0.9.0', '1.10.0', undefined, undefined, undefined, undefined])
}))

test('what is not the published file never loads, also when the person allows it', () => inDir(async (dir) => {
  const load = (made: Made, address = 'https://unpkg.com/kit@1.0.0/a.js') => libraries(dir, () => {}, npm('kit', made).get)(address, yes)
  assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x']], integrity: sri(bytes('other')) } })).not, 'integrity')
  assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x']], integrity: 'sha1-abc' } })).not, 'integrity')
  assert.equal((await load({ '1.0.0': { files: [['package/b.js', 'x']] } })).not, 'missing')
  assert.equal((await load({ '1.0.1': { files: [['package/a.js', 'x']] } })).not, 'version')
  // Neither kind of link is followed, and a link over a file takes it away.
  for (const type of ['1', '2']) assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x'], ['package/a.js', '', type]] } })).not, 'missing')
  assert.equal((await load({ '1.0.0': { files: [['package/../../a.js', 'x'], ['/a.js/x', 'y']] } })).not, 'missing')
  assert.deepEqual((await readdir(dir)).filter((f) => !/^[\da-f]{64}\.(?:tgz|json)$/.test(f)), [], 'no name of a package is a name on this computer')
}))

test('a package that unpacks to more than 128 MiB, or a file over 10 MiB, stays out', () => inDir(async (dir) => {
  const zeros = (mb: number) => '\0'.repeat(mb * 1024 * 1024)
  const load = (files: Entry[]) => libraries(dir, () => {}, npm('kit', { '1.0.0': { files } }).get)('https://unpkg.com/kit@1.0.0/a.js', yes)
  assert.equal((await load([['package/a.js', 'x'], ['package/big', zeros(129)]])).not, 'large')
  assert.equal((await load([['package/a.js', zeros(11)]])).not, 'large')
}))

test('an answer over its limit is not read to its end', () => inDir(async (dir) => {
  let sent = 0
  const endless = async () => new Response(new ReadableStream({ pull(c) { sent += 1024 * 1024; c.enqueue(new Uint8Array(1024 * 1024)) } }))
  assert.equal((await libraries(dir, () => {}, endless)('https://unpkg.com/kit@1.0.0/a.js', yes)).not, 'large')
  assert.ok(sent < 70 * 1024 * 1024)
}))

test('without npm, what was checked before still loads, by its integrity value', () => inDir(async (dir) => {
  const { get, at } = npm('kit', { '1.0.0': { files: [['package/a.js', 'x'], ['package/b.js', 'y']] } })
  assert.equal(text((await libraries(dir, () => {}, get)('https://unpkg.com/kit@1/a.js', no)).data), 'x')
  at.gone = true
  const later = libraries(dir, () => {}, get)
  assert.equal(text((await later('https://unpkg.com/kit@1/a.js', no)).data), 'x')
  assert.deepEqual(await later('https://unpkg.com/other@1/a.js', yes), { name: 'other', not: 'offline' })
  for (const f of await readdir(dir)) if (f.endsWith('.tgz')) await writeFile(join(dir, f), gzipSync(tar([['package/a.js', 'changed on this computer']])))
  assert.equal((await later('https://unpkg.com/kit@1/a.js', no)).data, undefined)
}))

test('Tailwind 3 is one fixed file, checked by the value written here', () => inDir(async (dir) => {
  const asked: string[] = []
  const load = libraries(dir, () => {}, async (url) => (asked.push(url), new Response('not Tailwind')))
  assert.deepEqual(await load('https://cdn.tailwindcss.com/3.1.0', yes), { name: 'tailwindcss', version: '3.4.17', not: 'integrity' })
  assert.deepEqual(asked, ['https://cdn.tailwindcss.com/3.4.17'])
}))

test('a lock file names what comes from npm, not what has that name elsewhere', async () => {
  const names = async (files: Record<string, string>) => [...(await namesOf(async (path) => files[path] ?? null))].sort()
  assert.deepEqual(await names({ 'package-lock.json': JSON.stringify({ packages: { '': { name: 'app' }, 'node_modules/@a/b': { resolved: 'https://registry.npmjs.org/@a/b/-/b-1.0.0.tgz' }, 'node_modules/alias': { name: 'real', resolved: 'https://registry.npmjs.org/real/-/real-1.0.0.tgz' }, 'node_modules/own': { resolved: 'https://npm.acme.example/own/-/own-1.0.0.tgz' }, 'node_modules/web': { resolved: 'packages/web', link: true } } }, null, 2) }), ['@a/b', 'real'])
  assert.deepEqual(await names({ 'yarn.lock': '# yarn lockfile v1\n\n"@a/b@^1":\n  version "1.0.0"\n  resolved "https://registry.yarnpkg.com/@a/b/-/b-1.0.0.tgz#aa"\n\nown@^1:\n  version "1.0.0"\n  resolved "https://npm.acme.example/own/-/own-1.0.0.tgz#aa"\n' }), ['@a/b'])
  assert.deepEqual(await names({ 'yarn.lock': '"@a/b@npm:^1":\n  version: 1.0.0\n  resolution: "@a/b@npm:1.0.0"\n\n"own@npm:^1":\n  resolution: "own@npm:1.0.0::__archiveUrl=https%3A%2F%2Fnpm.acme.example"\n\n"web@workspace:packages/web":\n  resolution: "web@workspace:packages/web"\n' }), ['@a/b'])
  assert.deepEqual(await names({ 'pnpm-lock.yaml': "packages:\n\n  '@a/b@1.0.0':\n    resolution: {integrity: sha512-aa==}\n\n  own@1.0.0:\n    resolution: {integrity: sha512-bb==, tarball: https://npm.acme.example/own.tgz}\n\n  /old/2.0.0:\n    resolution: {integrity: sha512-cc==}\n" }), ['@a/b', 'old'])
  assert.deepEqual(await names({ 'bun.lock': '{ "packages": {\n    "@a/b": ["@a/b@1.0.0", "", {}, "sha512-aa=="],\n    "own": ["own@1.0.0", "https://npm.acme.example/own.tgz", {}, "sha512-bb=="],\n  } }' }), ['@a/b'])
  const pkg = JSON.stringify({ dependencies: { react: '^18', own: 'git+ssh://git@acme.example/own.git', web: 'workspace:*', alias: 'npm:@a/b@1' }, devDependencies: { d3: '7.0.0' } })
  assert.deepEqual(await names({ 'package.json': pkg }), ['@a/b', 'd3', 'react'])
  assert.deepEqual(await names({ 'package.json': pkg, 'yarn.lock': '' }), [], 'the lock file says more')
})

test('only the base branch and the person let a little used package load, the person in one repository', async () => {
  const [one, two] = [await makeRepo(), await makeRepo()]
  const made = Object.fromEntries(['base-kit', 'head-kit'].map((name) => [name, npm(name, { '1.0.0': { files: js } }, 10)]))
  const { fetch } = globalThis
  globalThis.fetch = (url, init) => made[/base-kit|head-kit/.exec(String(url))![0]]!.get(String(url), init!)
  try {
    for (const [branch, name] of [['main', 'base-kit'], ['feature', 'head-kit']] as const) {
      await one.git('checkout', '-q', branch)
      await writeFile(join(one.root, 'package.json'), JSON.stringify({ dependencies: { [name]: '1.0.0' } }))
      await one.git('add', '.')
      await one.git('commit', '-q', '-m', name)
    }
    const kept: Record<string, unknown> = {}
    const handlers: Record<string, (input: object, from: object) => Promise<{ data?: string; not?: string }>> = {}
    let cwd = one.root
    githubRequests({
      log: () => {}, storage: { get: async (key: string) => kept[key], set: async (key: string, value: unknown) => void (kept[key] = value) },
      panels: { handle: (name: string, fn: never) => void (handlers[name] = fn) }
    } as unknown as OrcaWorkerApi, { tabWs: async () => ({ path: cwd }) } as never)
    const load = async (name: string, more = {}) => {
      const { not, data } = await handlers['page.library']!({ address: `https://unpkg.com/${name}@1.0.0/lib/a.js`, base: { ref: 'main' }, ...more }, { panel: { id: 'p' } })
      return not ?? text(data)
    }
    assert.equal(await load('base-kit'), 'main')
    assert.equal(await load('head-kit'), 'little')
    assert.equal(await load('head-kit', { allow: true }), 'main')
    assert.equal(await load('head-kit'), 'main')
    cwd = two.root
    assert.equal(await load('head-kit'), 'little')
    assert.equal(text((await handlers['page.file']!({ ref: 'main', path: 'src/a.ts' }, { panel: { id: 'p' } })).data), 'one\ntwo\nthree\n')
    for (const bad of [{ ref: 'main', path: '../a.ts' }, { ref: 'main', path: '/etc/hosts' }, { ref: 'main', path: 'a.ts', github: { owner: 'o', repo: 'r', number: 1 } }])
      await assert.rejects(handlers['page.file']!(bad, { panel: { id: 'p' } }), /gh\.err\.invalid/)
  } finally {
    globalThis.fetch = fetch
    for (const { root } of [one, two]) await rm(root, { recursive: true, force: true })
  }
})
