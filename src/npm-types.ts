import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { gunzip } from 'node:zlib'
import { DATA_DIR } from './build.mjs'
import { npmTypeUrl, type LockedType } from './npm-type-locks'

const MiB = 1024 ** 2
const DAY = 86_400_000
const decode = new TextDecoder()
const fileName = /^(?:[\w@.+ -]+\/)*(?:[\w@.+ -]+)$/
const declaration = /\.d\.[cm]?ts$/
const safePath = (path: string) => fileName.test(path) && !path.split('/').some((part) => part === '.' || part === '..')
export type TypeFiles = Record<string, string>

export async function unpackTypes(bytes: Uint8Array, { name, version }: LockedType): Promise<TypeFiles> {
  const tar = await new Promise<Uint8Array>((resolve, reject) => gunzip(bytes, { maxOutputLength: 24 * MiB }, (error, out) => error ? reject(error) : resolve(out)))
  const files: TypeFiles = Object.create(null)
  const seen = new Set<string>()
  const text = (start: number, size: number) => decode.decode(tar.subarray(start, start + size)).split('\0')[0]!
  let kept = 0
  let root: string | undefined
  for (let at = 0; at + 512 <= tar.length; ) {
    if (tar.subarray(at, at + 512).every((byte) => byte === 0)) {
      const manifest = JSON.parse(files['package.json'] ?? 'null')
      if (manifest?.name !== name || manifest.version !== version) throw new Error('Package identity differs')
      return files
    }
    const prefix = text(at + 345, 155)
    const path = (prefix ? prefix + '/' : '') + text(at, 100)
    const kind = tar[at + 156]
    const normalized = kind === 53 ? path.replace(/\/$/, '') : path
    const first = normalized.split('/')[0]
    if (first !== 'package' && first !== name.split('/').at(-1)) throw new Error('Unexpected tar root')
    root ??= first
    if (root !== first) throw new Error('Multiple tar roots')
    if (seen.size >= 2048 || seen.has(normalized) || !safePath(normalized) ||
        !(normalized.startsWith(root + '/') || kind === 53 && normalized === root) || ![0, 48, 53].includes(kind!))
      throw new Error('Invalid tar entry')
    seen.add(normalized)
    const sizeText = text(at + 124, 12).trim()
    const size = /^[0-7]+$/.test(sizeText) ? Number.parseInt(sizeText, 8) : NaN
    const start = at + 512
    if (!Number.isSafeInteger(size) || start + size > tar.length) throw new Error('Invalid tar size')
    const relative = normalized.slice(root.length + 1)
    if (kind !== 53 && (relative === 'package.json' || declaration.test(relative))) {
      if (Object.keys(files).length >= 400 || size > 512 * 1024 || (kept += size) > 6 * MiB) throw new Error('Too many declaration bytes')
      files[relative] = decode.decode(tar.subarray(start, start + size))
    }
    at = start + Math.ceil(size / 512) * 512
  }
  throw new Error('Incomplete tar archive')
}

async function bytesAt(url: string, limit: number, signal: AbortSignal, get: typeof fetch) {
  let response: Response
  try {
    response = await get(url, { redirect: 'error', credentials: 'omit', signal })
  } catch {
    throw new TypeError('Registry unavailable')
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    if (response.status >= 500 || response.status === 429) throw new TypeError('Registry unavailable')
    throw new Error('Registry refused package')
  }
  const parts: Uint8Array[] = []
  let size = 0
  for await (const bytes of response.body) {
    if ((size += bytes.length) > limit) throw new Error('Package exceeds size limit')
    parts.push(bytes)
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const part of parts) { bytes.set(part, at); at += part.length }
  return bytes
}

