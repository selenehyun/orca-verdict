import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { readdirSync } from 'node:fs'
import { gunzip } from 'node:zlib'
import { DATA_DIR } from './build.mjs'
import { execProgram, findPrograms, pathOr, programEnv } from './git'

const ROOT = 'https://github.com/selenehyun/shared-tsserver/releases'
const PROTOCOL = 1
const DAY = 86_400_000
const MAX = 64 * 1024 * 1024
class Unavailable extends Error {}
const VERSION = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
export function sharedServerEnv(path: string) {
  return { ...process.env, PATH: dirname(path) + ':' + pathOr(process.env.PATH) }
}
type File = { name: string; size: number; sha256: string }
type Release = File & { version: string }
type State = { current?: string; pending?: string; checked?: number; consent?: boolean; hashes?: Record<string, string>; starting?: string; epoch?: number }
export type SharedServerStatus = { enabled?: boolean } & (
  | { state: 'off' | 'checking' | 'unavailable' | 'incompatible' }
  | { state: 'failed'; reason: 'download' | 'start' }
  | { state: 'download'; version: string; size: number; received: number }
  | { state: 'confirm'; version: string; size: number }
  | { state: 'ready'; version: string; installed: boolean }
)
export type SharedServerChoice = { path: string; version: string; installed: boolean; home: string }
export type SharedServerAction = 'open' | 'status' | 'enable' | 'accept' | 'cancel' | 'off'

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
  directory?: string; platform?: string; arch?: string; request?: typeof fetch;
  onEnabled?: () => Promise<unknown>; global?: () => string | undefined; version?: (path: string) => Promise<unknown>; clock?: () => number
} = {}) {
  const directory = options.directory ?? join(homedir(), DATA_DIR, 'tsd')
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const request = options.request ?? fetch
  const clock = options.clock ?? Date.now
  const file = 'shared-tsserver-' + platform + '-' + arch + '.gz'
  const available = ['darwin', 'linux'].includes(platform) && ['arm64', 'x64'].includes(arch)
  const checkouts = new Set<string>()
  const global = options.global ?? (() => {
    const { npm_config_prefix, NVM_BIN, NVM_DIR, PATH } = process.env
    const nvm = join(NVM_DIR || join(homedir(), '.nvm'), 'versions', 'node')
    let versions: string[] = []
    try { versions = readdirSync(nvm).filter((name) => /^v\d+\.\d+\.\d+$/.test(name)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) }
    catch { /* nvm is optional. */ }
    const bins = [npm_config_prefix && join(npm_config_prefix, 'bin'), NVM_BIN,
      join(homedir(), '.local', 'bin'), join(homedir(), '.npm-global', 'bin'), '/opt/homebrew/bin', '/usr/local/bin',
      ...versions.map((name) => join(nvm, name, 'bin'))].filter((bin): bin is string => !!bin)
    return findPrograms('shared-tsserver', pathOr(PATH), bins, [...checkouts])[0]
  })
  const version = options.version ?? ((path: string) => new Promise<unknown>((resolve, reject) => {
    execProgram(path, ['version', '--json'], { cwd: homedir(), env: sharedServerEnv(path), avoid: [...checkouts], timeout: 5000, maxBuffer: 16384 }, (err, out) => {
      if (err) reject(err)
      else try { resolve(JSON.parse(String(out))) } catch (error) { reject(error) }
    })
  }))
  let status: SharedServerStatus = { state: available ? 'off' : 'unavailable' }
  let plan: Release | undefined
  let planEpoch = 0
  let running: Promise<void> | undefined
  let checking: Promise<void> | undefined
  let enabled = false
  let controller = new AbortController()
  let updateAt = 0
  const location = (v: string) => join(directory, 'v' + v, 'shared-tsserver')
  const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
  async function privatePath(path: string, folder: boolean) {
    const info = await lstat(path)
    if ((folder ? !info.isDirectory() : !info.isFile()) || (info.mode & 0o022) ||
      (process.getuid && info.uid !== process.getuid()) || (!folder && info.nlink !== 1))
      throw new Error('Check the folder and the file before starting it')
    return info
  }
  async function locked<T>(run: () => Promise<T>): Promise<T> {
    if (!options.directory) {
      await mkdir(dirname(directory), { mode: 0o700 }).catch((error) => { if (error.code !== 'EEXIST') throw error })
      await privatePath(dirname(directory), true)
    }
    await mkdir(directory, { mode: 0o700 }).catch((error) => { if (error.code !== 'EEXIST') throw error })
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
      await privatePath(directory, true)
      const path = join(directory, 'state.json')
      await privatePath(path, false)
      const saved = JSON.parse(await readFile(path, 'utf8'))
      const versionOf = (value: unknown) => typeof value === 'string' && VERSION.test(value) ? value : undefined
      return { current: versionOf(saved.current), pending: versionOf(saved.pending), starting: versionOf(saved.starting),
        epoch: typeof saved.epoch === 'number' ? saved.epoch : 0, consent: saved.consent === true, hashes: saved.hashes, checked: typeof saved.checked === 'number' ? saved.checked : undefined }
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
  async function verified(state: State, v: string) {
    const path = location(v)
    await privatePath(dirname(path), true)
    const info = await privatePath(path, false)
    if (info.size > MAX * 2 || !state.hashes?.[v] || digest(await readFile(path)) !== state.hashes[v])
      throw new Error('Check the folder and the file before starting it')
    return path
  }
  async function clean(state: State) {
    for (const folder of await readdir(directory)) {
      const v = folder.slice(1)
      if (!folder.startsWith('v') || !VERSION.test(v) || [state.current, state.pending, state.starting].includes(v)) continue
      const home = join(directory, folder)
      if (await lstat(join(home, '.shared-tsserver', 'run', 'server.sock')).catch((error) => {
        if (error.code !== 'ENOENT') throw error
      })) continue
      await rm(home, { recursive: true, force: true })
      if (state.hashes) delete state.hashes[v]
    }
  }
  const inspect = async (path: string, installed: boolean): Promise<SharedServerChoice> => {
    const info = await version(path) as { name?: unknown; protocol?: unknown; version?: unknown }
    if (info?.name !== 'shared-tsserver' || info.protocol !== PROTOCOL || typeof info.version !== 'string' || !VERSION.test(info.version))
      throw new Error('Incompatible server')
    return { path, version: info.version, installed, home: installed ? homedir() : join(directory, 'v' + info.version) }
  }
  async function latest(signal: AbortSignal): Promise<Release> {
    const data = await bytes(ROOT + '/latest/download/latest.json', 64 * 1024, signal, request)
    const manifest = JSON.parse(new TextDecoder().decode(data))
    if (typeof manifest.version !== 'string' || !VERSION.test(manifest.version) || manifest.protocol !== PROTOCOL)
      throw new Error('Incompatible release')
    const asset = manifest.files?.[platform + '-' + arch]
    if (!asset) throw new Unavailable('Release asset unavailable')
    if (asset.name !== file || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX || typeof asset.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(asset.sha256))
      throw new Error('Release asset unavailable')
    return { name: file, size: asset.size, sha256: asset.sha256, version: manifest.version }
  }
  async function install(state: State, release: Release, signal: AbortSignal, progress?: (n: number) => void) {
    if (await verified(state, release.version).catch(() => undefined)) return
    const contents = await bytes(ROOT + '/download/v' + release.version + '/' + release.name, release.size, signal, request, progress)
    if (contents.length !== release.size || digest(contents) !== release.sha256)
      throw new Error('Release checksum or size differs')
    const binary = await new Promise<Uint8Array>((ok, no) => gunzip(contents, { maxOutputLength: MAX * 2 }, (error, result) => error ? no(error) : ok(result)))
    signal.throwIfAborted()
    const temp = await mkdtemp(join(directory, 'download-'))
    try {
      const path = join(temp, 'shared-tsserver')
      await writeFile(path, binary, { flag: 'wx', mode: 0o700 })
      await privatePath(temp, true)
      await privatePath(path, false)
      if ((await inspect(path, false)).version !== release.version) throw new Error('Release version differs')
      signal.throwIfAborted()
      await rename(temp, dirname(location(release.version)))
      state.hashes = { ...state.hashes, [release.version]: digest(binary) }
    } finally { await rm(temp, { recursive: true, force: true }) }
  }
  function newer(next: string, current: string) {
    const a = next.split('.').map(Number), b = current.split('.').map(Number)
    return (a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!) > 0
  }
  const selectedVersion = ({ pending, current }: State) =>
    pending && (!current || newer(pending, current)) ? pending : current
  function background(current: string) {
    if (checking || updateAt + DAY > clock()) return
    updateAt = clock()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)])
    checking = locked(async () => {
      const state = await read()
      if (!state.consent || (state.checked ?? 0) + DAY > updateAt) return
      signal.throwIfAborted()
      state.checked = updateAt
      await save(state)
      const release = await latest(signal)
      if (!newer(release.version, selectedVersion(state) ?? current) || global()) return
      await install(state, release, signal)
      state.pending = release.version
      await clean(state)
      await save(state)
    }).catch(() => {}).finally(() => { checking = undefined })
  }
  return {
    enabled: () => enabled,
    exclude(checkout: string) { if (checkouts.size < 64) checkouts.add(checkout) },
    launchEnv(path: string) { return programEnv([...checkouts], sharedServerEnv(path)) },
    async changed(choice: SharedServerChoice) {
      try {
        const installed = global()
        if (choice.installed || installed) return installed !== choice.path
        const state = await read()
        if (state.current && enabled) background(state.current)
        return !state.consent || selectedVersion(state) !== choice.version ||
          !await lstat(choice.path).then((info) => info.isFile(), () => false)
      } catch { return true }
    },
    async tick() {
      if (!enabled || global()) return
      const state = await read()
      if (state.current && enabled) background(state.current)
    },
    async choose(): Promise<SharedServerChoice | undefined> {
      if (!available || !enabled) return
      const installed = global()
      if (installed) {
        try { return await inspect(installed, true) }
        catch { status = { state: 'incompatible' }; return }
      }
      const state = await read()
      if (!state.consent) return
      for (const v of new Set([selectedVersion(state), state.current])) {
        if (!v) continue
        try {
          const path = await verified(state, v)
          background(state.current ?? v)
          return { path, version: v, installed: false, home: dirname(path) }
        } catch { /* A damaged executable cannot answer a review. */ }
      }
      status = { state: 'failed', reason: 'start' }
    },
    async connect<T>(choice: SharedServerChoice, stop: AbortSignal, dial: () => Promise<T>): Promise<T> {
      return locked(async () => {
        stop.throwIfAborted()
        if (!enabled) throw new Error('Server is off')
        const state = await read()
        if (choice.installed) {
          if (global() !== choice.path) throw new Error('Installed server changed')
        } else {
          if (!state.consent || selectedVersion(state) !== choice.version && state.current !== choice.version)
            throw new Error('Downloaded server changed')
          await verified(state, choice.version)
          // Keep an unresolved launch until the socket is present, so off cannot remove its files.
          state.starting = choice.version
          await save(state)
        }
        const connection = await dial()
        status = { state: 'ready', version: choice.version, installed: choice.installed }
        if (!choice.installed) {
          if (state.pending === choice.version) {
            state.current = choice.version
            delete state.pending
          }
          delete state.starting
          await clean(state).then(() => save(state)).catch(() => {})
        }
        return connection
      })
    },
    async failed(choice: SharedServerChoice) {
      if (!enabled) return
      status = { state: 'failed', reason: 'start' }
      if (!choice.installed) await locked(async () => {
        const state = await read()
        if (state.pending !== choice.version) return
        delete state.pending
        await save(state)
      })
    },
    stop() {
      enabled = false
      plan = undefined
      status = { state: available ? 'off' : 'unavailable' }
      controller.abort()
      controller = new AbortController()
    },
    async action(action: SharedServerAction): Promise<SharedServerStatus> {
      if (!available || action === 'status') return status
      if (action === 'off' || action === 'cancel') {
        enabled = false
        plan = undefined
        controller.abort()
        await Promise.allSettled([running, checking])
        if (action === 'off' && await lstat(directory).catch(() => undefined)) await locked(async () => {
          const state = await read()
          delete state.current
          delete state.pending
          delete state.consent
          state.epoch = (state.epoch ?? 0) + 1
          await clean(state)
          await save(state)
        })
        controller = new AbortController()
        return status = { state: 'off' }
      }
      if (running) return status
      if (action === 'accept' && !plan) return status
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)])
      const consent = action === 'accept' ? plan : undefined
      let reason: 'download' | 'start' = 'download'
      status = { state: 'checking' }
      running = (async () => {
        const installed = global()
        if (installed) {
          try {
            const choice = await inspect(installed, true)
            signal.throwIfAborted()
            await options.onEnabled?.()
            signal.throwIfAborted()
            enabled = true
            plan = undefined
            status = { state: 'ready', version: choice.version, installed: true }
          } catch { status = { state: 'incompatible' } }
          return
        }
        if (consent) {
          const chosen = await locked(async () => {
            const state = await read()
            if (planEpoch !== (state.epoch ?? 0)) throw new Error('Please confirm the download again')
            const selected = selectedVersion(state)
            const existing = selected && await verified(state, selected).catch(() => undefined)
            if (!selected || newer(consent.version, selected) || !existing && selected === consent.version) {
              if (!existing && selected === consent.version) {
                delete state.current
                delete state.pending
                await save(state)
              }
              await clean(state)
              await install(state, consent, signal, (received) => { status = { state: 'download', ...consent, received } })
              state.current = consent.version
              delete state.pending
            }
            signal.throwIfAborted()
            state.consent = true
            state.checked = clock()
            await save(state)
            return selectedVersion(state)!
          })
          await options.onEnabled?.()
          signal.throwIfAborted()
          enabled = true
          plan = undefined
          status = { state: 'ready', version: chosen, installed: false }
        } else {
          const state = await read()
          if (state.consent && state.current && await verified(state, state.current).catch(() => undefined)) {
            reason = 'start'
            await options.onEnabled?.()
            signal.throwIfAborted()
            enabled = true
            status = { state: 'ready', version: state.current, installed: false }
            background(state.current)
            return
          }
          planEpoch = state.epoch ?? 0
          plan = await latest(signal)
          signal.throwIfAborted()
          status = { state: 'confirm', version: plan.version, size: plan.size }
        }
      })().catch((error) => { status = error instanceof Unavailable ? { state: 'unavailable' } : { state: 'failed', reason } }).finally(() => { running = undefined })
      if (!consent) await running
      return status
    },
  }
}
