// Makes before and after pictures of a change with the project's own Storybook: both commits are written to temporary folders,
// their packages installed, Storybook built and each story photographed twice, all of the project's code in the jail (jail.ts).
// Once the first of it has run, the work folder is a stranger's: nothing out here writes there, and what is read there is read as
// a stranger's (bytesIn).
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { DATA_DIR } from './build.mjs'
import { endsGroup, execProgram, findPrograms, pathOr, usable } from './git'
import { PICTURE_BYTES } from './github'
import { began, type Ended, type Jail, jailed } from './jail'
import { ownTemp } from './own-folder'
import type { MadeScreen, Making, ScreenBuild } from './protocol'

const LIMIT_MS = 20 * 60_000
const KEEP_BYTES = 200 * 1024 * 1024
const KEEP_MS = 14 * 24 * 3600_000
/** The most stories of one run. */
const STORIES = 60
const SIZE = [1280, 800] as const
const SETTLE_MS = 15_000
/** The most pixels of a side. */
const MOST = 4000
/** The most that is read of one file a build made. */
const FILE_BYTES = 64 * 1024 * 1024
const MAC = process.platform === 'darwin'

export const screensDir = (home = homedir()) => join(home, DATA_DIR, 'screens')
/** Why a run ended without pictures: `why` names its text (`make.failed.*`), `out` is what the project's tools printed last. */
export class MakeError extends Error {
  constructor(readonly why: Extract<Making, { state: 'failed' }>['why'], readonly out = '', readonly side?: 'before' | 'after') {
    super(why)
  }
}
const run = (file: string, args: string[], o: { cwd?: string; env?: Record<string, string | undefined>; signal?: AbortSignal; avoid?: string[] } = {}) => new Promise<string>((done, fail) =>
  execProgram(file, args, { cwd: '/', maxBuffer: 64 * 1024 * 1024, ...o }, (e, out, err) => (e ? fail(Object.assign(e, { out: String(err) })) : done(String(out)))))

