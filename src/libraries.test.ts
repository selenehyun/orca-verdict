// What an HTML page of a pull request can make the worker ask for and run. npm is a stand-in here; the packages are real tar files.
import type { OrcaWorkerApi } from 'orca/worker'
import { assert, test } from 'orca/testing'
import { createHash } from 'node:crypto'
import { access, mkdtemp, readdir, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { REVIEW_EXT } from './build.mjs'
import { githubRequests } from './gh-worker'
import type { outside } from './outside'
import type { PageAllowed, PageFile } from './protocol'
import { libraries, libraryAt, namesOf, type Trust } from './libraries'
import { partNow, partOf, partsOf } from './gh-model'
import { makeRepo, until } from './test-repo'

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
const no: Trust = { named: async () => false, allowed: async () => false }
/** The base branch names every package. */
const yes: Trust = { ...no, named: async () => true }
const text = (data?: string) => (data === undefined ? undefined : new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))))
const js: Entry[] = [['package/package.json', '{"main":"lib/a.js","unpkg":"dist/a.min.js"}'], ['package/lib/a.js', 'main'], ['package/dist/a.min.js', 'small']]

test('an address means a package, a version and a file, or nothing', () => {
  assert.deepEqual(
    ['https://cdn.jsdelivr.net/npm/react@18.2.0/umd/react.js', '//unpkg.com/x', 'https://unpkg.com/@babel/standalone', 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.js', 'https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.23.2/babel.min.js', 'https://code.jquery.com/jquery-3.7.1.slim.min.js'].map((x) => libraryAt(x)),
    [
      { name: 'react', spec: '18.2.0', file: 'umd/react.js', by: 'jsdelivr' },
      { not: 'address' },
      { name: '@babel/standalone', spec: '', by: 'unpkg' },
      { name: 'chart.js', spec: '4.4.0', file: 'dist/chart.umd.js', own: true },
      { name: '@babel/standalone', spec: '7.23.2', file: 'babel.min.js', own: true },
      { name: 'jquery', spec: '3.7.1', file: 'dist/jquery.slim.min.js' }
    ]
  )
  // A module that the CDN makes: the package, and the address with the version that was checked.
  const made = (x: string) => {
    const want = libraryAt(x)
    return typeof want === 'object' && 'name' in want ? [want.name, want.spec, want.cdn?.('9.9.9')] : want
  }
  assert.deepEqual([
    'https://esm.sh/react', 'https://esm.sh/react-dom@18.3.1/client', 'https://esm.sh/react@18.3.1/es2022/react.mjs', 'https://esm.sh/scheduler@^0.23.2?target=es2022', 'https://esm.sh/v135/@acme/kit@1/a',
    'https://esm.sh/node/process.mjs', 'https://esm.sh/v135/node/process.mjs?target=es2022', 'https://esm.sh/gh/acme/kit', 'https://cdn.jsdelivr.net/npm/lit@3/+esm', 'https://cdn.jsdelivr.net/npm/@acme/kit/a.js/+esm', 'https://unpkg.com/lit@3/a.js?module'
  ].map(made), [
    ['react', '', 'https://esm.sh/react@9.9.9?target=es2022'], ['react-dom', '18.3.1', 'https://esm.sh/react-dom@9.9.9/client?target=es2022'], ['react', '18.3.1', 'https://esm.sh/react@9.9.9/es2022/react.mjs'],
    ['scheduler', '^0.23.2', 'https://esm.sh/scheduler@9.9.9?target=es2022'], ['@acme/kit', '1', 'https://esm.sh/v135/@acme/kit@9.9.9/a?target=es2022'],
    'trusted', 'trusted', { not: 'site' }, ['lit', '3', 'https://cdn.jsdelivr.net/npm/lit@9.9.9/+esm'], ['@acme/kit', '', 'https://cdn.jsdelivr.net/npm/@acme/kit@9.9.9/a.js/+esm'], ['lit', '3', 'https://unpkg.com/lit@9.9.9/a.js?module']
  ])
  // Other packages come in with these, or stay out: no build of the one that is named.
  for (const x of ['kit@1?deps=react@17', 'kit@1?external=react', 'kit@1?alias=react:evil', 'kit@1?bundle', 'kit@1?target=es2022&deps=evil@1', 'kit@1?target=es2022&target=x', '*kit@1', 'kit@1&deps=evil@1/es2022/kit.mjs', 'kit@1/X-ZXZpbA/es2022/kit.mjs', 'kit@1/es2022/kit.bundle.mjs', 'node/process.mjs?deps=evil@1'])
    assert.deepEqual(libraryAt(`https://esm.sh/${x}`), { not: 'site' }, x)
  assert.deepEqual(['', '/3', '/3.4', '/3.4.17'].map((x) => libraryAt(`https://cdn.tailwindcss.com${x}`)), Array(4).fill('tailwind'))
  assert.deepEqual(['/3.4.1', '/3.1', '/4.0.0', '/3.4.17?plugins=forms'].map((x) => libraryAt(`https://cdn.tailwindcss.com${x}`)), [...Array(3).fill({ not: 'site' }), { not: 'plugins' }], 'an exact version is no other one')
  // cdnjs has its own names: one that is not known as a package says nothing about npm.
  assert.deepEqual(['acme-kit', 'chart.js', 'constructor'].map((x) => libraryAt(`https://cdnjs.cloudflare.com/ajax/libs/${x}/1.0.0/a.js`)), Array(3).fill({ not: 'site' }))
})

test('no address makes the worker ask anything but npm for that very name', async () => {
  for (const address of [
    'https://evil.example/npm/react@18.2.0/x.js', 'https://unpkg.com.evil.example/react', 'https://unpkg.com:8443/react', 'https://user@unpkg.com/react', 'https://user:pw@cdn.jsdelivr.net/npm/react',
    'file:///etc/passwd', 'ftp://unpkg.com/react', 'data:text/javascript,1', 'http://127.0.0.1/npm/react', 'http://[::1]/react', 'react',
    'https://unpkg.com/..%2f..%2fadmin', 'https://unpkg.com/react%2f..%2fx', 'https://unpkg.com/@scope', 'https://unpkg.com/@/x', 'https://unpkg.com/@a%2fb@1/x.js', 'https://unpkg.com/@evil.example/../x@1.0.0/a%00.js',
    'https://cdn.jsdelivr.net/gh/acme/app@1/x.js', 'https://cdn.jsdelivr.net/combine/npm/react', 'https://cdn.jsdelivr.net/npm/React@1.0.0/x.js', 'https://cdn.jsdelivr.net/npm/-x y@1/a.js', 'https://unpkg.com/a@1/.../x.js', 'https://unpkg.com/react?meta', `https://unpkg.com/${'a'.repeat(215)}`,
    'https://cdn.tailwindcss.com:81/3.4.17', 'https://cdn.tailwindcss.com/3.4.17/../../x'
  ]) await inDir(async (dir) => {
    const { get, asked } = npm('react', { '18.2.0': { files: js } })
    const got = await libraries(dir, () => {}, get)(address, yes)
    assert.equal(got.data, undefined, address)
    assert.ok(['address', 'site', 'local'].includes(got.not!), `${address}: ${got.not}`)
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
  const load = (days: number, downloads: number, trust: typeof no) => libraries(dir, () => {}, npm('kit', { '1.0.0': { files: js, days } }, downloads).get)('https://unpkg.com/kit@1.0.0/lib/a.js', trust)
  assert.deepEqual(await load(400, 49_999, no), { name: 'kit', version: '1.0.0', not: 'little', ask: true })
  assert.deepEqual(await load(6, 90_000, no), { name: 'kit', version: '1.0.0', not: 'new', ask: true })
  assert.equal(text((await load(7, 50_000, no)).data), 'main')
  assert.equal(text((await load(1, 3, yes)).data), 'main')
  assert.equal(text((await load(1, 3, { ...no, allowed: async (id) => id === 'kit@1.0.0' })).data), 'main')
  assert.equal((await load(1, 3, { ...no, allowed: async (id) => id === 'kit@1.0.1' })).not, 'new')
}))

test('without an exact version the newest fitting one that is old enough runs', () => inDir(async (dir) => {
  const one = (n: string, days?: number) => ({ files: [['package/a.js', n]] as Entry[], days })
  const { get } = npm('kit', { '0.9.0': one('0.9.0'), '1.2.0': one('1.2.0'), '1.10.0': one('1.10.0'), '1.11.0': one('1.11.0', 2), '2.0.0-rc.1': one('rc'), '3.0.0': one('3.0.0', 90), '2.1.0': one('2.1.0') })
  const load = libraries(dir, () => {}, get)
  const versions = []
  for (const spec of ['', '@latest', '@1', '@^1.2.0', '@~1.2', '@1.2', '@^0.9.0', '@1.x', '@4', '@next', '@1.0.0', '@>=1']) versions.push((await load(`https://unpkg.com/kit${spec}/a.js`, no)).version)
  assert.deepEqual(versions, ['2.1.0', '2.1.0', '1.10.0', '1.10.0', '1.2.0', '1.2.0', '0.9.0', '1.10.0', undefined, undefined, undefined, '2.1.0'])
}))

test('what is not the published file never loads, also when the person allows it', () => inDir(async (dir) => {
  const load = (made: Made, address = 'https://unpkg.com/kit@1.0.0/a.js') => libraries(dir, () => {}, npm('kit', made).get)(address, yes)
  assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x']], integrity: sri(bytes('other')) } })).not, 'integrity')
  assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x']], integrity: 'sha1-abc' } })).not, 'integrity')
  assert.equal((await load({ '1.0.0': { files: [['package/b.js', 'x']] } })).not, 'missing')
  assert.equal((await load({ '1.0.1': { files: [['package/a.js', 'x']] } })).not, 'version')
  // Neither kind of link is followed, and a link over a file takes it away.
  for (const type of ['1', '2']) assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x'], ['package/a.js', '', type]] } })).not, 'missing')
  assert.equal((await load({ '1.0.0': { files: [['package/../../a.js', 'x'], ['package/../a.js', 'y']] } })).not, 'missing')
  assert.equal(text((await load({ '1.0.0': { files: [['kit/a.js', 'x'], ['kit/b.js', 'y']] } })).data), 'x', 'the folder may have any name')
  for (const other of ['other/b.js', '/a.js', 'a.js']) assert.equal((await load({ '1.0.0': { files: [['package/a.js', 'x'], [other, 'y']] } })).not, 'missing', 'there is one folder')
  assert.deepEqual((await readdir(dir)).filter((f) => !/^[\da-f]{64}\.(?:tgz|json)$/.test(f)), [], 'no name of a package is a name on this computer')
}))

test('a package that unpacks to more than 128 MiB, or a file over 10 MiB, stays out', () => inDir(async (dir) => {
  const zeros = (mb: number) => '\0'.repeat(mb * 1024 * 1024)
  const load = (files: Entry[]) => libraries(dir, () => {}, npm('kit', { '1.0.0': { files } }).get)('https://unpkg.com/kit@1.0.0/a.js', yes)
  assert.equal((await load([['package/a.js', 'x'], ['package/big', zeros(129)]])).not, 'large')
  assert.equal((await load([['package/a.js', `${zeros(10)}x`]])).not, 'large')
  assert.equal((await load([['package/a.js', zeros(10)], ['package/big', zeros(117)]])).data?.length, 13_981_016)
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
  assert.deepEqual(await later('https://unpkg.com/kit@1/a.js', no), { name: 'kit', not: 'offline' }, 'that it was widely used then is no answer now')
  assert.equal(text((await later('https://unpkg.com/kit@1/a.js', { ...no, allowed: async (id) => id === 'kit@1.0.0' })).data), 'x')
  assert.equal(text((await later('https://unpkg.com/kit@1/a.js', yes)).data), 'x')
  assert.deepEqual(await later('https://unpkg.com/other@1/a.js', yes), { name: 'other', not: 'offline' })
  for (const f of await readdir(dir)) if (f.endsWith('.tgz')) await writeFile(join(dir, f), gzipSync(tar([['package/a.js', 'changed on this computer']])))
  assert.equal((await later('https://unpkg.com/kit@1/a.js', yes)).data, undefined)
}))

test('a package is kept and read again; one that is not what was checked is asked for again, and a file still being written stays', () => inDir(async (dir) => {
  const { get, asked } = npm('kit', { '1.0.0': { files: js } })
  const load = () => libraries(dir, () => {}, get)('https://unpkg.com/kit@1.0.0/lib/a.js', yes)
  assert.equal(text((await load()).data), 'main')
  assert.equal(text((await load()).data), 'main')
  assert.equal(asked.filter((x) => x.endsWith('.tgz')).length, 1)
  const kept = (await readdir(dir)).find((f) => f.endsWith('.tgz'))!
  await truncate(join(dir, kept), 33 * 1024 * 1024)
  // Two that are over what is kept, 256 MiB: the one that is finished goes.
  for (const name of ['other.tmp', 'other.tgz']) {
    await writeFile(join(dir, name), '')
    await truncate(join(dir, name), 300 * 1024 * 1024)
  }
  assert.equal(text((await load()).data), 'main')
  assert.equal(asked.filter((x) => x.endsWith('.tgz')).length, 2)
  assert.deepEqual((await readdir(dir)).filter((f) => /^other|tgz$/.test(f)).sort(), [kept, 'other.tmp'].sort())
}))

test('two files that wait for one package share it, and what a closed page waits for is not asked', () => inDir(async (dir) => {
  const { get, asked } = npm('kit', { '1.0.0': { files: js } })
  await writeFile(join(dir, 'file'), '')
  const load = libraries(join(dir, 'file'), () => {}, get) // no folder: nothing can be kept there for the second
  const closed = new AbortController()
  const all = [load('https://unpkg.com/kit@1.0.0/lib/a.js', yes), load('https://unpkg.com/gone@1.0.0/a.js', yes, closed.signal), load('https://unpkg.com/kit@1.0.0/dist/a.min.js', yes)]
  closed.abort()
  assert.deepEqual((await Promise.all(all)).map((x) => text(x.data) ?? x.not), ['main', 'offline', 'small'])
  assert.ok(!asked.some((x) => x.includes('gone')))
  assert.equal(asked.filter((x) => x.endsWith('.tgz')).length, 1)
}))

test('a page that is closed ends the download it waits for', () => inDir(async (dir) => {
  const closed = new AbortController()
  const load = libraries(dir, () => {}, (_, { signal }) => new Promise((_, no) => signal!.addEventListener('abort', () => no(signal!.reason))))
  const got = load('https://unpkg.com/kit@1.0.0/a.js', yes, closed.signal)
  setTimeout(() => closed.abort(), 20)
  assert.equal((await got).not, 'offline')
}))

test('a page that is closed once its package came writes nothing more', () => inDir(async (dir) => {
  const { get } = npm('kit', { '1.0.0': { files: js } }), closed = new AbortController()
  const load = libraries(dir, () => {}, async (url, init) => {
    const r = await get(url, init)
    return url.endsWith('.tgz') ? new Response(r.body!.pipeThrough(new TransformStream({ flush: () => closed.abort() }))) : r
  })
  assert.equal((await load('https://unpkg.com/kit@1.0.0/lib/a.js', yes, closed.signal)).not, 'offline')
  assert.deepEqual(await readdir(dir), [])
}))

test('an answer that sends the request elsewhere is not followed', () => inDir(async (dir) => {
  const seen: string[] = []
  const server = createServer((q, r) => (seen.push(q.url!), q.url === '/there' ? r.writeHead(200).end(bytes('{}')) : r.writeHead(302, { location: '/there' }).end()))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const { port } = server.address()
  const got = await libraries(dir, () => {}, (url, init) => fetch(url.replace('https://registry.npmjs.org', `http://127.0.0.1:${port}`), init))('https://unpkg.com/kit@1.0.0/a.js', yes)
  server.close()
  assert.deepEqual([got, seen], [{ name: 'kit', not: 'offline' }, ['/kit']])
}))

/** The sites of the world: what each address answers, and what was asked. */
function sites(answers: Record<string, Omit<PageFile, 'data'> & { text?: string }>) {
  const asked: string[] = []
  const from = async (address: string, { sites }: { sites: string[] }) => {
    asked.push(`${address} of ${sites.join(', ')}`)
    const { text, ...file } = answers[address] ?? { not: 'missing' as const }
    return { at: address, ...file, ...(text === undefined ? {} : { bytes: bytes(text) }) }
  }
  return { from: from as typeof outside, asked }
}

test('a module that a CDN makes loads by the rules for its package, once', () => inDir(async (dir) => {
  const { from, asked } = sites({ 'https://esm.sh/kit@1.2.0?target=es2022': { text: 'export {}' } })
  const load = (downloads: number, trust = no) => libraries(dir, () => {}, npm('kit', { '1.2.0': { files: js }, '1.3.0': { files: js, days: 1 } }, downloads).get, from)('https://esm.sh/kit@1', trust)
  assert.deepEqual(await load(10), { name: 'kit', version: '1.2.0', not: 'little', ask: true })
  assert.deepEqual(asked, [])
  for (let i = 0; i < 2; i++) assert.deepEqual(await load(90_000), { name: 'kit', version: '1.2.0', at: 'https://esm.sh/kit@1.2.0?target=es2022', data: 'ZXhwb3J0IHt9' })
  assert.deepEqual(asked, ['https://esm.sh/kit@1.2.0?target=es2022 of esm.sh'])
  assert.equal((await load(10)).not, 'little', 'what is kept is no approval')
}))

test('a range picks the newest version that npm would', () => inDir(async (dir) => {
  const { get } = npm('kit', Object.fromEntries(['0.2.3', '0.2.9', '0.3.0', '1.0.0', '1.2.0', '1.9.4', '2.0.0', '3.1.0'].map((v) => [v, { files: js }])))
  const { from } = sites({})
  const load = libraries(dir, () => {}, get, from)
  for (const [range, version] of [
    ['1', '1.9.4'], ['1.2', '1.2.0'], ['1.x', '1.9.4'], ['^1.0.0', '1.9.4'], ['^0.2.3', '0.2.9'], ['~1.2.0', '1.2.0'], ['~1', '1.9.4'], ['>=1.2.0', '3.1.0'], ['>1', '3.1.0'], ['>1 <3', '2.0.0'], ['<=1.2', '1.2.0'], ['< 1.0.0', '0.3.0'], ['>= 0.3 < 1.2.0', '1.0.0'],
    ['1.0.0 - 2', '2.0.0'], ['0.2 - 0.2', '0.2.9'], ['^1.0.0 || ^2.0.0', '2.0.0'], ['^0.2 || ^9', '0.2.9'], ['*', '3.1.0'], ['>4', undefined], ['git+x', undefined]
  ]) assert.equal((await load(`https://esm.sh/kit@${range}`, no)).version, version, range)
}))

test('a file of another site is asked for once the person let it, and of npm only what npm has', () => inDir(async (dir) => {
  const font = 'https://fonts.googleapis.com/css2?family=Inter', old = 'https://cdnjs.cloudflare.com/ajax/libs/jquery/1.0.9/jquery.min.js'
  const { from, asked } = sites({ [font]: { text: 'a', type: 'text/css' }, [old]: { text: 'b' } })
  const load = libraries(dir, () => {}, npm('jquery', { '3.7.1': { files: js } }).get, from)
  assert.deepEqual(await load(font, no), { name: 'fonts.googleapis.com, fonts.gstatic.com', not: 'site', ask: true })
  assert.deepEqual(await load(old, no), { name: 'cdnjs.cloudflare.com', not: 'site', ask: true })
  assert.deepEqual(asked, [])
  assert.deepEqual(await load(font, no, undefined, { sites: ['fonts.googleapis.com'] }), { name: 'fonts.googleapis.com, fonts.gstatic.com', at: font, type: 'text/css', data: 'YQ==' })
  assert.equal((await load(old, no, undefined, { sites: ['cdnjs.cloudflare.com'] })).data, 'Yg==')
  assert.equal((await load(old, no, undefined, { sites: ['fonts.googleapis.com'] })).not, 'site', 'another site was let')
  assert.equal((await load('https://unpkg.com/jquery@3.7.1/none.js', no, undefined, { sites: ['unpkg.com'] })).not, 'missing')
  assert.equal(asked.length, 2)
  // What npm does not know, or the CDN chooses by the query, is the site's own.
  for (const address of ['https://unpkg.com/browse-me/a.js', 'https://cdn.jsdelivr.net/npm/no-such@9/a.js', 'https://unpkg.com/jquery@3?conditions=react-server']) assert.deepEqual(await load(address, no), { name: new URL(address).host, not: 'site', ask: true }, address)
  assert.equal((await load('https://unpkg.com/jquery@9.9.9/a.js', no)).not, 'version', 'a version npm took back')
  // Sent on: the other site waits for the person by its own address.
  const moved = sites({ [font]: { not: 'site', at: 'https://files.example/a.css' } })
  assert.deepEqual(await libraries(dir, () => {}, npm('jquery', {}).get, moved.from)(font, no, undefined, { sites: ['fonts.googleapis.com'] }), { name: 'files.example', at: 'https://files.example/a.css', not: 'site', ask: true })
}))

test('a file from outside brings files of its own package and version, and npm is asked for no other', () => inDir(async (dir) => {
  const { get, asked } = npm('kit', { '1.0.0': { files: js } })
  const load = libraries(dir, () => {}, get)
  const sheet = { address: 'https://unpkg.com/kit@1.0.0/kit.css', version: '1.0.0' }
  assert.equal(text((await load('https://unpkg.com/kit@1.0.0/lib/a.js', no, undefined, { within: sheet })).data), 'main')
  asked.length = 0
  for (const address of ['https://unpkg.com/other@1.0.0/a.woff', 'https://unpkg.com/kit@1.0.1/lib/a.js', 'https://unpkg.com/kit/lib/a.js', 'https://cdn.jsdelivr.net/npm/other/a.css', 'https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.js', 'https://cdn.tailwindcss.com', 'https://esm.sh/other', 'https://cdn.jsdelivr.net/npm/other/+esm'])
    assert.deepEqual(await load(address, yes, undefined, { within: sheet }), { not: 'sheet' }, address)
  assert.deepEqual(asked, [])
}))

test('a file from outside brings files of the version that was read, though a newer one fits by now', () => inDir(async (dir) => {
  const { get } = npm('kit', { '1.0.0': { files: js }, '1.1.0': { files: [['package/lib/a.js', 'newer']] } })
  const load = libraries(dir, () => {}, get)
  const address = 'https://unpkg.com/kit@1/lib/a.js'
  const of = async (version: string) => { const got = await load(address, yes, undefined, { within: { address: 'https://unpkg.com/kit@1/kit.css', version } }); return got.not ?? `${got.version} ${text(got.data)}` }
  assert.equal(text((await load(address, yes)).data), 'newer')
  assert.deepEqual([await of('1.0.0'), await of('1.1.0'), await of('1.2.0'), await of('1')], ['1.0.0 main', '1.1.0 newer', 'version', 'sheet'])
  const later = libraries(dir, () => {}, async () => { throw new Error('no network') })
  const offline = (version: string) => later(address, yes, undefined, { within: { address: 'https://unpkg.com/kit@1/kit.css', version } })
  assert.equal(text((await offline('1.1.0')).data), 'newer')
  assert.equal((await offline('1.0.0')).not, 'offline')
}))

test('Tailwind 3 is one fixed file, checked by the value written here', () => inDir(async (dir) => {
  const asked: string[] = []
  const load = libraries(dir, () => {}, async (url) => (asked.push(url), new Response('not Tailwind')))
  assert.deepEqual(await load('https://cdn.tailwindcss.com/3', yes), { name: 'tailwindcss', version: '3.4.17', not: 'integrity' })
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

/** The page's requests, of the reviews of these repositories, and all that was asked of npm. */
async function pages(npms: Record<string, ReturnType<typeof npm>>, body: (o: { ask: (name: string, input: object) => Promise<string | undefined>; /** As the page `design/board.html`. */ choose: (change?: object) => Promise<Omit<PageAllowed, 'repo'> & { repo: boolean; full?: true }>; /** Which list its answer is of. */ listOf: (change?: object) => Promise<string | undefined>; /** What every preview was told. */ told: object[]; loadPr: (input: object) => Promise<unknown>; show: (more: object) => Promise<void>; load: (name: string, more?: object) => Promise<string | undefined>; file: (input: object) => Promise<string | undefined>; asked: string[]; kept: Record<string, unknown>; repos: Awaited<ReturnType<typeof makeRepo>>[]; turn: (i: number) => void; restart: () => void; held: { get?: () => Promise<void>; path?: () => void; ws?: () => unknown; set?: () => void; /** The review the tab shows, in place of its repository's. */ file?: string } }) => Promise<void>) {
  const repos = [await makeRepo(), await makeRepo()]
  const asked: string[] = []
  const { fetch } = globalThis
  globalThis.fetch = (url, init) => {
    asked.push(String(url))
    return Object.entries(npms).find(([name]) => String(url).includes(name))![1].get(String(url), init!)
  }
  try {
    let now = 0
    const show = (more: object) => writeFile(join(repos[now]!.root, `r${REVIEW_EXT}`), JSON.stringify({ title: 'T', files: [{ path: 'src/a.ts' }], findings: [], ...more }))
    for (now = 1; now >= 0; now--) await show({ repo: { base: 'main', head: 'feature' } })
    now = 0
    const told: object[] = []
    const kept: Record<string, unknown> = {}, held: { get?: () => Promise<void>; path?: () => void; ws?: () => unknown; set?: () => void; /** The review the tab shows, in place of its repository's. */ file?: string } = {}
    let previews = 0
    const handlers: Record<string, (input: object, from: object) => Promise<{ data?: string; not?: string; parts?: string; notKept?: true }>> = {}
    const start = () => githubRequests({
      log: () => {}, storage: { get: async (key: string) => { const was = kept[key]; await held.get?.(); return was }, set: async (key: string, value: unknown) => (kept[key] = value, held.set?.()) },
      panels: { handle: (name: string, fn: never) => void (handlers[name] = fn), post: (name: string, more: object) => void (name === 'page.allowedNow' && told.push(more)) }
    } as unknown as OrcaWorkerApi, { tabWs: async () => (await held.ws?.(), { path: repos[now]!.root }), tabPath: async () => (held.path?.(), held.file ?? join(repos[now]!.root, `r${REVIEW_EXT}`)) } as never)
    start()
    /** Of a preview of its own, or of one for each `page` that is named. */
    const ask = async (name: string, input: object) => {
      previews++
      const { not, data, parts, notKept } = await handlers[name]!({ page: `p${previews}`, preview: `of ${(input as { page?: string }).page ?? previews}`, commits: { base: 'main...feature', head: 'feature' }, room: 1e7, ...input }, { panel: { id: 'p' }, signal: new AbortController().signal })
      return `${not ?? parts ?? text(data)}${notKept ? ', asks again' : ''}`
    }
    const from = { panel: { id: 'p' }, signal: new AbortController().signal }
    const allowed = (change: object) => handlers['page.allowed']!({ preview: `choice ${++previews}`, commits: { base: 'main...feature', head: 'feature' }, path: 'design/board.html', ...change }, from) as Promise<object> as Promise<PageAllowed>
    await body({
      told, loadPr: (input) => handlers['gh.load']!(input, from),
      choose: async (change = {}) => { const got = await allowed(change); return { ...got, repo: !!got.repo } },
      listOf: async (change = {}) => (await allowed(change)).repo,
      ask, show, asked, kept, held, repos, restart: start, turn: (i) => void (now = i),
      load: (name, more = {}) => ask('page.library', { address: `https://unpkg.com/${name}@1.0.0/lib/a.js`, ...more }),
      file: (input) => ask('page.file', input)
    })
  } finally {
    globalThis.fetch = fetch
    for (const { root } of repos) await rm(root, { recursive: true, force: true })
  }
}

test('only the base branch and the person let a little used package load, the person one version in one repository', () => pages(
  Object.fromEntries(['base-kit', 'head-kit'].map((name) => [name, npm(name, { '1.0.0': { files: [...js, ['package/name', name]] }, '1.0.1': { files: js } }, 10)])),
  async ({ load, asked, kept, repos: [one], turn }) => {
    const commit = async (branch: string, name: string) => {
      await one!.git('checkout', '-q', branch)
      await writeFile(join(one!.root, 'package.json'), JSON.stringify({ dependencies: { [name]: '1.0.0', 'acme-secret-kit': '1.0.0' } }))
      await one!.git('add', 'package.json')
      await one!.git('commit', '-q', '-m', name)
    }
    await commit('main', 'base-kit')
    await one!.git('checkout', '-q', 'feature')
    await one!.git('rebase', '-q', 'main')
    await commit('feature', 'head-kit')
    assert.equal(await load('base-kit'), 'main')
    assert.equal(await load('head-kit'), 'little')
    assert.equal(await load('head-kit', { address: 'https://unpkg.com/head-kit@1.0.0/none.js', allow: '1.0.0' }), 'missing')
    assert.equal(kept['pages.allowed'], undefined, 'nothing is let before it loads')
    assert.equal(await load('head-kit', { allow: '1.0.1' }), 'little', 'another version than the one the person saw')
    assert.equal(await load('head-kit', { allow: '1.0.0' }), 'main')
    assert.equal(await load('head-kit'), 'main')
    assert.equal(await load('head-kit', { address: 'https://unpkg.com/head-kit@1.0.1/lib/a.js' }), 'little')
    turn(1)
    assert.equal(await load('head-kit'), 'little')
    // All that left this computer: the two names in the addresses, and nothing of the lock files or the repository.
    assert.deepEqual([...new Set(asked)].sort(), [
      'https://api.npmjs.org/downloads/point/last-week/head-kit', 'https://registry.npmjs.org/base-kit', 'https://registry.npmjs.org/base-kit/-/base-kit-1.0.0.tgz',
      'https://registry.npmjs.org/head-kit', 'https://registry.npmjs.org/head-kit/-/head-kit-1.0.0.tgz'
    ])
  }))

test('a page reads the files of the review’s two commits, and no links', () => pages({}, async ({ file, asked, repos: [one] }) => {
  await symlink('src/a.ts', join(one!.root, 'link.ts'))
  await one!.git('add', 'link.ts')
  await one!.git('commit', '-q', '-m', 'link')
  assert.equal(await file({ ref: 'main...feature', path: 'src/a.ts' }), 'one\ntwo\nthree\n')
  assert.equal(await file({ ref: 'feature', path: 'link.ts' }), 'link')
  assert.equal(await file({ ref: 'feature', path: 'none.ts' }), 'missing')
  for (const bad of [{ ref: 'main', path: 'src/a.ts' }, { ref: 'HEAD', path: 'src/a.ts' }, { ref: 'feature', path: '../a.ts' }, { ref: 'feature', path: '/etc/hosts' }, { ref: 'feature', path: 'src/a.ts', github: { owner: 'o', repo: 'r', number: 1 } }])
    await assert.rejects(file(bad), /gh\.err\.invalid/)
  assert.deepEqual(asked, [])
}))

/** One repository's entry of what is always allowed. */
const entries = (kept: Record<string, unknown>) => (kept['pages.allowed'] as { sites: string[]; versions: string[] }[]).map(({ sites, versions }) => [...sites, ...versions])
test('a site that is always allowed is one host, in one repository, also after a restart, until it is taken back', () => pages(
  { kit: npm('kit', { '1.0.0': { files: js } }, 10) },
  async ({ ask, choose, load, show, kept, told, turn, restart, repos: [one] }) => {
    // No name under `.invalid` is found: `offline` says that the site was asked for.
    const from = (host: string) => ask('page.library', { address: `https://${host}/a.png` })
    assert.equal(await from('files.invalid'), 'site')
    await choose({ always: ['files.invalid', 'more.invalid', 'localhost', '192.168.0.10', '[::1]', 'https://b.invalid', 'b.invalid/a', 'me@b.invalid', '*.b.invalid/', ''] })
    assert.deepEqual(entries(kept), [['files.invalid', 'more.invalid']])
    assert.deepEqual([await from('files.invalid'), await from('cdn.files.invalid'), await from('b.invalid')], ['offline', 'site', 'site'])
    turn(1)
    assert.equal(await from('files.invalid'), 'site')
    await choose({ takeBack: 'files.invalid' })
    turn(0)
    restart()
    assert.equal(await from('files.invalid'), 'offline')
    assert.equal(await load('kit', { allow: '1.0.0' }), 'main')
    told.length = 0
    assert.deepEqual(await choose({ takeBack: 'files.invalid' }), { loads: [], sites: ['more.invalid'], versions: ['kit@1.0.0'], repo: true })
    await choose({ takeBack: 'kit@1.0.0' })
    assert.deepEqual(told, [{ takenBack: 'files.invalid' }, { takenBack: 'kit@1.0.0' }])
    assert.deepEqual([await from('files.invalid'), await from('more.invalid'), await load('kit')], ['site', 'offline', 'little'])
    // Another worktree of a repository without a remote is the same one.
    const beside = `${one!.root}-beside`
    await one!.git('worktree', 'add', '-q', '--detach', beside, 'feature')
    const { root } = one!
    try {
      one!.root = beside
      await show({ repo: { base: 'main', head: 'feature' } })
      assert.deepEqual((await choose()).sites, ['more.invalid'])
    } finally {
      one!.root = root
      await rm(beside, { recursive: true, force: true })
    }
    await show({ repo: { base: 'main', head: 'later' } })
    await assert.rejects(choose({ always: ['files.invalid'] }), /gh\.err\.invalid/)
  }))

test('what is taken back ends what other pages of that repository read', () => {
  let waiting = 0
  const slow = { ...npm('slow', {}), get: (_: string, { signal }: RequestInit) => new Promise<never>((_, no) => { waiting++; signal!.addEventListener('abort', () => { waiting--; no(signal!.reason as Error) }) }) }
  return pages({ slow }, async ({ choose, load, turn }) => {
    for (const i of [1, 0]) {
      turn(i)
      await choose({ always: ['a.example'] })
    }
    const mine = load('slow', { page: 'other tab' })
    await until(() => waiting === 1, 'it reads')
    turn(1)
    await choose({ takeBack: 'a.example' })
    assert.equal(waiting, 1, 'another repository')
    turn(0)
    await choose({ takeBack: 'a.example' })
    assert.equal(await mine, 'offline')
    assert.equal(waiting, 0)
  })
})

test('a choice is added to what is stored now, is refused when the list is full, and leaves all it can’t read', () => pages({}, async ({ choose, kept }) => {
  // Two open tabs of one page, neither of which knows the other's choice.
  const [one, two, three] = ['one', 'two', 'three'].map((x) => `https://files.example/${x}.png`)
  await Promise.all([choose({ load: [one] }), choose({ load: [two, one] }), choose({ always: ['a.example'] }), choose({ always: ['files.example'] }), choose({ path: 'other.html', load: [three] })])
  const left = await choose({ takeBack: 'files.example' })
  assert.deepEqual({ ...left, loads: [...left.loads].sort() }, { loads: [one, two], sites: ['a.example'], versions: [], repo: true }, 'what was loaded once stays')
  assert.deepEqual((await choose({ path: 'other.html' })).loads, [three])

  const many = Array.from({ length: 199 }, (_, i) => `s${i}.example`)
  assert.equal((await choose({ always: many })).full, undefined)
  const before = JSON.stringify(kept)
  assert.equal((await choose({ always: ['b.example'] })).full, true)
  assert.equal((await choose({ load: Array.from({ length: 199 }, (_, i) => `https://b.example/${i}`) })).full, true)
  assert.equal((await choose({ always: ['a.example', 's7.example'] })).full, undefined, 'they are there')
  assert.equal(JSON.stringify(kept), before)
  await choose({ takeBack: 's7.example' })
  assert.equal((await choose({ always: ['b.example'] })).full, undefined)

  const other = { name: 'acme/other', sites: ['c.example'], versions: [] }, [{ dir }] = kept['pages.allowed'] as [{ dir: string }]
  for (const odd of [null, 7, 'x', { dir }, { dir, sites: 'evil.example', versions: [] }, { dir, sites: [1], versions: [] }, { dir, sites: [], versions: null }]) {
    kept['pages.allowed'] = [odd, other]
    kept['pages.loads'] = { other: odd }
    assert.deepEqual(await choose(), { loads: [], sites: [], versions: [], repo: true })
    await choose({ always: ['d.example'], load: [one] })
    assert.deepEqual(kept['pages.allowed'], [odd, other, { dir, sites: ['d.example'], versions: [] }])
    assert.deepEqual((await choose()).loads, [one])
  }

  // As a whole in another form: it lets nothing load, and stays.
  for (const odd of [7, 'x', { dir, sites: ['d.example'], versions: [] }]) {
    kept['pages.allowed'] = odd
    kept['pages.loads'] = [one]
    assert.deepEqual(await choose(), { loads: [], sites: [], versions: [], repo: true })
    for (const change of [{ always: ['d.example'] }, { takeBack: 'd.example' }, { load: [two] }]) await assert.rejects(choose(change), /another form/)
    assert.deepEqual([kept['pages.allowed'], kept['pages.loads']], [odd, [one]])
  }
}))

test('what was let once is kept for 200 pages, and one more changes nothing', () => pages({}, async ({ choose, kept }) => {
  const [one, two] = ['one', 'two'].map((x) => `https://files.example/${x}.png`)
  await choose({ load: [one] })
  const [key] = Object.keys(kept['pages.loads'] as object)
  kept['pages.loads'] = { odd: 7, ...Object.fromEntries(Array.from({ length: 198 }, (_, i) => [`other ${i}`, [one]])), [key!]: [one] }
  const before = JSON.stringify(kept)
  assert.deepEqual(await choose({ path: 'new.html', load: [one] }), { loads: [], sites: [], versions: [], repo: true, full: true })
  assert.equal(JSON.stringify(kept), before)
  assert.deepEqual(await choose({ load: [two] }), { loads: [one, two], sites: [], versions: [], repo: true })
  // Its own entry in another form is not written over.
  kept['pages.loads'] = { [key!]: 'x' }
  await assert.rejects(choose({ load: [two] }), /another form/)
  assert.deepEqual(kept['pages.loads'], { [key!]: 'x' })
}))

test('what was stored is answered so, also when nothing can be read after it', () => pages({}, async ({ choose, kept, held }) => {
  const before = (now: unknown) => { held.get = async () => { if (JSON.stringify(kept) !== now) throw new Error('not readable') } }
  before(JSON.stringify(kept))
  assert.deepEqual(await choose({ always: ['a.example'] }), { loads: [], sites: ['a.example'], versions: [], repo: true })
  before(JSON.stringify(kept))
  assert.deepEqual(await choose({ takeBack: 'a.example' }), { loads: [], sites: [], versions: [], repo: true })
}))

test('a choice that waits is not stored once the review shows other commits, or its repository is another one', () => pages({ kit: npm('kit', { '1.0.0': { files: js } }, 10) }, async ({ choose, load, show, kept, held, repos: [one] }) => {
  await choose({ always: ['a.example'] })
  const before = JSON.stringify(kept)
  /** It has read what is stored, for the last time before it writes. */
  const meanwhile = (reads: number, act: () => Promise<unknown>) => { held.get = async () => { if (!--reads) await act() } }
  for (const change of [{ always: ['b.example'] }, { takeBack: 'a.example' }, { load: ['https://b.example/a.png'] }]) {
    await show({ repo: { base: 'main', head: 'feature' } })
    meanwhile(3, () => show({ repo: { base: 'feature', head: 'main' } }))
    await assert.rejects(choose(change), /gh\.err\.invalid/)
    assert.equal(JSON.stringify(kept), before)
  }
  await show({ repo: { base: 'main', head: 'feature' } })
  meanwhile(2, () => show({ repo: { base: 'feature', head: 'main' } }))
  await assert.rejects(load('kit', { allow: '1.0.0' }), /gh\.err\.invalid/)
  assert.equal(JSON.stringify(kept), before)
  await show({ repo: { base: 'main', head: 'feature' } })
  meanwhile(3, () => one!.git('remote', 'add', 'origin', 'https://github.com/acme/kit.git'))
  await assert.rejects(choose({ always: ['b.example'] }), /gh\.err\.invalid/)
  assert.equal(JSON.stringify(kept), before)
}))

test('nothing is stored for what the tab shows no more, up to the last look at the checkout before that', () => pages({ kit: npm('kit', { '1.0.0': { files: js } }, 10) }, async ({ ask, choose, load, show, kept, held, repos: [one] }) => {
  await choose({ always: ['a.example'] })
  const before = JSON.stringify(kept), review = { repo: { base: 'main', head: 'feature' } }, other = join(one!.root, `other${REVIEW_EXT}`)
  await writeFile(other, await readFile(join(one!.root, `r${REVIEW_EXT}`)))
  const mine = { preview: '', page: '' }
  let count = 0
  for (const [name, act, says] of [
    ['other commits', () => show({ repo: { base: 'feature', head: 'main' } }), /gh\.err\.invalid/],
    ['another review of the same commits', async () => { held.file = other }, /gh\.err\.invalid|asks again/],
    ['closed', () => ask('page.stop', { preview: mine.preview, page: undefined }), /abort|offline/]
  ] as const) {
    // The checkout is asked for once when the choice comes in, and once more before it is stored; a library asks for it first of all too.
    for (const [looks, choice] of [
      ...[{ always: ['b.example'] }, { takeBack: 'a.example' }, { load: ['https://b.example/a.png'] }].map((change) => [2, () => choose({ ...mine, ...change })] as const),
      [3, () => load('kit', { ...mine, allow: '1.0.0' }).then((x) => { if (x !== 'main') throw new Error(x) })]
    ] as const) {
      let left: number = looks
      held.file = undefined
      await show(review)
      held.ws = async () => { if (!--left) await act() }
      mine.preview = mine.page = `mine ${++count}`
      await assert.rejects(choice(), says)
      assert.equal(left, 0)
      assert.equal(JSON.stringify(kept), before, name)
    }
  }
}))

test('a write that fails is answered by what is stored', () => pages({}, async ({ choose, kept, held }) => {
  held.set = () => { throw new Error('no answer in time') }
  assert.deepEqual((await choose({ always: ['a.example'] })).sites, ['a.example'])
  held.set = () => { delete kept['pages.allowed']; throw new Error('storage is full') }
  await assert.rejects(choose({ always: ['b.example'] }), /storage is full/)
}))

test('the rest of a large answer ends when something is taken back', () => pages({ 'large-kit': large }, async ({ choose, load }) => {
  await choose({ always: ['a.example'] })
  const parts = (await load('large-kit'))!
  assert.equal((await partNow(parts, 0, 'p')).next, 300_000)
  await choose({ takeBack: 'a.example' })
  await assert.rejects(partNow(parts, 300_000, 'p'), /is gone/)
}))

test('two packages that are let at once are both kept', () => pages(
  Object.fromEntries(['one-kit', 'two-kit'].map((name) => [name, npm(name, { '1.0.0': { files: js } }, 10)])),
  async ({ load, kept, held }) => {
    // The first has read what is kept, to add to it, and writes only once the second had its turn: npm was read for it, and for two more after it.
    let go = () => {}, reads = 0
    held.get = () => ++reads === 2 ? new Promise<void>((ok) => { go = ok }) : Promise.resolve()
    const first = load('one-kit', { allow: '1.0.0' })
    await until(() => reads === 2, 'the first reads what is kept')
    const second = load('two-kit', { allow: '1.0.0' })
    for (let i = 0; i < 2; i++) assert.equal(await load('two-kit'), 'little')
    go()
    assert.deepEqual(await Promise.all([first, second]), ['main', 'main'])
    assert.deepEqual(entries(kept), [['one-kit@1.0.0', 'two-kit@1.0.0']])
    assert.deepEqual([await load('one-kit'), await load('two-kit')], ['main', 'main'])
  }))

test('what the person let is not kept once the page is closed, also while it waits for its turn', () => pages({ kit: npm('kit', { '1.0.0': { files: js } }, 10) }, async ({ ask, load, kept, held }) => {
  let reads = 0
  held.get = async () => { if (++reads === 2) await ask('page.stop', { page: 'mine' }) }
  assert.equal(await load('kit', { page: 'mine', allow: '1.0.0' }), 'offline')
  assert.equal(reads, 2)
  assert.deepEqual(kept, {})
}))

test('of a pull request, the repository that counts is the one GitHub says it goes to, also under another name and from a fork’s checkout', () => inDir((bin) => pages({ kit: npm('kit', { '1.0.0': { files: js } }, 10) }, async ({ ask, choose, listOf, load, loadPr, show, kept, repos: [one] }) => {
  const [base, head] = ['b', 'a'].map((x) => x.repeat(40))
  const at = join(bin, 'github.json')
  const github = (id: number, repo: string, headRefOid = head) => writeFile(at, JSON.stringify({ id, repo, headRefOid }))
  await writeFile(join(bin, 'gh') /* a gh in the checkout is never run */, `#!${process.execPath}
const { id, repo, headRefOid } = JSON.parse(require('fs').readFileSync(${JSON.stringify(at)}, 'utf8')), args = process.argv.slice(2), url = 'https://github.com/' + repo + '/pull/7'
const none = { nodes: [], pageInfo: { hasNextPage: false, hasPreviousPage: false } }
if (args[0] === 'pr') process.stdout.write(JSON.stringify({ url, state: 'OPEN', title: 'T' }))
else if (args[0] === 'api') process.stdout.write('HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify({ data: { viewer: { login: 'me' }, repository: { databaseId: id, pullRequest: { id: 'P', number: 7, url, title: 'T', state: 'OPEN', isDraft: false, reviewDecision: null, author: null, baseRefOid: '${base}', headRefOid, reviews: none, reviewThreads: none, files: none, comments: none } } } }))
else process.exitCode = 1
`, { mode: 0o755 })
  const { PATH } = process.env
  process.env.PATH = `${bin}:${PATH}`
  try {
    /** The pull request, opened by its address, before and after the header read it. */
    const open = async (repo: string, headSha = head) => {
      const of = { github: { owner: 'acme', repo, number: 7 }, commits: { base, head: headSha } }
      await show({ files: [{ path: 'a.css', hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'hi' }] }] }], github: { ...of.github, url: `https://github.com/acme/${repo}/pull/7`, baseSha: base, headSha, mergeBase: base } })
      return { of, read: () => loadPr({ review: 'r', github: { ...of.github, headSha, baseSha: base } }) }
    }
    await github(1, 'acme/app')
    const { of, read } = await open('app')
    assert.equal((await choose(of)).repo, false)
    await assert.rejects(choose({ ...of, always: ['files.invalid'] }), /gh\.err\.invalid/)
    assert.equal(await load('kit', { ...of, allow: '1.0.0' }), 'main, asks again')
    await read()
    assert.equal(await load('kit', { ...of, allow: '1.0.0' }), 'main')
    await choose({ ...of, takeBack: 'kit@1.0.0' })
    assert.deepEqual(await choose({ ...of, always: ['files.invalid'] }), { loads: [], sites: ['files.invalid'], versions: [], repo: true })
    const from = (x: object) => ask('page.library', { address: 'https://files.invalid/a.png', ...x })
    assert.equal(await from(of), 'offline')

    // A review that only says it is of that pull request: GitHub has another commit there.
    const other = await open('app', 'c'.repeat(40))
    await other.read()
    assert.deepEqual([(await choose(other.of)).repo, await from(other.of)], [false, 'site'])

    // The repository has another name now; and later another one has its old name.
    await github(1, 'acme/board')
    const renamed = await open('board')
    await renamed.read()
    assert.deepEqual((await choose(renamed.of)).sites, ['files.invalid'])
    await github(2, 'acme/app')
    const taken = await open('app')
    await taken.read()
    assert.deepEqual(await choose(taken.of), { loads: [], sites: [], versions: [], repo: true })

    // In a fork's checkout: the same pull request counts for the repository it goes to, a branch without one for the fork.
    const feature = (await one!.git('rev-parse', 'feature')).trim()
    await github(1, 'acme/board', feature)
    await one!.git('remote', 'add', 'origin', 'https://github.com/me/board.git')
    await one!.git('remote', 'add', 'upstream', 'https://github.com/acme/board.git')
    await show({ repo: { base: 'main', head: 'feature' } })
    assert.deepEqual((await choose()).sites, [])
    await one!.git('config', 'branch.feature.remote', 'upstream')
    await one!.git('config', 'branch.feature.merge', 'refs/pull/7/head')
    await loadPr({ review: 'r', repo: { base: 'main', head: 'feature' } })
    assert.deepEqual((await choose({ preview: 'open' })).sites, ['files.invalid'])
    assert.equal((kept['pages.allowed'] as object[]).length, 1)
    // A commit that is not in the pull request does not count for it. A preview that was open before stays at its own.
    await one!.git('commit', '-q', '--allow-empty', '-m', 'mine')
    assert.deepEqual((await choose({ preview: 'open' })).sites, ['files.invalid'])
    assert.deepEqual((await choose()).sites, [])
    const [before, mine] = [await listOf({ preview: 'open' }), await listOf()]
    await one!.git('reset', '-q', '--hard', 'HEAD~')
    assert.deepEqual((await choose()).sites, ['files.invalid'])
    assert.ok(before && mine && before !== mine, 'the answer says which list it is')
    assert.equal(await listOf(), before)
    // Known by its name only, it neither uses nor changes what was let for the repository GitHub gave.
    await one!.git('remote', 'set-url', 'origin', 'https://github.com/acme/board.git')
    await one!.git('branch', '-q', 'other', 'feature')
    await show({ repo: { base: 'main', head: 'other' } })
    const byName = { commits: { base: 'main...other', head: 'other' } }
    assert.deepEqual((await choose(byName)).sites, [])
    await choose({ ...byName, always: ['name.example'] })
    await choose({ ...byName, takeBack: 'files.invalid' })
    assert.deepEqual(kept['pages.allowed'], [{ id: 1, sites: ['files.invalid'], versions: [] }, { name: 'acme/board', sites: ['name.example'], versions: [] }])
  } finally {
    if (PATH === undefined) delete process.env.PATH
    else process.env.PATH = PATH
  }
})))

test('a preview of a branch keeps the commits it was opened at', () => pages({}, async ({ ask, file, repos: [one] }) => {
  const read = (preview: string, ref = 'feature') => file({ preview, ref, path: 'src/a.ts' })
  assert.equal(await read('open'), 'one\nTWO\nthree\nfour\n')
  await writeFile(join(one!.root, 'src/a.ts'), 'later\n')
  await one!.git('commit', '-qam', 'later')
  await one!.git('branch', '-f', 'main', 'feature')
  assert.deepEqual([await read('open'), await read('open', 'main...feature'), await read('new')], ['one\nTWO\nthree\nfour\n', 'one\ntwo\nthree\n', 'later\n'])
  for (let i = 0; i < 60; i++) await read(`another${i}`)
  assert.equal(await read('open'), 'one\nTWO\nthree\nfour\n', 'also once many others came')
  await ask('page.stop', { preview: 'open', page: undefined })
  assert.equal(await read('open'), 'offline', 'until it is closed')
}))

test('closing a preview ends its pages, also while the commits it is of are looked up, and what comes late for it', () => pages({}, async ({ ask, file, held }) => {
  const read = (page: string) => file({ preview: 'shut', page, ref: 'feature', path: 'src/a.ts' })
  held.ws = () => { held.ws = undefined; setImmediate(() => void ask('page.stop', { preview: 'shut', page: undefined })) }
  assert.deepEqual([await read('one'), await read('two')], ['offline', 'offline'])
}))

test('once the review shows other commits, a page of the earlier ones gets nothing', () => pages({ kit: npm('kit', { '1.0.0': { files: js } }) }, async ({ file, load, show, asked }) => {
  assert.equal(await file({ ref: 'feature', path: 'src/a.ts' }), 'one\nTWO\nthree\nfour\n')
  assert.equal(await load('kit'), 'main')
  await show({ repo: { base: 'main', head: 'later' } })
  asked.length = 0
  await assert.rejects(file({ ref: 'feature', path: 'src/a.ts' }), /gh\.err\.invalid/)
  await assert.rejects(load('kit'), /gh\.err\.invalid/)
  assert.deepEqual(asked, [])
}))

test('an answer with more than the page still takes is not handed over', () => pages({ kit: npm('kit', { '1.0.0': { files: js } }) }, async ({ file, load }) => {
  assert.deepEqual([await load('kit', { room: 8 }), await load('kit', { room: 7 })], ['main', 'large'])
  assert.deepEqual([await file({ ref: 'feature', path: 'src/a.ts', room: 28 }), await file({ ref: 'feature', path: 'src/a.ts', room: 23 })], ['one\nTWO\nthree\nfour\n', 'large'])
  // Both begin with room for one, and what the page had before counts too.
  const both = [1, 2].map(() => file({ page: 'one', ref: 'feature', path: 'src/a.ts', room: 40 }))
  assert.deepEqual((await Promise.all(both)).sort(), ['large', 'one\nTWO\nthree\nfour\n'])
  assert.deepEqual([await load('kit', { page: 'one', room: 35 }), await load('kit', { page: 'one', room: 36 })], ['large', 'main'])
}))

/** Its files are large enough to come in parts. */
const large = npm('large-kit', { '1.0.0': { files: [['package/lib/a.js', 'x'.repeat(1_000_000)]] } })
test('an answer that does not come whole gives its room back', () => pages({ 'large-kit': large }, async ({ load, show, held }) => {
  const one = { page: 'one', room: 1_400_000 } // for one of them
  const take = async () => (await load('large-kit', one))!
  const first = await take()
  assert.equal(await take(), 'large')
  assert.equal((await partNow(first, 0, 'p')).next, 300_000)
  await partNow(first, 2_000_000, 'p') // the editor gives it up
  const second = await take()
  for (let at: number | undefined = 0; at !== undefined;) at = (await partNow(second, at, 'p')).next
  assert.equal(await take(), 'large', 'it came whole')
  await partNow(second, 2_000_000, 'p') // its last part did not arrive
  const third = await take()
  for (let i = 0; i < 32; i++) partsOf('x'.repeat(900_001))
  await assert.rejects(partNow(third, 0, 'p'), /is gone/)
  const fourth = await take()
  assert.notEqual(fourth, 'large', 'newer answers took its place')
  // The review shows other commits when the next part is asked for.
  await show({ repo: { base: 'main', head: 'later' } })
  await assert.rejects(partNow(fourth, 0, 'p'), /gh\.err\.invalid/)
  await show({ repo: { base: 'main', head: 'feature' } })
  const fifth = await take()
  assert.notEqual(fifth, 'large', 'the rest was refused')
  // 40 others come whole meanwhile: they do not take the place of one that is on its way.
  const owner = { panel: 'p', end: new AbortController().signal, still: async () => {}, lost: () => {} }
  for (let i = 0; i < 40; i++) partOf((partsOf('x'.repeat(900_001), owner) as { parts: string }).parts, 900_000)
  assert.equal((await partNow(fifth, 0, 'p')).next, 300_000)
  await partNow(fifth, 2_000_000, 'p')
  held.get = async () => { held.get = undefined; await show({ repo: { base: 'main', head: 'later' } }) }
  await assert.rejects(take(), /gh\.err\.invalid/)
  await show({ repo: { base: 'main', head: 'feature' } })
  assert.notEqual(await take(), 'large', 'the review showed other commits for a moment')
}))
/** npm waits here, so that a test can change the review meanwhile. */
const during: { npm?: () => Promise<void> } = {}
test('of a pull request, a page reads the files of its two commits from GitHub, and no links; and nothing once the review shows others', () => pages({ 'large-kit': { ...large, get: async (...x) => (await during.npm?.(), large.get(...x)) } }, async ({ file, load, ask, show, repos: [one] }) => {
  const github = { owner: 'acme', repo: 'app', number: 7 }, [base, head, later] = ['b', 'a', 'c'].map((x) => x.repeat(40))
  const review = (headSha: string) => ({ files: [{ path: 'a.css', hunks: [{ header: '@@ -1 +1 @@', lines: [{ type: 'add', newNo: 1, text: 'hi' }] }] }], github: { ...github, url: 'https://github.com/acme/app/pull/7', baseSha: base, headSha, mergeBase: base } })
  await show(review(head!))
  const bin = await mkdtemp(join(tmpdir(), 'verdict-page-programs-'))
  const log = join(one!.root, 'asked')
  await writeFile(log, '')
  await writeFile(join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs'), path = process.argv.at(-1), input = path === 'graphql' ? JSON.parse(fs.readFileSync(0, 'utf8')).variables : undefined
const hold = ${JSON.stringify(`${log}.hold`)}
if (fs.existsSync(hold)) fs.writeFileSync(${JSON.stringify(`${log}.waits`)}, '')
for (let i = 0; i < 1000 && fs.existsSync(hold); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20) // 20 s at most
fs.appendFileSync(${JSON.stringify(log)}, (input ? 'kind ' + input.path + ' ' + input.at[0] : 'file ' + /contents\\/([^?]*)/.exec(path)[1] + ' ' + path.at(-1)) + '\\n')
const kinds = { 'a.css': 0o100644, 'link.css': 0o120000 }
process.stdout.write('HTTP/2.0 200 OK\\nX-Fake: 1\\n\\n' + JSON.stringify(input
  ? { data: { repository: { object: { file: kinds[input.path] ? { mode: kinds[input.path], type: 'blob' } : null } } } }
  : { type: 'file', size: 2, sha: 'd1', encoding: 'base64', content: btoa('hi') }))
`, { mode: 0o755 })
  const { PATH } = process.env
  process.env.PATH = `${bin}:${PATH}`
  try {
    const commits = { base, head }
    const read = (path: string, ref = head, page = 'p') => file({ page, github, commits, ref, path })
    assert.deepEqual([await read('a.css'), await read('link.css'), await read('none.css'), await read('a.css', base)], ['hi', 'link', 'missing', 'hi'])
    await assert.rejects(read('a.css', later), /gh\.err\.invalid/)
    await assert.rejects(file({ github: { ...github, repo: 'other' }, commits, ref: head, path: 'a.css' }), /gh\.err\.invalid/)
    await ask('page.stop', { page: 'closed' })
    assert.equal(await read('a.css', head, 'closed'), 'offline')
    await show(review(later!))
    await assert.rejects(read('a.css'), /gh\.err\.invalid/)
    assert.deepEqual((await readFile(log, 'utf8')).split('\n'), ['kind a.css a', 'file a.css a', 'kind link.css a', 'kind none.css a', 'kind a.css b', 'file a.css b', ''])
    // Only the head moves on, and what the page asked for is on its way: of a file, of a library, and in the parts of a large one.
    await show(review(head!))
    await writeFile(`${log}.hold`, '')
    const late = read('a.css')
    await until(() => access(`${log}.waits`).then(() => true, () => false), 'gh waits')
    await show(review(later!))
    await rm(`${log}.hold`)
    await assert.rejects(late, /gh\.err\.invalid/)
    await show(review(head!))
    during.npm = async () => { during.npm = undefined; await show(review(later!)) }
    await assert.rejects(load('large-kit', { github, commits }), /gh\.err\.invalid/)
    await show(review(head!))
    const parts = (await load('large-kit', { github, commits }))!
    await assert.rejects(partNow(parts, 0, 'another panel'), /is gone/)
    assert.equal((await partNow(parts, 0, 'p')).next, 300_000)
    await show(review(later!))
    await assert.rejects(partNow(parts, 300_000, 'p'), /gh\.err\.invalid/)
    await assert.rejects(partNow(parts, 300_000, 'p'), /is gone/)
    // Its page is closed once many newer ones came: they did not take its place, so that ends the rest of the answer too.
    await show(review(head!))
    const old = (await load('large-kit', { github, commits, page: 'old' }))!
    for (let i = 0; i < 51; i++) await ask('page.stop', { page: `newer${i}` })
    await ask('page.stop', { page: 'old' })
    await assert.rejects(partNow(old, 0, 'p'), /is gone/)
  } finally {
    if (PATH === undefined) delete process.env.PATH
    else process.env.PATH = PATH
    await rm(bin, { recursive: true, force: true })
  }
}))
