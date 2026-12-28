// The libraries of an HTML page under review (editor/page.tsx). The page is the pull request's, so nothing it says is trusted: its addresses
// only name a package, a version and a file, checked here. What is asked is made from those names, always of the npm registry, and the file
// is taken out of a package that has the integrity value the registry gives for it. Nothing of a package is run or written out by its name.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzip } from 'node:zlib'
import type { NotLoaded, PageFile } from './protocol'

/** Loads by itself, unless the base branch names it or the person let this version: this widely used, and this long on npm. */
const DOWNLOADS = 50_000
const DAYS = 7
const MB = 1024 * 1024
/** What npm says of a package (all its versions), the package, all its files together, the file, and what is kept on this computer. */
const MOST = { about: 64 * MB, packed: 32 * MB, unpacked: 128 * MB, file: 10 * MB, kept: 256 * MB }
const WAIT_MS = 20_000
/** What npm said of a package counts this long: both sides of a page, or a second press, ask once. */
const FRESH_MS = 10 * 60_000

/** Tailwind 3 has no build for the browser on npm. Its page script is this one file: an address of it only says that it is meant. */
const TAILWIND = { name: 'tailwindcss', version: '3.4.17', url: 'https://cdn.tailwindcss.com/3.4.17', sha256: '176e894661aa9cdc9a5cba6c720044cbbf7b8bd80d1c9a142a7c24b1b6c50d15' }

const NAME = /^(?:@[a-z\d~-][a-z\d._~-]*\/)?[a-z\d~-][a-z\d._~-]*$/
const EXACT = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/
/** Libraries of cdnjs whose files are those of an npm package, and the folder they are in there: compared byte by byte. cdnjs has its own names,
 *  so any other says nothing about npm. */
const CDNJS: Record<string, [name: string, folder: string]> = {
  'Chart.js': ['chart.js', 'dist/'], 'alpinejs': ['alpinejs', 'dist/'], 'animate.css': ['animate.css', ''], 'axios': ['axios', 'dist/'], 'babel-standalone': ['@babel/standalone', ''],
  'bootstrap': ['bootstrap', 'dist/'], 'd3': ['d3', 'dist/'], 'dayjs': ['dayjs', ''], 'echarts': ['echarts', 'dist/'], 'font-awesome': ['@fortawesome/fontawesome-free', ''],
  'gsap': ['gsap', 'dist/'], 'htmx': ['htmx.org', 'dist/'], 'jquery': ['jquery', 'dist/'], 'lodash.js': ['lodash', ''], 'moment.js': ['moment', ''],
  'react': ['react', ''], 'react-dom': ['react-dom', ''], 'three.js': ['three', 'build/'], 'vue': ['vue', 'dist/']
}

