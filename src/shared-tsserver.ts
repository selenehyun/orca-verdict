import { ServerOff, type SharedServerChoice, type sharedServerRelease } from './shared-server-release'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { connect, type Socket } from 'node:net'
import { lstat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { isTreePath } from './format'
import type { SymbolAnswer, SymbolPackageNotice, SymbolPlace, SymbolSpot } from './protocol'
import type { Source } from './symbols'
import { run } from './git'
import { lockedPackageVersion, uniqueYarnPackageVersion } from './libraries'
import { committedProject } from './symbol-project.mjs'

const WAIT = 10_000
const PANEL_IDLE = 5 * 60_000
const PREFIX = 'file:///__tsd__/root/'
const reasons = new Set(['NOT_READY', 'PACKAGES_DIFFER', 'MEMORY_LIMIT', 'STOPPED', 'CANCELLED'])
type Position = { line: number; character: number }
type Range = { start: Position; end: Position }
type Location = { uri: string; range: Range } | { targetUri: string; targetSelectionRange: Range }

class ServerError extends Error {}

function rpc(socket: Socket) {
  let id = 0
  let closed = false
  let input = ''
  const pending = new Map<string, { done(result: unknown): void; fail(error: Error): void }>()
  socket.on('error', () => socket.destroy())
  socket.on('close', () => {
    closed = true
    for (const call of pending.values()) call.fail(new ServerError('STOPPED'))
  })
  socket.setEncoding('utf8').on('data', (chunk) => {
    input += chunk
    for (let end = input.indexOf('\n'); end >= 0; end = input.indexOf('\n')) {
      try {
        const { id, error, result } = JSON.parse(input.slice(0, end))
        if (error) pending.get(id)?.fail(new ServerError(reasons.has(error.data?.reason) ? error.data.reason : 'PROTOCOL'))
        else pending.get(id)?.done(result)
      } catch {
        return socket.destroy()
      }
      input = input.slice(end + 1)
    }
    if (input.length > 16 * 1024 * 1024) socket.destroy()
  })
  return {
    close: () => socket.destroy(),
    onClose: (closed: () => void) => socket.on('close', closed),
    ask<T>(method: string, params: object, signal: AbortSignal): Promise<T> {
      return new Promise((resolve, reject) => {
        signal.throwIfAborted()
        if (closed) throw new ServerError('STOPPED')
        const key = String(++id)
        const clean = () => {
          pending.delete(key)
          signal.removeEventListener('abort', cancel)
        }
        const cancel = () => {
          socket.write(JSON.stringify({ jsonrpc: '2.0', method: '$/cancelRequest', params: { id: key } }) + '\n')
          clean()
          reject(signal.reason)
        }
        pending.set(key, { done: (result) => (clean(), resolve(result as T)), fail: (error) => (clean(), reject(error)) })
        signal.addEventListener('abort', cancel, { once: true })
        socket.write(JSON.stringify({ jsonrpc: '2.0', id: key, method, params }) + '\n')
      })
    }
  }
}

async function connectionFile(path: string, uid: number) {
  const run = dirname(path)
  for (const dir of [run, dirname(run)]) {
    const info = await lstat(dir)
    if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o077))
      throw new ServerError('CONNECTION')
  }
  const info = await lstat(path)
  if (!info.isSocket() || info.uid !== uid || (info.mode & 0o077))
    throw new ServerError('CONNECTION')
  return info
}

let peerUID: ((fd: number) => number) | undefined
function samePeer(socket: Socket, uid: number) {
  if (!process.versions.bun) return true // Node's net API does not expose Unix peer credentials.
  const fd = (socket as Socket & { _handle?: { fd?: number } })._handle?.fd
  if (fd === undefined || fd < 0) return false
  if (!peerUID) {
    const { dlopen } = createRequire(import.meta.url)('bun:ffi') as {
      dlopen(path: string, spec: Record<string, { args: string[]; returns: string }>):
        { symbols: Record<string, (...args: (number | Int32Array)[]) => number> }
    }
    if (process.platform === 'darwin') {
      const { symbols } = dlopen('/usr/lib/libSystem.B.dylib', { getpeereid: { args: ['i32', 'ptr', 'ptr'], returns: 'i32' } })
      peerUID = (descriptor) => {
        const user = new Int32Array(1)
        return symbols.getpeereid!(descriptor, user, new Int32Array(1)) === 0 ? user[0]! : -1
      }
    } else {
      const { symbols } = dlopen('libc.so.6', { getsockopt: { args: ['i32', 'i32', 'i32', 'ptr', 'ptr'], returns: 'i32' } })
      peerUID = (descriptor) => {
        const credentials = new Int32Array(3)
        // Linux SOL_SOCKET, SO_PEERCRED; the returned ucred is pid, uid, gid.
        return symbols.getsockopt!(descriptor, 1, 17, credentials, new Int32Array([12])) === 0 ? credentials[1]! : -1
      }
    }
  }
  return peerUID(fd) === uid
}