/** A commit of the change: `files`, all its paths; `write` puts them in a folder. */
export type Side = { files: string[]; write(dir: string, signal: AbortSignal): Promise<void> }
/** From a checkout, through an index of its own: neither its files nor its index nor its branch are touched. A Git LFS file stays its pointer. */
export const fromCheckout = (top: string, sha: string, avoid?: string[]) => async (dir: string, signal: AbortSignal) => {
  // The person's filters could decrypt files for the code that is about to run, and hooks can be files of a branch: neither runs here.
  const names = (await run('git', ['-C', top, 'config', '--name-only', '-z', '--get-regexp', '^filter\\..*\\.(smudge|process|required)$'], { signal, avoid }).catch((e: { code?: unknown }) => {
    if (e.code === 1) return '' // it has none
    throw e
  })).split('\0').filter(Boolean)
  const drivers = [...new Set(['filter.lfs', ...names.map((n) => n.slice(0, n.lastIndexOf('.')))])]
  if (drivers.some((d) => d.includes('='))) throw new Error('a git filter whose name holds "=" cannot be turned off')
  const git = ['-C', top, ...['core.hooksPath=/dev/null', 'core.fsmonitor=false', ...drivers.flatMap((d) => [`${d}.smudge=cat`, `${d}.process=`, `${d}.required=false`])].flatMap((x) => ['-c', x])]
  const env = { ...process.env, GIT_INDEX_FILE: `${dir}.index` }
  await run('git', [...git, 'read-tree', sha], { env, signal, avoid })
  await run('git', [...git, 'checkout-index', '-a', '-f', `--prefix=${dir}/`], { env, signal, avoid })
}
export const fromGithub = (repo: string, sha: string, avoid: string[]) => async (dir: string, signal: AbortSignal) => {
  const gh = findPrograms('gh', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], avoid)[0]
  if (!gh) throw new Error('gh is not installed')
  await run('/bin/sh', ['-c', 'exec "$0" api --hostname github.com "$1" > "$2"', gh, `repos/${repo}/tarball/${sha}`, `${dir}.tgz`], { signal, avoid })
  await run('tar', ['-xzf', `${dir}.tgz`, '-C', dir, '--strip-components=1'], { signal, avoid })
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
/** A file in `root` that a stranger may have made: a real file, really in there, and none over FILE_BYTES. */
async function bytesIn(root: string, path: string) {
  const real = inside(root, join(root, path))
  if (!real || !(await lstat(real)).isFile()) return
  const file = await open(real, 'r')
  try {
    const { size } = await file.stat()
    if (size > FILE_BYTES) return
    const data = new Uint8Array(size)
    let n = 0
    for (let got = 1; got && n < size; n += got) got = (await file.read(data, n, size - n, n)).bytesRead
    return data.subarray(0, n)
  } finally {
    await file.close()
  }
}
const textIn = async (root: string, path: string) => {
  const data = await bytesIn(root, path)
  return data && new TextDecoder().decode(data)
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
/** The package manager a commit names, for Corepack: a name and a version, with its hash. An address in its place is a stranger's, and left out. */
export const managerOf = (json = '') => {
  try {
    const { packageManager } = JSON.parse(json) as { packageManager?: unknown }
    return typeof packageManager === 'string' && /^(?:yarn|pnpm)@\d+\.\d+\.\d+[\w.+-]{0,200}$/.test(packageManager) ? packageManager : undefined
  } catch {
    return undefined
  }
}
/** Where installed packages can be, for each folder of the commit with a package.json. */
const packagesOf = (root: string, files: string[]) => {
  const dirs = files.filter((f) => /(^|\/)package\.json$/.test(f) && (!root || f.startsWith(`${root}/`))).map((f) => f.slice(0, -'/package.json'.length))
  return [...['.pnp.cjs', '.pnp.loader.mjs', '.yarn/cache', '.yarn/unplugged', '.yarn/install-state.gz'].map((n) => at(root, n)), ...[...new Set([root, ...dirs])].map((d) => at(d, 'node_modules'))]
}
/** Clones where the disk can, never links. */
const COPY = MAC ? ['-c', '-RP'] : ['--reflink=auto', '-RP']
const statIfThere = (path: string) => lstat(path).catch((e: Error & { code?: string }) => {
  if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e
})
async function packageNames(root: string, signal: AbortSignal) {
  const hash = createHash('sha256')
  async function walk(dir: string) {
    signal.throwIfAborted()
    if (realpathSync.native(dir) !== dir) throw new Error('package folder moved')
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name === b.name ? 0 : 1)) {
      hash.update(JSON.stringify([entry.name, entry.isDirectory(), entry.isFile()]))
      if (entry.isDirectory()) await walk(join(dir, entry.name))
    }
    hash.update('\0')
  }
  const info = await lstat(root)
  if (info.isDirectory()) await walk(root)
  return hash.update(JSON.stringify([info.isDirectory(), info.isSymbolicLink()])).digest('hex')
}
async function copyPackages(from: string, checkouts: string[], to: string, paths: string[], added: string[], signal: AbortSignal) {
  const sources = []
  for (const path of paths) {
    const kind = /(?:\.yarn\/)?[^/]+$/.exec(path)![0]
    const real = checkouts.map((c) => inside(c, join(from, path))).find((real) => real?.endsWith(`/${kind}`))
    if (!real) continue
    const names = await packageNames(real, signal).catch(() => undefined)
    if (!names) return false
    sources.push({ path, real, names })
  }
  for (const { path, real, names } of sources) {
    const dest = join(to, path)
    if (await statIfThere(dest)) continue
    const folder = dirname(dest)
    if (!await statIfThere(folder) && inside(to, dirname(folder)) === dirname(folder)) {
      await mkdir(folder)
      added.push(folder)
    }
    // Check the folder right before it is copied.
    if (!checkouts.some((c) => inside(c, join(from, path)) === real) || inside(to, folder) !== folder) return false
    signal.throwIfAborted()
    added.push(dest)
    try {
      await run('/bin/cp', [...COPY, real, dest], { signal, env: { ...process.env, LC_ALL: 'C' } })
    } catch (error) {
      signal.throwIfAborted()
      const e = error as Error & { out?: string }
      // Space and quota errors are writes. Other cp diagnostics can name the target for a source read error.
      if (/: (?:No space left on device|Disk quota exceeded)$/m.test(e.out ?? '')) throw e
      const probe = join(folder, `.write-${randomUUID()}`)
      await writeFile(probe, '1', { flag: 'wx' }).catch(() => { throw e })
      await rm(probe)
      return false
    }
    if (await packageNames(dest, signal).catch(() => undefined) !== names) return false
  }
  return added.length > 0
}
async function writableFolders(path: string) {
  const info = await statIfThere(path)
  if (!info?.isDirectory()) return
  await chmod(path, info.mode | 0o700)
  for (const name of await readdir(path)) await writableFolders(join(path, name))
}
const removeCopy = (path: string) => rm(path, { recursive: true, force: true }).catch(async () => {
  await writableFolders(path)
  await rm(path, { recursive: true, force: true })
})
/** The same from one side to the other, after its code has run: in the jail. */
const COPY_INSIDE = `from=$1 to=$2; shift 2
for p; do if [ -e "$from/$p" ] && [ ! -e "$to/$p" ]; then mkdir -p "$(dirname "$to/$p")" && /bin/cp ${COPY.join(' ')} "$from/$p" "$to/$p" || exit 1; fi; done`
/** What each package manager writes when it has installed. */
const MARKS = ['node_modules/.package-lock.json', 'node_modules/.modules.yaml', 'node_modules/.pnpm-workspace-state-v1.json', 'node_modules/.yarn-state.yml', 'node_modules/.yarn-integrity', '.yarn/install-state.gz']
async function matchingLock(c: string, lock: string, text: string) {
  const path = join(c, lock)
  const file = await lstat(path).catch(() => undefined)
  if (file?.isFile() && await textIn(c, lock).catch(() => undefined) === text && (await lstat(path).catch(() => undefined))?.isFile()) return file
}
const age = (path: string) => stat(path).then((s) => s.mtimeMs, () => -Infinity)
const installed = (dir: string) => existsSync(join(dir, 'node_modules')) || (existsSync(join(dir, '.pnp.cjs')) && existsSync(join(dir, '.yarn/cache')))
async function reusePackages(checkouts: string[], to: string, paths: string[], root: string, lock: string, text: string, signal: AbortSignal) {
  for (const from of checkouts) {
    signal.throwIfAborted()
    const lockFile = await matchingLock(from, lock, text)
    // Some write their mark a moment before the lockfile of the same install.
    if (!lockFile || !(await Promise.all(MARKS.map((m) => age(join(from, root, m))))).some((t) => t > lockFile.mtimeMs - 5000)) continue
    const added: string[] = []
    const copied = await copyPackages(from, checkouts, to, paths, added, signal) && installed(join(to, root)) && await matchingLock(from, lock, text)
    signal.throwIfAborted()
    if (copied) return true
    for (const path of added.reverse()) await removeCopy(path)
  }
  signal.throwIfAborted()
  return false
}