export type Wanted = { name: string; /** '' for none: the newest. */ spec: string; /** In the package; none: the one it names for `by`. */ file?: string; by?: 'jsdelivr' | 'unpkg'; /** This version of those that fit `spec`. */ version?: string }
/** The package, version and file an address of jsDelivr, unpkg, cdnjs or jQuery means, or why it means none. */
export function libraryAt(address: string): Wanted | 'tailwind' | { not: NotLoaded } {
  const no = { not: 'address' as const }
  if (!URL.canParse(address)) return no
  const { protocol, username, password, host, pathname: written, search } = new URL(address)
  const pathname = written.replaceAll('%5E', '^') // the one letter of a version range that an address cannot hold
  if ((protocol !== 'https:' && protocol !== 'http:') || username || password) return no
  if (host === 'cdn.tailwindcss.com') return search ? { not: 'plugins' } : /^\/(?:3(?:\.4(?:\.17)?)?)?$/.test(pathname) ? 'tailwind' : no
  if (host === 'esm.sh' || pathname.endsWith('/+esm') || search === '?module') return { not: 'module' }
  if (search || /[%\\]/.test(pathname)) return no
  let name: string | undefined, spec = '', file: string | undefined, by: Wanted['by']
  if (host === 'cdn.jsdelivr.net' || host === 'unpkg.com') {
    by = host === 'unpkg.com' ? 'unpkg' : 'jsdelivr'
    const m = /^((?:@[^/@]+\/)?[^/@]+)(?:@([^/]+))?(?:\/(.*))?$/.exec(pathname.slice(by === 'unpkg' ? '/'.length : pathname.startsWith('/npm/') ? '/npm/'.length : pathname.length))
    if (m) [name, spec, file] = [m[1], m[2] ?? '', m[3] || undefined]
  } else if (host === 'cdnjs.cloudflare.com') {
    const m = /^\/ajax\/libs\/([^/]+)\/([^/]+)\/(.+)$/.exec(pathname)
    if (m && Object.hasOwn(CDNJS, m[1]!)) [name, spec, file] = [CDNJS[m[1]!]![0], m[2]!, CDNJS[m[1]!]![1] + m[3]]
  } else if (host === 'code.jquery.com') {
    const m = /^\/jquery-(\d+\.\d+\.\d+)((?:\.slim)?(?:\.min)?\.js)$/.exec(pathname)
    if (m) [name, spec, file] = ['jquery', m[1]!, `dist/jquery${m[2]}`]
  }
  if (!name || name.length > 214 || !NAME.test(name) || (file !== undefined && !file.split('/').every((x) => /^[\w@.+~-]+$/.test(x) && !/^\.+$/.test(x)))) return no
  return { name, spec, ...(file === undefined ? {} : { file }), ...(by ? { by } : {}) }
}

const numbers = (v: string) => v.split('.').map(Number)
const compare = (a: number[], b: number[]) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!
/** Whether a finished version fits `18`, `18.2`, `^18.2.0`, `~1.2`; '', `*` and `latest` take any. */
export function fits(spec: string, version: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false
  if (['', '*', 'latest'].includes(spec)) return true
  const m = /^([~^]?)(\d+)(?:\.(\d+)(?:\.(\d+))?)?(?:\.[x*])*$/.exec(spec)
  if (!m) return false
  const want = m.slice(2).filter((x) => x !== undefined).map(Number)
  const now = numbers(version)
  const first = want.findIndex((n) => n > 0)
  const same = m[1] === '^' ? (first < 0 ? want.length : first + 1) : m[1] === '~' ? Math.min(2, want.length) : want.length
  return want.slice(0, same).every((n, i) => now[i] === n) && compare(now, [want[0]!, want[1] ?? 0, want[2] ?? 0]) >= 0
}

/** The npm packages a lock file names: npm's, Yarn's, pnpm's and Bun's. One that comes from somewhere else (a folder, git, a company's own
 *  registry) is not the package npm has under that name. */
