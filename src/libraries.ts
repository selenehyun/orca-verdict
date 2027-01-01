// The libraries of an HTML page under review (editor/page.tsx). The page is the pull request's, so nothing it says is trusted: its addresses
// only name a package, a version and a file, checked here. What is asked is made from those names, of the npm registry, and the file is taken out
// of a package that has the integrity value the registry gives for it. A module that a CDN makes of a package (esm.sh) is no file of it: the package
// is checked, and the CDN is trusted with the rest. Any other address waits for the person. Nothing of a package is run or written out by its name.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzip } from 'node:zlib'
import { outside, siteAt, sitesOf } from './outside'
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

export type Wanted = {
  name: string; /** '' for none: the newest. */ spec: string; /** In the package; none: the one it names for `by`. */ file?: string; by?: 'jsdelivr' | 'unpkg'
  /** This version of those that fit `spec`. */
  version?: string
  /** The CDN makes it: its address with this version. */
  cdn?: (version: string) => string
  /** It is of a CDN with its own names (cdnjs): a version or file that npm has not may be there. */
  own?: true
}
/** What an address means: a package, its version and file, by jsDelivr, unpkg, esm.sh, cdnjs or jQuery; `trusted`: a part of esm.sh itself. Any other
 *  is of a `site`, or can't be asked for. */
export function libraryAt(address: string): Wanted | 'tailwind' | 'trusted' | { not: NotLoaded } {
  const site = siteAt(address)
  if (!(site instanceof URL)) return site
  const { host, search } = site
  const no = { not: 'site' as const }
  const pathname = site.pathname.replace(/%(?:20|3C|3E|5E|7C)/g, decodeURIComponent) // the letters of a version range that an address cannot hold
  if (host === 'cdn.tailwindcss.com') return search ? { not: 'plugins' } : /^\/(?:3(?:\.4(?:\.17)?)?)?$/.test(pathname) ? 'tailwind' : no
  let name: string | undefined, spec = '', file: string | undefined, by: Wanted['by'], cdn: Wanted['cdn'], own: true | undefined
  if (host === 'esm.sh') {
    // What has the CDN put other packages into it, or leave some out, is no build of this package: `?deps=`, `*`, `&…`, `/X-…/`, `.bundle.mjs`.
    if ((search && !/^\?target=\w+$/.test(search)) || /&|\/X-[^/]*\/|\.bundle\b/.test(pathname)) return no
    if (/^\/(?:v\d+\/)?node\/\w+\.mjs$/.test(pathname)) return 'trusted'
    const m = /^(\/(?:v\d+\/|stable\/)?)((?:@[^/@]+\/)?[^/@]+)(?:@([^/]+))?(\/.*)?$/.exec(pathname)
    if (m && !['gh', 'jsr', 'pr'].includes(m[2]!)) [name, spec] = [m[2], m[3] ?? '']
    // For this browser, not for one it does not know.
    if (m) cdn = (v) => `https://esm.sh${m[1]}${m[2]}@${v}${m[4] ?? ''}${search || (/\/es(?:\d{4}|next)\//.test(m[4] ?? '') ? '' : '?target=es2022')}`
  } else if (host === 'cdn.jsdelivr.net' || host === 'unpkg.com') {
    by = host === 'unpkg.com' ? 'unpkg' : 'jsdelivr'
    const from = by === 'unpkg' ? '/' : '/npm/'
    const m = pathname.startsWith(from) ? /^((?:@[^/@]+\/)?[^/@]+)(?:@([^/]+))?(?:\/(.*))?$/.exec(pathname.slice(from.length)) : null
    if (m) [name, spec, file] = [m[1], m[2] ?? '', m[3] || undefined]
    const made = by === 'unpkg' ? search === '?module' : !search && pathname.endsWith('/+esm')
    if (made && m) cdn = (v) => `https://${host}${from}${m[1]}@${v}${m[3] === undefined ? '' : `/${m[3]}`}${search}`
    if (search && !made) return no // `?conditions=…`: the CDN chooses by it, the package can't
  } else if (host === 'cdnjs.cloudflare.com') {
    const m = /^\/ajax\/libs\/([^/]+)\/([^/]+)\/(.+)$/.exec(pathname)
    if (m && Object.hasOwn(CDNJS, m[1]!)) [name, spec, file, own] = [CDNJS[m[1]!]![0], m[2]!, CDNJS[m[1]!]![1] + m[3], true]
  } else if (host === 'code.jquery.com') {
    const m = /^\/jquery-(\d+\.\d+\.\d+)((?:\.slim)?(?:\.min)?\.js)$/.exec(pathname)
    if (m) [name, spec, file] = ['jquery', m[1]!, `dist/jquery${m[2]}`]
  }
  if (!name || name.length > 214 || !NAME.test(name) || /[%\\]/.test(cdn ? spec : pathname) || (!cdn && file !== undefined && !file.split('/').every((x) => /^[\w@.+~-]+$/.test(x) && !/^\.+$/.test(x)))) return no
  return { name, spec, ...(cdn ? { cdn } : { ...(file === undefined ? {} : { file }), ...(by ? { by } : {}), ...(own ? { own } : {}) }) }
}

