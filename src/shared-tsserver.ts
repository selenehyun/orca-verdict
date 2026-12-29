import type { SharedServerChoice, sharedServerRelease } from './shared-server-release'
import { sharedServerEnv } from './shared-server-release'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { connect, type Socket } from 'node:net'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { isTreePath } from './format'
import type { SymbolAnswer, SymbolPackageNotice, SymbolPlace, SymbolSpot } from './protocol'
import type { Source } from './symbols'
import { run } from './git'
import { lockedPackageVersion, uniqueYarnPackageVersion } from './libraries'
import { committedProject } from './symbol-project.mjs'

const WAIT = 10_000
const PAGE_ROWS = 200
const PREFIX = 'file:///__tsd__/root/'
const reasons = new Set(['NOT_READY', 'PACKAGES_DIFFER', 'MEMORY_LIMIT', 'STOPPED', 'CANCELLED'])
type Position = { line: number; character: number }
type Range = { start: Position; end: Position }
type Location = { uri: string; range: Range } | { targetUri: string; targetSelectionRange: Range }
type Page = { items: Location[]; nextCursor: string | null; truncated: boolean; incomplete: boolean; projects: string[] }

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

function dial(path: string, signal: AbortSignal): Promise<ReturnType<typeof rpc>> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const socket = connect({ path }, () => {
      signal.removeEventListener('abort', cancel)
      resolve(rpc(socket))
    })
    const cancel = () => (socket.destroy(), reject(signal.reason))
    signal.addEventListener('abort', cancel, { once: true })
    socket.on('close', () => (signal.removeEventListener('abort', cancel), reject(new ServerError('STOPPED'))))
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

