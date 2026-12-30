import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { readdirSync } from 'node:fs'
import { gunzip } from 'node:zlib'
import { DATA_DIR } from './build.mjs'
import { execProgram, findPrograms, pathOr, programEnv, unstartable } from './git'

const ROOT = 'https://github.com/selenehyun/shared-tsserver/releases'
const PROTOCOL = 1
const MAX = 64 * 1024 * 1024
class InvalidInstall extends Error {
  constructor(message: string, readonly refusedPath?: string) { super(message) }
}
/** The version check proved that the program does not run or does not fit; a time-out or a lack of resources proves nothing. */
class UnusableServer extends Error {}
export class ServerOff extends Error {}
const VERSION = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
export function sharedServerEnv(path: string) {
  return { ...process.env, PATH: dirname(path) + ':' + pathOr(process.env.PATH) }
}
type Release = { version: string; name: string; size: number; sha256: string }
type Pin = { version: string; files: Record<string, Omit<Release, 'version'>> }
/** The only files Verdict downloads and starts, newest first; SHA-256 of the compressed file. How to add one: docs/reference.md, "Shared type server beta". */
const PINNED: Pin[] = [{
  version: '0.1.0', files: {
    'darwin-arm64': { name: 'shared-tsserver-darwin-arm64.gz', size: 19471578, sha256: 'c85b3f1cd7d5ca15d732c2c18d899ef71cd5b10144f856e55997c34e2e12ce60' },
    'darwin-x64': { name: 'shared-tsserver-darwin-x64.gz', size: 20867310, sha256: '61d7bce17b754673b7af520d2a0525e24db2a567c23a318f1d7e97ff8ed8f53a' },
    'linux-arm64': { name: 'shared-tsserver-linux-arm64.gz', size: 18539806, sha256: 'eff7103b7af3e8aee5632a94976937f7405425384804eb1db9d6fcf8c5390617' },
    'linux-x64': { name: 'shared-tsserver-linux-x64.gz', size: 20036380, sha256: '161e197a1672c355657269abe0289fb70a4729e864ac3c50884340808028959a' }
  }
}]
type Install = { folder: string; version: string; hash: string; asset: string }
type State = { current?: Install; pending?: Install; consent?: boolean; epoch?: number }
/** `update`: the downloaded copy goes on while a newer pinned one is offered, on its way or failed.
 *  `unusable`: the downloaded copy is offered or used because the installed one does not run or does not fit. */
export type SharedServerStatus = { enabled?: boolean; update?: true; unusable?: true } & (
  | { state: 'off' | 'checking' | 'unavailable' | 'incompatible' }
  | { state: 'failed'; reason: 'download' | 'start' | 'enable' }
  | { state: 'download'; version: string; size: number; received: number }
  | { state: 'confirm'; version: string; size: number; sha256: string }
  | { state: 'confirm-local'; version: string; installed: boolean }
  | { state: 'ready'; version: string; installed: boolean }
)
export type SharedServerChoice = { path: string; version: string; installed: boolean; home: string; unusable?: true }
export type SharedServerAction = 'open' | 'status' | 'restore' | 'enable' | 'accept' | 'cancel' | 'off' | 'update' | 'cancel-update'

