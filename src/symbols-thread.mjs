// Definitions and usages by meaning, for TypeScript and JavaScript: the TypeScript service over files read from the reviewed
// commit, in a thread of its own (src/symbols.ts starts it on first use). Nothing here runs or loads code of the checkout:
// sources, tsconfig and package.json are text, and only declaration files are read from an installed node_modules.
// Plain JavaScript: a thread does not go through Orca's transpiler.
import { existsSync, readFileSync, realpathSync, readdirSync, statSync } from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getHeapStatistics, setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'

const VENDOR = fileURLToPath(new URL('../vendor/typescript/', import.meta.url))
let ts
const service = () => (ts ??= createRequire(import.meta.url)('../vendor/typescript/typescript.cjs'))

const ROOT = '/r/'
const LIB = '/lib/'
const CODE = /\.[cm]?[jt]sx?$/
const AMBIENT = /\.d\.[cm]?ts$/
/** Files one click may read, how many of what the file imports are read before TypeScript is asked (the rest only when it asks for
 *  them), and what a batch of usages may add to follow types. */
const MAX_FILES = 600
const MAX_IMPORTED = 200
const MAX_ADDED = 250
/** How often TypeScript is asked again after reading what it missed: a tenth of a second each in a large project. */
const MAX_ROUNDS = 24
const MAX_TEXT = 1_500_000
/** Past this the loaded files are dropped and reading starts over; the thread's hard limit is higher (src/symbols.ts). */
const SOFT_HEAP = 480 * 1024 * 1024
const MAX_LIB_FILES = 500
const MAX_LIB_BYTES = 8_000_000
export const MAX_ROWS = 200
const MAX_MS = 20_000
const BATCH = 8

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const wholeWord = (name) => new RegExp(`(?<![\\w$#])${escape(name)}(?![\\w$])`, 'g')
const packageOf = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0])
/** The call a name is the function of. */
const callOf = (node) => {
  const at = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node
  return ts.isCallOrNewExpression(at.parent) && at.parent.expression === at ? at.parent : undefined
}
let gc
/** Whether what is loaded fills the heap. What was let go counts there until it is collected, so that comes first. */
function heavy() {
  const full = () => getHeapStatistics().used_heap_size > SOFT_HEAP
  if (!full()) return false
  if (!gc) {
    setFlagsFromString('--expose-gc')
    gc = runInNewContext('gc')
  }
  gc?.()
  return full()
}
export class Cancelled extends Error {}
/** Pointing at a name asks only what is loaded: the answer would take reading more. */
export class Unread extends Error {}

/** `*` within a folder name, without a regular expression: the pattern comes from the reviewed code. */
function fits(glob, name) {
  const [head, ...rest] = glob.split('*')
  if (!rest.length) return glob === name
  if (!name.startsWith(head)) return false
  const tail = rest.pop()
  let at = head.length
  for (const part of rest) {
    const next = name.indexOf(part, at)
    if (next < 0) return false
    at = next + part.length
  }
  return name.length - tail.length >= at && name.endsWith(tail)
}
const holds = (glob, dir) => (!glob.length ? !dir.length : glob[0] === '**' ? holds(glob.slice(1), dir) || (dir.length > 0 && holds(glob, dir.slice(1))) : dir.length > 0 && fits(glob[0], dir[0]) && holds(glob.slice(1), dir.slice(1)))
/** The folders of the workspace at `root` that its patterns name, of `dirs`. */
function members(root, globs, dirs) {
  const parts = (g) => posix.normalize(g).split('/').filter((x, i, all) => x && !(x === '**' && all[i - 1] === '**'))
  const own = globs.filter((g) => typeof g === 'string').slice(0, 100)
  const [no, yes] = [own.filter((g) => g.startsWith('!')).map((g) => parts(g.slice(1))), own.filter((g) => !g.startsWith('!')).map(parts)]
  return dirs.filter((d) => {
    const at = posix.relative(root, d).split('/')
    return at[0] && at[0] !== '..' && yes.some((g) => holds(g, at)) && !no.some((g) => holds(g, at))
  })
}

/** `io`: tree() lists the commit's paths, read(paths) gives their texts, grep(names, within) the files that
 *  hold one of the names: in `within` (a folder, or a list of files), else anywhere.
 *  read gives null for a file it may not read any more in this search.
 *  `disk`: the workspace folder whose installed declaration files may be read. `remote`: every read is a request, and few are
 *  allowed: nothing is read ahead. */
export class Finder {
  /** @param {any} io @param {{ disk?: string, remote?: boolean }} [options] */
  constructor(io, { disk, remote = false } = {}) {
    this.io = io
    this.remote = remote
    this.disk = disk && existsSync(disk) ? realpathSync(disk) : undefined
    this.texts = new Map()
    /** Files too large to read: what they hold cannot be told. */
    this.big = new Set()
    /** This search may read nothing more. */
    this.spent = false
    this.roots = new Set()
    this.version = 0
    this.imports = new Map()
    this.missing = new Set()
    this.packages = new Map()
    this.libFiles = new Map()
    /** The declaration files the project holds now. */
    this.libTexts = new Map()
    this.libBytes = 0
    /** Reads nothing more (Unread). */
    this.still = false
    /** @type {undefined | (() => boolean)} */
    this.stopped = undefined
    /** Lets go of the other commits in this heap. @type {undefined | (() => void)} */
    this.others = undefined
  }

  check() {
    if (this.stopped?.()) throw new Cancelled()
  }

