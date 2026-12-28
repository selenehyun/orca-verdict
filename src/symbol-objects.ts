// A small, private object store for on-demand symbol lookups. Nothing is checked out.
import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, lstat, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DATA_DIR } from './build.mjs'
import { endsGroup, execProgram, findPrograms, pathOr, programEnv } from './git'

const DELIMITER = process.platform === 'win32' ? ';' : ':'
const PACKS = 4
const PACK_BYTES = 64 * 1024 * 1024
const FETCH_MS = 10_000
const AGE_MS = 24 * 60 * 60 * 1000

export type ObjectStore = { path: string; alternate?: string; disk?: string }

const git = (path: string, args: string[], alternate?: string) => new Promise<string>((resolve, reject) =>
  execProgram('git', ['-C', path, ...args], { maxBuffer: 64_000, timeout: 1000, env: { PATH: process.env.PATH, HOME: homedir(), USERPROFILE: process.env.USERPROFILE, SystemRoot: process.env.SystemRoot, GIT_ALTERNATE_OBJECT_DIRECTORIES: alternate } }, (error, out) => error ? reject(error) : resolve(String(out).trim())))

async function borrowed(top: string | undefined, slug: string) {
  if (!top) return
  const name = slug.replaceAll('.', '[.]').replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)
  const urls = `^(https://github[.]com/|git@github[.]com:|ssh://git@github[.]com/)${name}([.]git)?/?$`
  const matches = await git(top, ['config', '--local', '--get-regexp', '^remote[.].*[.]url$', urls]).catch(() => '')
  if (!matches) return
  const alternate = await git(top, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']).catch(() => '')
  const shallow = await git(top, ['rev-parse', '--path-format=absolute', '--git-path', 'shallow']).catch(() => '')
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

function fetchPack(store: ObjectStore, slug: string, sha: string, account: string | undefined, signal: AbortSignal) {
  const { path, alternate } = store
  const gitPath = findPrograms('git', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], store.disk ? [store.disk, path] : [path])[0]
  if (!gitPath) return Promise.resolve(false)
  const ghDir = findPrograms('gh', pathOr(process.env.PATH), ['/opt/homebrew/bin', '/usr/local/bin'], store.disk ? [store.disk, path] : [path])[0]
  const env = programEnv(store.disk ? [store.disk, path] : [path], {
    PATH: [dirname(gitPath), ...(ghDir ? [dirname(ghDir)] : []), pathOr(process.env.PATH)].join(DELIMITER),
    HOME: homedir(), USERPROFILE: process.env.USERPROFILE, SystemRoot: process.env.SystemRoot,
    GH_CONFIG_DIR: process.env.GH_CONFIG_DIR, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0', GIT_ALTERNATE_OBJECT_DIRECTORIES: alternate
  })
  return new Promise<boolean>((done) => {
    if (signal.aborted) return done(false)
    const child = spawn(gitPath, [
      '-c', 'credential.interactive=never', '-c', 'credential.helper=', ...(account ? ['-c', 'credential.helper=!gh auth git-credential'] : []),
      '-c', 'http.followRedirects=false', '-c', 'fetch.unpackLimit=1',
      'fetch', '--depth=1', '--no-tags', '--no-recurse-submodules', '--no-auto-maintenance', '--no-write-fetch-head',
      `https://github.com/${slug}.git`, sha
    ], { cwd: path, env, detached: process.platform !== 'win32', stdio: 'ignore' })
    endsGroup(child)
    let stopped = false
    const stop = () => { if (!stopped) { stopped = true; child.kill('SIGKILL') } }
    const timer = setTimeout(stop, FETCH_MS)
    // shortcut: the incoming pack can grow between samples; reject it after exit too, use a transport with a strict byte bound if this grows large.
    const size = setInterval(() => { void bytes(join(path, 'objects')).then((n) => { if (n > PACK_BYTES) stop() }, () => {}) }, 150)
    signal.addEventListener('abort', stop, { once: true })
    child.on('error', () => stop())
    child.on('close', (code) => {
      clearTimeout(timer)
      clearInterval(size)
      signal.removeEventListener('abort', stop)
      done(code === 0 && !stopped && !signal.aborted)
    })
  })
}

export function objectStores(life: AbortSignal, inUse: (path: string) => boolean) {
  const root = join(homedir(), DATA_DIR, 'symbol-objects')
  const stores = new Map<string, ObjectStore>()
  const running = new Map<string, Promise<ObjectStore | undefined>>()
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
  })()
  life.addEventListener('abort', () => { void Promise.allSettled(running.values()).then(() => Promise.all([...stores.values()].map(({ path }) => remove(path)))) }, { once: true })

  return async (slug: string, sha: string, top: string | undefined, account: string | undefined, signal: AbortSignal, verify: () => Promise<void>) => {
    if (!/^[a-f0-9]{40}$/.test(sha)) return
    const key = JSON.stringify([slug, sha, top, account])
    const had = stores.get(key)
    if (had && await stat(had.path).then(() => true, () => false)) {
      stores.delete(key)
      stores.set(key, had)
      return had
    }
    stores.delete(key)
    while (running.has(slug)) {
      await running.get(slug)
      if (signal.aborted) return
      const stored = stores.get(key)
      if (stored) return stored
    }
    if (signal.aborted || (failed.get(key) ?? 0) > Date.now()) return
    const run = (async () => {
      if (stores.size + running.size >= PACKS) {
        const old = [...stores].find(([, store]) => !inUse(store.path))
        if (!old) return
        stores.delete(old[0])
        await remove(old[1].path)
      }
      await prepare()
      signal.throwIfAborted()
      const clone = await borrowed(top, slug)
      signal.throwIfAborted()
      const alternate = clone?.alternate
      const path = await mkdtemp(join(root, 'pack-'))
      try {
        await git(path, ['init', '--bare', '--template='])
        if (alternate && clone?.shallow) {
          const file = await lstat(clone.shallow).catch(() => undefined)
          if (file?.isFile() && file.size <= 1_000_000) {
            const shallow = await readFile(clone.shallow, 'utf8').catch(() => '')
            if (/^(?:[0-9a-f]{40}\n)+$/.test(shallow)) await writeFile(join(path, 'shallow'), shallow)
          }
        }
        const store = { path, alternate, disk: clone ? top : undefined }
        if (!await fetchPack(store, slug, sha, account, signal) || await bytes(join(path, 'objects')) > PACK_BYTES) return
        // Git only promotes a complete pack. The store is reusable only once the requested commit and its tree are readable.
        if (await git(path, ['cat-file', '-t', sha], alternate) !== 'commit') return
        const tree = await git(path, ['rev-parse', '--verify', `${sha}^{tree}`], alternate)
        if (!/^[a-f0-9]{40}$/.test(tree) || signal.aborted) return
        await verify()
        signal.throwIfAborted()
        stores.set(key, store)
        return store
      } finally {
        if (!stores.has(key)) await remove(path)
      }
    })().catch(() => undefined)
    const settled = run.then((store) => {
      if (!store && !signal.aborted) {
        failed.delete(key)
        failed.set(key, Date.now() + 60_000)
        if (failed.size > PACKS) failed.delete(failed.keys().next().value!)
      }
      return store
    }).finally(() => { running.delete(slug) })
    running.set(slug, settled)
    return settled
  }
}