async function bytes(address: string, max: number, signal: AbortSignal, request: typeof fetch, progress?: (n: number) => void) {
  for (let i = 0; i < 5; i++) {
    const response = await request(address, { redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', signal })
    if (response.status >= 300 && response.status < 400) {
      const to = new URL(response.headers.get('location') ?? '', address)
      await response.body?.cancel()
      if (to.protocol !== 'https:' || to.username || to.password || to.port ||
        !(to.href.startsWith(ROOT + '/') || ['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(to.hostname)))
        throw new Error('Unexpected release redirect')
      address = to.href
      continue
    }
    if (!response.ok || !response.body) throw new Error('Release unavailable')
    const stream = response.body.getReader()
    const out = new Uint8Array(max)
    let length = 0
    try {
      for (;;) {
        const { done, value } = await stream.read()
        if (done) return out.subarray(0, length)
        if (length + value.length > max) throw new Error('Release exceeded size limit')
        out.set(value, length)
        length += value.length
        progress?.(length)
      }
    } finally { await stream.cancel().catch(() => {}) }
  }
  throw new Error('Too many release redirects')
}

export function sharedServerRelease(options: {
  directory?: string; linuxAccounts?: () => Promise<{ passwd: string; group: string; nsswitch: string }>; platform?: string; arch?: string; request?: typeof fetch;
  log?: (message: string) => void; onEnabled?: () => Promise<unknown>; onDisabled?: () => Promise<unknown>; workspaces?: () => Promise<string[]>; global?: () => string | undefined; version?: (path: string) => Promise<unknown>; pins?: Pin[]; steadyClock?: () => number
} = {}) {
  const directory = options.directory ?? join(homedir(), DATA_DIR, 'tsd')
  const linux = process.platform === 'linux' || !!options.linuxAccounts
  const accounts = options.linuxAccounts ?? (async () => ({
    passwd: await readFile('/etc/passwd', 'utf8'), group: await readFile('/etc/group', 'utf8'),
    nsswitch: await readFile('/etc/nsswitch.conf', 'utf8')
  }))
  async function privateGroup() {
    try {
      const uid = process.getuid?.(), gid = process.getgid?.()
      if (uid === undefined || gid === undefined || uid !== process.geteuid?.() || gid !== process.getegid?.()) return
      const { passwd, group, nsswitch } = await accounts()
      const sources = new Set<string>()
      for (const line of nsswitch.split(/\r?\n/)) {
        const row = /^\s*(passwd|group|initgroups)\s*:\s*(.*)$/.exec(line)
        if (!row) continue
        const [, name, services] = row
        if (sources.has(name!) || !/^(?:files|systemd)(?:\s+(?:files|systemd))*$/.test(services!.trim())) return
        sources.add(name!)
      }
      if (!sources.has('passwd') || !sources.has('group')) return
      const rows = (text: string) => text.split(/\r?\n/).map((row) => row.split(':'))
      const users = rows(passwd)
      const own = users.filter((row) => row[2] === String(uid))
      const members = users.filter((row) => row[3] === String(gid))
      const groups = rows(group).filter((row) => row[2] === String(gid))
      const name = own[0]?.[0]
      if (name && own.length === 1 && users.filter((row) => row[0] === name).length === 1 &&
          members.length === 1 && own[0] === members[0] && groups.length === 1 &&
          groups[0]![3]?.split(',').every((member) => !member || member === name)) return gid
    } catch { /* Unknown accounts do not establish a private group. */ }
  }

  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const request = options.request ?? fetch
  const pinned = (options.pins ?? PINNED).flatMap(({ version, files }): Release[] => files[platform + '-' + arch] ? [{ version, ...files[platform + '-' + arch]! }] : [])
  const newest = pinned[0]!
  const available = pinned.length > 0
  const logFailure = (step: string, error: unknown) => {
    const reported = (error as { code?: unknown } | undefined)?.code
    const code = error instanceof InvalidInstall ? 'PATH_REFUSED' :
      typeof reported === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(reported) ? reported : 'FAILED'
    const path = error instanceof InvalidInstall && error.refusedPath
    const detail = path ? ' ' + JSON.stringify(path).replace(/[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,
      (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')) : ''
    const log = options.log ?? console.warn
    log('shared-tsserver ' + step + ': ' + code + detail)
  }
  const checkouts = new Set<string>()
  let openWorkspaces: string[] = []
  const excluded = () => [...checkouts, ...openWorkspaces]
  const global = async (reportRefusal?: (error: InvalidInstall) => void) => {
    openWorkspaces = await options.workspaces?.() ?? []
    if (options.global) return options.global()

    const { npm_config_prefix, NVM_BIN, NVM_DIR, PATH } = process.env
    const nvm = join(NVM_DIR || join(homedir(), '.nvm'), 'versions', 'node')
    let versions: string[] = []
    try { versions = readdirSync(nvm).filter((name) => /^v\d+\.\d+\.\d+$/.test(name)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) }
    catch { /* nvm is optional. */ }
    const bins = [npm_config_prefix && join(npm_config_prefix, 'bin'), NVM_BIN,
      join(homedir(), '.local', 'bin'), process.env.VOLTA_HOME && join(process.env.VOLTA_HOME, 'bin'),
      join(homedir(), '.volta', 'bin'), process.env.PNPM_HOME, join(homedir(), 'Library', 'pnpm'),
      join(homedir(), '.local', 'share', 'pnpm'), join(homedir(), '.local', 'share', 'mise', 'shims'), join(homedir(), '.npm-global', 'bin'), '/opt/homebrew/bin', '/usr/local/bin',
      ...versions.map((name) => join(nvm, name, 'bin'))].filter((bin): bin is string => !!bin)
    const roots = (await Promise.all(openWorkspaces.map(async (path) => [path, await realpath(path).catch(() => path)]))).flat()
    for (const path of findPrograms('shared-tsserver', pathOr(PATH), bins, excluded())) {
      const resolved = await realpath(path).catch(() => path)
      if (roots.some((root) => [path, resolved].some((file) => file.startsWith(root.replace(/\/+$/, '') + '/')))) continue
      try { await trusted(path); return path }
      catch (error) { if (error instanceof InvalidInstall) reportRefusal?.(error) }
    }
  }
  const version = options.version ?? ((path: string) => new Promise<unknown>((resolve, reject) => {
    execProgram(path, ['version', '--json'], { cwd: homedir(), env: sharedServerEnv(path), avoid: excluded(), timeout: 5000, maxBuffer: 16384 }, (err, out) => {
      if (err) reject(err)
      else try { resolve(JSON.parse(String(out))) } catch (error) { reject(error) }
    })
  }))
  let status: SharedServerStatus = { state: available ? 'off' : 'unavailable' }
  let localPlan: SharedServerChoice | undefined
  let planEpoch = 0
  let running: Promise<void> | undefined
  let updating: AbortController | undefined
  let enabled = false
  let controller = new AbortController()
  const location = (install: Install) => join(directory, install.folder, 'shared-tsserver')
  const locationOf = (install?: Install) => install && location(install)
  const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
  async function privatePath(path: string, folder: boolean) {
    const info = await lstat(path)
    if ((folder ? !info.isDirectory() : !info.isFile()) || (info.mode & (folder ? 0o077 : 0o022)) ||
      (process.getuid && info.uid !== process.getuid()) || (!folder && info.nlink !== 1))
      throw new InvalidInstall('Check the folder and the file before starting it', path)
    return info
  }
  async function trusted(path: string, folder = false) {
    // Check both the named path and the parents introduced by a symlink.
    const seen = new Set<string>()
    const aclPaths: string[] = []
    let ownGroup: Promise<number | undefined> | undefined
    async function walk(at: string) {
      if (seen.has(at)) return
      seen.add(at)
      const info = await lstat(at)
      // macOS admin members can already act as root, so allow their group write bit on directories.
      const ownGroupDirectory = linux && info.isDirectory() && (info.mode & 0o020) &&
        info.gid === process.getgid?.() && info.gid === await (ownGroup ??= privateGroup())
      const adminDirectory = !linux && process.platform === 'darwin' && info.isDirectory() && info.gid === 80
      const writable = ownGroupDirectory || adminDirectory ? 0o002 : 0o022
      if ((process.getuid && info.uid !== process.getuid() && info.uid !== 0) ||
          !info.isSymbolicLink() && (info.mode & writable)) throw new InvalidInstall('Untrusted server path', at)
      if (!info.isSymbolicLink()) aclPaths.push(at)
      const resolved = await realpath(at)
      if (resolved !== at) await walk(resolved)
      if (dirname(at) !== at) await walk(dirname(at))
    }
    await walk(path)
    if (!linux && process.platform === 'darwin') {
      const permissions = await new Promise<string>((resolve, reject) => {
        execFile('/bin/ls', ['-lde', ...aclPaths], { env: { ...process.env, LC_ALL: 'C' } }, (error, stdout) => {
          if (error) reject(new Error('Could not list server permissions', { cause: error }))
          else resolve(stdout)
        })
      })
      if (/^\s*\d+:.*\ballow\b.*\b(?:write|append|delete|add_file|add_subdirectory|delete_child|writeattr|writeextattr|writesecurity|chown)\b/m.test(permissions))
        throw new InvalidInstall('Check the folder and the file before starting it', path)
    }

    const info = await lstat(await realpath(path))
    if (folder ? !info.isDirectory() : !info.isFile()) throw new InvalidInstall('Invalid server path', path)
  }
  async function trustedParent() {
    const path = dirname(directory)
    const info = await lstat(path)
    if (!info.isDirectory() || info.uid !== process.getuid?.()) throw new InvalidInstall('Untrusted server path', path)
    await trusted(path, true)
  }
  const makeDirectory = (path: string) => mkdir(path, { mode: 0o700 }).catch((error) => {
    if (error.code !== 'EEXIST') throw error
  })
  async function locked<T>(run: () => Promise<T>): Promise<T> {
    if (!options.directory) {
      await makeDirectory(dirname(directory))
      await trustedParent()
    }
    await makeDirectory(directory)
    await trusted(directory, true)
    await privatePath(directory, true)
    const path = join(directory, 'lock')
    await writeFile(path, '', { flag: 'wx', mode: 0o600 }).catch((error) => { if (error.code !== 'EEXIST') throw error })
    await privatePath(path, false)
    // The OS releases this lock even if the worker or the helper leaves unexpectedly.
    const mac = process.platform === 'darwin'
    const processLock = spawn(mac ? '/usr/bin/lockf' : '/usr/bin/flock', [
      ...(mac ? ['-k', '-t', '120'] : ['-w', '120']), path,
      '/bin/sh', '-c', 'printf ready; /bin/cat >/dev/null'
    ], { stdio: ['pipe', 'pipe', 'ignore'] })
    processLock.stdin.on('error', () => {})
    const closed = new Promise<void>((done) => processLock.once('close', () => done()))
    try {
      await new Promise<void>((resolve, reject) => {
        processLock.stdout.on('data', () => resolve())
        processLock.once('error', reject)
        void closed.then(() => reject(new Error('Server state lock unavailable')))
      })
      await writeFile(path, JSON.stringify(owner))
      return await run()
    } finally {
      processLock.stdin.end()
      await closed
    }
  }
  const owner = { pid: process.pid, started: Math.round(Date.now() - process.uptime() * 1000) }
  const read = async (): Promise<State> => {
    try {
      if (!options.directory) await trustedParent()
      await privatePath(directory, true)
      const path = join(directory, 'state.json')
      await privatePath(path, false)
      const saved = JSON.parse(await readFile(path, 'utf8'))
      const install = (value: Install | undefined) => value &&
        /^server-[A-Za-z0-9]+$/.test(value.folder) && VERSION.test(value.version) &&
        /^[a-f0-9]{64}$/.test(value.hash) && pinned.some((pin) => pin.version === value.version && pin.sha256 === value.asset) ? value : undefined
      return { current: install(saved.current), pending: install(saved.pending),
        epoch: typeof saved.epoch === 'number' ? saved.epoch : 0, consent: saved.consent === true }
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT') throw error
      return {}
    }
  }
  const save = async (state: State) => {
    const temp = await mkdtemp(join(directory, 'state-'))
    try {
      await writeFile(join(temp, 'state'), JSON.stringify(state), { mode: 0o600 })
      await rename(join(temp, 'state'), join(directory, 'state.json'))
    } finally { await rm(temp, { recursive: true, force: true }) }
  }
  async function verified(install: Install) {
    const path = location(install)
    await trusted(path)
    const info = await privatePath(path, false)
    if (!(info.mode & 0o100) || info.size > MAX * 2 || digest(await readFile(path)) !== install.hash)
      throw new InvalidInstall('Check the folder and the file before starting it')
  }
  async function liveSocket(path: string) {
    if (!await lstat(path).then((info) => info.isSocket(), (error) => !['ENOENT', 'ENOTDIR'].includes(error.code))) return false
    return new Promise<boolean>((resolve) => {
      const socket = connect({ path }, () => finish(true))
      const timeout = setTimeout(() => finish(true), 500)
      const finish = (live: boolean) => { clearTimeout(timeout); socket.destroy(); resolve(live) }
      socket.on('error', (error) => finish(!['ENOENT', 'ECONNREFUSED'].includes((error as { code?: string }).code ?? '')))
    })
  }
  const unnamedSince = new Map<string, number>()
  const steadyClock = options.steadyClock ?? (() => performance.now())
  async function clean(state: State) {
    const now = steadyClock()
    const folders = new Set(await readdir(directory))
    for (const folder of unnamedSince.keys()) {
      if (!folders.has(folder)) unnamedSince.delete(folder)
    }
    for (const folder of folders) {
      if (!/^(?:server-|download-|state-)[A-Za-z0-9]+$/.test(folder) && !(folder.startsWith('v') && VERSION.test(folder.slice(1)))) continue
      if (folder === state.current?.folder || folder === state.pending?.folder) {
        unnamedSince.delete(folder)
        continue
      }
      const since = unnamedSince.get(folder) ?? now
      unnamedSince.set(folder, since)
      if (now - since < 15 * 60_000) continue
      const home = join(directory, folder)
      if (await liveSocket(join(home, '.shared-tsserver', 'run', 'server.sock'))) continue
      await rm(home, { recursive: true, force: true })
      unnamedSince.delete(folder)
    }
  }
  const inspect = async (path: string, installed: boolean): Promise<SharedServerChoice> => {
    await trusted(path)
    const info = await version(path).catch((error) => {
      throw !error.killed && (typeof error.code === 'number' || error instanceof SyntaxError || unstartable(error)) ? new UnusableServer('Server does not run', { cause: error }) : error
    }) as { name?: unknown; protocol?: unknown; version?: unknown }
    if (info?.name !== 'shared-tsserver' || info.protocol !== PROTOCOL || typeof info.version !== 'string' || !VERSION.test(info.version))
      throw new UnusableServer('Incompatible server')
    return { path, version: info.version, installed, home: installed ? homedir() : dirname(path) }
  }
  /** The installed server, or why it is not used. Asked anew each time, so a repaired one is used again. */
  async function findInstalled(failed?: string, reportRefusal?: (error: InvalidInstall) => void): Promise<{ choice?: SharedServerChoice; unusable?: true; unknown?: true }> {
    const path = await global(reportRefusal)
    try {
      return path && path !== failed ? { choice: await inspect(path, true) } : {}
    } catch (error) {
      if (error instanceof UnusableServer) return { unusable: true }
      if (!(error instanceof InvalidInstall)) return { unknown: true }
      reportRefusal?.(error)
      return {}
    }
  }
  const because = ({ unusable }: { unusable?: true }) => unusable ? { unusable } : {}
  async function download(release: Release, signal: AbortSignal, progress?: (n: number) => void) {
    const contents = await bytes(ROOT + '/download/v' + release.version + '/' + release.name, release.size, signal, request, progress)
    if (contents.length !== release.size || digest(contents) !== release.sha256)
      throw new Error('Release checksum or size differs')
    return new Promise<Uint8Array>((ok, no) => gunzip(contents, { maxOutputLength: MAX * 2 }, (error, result) => error ? no(error) : ok(result)))
  }
  async function install(release: Release, binary: Uint8Array, signal: AbortSignal) {
    signal.throwIfAborted()
    const temp = await mkdtemp(join(directory, 'download-'))
    try {
      const path = join(temp, 'shared-tsserver')
      await writeFile(path, binary, { flag: 'wx', mode: 0o700 })
      await privatePath(temp, true)
      await privatePath(path, false)
      if ((await inspect(path, false)).version !== release.version) throw new Error('Release version differs')
      signal.throwIfAborted()
      return { folder: temp.slice(directory.length + 1), version: release.version, asset: release.sha256, hash: digest(binary) }
    } catch (error) {
      await rm(temp, { recursive: true, force: true })
      throw error
    }
  }
  async function publish(staged: Install): Promise<Install> {
    // A startable name must never have been observed as unnamed while staging.
    const home = await mkdtemp(join(directory, 'server-'))
    await rename(join(directory, staged.folder), home)
    return { ...staged, folder: home.slice(directory.length + 1) }
  }
  function newer(next: string, current: string) {
    const a = next.split('.').map(Number), b = current.split('.').map(Number)
    return (a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!) > 0
  }
  function selected({ pending, current }: State) {
    return pending && (!current || newer(pending.version, current.version)) ? pending : current
  }
  async function validate(state: State, install: Install) {
    try { await verified(install); return true }
    catch (error) {
      if (!(error instanceof InvalidInstall) && !['ENOENT', 'ENOTDIR'].includes((error as { code?: string }).code ?? '')) throw error
      if (state.pending === install) delete state.pending
      else delete state.current
      await save(state)
      return false
    }
  }
  async function validSelection(state: State) {
    for (let install = selected(state); install; install = selected(state)) {
      if (await validate(state, install)) return install
    }
  }
  const ready = ({ version, installed, unusable }: Pick<SharedServerChoice, 'version' | 'installed' | 'unusable'>): SharedServerStatus =>
    ({ state: 'ready', version, installed, ...(!installed && version !== newest.version ? { update: true } : {}), ...because({ unusable }) })
  return {
    enabled: () => enabled,
    exclude(checkout: string) { if (checkouts.size < 64) checkouts.add(checkout) },
    launchEnv(path: string) { return programEnv(excluded(), sharedServerEnv(path)) },
    async tick() {
      if (!available || !await lstat(directory).then(() => true, () => false)) return
      await locked(async () => clean(await read()))
    },
    async choose(failed?: SharedServerChoice): Promise<SharedServerChoice | undefined> {
      if (!available || !enabled) return
      const found = await findInstalled(failed?.path)
      if (found.choice) return found.choice
      const state = await read()
      if (!state.consent) {
        if (found.unusable) status = { state: 'incompatible' }
        if (found.unknown) status = { state: 'failed', reason: 'start' }
        return
      }
      const preferred = selected(state)
      const install = locationOf(preferred) === failed?.path ? state.current : preferred
      if (install && location(install) !== failed?.path) {
        const path = location(install)
        return { path, version: install.version, installed: false, home: dirname(path), ...because(found) }
      }
      status = { state: 'failed', reason: 'start' }
    },
    async connect<T extends { close(): void }>(choice: SharedServerChoice, stop: AbortSignal, dial: (check: () => Promise<State>) => Promise<T>): Promise<T> {
      const activation = controller.signal
      const name = (state: State) => [state.pending, state.current].find((entry) => locationOf(entry) === choice.path)
      const on = () => {
        stop.throwIfAborted()
        if (!enabled || activation.aborted) throw new ServerOff('Server is off')
      }
      const initial = await locked(async () => {
        on()
        const state = await read()
        if (choice.installed) {
          if (await global() !== choice.path) throw new Error('Installed server changed')
        } else {
          const install = name(state)
          if (!state.consent || !install) throw new Error('Downloaded server changed')
          if (!await validate(state, install)) throw new InvalidInstall('Check the folder and the file before starting it')
        }
        return state
      })
      const check = async () => {
        const state = await read()
        on()
        if ((state.epoch ?? 0) !== (initial.epoch ?? 0) || !choice.installed && (!state.consent || !name(state)))
          throw new ServerOff('Server is off')
        return state
      }
      let connection: T | undefined
      try {
        on()
        connection = await dial(check)
        const state = await check()
        if (!choice.installed && locationOf(state.pending) === choice.path) await locked(async () => {
          const state = await check()
          if (locationOf(state.pending) !== choice.path) return
          state.current = state.pending
          delete state.pending
          await save(state).catch(() => {})
        })
        on()
        if (!updating) status = ready(choice)
        return connection
      } catch (error) {
        connection?.close()
        if (!(error instanceof ServerOff)) await check()
        throw error
      }
    },
    failed() {
      if (enabled && !updating) status = { state: 'failed', reason: 'start' }
    },
    stop() {
      enabled = false
      localPlan = undefined
      status = { state: available ? 'off' : 'unavailable' }
      controller.abort()
      controller = new AbortController()
    },
    async action(action: SharedServerAction, agreement?: { version: string; sha256: string }, stillOff?: () => Promise<boolean>): Promise<SharedServerStatus> {
      if (!available || action === 'status') return status
      if (action === 'off' || action === 'cancel') {
        enabled = false
        localPlan = undefined
        controller.abort()
        if (action === 'cancel') {
          await Promise.allSettled([running])
          controller = new AbortController()
          return status = { state: 'off' }
        }
        // A later Settings change can restore while this off is still saving.
        controller = new AbortController()
        status = { state: 'off' }
        await locked(async () => {
          if (stillOff && !await stillOff()) return
          const state = await read()
          await save({ epoch: (state.epoch ?? 0) + 1 })
          if (!stillOff) await options.onDisabled?.()
          await clean({})
        })
        return status
      }
      if (action === 'cancel-update') {
        updating?.abort()
        if (updating) await running
        return status
      }
      if (running || action === 'update' && !enabled) return status
      const before = status
      const update = action === 'update' ? { update: true } as const : {}
      if (action === 'update') updating = new AbortController()
      const signal = AbortSignal.any([controller.signal, ...(updating ? [updating.signal] : []), AbortSignal.timeout(120_000)])
      let step = 'setup'
      let refusalLogged = false
      const reportRefusal = (error: InvalidInstall) => {
        if (refusalLogged) return
        refusalLogged = true
        logFailure('setup', error)
      }
      let reason: 'download' | 'enable' = 'download'
      status = { state: 'checking', ...update }
      const activation = controller.signal
      const live = !activation.aborted
      // Shown only when the job has ended and the lock is free: a press on an answer always starts anew.
      let answer: SharedServerStatus | undefined
      running = (async () => {
        // Enable only makes a new offer, from the state after earlier writes have finished.
        const snapshot = action === 'enable' ? undefined : await read()
        let staged: Install | undefined
        const apply = () => locked(async (): Promise<'download' | void> => {
          const state = await read()
          signal.throwIfAborted()
          const confirm = () => {
            localPlan = undefined
            planEpoch = state.epoch ?? 0
            answer = { state: 'confirm', version: newest.version, size: newest.size, sha256: newest.sha256, ...because(found) }
          }
          const start = (choice: Pick<SharedServerChoice, 'version' | 'installed' | 'unusable'>) => {
            signal.throwIfAborted()
            enabled = true
            localPlan = undefined
            answer = ready(choice)
          }
          const current = state.consent ? await validSelection(state) : undefined
          const found = await findInstalled(undefined, reportRefusal)
          const local: SharedServerChoice | undefined = found.choice ?? (current
            ? { path: location(current), version: current.version, installed: false, home: dirname(location(current)), ...because(found) }
            : undefined)
          const confirmLocal = (choice: SharedServerChoice) => {
            localPlan = choice
            planEpoch = state.epoch ?? 0
            answer = { state: 'confirm-local', version: choice.version, installed: choice.installed, ...because(choice) }
          }
          const accept = async (choice: Parameters<typeof start>[0], previous?: State) => {
            signal.throwIfAborted()
            reason = 'enable'
            try { await options.onEnabled?.() }
            catch (error) { if (previous) await save(previous); throw error }
            return start(choice)
          }
          // Nothing is known about the installed one, and there is no copy: neither a reason nor an offer.
          const unknown = () => { answer = { state: 'failed', reason: 'start' } }
          if (action === 'accept') {
            if (localPlan) {
              if (!local && found.unknown) return unknown()
              if (!local || local.path !== localPlan.path || local.version !== agreement?.version ||
                  agreement.sha256 !== '' || planEpoch !== (state.epoch ?? 0)) return local ? confirmLocal(local) : confirm()
              return accept(local)
            }
            if (agreement?.version !== newest.version || agreement.sha256 !== newest.sha256 ||
                planEpoch !== (state.epoch ?? 0)) return confirm()
            // It works by now: nothing to download.
            if (found.choice) return accept(found.choice)
            let chosen = current
            if (current?.asset !== newest.sha256) {
              if (!staged) return 'download'
              state.current = chosen = await publish(staged)
              delete state.pending
            }
            signal.throwIfAborted()
            const previous = await read()
            state.consent = true
            reason = 'enable'
            await save(state)
            return accept({ version: chosen!.version, installed: false, ...because(found) }, previous)
          }
          if (snapshot && (snapshot.epoch ?? 0) !== (state.epoch ?? 0)) {
            answer = { state: 'off' }
            return
          }
          if (local) {
            if (action === 'update' && !local.installed && current?.asset !== newest.sha256) {
              if (!staged) return 'download'
              // The copy in use stays the current one until this one has answered (connect).
              state.pending = await publish(staged)
              await save(state)
              return start({ version: newest.version, installed: false, ...because(found) })
            }
            if (action !== 'restore' && action !== 'update') return confirmLocal(local)
            return start(local)
          }
          if (found.unknown) return unknown()
          // The feature is on already: say what is wrong, and leave the offer to the person's press.
          if (action === 'restore' && found.unusable) { answer = { state: 'incompatible' }; return }
          return confirm()
        })
        if (await apply() === 'download') {
          step = 'download'
          const binary = await download(newest, signal, (received) => { status = { state: 'download', version: newest.version, size: newest.size, received, ...update } })
          step = 'verify'
          staged = await install(newest, binary, signal)
          step = 'setup'
          await apply()
        }
      })().catch((error) => {
        if (!signal.aborted) logFailure(reason === 'enable' ? 'enable' : step, error)
        if (updating) {
          if (enabled) answer = updating.signal.aborted ? before : { state: 'failed', reason: 'download', ...update }
          return
        }
        enabled = false
        if (error instanceof InvalidInstall) reason = 'enable'
        answer = { state: 'failed', reason }
      })
        .finally(() => {
          running = updating = undefined
          // Turned off or cancelled since it started: that stays.
          if (answer && (!live || !activation.aborted || status.state !== 'off')) status = answer
        })
      if (action !== 'accept' && action !== 'update') await running
      return status
    },
  }
}
