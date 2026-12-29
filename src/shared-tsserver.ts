import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { connect, type Socket } from 'node:net'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { isTreePath } from './format'
import type { SymbolAnswer, SymbolPlace, SymbolSpot } from './protocol'
import type { Source } from './symbols'
import { run } from './git'
import { committedProject } from './symbol-project.mjs'

const WAIT = 10_000
const PAGE_ROWS = 200
const CONFIG = /(?:^|\/)(?:ts|js)config\.json$/
const PREFIX = 'file:///__tsd__/root/'
const reasons = new Set(['NOT_READY', 'PACKAGES_DIFFER', 'MEMORY_LIMIT', 'STOPPED', 'CANCELLED'])
type Position = { line: number; character: number }
type Range = { start: Position; end: Position }
type Location = { uri: string; range: Range } | { targetUri: string; targetSelectionRange: Range }
type Page = { items: Location[]; nextCursor: string | null; truncated: boolean }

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

export function sharedTypeScript(life: AbortSignal, log: (text: string) => void) {
  const binary = process.env.VERDICT_SHARED_TSSERVER
  if (!binary || !isAbsolute(binary) || !['darwin', 'linux'].includes(process.platform)) return
  const path = join(homedir(), '.shared-tsserver', 'run', 'server.sock')
  let launched = false
  async function client(stop: AbortSignal) {
    const signal = AbortSignal.any([stop, AbortSignal.timeout(WAIT)])
    let conn = await dial(path, signal).catch(() => undefined)
    if (!conn) {
      signal.throwIfAborted()
      if (!launched) {
        launched = true
        const child = spawn(binary!, ['serve'], { cwd: homedir(), detached: true, stdio: 'ignore' })
        child.on('error', () => { launched = false })
        child.on('exit', () => { launched = false })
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

  const configs = new WeakMap<Source, { tree: Promise<Set<string>>; selected: Map<string, Promise<string | null | undefined>> }>()
  async function projectOf(source: Source, path: string, want: string, stop: AbortSignal) {
    let state = configs.get(source)
    if (!state) {
      const tree = source.tree(stop).then((files) => new Set(files))
      state = { tree, selected: new Map() }
      configs.set(source, state)
      void tree.catch(() => configs.delete(source))
    }
    const tree = await state.tree
    if (want === 'usages') {
      if ([...tree].filter((file) => CONFIG.test(file)).length !== 1) throw new ServerError('PROJECT_SCOPE')
      return undefined
    }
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

  type View = { id: Promise<string>; source: string; refs: Promise<unknown> }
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
    loaded: (panel: string, key: string) => panels.get(panel)?.views.has(key),
    async find(panel: string, key: string, source: Source, want: 'type' | 'definition' | 'usages', spot: SymbolSpot, first: string[], stop: AbortSignal, loaded?: true): Promise<{ answer: SymbolAnswer; rows?: SymbolPlace[] } | undefined> {
      if (!/\.(?:[jt]sx?|[cm][jt]s)$/.test(spot.path)) return
      if (!source.sha || !/^[0-9a-f]{40}$/.test(source.sha) || !source.gitRoot || !source.disk) {
        if (source.sha) log('NOT_READY')
        return
      }
      const { sha, gitRoot, disk } = source
      let p = panels.get(panel)
      let view: View | undefined
      const timeout = AbortSignal.timeout(30_000)
      try {
        if (loaded && !p?.views.has(key)) return
        const config = await projectOf(source, spot.path, want, stop)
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
        if (view?.source !== source.key) {
          if (loaded) return
          if (view) void view.id.then((viewId) => conn.ask('closeView', { viewId }, timeout)).catch(() => {})
          const views = p.views
          const opening = AbortSignal.any([p.stop.signal, AbortSignal.timeout(30_000)])
          const id = run(gitRoot, ['rev-parse', '--absolute-git-dir'], [0], opening).then(async (dir) => {
            const { viewId } = await conn.ask<{ viewId: string }>('openView', { gitDir: dir.trim(), commit: sha, checkout: disk }, opening)
            if (!viewId) throw new ServerError('PROTOCOL')
            return viewId
          })
          view = { id, source: source.key, refs: Promise.resolve() }
          views.set(key, view)
          void id.catch(() => { if (views.get(key)?.id === id) views.delete(key) })
          if (views.size > 2) {
            const oldest = views.keys().next().value!
            const past = views.get(oldest)!
            views.delete(oldest)
            void past.id.then((viewId) => conn.ask('closeView', { viewId }, opening)).catch(() => {})
          }
        }
        const position = { line: spot.line - 1, character: spot.col - 1 }
        const params = { viewId: await view.id, path: spot.path, position, ...(config ? { config } : {}) }
        if (want === 'type') return { answer: hoverAnswer(await conn.ask('hover', params, signal), spot.word, !!config) }
        const take = async () => {
          const definitions = await conn.ask<Location[] | null>('definition', params, signal) ?? []
          if (!definitions.length && !config) throw new ServerError('UNCERTAIN')
          if (want === 'definition') return definitions
          if (definitions.every((at) => location(at).library)) return definitions
          // The compiler also calls an import alias a declaration. The review counts aliases as usages.
          const declarations = new Set(definitions.map((at) => {
            const { path, range: { start } } = location(at)
            return JSON.stringify([path, start])
          }))
          const page: Page = await conn.ask('references', { ...params, includeDeclaration: true, pageSize: PAGE_ROWS, limit: PAGE_ROWS }, signal)
          // Legacy owns paging whenever its first page or search-time limit could be reached. Resume tokens stay with that engine.
          if (page.nextCursor || page.truncated || page.items.length >= PAGE_ROWS) throw new ServerError('PAGE_SCOPE')
          return page.items.filter((at) => {
            const { path, range: { start } } = location(at)
            return !declarations.has(JSON.stringify([path, start]))
          })
        }
        const result = want === 'usages' ? view.refs.then(take) : take()
        if (want === 'usages') view.refs = result.catch(() => {})
        const locations = await result
        if (want === 'definition' && !locations.length) return { answer: { state: 'none' } }
        const targets = locations.map(location)
        const paths = [...new Set(targets.filter((at) => !at.library).map((at) => at.path))]
        if (targets.length && !paths.length) return { answer: targets[0]?.library ? { state: 'library', name: targets[0].library } : { state: 'none' } }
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
        if (want === 'definition') return { answer: { state: 'found', places, ...(self ? { self: true } : {}) } }
        const order = new Map(first.map((file, i) => [file, i]))
        places.sort((a, b) => (order.get(a.path) ?? Infinity) - (order.get(b.path) ?? Infinity) || a.path.localeCompare(b.path) || a.line - b.line || a.col - b.col)
        return { rows: places, answer: { state: 'found', sent: places.length } }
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
