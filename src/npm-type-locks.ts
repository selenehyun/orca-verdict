export const TYPE_LOCKS = ['npm-shrinkwrap.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock'] as const
export type TypeLock = typeof TYPE_LOCKS[number]
export type LockedType = { name: string; version: string; integrity?: string; metadata?: true }
type Row = LockedType & { url?: string; registryName?: string; path?: string; ranges?: string[]; skip?: boolean }
const NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/
const VERSION = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/
const SRI = /^sha512-[A-Za-z0-9+/]{86}==$/
const REGISTRY = 'https://registry.npmjs.org'
export const npmTypeUrl = ({ name, version }: LockedType) => `${REGISTRY}/${name}/-/${name.split('/').at(-1)}-${version}.tgz`
const scope = (name: string) => name.startsWith('@') ? name.split('/')[0]! : name
const unquote = (text: string) => text.trim().replace(/^(["'])(.*)\1$/, '$2')
const locator = (text: string) => /^((?:@[^/]+\/)?[^@/]+)@(?:npm:)?(.+)$/.exec(text)?.slice(1) ?? []
const parse = (text: string) => JSON.parse(text, (key, value) => key === '__proto__' ? undefined : value)
const stripBun = (text: string) => text.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (value) => value.startsWith('"') ? value : '')
  .replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, (value) => value === ',' ? '' : value)
const splitRows = (text: string, pattern: RegExp) => Array.from(text.matchAll(pattern))

function rowsOf(lock: TypeLock, text: string): Row[] {
  if (lock === 'package-lock.json' || lock === 'npm-shrinkwrap.json') {
    const book = parse(text)
    if (book.lockfileVersion === 1) {
      const rows: Row[] = []
      const visit = (deps: Record<string, any>, path: string, depth: number) => {
        if (depth > 64) throw new Error('npm lock too deep')
        for (const [name, entry] of Object.entries(deps ?? {})) {
          const at = path + 'node_modules/' + name
          rows.push({ name, path: at, version: entry.version, integrity: entry.integrity, url: entry.resolved, skip: entry.link === true })
          visit(entry.dependencies, at + '/', depth + 1)
        }
      }
      visit(book.dependencies, '', 0)
      return rows
    }
    return Object.entries<any>(book.packages ?? {}).flatMap(([path, entry]) => {
      const name = path.split('node_modules/').at(-1)
      return path.includes('node_modules/') && name ? [{ name, path, version: entry.version, url: entry.resolved, registryName: entry.name, integrity: entry.integrity, skip: entry.link === true || !!entry.name && entry.name !== name }] : []
    })
  }
  if (lock === 'bun.lock') {
    const book = parse(stripBun(text))
    return Object.entries<any>(book.packages ?? {}).map(([path, entry]) => {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string') throw new Error('Invalid Bun lock')
      const [name = '', version = ''] = locator(entry[0])
      return { name, version, path, url: typeof entry[1] === 'string' ? entry[1] : undefined, integrity: entry[3], skip: !!book.patchedDependencies?.[entry[0]] || !!book.patchedDependencies?.[name] }
    })
  }
  if (lock === 'pnpm-lock.yaml') {
    const section = /^packages:\s*\n((?:[ \t]+[^\n]*\n?|\n)*)/gm
    const patched = /^patchedDependencies:\s*\n((?:[ \t]+[^\n]*\n?|\n)*)/m.exec(text)?.[1] ?? ''
    return Array.from(text.matchAll(section)).flatMap(([, body]) => splitRows(body!, /^ {2}(\S.*):[^\S\n]*\n((?: {4,}[^\n]*\n?|\n)*)/gm).map(([, key, fields]) => {
      const id = unquote(key!).replace(/^\//, '')
      const [name = '', version = ''] = locator(id.replace(/^(@?[^@/]+(?:\/[^@/]+)?)\/(\d)/, '$1@$2').split('(')[0]!)
      return {
        name, version,
        integrity: /\bintegrity:\s*["']?(sha512-[\w+/=]+)/.exec(fields!)?.[1],
        url: /\btarball:\s*([^\s,}]+)/.exec(fields!)?.[1]?.replace(/^["']|["']$/g, ''),
        skip: patched.includes(name + '@') || patched.split('\n').some((row) => unquote(row.split(':')[0]!) === name)
      }
    }))
  }
  const berry = /^__metadata:/m.test(text)
  return splitRows(text, /^(?![\s#])(.+):[^\S\n]*\n((?:[ \t]+[^\n]*\n?|\n)*)/gm).flatMap(([, key, fields]) => {
    const field = (name: string) => new RegExp(`^ {2}${name}:? +(.+)$`, 'm').exec(fields!)?.[1]?.trim()
    const ranges = unquote(key!).split(/,\s+/).map(unquote)
    if (key === '__metadata') return []
    const [asked] = locator(ranges[0] ?? '')
    const resolution = unquote(field('resolution') ?? '')
    const [name = asked ?? '', locatorVersion = ''] = locator(resolution)
    const archive = /(?:^|&)__archiveUrl=([^&]+)/.exec(locatorVersion.split('::')[1] ?? '')?.[1]
    const version = berry ? locatorVersion.split('::')[0]! : unquote(field('version') ?? '')
    const url = archive === undefined ? field('resolved') : decodeURIComponent(archive)
    return [{ name, version, ranges, url: url && unquote(url).replace(/#[a-f\d]{40}$/i, ''), integrity: field('integrity')?.split(/\s+/).find((hash) => SRI.test(hash)),
      metadata: berry || /#[a-f\d]{40}$/i.test(url ? unquote(url) : '') || /^sha1-[A-Za-z0-9+/]{27}=$/.test(field('integrity') ?? '') ? true : undefined, skip: name !== asked || berry && !resolution.startsWith(name + '@npm:') }]
  })
}

function publicUrl(row: Row) {
  if (!row.url) return true
  return row.url === npmTypeUrl(row)
}

/** Only filter names locally. A registry request must never be used to discover whether a name is private. */
export function npmTypeLock(lock: TypeLock, text: string, owner: string | undefined, workspaceNames: string[]) {
  if (!owner || text.length > 4_000_000) return
  let rows: Row[]
  try { rows = rowsOf(lock, text) } catch { return }
  const privateNames = new Set(['@' + owner.toLowerCase(), ...workspaceNames.map((n) => scope(n.toLowerCase()))])
  // A custom registry for any entry makes every package in that scope private.
  for (const row of rows) if (row.url && !publicUrl(row)) {
    privateNames.add(scope(row.name.toLowerCase()))
    if (typeof row.registryName === 'string' && NAME.test(row.registryName)) privateNames.add(scope(row.registryName))
  }
  const pnpmImporters = lock === 'pnpm-lock.yaml' ? Array.from(text.matchAll(/^importers:[^\S\n]*\n((?:[ \t]+[^\n]*\n?|\n)*)/gm)).at(-1)?.[1] : undefined
  const pnpmResolution = (name: string, importer: string) => {
    const body = pnpmImporters && splitRows(pnpmImporters, /^ {2}(\S.*):[^\S\n]*\n((?: {4,}[^\n]*\n?|\n)*)/gm).find(([, key]) => unquote(key!) === (importer || '.'))?.[2]
    const fields = body && splitRows(body, /^ {6}(\S.*):[^\S\n]*\n((?: {8,}[^\n]*\n?|\n)*)/gm).find(([, key]) => unquote(key!) === name)?.[2]
    return fields && unquote(/^ {8}version: +(.+)$/m.exec(fields)?.[1] ?? '').split('(')[0]
  }
  const eligible = (row: Row) => !row.skip && NAME.test(row.name) && row.name.length <= 214 && VERSION.test(row.version) &&
    !privateNames.has(scope(row.name)) && publicUrl(row) && (SRI.test(row.integrity ?? '') || row.metadata && !!(row.url || lock === 'yarn.lock' && /^__metadata:/m.test(text)))
  return (name: string, specifier: string | undefined, importer: string): LockedType | undefined => {
    if (privateNames.has(scope(name))) return
    let candidates = rows.filter((row) => row.name === name)
    if (lock === 'package-lock.json' || lock === 'npm-shrinkwrap.json') {
      for (let at = importer; ; at = at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '') {
        const found = candidates.find((row) => row.path === (at ? at + '/' : '') + 'node_modules/' + name)
        if (found) { candidates = [found]; break }
        if (!at) return
      }
    } else if (lock === 'yarn.lock' && specifier) {
      candidates = candidates.filter((row) => row.ranges?.some((range) => range === name + '@' + specifier || range === name + '@npm:' + specifier))
    } else if (lock === 'pnpm-lock.yaml' && specifier) {
      const version = pnpmResolution(name, importer)
      if (pnpmImporters && !version) return
      if (version) candidates = candidates.filter((row) => row.version === version)
    } else if (lock === 'bun.lock' && specifier) {
      const direct = candidates.find((row) => row.path === name)
      if (candidates.length === 1 || !importer && direct) candidates = direct ? [direct] : candidates
    } else if (specifier && VERSION.test(specifier)) {
      candidates = candidates.filter((row) => row.version === specifier)
    }
    const row = candidates[0]
    if (!row || !eligible(row) || candidates.some((entry) => !eligible(entry) || entry.version !== row.version || entry.integrity !== row.integrity)) return
    return { name, version: row.version, ...(SRI.test(row.integrity ?? '') ? { integrity: row.integrity } : { metadata: true as const }) }
  }
}