async function dial(path: string, signal: AbortSignal): Promise<ReturnType<typeof rpc> | undefined> {
  const uid = process.geteuid?.() ?? process.getuid?.()
  if (uid === undefined) throw new ServerError('CONNECTION')
  const missing = (error: unknown) => (error as { code?: string }).code === 'ENOENT'
  const before = await connectionFile(path, uid).catch((error) => {
    if (!missing(error)) throw error
  })
  if (!before) return
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    let connected = false
    const socket = connect({ path }, () => {
      connected = true
      void (async () => {
        const after = await connectionFile(path, uid)
        signal.throwIfAborted()
        if (before.dev !== after.dev || before.ino !== after.ino || !samePeer(socket, uid))
          throw new ServerError('CONNECTION')
        resolve(rpc(socket))
      })().catch((error) => { reject(missing(error) ? new ServerError('STOPPED') : error); socket.destroy() })
        .finally(() => signal.removeEventListener('abort', cancel))
    })
    const cancel = () => (socket.destroy(), reject(signal.reason))
    signal.addEventListener('abort', cancel, { once: true })
    socket.on('close', () => {
      signal.removeEventListener('abort', cancel)
      if (connected) reject(new ServerError('STOPPED'))
      else resolve(undefined)
    })
    socket.on('error', () => socket.destroy())
  })
}

function hoverAnswer(result: { contents: { value: string } } | null, word: string, configured: boolean): SymbolAnswer {
  if (!result) {
    if (configured) return { state: 'none' }
    throw new ServerError('UNCERTAIN')
  }
  const match = /^```(?:typescript|javascript|ts|js)\r?\n([\s\S]*?)\r?\n```(?:\r?\n|$)/.exec(result.contents.value)
  if (!match) throw new ServerError('PROTOCOL')
  let signature = match[1].replace('module "/__tsd__/root/', 'module "')
  if (!configured && /(?:^|: )any(?:\[\])?$/.test(signature)) throw new ServerError('UNCERTAIN')
  if (signature.startsWith('(alias) ') && !/\nimport\s/.test(signature)) {
    signature = signature.replace(/^\(alias\) function /, '(alias) ') + '\nimport ' + word
  }
  return { state: 'type', signature, docs: result.contents.value.slice(match[0].length).trim().slice(0, 20_000) }
}