/** The Node the project asks for, when nvm has it, else the one on PATH: its folder, by its real path. */
async function nodeFor(avoid: string[], version?: string) {
  const major = /^\s*v?(\d+)/.exec(version ?? '')?.[1]
  const nvm = join(homedir(), '.nvm', 'versions', 'node')
  const own = major && (await readdir(nvm).catch(() => [])).filter((v) => v.startsWith(`v${major}.`)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
  const home = realpathSync.native(homedir())
  const preferred = own ? join(nvm, own, 'bin', 'node') : undefined
  const nodes = preferred && usable(preferred, avoid) ? [preferred] : findPrograms('node', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], avoid)
  for (const node of nodes) {
    const real = await run(node, ['-p', 'process.execPath'], { avoid }).then((x) => realpathSync.native(x.trim())).catch(() => '')
    if (!real || !usable(real, avoid)) continue
    const brew = /^(\/opt\/homebrew|\/usr\/local)\/Cellar\//.exec(real)?.[1]
    if (brew) return { bins: [`${brew}/bin`], reads: ['bin', 'lib', 'opt', 'Cellar', 'share', 'etc/openssl@3', 'etc/ca-certificates'].map((d) => `${brew}/${d}`) }
    // Only its own files: beside them can be `etc/npmrc` with a token, or all of the person's ~/.local.
    const top = dirname(dirname(real))
    if (home === top || home.startsWith(`${top === '/' ? '' : top}/`)) continue
    const libs = (await readdir(join(top, 'lib')).catch(() => [])).filter((f) => f.startsWith('libnode'))
    return { bins: [dirname(real)], reads: [real, ...['bin/corepack', 'bin/npm', 'bin/npx', 'lib/node_modules/npm', 'lib/node_modules/corepack', ...libs.map((f) => `lib/${f}`)].map((f) => join(top, f)).filter((f) => existsSync(f))] }
  }
}
const BROWSERS = ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium']
const browser = (avoid: string[]) => MAC
  ? ['/Applications', join(homedir(), 'Applications')].flatMap((dir) => BROWSERS.map((b) => `${dir}/${b}.app/Contents/MacOS/${b}`)).find((f) => existsSync(f))
  : ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'brave-browser', 'chromium', 'chromium-browser'].map((name) => findPrograms(name, pathOr(process.env.PATH), [], avoid)[0]).find(Boolean)
/** What this computer lacks for it. */
export const lacks = async (avoid: string[] = []) => (!browser(avoid) ? 'browser' as const : !(await nodeFor(avoid)) ? 'node' as const : undefined)