async function download(pkg: LockedType, stop: AbortSignal, get: typeof fetch) {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(5000)])
  let integrity = pkg.integrity
  if (pkg.metadata) {
    const endpoint = `https://registry.npmjs.org/${encodeURIComponent(pkg.name)}/${encodeURIComponent(pkg.version)}`
    const meta = JSON.parse(decode.decode(await bytesAt(endpoint, MiB, signal, get)))
    if (meta?.name !== pkg.name || meta?.version !== pkg.version) throw new Error('Registry identity differs')
    integrity = meta.dist?.integrity
  }
  if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity ?? '')) throw new Error('No SHA-512 integrity')
  const archive = await bytesAt(npmTypeUrl(pkg), 4 * MiB, signal, get)
  if (integrity !== 'sha512-' + createHash('sha512').update(archive).digest('base64')) throw new Error('Package integrity differs')
  signal.throwIfAborted()
  return unpackTypes(archive, pkg)
}

export function npmTypesCache(directory = join(homedir(), DATA_DIR, 'npm-types-v1'), get: typeof fetch = fetch) {
  let active = new AbortController()
  let tail: Promise<unknown> = Promise.resolve()
  const failures = new Map<string, number>()
  const enqueue = <T>(work: () => Promise<T>) => {
    const run = tail.then(work)
    tail = run.catch(() => {})
    return run
  }
  async function owned(path: string, folder: boolean) {
    const info = await lstat(path)
    if ((folder ? !info.isDirectory() : !info.isFile() || info.nlink !== 1) ||
        process.getuid && info.uid !== process.getuid() || info.mode & (folder ? 0o022 : 0o077)) throw new Error('Unsafe cache path')
    return info
  }
  return {
    off() {
      active.abort()
      active = new AbortController()
      failures.clear()
      return enqueue(async () => {
        await owned(dirname(directory), true)
        await rm(directory, { recursive: true, force: true })
      }).catch(() => {})
    },
    get(pkg: LockedType, signal: AbortSignal, started: () => void = () => {}) {
      const stop = AbortSignal.any([active.signal, signal])
      const key = createHash('sha256').update(JSON.stringify(pkg)).digest('hex')
      const file = join(directory, key + '.json')
      return enqueue(async () => {
        stop.throwIfAborted()
        if ((failures.get(key) ?? 0) > Date.now()) return
        await mkdir(dirname(directory), { recursive: true, mode: 0o700 })
        await owned(dirname(directory), true)
        await mkdir(directory, { mode: 0o700 }).catch((error) => { if (error.code !== 'EEXIST') throw error })
        await owned(directory, true)
        const had = await owned(file, false).then((info) => info.size <= 12 * MiB && Date.now() - info.mtimeMs < 30 * DAY ? readFile(file, 'utf8') : undefined, () => undefined)
        if (had) {
          const files = JSON.parse(had) as TypeFiles
          const entries = Object.entries(files)
          const manifest = JSON.parse(files['package.json'] ?? 'null')
          if (manifest?.name === pkg.name && manifest.version === pkg.version && entries.length <= 400 &&
              entries.every(([path, value]) => safePath(path) && (path === 'package.json' || declaration.test(path)) && typeof value === 'string')) {
            stop.throwIfAborted()
            await utimes(file, new Date(), new Date()).catch(() => {})
            return files
          }
        }
        started()
        try {
          const files = await download(pkg, stop, get)
          stop.throwIfAborted()
          const tmp = join(directory, randomUUID() + '.tmp')
          try {
            await writeFile(tmp, JSON.stringify(files), { flag: 'wx', mode: 0o600 })
            stop.throwIfAborted()
            await rename(tmp, file)
          } finally { await rm(tmp, { force: true }) }
          const all = await Promise.all((await readdir(directory)).filter((name) => /^[a-f0-9]{64}\.json$/.test(name)).map(async (name) => {
            const path = join(directory, name)
            const info = await owned(path, false).catch(() => undefined)
            return { path, size: info?.size ?? 0, used: info?.mtimeMs ?? 0 }
          }))
          let size = 0
          for (const item of all.sort((a, b) => b.used - a.used)) if ((size += item.size) > 128 * MiB || Date.now() - item.used > 30 * DAY) await rm(item.path, { force: true })
          stop.throwIfAborted()
          return files
        } catch (error) {
          if (!stop.aborted) {
            if (failures.size >= 256) failures.delete(failures.keys().next().value!)
            failures.set(key, error instanceof TypeError ? Date.now() + 30_000 : Infinity)
          }
          return undefined
        }
      })
    }
  }
}