export function sharedTypeScript(life: AbortSignal, log: (text: string) => void, release?: ReturnType<typeof sharedServerRelease>) {
  const binary = process.env.VERDICT_SHARED_TSSERVER
  if (binary && !isAbsolute(binary)) return
  if (!binary && !release || !['darwin', 'linux'].includes(process.platform)) return
  const override = binary
  let active: SharedServerChoice | undefined
  let warming: Promise<void> | undefined
  const launching = new Set<string>()
  async function connectServer(stop: AbortSignal, executable: string, home: string, existingOnly = false) {
    const path = join(home, '.shared-tsserver', 'run', 'server.sock')
    const signal = AbortSignal.any([stop, AbortSignal.timeout(WAIT)])
    let conn = await dial(path, signal).catch(() => undefined)
    if (!conn) {
      if (existingOnly) throw new ServerError('NOT_READY')
      signal.throwIfAborted()
      if (!launching.has(path)) {
        launching.add(path)
        const child = spawn(executable, ['serve'], { cwd: homedir(), env: { ...sharedServerEnv(executable), HOME: home }, detached: true, stdio: 'ignore' })
        const closed = () => {
          launching.delete(path)
          if (active?.path === executable) active = undefined
        }
        child.on('error', closed)
        child.on('exit', closed)
        child.unref()
      }
      while (!conn && !signal.aborted) {
        await new Promise((done) => setTimeout(done, 50))
        conn = await dial(path, signal).catch(() => undefined)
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
    if (override) return connectServer(stop, override, homedir())
    if (!release?.enabled()) throw new ServerError('NOT_READY')
    if (active) {
      const previous = active
      const connected = await connectServer(stop, previous.path, previous.home, true).catch(() => undefined)
      if (connected) return connected
      if (active === previous) active = undefined
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const choice = await release.choose()
      if (!choice) throw new ServerError('NOT_READY')
      let conn
      try { conn = await connectServer(stop, choice.path, choice.home) }
      catch (error) {
        active = undefined
        if (stop.aborted) throw error
        await release.failed(choice).catch(() => {})
        if (choice.installed || attempt) throw error
        continue
      }
      if (stop.aborted) {
        conn.close()
        stop.throwIfAborted()
      }
      active = choice
      void release.started(choice).catch(() => {})
      return conn
    }
    throw new ServerError('NOT_READY')
  }

  let warmStop = new AbortController()
  function warm() {
    if (override || active || warming || !release?.enabled()) return
    warming = client(AbortSignal.any([life, warmStop.signal])).then((conn) => conn.close(), () => {}).finally(() => { warming = undefined })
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

  let nextResume = 0
  type View = { id: Promise<{ viewId: string; packagesDiffer: boolean }>; source: string; refs: Promise<unknown>; page?: { resume: number; cursor: string; projects: string[] } }
  const panels = new Map<string, { stop: AbortController; conn: ReturnType<typeof client>; views: Map<string, View> }>()
  const close = (panel: string) => {
    const p = panels.get(panel)
    if (!p) return
    panels.delete(panel)
    p.stop.abort()
    void p.conn.then((conn) => conn.close(), () => {})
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
    enabled: () => !!override || release?.enabled() === true,
    loaded: (panel: string, key: string) => panels.get(panel)?.views.has(key),
    async find(panel: string, key: string, source: Source, want: 'type' | 'definition' | 'usages', spot: SymbolSpot, files: string[], stop: AbortSignal, loaded?: true, resume?: number, allowPackagesDiffer = false): Promise<{ answer: SymbolAnswer; rows?: SymbolPlace[] } | undefined> {
      if (!override && !release?.enabled() || !/\.(?:[jt]sx?|[cm][jt]s)$/.test(spot.path)) return
      if (!override && !active) {
        warm()
        return
      }
      if (!source.sha || !/^[0-9a-f]{40}$/.test(source.sha) || !source.gitRoot || !source.disk) {
        if (source.sha) log('NOT_READY')
        return
      }
      const { sha, gitRoot, gitAlternate, disk } = source
      let p = panels.get(panel)
      let view: View | undefined
      const timeout = AbortSignal.timeout(30_000)
      try {
        if (loaded && !p?.views.has(key)) return
        const config = await projectOf(source, spot.path, stop)
        stop.throwIfAborted()
        p = panels.get(panel)
        if (loaded && !p?.views.has(key)) return
        if (!p) {
          const shutdown = new AbortController()
          const conn = client(shutdown.signal)
          p = { stop: shutdown, conn, views: new Map() }
          panels.set(panel, p)
          void conn.then((socket) => socket.onClose(() => {
            if (panels.get(panel)?.conn === conn) panels.delete(panel)
          }), () => { if (panels.get(panel)?.conn === conn) panels.delete(panel) })
        }
        const signal = AbortSignal.any([stop, p.stop.signal, timeout])
        const conn = await p.conn
        signal.throwIfAborted()
        view = p.views.get(key)
        if (view?.source !== JSON.stringify([source.key, allowPackagesDiffer])) {
          if (loaded) return
          if (view) void view.id.then(({ viewId }) => conn.ask('closeView', { viewId }, timeout)).catch(() => {})
          const views = p.views
          const opening = AbortSignal.any([p.stop.signal, AbortSignal.timeout(30_000)])
          const id = run(gitRoot, ['rev-parse', '--absolute-git-dir'], [0], opening).then(async (dir) => {
            const opened = await conn.ask<{ viewId: string; packagesDiffer: boolean }>('openView', { gitDir: dir.trim(), commit: sha, checkout: disk, allowPackagesDiffer, ...(gitAlternate ? { alternate: gitAlternate } : {}) }, opening)
            if (!opened.viewId) throw new ServerError('PROTOCOL')
            return opened
          })
          view = { id, source: JSON.stringify([source.key, allowPackagesDiffer]), refs: Promise.resolve() }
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
        if (want === 'type') return { answer: { ...hoverAnswer(await conn.ask('hover', params, signal), spot.word, !!config), ...await notice() } }
        const take = async () => {
          if (want === 'definition') return await definitions() ?? []
          if (!config) throw new ServerError('PROJECT_SCOPE')
          const active = view!
          if (resume && active.page?.resume !== resume) throw new ServerError('STOPPED')
          let projects = active.page?.projects ?? []
          if (!resume) {
            const declarations = (await definitions() ?? []).map(location).filter((at) => !at.library)
            const declarationFiles = [...new Set(declarations.map((at) => at.path))]
            const text = declarationFiles.length ? await source.read(declarationFiles, signal) : []
            const exported = declarations.some((at) => {
              const lines = text[declarationFiles.indexOf(at.path)]?.split(/\r?\n/)
              return /^(?:export\b|\s*export\s)/.test(lines?.[at.range.start.line] ?? '')
            })
            const candidates = exported ? [...new Set([...files, ...await source.grep([spot.word], undefined, signal)])] : files
            if (candidates.length > 256) throw new ServerError('PROJECT_SCOPE')
            projects = [...new Set(await Promise.all(candidates.filter((file) => file !== spot.path && /\.[cm]?[jt]sx?$/.test(file))
              .map((file) => projectOf(source, file, signal))))].filter((name): name is string => !!name && name !== config).sort()
            if (projects.length > 15) throw new ServerError('PROJECT_SCOPE')
          }
          const page: Page = await conn.ask('references', {
            ...params, projects, pageSize: PAGE_ROWS, limit: 25000, ...(resume ? { cursor: active.page!.cursor } : {})
          }, signal)
          if (page.incomplete || page.truncated) throw new ServerError('PAGE_SCOPE')
          if (JSON.stringify(page.projects) !== JSON.stringify([config, ...projects])) throw new ServerError('PROJECT_SCOPE')
          active.page = page.nextCursor ? { resume: --nextResume, cursor: page.nextCursor, projects } : undefined
          return page.items
        }
        const result = want === 'usages' ? view.refs.then(take) : take()
        if (want === 'usages') view.refs = result.catch(() => {})
        const locations = await result
        const page = view.page
        const warning = await notice(want === 'definition' ? locations : undefined)
        if (want === 'definition' && !locations.length) return { answer: { state: 'none', ...warning } }
        const targets = locations.map(location)
        const paths = [...new Set(targets.filter((at) => !at.library).map((at) => at.path))]
        if (targets.length && !paths.length) return { answer: targets[0]?.library ? { state: 'library', name: targets[0].library, ...warning } : { state: 'none', ...warning } }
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
        if (want === 'definition') return { answer: { state: 'found', places, ...warning, ...(self ? { self: true } : {}) } }
        return { rows: places, answer: { state: 'found', sent: places.length, ...warning, ...(page ? { more: true, resume: page.resume } : {}) } }
      } catch (error) {
        if (stop.aborted || p?.stop.signal.aborted) return { answer: { state: 'cancelled' } }
        if (error instanceof ServerError && error.message === 'CANCELLED') return { answer: { state: 'cancelled' } }
        if (error instanceof ServerError && error.message === 'STOPPED') {
          if (p?.views.get(key) === view) p?.views.delete(key)
        }
        log(error instanceof ServerError ? error.message : timeout.aborted ? 'TIMEOUT' : 'UNAVAILABLE')
        return
      }
    }
  }
}
