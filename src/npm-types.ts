import type { NpmTypeCause } from './protocol'
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { gunzip } from 'node:zlib'
import { DownloadRefusal, downloadBytes } from './libraries'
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
      if (Object.keys(files).length >= 400 || size > 512 * 1024 || (kept += size) > 6 * MiB) throw new TypesLimit('Too many declaration bytes')
      files[relative] = decode.decode(tar.subarray(start, start + size))
    }
    at = start + Math.ceil(size / 512) * 512
  }
  throw new Error('Incomplete tar archive')
}

class PackageRefusal extends Error {}
class TypesLimit extends Error {}

async function download(pkg: LockedType, stop: AbortSignal, get: typeof fetch) {
  const signal = AbortSignal.any([stop, AbortSignal.timeout(5000)])
  let integrity = pkg.integrity
  if (pkg.metadata) {
    const endpoint = `https://registry.npmjs.org/${encodeURIComponent(pkg.name)}/${encodeURIComponent(pkg.version)}`
    const meta = JSON.parse(decode.decode(await downloadBytes(endpoint, MiB, signal, get)))
    if (meta?.name !== pkg.name || meta?.version !== pkg.version) throw new PackageRefusal('Registry identity differs')
    integrity = meta.dist?.integrity
  }
  if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity ?? '')) throw new PackageRefusal('No SHA-512 integrity')
  const archive = await downloadBytes(npmTypeUrl(pkg), 4 * MiB, signal, get)
  if (decode.decode(archive.subarray(0, 128)).trimStart().startsWith('<')) throw new Error('Registry returned HTML')
  if (integrity !== 'sha512-' + createHash('sha512').update(archive).digest('base64')) throw new PackageRefusal('Package integrity differs')
  signal.throwIfAborted()
  return unpackTypes(archive, pkg).catch((error: Error & { code?: string }) => {
    if (error instanceof TypesLimit || error.code === 'ERR_BUFFER_TOO_LARGE') throw new TypesLimit(error.message)
    throw new PackageRefusal(error.message)
  })
}

export function npmTypesCache(directory = join(homedir(), DATA_DIR, 'npm-types-v1'), get: typeof fetch = fetch) {
  let active = new AbortController()
  let tail: Promise<unknown> = Promise.resolve()
  const failures = new Map<string, NpmTypeCause>()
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
    get(pkg: LockedType, signal: AbortSignal, started: () => void = () => {}, report: (reason: NpmTypeCause) => void = () => {}) {
      const stop = AbortSignal.any([active.signal, signal])
      const key = createHash('sha256').update(JSON.stringify(pkg)).digest('hex')
      const file = join(directory, key + '.json')
      return enqueue(async () => {
        stop.throwIfAborted()
        const last = failures.get(key)
        if (last) return void report(last)
        const writable = await (async () => {
          await mkdir(dirname(directory), { recursive: true, mode: 0o700 })
          await owned(dirname(directory), true)
          await mkdir(directory, { mode: 0o700 }).catch((error) => { if (error.code !== 'EEXIST') throw error })
          await owned(directory, true)
          return true
        })().catch(() => false)
        stop.throwIfAborted()
        if (writable) try {
          const info = await owned(file, false)
          if (info.size <= 12 * MiB && Date.now() - info.mtimeMs < 30 * DAY) {
            const files = JSON.parse(await readFile(file, 'utf8')) as TypeFiles
            const manifest = JSON.parse(files['package.json'] ?? 'null')
            if (manifest?.name === pkg.name && manifest.version === pkg.version) {
              await utimes(file, new Date(), new Date()).catch(() => {})
              stop.throwIfAborted()
              return files
            }
          }
        } catch { stop.throwIfAborted() }
        started()
        try {
          const files = await download(pkg, stop, get)
          stop.throwIfAborted()
          if (writable) try {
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
          } catch { stop.throwIfAborted() }
          stop.throwIfAborted()
          return files
        } catch (error) {
          if (!stop.aborted) {
            const large = error instanceof TypesLimit || error instanceof DownloadRefusal && error.reason === 'large'
            const reason = large || (error as Error)?.name === 'TimeoutError' ? 'npmLimit'
              : error instanceof PackageRefusal || error instanceof DownloadRefusal && error.status === 404 ? 'npmNoTypes' : 'npmNetwork'
            report(reason)
            if (!large && reason !== 'npmNoTypes') return
            if (failures.size >= 256) failures.delete(failures.keys().next().value!)
            failures.set(key, reason)
          }
          return undefined
        }
      })
    }
  }
}
