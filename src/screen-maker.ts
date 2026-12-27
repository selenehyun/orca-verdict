// Makes before and after pictures of a change with the project's own Storybook: both commits are written to temporary folders,
// their packages installed, Storybook built and each story photographed twice, all of the project's code in the jail (jail.ts).
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { lstat, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { DATA_DIR } from './build.mjs'
import { endsGroup, execProgram, findPrograms, pathOr } from './git'
import { began, type Ended, type Jail, jailed } from './jail'
import type { MadeScreen, Making } from './protocol'

const LIMIT_MS = 20 * 60_000
const KEEP_BYTES = 200 * 1024 * 1024
const KEEP_MS = 14 * 24 * 3600_000
/** The most stories of one run. */
const STORIES = 60
const SIZE = { width: 1280, height: 800 }
const MAC = process.platform === 'darwin'

export const screensDir = (home = homedir()) => join(home, DATA_DIR, 'screens')
/** Why a run ended without pictures: `why` names its text (`make.failed.*`), `out` is what the project's tools printed last. */
export class MakeError extends Error {
  constructor(readonly why: Extract<Making, { state: 'failed' }>['why'], readonly out = '') {
    super(why)
  }
}
const run = (file: string, args: string[], o: { cwd?: string; env?: Record<string, string | undefined>; signal?: AbortSignal } = {}) => new Promise<string>((done, fail) =>
  execProgram(file, args, { cwd: '/', maxBuffer: 64 * 1024 * 1024, ...o }, (e, out, err) => (e ? fail(Object.assign(e, { out: String(err) })) : done(String(out)))))

/** A commit of the change: `files`, all its paths; `write` puts them in a folder. */
export type Side = { files: string[]; write(dir: string, signal: AbortSignal): Promise<void> }
/** From a checkout, through an index of its own: neither its files nor its index nor its branch are touched. A Git LFS file stays its pointer. */
export const fromCheckout = (top: string, sha: string) => async (dir: string, signal: AbortSignal) => {
  const o = { env: { ...process.env, GIT_INDEX_FILE: `${dir}.index` }, signal }
  const git = ['-C', top, '-c', 'filter.lfs.smudge=cat', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false']
  await run('git', [...git, 'read-tree', sha], o)
  await run('git', [...git, 'checkout-index', '-a', '-f', `--prefix=${dir}/`], o)
}
export const fromGithub = (repo: string, sha: string) => async (dir: string, signal: AbortSignal) => {
  const gh = findPrograms('gh', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'])[0]
  if (!gh) throw new Error('gh is not installed')
  await run('/bin/sh', ['-c', 'exec "$0" api "$1" > "$2"', gh, `repos/${repo}/tarball/${sha}`, `${dir}.tgz`], { signal })
  await run('tar', ['-xzf', `${dir}.tgz`, '-C', dir, '--strip-components=1'], { signal })
}

/** `path`, when it really is in `root`: a commit or a build can hold links to anywhere, and this process is not in the jail. */
const inside = (root: string, path: string) => {
  try {
    const [top, real] = [realpathSync.native(root), realpathSync.native(path)]
    return real === top || real.startsWith(`${top}/`) ? real : undefined
  } catch {
    return undefined
  }
}
const textIn = async (root: string, path: string) => {
  const real = inside(root, join(root, path))
  return real && (await lstat(real)).isFile() ? readFile(real, 'utf8') : undefined
}

const LOCKS = ['pnpm-lock.yaml', 'yarn.lock', 'package-lock.json', 'npm-shrinkwrap.json', 'bun.lock', 'bun.lockb']
const above = (dir: string): string[] => (dir ? [dir, ...above(dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '')] : [''])
const at = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)
/** The project's own package manager, without install scripts, and then the scripts alone. */
function installer(lock: string, text: string) {
  if (lock.endsWith('pnpm-lock.yaml')) return { corepack: true, install: ['corepack', 'pnpm', 'install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'], scripts: ['corepack', 'pnpm', 'rebuild', '-r'] }
  if (lock.endsWith('yarn.lock')) return /^# yarn lockfile v1$/m.test(text)
    ? { corepack: true, install: ['corepack', 'yarn', 'install', '--frozen-lockfile', '--ignore-scripts', '--non-interactive'], scripts: ['corepack', 'yarn', 'install', '--frozen-lockfile', '--force', '--non-interactive'] }
    : { corepack: true, install: ['corepack', 'yarn', 'install', '--immutable', '--mode=skip-build'], scripts: ['corepack', 'yarn', 'rebuild'] }
  if (lock.includes('bun.lock')) return
  return { install: ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], scripts: ['npm', 'rebuild'] }
}
/** Copies of the packages installed in `from`, for each folder of the commit with a package.json: clones where the disk can, never links. */
async function copyPackages(from: string, to: string, root: string, files: string[], signal: AbortSignal) {
  const dirs = files.filter((f) => /(^|\/)package\.json$/.test(f) && (!root || f.startsWith(`${root}/`))).map((f) => f.slice(0, -'/package.json'.length))
  for (const [dir, names] of [[root, ['.pnp.cjs', '.pnp.loader.mjs', '.yarn/cache', '.yarn/unplugged', '.yarn/install-state.gz']], ...[...new Set([root, ...dirs])].map((d) => [d, ['node_modules']])] as [string, string[]][]) {
    for (const name of names) {
      const [source, dest] = [join(from, dir, name), join(to, dir, name)]
      if (!existsSync(source) || existsSync(dest)) continue
      await mkdir(dirname(dest), { recursive: true }).catch(() => undefined)
      if (inside(to, dirname(dest))) await run('/bin/cp', [...(MAC ? ['-c'] : ['--reflink=auto']), '-RP', source, dest], { signal })
    }
  }
}
const installed = (dir: string) => existsSync(join(dir, 'node_modules')) || (existsSync(join(dir, '.pnp.cjs')) && existsSync(join(dir, '.yarn/cache')))

/** The Node the project asks for, when nvm has it, else the one on PATH: its folder, by its real path. */
async function nodeFor(version?: string) {
  const major = /^\s*v?(\d+)/.exec(version ?? '')?.[1]
  const nvm = join(homedir(), '.nvm', 'versions', 'node')
  const own = major && (await readdir(nvm).catch(() => [])).filter((v) => v.startsWith(`v${major}.`)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
  const node = own ? join(nvm, own, 'bin', 'node') : findPrograms('node', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'])[0]
  const real = node && (await run(node, ['-p', 'process.execPath']).catch(() => '')).trim()
  if (!real) return
  const brew = /^(\/opt\/homebrew|\/usr\/local)\/Cellar\//.exec(real)?.[1]
  return brew ? { bins: [`${brew}/bin`], reads: ['bin', 'lib', 'opt', 'Cellar', 'share', 'etc/openssl@3', 'etc/ca-certificates'].map((d) => `${brew}/${d}`) } : { bins: [dirname(real)], reads: [dirname(dirname(real))] }
}
const BROWSERS = ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium']
const browser = () => MAC
  ? ['/Applications', join(homedir(), 'Applications')].flatMap((dir) => BROWSERS.map((b) => `${dir}/${b}.app/Contents/MacOS/${b}`)).find((f) => existsSync(f))
  : ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'brave-browser', 'chromium', 'chromium-browser'].flatMap((name) => findPrograms(name, pathOr(process.env.PATH)))[0]
/** What this computer lacks for it. */
export const lacks = async () => (!browser() ? 'browser' as const : !(await nodeFor()) ? 'node' as const : undefined)

/** Starts Storybook's own program from the project's packages, wherever its package manager put them. It looks for the computer's network
 *  addresses, which the jail does not tell: here it has none. */
const BUILD = `require('node:os').networkInterfaces = () => ({}); require('node:module').syncBuiltinESMExports()
const r = require('node:module').createRequire(process.cwd() + '/'), { dirname, join } = require('node:path')
let f; try { f = r.resolve('storybook/package.json') } catch { console.error('VERDICT_NO_STORYBOOK'); process.exit(1) }
const { bin } = require(f); process.argv = [process.argv[0], 'storybook', 'build', '-o', process.env.VERDICT_OUT, '--disable-telemetry']
import(require('node:url').pathToFileURL(join(dirname(f), typeof bin === 'string' ? bin : bin.storybook)).href)`

type Story = { id: string; title: string; name: string; path: string }
/** The stories of a build that come from `wanted` (paths in the repository). */
async function storiesIn(out: string, project: string, wanted: string[]): Promise<Story[]> {
  const index = JSON.parse((await textIn(out, 'index.json')) ?? '{}') as { entries?: Record<string, { type?: string; id?: string; title?: string; name?: string; importPath?: string }> }
  return Object.values(index.entries ?? {}).flatMap(({ type, id, title, name, importPath }) => {
    const path = relative('/', join('/', project, String(importPath)))
    return type === 'story' && typeof id === 'string' && wanted.includes(path) ? [{ id: id.slice(0, 300), title: String(title).slice(0, 300), name: String(name).slice(0, 300), path }] : []
  })
}

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', wasm: 'application/wasm', mp4: 'video/mp4', txt: 'text/plain' }
/** In the page, once its story stands: the size the story asks for (Storybook's viewport; the names are its built-in ones), or `true`. */
const SETTLED = `(() => {
  const p = window.__STORYBOOK_PREVIEW__, render = p?.currentRender, b = document.body
  if (!b || !/sb-show-(main|errordisplay|nopreview)/.test(b.className) || ['preparing', 'loading', 'beforeEach', 'rendering', 'playing'].includes(render?.phase)) return
  if (document.fonts.status !== 'loaded' || [...document.images].some((i) => !i.complete)) return
  if (document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime < 5000)) return
  const v = render?.story?.parameters?.viewport, g = render?.story?.storyGlobals?.viewport, name = g?.value ?? (typeof g === 'string' ? g : undefined) ?? v?.defaultViewport
  const s = { mobile1: { width: '320px', height: '568px' }, mobile2: { width: '414px', height: '896px' }, tablet: { width: '834px', height: '1112px' }, ...Object.fromEntries(Object.entries(v?.options ?? v?.viewports ?? {}).map(([k, x]) => [k, x?.styles])) }[name]
  const size = s && [parseInt(s.width), parseInt(s.height)]
  return size?.every((n) => n > 0) ? (g?.isRotated ? size.reverse() : size) : true
})()`
/** Each story of a build, twice, in a browser of its own that reaches nothing but the build: every request of it, this computer's
 *  own addresses too, goes through the proxy here, which serves only those files. */
async function photograph(file: string, out: string, stories: Story[], work: string, o: { signal: AbortSignal; done(): void }) {
  let origin = ''
  const server = createServer((q, r) => {
    let path = ''
    try {
      const url = new URL(q.url, origin)
      path = url.origin === origin ? inside(out, join(out, decodeURIComponent(url.pathname))) ?? '' : ''
    } catch {} // not an address: refused
    void readFile(path).then((data) => r.writeHead(200, { 'content-type': TYPES[path.slice(path.lastIndexOf('.') + 1)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(data), () => r.writeHead(404).end())
  })
  server.on('connect', (_, socket) => socket.destroy())
  server.on('upgrade', (_, socket) => socket.destroy())
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address()
  origin = `http://localhost:${port}`
  const chrome = spawn(file, ['--headless=new', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update',
    `--proxy-server=http://127.0.0.1:${port}`, '--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic', '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb',
    `--user-data-dir=${work}/browser`, `--window-size=${SIZE.width},${SIZE.height}`, '--remote-debugging-pipe', 'about:blank'],
  { cwd: work, detached: true, env: { PATH: '/usr/bin:/bin', HOME: `${work}/home`, TMPDIR: `${work}/tmp`, LANG: 'en_US.UTF-8' }, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  endsGroup(chrome)
  const waits = new Map<number, { done(x: any): void; fail(e: Error): void }>()
  let gone: Error | undefined
  const end = (e: Error) => {
    gone ??= e
    for (const w of waits.values()) w.fail(gone)
  }
  chrome.on('error', end)
  const closed = new Promise<void>((done) => (chrome.on('error', () => done()), chrome.on('exit', () => {
    // What it left in its group, at once and never again: later the number could be another's.
    chrome.kill('SIGKILL')
    chrome.kill = () => false
    end(new MakeError('browser'))
    done()
  })))
  const stop = () => end(o.signal.reason as Error)
  o.signal.addEventListener('abort', stop, { once: true })
  if (o.signal.aborted) stop() // while the server started
  const [send, hear] = [chrome.stdio[3]!, chrome.stdio[4]!]
  send.on('error', () => {}) // it went: told by its exit
  hear.setEncoding('utf8')
  let text = ''
  hear.on('data', (x) => {
    const parts = (text + x.toString()).split('\0')
    text = parts.pop()!
    for (const part of parts) {
      const m = JSON.parse(part) as { id?: number; result?: unknown; error?: { message: string } }
      const w = waits.get(m.id ?? -1)
      waits.delete(m.id ?? -1)
      m.error ? w?.fail(new Error(m.error.message)) : w?.done(m.result)
    }
  })
  let n = 0
  const call = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((done, fail) => {
    if (gone) return fail(gone)
    const timer = setTimeout(() => fail(new MakeError('browser')), 30_000)
    waits.set(++n, { done: (x) => (clearTimeout(timer), done(x)), fail: (e) => (clearTimeout(timer), fail(e)) })
    send.write(`${JSON.stringify({ id: n, method, params, sessionId })}\0`)
  })
  const pictures = new Map<string, { png: Uint8Array; stable: boolean }>()
  try {
    await call('Browser.setDownloadBehavior', { behavior: 'deny' })
    for (const story of stories) {
      const takes: string[] = []
      for (let take = 0; take < 2; take++) {
        // A page of its own each time: nothing of the one before is left in it.
        const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
        const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
        const page = (method: string, params?: object) => call(method, params, sessionId)
        const sized = ([width, height]: number[]) => page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
        await sized([SIZE.width, SIZE.height])
        await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
        await page('Page.navigate', { url: `${origin}/iframe.html?viewMode=story&id=${encodeURIComponent(story.id)}` })
        const settled = async () => {
          for (const until = Date.now() + 15_000; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) {
            const { result } = await page('Runtime.evaluate', { expression: SETTLED, returnByValue: true })
            if (result?.value) return result.value as unknown
          }
        }
        const own = await settled()
        if (Array.isArray(own)) (await sized(own.slice(0, 2).map((x) => Math.min(4000, Math.max(50, Math.round(Number(x)) || SIZE.width)))), await settled())
        await new Promise((r) => setTimeout(r, 150))
        takes.push(((await page('Page.captureScreenshot')) as { data: string }).data)
        await call('Target.closeTarget', { targetId })
      }
      pictures.set(story.id, { png: Uint8Array.from(atob(takes[1]!), (c) => c.charCodeAt(0)), stable: takes[0] === takes[1] })
      o.done()
    }
    return pictures
  } finally {
    o.signal.removeEventListener('abort', stop)
    send.write(`${JSON.stringify({ id: ++n, method: 'Browser.close' })}\0`)
    await Promise.race([closed, new Promise((r) => setTimeout(r, 2000))])
    chrome.kill('SIGKILL')
    await closed
    server.close()
    server.closeAllConnections()
  }
}

/** `run/` is the one run of this computer: its folder is the lock. `run.json` names who runs it. */
const lockOf = (dir: string) => join(dir, 'run')
async function removeRun(dir: string) {
  await rename(lockOf(dir), `${lockOf(dir)}-old-${process.pid}-${Date.now()}`).catch(() => undefined)
  await removeOld(dir)
}
/** What cannot be removed now (a process still writes there) goes the next time. */
async function removeOld(dir: string) {
  for (const name of await readdir(dir).catch(() => [])) if (name.startsWith('run-old-')) {
    const old = join(dir, name)
    // Folders the code took its own rights from.
    await rm(old, { recursive: true, force: true }).catch(async () => (await run('/bin/chmod', ['-R', 'u+rwx', old]).catch(() => ''), rm(old, { recursive: true, force: true }).catch(() => undefined)))
  }
}
type Owner = { pid: number; began?: string }
/** Whether a run goes on, here or in another Verdict of this computer. The folder of one left by a crash is removed; no process is ended for it. */
async function busy(dir: string) {
  if (!existsSync(lockOf(dir))) return false
  const owner = await readFile(join(lockOf(dir), 'run.json'), 'utf8').then((x) => JSON.parse(x) as Owner, () => undefined)
  if (owner ? !!owner.began && (await began(owner.pid)) === owner.began : Date.now() - (await stat(lockOf(dir)).catch(() => ({ mtimeMs: 0 }))).mtimeMs < 60_000) return true
  await removeRun(dir)
  return false
}
/** Removes what a crash left, pictures not looked at for 14 days, and the oldest over 200 MB. */
export async function tidy(dir = screensDir()) {
  if (!existsSync(dir)) return
  await busy(dir)
  await removeOld(dir)
  const kept = await Promise.all((await readdir(join(dir, 'made')).catch(() => [])).map(async (name) => {
    const path = join(dir, 'made', name)
    const sizes = await Promise.all((await readdir(path).catch(() => [])).map((f) => stat(join(path, f)).then((s) => s.size, () => 0)))
    return { path, used: (await stat(path).catch(() => ({ mtimeMs: 0 }))).mtimeMs, size: sizes.reduce((a, b) => a + b, 0) }
  }))
  let room = KEEP_BYTES
  for (const { path, used, size } of kept.sort((a, b) => b.used - a.used)) {
    room -= size
    if (room < 0 || Date.now() - used > KEEP_MS) await rm(path, { recursive: true, force: true })
  }
}
/** The pictures of these two commits, when they were made before. */
export async function made(key: string, dir = screensDir()): Promise<MadeScreen[] | undefined> {
  const at = join(dir, 'made', key)
  const got = await readFile(join(at, 'made.json'), 'utf8').then((x) => JSON.parse(x) as MadeScreen[], () => undefined)
  if (got) await utimes(at, new Date(), new Date()).catch(() => undefined)
  return got
}
export const keyOf = (...parts: string[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 40)

export type Order = {
  key: string
  base: Side
  head: Side
  /** The folder with `.storybook`, and the story files wanted, as paths in the repository. */
  project: string
  stories: string[]
  /** Whether install scripts may run when the build fails without them. */
  scripts: boolean
  /** Checkouts of this repository on this computer: installed packages are taken from one with the same lockfile. */
  checkouts: string[]
  signal: AbortSignal
  say(step: Extract<Making, { state: 'running' }>): void
}
/** Throws a MakeError, or what `signal` was aborted with. */
export async function make(o: Order, dir = screensDir()): Promise<MadeScreen[]> {
  const chosen = browser()
  if (!chosen) throw new MakeError('browser')
  await mkdir(join(dir, 'made'), { recursive: true, mode: 0o700 })
  await tidy(dir)
  try {
    await mkdir(lockOf(dir))
  } catch {
    throw new MakeError('busy')
  }
  const late = new AbortController()
  const timer = setTimeout(() => late.abort(new MakeError('time')), LIMIT_MS)
  const signal = AbortSignal.any([o.signal, late.signal])
  try {
    const run = realpathSync.native(lockOf(dir))
    const work = join(run, 'work')
    await writeFile(join(run, 'run.json'), JSON.stringify({ pid: process.pid, began: await began(process.pid) } satisfies Owner))
    for (const d of ['', 'home', 'tmp', 'before', 'after', 'out']) await mkdir(join(work, d))
    // Storybook looks for one in every folder up and stops at the first; above this one the sandbox lets it read none.
    await writeFile(join(work, 'tsconfig.json'), '{}')

    // The head first: a change that does not build says so soonest.
    const sides = [{ name: 'after' as const, ...o.head }, { name: 'before' as const, ...o.base }].map((s) => ({ ...s, dir: join(work, s.name), out: join(work, 'out', s.name), copied: false }))
    const has = (s: Side) => s.files.some((f) => o.stories.includes(f)) && s.files.some((f) => f.startsWith(at(o.project, '.storybook/main.')))
    const used = sides.filter(has)
    o.say({ state: 'running', step: 'files' })
    for (const s of used) await s.write(s.dir, signal).catch((e: Error & { out?: string }) => { throw signal.aborted ? signal.reason : new MakeError('files', e.out ?? e.message) })

    const asked = await Promise.all(above(o.project).flatMap((d) => ['.nvmrc', '.node-version'].map((n) => textIn(used[0]!.dir, at(d, n)))))
    const node = await nodeFor(asked.find(Boolean))
    if (!node) throw new MakeError('node')
    const jail: Jail = { work, ...node, signal }
    const inJail = async (command: string[], x: Parameters<typeof jailed>[2]): Promise<Ended> => jailed(jail, command, x).catch((e: Error) => { throw e.message === 'memory' ? new MakeError('memory') : e })
    type Placed = (typeof used)[number] & { root: string; lock: string; text: string; tool: NonNullable<ReturnType<typeof installer>> }
    const placed: Placed[] = []
    for (const s of used) {
      o.say({ state: 'running', step: 'install', side: s.name })
      const lock = above(o.project).flatMap((d) => LOCKS.map((n) => at(d, n))).find((l) => s.files.includes(l))
      const text = lock && (await textIn(s.dir, lock))
      if (!text) throw new MakeError('lock')
      const root = lock.includes('/') ? lock.slice(0, lock.lastIndexOf('/')) : ''
      let from = placed.find((p) => p.lock === lock && p.text === text)?.dir
      let copied = placed.find((p) => p.dir === from)?.copied ?? false
      for (const c of from ? [] : o.checkouts) if (installed(join(c, root)) && (await readFile(join(c, lock), 'utf8').catch(() => '')) === text) {
        from = c
        copied = true
        break
      }
      const tool = installer(lock, text)
      if (from) await copyPackages(from, s.dir, root, s.files, signal).catch((e: Error & { out?: string }) => { throw signal.aborted ? signal.reason : new MakeError('files', e.out ?? e.message) })
      else {
        if (!tool || (tool.corepack && !existsSync(join(node.bins[0]!, 'corepack')))) throw new MakeError('tool')
        const { code, out } = await inJail(tool.install, { cwd: join(s.dir, root), net: true })
        if (code) throw new MakeError('install', out)
      }
      placed.push({ ...s, root, lock, text, copied, tool: tool ?? { install: [], scripts: [] } })
    }

    const builds: { name: 'before' | 'after'; out: string; stories: Story[] }[] = []
    for (const s of placed) {
      const cwd = join(s.dir, o.project)
      if (!inside(s.dir, cwd)) throw new MakeError('files')
      const pnp = ['.pnp.cjs', '.pnp.loader.mjs'].map((f) => join(s.dir, s.root, f))
      const env = { VERDICT_OUT: s.out, ...(existsSync(pnp[0]!) ? { NODE_OPTIONS: `--require "${pnp[0]}"${existsSync(pnp[1]!) ? ` --experimental-loader "file://${pnp[1]}"` : ''}` } : {}) }
      const build = () => (o.say({ state: 'running', step: 'build', side: s.name }), inJail(['node', '-e', BUILD], { cwd, env }))
      let { code, out } = await build()
      if (out.includes('VERDICT_NO_STORYBOOK')) throw new MakeError('storybook')
      if (code && !s.copied) {
        if (!o.scripts) throw new MakeError('scripts', out)
        o.say({ state: 'running', step: 'scripts', side: s.name })
        const again = await inJail(s.tool.scripts, { cwd: join(s.dir, s.root), net: true })
        if (again.code) throw new MakeError('install', again.out)
        ;({ code, out } = await build())
      }
      if (code) throw new MakeError(/EPERM|Unknown system error 1\b|operation not permitted|ENOTFOUND|EAI_AGAIN|Read-only file system/i.test(out) ? 'refused' : 'build', out)
      builds.push({ name: s.name, out: s.out, stories: await storiesIn(s.out, o.project, o.stories).catch(() => []) })
    }

    // The files pressed first come first; both sides show the same stories.
    const all = new Map(builds.flatMap((b) => b.stories).map((s) => [s.id, s]))
    const order = [...all.values()].sort((a, b) => o.stories.indexOf(a.path) - o.stories.indexOf(b.path)).slice(0, STORIES)
    if (!order.length) throw new MakeError('stories')
    const lists = builds.map((b) => ({ ...b, stories: order.filter((s) => b.stories.some((x) => x.id === s.id)) }))
    const of = lists.reduce((n, b) => n + b.stories.length, 0)
    let done = 0
    const taken: Partial<Record<'before' | 'after', Awaited<ReturnType<typeof photograph>>>> = {}
    for (const b of lists) {
      o.say({ state: 'running', step: 'pictures', done, of })
      taken[b.name] = await photograph(chosen, b.out, b.stories, work, { signal, done: () => o.say({ state: 'running', step: 'pictures', done: ++done, of }) })
    }

    const fresh = join(run, 'made')
    await mkdir(fresh)
    const shots: MadeScreen[] = []
    for (const [i, s] of order.entries()) {
      const [before, after] = [taken.before?.get(s.id), taken.after?.get(s.id)]
      const same = !!before && !!after && before.png.length === after.png.length && before.png.every((x, n) => x === after.png[n])
      const shot: MadeScreen = { path: s.path, title: s.title, name: s.name, ...(before?.stable === false || after?.stable === false ? { unstable: true } : same ? { same: true } : {}) }
      for (const [side, x] of [['base', before], ['head', after]] as const) if (x) {
        shot[side] = `${i}.${side}.png`
        await writeFile(join(fresh, shot[side]!), x.png)
      }
      shots.push(shot)
    }
    // What changed is what the person came for.
    shots.sort((a, b) => o.stories.indexOf(a.path) - o.stories.indexOf(b.path) || rank(a) - rank(b))
    await writeFile(join(fresh, 'made.json'), JSON.stringify(shots))
    await rm(join(dir, 'made', o.key), { recursive: true, force: true })
    await rename(fresh, join(dir, 'made', o.key))
    return shots
  } finally {
    clearTimeout(timer)
    await removeRun(dir)
  }
}
const rank = (s: MadeScreen) => (s.same ? 2 : s.unstable ? 1 : 0)
export const pictureBytes = (key: string, name: string, dir = screensDir()) => readFile(join(dir, 'made', key, name)).catch(() => undefined)
