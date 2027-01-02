// A small, private object store for on-demand symbol lookups. Nothing is checked out.
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, lstat, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DATA_DIR } from './build.mjs'
import { endsGroup, execProgram, findPrograms, pathOr, programEnv, run } from './git'

const DELIMITER = process.platform === 'win32' ? ';' : ':'
const PACKS = 4
const PACK_BYTES = 64 * 1024 * 1024
const FETCH_MS = 60_000
const AGE_MS = 24 * 60 * 60 * 1000

export type ObjectStore = { path: string; alternate?: string; disk?: string; account?: string; avoid?: string }
export type FetchResult = ObjectStore | 'limit' | 'fetch' | undefined
export const storeEnv = (alternate?: string, avoid?: string) => programEnv(avoid ? [avoid] : [], {
  PATH: process.env.PATH, HOME: homedir(), USERPROFILE: process.env.USERPROFILE, SystemRoot: process.env.SystemRoot,
  GIT_ALTERNATE_OBJECT_DIRECTORIES: alternate, GIT_NO_LAZY_FETCH: '1',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_NOSYSTEM: '1'
})

const git = (path: string, args: string[], alternate: string | undefined, avoid: string | undefined) => new Promise<string>((resolve, reject) =>
  execProgram('git', ['-C', path, ...args], { maxBuffer: 64_000, timeout: 1000, env: storeEnv(alternate, avoid), avoid: avoid ? [avoid] : [] }, (error, out) => error ? reject(error) : resolve(String(out).trim())))

async function borrowed(top: string | undefined, slug: string) {
  if (!top) return
  const name = slug.replaceAll('.', '[.]').replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)
  const urls = `^(https://github[.]com/|git@github[.]com:|ssh://git@github[.]com/)${name}([.]git)?/?$`
  const matches = await run(top, ['config', '--local', '--get-regexp', '^remote[.].*[.]url$', urls]).catch(() => '')
  if (!matches) return
  if (await run(top, ['config', '--local', '--name-only', '--get-regexp', '^remote[.].*[.]promisor$']).catch(() => '')) return {}
  const alternate = await run(top, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']).then((path) => path.trim()).catch(() => '')
  const shallow = await run(top, ['rev-parse', '--path-format=absolute', '--git-path', 'shallow']).then((path) => path.trim()).catch(() => '')
  return { alternate: alternate && !alternate.includes(DELIMITER) ? alternate : undefined, shallow }
}

async function bytes(path: string): Promise<number> {
  const entries = await readdir(path, { withFileTypes: true })
  const sizes = await Promise.all(entries.map((e) => {
    const at = join(path, e.name)
    return e.isDirectory() ? bytes(at) : stat(at).then((s) => s.size)
  }))
  return sizes.reduce((sum, n) => sum + n, 0)
}

function fetchPack(store: ObjectStore, slug: string, sha: string, top: string | undefined, signal: AbortSignal) {
  const { path, alternate, account } = store
  const avoid = top ? [top, path] : [path]
  const gitPath = findPrograms('git', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], avoid)[0]
  if (!gitPath) return Promise.resolve('fetch' as const)
  const ghPath = findPrograms('gh', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], avoid)[0]
  if (account && !ghPath) return Promise.resolve('fetch' as const)
  const helper = account && ghPath ? `credential.helper=!'${ghPath.replaceAll("'", "'\\''")}' auth git-credential` : undefined
  const env = programEnv(avoid, {
    ...storeEnv(alternate),
    PATH: [dirname(gitPath), pathOr(process.env.PATH)].join(DELIMITER),
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, APPDATA: process.env.APPDATA ?? process.env.AppData,
    HTTPS_PROXY: process.env.HTTPS_PROXY, https_proxy: process.env.https_proxy,
    NO_PROXY: process.env.NO_PROXY, no_proxy: process.env.no_proxy,
    GH_CONFIG_DIR: process.env.GH_CONFIG_DIR, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1',
    GIT_TERMINAL_PROMPT: '0'
  })
  return new Promise<true | 'limit' | 'fetch'>((done) => {
    if (signal.aborted) return done('fetch')
    const child = spawn(gitPath, [
      '-c', 'credential.interactive=never', '-c', 'credential.helper=', ...(helper ? ['-c', helper] : []),
      '-c', 'http.followRedirects=false', '-c', 'fetch.unpackLimit=1',
      'fetch', '--depth=1', '--no-tags', '--no-recurse-submodules', '--no-auto-maintenance', '--no-write-fetch-head',
      `https://github.com/${slug}.git`, sha
    ], { cwd: path, env, detached: process.platform !== 'win32', stdio: 'ignore' })
    endsGroup(child)
    let stopped: 'limit' | 'fetch' | undefined
    const stop = (why: 'limit' | 'fetch') => { if (!stopped) { stopped = why; child.kill('SIGKILL') } }
    const cancel = () => stop('fetch')
    const timer = setTimeout(() => stop('limit'), FETCH_MS)
    // shortcut: the incoming pack can grow between samples; reject it after exit too, use a transport with a strict byte bound if this grows large.
    const size = setInterval(() => { void bytes(join(path, 'objects')).then((n) => { if (n > PACK_BYTES) stop('limit') }, () => {}) }, 150)
    signal.addEventListener('abort', cancel, { once: true })
    child.on('error', cancel)
    child.on('close', (code) => {
      clearTimeout(timer)
      clearInterval(size)
      signal.removeEventListener('abort', cancel)
      done(stopped ?? (code === 0 && !signal.aborted ? true : 'fetch'))
    })
  })
}