function namesInLock(text: string): Set<string> {
  const from = [
    /\bresolved"?:? ?"https:\/\/registry\.(?:npmjs\.org|yarnpkg\.com)\/((?:@[^/"]+?(?:\/|%2f))?[^/"]+)\/-\//gi, // npm, Yarn 1
    /^ {2}resolution: "(@?[^@"]+)@npm:[^":]+"$/gm, // Yarn: another registry adds `::__archiveUrl=`
    /^ {2}'?\/?(@?[^@/\s']+(?:\/[^@/\s']+)?)[@/]\d[^\n]*:\n +resolution: \{integrity: [^,}]+\}$/gm, // pnpm: another one adds `tarball:`
    /\["(@?[^@"]+)@\d[^"]*", "",/g // Bun: another one is the second value
  ]
  return new Set(from.flatMap((one) => [...text.matchAll(one)].map((m) => m[1]!.replace(/%2f/i, '/'))))
}
/** The same for a package.json, where there is no lock file. */
function namesInPackage(text: string): Set<string> {
  const names = new Set<string>()
  const json = JSON.parse(text) as Record<string, unknown> | null
  for (const part of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'])
    for (const [name, range] of Object.entries((json?.[part] ?? {}) as Record<string, unknown>)) {
      const [, alias] = /^npm:(@?[^@]+)/.exec(String(range)) ?? []
      if (alias) names.add(alias)
      else if (/^[\d^~<>=*x\s.|-]/.test(String(range)) || range === 'latest') names.add(name)
    }
  return names
}

/** The npm packages a commit names; `read`: a file of it, null for none.
 *  shortcut: the files at the top of the repository only. A package.json in a folder of its own counts once people ask for it. */
export async function namesOf(read: (path: string) => Promise<string | null>): Promise<Set<string>> {
  const locks = (await Promise.all(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock'].map(read))).filter((x) => x !== null)
  if (locks.length) return new Set(locks.flatMap((text) => [...namesInLock(text)]))
  try {
    return namesInPackage((await read('package.json')) ?? '{}')
  } catch {
    return new Set() // no JSON
  }
}

/** One file of a package as npm packs it, in one folder: the last one with that name. A link is never followed. */
export function fileIn(tar: Uint8Array, files: string[]): Uint8Array | undefined {
  const found = new Map<string, Uint8Array>()
  const text = (from: number, to: number) => new TextDecoder().decode(tar.subarray(from, to)).split('\0')[0]!
  let long: string | undefined, root: string | undefined
  for (let at = 0; at + 512 <= tar.length && tar[at]; ) {
    const size = parseInt(text(at + 124, at + 136).trim(), 8)
    const type = String.fromCharCode(tar[at + 156]!)
    const body = at + 512
    if (!(size >= 0) || body + size > tar.length) return undefined
    if (type === 'x' || type === 'L') {
      const said = new TextDecoder().decode(tar.subarray(body, body + size))
      long = type === 'L' ? said.split('\0')[0] : /(?:^|\n)\d+ path=([^\n]*)\n/.exec(said)?.[1]
    } else if (type !== 'g') {
      const before = text(at + 257, at + 262) === 'ustar' ? text(at + 345, at + 500) : ''
      const [folder, ...rest] = (long ?? (before ? `${before}/` : '') + text(at, at + 100)).split('/')
      if (!folder || folder !== (root ??= folder)) return undefined
      const name = rest.join('/')
      long = undefined
      if (files.includes(name)) type === '0' || type === '\0' ? found.set(name, tar.subarray(body, body + size)) : found.delete(name)
    }
    at = body + Math.ceil(size / 512) * 512
  }
  return files.map((f) => found.get(f)).find(Boolean)
}

type About = { 'dist-tags'?: Record<string, string>; versions?: Record<string, { dist?: { integrity?: string } }>; time?: Record<string, string> }
type Pick = { version: string; integrity: string }
/** Who lets a package load that is new or little used. */
export type Trust = { /** The base branch names it. */ named(name: string): Promise<boolean>; /** The person let it: `kit@1.0.0`. */ allowed(id: string): Promise<boolean> }
class Not extends Error {
  not: NotLoaded
  ask?: true
  constructor(not: NotLoaded, ask?: true) { super(not); this.not = not; this.ask = ask }
}

/** `dir`: where checked packages are kept, by their integrity value. */
export function libraries(dir: string, log: (text: string) => void, get: (url: string, init: RequestInit) => Promise<Response> = fetch) {
  /** Of the request that is served now: it ends when the page that asked is closed. */
  let stop: AbortSignal | undefined
  /** Asked after each wait, before something is written: a closed page writes nothing more. */
  const still = () => { if (stop?.aborted) throw new Not('offline') }
  /** The answer's bytes; undefined: there is none by that name. Throws `offline` when the server could not be asked. */
  async function ask(url: string, most: number): Promise<Uint8Array | undefined> {
    let r: Response
    const parts: Uint8Array[] = []
    let size = 0
    try {
      r = await get(url, { redirect: 'error', credentials: 'omit', signal: AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(stop ? [stop] : [])]) })
      if (r.status === 404) return void (await r.body?.cancel())
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`)
      for await (const part of r.body) {
        if ((size += part.length) > most) throw new Not('large') // leaving the loop ends the download
        parts.push(part)
      }
    } catch (e) {
      if (e instanceof Not) throw e
      if (!stop?.aborted) log(`library ${url}: ${(e as Error).message}`)
      throw new Not('offline')
    }
    const all = new Uint8Array(size)
    let at = 0
    for (const part of parts) (all.set(part, at), (at += part.length))
    return all
  }
  const answers = new Map<string, { at: number; said: Promise<any> }>()
  const json = <T>(url: string): Promise<T | undefined> => {
    const was = answers.get(url)
    if (was && Date.now() - was.at < FRESH_MS) return was.said
    const said = ask(url, MOST.about).then((bytes) => bytes && JSON.parse(new TextDecoder().decode(bytes)))
    answers.set(url, { at: Date.now(), said })
    said.catch(() => answers.delete(url))
    if (answers.size > 10) answers.delete(answers.keys().next().value!)
    return said
  }

  const sum = (kind: 'sha256' | 'sha512', bytes: Uint8Array | string, as: 'hex' | 'base64' = 'hex') => createHash(kind).update(bytes).digest(as)
  /** From this computer when it still is what was checked, else asked for, checked and kept. */
  async function checked(file: string, url: string, right: (bytes: Uint8Array) => boolean, most: number): Promise<Uint8Array> {
    const path = join(dir, file)
    const had = await stat(path).then(({ size }) => size <= most ? readFile(path) : undefined).catch(() => undefined)
    if (had && right(had)) {
      still()
      const now = new Date()
      await utimes(path, now, now).catch(() => {})
      return had
    }
    const bytes = await ask(url, most)
    if (!bytes) throw new Not('version')
    if (!right(bytes)) throw new Not('integrity')
    await keep(path, bytes).catch((e: Error) => { if (!(e instanceof Not)) log(`library not kept: ${e.message}`) })
    still()
    return bytes
  }
  async function keep(path: string, bytes: Uint8Array | string) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    still()
    const tmp = `${path}.${crypto.randomUUID()}.tmp`
    await writeFile(tmp, bytes, { flag: 'wx', mode: 0o600 }).then(() => (still(), rename(tmp, path))).catch(async (e: unknown) => {
      await rm(tmp, { force: true })
      throw e
    })
    const all = await Promise.all((await readdir(dir)).filter((name) => !name.endsWith('.tmp')).map(async (name) => ({ path: join(dir, name), ...(await stat(join(dir, name)).then(({ size, mtimeMs }) => ({ size, mtimeMs }), () => ({ size: 0, mtimeMs: 0 }))) })))
    let size = 0
    for (const x of all.sort((a, b) => b.mtimeMs - a.mtimeMs)) if ((size += x.size) > MOST.kept) await rm(x.path, { force: true })
  }

  /** The version that runs, as npm has it now. */
  async function pick({ name, spec, version: one = EXACT.test(spec) ? spec : undefined }: Wanted, trust: Trust): Promise<Pick> {
    const about = await json<About>(`https://registry.npmjs.org/${name.replace('/', '%2f')}`)
    const { versions = {}, time = {}, 'dist-tags': tags } = about ?? {}
    const old = (v: string) => Date.parse(time[v] ?? '') <= Date.now() - DAYS * 24 * 3600_000
    let version: string | undefined
    if (one) version = Object.hasOwn(versions, one) ? one : undefined
    else {
      const newest = ['', '*', 'latest'].includes(spec) && /^\d+\.\d+\.\d+$/.test(tags?.latest ?? '') ? numbers(tags!.latest!) : undefined
      const all = Object.keys(versions).filter((v) => fits(spec, v) && (!newest || compare(numbers(v), newest) <= 0)).sort((a, b) => compare(numbers(b), numbers(a)))
      version = all.find(old) ?? all[0]
    }
    if (!version) throw new Not('version')
    const integrity = versions[version]!.dist?.integrity ?? ''
    if (!/^sha512-[A-Za-z\d+/]{86}==$/.test(integrity)) throw new Not('integrity')
    if (await trust.named(name) || await trust.allowed(`${name}@${version}`)) return { version, integrity }
    if (!old(version)) throw Object.assign(new Not('new', true), { version })
    const week = await json<{ downloads?: number }>(`https://api.npmjs.org/downloads/point/last-week/${name}`)
    if (!((week?.downloads ?? 0) >= DOWNLOADS)) throw Object.assign(new Not('little', true), { version })
    return { version, integrity }
  }

  async function tailwind(): Promise<PageFile> {
    const { name, version, url, sha256 } = TAILWIND
    const bytes = await checked(`${sha256}.js`, url, (b) => sum('sha256', b) === sha256, MOST.file)
    return { name, version, data: base64(bytes) }
  }
  /** The package unpacked last, while others wait: what waits is often another file of it. */
  let open: { integrity: string; tar: Uint8Array } | undefined
  async function read(want: Wanted, trust: Trust): Promise<PageFile> {
    const { name, spec, file: named, by } = want
    const saved = join(dir, `${sum('sha256', `${name}@${spec}`)}.json`)
    let version: string | undefined
    try {
      const got = await pick(want, trust).catch(async (e: unknown) => {
        const was = e instanceof Not && e.not === 'offline' ? (JSON.parse(await readFile(saved, 'utf8').catch(() => 'null')) as Pick | null) : null
        // That it was widely used then says nothing of now.
        if (!was || (want.version && was.version !== want.version) || !(await trust.named(name) || await trust.allowed(`${name}@${was.version}`))) throw e
        return was
      })
      version = got.version
      if (open?.integrity !== got.integrity) {
        open = undefined
        const packed = await checked(`${sum('sha256', got.integrity)}.tgz`, `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`, (b) => `sha512-${sum('sha512', b, 'base64')}` === got.integrity, MOST.packed)
        open = { integrity: got.integrity, tar: await new Promise<Uint8Array>((ok, no) => gunzip(packed, { maxOutputLength: MOST.unpacked }, (e, out) => e ? no(new Not('large')) : ok(out))) }
      }
      const { tar } = open
      const file = fileIn(tar, named === undefined ? mainOf(tar, by) : [named])
      if (!file) throw new Not('missing')
      if (file.length > MOST.file) throw new Not('large')
      await keep(saved, JSON.stringify(got)).catch(() => {})
      return { name, version, data: base64(file) }
    } catch (e) {
      if (!(e instanceof Not)) log(`library ${name}@${spec}: ${(e as Error).message}`)
      version ??= (e as { version?: string }).version
      return { name, ...(version ? { version } : {}), not: e instanceof Not ? e.not : 'offline', ...(e instanceof Not && e.ask ? { ask: true } : {}) }
    }
  }
  /** One at a time: a package is held whole while its file is looked for. What waits for a closed page is not started. */
  let last: Promise<unknown> = Promise.resolve()
  let waiting = 0
  /** `within`: the file from outside that names the address, and the version of its package that was read. Only files of that one may come with it. */
  return (address: string, trust: Trust, signal?: AbortSignal, within?: { address: string; version: string }): Promise<PageFile> => {
    const want = libraryAt(address)
    if (typeof want === 'object' && 'not' in want) return Promise.resolve(want)
    if (within !== undefined) {
      const own = libraryAt(within.address)
      if (typeof want !== 'object' || typeof own !== 'object' || 'not' in own || own.name !== want.name || own.spec !== want.spec || !EXACT.test(within.version)) return Promise.resolve({ not: 'sheet' })
      want.version = within.version
    }
    waiting++
    const next = last.then((): PageFile | Promise<PageFile> => {
      if (signal?.aborted) return { not: 'offline' }
      stop = signal
      return want === 'tailwind'
        ? tailwind().catch((e: unknown) => ({ name: TAILWIND.name, version: TAILWIND.version, not: e instanceof Not ? e.not : 'offline' as const }))
        : read(want, trust)
    }).finally(() => { if (!--waiting) open = undefined })
    last = next.catch(() => {})
    return next
  }
}
/** The file a package names for a page that names none. */
function mainOf(tar: Uint8Array, by: Wanted['by']): string[] {
  const text = fileIn(tar, ['package.json'])
  const json = text ? (JSON.parse(new TextDecoder().decode(text)) as Record<string, unknown>) : {}
  const main = [json[by!], json.browser, json.main].find((x) => typeof x === 'string') ?? 'index.js'
  const file = String(main).replace(/^\.?\//, '')
  return [file, `${file}.js`, `${file}/index.js`]
}
export const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