  async open() {
    if (this.ready) return
    if (this.still) throw new Unread()
    service()
    this.tree = new Set(await this.io.tree())
    this.dirs = new Set(['/r'])
    for (const p of this.tree) for (let d = posix.dirname(ROOT + p); !this.dirs.has(d); d = posix.dirname(d)) this.dirs.add(d)
    const depth = (p) => p.split('/').length
    const all = [...this.tree].filter((p) => /(^|\/)package\.json$/.test(p) && !p.includes('node_modules/')).sort((a, b) => depth(a) - depth(b)).map((p) => posix.dirname(p))
    const read = (dirs) => this.load(dirs.flatMap((d) => ['package.json', 'pnpm-workspace.yaml'].map((n) => posix.join(d, n))).filter((p) => this.tree.has(p)))
    const manifest = (dir) => {
      try {
        return JSON.parse(this.texts.get(posix.join(dir, 'package.json'))) ?? {}
      } catch {
        return {} // a broken manifest names no package
      }
    }
    const globsOf = (dir) => {
      const { workspaces } = manifest(dir)
      const globs = workspaces?.packages ?? workspaces
      const block = /^packages:[^\S\n]*\n((?:[^\S\n]*(?:-.*|#.*)?\n?)*)/m.exec(this.texts.get(posix.join(dir, 'pnpm-workspace.yaml')) ?? '')?.[1] ?? ''
      return [...(Array.isArray(globs) ? globs : []), ...[...block.matchAll(/^\s*-\s*(['"]?)([^'"#\n]+)\1/gm)].map((m) => m[2].trim())]
    }
    // shortcut: 300 packages of a monorepo, 20 without a clone, those of the outermost workspace first; imports of the others stay
    // unresolved.
    await read(all.slice(0, 1))
    const own = new Set(all.length ? members(all[0], globsOf(all[0]), all) : [])
    const dirs = [...all.slice(0, 1), ...all.slice(1).sort((a, b) => Number(own.has(b)) - Number(own.has(a)))].slice(0, this.remote ? 20 : 300)
    await read(dirs)
    if (this.disk && !dirs.some((d) => existsSync(join(this.disk, d, 'node_modules')))) this.disk = undefined
    this.dependencies = new Set()
    const names = new Map()
    for (const dir of dirs) {
      const json = manifest(dir)
      if (typeof json.name === 'string' && dir !== '.') names.set(dir, json.name)
      for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) for (const name of Object.keys(json[key] ?? {})) this.dependencies.add(name)
    }
    // Only a workspace's own packages stand for their name, and only below it: a fixture or a copy may have the name of a real one.
    this.packages.clear()
    for (const root of dirs) for (const dir of members(root, globsOf(root), [...names.keys()])) this.packages.set(posix.join('/r', root, 'node_modules', names.get(dir)), dir)
    // Declarations of globals are in no import: read with every file.
    this.ambient = [...this.tree].filter((p) => AMBIENT.test(p) && !/(^|\/)(vendor|node_modules|dist|build|fixtures|__fixtures__)\//.test(p)).slice(0, this.remote ? 10 : 60)
    this.registry = ts.createDocumentRegistry(true, '/r', ts.JSDocParsingMode.ParseNone)
    const inTree = (f) => (f.startsWith(ROOT) ? f.slice(ROOT.length) : undefined)
    /** An import of a package of this repository reads its folder, as an installed workspace link would. */
    const real = (f) => {
      const m = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/@][^/]*)(\/.*)?$/.exec(f)
      const dir = m && this.packages.get(m[1])
      return dir ? `${ROOT}${dir}${m[2] ?? ''}` : f
    }
    this.fs = {
      useCaseSensitiveFileNames: true,
      getCurrentDirectory: () => '/r',
      realpath: (f) => {
        const at = real(f)
        const on = at === f && f.includes('/node_modules/') ? this.onDisk(f) : undefined
        return on ? ROOT + posix.normalize(on.slice(this.disk.length + 1).replaceAll('\\', '/')) : at
      },
      fileExists: (f) => {
        if (f.startsWith(LIB)) return existsSync(VENDOR + f.slice(LIB.length))
        const at = real(f)
        const p = inTree(at)
        return p !== undefined && (this.tree.has(p) || (at === f && !!this.onDisk(f)))
      },
      directoryExists: (d) => {
        const at = real(d.replace(/\/$/, ''))
        if (this.dirs.has(at)) return true
        if (/\/node_modules(\/@[^/]+)?$/.test(at) && this.packages.size) return true
        return !!this.libs && at.includes('/node_modules') && at.startsWith(ROOT) && !!statSync(join(this.disk, at.slice(ROOT.length)), { throwIfNoEntry: false })?.isDirectory()
      },
      readFile: (f) => {
        if (f.startsWith(LIB)) return readFileSync(VENDOR + f.slice(LIB.length), 'utf8')
        const p = inTree(real(f))
        if (p === undefined) return
        if (this.tree.has(p)) {
          if (!this.texts.has(p)) this.missing.add(p)
          return this.texts.get(p)
        }
        const on = this.onDisk(f)
        return on && readFileSync(on, 'utf8')
      },
      readDirectory: () => [],
      getDirectories: (d) => {
        if (!this.libs || !/\/node_modules\/@types\/?$/.test(d) || !d.startsWith(ROOT)) return []
        try {
          return readdirSync(join(this.disk, d.slice(ROOT.length)))
        } catch {
          return []
        }
      },
      onUnRecoverableConfigFileDiagnostic() {}
    }
    this.ready = true
  }

  /** The real file behind an installed declaration file or manifest, never one outside the workspace. */
  onDisk(f) {
    if (!this.libs || !f.startsWith(ROOT) || !f.includes('/node_modules/') || !(AMBIENT.test(f) || f.endsWith('/package.json'))) return
    if (!this.libFiles.has(f)) {
      let found
      try {
        const at = realpathSync(join(this.disk, f.slice(ROOT.length)))
        const name = at.replaceAll('\\', '/')
        if (at.startsWith(join(this.disk, '/')) && name.includes('/node_modules/') && (AMBIENT.test(name) || name.endsWith('/package.json')) && statSync(at).isFile()) found = at
      } catch {} // not installed
      this.libFiles.set(f, found)
    }
    return this.libFiles.get(f)
  }

  async load(paths) {
    const want = [...new Set(paths)].filter((p) => !this.texts.has(p))
    if (!want.length) return false
    if (this.still) throw new Unread()
    this.check()
    const got = await this.io.read(want)
    this.check()
    want.forEach((p, i) => {
      if (got[i] === null) return (this.spent = true)
      const long = (got[i]?.length ?? 0) > MAX_TEXT
      if (long) this.big.add(p)
      this.texts.set(p, long ? '' : (got[i] ?? ''))
    })
    this.version++
    return true
  }

  /** The compiler options of the tsconfig (or jsconfig) that holds the file, following references. Read as data. */
  async configure(path) {
    if (this.configured === path) return
    let options
    for (let i = 0; i < 8; i++) {
      this.missing.clear()
      options = this.optionsFor(path)
      if (!this.missing.size) break
      await this.load([...this.missing])
    }
    this.configured = path
    const { NodeNext, Bundler, Classic } = ts.ModuleResolutionKind
    const kind = options.moduleResolution
    const next = {
      ...(options.paths ? { paths: options.paths, pathsBasePath: options.pathsBasePath } : {}), ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
      ...(options.customConditions ? { customConditions: options.customConditions } : {}), ...(options.rootDirs ? { rootDirs: options.rootDirs } : {}),
      strict: options.strict ?? true, jsx: ts.JsxEmit.Preserve, allowJs: true, noEmit: true, skipLibCheck: true, allowImportingTsExtensions: true, resolveJsonModule: true, esModuleInterop: true,
      target: ts.ScriptTarget.ESNext, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], libReplacement: false,
      module: kind >= ts.ModuleResolutionKind.Node16 && kind <= NodeNext ? ts.ModuleKind.NodeNext : ts.ModuleKind.ESNext,
      moduleResolution: kind === undefined || kind === Classic ? Bundler : kind
    }
    const key = JSON.stringify(next)
    if (key === this.optionsKey) return
    this.optionsKey = key
    this.options = next
    this.start()
  }

  optionsFor(path) {
    const file = ROOT + path
    // Whether a config holds this one file, without listing the repository.
    const only = (dir) => {
      const at = dir.endsWith('/') ? dir : dir + '/'
      const rest = file.startsWith(at) ? file.slice(at.length) : undefined
      const cut = rest?.indexOf('/') ?? -1
      return { files: rest !== undefined && cut < 0 ? [rest] : [], directories: cut < 0 ? [] : [rest.slice(0, cut)] }
    }
    const host = { ...this.fs, readDirectory: (root, extensions, excludes, includes, depth) => ts.matchFiles(root, extensions, excludes, includes, true, '/r', depth, only, (x) => x) }
    const parse = (name) => ts.getParsedCommandLineOfConfigFile(name, {}, host)
    for (let dir = posix.dirname(file); dir.startsWith('/r'); dir = posix.dirname(dir)) {
      const name = ['tsconfig.json', 'jsconfig.json'].map((n) => `${dir}/${n}`).find(this.fs.fileExists)
      const config = name && parse(name)
      if (!config) continue
      if (config.fileNames.includes(file)) return config.options
      for (const reference of config.projectReferences ?? []) {
        const at = ts.resolveProjectReferencePath(reference)
        const child = this.fs.fileExists(at) && parse(at)
        if (child && child.fileNames.includes(file)) return child.options
      }
      return config.options
    }
    return {}
  }

  start() {
    this.svc?.dispose()
    this.imports.clear()
    this.version++
    this.cache = ts.createModuleResolutionCache('/r', (x) => x, this.options)
    const text = (f) => {
      if (!f.startsWith(ROOT) || !f.includes('/node_modules/')) return f.startsWith(ROOT) ? this.texts.get(f.slice(ROOT.length)) : this.fs.readFile(f)
      const at = this.onDisk(f)
      if (!at) return
      const had = this.libTexts.get(f)
      if (had !== undefined) return had
      if (this.still) return void (this.short = true)
      const { size } = statSync(at)
      if (this.libTexts.size >= MAX_LIB_FILES || this.libBytes + size > MAX_LIB_BYTES) return void (this.libFull = true)
      this.libBytes += size
      this.libTexts.set(f, readFileSync(at, 'utf8'))
      return this.libTexts.get(f)
    }
    this.libTexts.clear()
    this.libBytes = 0
    this.libFull = false
    this.svc = ts.createLanguageService({
      ...this.fs,
      useCaseSensitiveFileNames: () => true,
      jsDocParsingMode: ts.JSDocParsingMode.ParseNone, // JavaScript's is still read
      getCompilationSettings: () => (this.libs ? this.options : { ...this.options, types: [] }),
      getProjectVersion: () => String(this.version),
      getScriptFileNames: () => [...this.roots].map((p) => ROOT + p),
      getScriptVersion: () => '1',
      getDefaultLibFileName: () => `${LIB}lib.esnext.d.ts`,
      getScriptSnapshot: (f) => {
        const s = text(f)
        return s === undefined ? undefined : ts.ScriptSnapshot.fromString(s)
      },
      resolveModuleNameLiterals: (names, from) => names.map((n) => ({ resolvedModule: this.resolve(n.text, from) }))
    }, this.registry)
  }

  /** Whether the heap is full even without the other commit. */
  full() {
    if (!heavy()) return false
    this.others?.()
    return heavy()
  }

  /** Too much is loaded: the next read starts over with an empty project. */
  reset(keep = []) {
    this.svc?.dispose()
    const kept = [...this.texts].filter(([p]) => p.endsWith('.json'))
    this.texts = new Map(kept)
    this.roots = new Set(keep.length ? [...keep, ...this.ambient] : [])
    this.registry = ts.createDocumentRegistry(true, '/r', ts.JSDocParsingMode.ParseNone)
    this.start()
  }

  resolve(name, from) {
    const found = ts.resolveModuleName(name, from, this.options, this.fs, this.cache).resolvedModule
    if (found) return found
    let dir
    for (let at = posix.dirname(from); !dir && at !== '/'; at = posix.dirname(at)) dir = this.packages.get(`${at}/node_modules/${packageOf(name)}`)
    if (!dir) return
    // The manifest points at built files, which are not in git: their source.
    const rest = name.slice(packageOf(name).length)
    for (const base of rest ? [`${dir}/src${rest}`, `${dir}${rest}`, `${dir}/src${rest}/index`, `${dir}${rest}/index`] : [`${dir}/src/index`, `${dir}/index`, `${dir}/src/main`])
      for (const extension of ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs']) if (this.tree.has(base + extension)) return { resolvedFileName: ROOT + base + extension, extension, isExternalLibraryImport: false }
  }

  /** The repository files a loaded file imports. */
  deps(path) {
    let found = this.imports.get(path)
    if (found) return found
    found = new Set()
    const info = ts.preProcessFile(this.texts.get(path), true, /\.[cm]?jsx?$/.test(path))
    for (const { fileName } of info.importedFiles) {
      const at = this.resolve(fileName, ROOT + path)?.resolvedFileName
      if (at?.startsWith(ROOT) && this.tree.has(at.slice(ROOT.length))) found.add(at.slice(ROOT.length))
    }
    for (const { fileName } of info.referencedFiles) {
      const at = posix.join(posix.dirname(path), fileName)
      if (this.tree.has(at)) found.add(at)
    }
    this.imports.set(path, found)
    return found
  }

  /** What is not loaded yet of the first `most` files that `from` imports, directly or not. */
  frontier(from, most) {
    const queue = [...from].filter((p) => this.texts.has(p))
    const seen = new Set(queue)
    const out = new Set()
    for (const p of queue)
      for (const d of this.deps(p)) {
        if (seen.has(d)) continue
        if (seen.size >= most) return out
        seen.add(d)
        if (this.texts.has(d)) queue.push(d)
        else out.add(d)
      }
    return out
  }

  /** Reads what `from` imports, directly or not, before TypeScript is asked. */
  async gather(from) {
    while (!this.remote && !this.still && !this.full()) if (!(await this.load(this.frontier(from, MAX_IMPORTED)))) return
  }

  source(path) {
    return this.svc.getProgram().getSourceFile(ROOT + path)
  }

  /** What `look` finds, and what TypeScript asked for on the way and did not get: `unread` files of the repository (an answer is
   *  only trusted without any), `apart` when an import leads to nothing that can be read here. A checker keeps what it once
   *  found missing without asking again, so each look has its own. */
  asking(look) {
    const program = this.svc.getProgram()
    const unread = new Set()
    const met = { unread, apart: false }
    const checker = ts.createTypeChecker({
      ...program,
      getSourceFile: (f) => {
        const file = program.getSourceFile(f)
        const path = f.slice(ROOT.length)
        if (f.startsWith(ROOT) && this.tree.has(path)) (!file || this.big.has(path)) && unread.add(path)
        else if (!file) met.apart = true
        return file
      },
      getResolvedModule: (...at) => {
        const found = program.getResolvedModule(...at)
        if (!found?.resolvedModule) met.apart = true
        return found
      }
    })
    program.getTypeChecker = () => checker
    return Object.assign(met, look())
  }

  /** What a name means with the files loaded so far; `open`: not known, or in the package `library`. */
  meaning(node) {
    const checker = this.svc.getProgram().getTypeChecker()
    let symbol = checker.getSymbolAtLocation(node)
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
      const target = checker.getAliasedSymbol(symbol)
      if (checker.isUnknownSymbol(target)) return { open: true, library: this.origin(symbol) }
      symbol = target
    }
    if (symbol && !checker.isUnknownSymbol(symbol) && symbol.declarations?.length) return { symbol }
    const { parent } = node
    return { open: true, library: ts.isPropertyAccessExpression(parent) && parent.name === node && ts.isIdentifier(parent.expression) ? this.meaning(parent.expression).library : undefined }
  }

  /** The package an import that leads nowhere names. */
  origin(symbol) {
    let at = symbol.declarations?.[0]
    while (at && !ts.isImportDeclaration(at) && !ts.isExportDeclaration(at) && !ts.isImportEqualsDeclaration(at) && !ts.isVariableDeclaration(at)) at = at.parent
    const spec = at && (at.moduleSpecifier ?? at.moduleReference?.expression ?? at.initializer?.arguments?.[0])
    if (!spec || !ts.isStringLiteralLike(spec)) return
    const file = this.resolve(spec.text, at.getSourceFile().fileName)?.resolvedFileName
    return file?.startsWith(ROOT) && this.tree.has(file.slice(ROOT.length)) ? undefined : this.library(spec.text)
  }

  /** Whether TypeScript took what a name means from an overload it could only guess: one picked by an argument that cannot be read
   *  at all, as from a package that is not installed. Follows what the type before the name comes from. */
  guessed(node, symbol) {
    const { parent } = node
    const call = symbol?.declarations.length > 1 ? callOf(node) : undefined
    const from = call ?? (ts.isPropertyAccessExpression(parent) && parent.name === node ? parent.expression : ts.isBindingElement(parent) && ts.isObjectBindingPattern(parent.parent) && node === (parent.propertyName ?? parent.name) && !parent.dotDotDotToken ? parent.parent.parent
      : ts.isObjectLiteralElementLike(parent) && parent.name === node ? ts.findAncestor(parent, (n) => ts.isCallOrNewExpression(n) || ts.isStatement(n)) : undefined)
    if (!from || ts.isStatement(from)) return false
    const checker = this.svc.getProgram().getTypeChecker()
    const seen = new Set()
    let lost = false
    let steps = 0
    /** Out of steps is not known either. */
    const over = () => lost || (++steps > 20_000 && (lost = true))
    const own = (n) => n.getSourceFile().fileName.startsWith(ROOT) && !n.getSourceFile().fileName.includes('/node_modules/')
    /** `deep`: inside what an overload is picked by, where every part of the type counts. */
    const name = (id, deep) => {
      let symbol = ts.isShorthandPropertyAssignment(id.parent) ? checker.getShorthandAssignmentValueSymbol(id.parent) : checker.getSymbolAtLocation(id)
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
        symbol = checker.getAliasedSymbol(symbol)
        if (checker.isUnknownSymbol(symbol)) return void (lost ||= deep)
      }
      for (const d of symbol?.declarations ?? []) if (own(d)) declared(d, deep)
    }
    const typed = (n) => {
      if (ts.isTypeReferenceNode(n) || ts.isExpressionWithTypeArguments(n) || ts.isTypeQueryNode(n)) {
        const id = n.typeName ?? n.exprName ?? n.expression
        name(ts.isQualifiedName(id) ? id.right : ts.isPropertyAccessExpression(id) ? id.name : id, true)
      }
      ts.forEachChild(n, typed)
    }
    const declared = (d, deep) => {
      const key = deep ? d : d.pos + d.getSourceFile().fileName
      if (seen.has(key) || over()) return
      seen.add(key)
      if (ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d) || ts.isTypeParameterDeclaration(d)) return deep && typed(d)
      if (ts.isClassLike(d)) {
        if (deep) for (const n of [...(d.heritageClauses ?? []), ...d.members]) ts.isHeritageClause(n) ? typed(n) : declared(n, true)
        return
      }
      if (ts.isFunctionLike(d)) {
        if (deep) for (const p of d.parameters) p.type && typed(p.type)
        if (d.type) return deep && typed(d.type)
        if (d.body) ts.isBlock(d.body) ? ts.forEachReturnStatement(d.body, (r) => value(r.expression, deep)) : value(d.body, deep)
        return
      }
      if (d.type) return deep && typed(d.type)
      if (ts.isExportAssignment(d)) return value(d.expression, deep)
      if (ts.isShorthandPropertyAssignment(d)) return name(d.name, deep)
      if (ts.isBindingElement(d)) return declared(d.parent.parent, deep), value(d.initializer, deep)
      if (ts.isVariableDeclaration(d)) return value(d.initializer ?? (ts.isForOfStatement(d.parent.parent) ? d.parent.parent.expression : undefined), deep)
      if (ts.isPropertyAssignment(d) || ts.isEnumMember(d) || ts.isPropertyDeclaration(d)) return value(d.initializer, deep)
      // A callback's parameter: its type comes from the call it is given to.
      if (ts.isParameter(d)) return value(d.initializer, deep), ts.isCallOrNewExpression(d.parent.parent) && called(d.parent.parent, deep, d.parent)
    }
    const called = (call, deep, but) => {
      value(call.expression, false)
      const type = checker.getTypeAtLocation(call.expression)
      const ways = ts.isNewExpression(call) ? type.getConstructSignatures() : type.getCallSignatures()
      for (const w of ways) if (w.declaration && own(w.declaration)) declared(w.declaration, deep)
      const gives = new Set(ways.map((w) => checker.typeToString(w.getReturnType())))
      // One way to call it, or the same result each way: the arguments decide nothing.
      if (!but && call !== from && gives.size < 2 && !(ways[0]?.getReturnType().flags & (ts.TypeFlags.Conditional | ts.TypeFlags.IndexedAccess))) return
      if ((but || call === from) && ways.length < 2) return
      for (const w of ways) for (const p of w.declaration?.parameters ?? []) if (p.type && own(p)) typed(p.type)
      for (const a of call.arguments ?? []) if (a !== but) value(a, true)
    }
    const value = (n, deep) => {
      if (!n || over()) return
      if (ts.isIdentifier(n)) return name(n, deep)
      if (ts.isPropertyAccessExpression(n)) return value(n.expression, false), name(n.name, deep)
      if (ts.isElementAccessExpression(n)) return value(n.expression, deep)
      if (ts.isCallOrNewExpression(n)) return called(n, deep)
      if (ts.isAsExpression(n) || ts.isTypeAssertionExpression(n) || ts.isSatisfiesExpression(n)) return n.type.getText() === 'const' || ts.isSatisfiesExpression(n) ? value(n.expression, deep) : deep && typed(n.type)
      if (ts.isConditionalExpression(n)) return value(n.whenTrue, deep), value(n.whenFalse, deep)
      if (ts.isFunctionLike(n) || ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) return declared(n, deep)
      if (ts.isPropertyAssignment(n)) return value(n.initializer, deep)
      if (ts.isShorthandPropertyAssignment(n)) return name(n.name, deep)
      if (ts.isExpression(n) || ts.isSpreadAssignment(n)) ts.forEachChild(n, (c) => value(c, deep))
    }
    value(from, false)
    return lost
  }

  /** The package an import names, when the repository or Node says it is one. */
  library(spec) {
    if (/^[./#]/.test(spec)) return
    const name = packageOf(spec)
    if (spec.startsWith('node:') || builtinModules.includes(name)) return spec
    return this.dependencies.has(name) || this.dependencies.has(`@types/${name}`) ? name : undefined
  }

  /** Reads until nothing TypeScript asks for to tell what the name means is missing. */
  async settle(path, pos) {
    const from = [path, ...this.ambient]
    const begin = async () => {
      this.roots = new Set(from)
      this.version++
      await this.load(from)
      const before = this.texts.size
      await this.gather(from)
      return before
    }
    let before = await begin()
    let fresh = false
    for (let round = 0; ; round++) {
      this.check()
      const file = this.source(path)
      const node = file && ts.getTouchingPropertyName(file, pos)
      if (!node || node.getStart(file) > pos || !(ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node))) return { state: 'none' }
      if (ts.isStringLiteralLike(node) && !ts.isPropertyName(node) && !ts.isElementAccessExpression(node.parent)) {
        const to = this.resolve(node.text, ROOT + path)?.resolvedFileName.slice(ROOT.length)
        if (!/^(Import|Export|External|Call)/.test(ts.SyntaxKind[node.parent.kind]) || !to || !this.tree.has(to)) return { state: 'none' }
        await this.load([to])
        return { state: 'found', module: to }
      }
      const met = this.asking(() => ({ m: this.meaning(node), defs: this.svc.getDefinitionAtPosition(ROOT + path, pos) ?? [] }))
      if (met.m.library) return { state: 'library', name: met.m.library }
      if (met.unread.size) {
        if (this.still) throw new Unread()
        if (this.full() && !fresh) {
          // What earlier clicks loaded fills the heap: once more with this one alone.
          fresh = true
          this.reset()
          before = await begin()
          continue
        }
        const next = this.spent || round >= MAX_ROUNDS || this.full() ? [] : [...met.unread].filter((p) => !this.big.has(p)).slice(0, Math.max(0, MAX_FILES - (this.texts.size - before)))
        if (!next.length) return { state: 'unknown', limit: true }
        await this.load(next)
        continue
      }
      const open = met.m.open || this.guessed(node, met.m.symbol)
      if (this.still && (this.short || ((met.apart || open) && this.disk && !this.libs))) throw new Unread()
      if ((met.apart || open) && this.disk && !this.libs) {
        // Everything of the repository it takes is read and something is still missing: installed declarations may have it.
        this.libs = true
        this.start()
      } else if ((met.apart || open) && this.libFull && !fresh) {
        // Declarations earlier clicks read fill their room: once more with this one's alone.
        fresh = true
        this.start()
      } else return open ? { state: 'unknown' } : { state: 'found', defs: met.defs }
    }
  }

  place(fileName, start, length) {
    const file = this.svc.getProgram().getSourceFile(fileName)
    const { line, character } = file.getLineAndCharacterOfPosition(start)
    const [from, to] = [file.getPositionOfLineAndCharacter(line, 0), file.getLineEndOfPosition(start)]
    return { path: fileName.slice(ROOT.length), line: line + 1, col: character + 1, name: file.text.slice(start, start + length), text: file.text.slice(from, to).trim().slice(0, 200) }
  }

  /** The offset of `word` at a line and column of the text the person sees; undefined when the file says something else there. */
  async at({ path, line, col, word }) {
    await this.open()
    if (!this.tree.has(path)) return
    if (!this.still && this.full()) this.reset()
    await this.load([path])
    await this.configure(path)
    let start = 0
    const text = this.texts.get(path) ?? ''
    for (let i = 1; i < line; i++) {
      start = text.indexOf('\n', start) + 1
      if (!start) return
    }
    const pos = start + col - 1
    return text.startsWith(word, pos) ? pos : undefined
  }

  nowhere({ path }) {
    return this.tree.has(path) && (this.big.has(path) || !this.texts.has(path)) ? { state: 'unknown', limit: true } : { state: 'none' }
  }

  /** `still`: from what earlier searches loaded, or Unread. */
  async definition(spot, still = false) {
    this.still = still
    this.short = false
    try {
      return await this.define(spot)
    } finally {
      this.still = false
    }
  }

  async define(spot) {
    const pos = await this.at(spot)
    if (pos === undefined) return this.nowhere(spot)
    const met = await this.settle(spot.path, pos)
    if (met.state !== 'found') return met
    if (met.module) return { state: 'found', places: [this.place(ROOT + met.module, 0, 0)] }
    const found = met.defs
    const mine = found.filter((d) => d.fileName.startsWith(ROOT) && this.tree.has(d.fileName.slice(ROOT.length)))
    if (!mine.length) {
      const at = found[0]?.fileName
      if (!at) return { state: 'unknown' }
      return { state: 'library', name: at.startsWith(LIB) ? 'TypeScript' : packageOf(at.slice(at.lastIndexOf('/node_modules/') + 14)).replace(/^@types\//, '') }
    }
    const self = mine.some((d) => d.fileName === ROOT + spot.path && pos >= d.textSpan.start && pos < d.textSpan.start + d.textSpan.length)
    const places = mine.map((d) => this.place(d.fileName, d.textSpan.start, d.textSpan.length))
    return { state: 'found', places, ...(self ? { self } : {}) }
  }

  /** Every checked occurrence of `names` in a loaded file: identifiers only, so no comments and no strings. */
  *occurrences(path, names) {
    const file = this.source(path)
    if (!file) return
    for (const name of names)
      for (const m of file.text.matchAll(wholeWord(name))) {
        const node = ts.getTouchingPropertyName(file, m.index)
        if (node.getStart(file) === m.index && (ts.isIdentifier(node) || ts.isPrivateIdentifier(node))) yield node
      }
  }

  /** Confirmed usages, a batch of files at a time: `first` (the review's files), the definition's folder, then the repository.
   *  Yields { rows, searched, files, unsure }; the caller stops taking when it has enough and may go on later. */
  async *usages(spot, first = []) {
    const pos = await this.at(spot)
    if (pos === undefined) return this.nowhere(spot)
    const met = await this.settle(spot.path, pos)
    if (met.state !== 'found') return met
    if (met.module) return { state: 'none' }
    const defs = met.defs.filter((d) => d.fileName.startsWith(ROOT) && this.tree.has(d.fileName.slice(ROOT.length)))
    if (!defs.length) return this.definition(spot)
    // One definition: search from there, so little else has to stay loaded.
    const from = defs.length === 1 ? { path: defs[0].fileName.slice(ROOT.length), pos: defs[0].textSpan.start } : { path: spot.path, pos }
    const kept = defs.length === 1 ? [from.path] : [...this.texts.keys()]
    const names = new Set([spot.word, ...defs.map((d) => d.name).filter((n) => /^#?[\w$]+$/.test(n))])
    const declared = new Set(defs.map((d) => `${d.fileName.slice(ROOT.length)}:${d.textSpan.start}`))
    const near = (p) => {
      const [a, b] = [from.path.split('/'), p.split('/')]
      let i = 0
      while (i < a.length && a[i] === b[i]) i++
      return -i
    }
    /** Each file looked at, and how many of the names were known then. */
    const done = new Map()
    const files = new Set()
    const carriers = new Set()
    const rows = new Set()
    const unsure = new Set()
    const self = this
    async function* search(list, again = false) {
      const todo = [...new Set(list)].filter((p) => (again || !done.has(p)) && CODE.test(p) && self.tree.has(p))
      for (const p of todo) files.add(p)
      for (let i = 0; i < todo.length; i += BATCH) {
        const group = todo.slice(i, i + BATCH)
        const known = names.size
        // A lookup under another tsconfig may have come between two batches.
        await self.configure(spot.path)
        const found = await self.confirm(group, { from, kept, names, declared, carriers, rows, unsure })
        for (const p of group) done.set(p, known)
        yield { rows: found, searched: done.size, files: files.size, unsure: unsure.size }
        await new Promise((ok) => setImmediate(ok))
      }
    }
    /** Files looked at before another file gave the symbol one more name: those that hold it, again. */
    async function* late() {
      for (;;) {
        const old = [...done].filter(([, known]) => known < names.size)
        if (!old.length) return
        const since = [...names].slice(Math.min(...old.map(([, known]) => known)))
        for (const [p] of old) done.set(p, names.size)
        yield* search(await self.io.grep(since, old.map(([p]) => p)), true)
      }
    }
    const own = new Set(first.length ? await this.io.grep([...names], first) : [])
    yield* search([...first.filter((p) => own.has(p)), spot.path, from.path])
    const asked = new Set()
    while ([...names].some((n) => !asked.has(n))) {
      const now = [...names].filter((n) => !asked.has(n))
      for (const n of now) asked.add(n)
      const all = this.io.grep(now).then((r) => ({ r }), (e) => ({ e }))
      const dir = posix.dirname(from.path)
      if (dir !== '.') yield* search(await this.io.grep(now, dir))
      const { r, e } = await all
      if (e) throw e
      yield* search(r.sort((a, b) => near(a) - near(b)))
      yield* late()
    }
    return { state: 'found' }
  }

  /** The places in `group` that mean the symbol at `from`. */
  async confirm(group, { from, kept, names, declared, carriers, rows, unsure }) {
    if (this.full() || this.texts.size > MAX_FILES * 2) this.reset()
    this.roots = new Set([from.path, ...this.ambient, ...carriers, ...group])
    this.version++
    await this.load([...kept, ...this.roots])
    const before = this.texts.size
    if (!this.remote) await this.load(group.filter((p) => this.texts.has(p)).flatMap((p) => [...this.deps(p)]).slice(0, MAX_ADDED / 2))
    const at = (p, node) => `${p}:${node.getStart()}`
    // TypeScript follows an import only through files it is asked about: the loaded ones that pass others' names on, too.
    const look = (paths) => this.asking(() => {
      const places = paths.flatMap((p) => [...this.occurrences(p, names)].map((node) => ({ p, node, ...this.meaning(node) })))
      const through = this.svc.getProgram().getSourceFiles().filter((f) => f.fileName.startsWith(ROOT) && this.tree.has(f.fileName.slice(ROOT.length)) && f.statements.some((x) => ts.isExportDeclaration(x))).map((f) => f.fileName)
      return { met: places, found: this.svc.getDocumentHighlights(ROOT + from.path, from.pos, [...new Set([...[from.path, ...carriers, ...paths].map((p) => ROOT + p), ...through])]) ?? [] }
    })
    let now
    for (let round = 0; ; round++) {
      this.check()
      now = look(group)
      const next = this.spent || round >= MAX_ROUNDS || this.full() ? [] : [...now.unread].filter((p) => !this.big.has(p)).slice(0, Math.max(0, MAX_ADDED - (this.texts.size - before)))
      if (!next.length) break
      await this.load(next)
    }
    const { found } = now
    for (const key of [...unsure]) if (group.includes(key.slice(0, key.lastIndexOf(':')))) unsure.delete(key)
    // An import of another package is never the repository's own symbol.
    for (const { p, node, open, library, symbol } of now.met) if (open ? !library : this.guessed(node, symbol)) unsure.add(at(p, node))
    for (const p of group) if (this.big.has(p)) unsure.add(`${p}:0`)
    if (now.unread.size) {
      // The limit came first: what a missing file can change is not certain, found or not.
      const sure = new Set(found.flatMap((f) => f.highlightSpans.map((h) => `${f.fileName.slice(ROOT.length)}:${h.textSpan.start}`)))
      for (const p of group) {
        const alone = look([p])
        if (alone.unread.size) for (const { node, library } of alone.met) if (!library && (!sure.has(at(p, node)) || this.asking(() => this.meaning(node)).unread.size)) unsure.add(at(p, node))
      }
    }
    this.check()
    const out = []
    for (const { fileName, highlightSpans } of found) {
      const path = fileName.slice(ROOT.length)
      const file = this.source(path)
      for (const { textSpan } of highlightSpans) {
        const key = `${path}:${textSpan.start}`
        if (unsure.has(key)) continue
        this.follow(path, file, textSpan.start, names, carriers)
        if (declared.has(key) || rows.has(key)) continue
        rows.add(key)
        out.push(this.place(fileName, textSpan.start, textSpan.length))
      }
    }
    return out.sort((a, b) => group.indexOf(a.path) - group.indexOf(b.path) || a.line - b.line || a.col - b.col)
  }

  /** A file that exports the symbol under another name: files that use that name can hold it too. */
  follow(path, file, start, names, carriers) {
    const { parent } = ts.getTouchingPropertyName(file, start)
    const isDefault = ts.isExportAssignment(parent) || (ts.isDeclaration(parent) && ts.getCombinedModifierFlags(parent) & ts.ModifierFlags.Default)
    if (!ts.isExportSpecifier(parent) && !isDefault) return
    carriers.add(path)
    if (!isDefault && parent.name.text !== 'default') return void names.add(parent.name.text)
    // A default export has the name each importer gives it: found by how an import names the module.
    for (const spec of this.specs(path)) names.add(spec)
  }

  /** What an import of the file holds: its name, or a package name or an alias that leads to it. */
  specs(path) {
    const file = ROOT + path
    const plain = (f) => f.replace(/\.d\.[cm]?ts$|\.[^./]+$/, '')
    const base = posix.basename(plain(path))
    const out = base === 'index' ? ['/index.', ...["/index'", "'.'", "'./'", "..'", "../'"].flatMap((x) => [x, x.replaceAll("'", '"')]), ...(posix.dirname(path) === '.' ? [] : [posix.basename(posix.dirname(path))])] : [base]
    const json = (dir) => {
      try {
        return JSON.parse(this.texts.get(posix.join(dir, 'package.json')))
      } catch {} // none there, or a broken one
    }
    const leads = Object.keys(this.options.paths ?? {})
    for (let dir = posix.dirname(path); ; dir = posix.dirname(dir)) {
      const own = json(dir)
      if (own) {
        leads.push(...Object.keys(own.imports ?? {}))
        if (typeof own.name === 'string') leads.push(own.name, ...Object.keys(typeof own.exports === 'object' ? (own.exports ?? {}) : {}).filter((k) => k.startsWith('./')).map((k) => own.name + k.slice(1)))
      }
      if (dir === '.') break
    }
    for (const lead of leads) if (!lead.includes('*') && this.resolve(lead, file)?.resolvedFileName === file) out.push(lead)
    // `@x/*`: with what stands for the star in this file's path.
    for (const [lead, targets] of Object.entries(this.options.paths ?? {}))
      for (const target of lead.includes('*') && Array.isArray(targets) ? targets : []) {
        const [head, tail = ''] = posix.join(this.options.baseUrl ?? this.options.pathsBasePath ?? '/r', plain(target)).split('*')
        for (const f of [plain(file), plain(file).replace(/\/index$/, '')]) if (f.startsWith(head) && f.endsWith(tail) && f.length >= head.length + tail.length) out.push(lead.replace('*', f.slice(head.length, f.length - tail.length)))
      }
    return out
  }
}

/** Takes from a usages search until it ends or a limit is met. Rows over the limit wait in `search.held` for the next call. */
export async function take(search, send, { maxRows = MAX_ROWS, maxMs = MAX_MS } = {}) {
  const until = performance.now() + maxMs
  let sum = 0
  let last = {}
  let said = 0
  for (;;) {
    const { value, done } = search.held ? { value: search.held } : await search.next()
    search.held = undefined
    if (done) return { ...last, ...value }
    const { rows, ...counts } = value
    last = counts
    const now = rows.slice(0, maxRows - sum)
    if (now.length < rows.length) search.held = { ...counts, rows: rows.slice(now.length) }
    sum += now.length
    // Orca takes 200 events in 10 s: progress alone goes out a few times a second.
    if (now.length || performance.now() - said > 250) {
      said = performance.now()
      send({ ...counts, rows: now })
    }
    if (sum >= maxRows || performance.now() > until) return { ...last, state: 'found', more: true }
  }
}

if (!isMainThread && workerData?.verdictSymbols) {
  let asks = 0
  const waiting = new Map()
  const cancelled = new Set()
  /** The last two sides looked at: a person goes back and forth between them. */
  const finders = new Map()
  let paused
  let turn = Promise.resolve()
  let running
  const ask = (source, what, args) => new Promise((ok, no) => {
    waiting.set(++asks, { ok, no })
    parentPort.postMessage({ type: 'ask', id: running, n: asks, source, what, args })
  })
  const letGo = (source) => {
    const was = finders.get(source)
    was.svc?.dispose()
    finders.delete(source)
    if (paused?.finder === was) paused = undefined
  }
  const finderOf = (source, disk, remote) => {
    let f = finders.get(source)
    if (!f) f = new Finder({ tree: () => ask(source, 'tree', []), read: (paths) => ask(source, 'read', [paths]), grep: (names, within) => ask(source, 'grep', [names, within]) }, { disk, remote })
    f.others = () => [...finders].forEach(([key, other]) => other !== f && letGo(key))
    finders.delete(source)
    finders.set(source, f)
    if (finders.size > 2) letGo(finders.keys().next().value)
    return f
  }
  const find = async ({ id, source, disk, remote, want, spot, first, resume, loaded }) => {
    running = id
    parentPort.postMessage({ type: 'turn', id })
    const stopped = () => cancelled.has(id)
    if (stopped()) throw new Cancelled()
    if (want === 'definition') {
      const f = finderOf(source, disk, remote)
      f.stopped = stopped
      f.spent = false
      return f.definition(spot, loaded)
    }
    if (resume !== undefined && paused?.id !== resume) return { state: 'gone' }
    const search = resume !== undefined ? paused.search : finderOf(source, disk, remote).usages(spot, first)
    const f = resume !== undefined ? paused.finder : finders.get(source)
    paused = undefined
    f.stopped = stopped
    f.spent = false
    const end = await take(search, (batch) => parentPort.postMessage({ type: 'rows', id, ...batch }))
    if (end.more) paused = { id, search, finder: f }
    return end
  }
  parentPort.on('message', (m) => {
    if (m.type === 'told') {
      const w = waiting.get(m.n)
      waiting.delete(m.n)
      return m.error === undefined ? w?.ok(m.value) : w?.no(new Error(m.error))
    }
    if (m.type === 'cancel') return void cancelled.add(m.id)
    turn = turn.then(() => find(m)).then(
      (answer) => parentPort.postMessage({ type: 'done', id: m.id, answer }),
      (e) => parentPort.postMessage({ type: 'done', id: m.id, ...(e instanceof Unread ? { answer: { state: 'gone' } } : e instanceof Cancelled ? { answer: { state: 'cancelled' } } : { error: e instanceof Error ? e.message : String(e) }) })
    ).finally(() => cancelled.delete(m.id))
  })
}