export function objectStores(life: AbortSignal, inUse: (path: string) => boolean) {
  const root = join(homedir(), DATA_DIR, 'symbol-objects')
  const stores = new Map<string, ObjectStore>()
  const running = new Map<string, Promise<FetchResult>>()
  const limited = new Set<string>()
  const failed = new Map<string, number>()
  let sweep: Promise<void> | undefined
  const remove = (path: string) => rm(path, { recursive: true, force: true }).catch(() => {})
  const prepare = () => sweep ??= (async () => {
    await mkdir(root, { recursive: true, mode: 0o700 })
    for (const d of await readdir(root, { withFileTypes: true })) {
      if (!d.isDirectory() || !d.name.startsWith('pack-')) continue
      const path = join(root, d.name)
      const info = await stat(path).catch(() => undefined)
      if (info && Date.now() - info.mtimeMs > AGE_MS) await remove(path)
    }
  })().catch((error) => { sweep = undefined; throw error })
  life.addEventListener('abort', () => { void Promise.allSettled(running.values()).then(() => Promise.all([...stores.values()].map(({ path }) => remove(path)))) }, { once: true })

  const keyOf = (slug: string, sha: string, top: string | undefined) => JSON.stringify([slug, sha, top])
  const ready = async (slug: string, sha: string, top: string | undefined) => {
    const key = keyOf(slug, sha, top)
    const had = stores.get(key)
    if (!had || !await stat(had.path).then(() => true, () => false)) return
    stores.delete(key)
    stores.set(key, had)
    const now = new Date()
    await utimes(had.path, now, now).catch(() => {})
    return had
  }
  /** `asked`: keeps a fetch from being started. One that runs goes on: others can wait for it, and its pack is kept. */
  const start = async (slug: string, sha: string, top: string | undefined, identify: () => Promise<string | undefined>, verify: (account?: string) => Promise<void>, asked?: AbortSignal): Promise<FetchResult> => {
    if (!/^[a-f0-9]{40}$/.test(sha)) return 'fetch'
    const key = keyOf(slug, sha, top)
    const limitKey = JSON.stringify([slug, top])
    for (const [k, until] of failed) if (until <= Date.now()) failed.delete(k)
    const had = await ready(slug, sha, top)
    if (had) return had
    stores.delete(key)
    while (running.has(slug)) {
      await running.get(slug)
      if (life.aborted || asked?.aborted) return
      const stored = stores.get(key)
      if (stored) return stored
    }
    if (life.aborted || asked?.aborted) return
    if (limited.has(limitKey)) return 'limit'
    if ((failed.get(key) ?? 0) > Date.now()) return 'fetch'
    const run = (async (): Promise<FetchResult> => {
      if (stores.size + running.size >= PACKS) {
        const old = [...stores].find(([, store]) => !inUse(store.path))
        if (!old) return
        stores.delete(old[0])
        await remove(old[1].path)
      }
      await prepare()
      life.throwIfAborted()
      const clone = await borrowed(top, slug)
      life.throwIfAborted()
      const alternate = clone?.alternate
      const account = await identify()
      if (asked?.aborted) return
      const path = await mkdtemp(join(root, 'pack-'))
      try {
        await git(path, ['init', '--bare', '--template='], undefined, top)
        if (alternate && clone?.shallow) {
          const file = await lstat(clone.shallow).catch(() => undefined)
          if (file?.isFile() && file.size <= 1_000_000) {
            const shallow = await readFile(clone.shallow, 'utf8').catch(() => '')
            if (/^(?:[0-9a-f]{40}\n)+$/.test(shallow)) await writeFile(join(path, 'shallow'), shallow)
          }
        }
        const store = { path, alternate, disk: clone ? top : undefined, account, avoid: top }
        if (asked?.aborted) return
        const result = await fetchPack(store, slug, sha, top, life)
        if (result !== true) return result
        if (await bytes(join(path, 'objects')) > PACK_BYTES) return 'limit'
        // Git only promotes a complete pack. The store is reusable only once the requested commit and its tree are readable.
        if (await git(path, ['cat-file', '-t', sha], alternate, top) !== 'commit') return
        const tree = await git(path, ['rev-parse', '--verify', `${sha}^{tree}`], alternate, top)
        if (!/^[a-f0-9]{40}$/.test(tree) || life.aborted) return 'fetch'
        await verify(account)
        life.throwIfAborted()
        stores.set(key, store)
        return store
      } finally {
        if (!stores.has(key)) await remove(path)
      }
    })().catch(() => 'fetch' as const)
    const settled = run.then((store) => {
      if (store === 'limit') limited.add(limitKey)
      if (store === 'fetch' && !life.aborted) failed.set(key, Date.now() + 60_000)
      return store
    }).finally(() => { running.delete(slug) })
    running.set(slug, settled)
    return settled
  }
  return { ready, start }
}
