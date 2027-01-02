import type { NpmTypeCause } from './protocol'
import { posix } from 'node:path'
import { npmTypeLock, TYPE_LOCKS, type TypeLock } from './npm-type-locks'
import type { Room, Source } from './symbols'
import type { npmTypesCache, TypeFiles } from './npm-types'

// Only a remote with a host and a repository path can establish owners.
export function npmRemoteOwners(remote: string) {
  const url = /^(?:https?|ssh):\/\/(?:[\w.-]+@)?([\w.-]+)(?::\d+)?\/([\w.-]+(?:\/[\w.-]+)+)\/?$/.exec(remote)
  const alias = url ? undefined : /^[\w.-]+@([\w.-]+):([\w.-]+(?:\/[\w.-]+)+)\/?$/.exec(remote)
  const host = (url ?? alias)?.[1]?.toLowerCase().replace(/\.$/, '')
  const parts = (url ?? alias)?.[2]?.split('/')
  if (!host || !parts || parts.some((part) => part === '.' || part === '..')) return
  if (/^\d+(?:\.\d+){0,3}$/.test(host) || url && (!host.includes('.') || /^v1\/repos\//.test(parts.join('/')) && /\.amazonaws\.com(?:\.cn)?$/.test(host))) return
  const groups = parts.slice(0, -1)
  return ['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) ? groups : [...groups, ...host.split('.')]
}

type Manifest = { name?: string; packageManager?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; peerDependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }
const encoder = new TextEncoder()
const nameOf = (text: string) => /^(?:@[^/]+\/)?[^/]+/.exec(text)?.[0]
const typesOf = (name: string) => '@types/' + name.replace(/^@/, '').replace('/', '__')
function dependencies(pkg: Manifest) {
  return { ...pkg.peerDependencies, ...pkg.optionalDependencies, ...pkg.devDependencies, ...pkg.dependencies }
}

export async function npmDeclarations(source: Source, owner: string | string[], path: string, missing: string[], cache: ReturnType<typeof npmTypesCache>, stop: AbortSignal, progress: (name: string) => void, room?: Room, report: (reason: NpmTypeCause) => void = () => {}) {
  const unavailable = () => void report('npmProject')
  const noVersion = () => void report('npmVersion')
  const tree = new Set(await source.tree(stop, true))
  const manifests = [...tree].filter((file) => /(?:^|\/)package\.json$/.test(file) && !file.split('/').includes('node_modules'))
  if (manifests.length > (source.scope ? 16 : 300) || [...tree].some((file) => /(?:^|\/)package\.json\/$/.test(file))) return void report('npmLimit')
  const text = await source.read(manifests, stop, room)
  if (text.some((value) => !value || value.length > 256 * 1024)) return unavailable()
  const packages = new Map<string, Manifest>()
  for (let i = 0; i < manifests.length; i++) {
    let json: Manifest
    try { json = JSON.parse(text[i]!) as Manifest } catch { return unavailable() }
    if (!json || typeof json !== 'object') return unavailable()
    packages.set(posix.dirname(manifests[i]!), json)
  }
  const importer = [...packages.keys()].filter((dir) => dir === '.' || path.startsWith(dir + '/')).sort((a, b) => b.length - a.length)[0]
  if (!importer) return unavailable()
  let root = importer
  let lock: TypeLock | undefined
  while (true) {
    const found = TYPE_LOCKS.filter((name) => tree.has(posix.join(root, name)))
    const manager = packages.get(root)?.packageManager?.split('@')[0]
    if (found.length) {
      const eligible = found.filter((name) => !manager || manager === ({ 'npm-shrinkwrap.json': 'npm', 'package-lock.json': 'npm', 'pnpm-lock.yaml': 'pnpm', 'yarn.lock': 'yarn', 'bun.lock': 'bun' } as const)[name])
      lock = eligible.length === 1 ? eligible[0] : eligible.length === 2 && eligible[0] === 'npm-shrinkwrap.json' && eligible[1] === 'package-lock.json' ? eligible[0] : undefined
      break
    }
    if (root === '.') return noVersion()
    root = posix.dirname(root)
  }
  if (!lock) return noVersion()
  const [lockText] = await source.read([posix.join(root, lock)], stop, room).catch(() => [])
  if (!lockText) return noVersion()
  const locked = npmTypeLock(lock, lockText, owner, [...packages.values()].flatMap((json) => typeof json.name === 'string' ? json.name : []))
  if (!locked) return void report(lockText.length > 4_000_000 ? 'npmLimit' : 'npmVersion')
  const importDir = posix.relative(root, importer)
  const asked = dependencies(packages.get(importer)!)
  const rootDeps = dependencies(packages.get(root) ?? {})
  const selected = (name: string) => asked[name] ?? rootDeps[name]
  const declarationFiles: TypeFiles = Object.create(null)
  const visited = new Set<string>()
  let bytes = 0
  let count = 0
  let attempts = 0
  async function add(name: string, range: string, parent: string, depth: number): Promise<boolean> {
    if (stop.aborted) return false
    if (depth > 2 || attempts >= 8) { report('npmLimit'); return false }
    if (typeof range !== 'string') return false
    if (/^(?:workspace:|git[+:]|github:|gitlab:|bitbucket:|https?:.*\.git(?:#|$))/.test(range)) { report('npmExcluded'); return false }
    if (/^(?:file:|link:|patch:|npm:|https?:)/.test(range)) return false
    if (!locked) return false
    let reason: NpmTypeCause = 'npmVersion'
    const lockImporter = lock === 'pnpm-lock.yaml' && !depth && asked[name] == null ? '' : parent
    const pkg = locked(name, depth ? undefined : range, lockImporter, (why) => { reason = why })
    if (!pkg) { report(reason); return false }
    const patch = posix.join(root, 'patches', name.replace('/', '+') + '+' + pkg.version)
    if ([...tree].some((file) => file.startsWith(patch) && file.endsWith('.patch'))) return false
    const folder = posix.join(parent || '.', 'node_modules', name)
    if (visited.has(folder)) return true
    visited.add(folder)
    attempts++
    const files = await cache.get(pkg, stop, () => progress(name), report)
    if (!files || stop.aborted) return false
    const entries = Object.entries(files)
    const nextBytes = entries.reduce((n, [path, text]) => n + encoder.encode(path).length + encoder.encode(text).length, 0)
    if (count + entries.length > 1500 || bytes + nextBytes > 12 * 1024 ** 2) { report('npmLimit'); return false }
    if (!entries.some(([file]) => file !== 'package.json')) { report('npmNoTypes'); return false }
    bytes += nextBytes
    count += entries.length
    for (const [file, text] of entries) declarationFiles[posix.join('/r', root, folder, file)] = text
    const deps = dependencies(JSON.parse(files['package.json'] ?? '{}') as Manifest)
    const referenced = new Set<string>()
    for (const [file, text] of entries) if (file !== 'package.json') {
      for (const [, spec] of text.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"'\n]+)["']/g)) {
        const name = nameOf(spec!)
        if (name && deps[name]) referenced.add(name)
      }
      for (const [, spec] of text.matchAll(/<reference\s+types=["']([^"']+)["']/g)) {
        const name = typesOf(spec!)
        if (deps[name]) referenced.add(name)
      }
    }
    for (const name of referenced) await add(name, deps[name]!, folder, depth + 1)
    return true
  }
  for (const name of missing) {
    const range = selected(name)
    if (!range) locked(name, undefined, importDir, report)
    if (range && await add(name, range, importDir, 0) || name.startsWith('@types/')) continue
    const types = typesOf(name)
    const typeRange = selected(types)
    if (typeRange) await add(types, typeRange, importDir, 0)
  }
  if (count) return declarationFiles
  unavailable()
}