/** Storybook looks for the computer's network addresses, which the jail does not tell: here it has none. Loaded into every Node.js of a build. */
const NO_ADDRESSES = `require('node:os').networkInterfaces = () => ({}); require('node:module').syncBuiltinESMExports()`
/** `yarn` and `pnpm`, as commands and turbo call them, first on the PATH of the jail. */
const MANAGER = `#!/bin/sh
command -v corepack >/dev/null || { echo VERDICT_NO_COREPACK >&2; exit 127; }
exec corepack "\${0##*/}" "$@"
`
/** Runs the build of the person's choice. What an earlier one left in its folder is not taken for this one's. */
const BUILD = 'rm -f -- "$2/index.json"; exec /bin/sh -c "$1"'

type Story = { id: string; title: string; name: string; path: string }
/** The stories of a build that come from `wanted` (paths in the repository), by its index.json. */
function storiesIn(index: string, project: string, wanted: string[]): Story[] {
  let entries: Record<string, { type?: string; id?: string; title?: string; name?: string; importPath?: string } | null> = {}
  try {
    entries = (JSON.parse(index) as { entries?: typeof entries } | null)?.entries ?? {}
  } catch {} // not Storybook's: it has none of these stories
  return Object.values(entries).flatMap((entry) => {
    const { type, id, title, name, importPath } = entry ?? {}
    // From the folder the command started Storybook in: its own, or the root of the repository.
    const path = [project, ''].map((dir) => relative('/', join('/', dir, String(importPath)))).find((p) => wanted.includes(p))
    return type === 'story' && typeof id === 'string' && path ? [{ id: id.slice(0, 300), title: String(title).slice(0, 300), name: String(name).slice(0, 300), path }] : []
  })
}

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', wasm: 'application/wasm', mp4: 'video/mp4', txt: 'text/plain' }
/** In the page, once its story stands: the size the story asks for (Storybook's viewport; the names are its built-in ones), or `true`. */
const SETTLED = `(() => {
  const p = window.__STORYBOOK_PREVIEW__, render = p?.currentRender, b = document.body
  if (!b || !/sb-show-(main|errordisplay|nopreview)/.test(b.className) || ['preparing', 'loading', 'beforeEach', 'rendering', 'playing'].includes(render?.phase)) return
  if (document.fonts.status !== 'loaded' || [...document.images].some((i) => !i.complete)) return
  const v = render?.story?.parameters?.viewport, g = render?.story?.storyGlobals?.viewport, name = g?.value ?? (typeof g === 'string' ? g : undefined) ?? v?.defaultViewport
  const s = { mobile1: { width: '320px', height: '568px' }, mobile2: { width: '414px', height: '896px' }, tablet: { width: '834px', height: '1112px' }, ...Object.fromEntries(Object.entries(v?.options ?? v?.viewports ?? {}).map(([k, x]) => [k, x?.styles])) }[name]
  const size = s && [parseInt(s.width), parseInt(s.height)]
  return size?.every((n) => n > 0) ? (g?.isRotated ? size.reverse() : size) : true
})()`
/** Keep the page still through capture, including animations started while the page settles. */
const STILL = `(() => {
  const caret = new CSSStyleSheet()
  caret.replaceSync('* { caret-color: transparent !important; }')
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, caret]
  let failed = false
  let revision = 0
  const holding = new Map()
  const scan = () => {
    for (const a of document.getAnimations()) try {
      if (a.playState === 'finished' || holding.has(a)) continue
      const end = a.effect?.getComputedTiming().endTime
      if (end === undefined) continue
      const at = end === Infinity ? 0 : end
      if (!a.pending && a.playState === 'paused' && a.currentTime === at) continue
      revision++
      if (end !== Infinity && a.playbackRate !== 0) {
        try { a.finish(); continue } catch {} // A pending playback rate can prevent finish().
      }
      if (a.playState !== 'paused') a.pause()
      holding.set(a, a.ready.then(() => {
        if (a.playState === 'idle') return
        a.currentTime = at
        if (a.pending || a.playState !== 'paused' || a.currentTime !== at) failed = true
      }).catch(() => { if (a.playState !== 'idle') failed = true }).finally(() => holding.delete(a)))
    } catch {
      failed = true
    }
    for (const svg of document.querySelectorAll('svg')) {
      if (!(svg instanceof SVGSVGElement)) continue
      if (!svg.animationsPaused() || svg.getCurrentTime() !== 0) {
        revision++
        svg.pauseAnimations()
        svg.setCurrentTime(0)
      }
    }
    for (const video of document.querySelectorAll('video')) if (!video.paused) {
      revision++
      video.pause()
    }
  }
  const hold = () => {
    requestAnimationFrame(hold)
    try { scan() } catch { failed = true }
  }
  hold()
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  return async (remaining) => {
    scan()
    if (remaining > 0 && !failed) {
      let timer
      const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Could not hold the story still')), remaining)
      })
      try {
        let held
        do {
          held = revision
          // Let end events and the layout they cause pass through a rendered frame.
          await Promise.race([Promise.all(holding.values()).then(frame).then(frame), limit])
          scan()
        } while (!failed && (holding.size || revision !== held))
      } finally { clearTimeout(timer) }
    }
    if (failed || holding.size) throw new Error('Could not hold the story still')
    return [document.documentElement.scrollHeight, scrollX, scrollY, revision]
  }
})()`
type Picture = { png: Uint8Array; sum: string; stable: boolean }
/** Each story of a build, twice, in a browser of its own that reaches nothing but the build: every request of it, this computer's
 *  own addresses too, goes through the proxy here, which serves only those files. */