const numbers = (v: string) => v.split('.').map(Number)
const compare = (a: number[], b: number[]) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!
/** Whether a finished version is in a range as npm writes them: `18`, `^18.2.0`, `~1.2`, `>=16 <19`, `1.2 - 3`, `17 || 18`; '', `*` and `latest` take any. */
function fits(spec: string, version: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false
  const now = numbers(version)
  return spec === 'latest' || spec.split('||').some((range) => range.trim().replace(/^(\S+)\s+-\s+(\S+)$/, '>=$1 <=$2').replace(/([<>=~^])\s+/g, '$1').split(/\s+/).every((part) => {
    const m = /^(|[<>]=?|[=~^])v?(\d+|[x*]|)(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:-[\w.-]+)?$/i.exec(part)
    if (!m) return false
    const want = m.slice(2).filter((x) => /^\d+$/.test(x ?? '')).map(Number)
    if (!want.length) return true
    // What it says ends before `end`: the version with its last number that must stay the same one higher.
    const first = want.findIndex((n) => n > 0)
    const last = m[1] === '^' && first >= 0 ? first : m[1] === '~' ? Math.min(1, want.length - 1) : want.length - 1
    const start = [want[0]!, want[1] ?? 0, want[2] ?? 0]
    const end = [0, 1, 2].map((i) => i < last ? want[i]! : i === last ? want[i]! + 1 : 0)
    const from = compare(now, start) >= 0, before = compare(now, end) < 0
    return m[1] === '>=' ? from : m[1] === '>' ? !before : m[1] === '<' ? !from : m[1] === '<=' ? before : from && before
  }))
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

/** A lock entry for the exact installation path. Aliases and workspace links do not establish a version. */
export function lockedPackageVersion(text: string, directory: string, name: string): string | undefined {
  if (!NAME.test(name)) return
  try {
    const entry = JSON.parse(text)?.packages?.[directory]
    if (!entry?.link && (!entry?.name || entry.name === name) && typeof entry?.version === 'string' && EXACT.test(entry.version)) return entry.version
  } catch {
    // An unreadable lock file does not establish a version.
  }
}

/** Yarn records descriptors by range. Only a unique published version establishes a version without an importer path. */
export function uniqueYarnPackageVersion(text: string, name: string): string | undefined {
  if (!namesInLock(text).has(name)) return
  const versions = new Set([...text.matchAll(/^ {2}resolution: "(@?[^@"]+)@npm:([^":]+)"$/gm)]
    .flatMap((entry) => entry[1] === name && EXACT.test(entry[2]!) ? [entry[2]!] : []))
  return versions.size === 1 ? versions.values().next().value : undefined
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
export function fileIn(tar: Uint8Array, files: string[]): { path: string; body: Uint8Array } | undefined {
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
  const path = files.find((f) => found.has(f))
  return path === undefined ? undefined : { path, body: found.get(path)! }
}

type About = { 'dist-tags'?: Record<string, string>; versions?: Record<string, { dist?: { integrity?: string } }>; time?: Record<string, string> }
/** The part of it that counts: a large package has megabytes. */
const brief = (x: About) => ({ latest: x['dist-tags']?.latest ?? '', time: x.time ?? {}, versions: Object.fromEntries(Object.entries(x.versions ?? {}).map(([v, y]) => [v, y.dist?.integrity ?? ''])) })
type Within = { address: string; version?: string }
type Pick = { version: string; integrity: string }
/** Who lets a package load that is new or little used. */
export type Trust = { /** The base branch names it. */ named(name: string): Promise<boolean>; /** The person let it: `kit@1.0.0`. */ allowed(id: string): Promise<boolean> }
class Not extends Error {
  not: NotLoaded
  ask?: true
  constructor(not: NotLoaded, ask?: true) { super(not); this.not = not; this.ask = ask }
}

export class DownloadRefusal extends Error {
  constructor(readonly reason: 'large' | 'status', readonly status?: number) { super(reason === 'large' ? 'Download exceeds size limit' : `HTTP ${status}`) }
}

export async function downloadBytes(url: string, limit: number, signal: AbortSignal, get: (url: string, init: RequestInit) => Promise<Response>) {
  const response = await get(url, { redirect: 'error', credentials: 'omit', signal })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    if (response.status >= 500 || response.status === 429) throw new Error(`HTTP ${response.status}`)
    throw new DownloadRefusal('status', response.status)
  }
  const parts: Uint8Array[] = []
  let size = 0
  for await (const bytes of response.body) {
    if ((size += bytes.length) > limit) throw new DownloadRefusal('large')
    parts.push(bytes)
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const part of parts) { bytes.set(part, at); at += part.length }
  return bytes
}

/** `dir`: where checked packages are kept, by their integrity value. */
export function libraries(dir: string, log: (text: string) => void, get: (url: string, init: RequestInit) => Promise<Response> = fetch, from: typeof outside = outside) {
  /** Asked after each wait, before something is written: a closed page (`stop`) writes nothing more. */
  const still = (stop?: AbortSignal) => { if (stop?.aborted) throw new Not('offline') }
  /** The answer's bytes; undefined: there is none by that name. Throws `offline` when the server could not be asked, or the page that asked is closed (`stop`). */
  async function ask(url: string, most: number, stop?: AbortSignal): Promise<Uint8Array | undefined> {
    try {
      return await downloadBytes(url, most, AbortSignal.any([AbortSignal.timeout(WAIT_MS), ...(stop ? [stop] : [])]), get)
    } catch (e) {
      if (e instanceof DownloadRefusal && e.status === 404) return
      if (e instanceof DownloadRefusal && e.reason === 'large') throw new Not('large')
      if (!stop?.aborted) log(`library ${url}: ${(e as Error).message}`)
      throw new Not('offline')
    }
  }
  const answers = new Map<string, { at: number; stop?: AbortSignal; said: Promise<any> }>()
  function json<T, U>(url: string, part: (x: T) => U, stop?: AbortSignal): Promise<U | undefined> {
    const was = answers.get(url)
    if (was && Date.now() - was.at < FRESH_MS) return was.said.catch((e) => {
      if (was.stop?.aborted && !stop?.aborted) return json(url, part, stop) // only the page that asked first was closed
      throw e
    })
    const said = ask(url, MOST.about, stop).then((bytes) => bytes && part(JSON.parse(new TextDecoder().decode(bytes))))
    const mine = { at: Date.now(), stop, said }
    answers.set(url, mine)
    said.catch(() => answers.get(url) === mine && answers.delete(url))
    if (answers.size > 200) answers.delete(answers.keys().next().value!)
    return said
  }

  const sum = (kind: 'sha256' | 'sha512', bytes: Uint8Array | string, as: 'hex' | 'base64' = 'hex') => createHash(kind).update(bytes).digest(as)
  /** From this computer when it still is what was checked, else asked for, checked and kept. */
  async function checked(file: string, url: string, right: (bytes: Uint8Array) => boolean, most: number, stop?: AbortSignal): Promise<Uint8Array> {
    const path = join(dir, file)
    const had = await stat(path).then(({ size }) => size <= most ? readFile(path) : undefined).catch(() => undefined)
    if (had && right(had)) {
      still(stop)
      const now = new Date()
      await utimes(path, now, now).catch(() => {})
      return had
    }
    const bytes = await ask(url, most, stop)
    if (!bytes) throw new Not('version')
    if (!right(bytes)) throw new Not('integrity')
    await keep(path, bytes, stop).catch((e: Error) => { if (!(e instanceof Not)) log(`library not kept: ${e.message}`) })
    still(stop)
    return bytes
  }
  async function keep(path: string, bytes: Uint8Array | string, stop?: AbortSignal) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    still(stop)
    const tmp = `${path}.${crypto.randomUUID()}.tmp`
    await writeFile(tmp, bytes, { flag: 'wx', mode: 0o600 }).then(() => (still(stop), rename(tmp, path))).catch(async (e: unknown) => {
      await rm(tmp, { force: true })
      throw e
    })
    const all = await Promise.all((await readdir(dir)).filter((name) => !name.endsWith('.tmp')).map(async (name) => ({ path: join(dir, name), ...(await stat(join(dir, name)).then(({ size, mtimeMs }) => ({ size, mtimeMs }), () => ({ size: 0, mtimeMs: 0 }))) })))
    let size = 0
    for (const x of all.sort((a, b) => b.mtimeMs - a.mtimeMs)) if ((size += x.size) > MOST.kept) await rm(x.path, { force: true })
  }

  /** The version that runs, as npm has it now. */
  async function pick({ name, spec, by, version: one = EXACT.test(spec) ? spec : undefined }: Wanted, trust: Trust, stop?: AbortSignal): Promise<Pick> {
    const about = await json(`https://registry.npmjs.org/${name.replace('/', '%2f')}`, brief, stop)
    if (!about && by) throw new Not('site') // it only looks like a package; a version that npm has no more is no reason to trust the CDN
    const { versions, time, latest } = about ?? brief({})
    const old = (v: string) => Date.parse(time[v] ?? '') <= Date.now() - DAYS * 24 * 3600_000
    let version: string | undefined
    if (one) version = Object.hasOwn(versions, one) ? one : undefined
    else {
      const newest = fits(spec, latest) ? numbers(latest) : undefined // as npm does: no newer one than it names itself
      const all = Object.keys(versions).filter((v) => fits(spec, v) && (!newest || compare(numbers(v), newest) <= 0)).sort((a, b) => compare(numbers(b), numbers(a)))
      version = all.find(old) ?? all[0]
    }
    if (!version) throw new Not('version')
    const integrity = versions[version]!
    if (!/^sha512-[A-Za-z\d+/]{86}==$/.test(integrity)) throw new Not('integrity')
    if (await trust.named(name) || await trust.allowed(`${name}@${version}`)) return { version, integrity }
    if (!old(version)) throw Object.assign(new Not('new', true), { version })
    const week = await json(`https://api.npmjs.org/downloads/point/last-week/${name}`, (x: { downloads?: number }) => x.downloads, stop)
    if (!((week ?? 0) >= DOWNLOADS)) throw Object.assign(new Not('little', true), { version })
    return { version, integrity }
  }

  async function tailwind(stop?: AbortSignal): Promise<PageFile> {
    const { name, version, url, sha256 } = TAILWIND
    const bytes = await checked(`${sha256}.js`, url, (b) => sum('sha256', b) === sha256, MOST.file, stop)
    return { name, version, data: base64(bytes) }
  }
  /** The package unpacked last, while others wait: what waits is often another file of it. */
  let open: { integrity: string; tar: Uint8Array } | undefined
  async function read(want: Wanted, trust: Trust, stop?: AbortSignal): Promise<PageFile> {
    const { name, spec, file: named, by, cdn } = want
    const saved = join(dir, `${sum('sha256', `${name}@${spec}`)}.json`)
    let version: string | undefined
    try {
      const got = await pick(want, trust, stop).catch(async (e: unknown) => {
        const was = e instanceof Not && e.not === 'offline' ? (JSON.parse(await readFile(saved, 'utf8').catch(() => 'null')) as Pick | null) : null
        // That it was widely used then says nothing of now.
        if (!was || (want.version && was.version !== want.version) || !(await trust.named(name) || await trust.allowed(`${name}@${was.version}`))) throw e
        return was
      })
      version = got.version
      if (cdn) {
        const file = await made(cdn(version), stop)
        await keep(saved, JSON.stringify(got), stop).catch(() => {})
        return { name, version, ...file }
      }
      if (open?.integrity !== got.integrity) {
        open = undefined
        const packed = await checked(`${sum('sha256', got.integrity)}.tgz`, `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`, (b) => `sha512-${sum('sha512', b, 'base64')}` === got.integrity, MOST.packed, stop)
        open = { integrity: got.integrity, tar: await new Promise<Uint8Array>((ok, no) => gunzip(packed, { maxOutputLength: MOST.unpacked }, (e, out) => e ? no(new Not('large')) : ok(out))) }
      }
      const { tar } = open
      const file = fileIn(tar, named === undefined ? mainOf(tar, by) : [named])
      if (!file) throw new Not('missing')
      if (file.body.length > MOST.file) throw new Not('large')
      await keep(saved, JSON.stringify(got), stop).catch(() => {})
      return { name, version, data: base64(file.body), ...(by ? { at: `https://${by === 'unpkg' ? 'unpkg.com' : 'cdn.jsdelivr.net/npm'}/${name}@${version}/${file.path}` } : {}) }
    } catch (e) {
      if (!(e instanceof Not)) log(`library ${name}@${spec}: ${(e as Error).message}`)
      version ??= (e as { version?: string }).version
      return { name, ...(version ? { version } : {}), not: e instanceof Not ? e.not : 'offline', ...(e instanceof Not && e.ask ? { ask: true } : {}) }
    }
  }
  /** A module as a CDN made it. The address has an exact version, so what was read before still is what it was then: nothing says what is right. */
  async function made(address: string, stop?: AbortSignal): Promise<PageFile> {
    const path = join(dir, `${sum('sha256', address)}.module`)
    const had = await readFile(path, 'utf8').then((text) => JSON.parse(text) as PageFile, () => undefined)
    if (had) return had
    const { bytes, ...file } = await from(address, { sites: [new URL(address).host], stop }, log)
    if (!bytes) throw new Not(file.not === 'site' ? 'integrity' : file.not ?? 'offline') // it speaks for itself alone
    const got = { ...file, data: base64(bytes) }
    await keep(path, JSON.stringify(got), stop).catch((e: Error) => { if (!(e instanceof Not)) log(`module not kept: ${e.message}`) })
    return got
  }
  /** One at a time: a package is held whole while its file is looked for. What waits for a closed page is not started. */
  let last: Promise<unknown> = Promise.resolve()
  let waiting = 0
  async function library(address: string, trust: Trust, stop?: AbortSignal, within?: Within): Promise<PageFile> {
    const want = libraryAt(address)
    if (typeof want === 'object' && 'not' in want) return want
    if (within !== undefined) {
      const own = libraryAt(within.address)
      if (typeof want !== 'object' || typeof own !== 'object' || 'not' in own || own.name !== want.name || own.spec !== want.spec || !EXACT.test(within.version ?? '')) return { not: 'sheet' }
      want.version = within.version
    }
    if (want === 'trusted') return made(address, stop).catch((e: unknown) => ({ not: e instanceof Not ? e.not : 'offline' }))
    if (typeof want === 'object' && want.cdn) return read(want, trust, stop) // no package is unpacked
    waiting++
    const next = last.then((): PageFile | Promise<PageFile> => {
      if (stop?.aborted) return { not: 'offline' }
      return want === 'tailwind'
        ? tailwind(stop).catch((e: unknown) => ({ name: TAILWIND.name, version: TAILWIND.version, not: e instanceof Not ? e.not : 'offline' as const }))
        : read(want, trust, stop)
    }).finally(() => { if (!--waiting) open = undefined })
    last = next.catch(() => {})
    const got = await next
    return want !== 'tailwind' && want.own && (got.not === 'version' || got.not === 'missing') ? { not: 'site' } : got
  }
  /** `sites`: the person let this address load where it can't be checked, from these hosts. `within`: the style sheet from outside that names it, and
   *  the version of its package that was read. Of npm only files of that one may come with it. */
  return async (address: string, trust: Trust, stop?: AbortSignal, { sites, within }: { sites?: string[]; within?: Within } = {}): Promise<PageFile> => {
    const got = await library(address, trust, stop, within)
    if (got.not !== 'site') return got
    const own = sitesOf(new URL(address).host)
    if (!Array.isArray(sites) || !sites.includes(own[0]!)) return { name: own.join(', '), not: 'site', ask: true }
    const { bytes, ...file } = await from(address, { sites, stop }, log)
    // Sent on to a site the person did not let: that one waits for them, by its own address.
    if (file.not === 'site') return { ...file, name: sitesOf(new URL(file.at!).host).join(', '), ask: true }
    return { name: [...new Set([...own, new URL(file.at ?? address).host])].join(', '), ...file, ...(bytes ? { data: base64(bytes) } : {}) }
  }
}
/** The file a package names for a page that names none. */
function mainOf(tar: Uint8Array, by: Wanted['by']): string[] {
  const text = fileIn(tar, ['package.json'])?.body
  const json = text ? (JSON.parse(new TextDecoder().decode(text)) as Record<string, unknown>) : {}
  const main = [json[by!], json.browser, json.main].find((x) => typeof x === 'string') ?? 'index.js'
  const file = String(main).replace(/^\.?\//, '')
  return [file, `${file}.js`, `${file}/index.js`]
}
export const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
