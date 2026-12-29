import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { readdirSync } from 'node:fs'
import { gunzip } from 'node:zlib'
import { DATA_DIR } from './build.mjs'
import { execProgram, findPrograms, pathOr } from './git'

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
type State = { current?: string; pending?: string; checked?: number }
export type SharedServerStatus = { enabled?: boolean } & (
  | { state: 'off' | 'checking' | 'unavailable' | 'incompatible' }
  | { state: 'failed'; reason: 'download' | 'start' }
  | { state: 'download'; version: string; size: number; received: number }
  | { state: 'confirm'; version: string; size: number }
  | { state: 'ready'; version: string; installed: boolean }
)
export type SharedServerChoice = { path: string; version: string; installed: boolean; home: string }
export type SharedServerAction = 'status' | 'enable' | 'accept' | 'cancel' | 'off'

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
  let running: Promise<void> | undefined
  let checking: Promise<void> | undefined
  let enabled = false
  let controller = new AbortController()
  let updateAt = 0
  const location = (v: string) => join(directory, 'v' + v, 'shared-tsserver')
  const read = async (): Promise<State> => {
    try {
      const saved = JSON.parse(await readFile(join(directory, 'state.json'), 'utf8'))
      return { current: VERSION.test(saved.current) ? saved.current : undefined, pending: VERSION.test(saved.pending) ? saved.pending : undefined, checked: typeof saved.checked === 'number' ? saved.checked : undefined }
    } catch { return {} }
  }
  const save = async (state: State) => {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const temp = await mkdtemp(join(directory, 'state-'))
    try {
      await writeFile(join(temp, 'state'), JSON.stringify(state), { mode: 0o600 })
      await rename(join(temp, 'state'), join(directory, 'state.json'))
    } finally { await rm(temp, { recursive: true, force: true }) }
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
  async function install(release: Release, signal: AbortSignal, progress?: (n: number) => void) {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const lock = join(directory, 'download-' + release.version + '.lock')
    for (;;) {
      signal.throwIfAborted()
      try { await mkdir(lock, { mode: 0o700 }); break }
      catch (error) {
        if ((error as { code?: string }).code !== 'EEXIST') throw error
        await new Promise((done) => setTimeout(done, 200))
      }
    }
    try {
      const ready = await inspect(location(release.version), false).catch(() => undefined)
      if (ready?.version !== release.version) await download(release, signal, progress)
    } finally {
      await rm(lock, { recursive: true, force: true })
    }
  }

  async function download(release: Release, signal: AbortSignal, progress?: (n: number) => void) {
    const contents = await bytes(ROOT + '/download/v' + release.version + '/' + release.name, release.size, signal, request, progress)
    if (contents.length !== release.size || createHash('sha256').update(contents).digest('hex') !== release.sha256)
      throw new Error('Release checksum or size differs')
    const binary = await new Promise<Uint8Array>((ok, no) => gunzip(contents, { maxOutputLength: MAX * 2 }, (error, result) => error ? no(error) : ok(result)))
    signal.throwIfAborted()
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const temp = await mkdtemp(join(directory, 'download-'))
    try {
      const path = join(temp, 'shared-tsserver')
      await writeFile(path, binary, { flag: 'wx', mode: 0o700 })
      if ((await inspect(path, false)).version !== release.version) throw new Error('Release version differs')
      signal.throwIfAborted()
      await rename(temp, join(directory, 'v' + release.version))
    } finally { await rm(temp, { recursive: true, force: true }) }
  }
  function newer(next: string, current: string) {
    const a = next.split('.').map(Number), b = current.split('.').map(Number)
    return (a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!) > 0
  }
  function background(current: string) {
    if (checking || updateAt + DAY > clock()) return
    updateAt = clock()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)])
    checking = (async () => {
      const lock = join(directory, 'update.lock')
      await mkdir(lock, { mode: 0o700 })
      let state: State
      try {
        state = await read()
        if ((state.checked ?? 0) + DAY > updateAt) return
        signal.throwIfAborted()
        await save({ ...state, checked: updateAt })
      } finally { await rm(lock, { force: true, recursive: true }) }
      const release = await latest(signal)
      if (!newer(release.version, state.pending ?? current) || global()) return
      await install(release, signal)
      signal.throwIfAborted()
      await save({ ...await read(), pending: release.version })
    })().catch(() => {}).finally(() => { checking = undefined })
  }
  return {
    enabled: () => enabled,
    exclude(checkout: string) { if (checkouts.size < 64) checkouts.add(checkout) },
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
      for (const v of [state.pending, state.current]) {
        if (!v) continue
        try {
          const choice = await inspect(location(v), false)
          background(state.current ?? v)
          return choice
        } catch { /* A damaged executable cannot answer a review. */ }
      }
      status = { state: 'failed', reason: 'start' }
    },
    async started(choice: SharedServerChoice) {
      if (!enabled) return
      status = { state: 'ready', version: choice.version, installed: choice.installed }
      if (!choice.installed) {
        const state = await read()
        if (state.pending === choice.version)
          await save({ ...state, current: choice.version, pending: undefined })
      }
    },
    async failed(choice: SharedServerChoice) {
      if (!enabled) return
      status = { state: 'failed', reason: 'start' }
      if (!choice.installed) {
        const state = await read()
        if (state.pending === choice.version) {
          await save({ ...state, pending: undefined })
          await rm(join(directory, 'v' + choice.version), { recursive: true, force: true })
        }
      }
    },
    async action(action: SharedServerAction): Promise<SharedServerStatus> {
      if (!available || action === 'status') return status
      if (action === 'off' || action === 'cancel') {
        enabled = false
        plan = undefined
        controller.abort()
        await Promise.allSettled([running, checking])
        if (action === 'off') await rm(directory, { recursive: true, force: true })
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
        const state = await read()
        if (consent) {
          await install(consent, signal, (received) => { status = { state: 'download', ...consent, received } })
          signal.throwIfAborted()
          await save({ current: consent.version, checked: clock() })
          await options.onEnabled?.()
          signal.throwIfAborted()
          enabled = true
          plan = undefined
          status = { state: 'ready', version: consent.version, installed: false }
        } else if (state.current) {
          reason = 'start'
          await inspect(location(state.current), false)
          signal.throwIfAborted()
          await options.onEnabled?.()
          signal.throwIfAborted()
          enabled = true
          status = { state: 'ready', version: state.current, installed: false }
          background(state.current)
        } else {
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
