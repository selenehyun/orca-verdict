import { InvalidInstall, type SharedServerChoice, type sharedServerRelease } from './shared-server-release'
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
const PREFIX = 'file:///__tsd__/root/'
const reasons = new Set(['NOT_READY', 'PACKAGES_DIFFER', 'MEMORY_LIMIT', 'STOPPED', 'CANCELLED'])
type Position = { line: number; character: number }
type Range = { start: Position; end: Position }
type Location = { uri: string; range: Range } | { targetUri: string; targetSelectionRange: Range }

class ServerError extends Error {}

function rpc(socket: Socket) {
  let id = 0
  let input = ''
  const pending = new Map<string, { done(result: unknown): void; fail(error: Error): void }>()
  socket.on('error', () => socket.destroy())
  socket.on('close', () => {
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
    const socket = connect({ path }, () => {
      void (async () => {
        const after = await connectionFile(path, uid)
        signal.throwIfAborted()
        if (before.dev !== after.dev || before.ino !== after.ino || !samePeer(socket, uid))
          throw new ServerError('CONNECTION')
        resolve(rpc(socket))
      })().catch((error) => { reject(error); socket.destroy() })
        .finally(() => signal.removeEventListener('abort', cancel))
    })
    const cancel = () => (socket.destroy(), reject(signal.reason))
    signal.addEventListener('abort', cancel, { once: true })
    socket.on('close', () => (signal.removeEventListener('abort', cancel), resolve(undefined)))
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
  let active: SharedServerChoice | undefined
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
            if (active?.path === executable) active = undefined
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

  async function client(stop: AbortSignal, keep?: SharedServerChoice) {
    if (!release?.enabled()) throw new ServerError('NOT_READY')
    for (let attempt = 0; attempt < 2; attempt++) {
      const choice = await release.choose()
      if (!choice || choice.path === keep?.path) throw new ServerError('NOT_READY')
      let conn
      try {
        conn = await release.connect(choice, stop, async () => {
          try { return await connectServer(stop, choice.path, choice.home) }
          catch (error) {
            if (!(error instanceof ServerError) || error.message !== 'STOPPED') throw error
            return connectServer(stop, choice.path, choice.home)
          }
        })
      }
      catch (error) {
        if (stop.aborted) throw error
        release.failed()
        if (!(error instanceof InvalidInstall) || attempt) throw error
        continue
      }
      if (stop.aborted) {
        conn.close()
        stop.throwIfAborted()
      }
      active = choice
      return { socket: conn, choice }
    }
    throw new ServerError('NOT_READY')
  }

  let warmStop = new AbortController()
  function warm() {
    if (active || warming || !release.enabled()) return
    warming = client(AbortSignal.any([life, warmStop.signal])).then(({ socket }) => socket.close(), () => {}).finally(() => { warming = undefined })
  }

  const configs = new WeakMap<Source, { tree: Promise<Set<string>>; selected: Map<string, Promise<string | null | undefined>> }>()
  async function projectOf(source: Source, path: string, stop: AbortSignal) {
    let state = configs.get(source)
    if (!state) {
      const tree = source.tree(stop).then((files) => new Set(files))
      state = { tree, selected: new Map() }
      configs.set(source, state)
      void tree.catch(() => configs.delete(source))
    }
    const tree = await state.tree
    let selected = state.selected.get(path)
    if (!selected) {
      const ts = createRequire(import.meta.url)('../vendor/typescript/typescript.cjs')
      selected = committedProject(ts, source, tree, path, stop)
      state.selected.set(path, selected)
      const selectedPaths = state.selected
      void selected.catch(() => selectedPaths.delete(path))
    }
    const config = await selected
    if (config === null) throw new ServerError('PROJECT_SCOPE')
    return config
  }

  let requests = 0
  type View = { id: Promise<{ viewId: string; packagesDiffer: boolean }>; source: string }
  type Panel = { stop: AbortController; conn: ReturnType<typeof client>; views: Map<string, View> }
  const panels = new Map<string, Panel>()
  const dispose = (p: Panel) => {
    p.stop.abort()
    void p.conn.then(({ socket }) => socket.close(), () => {})
  }
  const close = (panel: string) => {
    const p = panels.get(panel)
    if (!p) return
    panels.delete(panel)
    dispose(p)
  }
  const open = (signal: AbortSignal, keep?: SharedServerChoice): Panel => {
    const stop = new AbortController()
    return { stop, conn: client(AbortSignal.any([signal, stop.signal]), keep), views: new Map() }
  }
  const show = (panel: string, p: Panel) => {
    panels.set(panel, p)
    const forget = () => { if (panels.get(panel) === p) panels.delete(panel) }
    void p.conn.then(({ socket }) => socket.onClose(forget), forget)
  }
  life.addEventListener('abort', () => { for (const panel of panels.keys()) close(panel) }, { once: true })

  return {
    close,
    warm,
    disable() {
      warmStop.abort()
      warmStop = new AbortController()
      active = undefined
      for (const panel of panels.keys()) close(panel)
    },
    enabled: () => release.enabled(),
    loaded: (panel: string, key: string) => panels.get(panel)?.views.has(key),
    async find(panel: string, key: string, source: Source, want: 'type' | 'definition', spot: SymbolSpot, stop: AbortSignal, loaded?: true, allowPackagesDiffer = false): Promise<SymbolAnswer | undefined> {
      // The server reports the projects it was asked to search, which does not prove coverage across the review.
      if (!release.enabled() || !/\.(?:[jt]sx?|[cm][jt]s)$/.test(spot.path)) return
      if (!source.sha || !/^[0-9a-f]{40}$/.test(source.sha) || !source.gitRoot || !source.disk) {
        if (source.sha) log('NOT_READY')
        return
      }
      const { sha, gitRoot, gitAlternate, disk } = source
      let p = panels.get(panel)
      let view: View | undefined
      const timeout = AbortSignal.timeout(30_000)
      requests++
      try {
        if (loaded && !p?.views.has(key)) return
        const config = await projectOf(source, spot.path, stop)
        stop.throwIfAborted()
        p = panels.get(panel)
        if (loaded && !p?.views.has(key)) return
        const answer = async (p: Panel, deadline = timeout): Promise<SymbolAnswer | undefined> => {
          const signal = AbortSignal.any([stop, p.stop.signal, deadline])
          const { socket: conn } = await p.conn
          signal.throwIfAborted()
          view = p.views.get(key)
          if (view?.source !== JSON.stringify([source.key, allowPackagesDiffer])) {
            if (loaded) return
            if (view) void view.id.then(({ viewId }) => conn.ask('closeView', { viewId }, timeout)).catch(() => {})
            const views = p.views
            const opening = AbortSignal.any([p.stop.signal, deadline])
            const id = run(gitRoot, ['rev-parse', '--absolute-git-dir'], [0], opening).then(async (dir) => {
              const opened = await conn.ask<{ viewId: string; packagesDiffer: boolean }>('openView', { gitDir: dir.trim(), commit: sha, checkout: disk, allowPackagesDiffer, ...(gitAlternate ? { alternate: gitAlternate } : {}) }, opening)
              if (!opened.viewId) throw new ServerError('PROTOCOL')
              return opened
            })
            view = { id, source: JSON.stringify([source.key, allowPackagesDiffer]) }
            views.set(key, view)
            void id.catch(() => { if (views.get(key)?.id === id) views.delete(key) })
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
          if (want === 'type') return { ...hoverAnswer(await conn.ask('hover', params, signal), spot.word, !!config), ...await notice() }
          const locations = await definitions() ?? []
          const warning = await notice(locations)
          if (!locations.length) return { state: 'none', ...warning }
          const targets = locations.map(location)
          const paths = [...new Set(targets.filter((at) => !at.library).map((at) => at.path))]
          if (targets.length && !paths.length) return targets[0]?.library ? { state: 'library', name: targets[0].library, ...warning } : { state: 'none', ...warning }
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
          return { state: 'found', places, ...warning, ...(self ? { self: true } : {}) }
        }
        if (!p) {
          p = open(life)
          show(panel, p)
        } else if (!loaded && want === 'definition' && requests === 1) {
          const { choice } = await p.conn
          if (await release.changed(choice) && panels.get(panel) === p && !stop.aborted) {
            const deadline = AbortSignal.timeout(WAIT)
            const next = open(AbortSignal.any([stop, p.stop.signal, deadline]), choice)
            try {
              const result = await answer(next, deadline)
              if (result && requests === 1 && panels.get(panel) === p && !stop.aborted) {
                show(panel, next)
                dispose(p)
                return result
              }
            } catch { /* Keep the existing review connected if the candidate cannot answer. */ }
            dispose(next)
          }
        }
        return await answer(p)
      } catch (error) {
        if (stop.aborted || p?.stop.signal.aborted) return { state: 'cancelled' }
        if (error instanceof ServerError && error.message === 'CANCELLED') return { state: 'cancelled' }
        if (error instanceof ServerError && error.message === 'STOPPED') {
          if (p?.views.get(key) === view) p?.views.delete(key)
        }
        log(error instanceof ServerError ? error.message : timeout.aborted ? 'TIMEOUT' : 'UNAVAILABLE')
        return
      } finally { requests-- }
    }
  }
}