function location(at: Location) {
  const uri = 'uri' in at ? at.uri : at.targetUri
  const range = 'range' in at ? at.range : at.targetSelectionRange
  const path = uri.startsWith(PREFIX) ? uri.slice(PREFIX.length).split('/').map(decodeURIComponent).join('/') : ''
  const dependency = ('/' + path).split('/node_modules/')
  const library = !path ? 'TypeScript' : dependency.length > 1 ? dependency.at(-1) : undefined
  if (!library && (!isTreePath(path) || path.startsWith('\\'))) throw new ServerError('PROTOCOL')
  return { path, range, library: library && (library.replace(/^@types\//, '').match(/^(@[^/]+\/)?[^/]+/)?.[0] ?? library) }
}

export function sharedTypeScript(life: AbortSignal, log: (text: string) => void, release: ReturnType<typeof sharedServerRelease>) {
  if (!release || !['darwin', 'linux'].includes(process.platform)) return
  let warming: Promise<void> | undefined
  const launching = new Set<string>()
  async function connectServer(stop: AbortSignal, executable: string, home: string) {
    const path = join(home, '.shared-tsserver', 'run', 'server.sock')
    const signal = AbortSignal.any([stop, AbortSignal.timeout(WAIT)])
    let conn = await dial(path, signal)
    if (!conn) {
      let started = false
      while (!conn && !signal.aborted) {
        if (!started && !launching.has(path)) {
          started = true
          signal.throwIfAborted()
          launching.add(path)
          const child = spawn(executable, ['serve'], { cwd: homedir(), env: { ...release.launchEnv(executable), HOME: home }, detached: true, stdio: 'ignore' })
          const closed = () => {
            launching.delete(path)
          }
          child.on('error', closed)
          child.on('exit', closed)
          child.unref()
        }
        await new Promise((done) => setTimeout(done, 50))
        conn = await dial(path, signal)
      }
    }
    if (!conn) throw new ServerError('NOT_READY')
    try {
      if ((await conn.ask<{ version: number }>('hello', { version: 1 }, signal)).version !== 1) throw new ServerError('PROTOCOL')
      return conn
    } catch (error) {
      conn.close()
      throw error
    }
  }

  async function client(stop: AbortSignal) {
    if (!release?.enabled()) throw new ServerError('NOT_READY')
    let failed: SharedServerChoice | undefined
    for (let attempt = 0; attempt < 2; attempt++) {
      const choice = await release.choose(failed)
      if (!choice) throw new ServerError('NOT_READY')
      let conn
      try {
        conn = await release.connect(choice, stop, async (check) => {
          try { return await connectServer(stop, choice.path, choice.home) }
          catch (error) {
            if (!(error instanceof ServerError) || error.message !== 'STOPPED') throw error
            await check()
            return connectServer(stop, choice.path, choice.home)
          }
        })
      }
      catch (error) {
        if (stop.aborted || error instanceof ServerOff) throw error
        release.failed()
        if (attempt) throw error
        failed = choice
        continue
      }
      if (stop.aborted) {
        conn.close()
        stop.throwIfAborted()
      }
      return conn
    }
    throw new ServerError('NOT_READY')
  }

  let warmStop = new AbortController()
  function warm() {
    if (panels.size || warming || !release.enabled()) return
    warming = client(AbortSignal.any([life, warmStop.signal])).then((socket) => socket.close(), () => {}).finally(() => { warming = undefined })
  }

  const configs = new WeakMap<Source, { tree: Promise<Set<string>>; selected: Map<string, ReturnType<typeof committedProject>> }>()
  async function projectOf(source: Source, path: string, stop: AbortSignal) {
    let state = configs.get(source)
    if (!state) {
      const tree = source.tree(stop).then((files) => new Set(files))
      state = { tree, selected: new Map() }
      configs.set(source, state)
      void tree.catch(() => configs.delete(source))
    }
    const { tree, selected: paths } = state
    const files = await tree
    let selected = paths.get(path)
    if (!selected) {
      const ts = createRequire(import.meta.url)('../vendor/typescript/typescript.cjs')
      selected = committedProject(ts, source, files, path, stop)
      paths.set(path, selected)
    }
    const forget = () => { if (paths.get(path) === selected) paths.delete(path) }
    const project = await selected.catch((error) => { forget(); throw error })
    if (project === null) {
      forget()
      throw new ServerError('PROJECT_SCOPE')
    }
    return { project, forget }
  }

  type View = { id: Promise<{ viewId: string; packagesDiffer: boolean }>; commit: string }
  type Panel = {
    stop: AbortController; conn: ReturnType<typeof client>; views: Map<string, View>
    requests: number; idleAt: number; idle?: ReturnType<typeof setTimeout>
  }
  const panels = new Map<string, Panel>()
  const close = (panel: string) => {
    const p = panels.get(panel)
    if (!p) return
    panels.delete(panel)
    clearTimeout(p.idle)
    p.stop.abort()
    void p.conn.then((socket) => socket.close(), () => {})
  }
  life.addEventListener('abort', () => { for (const panel of panels.keys()) close(panel) }, { once: true })

  return {
    close,
    warm,
    disable() {
      warmStop.abort()
      warmStop = new AbortController()
      for (const panel of panels.keys()) close(panel)
    },
    enabled: () => release.enabled(),
    loaded: (panel: string, key: string) => [...(panels.get(panel)?.views.values() ?? [])].some((view) => view.commit === key),
    async find(panel: string, key: string, source: Source, want: 'type' | 'definition', spot: SymbolSpot, stop: AbortSignal, loaded?: true, allowPackagesDiffer = false): Promise<SymbolAnswer | undefined> {
      // The server reports the projects it was asked to search, which does not prove coverage across the review.
      if (!release.enabled() || !/\.(?:[jt]sx?|[cm][jt]s)$/.test(spot.path)) return
      if (!source.sha || !/^[0-9a-f]{40}$/.test(source.sha) || !source.gitRoot || !source.disk) {
        if (source.sha) log('NOT_READY')
        return
      }
      const { sha, gitRoot, gitAlternate, disk } = source
      const timeout = AbortSignal.timeout(30_000)
      const attempt = async (retry: boolean): Promise<SymbolAnswer | undefined> => {
        let p = panels.get(panel)
        let view: View | undefined
        let viewKey: string | undefined
        let retryView = false
        const hold = (current: Panel) => {
          clearTimeout(current.idle)
          current.requests++
        }
        if (loaded && !p) return
        if (p) hold(p)
        try {
          const preparing = AbortSignal.any(p ? [stop, p.stop.signal, life, timeout] : [stop, life, timeout])
          const { project, forget } = await projectOf(source, spot.path, preparing)
          const config = project?.config
          const checkInstallation = async () => {
            if (project?.unchanged && !(await project.unchanged().catch(() => false))) {
              forget()
              throw new ServerError('PROJECT_SCOPE')
            }
          }
          await checkInstallation()
          viewKey = JSON.stringify([key, source.key, allowPackagesDiffer, project?.installation && config, project?.installation])
          preparing.throwIfAborted()
          if (p && panels.get(panel) !== p) {
            retryView = true
            throw new ServerError('STOPPED')
          }
          if (!p) {
            p = panels.get(panel)
            if (!p) {
              const shutdown = new AbortController()
              const conn = client(shutdown.signal)
              const current: Panel = { stop: shutdown, conn, views: new Map(), requests: 0, idleAt: 0 }
              panels.set(panel, current)
              p = current
              const forget = () => {
                clearTimeout(current.idle)
                if (panels.get(panel) === current) panels.delete(panel)
              }
              void conn.then((socket) => socket.onClose(forget), forget)
            }
            hold(p)
          }
          const signal = AbortSignal.any([stop, p.stop.signal, timeout])
          const conn = await p.conn
          retryView = true
          signal.throwIfAborted()
          view = p.views.get(viewKey)
          if (!view) {
            if (loaded) return
            const views = p.views
            const openingKey = viewKey
            const opening = AbortSignal.any([p.stop.signal, timeout])
            const id = run(gitRoot, ['rev-parse', '--absolute-git-dir'], [0], opening).then(async (dir) => {
              const opened = await conn.ask<{ viewId: string; packagesDiffer: boolean }>('openView', { gitDir: dir.trim(), commit: sha, checkout: disk, allowPackagesDiffer, ...(gitAlternate ? { alternate: gitAlternate } : {}) }, opening)
              if (!opened.viewId) throw new ServerError('PROTOCOL')
              return opened
            })
            view = { id, commit: key }
            views.set(viewKey, view)
            void id.catch(() => { if (views.get(openingKey)?.id === id) views.delete(openingKey) })
            if (views.size > 2) {
              const oldest = views.keys().next().value!
              const past = views.get(oldest)!
              views.delete(oldest)
              void past.id.then(({ viewId }) => conn.ask('closeView', { viewId }, opening)).catch(() => {})
            }
          }
          const position = { line: spot.line - 1, character: spot.col - 1 }
          const { viewId, packagesDiffer } = await view.id
          if (packagesDiffer && !allowPackagesDiffer) throw new ServerError('PACKAGES_DIFFER')
          const params = { viewId, path: spot.path, position, ...(config ? { config } : {}) }
          const definitions = () => conn.ask<Location[] | null>('definition', params, signal)
          const confirmed = async <T>(answer: T) => {
            await checkInstallation()
            // A reply can stay valid after its socket closes.
            stop.throwIfAborted()
            p?.stop.signal.throwIfAborted()
            return answer
          }
          const notice = async (targets?: Location[] | null): Promise<{ packagesDiffer?: SymbolPackageNotice }> => {
            if (!packagesDiffer) return {}
            const choices = targets === undefined ? await definitions().catch(() => null) : targets
            const directories = new Set((choices ?? []).map((at) => {
              const uri = 'uri' in at ? at.uri : at.targetUri
              const path = uri.startsWith(PREFIX) ? decodeURIComponent(uri.slice(PREFIX.length)) : ''
              return /^(.*(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(path)?.[1]
            }))
            const [directory] = directories
            if (directories.size === 1 && directory && isTreePath(directory)) {
              const name = directory.split('node_modules/').at(-1)!
              const [lock, yarn] = await source.read(['package-lock.json', 'yarn.lock'], signal).catch(() => [])
              const expected = lock ? lockedPackageVersion(lock, directory, name) : yarn ? uniqueYarnPackageVersion(yarn, name) : undefined
              if (expected) {
                const installed = await conn.ask<{ name: string; version: string }>('packageVersion', {
                  ...params, path: directory + '/package.json'
                }, signal).catch(() => undefined)
                if (installed?.name === name && /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(installed.version) && installed.version !== expected)
                  return { packagesDiffer: { name, expected, installed: installed.version } }
              }
            }
            return { packagesDiffer: true }
          }
          if (want === 'type') return await confirmed({ ...hoverAnswer(await conn.ask('hover', params, signal), spot.word, !!config), ...await notice() })
          const locations = await definitions() ?? []
          const warning = await notice(locations)
          if (!locations.length) return await confirmed({ state: 'none', ...warning })
          const targets = locations.map(location)
          const paths = [...new Set(targets.filter((at) => !at.library).map((at) => at.path))]
          if (targets.length && !paths.length) return await confirmed(targets[0]?.library ? { state: 'library', name: targets[0].library, ...warning } : { state: 'none', ...warning })
          const texts = new Map<string, string[]>()
          for (let i = 0; i < paths.length; i += 32) {
            const batch = paths.slice(i, i + 32)
            const read = await source.read(batch, signal)
            batch.forEach((file, j) => texts.set(file, read[j]?.split(/\r?\n/) ?? []))
          }
          const rows = new Map<string, SymbolPlace>()
          let self = false
          for (const { path, range: { start, end }, library } of targets) {
            if (library) continue
            const text = texts.get(path)?.[start.line] ?? ''
            const name = text.slice(start.character, start.line === end.line ? end.character : undefined) || spot.word
            const place = { path, line: start.line + 1, col: start.character + 1, name, text: text.trim().slice(0, 200) }
            rows.set(JSON.stringify([path, place.line, place.col]), place)
            self ||= path === spot.path && position.line === start.line && position.character >= start.character && (end.line > start.line || position.character < end.character)
          }
          const places = [...rows.values()]
          return await confirmed({ state: 'found', places, ...warning, ...(self ? { self: true } : {}) })
        } catch (error) {
          if (stop.aborted) return { state: 'cancelled' }
          if (p?.stop.signal.aborted) return release.enabled() ? { state: 'cancelled' } : undefined
          if (error instanceof ServerOff) return
          if (error instanceof ServerError && error.message === 'CANCELLED') return { state: 'cancelled' }
          if (error instanceof ServerError && error.message === 'STOPPED') {
            if (viewKey && p?.views.get(viewKey) === view) p?.views.delete(viewKey)
            if (retry && retryView && !loaded && !timeout.aborted) throw error
          }
          log(error instanceof ServerError ? error.message : timeout.aborted ? 'TIMEOUT' : 'UNAVAILABLE')
          return
        } finally {
          if (p) {
            if (!loaded) p.idleAt = Date.now() + PANEL_IDLE
            if (--p.requests === 0 && p.idleAt && panels.get(panel) === p) {
              p.idle = setTimeout(() => {
                if (panels.get(panel) === p) close(panel)
              }, Math.max(0, p.idleAt - Date.now()))
              void (p.idle as unknown as { unref?: () => void }).unref?.()
            }
          }
        }
      }
      try { return await attempt(true) }
      catch (error) {
        if (!(error instanceof ServerError) || error.message !== 'STOPPED') throw error
        return attempt(false)
      }
    }
  }
}