async function photograph(avoid: string[], out: string, stories: Story[], run: string, o: { signal: AbortSignal; side: 'before' | 'after'; done(): void }) {
  let origin = ''
  const server = createServer((q, r) => {
    let path = ''
    try {
      const url = new URL(q.url) // whole, as a proxy is asked: without that name it is not the browser
      path = url.origin === origin ? decodeURIComponent(url.pathname) : ''
    } catch {} // not an address: refused
    void (path ? bytesIn(out, path) : Promise.resolve(undefined)).catch(() => undefined).then((data) => (data ? r.writeHead(200, { 'content-type': TYPES[path.slice(path.lastIndexOf('.') + 1)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(data) : r.writeHead(404).end()))
  })
  server.on('connect', (_, socket) => socket.destroy())
  server.on('upgrade', (_, socket) => socket.destroy())
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const { port } = server.address()
  // A name nobody else knows: a process that stayed from another run may reach the same port.
  origin = `http://${randomUUID()}.localhost:${port}`
  // Its own, where no code of the project could put a setting, a library or a link.
  const own = await mkdtemp(join(run, 'browser-'))
  for (const d of ['home', 'tmp']) await mkdir(join(own, d))
  const file = browser(avoid)
  if (!file) {
    server.close()
    throw new MakeError('browser')
  }
  const chrome = spawn(file, ['--headless=new', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update',
    // Keep sampled animation time on the renderer thread that supplies the captured layout.
    '--disable-threaded-animation',
    `--proxy-server=http://127.0.0.1:${port}`, '--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-quic', '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb',
    `--user-data-dir=${own}/profile`, `--window-size=${SIZE.join()}`, '--remote-debugging-pipe', 'about:blank'],
  { cwd: own, detached: true, env: { PATH: '/usr/bin:/bin', HOME: `${own}/home`, TMPDIR: `${own}/tmp`, LANG: 'en_US.UTF-8' }, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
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
  const pictures = new Map<string, { picture?: Picture; error?: 'freeze' }>()
  try {
    await call('Browser.setDownloadBehavior', { behavior: 'deny' })
    for (const story of stories) try {
      const takes: string[] = []
      for (let take = 0; take < 3 && takes.length < 2; take++) {
        // A page of its own each time: nothing of the one before is left in it.
        const { targetId } = await call('Target.createTarget', { url: 'about:blank' })
        const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true })
        const page = (method: string, params?: object) => call(method, params, sessionId)
        const sized = ([width, height]: number[]) => page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
        let [width, height] = SIZE as readonly number[] as [number, number]
        await sized([width, height])
        await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
        await page('Page.navigate', { url: `${origin}/iframe.html?viewMode=story&id=${encodeURIComponent(story.id)}` })
        const settled = async (until = Date.now() + SETTLE_MS) => {
          for (; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) {
            const { result } = await page('Runtime.evaluate', { expression: SETTLED, returnByValue: true })
            if (result?.value) return result.value as unknown
          }
        }
        const asked = await settled()
        if (Array.isArray(asked)) {
          ;[width, height] = [asked[0], asked[1]].map((x) => Math.min(MOST, Math.max(50, Math.round(Number(x)) || SIZE[0]))) as [number, number]
          await sized([width, height])
          await settled()
        }
        const freeze = await page('Runtime.evaluate', { expression: STILL })
        if (freeze.exceptionDetails || !freeze.result?.objectId) {
          await call('Target.closeTarget', { targetId })
          continue
        }
        const check = async (remaining: number) => {
          const { result, exceptionDetails } = await page('Runtime.callFunctionOn', {
            objectId: freeze.result.objectId, functionDeclaration: 'function (remaining) { return this(remaining) }',
            arguments: [{ value: remaining }], awaitPromise: true, returnByValue: true
          })
          return exceptionDetails ? undefined : result?.value as number[] | undefined
        }
        const viewportHeight = height
        const until = Date.now() + SETTLE_MS
        // A taller viewport can reveal more content. Capture only a settled size.
        while (Date.now() < until) {
          const held = await check(Math.max(1, until - Date.now()))
          if (!held || Date.now() >= until) break
          const size = Math.max(viewportHeight, Math.min(MOST, held[0]!))
          if (size !== height) {
            height = size
            await sized([width, height])
            if (!await settled(until)) break
            continue
          }
          const started = Date.now()
          const { data } = await page('Page.captureScreenshot') as { data: string }
          const finished = Date.now()
          const after = await check(0)
          if (process.env.SPINNER_PROOF && /^spinner\d*$/.test(story.id)) {
            const { result } = await page('Runtime.evaluate', { expression: 'window.spinnerFrames', returnByValue: true })
            const dir = join(process.env.SPINNER_PROOF, run.split('/').at(-3)!)
            await mkdir(dir, { recursive: true })
            const file = join(dir, `${story.id}-${o.side}-${take + 1}`)
            await writeFile(`${file}.png`, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
            await writeFile(`${file}.json`, JSON.stringify({ started, finished, held, after, frames: result?.value }))
          }
          if (JSON.stringify(after) === JSON.stringify(held)) takes.push(data)
          break
        }
        await call('Target.closeTarget', { targetId })
      }
      // One too large to be shown is not kept, only what it was.
      const data = takes[1]
      pictures.set(story.id, data ? {
        picture: { png: data.length * 0.75 > PICTURE_BYTES ? new Uint8Array(0) : Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), sum: keyOf(data), stable: takes[0] === data }
      } : { error: 'freeze' })
      o.done()
    } catch (e) {
      throw e instanceof MakeError && e.why === 'browser' ? new MakeError('browser', `${story.title} / ${story.name}`, o.side) : e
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
  for (const name of await readdir(dir).catch(() => [])) if (name.startsWith('run-old-')) await clear(join(dir, name))
}
/** Also with folders in it that the code took its own rights from. */
const clear = (path: string) => rm(path, { recursive: true, force: true }).catch(async () => (await run('/bin/chmod', ['-R', 'u+rwx', path]).catch(() => ''), rm(path, { recursive: true, force: true }).catch(() => undefined)))
type Owner = { pid: number; began?: string }
/** Whether a run goes on, here or in another Verdict of this computer. The folder of one left by a crash is removed; no process is ended for it. */
async function busy(dir: string, avoid?: string[]) {
  if (!existsSync(lockOf(dir))) return false
  const owner = await readFile(join(lockOf(dir), 'run.json'), 'utf8').then((x) => JSON.parse(x) as Owner, () => undefined)
  if (owner ? !!owner.began && (await began(owner.pid, avoid)) === owner.began : Date.now() - (await stat(lockOf(dir)).catch(() => ({ mtimeMs: 0 }))).mtimeMs < 60_000) return true
  await removeRun(dir)
  return false
}
/** Removes what a crash left, pictures not looked at for 14 days, and the oldest over 200 MB. */
export async function tidy(dir = screensDir(), avoid?: string[]) {
  if (!existsSync(dir)) return
  await busy(dir, avoid)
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
  /** How it is built, for both sides. */
  build: ScreenBuild
  /** Whether install scripts may run when the build fails without them. */
  scripts: boolean
  /** Checkouts of this repository on this computer: installed packages are taken from one with the same lockfile. */
  checkouts: string[]
  avoid?: string[]
  signal: AbortSignal
  say(step: Extract<Making, { state: 'running' }>): void
}
/** Throws a MakeError, or what `signal` was aborted with. */
export async function make(o: Order, dir = screensDir()): Promise<MadeScreen[]> {
  const avoid = o.avoid ?? o.checkouts
  if (!browser(avoid)) throw new MakeError('browser')
  await mkdir(join(dir, 'made'), { recursive: true, mode: 0o700 })
  await tidy(dir, avoid)
  try {
    await mkdir(lockOf(dir))
  } catch (e) {
    throw (e as { code?: string }).code === 'EEXIST' ? new MakeError('busy') : e
  }
  const late = new AbortController()
  const timer = setTimeout(() => late.abort(new MakeError('time')), LIMIT_MS)
  const signal = AbortSignal.any([o.signal, late.signal])
  let temp: string | undefined
  try {
    const run = realpathSync.native(lockOf(dir))
    // On macOS the tools work outside the home folder: one that looks for its settings in every folder up would see there that the
    // person's .yarnrc.yml or package.json exists, may not read it and fail. The jail of Linux does not show that it exists.
    // Another name each time: a process that stayed may still reach the one of its own run. Short ones: a socket's path has room for 103 bytes.
    if (MAC) temp = await ownTemp().then((t) => mkdtemp(join(t, 'vd-'))).catch((e: Error) => { throw new MakeError('files', e.message) })
    const place = temp ?? run
    const work = join(place, 'w')
    await mkdir(work)
    await writeFile(join(run, 'run.json'), JSON.stringify({ pid: process.pid, began: await began(process.pid, avoid) } satisfies Owner))
    for (const d of ['home', 'tmp', 'before', 'after', 'bin', 'manager']) await mkdir(join(work, d))
    // Storybook looks for one in every folder up and stops at the first; above this one the sandbox lets it read none.
    await writeFile(join(work, 'tsconfig.json'), '{}')
    await writeFile(join(work, 'no-addresses.cjs'), NO_ADDRESSES)
    for (const name of ['yarn', 'pnpm']) (await writeFile(join(work, 'bin', name), MANAGER), await chmod(join(work, 'bin', name), 0o755))

    // The head first: a change that does not build says so soonest.
    const sides = [{ name: 'after' as const, ...o.head }, { name: 'before' as const, ...o.base }].map((s) => ({ ...s, dir: join(work, s.name) }))
    const has = (s: Side) => s.files.some((f) => o.stories.includes(f)) && s.files.some((f) => f.startsWith(at(o.project, '.storybook/main.')))
    const used = sides.filter(has)
    const notWritten = (e: Error & { out?: string }) => { throw signal.aborted ? signal.reason : new MakeError('files', e.out ?? e.message) }
    o.say({ state: 'running', step: 'files' })
    for (const s of used) await s.write(s.dir, signal).catch(notWritten)

    const asked = await Promise.all(above(o.project).flatMap((d) => ['.nvmrc', '.node-version'].map((n) => textIn(used[0]!.dir, at(d, n)))))
    const node = await nodeFor(avoid, asked.find(Boolean))
    if (!node) throw new MakeError('node')
    const jail: Jail = { work, reads: node.reads, bins: [join(work, 'bin'), ...node.bins], signal, checkouts: avoid }
    const inJail = async (command: string[], x: Parameters<typeof jailed>[2]): Promise<Ended> => jailed(jail, command, x).catch((e: Error) => { throw e.message === 'memory' ? new MakeError('memory') : e })
    const placed: ((typeof used)[number] & { root: string; lock: string; text: string; copied: boolean; tool: ReturnType<typeof installer> })[] = []
    for (const s of used) {
      const lock = above(o.project).flatMap((d) => LOCKS.map((n) => at(d, n))).find((l) => s.files.includes(l))
      const text = lock && (await textIn(s.dir, lock))
      if (!text) throw new MakeError('lock', '', s.name)
      const root = lock.includes('/') ? lock.slice(0, lock.lastIndexOf('/')) : ''
      const copied = await reusePackages(o.checkouts, s.dir, packagesOf(root, s.files), root, lock, text, signal).catch(notWritten)
      placed.push({ ...s, root, lock, text, copied, tool: installer(lock, text) })
      await mkdir(join(work, 'manager', s.name))
      await writeFile(join(work, 'manager', s.name, 'package.json'), JSON.stringify({ packageManager: managerOf(await textIn(s.dir, at(root, 'package.json')).catch(() => '')) }))
    }

    // From the first command on, the work folder is a stranger's.
    for (const [i, s] of placed.entries()) if (!s.copied) {
      o.say({ state: 'running', step: 'install', side: s.name })
      const twin = placed.slice(0, i).find((p) => p.lock === s.lock && p.text === s.text)
      if (!twin && !s.tool) throw new MakeError('tool')
      if (!twin && s.tool!.corepack && !existsSync(join(node.bins[0]!, 'corepack'))) throw new MakeError('corepack')
      const { code, out } = twin ? await inJail(['/bin/sh', '-c', COPY_INSIDE, 'sh', twin.dir, s.dir, ...packagesOf(s.root, s.files)], { cwd: work }) : await inJail(s.tool!.install, { cwd: join(s.dir, s.root), net: true })
      if (code) throw new MakeError(twin ? 'files' : 'install', out, s.name)
    } else if (s.tool?.corepack) {
      // An install brings the package manager too. Here it comes alone, where nothing of the project is: none of its code runs with this network.
      // Without it a build that calls none still works, so how it ends is not looked at.
      o.say({ state: 'running', step: 'install', side: s.name })
      await inJail([s.lock.endsWith('yarn.lock') ? 'yarn' : 'pnpm', '--version'], { cwd: join(work, 'manager', s.name), net: true })
    }

    const said = new Map<string, string>()
    for (const s of placed) {
      const build = () => (o.say({ state: 'running', step: 'build', side: s.name }), inJail(['/bin/sh', '-c', BUILD, 'sh', o.build.command, o.build.output], { cwd: s.dir, env: { NODE_OPTIONS: `--require "${join(work, 'no-addresses.cjs')}"` } }))
      let { code, out } = await build()
      if (code && out.includes('VERDICT_NO_COREPACK')) throw new MakeError('corepack', '', s.name)
      if (code && !s.copied) {
        if (!o.scripts) throw new MakeError('scripts', out, s.name)
        o.say({ state: 'running', step: 'scripts', side: s.name })
        const again = await inJail(s.tool!.scripts, { cwd: join(s.dir, s.root), net: true })
        if (again.code) throw new MakeError('install', again.out, s.name)
        ;({ code, out } = await build())
      }
      said.set(s.name, out)
      if (code) throw new MakeError(/EPERM|Unknown system error 1\b|operation not permitted|ENOTFOUND|EAI_AGAIN|Read-only file system/i.test(out) ? 'refused' : 'build', out, s.name)
    }
    // Under another name, what was built is out of reach of a process that stayed.
    const built = join(place, 'built')
    await rename(work, built)
    const builds = await Promise.all(placed.map(async ({ name }) => {
      const out = join(built, name, o.build.output)
      // A link in its place would make another folder the one that is shown.
      const index = inside(built, out) === out ? await textIn(out, 'index.json').catch(() => undefined) : undefined
      if (index === undefined) throw new MakeError('output', said.get(name), name)
      return { name, out, stories: storiesIn(index, o.project, o.stories) }
    }))

    // The file that was pressed is the first of the order; both sides show the same stories.
    const all = new Map(builds.flatMap((b) => b.stories).map((s) => [s.id, s]))
    const order = [...all.values()].sort((a, b) => o.stories.indexOf(a.path) - o.stories.indexOf(b.path)).slice(0, STORIES)
    if (!order.length) throw new MakeError('stories')
    const lists = builds.map((b) => ({ ...b, stories: order.filter((s) => b.stories.some((x) => x.id === s.id)) }))
    const of = lists.reduce((n, b) => n + b.stories.length, 0)
    let done = 0
    const taken: Partial<Record<'before' | 'after', Awaited<ReturnType<typeof photograph>>>> = {}
    for (const b of lists) {
      o.say({ state: 'running', step: 'pictures', done, of })
      taken[b.name] = await photograph(avoid, b.out, b.stories, run, { signal, side: b.name, done: () => o.say({ state: 'running', step: 'pictures', done: ++done, of }) })
    }
    signal.throwIfAborted()
    if (!Object.values(taken).some((side) => [...side.values()].some((x) => x.picture))) throw new MakeError('other')

    const fresh = join(run, 'made')
    await mkdir(fresh)
    const shots: MadeScreen[] = []
    for (const [i, s] of order.entries()) {
      const [before, after] = [taken.before?.get(s.id), taken.after?.get(s.id)]
      const shot: MadeScreen = { path: s.path, name: s.name }
      for (const [side, x] of [['base', before], ['head', after]] as const) {
        if (x?.error) (shot.errors ??= {})[side] = x.error
        if (!x?.picture) continue
        shot[side] = `${i}.${side}.png`
        await writeFile(join(fresh, shot[side]!), x.picture.png)
      }
      if (!shot.errors) {
        if (before?.picture?.stable === false || after?.picture?.stable === false) shot.unstable = true
        else if (before?.picture && before.picture.sum === after?.picture?.sum) shot.same = true
      }
      shots.push(shot)
    }
    // What changed is what the person came for.
    shots.sort((a, b) => o.stories.indexOf(a.path) - o.stories.indexOf(b.path) || rank(a) - rank(b))
    await writeFile(join(fresh, 'made.json'), JSON.stringify(shots))
    signal.throwIfAborted()
    await rm(join(dir, 'made', o.key), { recursive: true, force: true })
    await rename(fresh, join(dir, 'made', o.key))
    return shots
  } finally {
    clearTimeout(timer)
    if (temp) await clear(temp) // what a crash leaves there, macOS may clear later
    await removeRun(dir)
  }
}
const rank = (s: MadeScreen) => (s.same ? 2 : s.unstable ? 1 : 0)
export const pictureBytes = (key: string, name: string, dir = screensDir()) => readFile(join(dir, 'made', key, name)).catch(() => undefined)
