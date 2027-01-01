// Definitions and usages by meaning, for TypeScript and JavaScript: the TypeScript service over files read from the reviewed
// commit, in a thread of a process of its own (src/symbols.ts starts it on first use). Nothing here runs or loads code of the checkout
// but a TypeScript whose bytes are published ones (src/installed-typescript.mjs):
// sources, tsconfig and package.json are text, and only declaration files and the configs one extends are read from the disk.
// Plain JavaScript: a thread does not go through Orca's transpiler.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, readdirSync, statSync } from 'node:fs'
import { builtinModules, createRequire } from 'node:module'
import { freemem } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getHeapStatistics, setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { changedExports } from './changed-exports.mjs'
import { projectConfig } from './symbol-project.mjs'
import { changedPackages, importsOf, PACKAGE_JSON, SECTIONS } from './changed-packages.mjs'
import { sameForm } from './forms.mjs'
import { installed } from './installed-typescript.mjs'

const VENDOR = fileURLToPath(new URL('../vendor/typescript/', import.meta.url))
/** Verdict's own TypeScript, loaded on first use, and the declarations of the language that belong to it. */
const OWN = {
  get ts() {
    return createRequire(import.meta.url)('../vendor/typescript/typescript.cjs')
  },
  lib: { has: (name) => existsSync(VENDOR + name), get: (name) => readFileSync(VENDOR + name, 'utf8') }
}
/** The one of the search that runs now: only one does at a time. */
let ts

const ROOT = '/r/'
const LIB = '/lib/'
const CODE = /\.[cm]?[jt]sx?$/
const AMBIENT = /\.d\.[cm]?ts$/
/** Files one click may read, how many of what the file imports are read before TypeScript is asked (the rest only when it asks for
 *  them), and what a batch of usages may add to follow types. */
const MAX_FILES = 600
const MAX_IMPORTED = 200
// shortcut: read up to 32 settings per project lookup, raise it if real project graphs need more.
const MAX_CONFIG_FILES = 32
const MAX_ADDED = 250
/** How often TypeScript is asked again after reading what it missed: a tenth of a second each in a large project. */
const MAX_ROUNDS = 24
const MAX_TEXT = 1_500_000
/** Installed declaration files a project may read. Past `heap` the loaded files are dropped and reading starts over; the thread's hard
 *  limit is higher (src/symbols-process.mjs). The second room is for a process with a larger heap (src/symbols.ts), started when an answer needs more than the first. */
const MB = 1024 * 1024
const ROOMS = [{ files: 1500, bytes: 12_000_000, heap: 480 * MB }, { files: 4500, bytes: 45_000_000, heap: 1000 * MB }]
export const MAX_ROWS = 200
const MAX_MS = 20_000
const BATCH = 8
/** How many imports of one file are looked at before what was found is sent, and the clock is read. */
const PART = 300
/** A comment can be as long as its file. */
const MAX_DOCS = 20_000
/** What a shown type depends on. Where a name is declared does not, so searches leave them out. */
const STRICT = ['strictNullChecks', 'strictFunctionTypes', 'strictBindCallApply', 'strictPropertyInitialization', 'strictBuiltinIteratorReturn', 'noImplicitAny', 'noImplicitThis', 'useUnknownInCatchVariables']
const CHECKS = [...STRICT, 'noUncheckedIndexedAccess', 'exactOptionalPropertyTypes', 'noLib', 'types', 'typeRoots']
/** Each setting a guess could be wrong about, off. */
const LOOSE = Object.fromEntries(['strict', ...STRICT, 'noUncheckedIndexedAccess', 'exactOptionalPropertyTypes'].map((k) => [k, false]))
/** What Node's types declare again and otherwise than the DOM. */
const TIMERS = /^(set|clear)(Timeout|Interval)$/
const DOM = /^\/lib\/lib\.dom\./
/** Changes what JSON.parse and others of the language give, for a project that imports it anywhere. */
const RESET = '@total-typescript/ts-reset'
/** Keys a custom element or an event of the project may add to the DOM's maps, and the DOM itself has none of. */
const TAGS = [...'abcdefghijklmnopqrstuvwxyz'].map((c) => `\`${c}\${string}-\${string}\``).join(' | ')

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const wholeWord = (name) => new RegExp(`(?<![\\w$#])${escape(name)}(?![\\w$])`, 'g')
const packageOf = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0])
/** Parsed files, shared by the projects of a commit: how a name resolves does not change how a file is parsed. */
const registry = (jsDoc) => {
  const all = ts.createDocumentRegistry(true, '/r', jsDoc)
  return { ...all, getKeyForCompilationSettings: ({ module }) => String(module) }
}
let gc
/** Whether what is loaded fills the heap. What was let go counts there until it is collected, so that comes first. */
function heavy(most) {
  const full = () => getHeapStatistics().used_heap_size > most
  if (!full()) return false
  if (!gc) {
    setFlagsFromString('--expose-gc')
    gc = runInNewContext('gc')
  }
  gc?.()
  return full()
}
/** Bytes this machine can give without taking them from a program. On a Mac `freemem` leaves out the files it only keeps at hand,
 *  and what it calls inactive is partly in use. */
function spare() {
  if (process.platform !== 'darwin') return freemem()
  try {
    const said = execFileSync('/usr/bin/vm_stat', { encoding: 'utf8' })
    const count = (what) => Number(new RegExp(`${what}\\D+(\\d+)`).exec(said)?.[1])
    return count('page size') * (count('Pages free') + count('Pages purgeable') + count('File-backed pages')) || 0
  } catch {
    return 0
  }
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
/** What TypeScript 5 takes for a `target` and a way to find modules that no config writes. Verdict's own is a 6, which takes others. */
function five(options) {
  if (ts.versionMajorMinor < '6') return { target: ts.getEmitScriptTarget(options), resolution: ts.getEmitModuleResolutionKind(options) }
  const { target, module } = options
  const { CommonJS, ES2015, Node16, Node20, NodeNext } = ts.ModuleKind
  const { ES5, ES2022, ES2023, ESNext } = ts.ScriptTarget
  const kind = module ?? (target >= ts.ScriptTarget.ES2015 ? ES2015 : CommonJS)
  return {
    target: module === NodeNext ? ESNext : module === Node20 ? ES2023 : module >= Node16 && module < NodeNext ? ES2022 : ES5,
    resolution: kind === CommonJS ? ts.ModuleResolutionKind.Node10 : ts.getEmitModuleResolutionKind({ module: kind })
  }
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

const keyOf = (d) => `${d.fileName.slice(ROOT.length)}:${d.textSpan.start}`
const fileOf = (key) => key.replace(/:\d+$/, '')
const exportsOf = (e) => !!e && ts.isPropertyAccessExpression(e) && e.name.text === 'exports' && ts.isIdentifier(e.expression) && e.expression.text === 'module'
/** All a CommonJS file exports, as that file writes it. */
const isExports = (e) => (ts.isIdentifier(e) && e.text === 'exports') || exportsOf(e) || (e.kind === ts.SyntaxKind.ThisKeyword && ts.isSourceFile(ts.getThisContainer(e, false, false)))
const memberOf = (e) => (ts.isPropertyAccessExpression(e) ? e.name : ts.isElementAccessExpression(e) ? e.argumentExpression : undefined)
/** The text of a key, undefined for one that is computed. */
const keyText = (n) => (ts.isComputedPropertyName(n) ? keyText(n.expression) : ts.isStringLiteralLike(n) || ts.isNumericLiteral(n) || (ts.isIdentifier(n) && memberOf(n.parent) === n && ts.isPropertyAccessExpression(n.parent)) || ts.isObjectLiteralElement(n.parent) ? n.text : undefined)
const isAssigned = (e) => ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken
/** Whether the identifier gives a variable its name, and whether it is a member's name, not a variable at all. */
const isNaming = (n) => n.parent.name === n && [ts.isVariableDeclaration, ts.isParameter, ts.isBindingElement, ts.isFunctionDeclaration, ts.isFunctionExpression, ts.isClassLike, ts.isImportClause, ts.isImportSpecifier, ts.isNamespaceImport, ts.isImportEqualsDeclaration].some((is) => is(n.parent))
const isMember = (n) => n.parent.propertyName === n || (n.parent.name === n && !isNaming(n) && !ts.isShorthandPropertyAssignment(n.parent))

/** As what a CommonJS file exports the value `node` names, or the file whose path in `require` it is: `key` is the node of the export's
 *  name, none for `module.exports = node`. `maybe`: that or another value. */
function exportedBy(node) {
  let at = (ts.isFunctionExpression(node.parent) || ts.isClassExpression(node.parent) || ts.isPropertyAccessExpression(node.parent)) && node.parent.name === node || ts.isStringLiteralLike(node) ? node.parent : node
  let key
  let maybe = false
  for (;;) {
    const { parent } = at
    if (ts.isParenthesizedExpression(parent)) at = parent
    else if ((ts.isConditionalExpression(parent) && parent.condition !== at) || (ts.isBinaryExpression(parent) && ts.isLogicalOrCoalescingBinaryOperator(parent.operatorToken.kind))) (at = parent), (maybe = true)
    else if (!key && (ts.isShorthandPropertyAssignment(parent) || (ts.isPropertyAssignment(parent) && parent.initializer === at))) (key = parent.name), (at = parent.parent)
    else if (isAssigned(parent) && parent.right === at) {
      if (isExports(parent.left)) return { key, maybe }
      if (!key && memberOf(parent.left) && isExports(parent.left.expression)) return { key: memberOf(parent.left), maybe }
      at = parent
    } else return
  }
}

const shapes = new WeakMap()
/** Which exports of a CommonJS file have the plain shape a confirmed usage needs, by how the file is written: `sure(name)`, 'default' for
 *  `module.exports` itself. That is Node's own `exports` and `module`, given one value outside of every condition and function, and no
 *  other write to it that names it. What only shows when the program runs is not seen. `own`: which of the three names the file has for
 *  something else. `swaps`: it uses `require` for more than a call, `.resolve` or `.main`, loads `module`, or reads `module.constructor`
 *  or `module.children`. `changed`: the members of other objects it gives a value, or hands on by name; `lib[]` for one that is computed. */
function shapeOf(file) {
  const had = shapes.get(file)
  if (had) return had
  const own = new Set()
  const odd = new Set()
  const given = new Set()
  const plain = new Set()
  const changed = new Set()
  let swaps = false
  // An ES module has no `module`.
  let all = /\.m[jt]s$/.test(file.fileName) || file.impliedNodeFormat === ts.ModuleKind.ESNext
  let named = true
  /** Whether `exports` is still what `module.exports` is. */
  let linked = true
  const give = (name) => (given.has(name) ? odd.add(name) : given.add(name))
  const doubt = (key) => (keyText(key) === undefined ? (named = false) : odd.add(keyText(key)))
  for (const x of file.statements)
    for (const top of ts.isExpressionStatement(x) ? [x.expression] : ts.isVariableStatement(x) ? x.declarationList.declarations.flatMap((d) => d.initializer ?? []) : []) {
      const to = []
      let value = top
      for (; isAssigned(value); value = value.right) to.push(value.left)
      const members = to.filter((e) => memberOf(e) && isExports(e.expression) && !exportsOf(e))
      for (const e of to) plain.add(e)
      // What a compiler writes before the value.
      if (ts.isVoidExpression(value) && value.expression.getText(file) === '0' && to.length && to.every((e) => members.includes(e) && keyText(memberOf(e)) !== undefined && !given.has(keyText(memberOf(e))))) continue
      const whole = to.some(exportsOf)
      const short = to.some((e) => ts.isIdentifier(e) && e.text === 'exports')
      if (whole) {
        for (const name of given) odd.add(name)
        give('default')
        linked = short
      } else if (short) {
        linked = exportsOf(value)
        if (linked) plain.add(value)
      }
      // Another name for all it exports, which may change them.
      if ((whole || short) && ts.isVariableStatement(x)) named = false
      for (const e of members) {
        const name = keyText(memberOf(e))
        if (name === undefined) named = false
        else give(name)
        if (name !== undefined && (whole || !(exportsOf(e.expression) || (linked && ts.isIdentifier(e.expression))))) odd.add(name)
      }
      if (whole && ts.isObjectLiteralExpression(value))
        for (const { name } of value.properties) {
          if (name && keyText(name) !== undefined) give(keyText(name))
          else for (const n of given) if (n !== 'default') odd.add(n) // it may have one of those before it
        }
    }
  const asked = (n) => ts.isTypeOfExpression(n.parent) || (ts.isBinaryExpression(n.parent) && !ts.isAssignmentOperator(n.parent.operatorToken.kind))
  const walk = (n) => {
    if (ts.isIdentifier(n) && /^(require|module|exports)$/.test(n.text) && !isMember(n)) {
      if (isNaming(n) || (ts.isAssignmentTarget(n) && !plain.has(n))) own.add(n.text)
      else if (n.text === 'module' && !(ts.isPropertyAccessExpression(n.parent) || asked(n))) all = true
      else if (n.text === 'module') swaps ||= /^(constructor|children)$/.test(n.parent.name?.text)
      else if (n.text === 'require' && !asked(n))
        swaps ||= ts.isCallExpression(n.parent) && n.parent.expression === n ? /^(node:)?module$/.test(n.parent.arguments[0]?.text) : !(ts.isPropertyAccessExpression(n.parent) && /^(resolve|main)$/.test(n.parent.name.text))
    }
    const member = memberOf(n)
    if (member && !isExports(n.expression) && n.expression.kind !== ts.SyntaxKind.ThisKeyword && (ts.isAssignmentTarget(n) || ts.isDeleteExpression(n.parent))) changed.add(keyText(member) ?? `${n.expression.getText(file)}[]`)
    // `defineProperty(lib, 'tax', …)`, `Object.assign(lib, { tax })`, and what a test puts in its place.
    if (ts.isCallExpression(n))
      for (const x of n.arguments.slice(1)) {
        if (ts.isStringLiteralLike(x)) changed.add(x.text)
        else if (ts.isObjectLiteralExpression(x) && /\bassign$/.test(n.expression.getText(file))) for (const { name } of x.properties) if (name) changed.add(keyText(name) ?? '')
      }
    if (isExports(n) && !isMember(n) && !plain.has(n)) {
      const { parent } = n
      const key = parent.expression === n ? memberOf(parent) : undefined
      if (ts.isAssignmentTarget(n)) all = true
      else if (key) (ts.isAssignmentTarget(parent) || ts.isDeleteExpression(parent.parent)) && !plain.has(parent) && doubt(key)
      else if (ts.isCallExpression(parent) && /\bdefineProperty$/.test(parent.expression.getText(file)) && parent.arguments[0] === n && parent.arguments[1]) doubt(parent.arguments[1])
      else if (!asked(n)) named = false
    }
    ts.forEachChild(n, walk)
  }
  walk(file)
  const shape = { own, swaps, changed, sure: (name) => !all && !own.has('module') && !own.has('exports') && !odd.has('default') && !odd.has(name) && (name === 'default' || named) }
  shapes.set(file, shape)
  return shape
}

const variables = new WeakMap()
/** Every place of the variable `node` names in its file. */
function placesOf(node, checker) {
  const file = node.getSourceFile()
  let by = variables.get(file)
  if (!by) {
    variables.set(file, (by = new Map()))
    const walk = (n) => {
      if (ts.isIdentifier(n) && !isMember(n)) by.set(n.text, [...(by.get(n.text) ?? []), n])
      for (const x of n.jsDoc ?? []) walk(x)
      ts.forEachChild(n, walk)
    }
    walk(file)
  }
  const symbolOf = (n) => (ts.isShorthandPropertyAssignment(n.parent) ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n))
  const all = by.get(node.text)
  if (Array.isArray(all)) by.set(node.text, Map.groupBy(all, symbolOf))
  return by.get(node.text)?.get(symbolOf(node)) ?? [node]
}

/** Files that are text, by their name: what another one holds cannot be told. */
const TEXT = /\.(css|scss|sass|less|styl|html?|svg|vue|svelte|astro|mdx?|txt|json5?|ya?ml|toml|xml|csv|graphql|gql|glsl|sql)$/i
const ASSET_SUFFIX = /\?.*|(?<=.)#.*/

/** Where the rules of a CSS module name `.word`, the first place in each. None where that is not certain: a name put together (`&-title`,
 *  `.#{$name}`), a string or a bracket without its end, or a rule for the name in a block that may give none (a mixin, `@if`, a value). */
function rulesOf(sheet, word, nested) {
  const blank = (x) => x.replace(/[^\n]/g, ' ')
  let open = false
  const quiet = /\/\*[^]*?(?:\*\/|$)|(["'])(?:\\(?:\r\n|[^])|(?!\1)[^\\\n\r\f])*\1|(?<![\w-])url\((?!\s*["'])(?:\\[^]|[^\\)])*(?:\)|$)|\\./.source
  // Comments, strings and addresses say nothing here, nor does what is escaped.
  const plain = sheet.replace(new RegExp(nested ? `${quiet}|//[^\\n\\r]*` : quiet, 'gi'), (x) => {
    if (/^["']/.test(x) && /#\{[^}]*$/.test(x)) open = true // `"#{f("a")}"`: it goes on after the next quote
    return x[0] === '\\' ? '\\_' : blank(x)
  })
  // Nor a class that is not the module's own, or one the rule is not for. What opens and closes in there still counts.
  const text = plain.replace(/:(?:global|not|extend)\((?:[^()]|\([^()]*\))*\)/gi, blank)
  if (open || /["'`]/.test(plain) || /:(?:global|not|extend)\b|[.&][\w-]*[#@]\{|[#@]\{[^{}]*\}[\w-][^;{}]*\{/i.test(text) || !/^-?[_a-zA-Z][\w-]*$/.test(word) || (nested && [...text.matchAll(/&([\w-]+)/g)].some((m) => word.endsWith(m[1])))) return []
  const named = new RegExp(`\\.${word}(?![\\w\\\\-]|[^\\0-\\x7f]|\\s*\\()`)
  const out = []
  /** What is open: the end of a bracket, and for a block whether its rules are rules of the sheet. */
  const blocks = []
  let from = 0
  for (const { 0: mark, index } of plain.matchAll(/[#@]\{|[{}()[\];]/g)) {
    const inside = typeof blocks.at(-1) === 'string'
    const end = { '(': ')', '[': ']', '#{': '}', '@{': '}' }[mark]
    if (end) blocks.push(end)
    else if (mark === blocks.at(-1)) blocks.pop()
    else if (/[)\]]/.test(mark) || (inside && mark !== ';')) return []
    if (inside || end) continue
    const head = text.slice(from, index)
    if (mark === '{') {
      const group = /^\s*@(media|supports|layer|container|starting-style)\b/i.test(head)
      // Not a selector: another at-rule, a value (`--data: {`), a placeholder (`%x`), a mixin of Less (`.m(@a; @b) when (@a)`).
      const sure = blocks.at(-1) !== false && (group || !/^\s*(?:$|@(?!at-root\b|nest\b)|--|\$)|:(?:\s|$)|%[\w-]|[.#][\w-]+\s*\(|\swhen\b/i.test(head))
      const at = group ? -1 : head.search(named)
      if (at >= 0 && !sure) return []
      if (at >= 0 && out.push(from + at + 1) > MAX_ROWS) return out
      blocks.push(sure)
    } else if (mark === '}' && !blocks.length) return []
    else if (mark === '}') blocks.pop()
    from = index + 1
  }
  return blocks.length ? [] : out
}

/** `io`: tree() lists the commit's paths, read(paths) gives their texts, grep(names, within) the files that
 *  hold one of the names: in `within` (a folder, or a list of files), else anywhere. In tree() a `/` ends the path of what is no file
 *  of its own: a link, a submodule.
 *  read gives null for a file it may not read any more in this search.
 *  `disk`: the workspace folder whose installed declaration files may be read. `remote`: every read is a request, and few are
 *  allowed: nothing is read ahead. */
export class Finder {
  /** `types`: asked what names are, not where: with their JSDoc, and with the installed declarations from the start.
   *  @param {any} io @param {{ disk?: string, remote?: boolean, types?: boolean, larger?: boolean }} [options] */
  constructor(io, { disk, remote = false, types = false, larger = false } = {}) {
    this.io = io
    this.remote = remote
    this.types = types
    this.larger = larger
    this.disk = disk && existsSync(disk) ? realpathSync(disk) : undefined
    /** Also when no package is installed there. */
    this.folder = this.disk
    /** Folders of declarations a config names (`typeRoots`) that git does not have: read as installed ones are. */
    this.typings = new Set()
    this.texts = new Map()
    /** Files too large to read: what they hold cannot be told. */
    this.big = new Set()
    /** Files that could not be read, for another reason than room. */
    this.unreadable = new Set()
    /** This search may read nothing more. */
    this.spent = false
    this.roots = new Set()
    this.version = 0
    this.imports = new Map()
    this.missing = new Set()
    this.names = new WeakMap()
    this.forms = new WeakMap()
    this.chains = new WeakMap()
    this.packages = new Map()
    this.libFiles = new Map()
    /** By package folder: installed in another version than asked for. */
    this.versions = new Map()
    /** By folder of an installed TypeScript: what runs for it. */
    this.compilers = new Map()
    /** @type {any} */
    this.compiler = undefined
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
    const paths = await this.io.tree()
    this.links = new Set(paths.filter((p) => p.endsWith('/')).map((p) => p.slice(0, -1)))
    this.tree = new Set(paths.map((p) => p.replace(/\/$/, '')))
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
    // shortcut: 300 packages of a monorepo, 20 without a clone (5 for a hover, which may read little), those of the outermost workspace first; imports of the others stay
    // unresolved.
    await read(all.slice(0, 1))
    const own = new Set(all.length ? members(all[0], globsOf(all[0]), all) : [])
    const dirs = [...all.slice(0, 1), ...all.slice(1).sort((a, b) => Number(own.has(b)) - Number(own.has(a)))].slice(0, !this.remote ? 300 : this.types ? 5 : 20)
    await read(dirs)
    if (this.disk && !dirs.some((d) => existsSync(join(this.disk, d, 'node_modules')))) this.disk = undefined
    this.libs = this.types && !!this.disk
    this.dependencies = new Set()
    /** What each folder's package.json asks of its packages. */
    this.ranges = new Map()
    /** What `resolutions` and `overrides` install in another version than a range says, as they write it (`k`, `a/k`, `a>k@^1`), and what they ask for. */
    this.overridden = []
    // npm puts a package's own under `.` where it also says some for what that one takes.
    const pairs = (x) => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => (v && typeof v === 'object' ? [...(v['.'] ? [[k, v['.']]] : []), ...pairs(v)] : [[k, v]])) : [])
    const names = new Map()
    for (const dir of dirs) {
      const json = manifest(dir)
      if (typeof json.name === 'string' && dir !== '.') names.set(dir, json.name)
      const block = /^overrides:[^\S\n]*\n((?:[^\S\n]+.*\n?)*)/m.exec(this.texts.get(posix.join(dir, 'pnpm-workspace.yaml')) ?? '')?.[1] ?? ''
      this.overridden.push(...pairs(json.resolutions), ...pairs(json.overrides), ...pairs(json.pnpm?.overrides), ...[...block.matchAll(/^\s*(['"]?)(.+?)\1:[^\S\n]+(['"]?)([^'"#\n]*)/gm)].map((m) => [m[2], m[4].trim()]))
      // Peers first: what is installed here is what the others say.
      for (const key of ['peerDependencies', 'dependencies', 'devDependencies', 'optionalDependencies']) for (const [name, range] of Object.entries(json[key] ?? {})) {
        this.dependencies.add(name)
        const at = posix.join('/r', dir)
        this.ranges.set(at, { ...this.ranges.get(at), [name]: String(range) })
      }
    }
    this.stamp = this.installed()
    this.installs = undefined
    this.partial = all.length > dirs.length
    // Only a workspace's own packages stand for their name, and only below it: a fixture or a copy may have the name of a real one.
    this.packages.clear()
    for (const root of dirs) for (const dir of members(root, globsOf(root), [...names.keys()])) this.packages.set(posix.join('/r', root, 'node_modules', names.get(dir)), dir)
    // Declarations of globals are in no import: read with every file of the project that includes them. As folders, for its patterns.
    this.declared = new Map()
    // Code that declares globals or adds to a package does so for its whole project too, imported or not.
    this.adding = new Set(this.types && !this.remote ? await this.io.grep(['declare global', 'declare module', RESET]) : [])
    const folder = (d) => this.declared.get(d) ?? this.declared.set(d, { files: [], directories: new Set() }).get(d)
    for (const p of this.tree) {
      if (!(AMBIENT.test(p) || this.adding.has(p)) || p.includes('node_modules/')) continue
      let at = ROOT + p
      folder(posix.dirname(at)).files.push(posix.basename(at))
      while ((at = posix.dirname(at)) !== '/r') folder(posix.dirname(at)).directories.add(posix.basename(at))
    }
    const inTree = (f) => (f.startsWith(ROOT) ? f.slice(ROOT.length) : undefined)
    /** An import of a package of this repository reads its folder, as an installed workspace link would. */
    const real = (f) => {
      const m = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/@][^/]*)(\/.*)?$/.exec(f)
      const dir = m && this.packages.get(m[1])
      return dir ? `${ROOT}${dir}${m[2] ?? ''}` : f
    }
    const npmDirs = new Set()
    for (const key of this.declarations?.keys() ?? []) {
      for (let at = posix.dirname(key); at !== '/r' && !npmDirs.has(at); at = posix.dirname(at)) npmDirs.add(at)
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
        if (f.startsWith(LIB)) return this.compiler.lib.has(f.slice(LIB.length))
        const at = real(f)
        const p = inTree(at)
        return p !== undefined && (this.tree.has(p) || (at === f && (!!(this.onDisk(f) ?? this.setting(f)) || this.declarations?.has(f))))
      },
      directoryExists: (d) => {
        const at = real(d.replace(/\/$/, ''))
        if (this.dirs.has(at) || npmDirs.has(at)) return true
        if (/\/node_modules(\/@[^/]+)?$/.test(at) && this.packages.size) return true
        return (this.typing(at) || (!!this.libs && at.includes('/node_modules'))) && at.startsWith(ROOT) && !!statSync(join(this.folder, at.slice(ROOT.length)), { throwIfNoEntry: false })?.isDirectory()
      },
      readFile: (f) => {
        if (f.startsWith(LIB)) return this.compiler.lib.get(f.slice(LIB.length))
        const p = inTree(real(f))
        if (p === undefined) return
        if (this.tree.has(p)) {
          if (!this.texts.has(p)) this.missing.add(p)
          return this.texts.get(p)
        }
        const on = this.onDisk(f) ?? this.setting(f)
        return on ? readFileSync(on, 'utf8') : this.declarations?.get(f)
      },
      readDirectory: () => [],
      getDirectories: (d) => {
        if (!(this.typing(d) || (this.libs && /\/node_modules\/@types\/?$/.test(d))) || !d.startsWith(ROOT)) return []
        try {
          return readdirSync(join(this.folder, d.slice(ROOT.length)))
        } catch {
          return []
        }
      },
      onUnRecoverableConfigFileDiagnostic() {}
    }
    this.ready = true
  }

  /** Goes on with the TypeScript installed nearest to the file if it is a published one, in the version the commit asks for; else with
   *  Verdict's own. */
  compile(path) {
    let compiler
    const asking = [...this.ranges].filter(([, x]) => x.typescript)
    const nearest = asking.filter(([dir]) => (ROOT + path).startsWith(`${dir}/`)).sort(([a], [b]) => b.length - a.length)[0]
    // One that only packages elsewhere ask for may be there for this file too. `catalog:`, a tag or a link says no version.
    const asked = (nearest ? [nearest] : asking).map(([, x]) => x.typescript)
    for (let dir = posix.dirname(ROOT + path); !compiler && this.folder && dir.startsWith('/r'); dir = posix.dirname(dir)) {
      const at = `${dir}/node_modules/typescript`
      if (!this.versionAt(at)) continue
      if (!this.compilers.has(at)) {
        const found = installed(join(this.folder, at.slice(ROOT.length)))
        if (!found) this.io.log?.("the project's TypeScript is not one Verdict knows the bytes of: Verdict's own is used")
        this.compilers.set(at, found ?? OWN)
      }
      compiler = this.compilers.get(at)
      ts = compiler.ts
      const ranges = asked.map((x) => ts.VersionRange.tryParse(x))
      if (ranges.length && ranges.every(Boolean) && !ranges.some((x) => x.test(ts.version))) compiler = OWN
    }
    compiler ??= OWN
    ts = compiler.ts
    if (compiler === this.compiler) return
    if (this.still) throw new Unread()
    this.dispose()
    this.compiler = compiler
    this.projects = new Map()
    this.registry = registry(this.jsDoc())
    this.optionsKey = undefined
  }

  typing(f) {
    return [...this.typings].some((d) => f === d || f.startsWith(`${d}/`))
  }

  /** Changes when a package manager has finished an install: each writes its own file at the end. */
  installed() {
    const files = ['.yarn-state.yml', '.yarn-integrity', '.package-lock.json', '.modules.yaml']
    const stat = (dir, f) => statSync(join(this.folder, dir.slice(ROOT.length), 'node_modules', f), { throwIfNoEntry: false })
    return this.folder ? ['/r', ...this.ranges.keys()].map((dir) => [stat(dir, '')?.ino, ...files.map((f) => stat(dir, f)?.mtimeMs)]).join() : ''
  }

  /** The real file behind an installed declaration file or manifest, never one outside the workspace. */
  onDisk(f) {
    const own = this.typing(f)
    if (!(own || (this.libs && f.includes('/node_modules/'))) || !f.startsWith(ROOT) || !(AMBIENT.test(f) || f.endsWith('/package.json'))) return
    if (!this.libFiles.has(f)) {
      let found
      try {
        const at = realpathSync(join(this.folder, f.slice(ROOT.length)))
        const name = at.replaceAll('\\', '/')
        if (at.startsWith(join(this.folder, '/')) && (own || name.includes('/node_modules/')) && (AMBIENT.test(name) || name.endsWith('/package.json')) && statSync(at).isFile()) found = at
      } catch {} // not installed
      this.libFiles.set(f, found)
    }
    return this.libFiles.get(f)
  }

  /** Whether the package a file is in is installed in another version than the commit asks for: its types may not be the project's. */
  stale(f) {
    const [, dir, name] = /^(.*?)\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f) ?? []
    if (!this.types || !name) return false
    const key = `${dir}/node_modules/${name}`
    if (!this.versions.has(key)) this.versions.set(key, this.otherVersion(dir, name))
    return this.versions.get(key)
  }

  /** Whether a package the repository asks for is not here, or in another version: an install may change any answer. */
  outdated() {
    return (this.installs ??= [...this.ranges].some(([dir, asked]) => Object.keys(asked).some((name) => this.stale(`${dir}/node_modules/${name}/`) || this.uninstalled(name, `${dir}/`))))
  }

  otherVersion(dir, name) {
    // `a/k` is the `k` that `a` takes, `@a/k` another package.
    const overrides = new RegExp(`(^|[>\\s]|(^|[/>\\s])[^@/>\\s][^/>\\s]*/)${escape(name)}(@|$)`)
    const own = this.ranges.get(dir)?.[name]
    // One that lies higher may be there for any folder below. `catalog:`, a tag or a link says no version, in an override as well.
    const ranges = own ? [own] : [...this.ranges.values()].map((x) => x[name]).filter(Boolean)
    const asked = ranges.length ? [...ranges, ...this.overridden.filter(([x]) => overrides.test(x)).map(([, x]) => String(x))].map((x) => ts.VersionRange.tryParse(x)) : []
    const version = asked.length && asked.every(Boolean) ? ts.Version.tryParse(String(this.versionAt(`${dir}/node_modules/${name}`))) : undefined
    return !!version && !asked.some((x) => x.test(version))
  }

  versionAt(folder) {
    try {
      const file = join(this.folder, folder.slice(ROOT.length), 'package.json')
      const at = statSync(file)
      // A pipe or a device may never end.
      if (at.isFile() && at.size <= MAX_TEXT) return JSON.parse(readFileSync(file, 'utf8')).version
    } catch {} // not installed
  }

  /** A config that one of the commit's extends and git does not have: a package's, or one a tool writes. */
  setting(f) {
    if (!this.configs || !this.folder || !f.startsWith(ROOT) || !f.endsWith('.json') || this.stale(f)) return
    try {
      const at = realpathSync(join(this.folder, f.slice(ROOT.length)))
      return at.startsWith(join(this.folder, '/')) && statSync(at).isFile() ? at : undefined
    } catch {} // not there
  }

  /** The major version of the TypeScript nearest to the file, which decides what a setting that is not written means. `old`: before
   *  5.5 it told other types for the same code (a filter's callback did not narrow), so only itself can tell them. */
  compilerOf(path) {
    for (let dir = posix.dirname(ROOT + path); dir.startsWith('/r'); dir = posix.dirname(dir)) {
      const asked = this.ranges.get(dir)?.typescript
      const at = `${dir}/node_modules/typescript`
      const [, open, major, minor = 0] = /^([\^~>=v\s]*)(\d+)(?:\.(\d+))?/.exec((this.libs && !this.stale(`${at}/`) && this.versionAt(at)) || asked) ?? []
      if (major) return { major: +major, old: major < 5 || (+major === 5 && minor < 5 && !/[\^>]/.test(open)) }
    }
    return {}
  }

  /** The settings a type is told under; `sure`: they could be read, `both`: only a type that is the same strict and loose is.
   *  `unread`: some stand in a config that is not here, as before a package is installed. What those could say is left open. */
  told({ options, sure = true, guess = false, unread = false }, path) {
    // Of an installed one, what runs: its package.json can say anything.
    const { major, old } = this.compiler === OWN ? this.compilerOf(path) : { major: parseInt(ts.version), old: false }
    const six = major >= 6
    const both = guess || (!major && options.strict === undefined)
    const from = options.configFilePath ?? `${ROOT}tsconfig.json`
    const target = options.target ?? (six ? ts.ScriptTarget.ES2025 : five(options).target)
    // By its first name: 12 is `LatestStandard` too.
    const year = target <= ts.ScriptTarget.ES5 ? 'es5' : Object.keys(ts.ScriptTarget).find((k) => ts.ScriptTarget[k] === target).toLowerCase()
    // Without a config, as VSCode reads such a file. One that is not here may name an older year: only up to the newest that TypeScript 5 knows, since 5.7 or before it.
    const lib = options.lib ?? [!guess || options.target ? `lib.${year}.d.ts` : unread ? ['lib.es2024.d.ts', 'lib.es2023.d.ts'].find((name) => this.compiler.lib.has(name)) : 'lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts']
    const set = {
      ...Object.fromEntries(CHECKS.filter((k) => options[k] !== undefined && !(both && STRICT.includes(k))).map((k) => [k, options[k]])),
      // Where its packages of global types are looked for.
      ...(this.libs ? { configFilePath: options.configFilePath } : {}),
      ...(unread ? { noUncheckedIndexedAccess: options.noUncheckedIndexedAccess ?? true } : {}),
      ...(six && !unread && !options.types ? { types: [] } : {}), strict: both || (options.strict ?? six), target,
      lib: lib.filter((name) => this.compiler.lib.has(name)) // a name of one that is not here is missing, like any other
    }
    const every = !set.types || set.types.includes('*')
    const wanted = [...(set.types ?? []).filter((n) => n !== '*'), ...(every ? [...this.dependencies].filter((n) => n.startsWith('@types/')).map((n) => n.slice(7)) : [])]
    const absent = wanted.filter((n) => this.untyped(n, from, set))
    // Packages bring Node's types along, which only the installed ones tell. A config that is not here may leave them out.
    if (every && (unread || !this.libs) && (this.dependencies.size || this.partial)) absent.push('node')
    // Without it TypeScript 5 goes by `module`, 6 as a bundler does.
    // shortcut: with a config that is not here, as a bundler does unless the project's own `module` decides it; matters where a package has other types for each way.
    const decides = !guess || (unread && (options.module === ts.ModuleKind.CommonJS || options.module >= ts.ModuleKind.Node16))
    const kind = options.moduleResolution ?? (major && !six && decides ? five(options).resolution : undefined)
    const reset = this.dependencies.has(RESET) && !ts.resolveModuleName(RESET, from, { moduleResolution: ts.ModuleResolutionKind.Bundler }, this.fs).resolvedModule
    return { set, kind, sure: sure && !old && !reset, both, absent, unread }
  }

  /** Whether the package of global types is not here. */
  untyped(name, from, options) {
    return !ts.resolveTypeReferenceDirective(name, from, options, this.fs).resolvedTypeReferenceDirective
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
      if (got[i] === undefined) this.unreadable.add(p)
      this.texts.set(p, long ? '' : (got[i] ?? ''))
    })
    this.version++
    return true
  }

  /** The project that holds the file: the options of its tsconfig (or jsconfig) and the declaration files that includes. */
  async project(path) {
    if (!this.projects.has(path)) {
      let found
      for (let i = 0; i < 8; i++) {
        this.missing.clear()
        found = this.projectOf(path)
        if (!this.missing.size) break
        await this.load([...this.missing])
      }
      const { options } = found
      const { NodeNext, Bundler, Classic } = ts.ModuleResolutionKind
      if (this.types && this.folder) for (const d of options.typeRoots ?? []) if (d.startsWith(ROOT) && !d.includes('/node_modules') && !this.dirs.has(d)) this.typings.add(d)
      const told = this.types ? this.told(found, path) : undefined
      const kind = told ? told.kind : options.moduleResolution
      const next = {
        ...(options.paths ? { paths: options.paths, pathsBasePath: options.pathsBasePath } : {}), ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
        ...(options.customConditions ? { customConditions: options.customConditions } : {}), ...(options.rootDirs ? { rootDirs: options.rootDirs } : {}),
        strict: options.strict ?? true, jsx: ts.JsxEmit.Preserve, allowJs: true, noEmit: true, skipLibCheck: true, allowImportingTsExtensions: true, resolveJsonModule: true, esModuleInterop: true,
        ...(ts.versionMajorMinor < '6' ? {} : { types: ['*'] }), // all that is installed, as TypeScript 5 does when no config says; 6 takes none (`told`)
        target: ts.ScriptTarget.ESNext, lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], libReplacement: false,
        module: kind >= ts.ModuleResolutionKind.Node16 && kind <= NodeNext ? ts.ModuleKind.NodeNext : ts.ModuleKind.ESNext,
        moduleResolution: kind === undefined || kind === Classic ? Bundler : kind,
        ...told?.set
      }
      // shortcut: 200 declaration files of a project, 10 without a clone; a global of the others stays unknown.
      const ambient = found.ambient.slice(0, this.remote ? 10 : 200)
      const project = { options: next, ambient, optionsKey: JSON.stringify(next), key: JSON.stringify([next, ambient]), both: told?.both, absent: told?.absent, unread: told?.unread, sure: told?.sure && ambient.length === found.ambient.length }
      // Not all of its settings could be read: the next search may read more.
      if (this.missing.size) return project
      this.projects.set(path, project)
    }
    return this.projects.get(path)
  }

  /** Reads names as the project of the file does. */
  async configure(path) {
    const { options, ambient, optionsKey, both, absent, unread } = await this.project(path)
    Object.assign(this, { ambient, both, absent, unread })
    if (optionsKey === this.optionsKey) return
    this.optionsKey = optionsKey
    this.options = options
    this.start()
  }

  configHost(path) {
    const file = ROOT + path
    // What a config includes of this one file and the declaration files, without listing the repository.
    const only = (dir) => {
      const at = dir.endsWith('/') ? dir : dir + '/'
      const rest = file.startsWith(at) ? file.slice(at.length) : undefined
      const cut = rest?.indexOf('/') ?? -1
      const { files = [], directories = [] } = this.declared.get(at.slice(0, -1)) ?? {}
      return { files: [...new Set([...files, ...(rest !== undefined && cut < 0 ? [rest] : [])])], directories: [...new Set([...directories, ...(cut < 0 ? [] : [rest.slice(0, cut)])])] }
    }
    return { ...this.fs, readDirectory: (root, extensions, excludes, includes, depth) => ts.matchFiles(root, extensions, excludes, includes, true, '/r', depth, only, (x) => x) }
  }

  /** As VSCode looks for it: the nearest config above the file that holds it, by itself or by a reference. Read as data. */
  projectOf(path) {
    const file = ROOT + path
    const host = this.configHost(path)
    const parse = (name) => {
      try {
        this.configs = this.types
        return ts.getParsedCommandLineOfConfigFile(name, {}, host)
      } catch {
        return { options: {}, fileNames: [], errors: [{}] } // `"references": [null]`
      } finally {
        this.configs = false
      }
    }
    // An error is a setting of a newer TypeScript that could not be read; "no inputs" (18002, 18003) and a config that is not here (5083, 6053) are none.
    const as = ({ options, fileNames, errors }, more = false) => {
      const unread = errors.some((e) => e.code === 5083 || e.code === 6053)
      return { options, guess: more || unread, unread, sure: errors.every((e) => [18002, 18003, 5083, 6053].includes(e.code)), ambient: fileNames.map((f) => f.slice(ROOT.length)).filter((p) => (AMBIENT.test(p) || (this.adding.has(p) && p !== path)) && this.tree.has(p)) }
    }
    const project = projectConfig(ts, file, this.fs.fileExists, parse)
    // No config at all: every declaration file that is not somebody else's or built.
    return project ? as(project.config, !project.includes) : { options: {}, guess: true, ambient: [...this.tree].filter((p) => AMBIENT.test(p) && !/(^|\/)(vendor|node_modules|dist|build|fixtures|__fixtures__)\//.test(p)) }
  }

  /** Confirm the asset importer's project without changing the language service's options. */
  async assetProject(path) {
    const file = ROOT + path
    const settings = new Map()
    const seen = new Set()
    const missing = new Set()
    let limited = false
    const inTree = (name) => name.startsWith(ROOT) && this.tree.has(name.slice(ROOT.length))
    const host = {
      ...this.configHost(path),
      fileExists: inTree,
      directoryExists: (name) => this.dirs.has(name),
      realpath: (name) => name,
      getDirectories: () => [],
      readFile: (name) => {
        if (!inTree(name)) return
        const path = name.slice(ROOT.length)
        if (!settings.has(path)) {
          if (settings.size >= MAX_CONFIG_FILES) {
            limited = true
            return
          }
          settings.set(path, this.links.has(path) || this.big.has(path) || this.unreadable.has(path) ? undefined : this.texts.get(path))
          if (!this.texts.has(path) && !this.links.has(path)) missing.add(path)
        }
        return settings.get(path)
      }
    }
    for (let dir = posix.dirname(file); dir === '/r' || dir.startsWith(ROOT); dir = posix.dirname(dir)) {
      const name = ['tsconfig.json', 'jsconfig.json'].map((n) => `${dir}/${n}`).find(inTree)
      if (!name) continue
      const pending = [name]
      while (pending.length) {
        this.check()
        const at = pending.pop()
        if (seen.has(at) || !inTree(at)) continue
        seen.add(at)
        let config
        for (;;) {
          missing.clear()
          config = ts.getParsedCommandLineOfConfigFile(at, {}, host)
          if (limited) return
          if (!missing.size) break
          if (this.still) return
          const paths = [...missing]
          const texts = await this.io.read(paths)
          this.check()
          paths.forEach((p, i) => settings.set(p, typeof texts[i] === 'string' && texts[i].length <= MAX_TEXT ? texts[i] : undefined))
        }
        if (!config) return
        if (config.fileNames.includes(file)) {
          if (config.errors.every((error) => error.code === 18002 || error.code === 18003)) return config.options
          return
        }
        for (const reference of (config.projectReferences ?? []).slice().reverse()) pending.push(ts.resolveProjectReferencePath(reference))
      }
    }
  }

  async assetPath(path, spec, previous) {
    const bare = spec.replace(ASSET_SUFFIX, '')
    if (!TEXT.test(bare) || /^\.\.?\//.test(spec)) return
    const names = new Set([spec, bare])
    const pkg = packageOf(bare)
    const from = ROOT + path
    const answered = previous.state === 'found' || previous.state === 'library'
    if (answered) {
      if (this.options.moduleResolution < ts.ModuleResolutionKind.Node16 || this.options.resolvePackageJsonExports === false) return
      const normal = this.resolve(spec, from)
      const exported = ts.resolveModuleName(spec, from, { ...this.options, paths: undefined, baseUrl: undefined }, this.fs).resolvedModule
      if (!exported || exported.resolvedFileName !== normal?.resolvedFileName || this.exportingPackage(exported.originalPath ?? exported.resolvedFileName) !== pkg) return
      if (previous.state === 'found' ? !previous.places.every(({ path }) => ROOT + path === exported.resolvedFileName) : previous.name !== pkg) return
    }
    const options = await this.assetProject(path)
    if (!options) return
    const { paths, baseUrl, pathsBasePath } = options
    const inTree = (base, target) => {
      if (base !== '/r' && !base.startsWith(ROOT)) return
      if (ts.isRootedDiskPath(target) || ts.isUrl(target)) return
      const to = posix.join(base.slice(ROOT.length), ts.normalizeSlashes(target))
      if (!to.startsWith('../') && this.tree.has(to)) return to
    }
    if (paths) for (const name of names) {
      const match = ts.matchPatternOrExact(ts.tryParsePatterns(paths), name)
      if (match === undefined) continue
      const lead = typeof match === 'string' ? match : match.prefix + '*' + match.suffix
      const star = typeof match === 'string' ? undefined : ts.matchedText(match, name)
      const targets = paths[lead]
      if (!Array.isArray(targets)) return
      for (const target of targets) {
        if (typeof target !== 'string') return
        const to = inTree(baseUrl ?? pathsBasePath ?? '/r', star === undefined ? target : target.replace('*', () => star))
        if (!to) continue
        if (TEXT.test(to)) {
          if (answered && (this.tree.has(to + '.d.ts') || this.tree.has(to.replace(/\.([^./]+)$/, '.d.$1.ts')))) return
          return to
        }
        break
      }
    }
    if (!baseUrl || answered || this.exportingPackage(from) === pkg) return
    for (let dir = posix.dirname(from); dir !== '/'; dir = posix.dirname(dir))
      if (Object.hasOwn(this.ranges.get(dir) ?? {}, pkg)) return
    return [...names].map((name) => inTree(baseUrl, name)).find((to) => to && TEXT.test(to))
  }

  exportingPackage(path) {
    for (let dir = posix.dirname(path); dir === '/r' || dir.startsWith(ROOT); dir = posix.dirname(dir)) {
      const manifest = dir + '/package.json'
      if (!this.fs.fileExists(manifest)) continue
      const own = JSON.parse(this.fs.readFile(manifest) ?? 'null')
      return own?.exports != null ? own.name : undefined
    }
  }

  start() {
    // The last one holds the parsed files until this one has them too.
    this.before?.dispose()
    this.before = this.svc
    this.imports.clear()
    this.version++
    this.cache = ts.createModuleResolutionCache('/r', (x) => x, this.options)
    const text = (f) => {
      if (!f.startsWith(ROOT) || !(this.typing(f) || f.includes('/node_modules/'))) return f.startsWith(ROOT) ? this.texts.get(f.slice(ROOT.length)) : this.fs.readFile(f)
      const at = this.onDisk(f)
      if (!at) return this.declarations?.get(f)
      const had = this.libTexts.get(f)
      if (had !== undefined) return had
      if (this.still) return void (this.short = true)
      const { size } = statSync(at)
      const { files, bytes, heap } = this.room()
      // Nothing else looks at the heap while TypeScript reads these.
      this.tight ||= this.larger && heavy(heap)
      if (this.tight || this.libTexts.size >= files || this.libBytes + size > bytes) return void (this.libFull = true)
      this.libBytes += size
      this.libTexts.set(f, readFileSync(at, 'utf8'))
      return this.libTexts.get(f)
    }
    this.libTexts.clear()
    this.libBytes = 0
    this.libFull = this.tight = false
    this.svc = ts.createLanguageService({
      ...this.fs,
      useCaseSensitiveFileNames: () => true,
      jsDocParsingMode: this.jsDoc(),
      getCompilationSettings: () => (this.libs || this.typings.size || this.declarations ? this.options : { ...this.options, types: [] }),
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

  jsDoc() {
    return this.types ? ts.JSDocParsingMode.ParseAll : ts.JSDocParsingMode.ParseForTypeErrors // JavaScript's, whose types stand there
  }

  dispose() {
    for (const svc of [this.svc, this.before]) svc?.dispose()
    this.svc = this.before = this.alone = undefined
  }

  /** Whether the heap is full even without the other commit. */
  full() {
    const { heap } = this.room()
    if (!heavy(heap)) return false
    this.others?.()
    return heavy(heap)
  }

  room() {
    return ROOMS[Number(this.larger)]
  }

  /** Too much is loaded: the next read starts over with an empty project. */
  reset(keep = []) {
    this.dispose()
    const kept = [...this.texts].filter(([p]) => p.endsWith('.json'))
    this.texts = new Map(kept)
    this.roots = new Set(keep.length ? [...keep, ...this.ambient] : [])
    this.registry = registry(this.jsDoc())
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

  /** Files TypeScript asked for, as files of the project: `declare module './x'` asks for x, but does not bring it in. */
  async join(paths) {
    await this.load(paths)
    for (const p of paths) this.roots.add(p)
    this.version++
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
   *  only trusted without any), `apart` when an import leads to nothing that can be read here: to no file (`nowhere`) or to one there was no room for (`lost`). A checker keeps what it once
   *  found missing without asking again, so each look has its own. `stand`: a file in place of an import that leads to nothing;
   *  `other`: settings to look with instead of the program's. `some`: what `stand` leaves out stays missing. `old`: what is installed in another version counts as missing. */
  asking(look, stand, files = [], other, some = false, old = false) {
    const program = this.svc.getProgram()
    const unread = new Set()
    const met = { unread, apart: false, lost: false, nowhere: false }
    const checker = ts.createTypeChecker({
      ...program,
      ...(other ? { getCompilerOptions: () => ({ ...program.getCompilerOptions(), ...other }) } : {}),
      // Ahead of the others: of two values with one name the first counts.
      ...(stand ? { getSourceFiles: () => [...files, ...program.getSourceFiles().filter((f) => (!this.gone?.dom || !DOM.test(f.fileName)) && !(old && this.stale(f.fileName)))] } : {}),
      getSourceFile: (f) => {
        const file = files.find((x) => x.fileName === f) ?? program.getSourceFile(f)
        const path = f.slice(ROOT.length)
        if (f.startsWith(ROOT) && this.tree.has(path)) (!file || this.big.has(path)) && unread.add(path)
        else if (!file) met.apart = met.lost = true
        return file
      },
      getResolvedModule: (...at) => {
        const found = program.getResolvedModule(...at)
        if (found?.resolvedModule && !(old && this.stale(found.resolvedModule.resolvedFileName))) return found
        // For the path a name would print with, TypeScript asks again in the way of the file, not of the import: that says nothing of what is here.
        const [file, name, mode] = at
        const same = [...file.imports, ...file.moduleAugmentations].filter((x) => x.text === name)
        if (same.length && !same.some((x) => program.getModeForUsageLocation(file, x) === mode)) return found
        met.apart = met.nowhere = true
        const other = stand?.(name, file)
        return other ? { resolvedModule: { resolvedFileName: other.fileName, extension: '.d.ts', isExternalLibraryImport: false } } : found
      }
    })
    program.getTypeChecker = () => checker
    // What TypeScript could not work out prints as `any` and stays that through calls, members and unions: here it has another name.
    if (stand && this.types && !some) checker.getTypeAtLocation(undefined).aliasSymbol = files[0].locals.get('$Any')
    met.apart = met.lost = met.nowhere = false // what only starting asked for, as the packages whose types the repository adds to
    return Object.assign(met, look())
  }

  /** `look` again, twice, with something in place of what no import here leads to: a type that can be called, extended and compared
   *  with, has every one of `names`, and narrows what it is given. What is found each time does not depend on what is missing.
   *  `path`: in place of globals nothing declares, too, as that file sees them. `only`: in place of these imports alone. `old`: as in `asking`.
   *  `sums`: the first time it is a string as well. Of an object TypeScript says `any` for a sum, as it does of what is missing; a string and anything
   *  (a number, a bigint) make a string. Then it is a bigint, which alone gives `-a * 2n` a type, and a number, for code that asks for one: nothing is two of them. */
  otherwise(names, look, path, only, old, sums, globalNames) {
    const program = this.svc.getProgram()
    const [lost, all, inside, required] = [new Set(), new Set(), new Set(), new Set()]
    let passed = false
    const tagless = (!globalNames || globalNames.has('JSX')) && (!only || path) && this.tagless()
    if (only) this.gone = undefined
    const strays = path ? this.strays(path, !!only, old, globalNames) : ''
    for (const file of program.getSourceFiles()) {
      if (!file.fileName.startsWith(ROOT)) continue
      for (const spec of file.imports) {
        const by = spec.parent
        const clause = by.importClause
        const many = clause?.namedBindings ?? by.exportClause
        const picked = (many?.elements ?? []).map((x) => (x.propertyName ?? x.name).text)
        for (const n of picked) all.add(n)
        const at = program.getResolvedModule(file, spec.text, program.getModeForUsageLocation(file, spec))?.resolvedModule
        if (at && !(old && this.stale(at.resolvedFileName))) continue
        for (const n of picked) lost.add(n)
        passed ||= ts.isExportDeclaration(by) && !many
        const assigned = ts.isExternalModuleReference(by) || ts.isCallExpression(by) ? by.parent.name : undefined
        if (ts.isExternalModuleReference(by) || (ts.isCallExpression(by) && by.expression.kind !== ts.SyntaxKind.ImportKeyword)) required.add(spec.text)
        // `React.X`: X of the default export, or of the module.
        for (const [local, into] of [[clause?.name, inside], [many?.name, lost], [assigned, inside]])
          for (const m of local?.text ? file.text.matchAll(wholeWord(local.text)) : []) {
            const member = /^\s*\.\s*([\w$]+)/.exec(file.text.slice(m.index + m[0].length, m.index + m[0].length + 80))?.[1]
            if (member) into.add(member)
          }
      }
    }
    const word = (n) => /^[A-Za-z_$][\w$]*$/.test(n) && n !== 'default'
    const some = '<A = any, B = any, C = any, D = any>'
    const type = (n) => `export interface ${n}${some} extends $Any {}\n`
    const has = (list) => [...list].filter(word).map((n) => `${n}: $Any; `).join('')
    return [`${some}(...all: $Any[]): $Any`, '(v: boolean, ...all: string[]): asserts v; (v: any, ...all: any[]): v is $Any', ...(sums ? Array(2).fill(`${some}(...all: $Any[]): $Any`) : [])].map((call, i) => {
      const worth = (text) => (!sums || i === 1 ? text : text.replace('interface $Any {', `type $Any = $All & ${['string', '', 'bigint', 'number'][i]}\ninterface $All {`).replace('const $Default: $AnyDefault', 'const $Default: $AnyDefault & $Any').replace(/export interface (.*) extends \$Any \{\}/g, 'export type $1 = $Any').replaceAll('extends $Any ', 'extends $All '))
      const any = `interface $Any { ${has(names)}[key: string]: $Any; [Symbol.iterator](): Iterator<$Any, $Any, $Any>; ${call}; new ${some}(...all: $Any[]): $Any }\n`
        + `interface $Default${some} extends $Any {}\ninterface $AnyDefault extends $Any { ${has(inside)} }\ndeclare const $Default: $AnyDefault\ndeclare namespace $Default {\n${[...inside].filter(word).map(type).join('')}}\n`
      const [module, assigned] = [`${[...(passed ? all : lost)].filter(word).map((n) => `${type(n)}export declare const ${n}: $Any\n`).join('')}export default $Default\n`, 'export = $Default\n']
        .map((rest, i) => Object.assign(ts.createSourceFile(`/apart${i}.d.ts`, worth(any + rest), ts.ScriptTarget.ESNext, true), { imports: [], moduleAugmentations: [], ambientModuleNames: [] }))
      const jsx = tagless ? `declare namespace JSX { interface IntrinsicElements { [tag: string]: $Any } interface IntrinsicAttributes { key: $Any } interface IntrinsicClassAttributes<T> { ref: $Any } ${only ? 'interface Element {} ' : ''}}\n` : ''
      return this.asking(look, (name, from) => (only && !only(name, from.fileName) ? undefined : required.has(name) ? assigned : module), [module, assigned, ...(jsx || strays ? [Object.assign(ts.createSourceFile('/apart2.d.ts', worth(any + jsx + strays), ts.ScriptTarget.ESNext, true), { imports: [], moduleAugmentations: [], ambientModuleNames: [] })] : [])],
        // Strict without the one for indexes is a third way: `list[0] ?? 'x'` has another type there than in both others.
        only ? undefined : this.both && i === 1 ? LOOSE : this.unread ? { noUncheckedIndexedAccess: false } : undefined, !!only, old)
    })
  }

  /** Declarations for each name in the loaded files that no global has: where one is used without being declared there, its package
   *  (Node's types, a test runner's) is not here. Nearly all are members or locals, which a global of their name does not touch.
   *  A global of the DOM counts as missing when a package that is not here may declare it otherwise, but not with `sole`: only what
   *  nothing declares. What a library declares is known, also where it is no type (`console`) or no value (`Record`). */
  strays(path, sole, old, globalNames) {
    const checker = this.svc.getProgram().getTypeChecker()
    const [names, chains, absent] = [new Set(), new Set(), new Set(this.absent)]
    const js = /\.[cm]?jsx?$/
    for (const file of this.svc.getProgram().getSourceFiles()) {
      if (!file.fileName.startsWith(ROOT)) continue
      // In JavaScript these are CommonJS's own, no globals: TypeScript gives them their meaning only while nothing else does.
      for (const n of file.identifiers.keys()) if (!/^(require|module|exports)$/.test(n) || !(js.test(path) || js.test(file.fileName))) names.add(n)
      // `NodeJS.Timeout`: a type inside a namespace.
      if (!this.chains.has(file)) this.chains.set(file, new Set(file.text.match(/(?<![\w$.])[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+/g)))
      for (const c of this.chains.get(file)) chains.add(c)
      for (const { fileName } of file.typeReferenceDirectives) if (this.untyped(fileName, file.fileName, this.options)) absent.add(fileName)
    }
    // There was no room for all that is installed.
    if (this.libFull) absent.add('node')
    // Of the packages of global types only Node's, Bun's and those that are no `@types/` one say anything about what the DOM has.
    this.gone = { dom: !sole && (this.unread || [...absent].some((n) => n === 'bun' || (n !== 'node' && !this.dependencies.has(`@types/${n}`)))) }
    const { Value, Type, Namespace } = ts.SymbolFlags
    const free = (n, meaning) => {
      if (globalNames && !globalNames.has(n) || ts.stringToToken(n)) return false
      const from = (is, kind = meaning) => !!checker.resolveName(n, undefined, kind, false)?.declarations?.every((d) => is(d.getSourceFile().fileName))
      const library = (f) => !this.tree.has(f.slice(ROOT.length)) && !(old && this.stale(f))
      return (!checker.resolveName(n, undefined, meaning, false) && !from(library, Value | Type | Namespace)) || (old && from((f) => this.stale(f))) || (this.gone.dom && from((f) => DOM.test(f))) || (!sole && meaning === Value && absent.has('node') && TIMERS.test(n))
    }
    let out = ''
    // A component library or a file that is not read here may add to these.
    for (const f of globalNames ? [] : this.svc.getProgram().getSourceFiles()) if (DOM.test(f.fileName)) for (const [, map, kind] of f.text.matchAll(/^interface (\w+(TagName|Event)Map)\b/gm)) out += `interface ${map} { [name: ${kind === 'Event' ? 'string' : TAGS}]: $Any }\n`
    for (const n of names) if (/^[A-Za-z_$][\w$]*$/.test(n) && n !== 'JSX') out += `${free(n, Value) ? `declare var ${n}: $Any\n` : ''}${free(n, Type | Namespace) ? `interface ${n} extends $Any {}\n` : ''}`
    for (const c of chains) {
      const [root, ...rest] = c.split('.')
      if (root === 'JSX' || !free(root, Type | Namespace) || rest.some((n) => ts.stringToToken(n))) continue
      const inner = (i) => `interface ${rest[i]} extends $Any {} ${rest[i + 1] ? `namespace ${rest[i]} { ${inner(i + 1)} } ` : ''}`
      out += `declare namespace ${root} { ${inner(0)}}\n`
    }
    return out
  }

  /** Whether an `any` in what JavaScript code says of a name is all TypeScript would ever know, as for a parameter nobody wrote a type
   *  for: every name in its declaration, and in those of the names there, is known. */
  untold(node) {
    if (!/\.[cm]?jsx?$/.test(node.getSourceFile().fileName)) return false
    const checker = this.svc.getProgram().getTypeChecker()
    const seen = new Set()
    const outside = new Map()
    /** What other files can see of a file, and so add to. */
    const seenOutside = (file) => {
      const own = () => (ts.isExternalModule(file) || file.commonJsModuleIndicator ? checker.getExportsOfModule(file.symbol) : [...(file.locals?.values() ?? [])])
      if (!outside.has(file)) outside.set(file, new Set(own().flatMap((x) => (x.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(x) : x).declarations ?? [])))
      return outside.get(file)
    }
    /** Whether a package that is missing may give it another form or another member: `declare module './lib' { function a(): string }`.
     *  Not seen through `lib['a']` or `const { a } = lib`. */
    const grows = (n, symbol) => !(symbol.flags & (ts.SymbolFlags.BlockScopedVariable | ts.SymbolFlags.TypeAlias)) && (symbol.declarations ?? []).some((d) => {
      if (d.name === n) return false // it says what itself is
      const all = seenOutside(d.getSourceFile())
      return all.has(d) || (!!d.parent && (ts.isClassLike(d.parent) || ts.isInterfaceDeclaration(d.parent)) && all.has(d.parent))
    })
    const known = (d) => {
      const file = d.getSourceFile()
      // What is missing may add to TypeScript's own declarations.
      if (!file.fileName.startsWith(ROOT)) return false
      const top = ts.isSourceFile(d) ? d : ts.findAncestor(d, (n) => ts.isStatement(n) || ts.isClassElement(n)) ?? d
      if (seen.has(top)) return true
      seen.add(top)
      // shortcut: 300 declarations of one name; more stay unknown.
      return seen.size <= 300 && (ts.isSourceFile(d) ? (d.symbol?.exports?.get('export=')?.declarations ?? []).every(known) : walk(top)) && (!ts.isClassElement(top) || (top.parent.heritageClauses ?? []).every(walk))
    }
    const walk = (n) => {
      // What a file exports as a whole has no name to ask.
      if (ts.isStringLiteralLike(n)) return !n.getSourceFile().imports.includes(n) || (!!this.resolve(n.text, n.getSourceFile().fileName) && (checker.getSymbolAtLocation(n)?.declarations ?? []).every(known))
      if (ts.isJsxOpeningLikeElement(n) || ts.isJsxFragment(n)) if (this.tagless(n.getSourceFile())) return false
      if (ts.isJSDocLinkLike(n)) return true
      // Its result is written, and nothing around it gives its parameters a type.
      if (ts.isFunctionDeclaration(n) && ts.getJSDocReturnType(n)) return ![...(n.jsDoc ?? []), ...n.parameters].some((x) => !walk(x))
      if (!ts.isIdentifier(n)) return (n.jsDoc ?? []).every(walk) && !ts.forEachChild(n, (x) => !walk(x))
      const { parent } = n
      if ((ts.isJSDocTag(parent) && parent.tagName === n) || (ts.isJSDocParameterTag(parent) && parent.name === n)) return true
      let symbol = ts.isShorthandPropertyAssignment(parent) ? checker.getShorthandAssignmentValueSymbol(parent) : checker.getSymbolAtLocation(n)
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol)
      // A member of an `any`: what that is of is asked too.
      if (!symbol) return (ts.isPropertyAccessExpression(parent) && parent.name === n) || /^(require|module|exports)$/.test(n.text)
      return !checker.isUnknownSymbol(symbol) && !grows(n, symbol) && (symbol.declarations ?? []).every(known)
    }
    return walk(node)
  }

  /** Whether nothing read here says what `<div>` takes: that comes with a package too (React's types), but no import has to name it. */
  tagless(file) {
    const checker = this.svc.getProgram().getTypeChecker()
    if (file && file.languageVariant !== ts.LanguageVariant.JSX) return false
    // TypeScript takes every JavaScript file for one that may hold tags.
    if (file && /\.[cm]?js$/.test(file.fileName) && !this.svc.getProgram().getSourceFiles().some((f) => f.fileName.startsWith(ROOT) && f.transformFlags & ts.TransformFlags.ContainsJsx)) return false
    return !checker.resolveName('JSX', undefined, ts.SymbolFlags.Namespace, false) && !(file && checker.getJsxIntrinsicTagNamesAt(file).length)
  }

  /** What the types written in a declaration name: symbols of the repository, or `lost`, something no import here leads to. Each
   *  declaration is walked once per checker: a call of `app.get` alone asks about hundreds, for every one of its forms. */
  named(node) {
    const checker = this.svc.getProgram().getTypeChecker()
    if (!this.names.has(checker)) this.names.set(checker, new Map())
    const known = this.names.get(checker)
    if (known.has(node)) return known.get(node)
    const found = { lost: false, symbols: new Set() }
    known.set(node, found)
    const walk = (n) => {
      if (found.lost || ts.isBlock(n)) return
      // A member without a written type has what its value has.
      if (ts.isClassElement(n) && !n.type) {
        const type = checker.getTypeAtLocation(n)
        if (checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation).includes('$Any')) return void (found.lost = true)
        for (const symbol of [type.symbol, type.aliasSymbol]) if (symbol) found.symbols.add(symbol)
      }
      const name = ts.isTypeReferenceNode(n) ? n.typeName : ts.isExpressionWithTypeArguments(n) || ts.isNewExpression(n) ? n.expression : ts.isTypeQueryNode(n) ? n.exprName : ts.isImportTypeNode(n) ? (n.qualifier ?? n.argument) : undefined
      if (name) {
        let symbol = checker.getSymbolAtLocation(name)
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol)
        if (!symbol || checker.isUnknownSymbol(symbol)) return void (found.lost = true)
        found.symbols.add(symbol)
      }
      ts.forEachChild(n, walk)
    }
    walk(node)
    return found
  }

  /** Whether one of `types`, or what `nodes` declare, has something no import here leads to in it, itself or through types of
   *  the repository. A named type prints as its name alone, so its declarations are followed. */
  lacks(types, nodes = []) {
    const checker = this.svc.getProgram().getTypeChecker()
    const seen = new Set(types)
    const symbols = new Set()
    for (const type of seen) {
      if (checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation).includes('$Any')) return true
      for (const symbol of [type.symbol, type.aliasSymbol]) if (symbol) symbols.add(symbol)
      const parts = type.isUnionOrIntersection() ? type.types : type.objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(type) : type.objectFlags & ts.ObjectFlags.ObjectLiteral ? type.getProperties().map((x) => checker.getTypeOfSymbol(x)) : []
      for (const part of [...parts, ...(type.aliasTypeArguments ?? [])]) seen.add(part)
    }
    const add = (node) => {
      const { lost, symbols: more } = this.named(node)
      for (const symbol of more) symbols.add(symbol)
      return lost
    }
    if (nodes.some(add)) return true
    for (const symbol of symbols)
      for (const d of symbol.declarations ?? []) {
        const { fileName } = d.getSourceFile()
        if (fileName.startsWith('/apart') || (fileName.startsWith(ROOT) && !ts.isSourceFile(d) && add(d))) return true
      }
    return false
  }

  /** Whether the way to the name goes through something that what no import here leads to decides, and TypeScript just takes one:
   *  the form of a function that has several (what is missing may be in its own parameters), or a type narrowed by it. Asked
   *  while `otherwise` looks. */
  forked(node) {
    const checker = this.svc.getProgram().getTypeChecker()
    const seen = new Set()
    const way = (n) => {
      if (!n || seen.has(n)) return false
      seen.add(n)
      const type = n !== node && ts.isExpression(n) && checker.getTypeAtLocation(n)
      if (type && (type.isUnion() ? type.types : [type]).some((x) => x.isIntersection() && x.types.some((y) => y.symbol?.name === '$Any'))) return true
      if (ts.isCallOrNewExpression(n)) {
        const called = checker.getTypeAtLocation(n.expression)
        const forms = ts.isNewExpression(n) ? called.getConstructSignatures() : called.getCallSignatures()
        const given = () => this.lacks((n.arguments ?? []).filter((a) => !ts.isFunctionLike(a)).map((a) => checker.getTypeAtLocation(a)))
        // Kept too: every `app.get(...)` of a file asks about the same forms.
        const takes = (f) => this.forms.get(f) ?? this.forms.set(f, this.lacks(f.parameters.map((x) => checker.getTypeOfSymbol(x)), [...(f.declaration.typeParameters ?? []), ...f.declaration.parameters])).get(f)
        const from = (root) => (f) => f.declaration?.getSourceFile().fileName.startsWith(root)
        if (forms.length > 1 && !from('/apart')(forms[0]) && (forms.some((f) => from(ROOT)(f) && takes(f)) || given())) return true
        return way(n.expression)
      }
      if (ts.isIdentifier(n)) {
        let d = checker.getSymbolAtLocation(n)?.valueDeclaration
        while (d && ts.isBindingElement(d)) d = d.parent.parent
        return !!d && ts.isVariableDeclaration(d) && way(d.initializer)
      }
      return way(n.expression)
    }
    const { parent } = node
    if (ts.isPropertyAccessExpression(parent) && parent.name === node) return way(ts.isCallOrNewExpression(parent.parent) && parent.parent.expression === parent ? parent.parent : parent.expression)
    if (ts.isCallOrNewExpression(parent) && parent.expression === node) return way(parent)
    if (ts.isBindingElement(parent)) return way(ts.findAncestor(parent, ts.isVariableDeclaration)?.initializer)
    // The function called decides what a key means, never what the value beside it does.
    return ts.isObjectLiteralElementLike(parent) && parent.name === node && way(ts.findAncestor(parent, (n) => ts.isCallOrNewExpression(n) || ts.isStatement(n)))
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
    // A type can be told of what has no place: `this`, or a member a mapped type makes.
    if (symbol && !checker.isUnknownSymbol(symbol) && (this.types || symbol.declarations?.length)) return { symbol }
    const { parent } = node
    if (this.types && (ts.isKeyword(node.kind) || ts.isNamedTupleMember(parent))) return {}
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

  /** The package an import names, when the repository or Node says it is one. */
  library(spec) {
    if (/^[./#]/.test(spec)) return
    const name = packageOf(spec)
    if (spec.startsWith('node:') || builtinModules.includes(name)) return spec
    return this.dependencies.has(name) || this.dependencies.has(`@types/${name}`) ? name : undefined
  }

  /** Whether the commit asks for the package an import names, or for its types, and it is nowhere here, in no version: which one is
   *  right only the package manager knows. Not said where Yarn's own loader may have it, or not every package.json was read. */
  uninstalled(spec, from) {
    const name = spec.startsWith('node:') || builtinModules.includes(packageOf(spec)) ? '@types/node' : packageOf(spec)
    if (/^[./#]/.test(spec) || [...this.packages.keys()].some((x) => x.endsWith(`/node_modules/${name}`)) || (this.folder && this.partial)) return false // of this repository itself
    const inside = [...this.ranges.keys()]
    for (let dir = posix.dirname(from); dir.startsWith('/r'); dir = posix.dirname(dir)) inside.push(dir)
    const above = []
    if (this.folder) for (let dir = this.folder; dir !== dirname(dir);) above.push((dir = dirname(dir)))
    const at = (dir) => join(this.folder, dir.slice(ROOT.length))
    const dirs = this.folder ? [...new Set([...inside.map(at), ...above])] : []
    if (dirs.some((dir) => ['.pnp.cjs', '.pnp.js'].some((f) => existsSync(join(dir, f))))) return false
    return [name, `@types/${name}`].some((n) => this.dependencies.has(n) && !dirs.some((dir) => existsSync(join(dir, 'node_modules', n))))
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
    /** Declarations earlier clicks read fill their room, or the other commit the heap: once more with this one's alone. */
    const alone = () => {
      fresh = true
      if (this.tight) this.others?.()
      this.start()
    }
    for (let round = 0; ; round++) {
      this.check()
      const file = this.source(path)
      const node = file && ts.getTouchingPropertyName(file, pos)
      if (!node || node.getStart(file) > pos || !(ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node) || (this.types && ts.isKeyword(node.kind)))) return { state: 'none' }
      if (ts.isStringLiteralLike(node) && !ts.isPropertyName(node) && !ts.isElementAccessExpression(node.parent)) {
        const to = this.resolve(node.text, ROOT + path)?.resolvedFileName.slice(ROOT.length)
        if (!/^(Import|Export|External|Call)/.test(ts.SyntaxKind[node.parent.kind]) || !to || !this.tree.has(to)) return { state: 'none' }
        await this.load([to])
        return { state: 'found', module: to }
      }
      const look = () => ({ m: this.meaning(node), defs: this.svc.getDefinitionAtPosition(ROOT + path, pos) ?? [], ...(this.types ? { info: this.svc.getQuickInfoAtPosition(ROOT + path, pos) } : {}) })
      const met = this.asking(look)
      const ordinaryChecker = this.svc.getProgram().getTypeChecker
      /** No certain answer. A type is told all the same, the best there is. */
      const best = (more) => (this.types && met.info ? { state: 'found', info: met.info, unsure: true, ...more } : { state: 'unknown', ...more })
      if (met.m.library && !(this.types && met.info)) return { state: 'library', name: met.m.library }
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
        if (!next.length) return best({ limit: true })
        await this.join(next)
        continue
      }
      if (this.types) {
        // Nothing asks for a file imported only for what it does, or for the globals it declares.
        const bare = this.svc.getProgram().getSourceFiles().filter((f) => f.fileName.startsWith(ROOT)).flatMap((f) => f.imports.filter((x) => ts.isImportDeclaration(x.parent) && !x.parent.importClause).map((x) => this.resolve(x.text, f.fileName)?.resolvedFileName))
        const next = this.remote ? [...new Set(bare.map((x) => x?.slice(ROOT.length)))].filter((p) => p && this.tree.has(p) && !this.texts.has(p)) : []
        if (next.length) {
          if (this.spent || round >= MAX_ROUNDS) return best({ limit: true })
          await this.join(next)
          continue
        }
      }
      if (ts.isKeyword(node.kind) && !met.info) return { state: 'none' }
      // `new` says what the name after it does.
      const on = node.kind === ts.SyntaxKind.NewKeyword && ts.isNewExpression(node.parent) ? (memberOf(node.parent.expression) ?? node.parent.expression) : node
      const open = met.m.open
      met.apart ||= this.tagless(file)
      if (this.still && (this.short || ((met.apart || open) && this.disk && !this.libs))) throw new Unread()
      if ((met.apart || open) && this.disk && !this.libs) {
        // Everything of the repository it takes is read and something is still missing: installed declarations may have it.
        this.libs = true
        this.start()
      } else if ((met.apart || open) && this.libFull && !fresh) {
        alone()
      } else {
        const places = ({ defs, info }) => defs.map((d) => `${d.fileName}:${d.textSpan.start}`).sort().join() + ts.displayPartsToString(info?.displayParts)
        const display = ts.displayPartsToString(met.info?.displayParts)
        const number = this.types && met.apart && /:\s*number$/.test(display)
        const fixedNumber = number && (() => {
          const checker = this.svc.getProgram().getTypeChecker()
          const declaration = checker.getSymbolAtLocation(on)?.valueDeclaration
          const expression = declaration && ts.isVariableDeclaration(declaration) && declaration.initializer
          const calculation = expression && ts.skipParentheses(expression)
          const sums = (at) => ts.isPrefixUnaryExpression(at) || ts.isPostfixUnaryExpression(at) || ts.isBinaryExpression(at)
          const fixed = (at) => {
            at = ts.skipParentheses(at)
            if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.PlusToken) return fixed(at.left) && fixed(at.right)
            if (ts.isBinaryExpression(at)) return at.operatorToken.kind >= ts.SyntaxKind.MinusToken && at.operatorToken.kind <= ts.SyntaxKind.CaretToken && (fixed(at.left) || fixed(at.right))
            return sums(at) ? fixed(at.operand) : !!(checker.getTypeAtLocation(at).flags & ts.TypeFlags.NumberLike)
          }
          return calculation && ts.isBinaryExpression(calculation) && fixed(calculation)
        })()
        const numeric = number && !fixedNumber
        const unknownImport = this.types && met.nowhere && /\bunknown\b/.test(display) && (() => {
          const checker = this.svc.getProgram().getTypeChecker()
          const seen = new Set()
          const reaches = (at) => {
            if (ts.isIdentifier(at)) {
              const symbol = checker.getSymbolAtLocation(at)
              for (const declaration of symbol?.declarations ?? []) {
                const imported = ts.findAncestor(declaration, ts.isImportDeclaration)
                if (imported && ts.isStringLiteralLike(imported.moduleSpecifier) &&
                    !this.resolve(imported.moduleSpecifier.text, imported.getSourceFile().fileName)) return true
                if (seen.size < 64 && !seen.has(declaration) && (ts.isVariableDeclaration(declaration) || ts.isTypeAliasDeclaration(declaration))) {
                  seen.add(declaration)
                  if (ts.forEachChild(declaration, reaches)) return true
                }
              }
            }
            return ts.forEachChild(at, reaches)
          }
          return reaches(on)
        })()
        const moves = () => this.otherwise([node.text ?? ''], () => ({ ...look(), forked: this.forked(on) }), this.types ? path : undefined, undefined, undefined, numeric).some((x) => x.forked || places(x) !== places(met))
        // A type also comes out as `any` for a global nothing declares, and nothing is `apart` then. In place of a file there was no
        // room for (`lost`) nothing stands.
        // Some code is `any` for a missing type and for what stands in for it alike (`a + 1`, `for (const v of a)`).
        // Nor does it say so where TypeScript took a call's own type from what is expected of it, as the argument that decides it is of a missing type.
        const guessed = () => {
          const to = ts.isPropertyAccessExpression(on.parent) && on.parent.name === on ? on.parent : on
          const call = to.parent
          if (!ts.isCallOrNewExpression(call) || call.expression !== to) return false
          const checker = this.svc.getProgram().getTypeChecker()
          const { typeParameters: written, parameters, parent } = checker.getResolvedSignature(call)?.declaration ?? {}
          const typeParameters = written ?? (ts.isNewExpression(call) && parent?.typeParameters) // a constructor's are its class's
          if (!typeParameters || call.typeArguments) return false
          const own = (n) => (ts.isIdentifier(n) && typeParameters.some((x) => x.name.text === n.text)) || !!ts.forEachChild(n, own)
          const takes = parameters.filter((x) => x.name.text !== 'this').map((x) => !!x.type && own(x.type))
          return !!call.arguments?.some((x, i) => takes[Math.min(i, takes.length - 1)] && checker.getTypeAtLocation(x).flags & ts.TypeFlags.Any)
        }
        // What a tag takes is not here: only the attribute itself says something, the type of what it is given.
        const given = () => ts.isJsxAttribute(node.parent) && met.defs.some((d) => d.fileName === ROOT + path && d.textSpan.start === node.getStart(file))
        const vague = () => (met.apart || this.absent.length > 0) && ((/\bany\b/.test(ts.displayPartsToString(met.info?.displayParts)) && !this.untold(node)) || given() || guessed())
        /** The tag of an attribute nobody here describes: that is what its package would change. */
        const tag = () => {
          const checker = this.svc.getProgram().getTypeChecker()
          return given() ? checker.typeToString(checker.getTypeAtLocation(node.parent.parent.parent.tagName)) : ''
        }
        /** Whether the answer is another one with something in place of these imports alone; `globals`: and of each global nothing declares. */
        const due = (only, globals, old, globalNames) => {
          const program = this.svc.getProgram()
          program.getTypeChecker = ordinaryChecker
          try {
            // What a library says of its own stays, whatever it is given.
            const own = this.types && !met.defs.some((d) => !this.tree.has(d.fileName.slice(ROOT.length)))
            const now = this.types && tag()
            const sums = own && (numeric || /\bany\b/.test(display))
            return this.otherwise([node.text ?? ''], () => ({ ...look(), forked: own && this.forked(on), tag: this.types && tag() }), globals ? path : undefined, only, old, sums, globalNames).some((x) => x.forked || x.tag !== now || places(x) !== places(met))
          } finally { program.getTypeChecker = ordinaryChecker }
        }
        const version = () => {
          const program = this.svc.getProgram()
          if (!this.types || !program.getSourceFiles().some((f) => this.stale(f.fileName))) return false
          const ambient = new Set(program.getTypeChecker().getAmbientModules().filter((x) => x.declarations.every((d) => this.stale(d.getSourceFile().fileName))).map((x) => x.name.slice(1, -1)))
          return due((name, from) => ambient.has(name) || this.stale(this.resolve(name, from)?.resolvedFileName ?? ''), true, true)
        }
        if (!open && !(this.types ? met.lost || !fixedNumber && (unknownImport || vague() || moves()) : met.apart && moves())) return version() ? best({ cause: 'version' }) : { state: 'found', defs: met.defs, info: met.info }
        // What had no room can also be a global, which no import asks for. An import that leads to nothing is another reason. Given
        // more, this process is gone and another looks again.
        if (this.libFull && !this.still && !(fresh && this.larger) && !due(() => true)) {
          if (!fresh) {
            alone()
            continue
          }
          await this.io.more(spare())
        }
        // Why, only where it is certain: a declaration there was no room for, and no import on the way that leads to nothing as well;
        // or a package whose own types would change the answer.
        if (this.types && met.lost && this.libFull && !met.nowhere) return best({ cause: 'limit' })
        const missing = (spec, from) => this.uninstalled(spec, from)
        const packages = due(missing)
        if (packages && this.npmMissing) {
          const packageName = (spec) => spec.startsWith('node:') || builtinModules.includes(packageOf(spec)) ? '@types/node' : packageOf(spec)
          const candidates = new Set()
          const program = this.svc.getProgram()
          for (const file of program.getSourceFiles()) {
            if (!file.fileName.startsWith(ROOT)) continue
            for (const spec of file.imports ?? []) {
              if (missing(spec.text, file.fileName)) candidates.add(packageName(spec.text))
            }
          }
          for (const name of candidates) {
            await new Promise((next) => setImmediate(next)) // The cancel of a hover that ended is heard only here.
            this.check()
            if (due((spec, from) => packageName(spec) === name && missing(spec, from))) this.npmMissing.add(name)
            if (this.npmMissing.size > 8) break
          }
        }
        const global = (!packages || this.npmMissing) && this.types && !this.libFull && this.outdated() && due(() => false, true)
        if (global && this.npmMissing) {
          const nodeGlobals = new Set(['process', 'Buffer', 'global', 'require', 'module', 'exports', '__dirname', '__filename', 'NodeJS'])
          for (const name of this.options?.types ?? []) {
            const globals = name === 'node' ? nodeGlobals : name === 'react' ? new Set(['React', 'JSX']) : undefined
            if (globals && this.uninstalled('@types/' + name, ROOT + path) && due(() => false, true, undefined, globals)) this.npmMissing.add('@types/' + name)
          }
        }
        if (packages || global || unknownImport) return best({ cause: 'packages' })
        return best(met.info && version() ? { cause: 'version' } : {})
      }
    }
  }

  /** What a name of the file means by scope alone, asked of that file with nothing else read: no type and no missing package moves
   *  that place. `sure`: it is all the name means; else it stands only when TypeScript, with everything read, knows no better.
   *  Undefined where a type decides (a member, one of several forms of a function) or other files may add to it (a global). */
  bound(path, pos) {
    const text = this.texts.get(path)
    if (this.alone?.text !== text || this.alone.path !== path) {
      const file = ts.createSourceFile(ROOT + path, text, ts.ScriptTarget.ESNext, true)
      const host = { ...this.fs, getSourceFile: (f) => (f === file.fileName ? file : undefined), getDefaultLibFileName: () => '', writeFile() {}, getCanonicalFileName: (f) => f, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n' }
      const program = ts.createProgram({ rootNames: [file.fileName], options: { target: ts.ScriptTarget.ESNext, noLib: true, noResolve: true, allowJs: true, jsx: ts.JsxEmit.Preserve, types: [] }, host })
      this.alone = { path, text, file, checker: program.getTypeChecker() }
    }
    const { file, checker } = this.alone
    const means = (node) => {
      const { parent } = node
      if ((ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isQualifiedName(parent) && parent.right === node) || (ts.isBindingElement(parent) && parent.propertyName === node)) return
      if (ts.isShorthandPropertyAssignment(parent)) return checker.getShorthandAssignmentValueSymbol(parent)
      if (ts.isExportSpecifier(parent)) return parent.parent.parent.moduleSpecifier || (parent.propertyName ?? parent.name) !== node ? undefined : checker.getExportSpecifierLocalTargetSymbol(parent)
      return checker.getSymbolAtLocation(node)
    }
    const node = ts.getTouchingPropertyName(file, pos)
    const symbol = ts.isIdentifier(node) && node.getStart(file) === pos ? means(node) : undefined
    const all = symbol?.declarations ?? []
    const kinds = [ts.isVariableDeclaration, ts.isParameter, ts.isBindingElement, ts.isFunctionDeclaration, ts.isFunctionExpression, ts.isClassLike, ts.isInterfaceDeclaration, ts.isTypeAliasDeclaration, ts.isEnumDeclaration, ts.isEnumMember, ts.isTypeParameterDeclaration]
    const alias = !!(symbol?.flags & ts.SymbolFlags.Alias)
    const several = all.length > 1
    if (!all.length || !all.every((d) => d.name && ts.isIdentifier(d.name) && (alias || kinds.some((is) => is(d))) && !(several && ts.isFunctionLike(d)))) return
    // Other files may add to a namespace or a module, and so to what a name in it means.
    if (ts.findAncestor(node, ts.isModuleDeclaration)) return
    if (!ts.isExternalModule(file) && !file.commonJsModuleIndicator && file.locals?.get(symbol.escapedName) === symbol) return
    const [d] = all
    const { parent } = node
    // Elsewhere what another file adds to an export, what it is imported from, the key it is taken by, the property it is written for or the constructor it calls is a place as well, or a better one.
    const more = alias || !!symbol.parent || (d.name === node && ts.isBindingElement(d) && !d.propertyName && ts.isObjectBindingPattern(d.parent)) || ts.isShorthandPropertyAssignment(parent) || (ts.isNewExpression(parent) && parent.expression === node && ts.isClassLike(d) && d.members.some(ts.isConstructorDeclaration))
    if (alias && d.name === node) return
    return {
      sure: !several && !more,
      alias,
      defs: all.map((x) => ({ fileName: file.fileName, name: x.name.text, textSpan: { start: x.name.getStart(file), length: x.name.end - x.name.getStart(file) } })),
      uses: () => new Set([...file.text.matchAll(wholeWord(node.text))].flatMap(({ index }) => {
        const x = ts.getTouchingPropertyName(file, index)
        return ts.isIdentifier(x) && x.getStart(file) === index && means(x) === symbol ? [`${path}:${index}`] : []
      }))
    }
  }

  place(fileName, start, length, file = fileName === this.alone?.file.fileName ? this.alone.file : this.svc.getProgram().getSourceFile(fileName)) {
    const { line, character } = file.getLineAndCharacterOfPosition(start)
    const [from, to] = [file.getPositionOfLineAndCharacter(line, 0), file.getLineEndOfPosition(start)]
    return { path: fileName.slice(ROOT.length), line: line + 1, col: character + 1, name: file.text.slice(start, start + length), text: file.text.slice(from, to).trim().slice(0, 200) }
  }

  /** The offset of `word` at a line and column of the text the person sees; undefined when the file says something else there. */
  async at({ path, line, col, word }) {
    await this.open()
    this.compile(path)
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

  /** What VSCode's hover says of a name: its signature and its JSDoc as Markdown. `unsure`: something that is not here, or settings that could not be read, may make it
   *  another; `cause`: it comes from that. `passing`: an install may change it. */
  async type(spot, npmCandidates = false) {
    this.npmMissing = npmCandidates ? new Set() : undefined
    const pos = await this.at(spot)
    const sure = pos === undefined || (await this.project(spot.path)).sure
    const { state, limit = !sure && this.spent, cause, name, info, unsure = !sure } = pos === undefined ? this.nowhere(spot) : await this.settle(spot.path, pos)
    const why = cause ?? (state === 'library' && this.uninstalled(name, ROOT + spot.path) ? 'packages' : undefined)
    const npm = this.npmMissing?.size ? { npmMissing: [...this.npmMissing].slice(0, 9) } : {}
    if (!info) return { state: state === 'none' ? 'none' : 'unknown', ...(limit ? { limit } : {}), ...(why ? { cause: why } : {}), ...npm }
    // A link as its text: what it names is somewhere else in the code.
    const text = (parts) => ts.displayPartsToString(parts).replace(/\{@link(?:code|plain)?\s+([^\s|}]+)[\s|]*([^}]*)\}/g, (_, to, said) => (/^https?:/.test(to) ? `[${said || to}](${to})` : said || `\`${to}\``))
    // As VSCode writes them (its typescript-language-features, textRendering.ts).
    const tag = ({ name, text: parts }) => {
      const [, first, rest] = /^(\S+)\s*-?\s*([^]*)$/.exec(text(parts)) ?? []
      if (['param', 'template', 'extends', 'augments'].includes(name) && first) return `*@${name}* \`${first}\`${rest ? ` — ${rest}` : ''}`
      const said = text(parts)
      if (name === 'example' && said && !said.includes('```')) return `*@${name}*\n\`\`\`typescript\n${said}\n\`\`\``
      return `*@${name}*${said ? ` — ${said}` : ''}`
    }
    // TypeScript 5 names a module by its path, which starts with a folder only this search has.
    return { state: 'type', signature: ts.displayPartsToString(info.displayParts).replace(`module "${ROOT}`, 'module "'), docs: [text(info.documentation), ...(info.tags ?? []).map(tag)].filter(Boolean).join('\n\n').slice(0, MAX_DOCS), ...(unsure ? { unsure } : {}), ...(limit ? { limit } : {}), ...(why ? { cause: why } : {}), ...(this.outdated() ? { passing: true } : {}), ...npm }
  }

  /** The definitions of a name: by its scope where that is certain, else by what TypeScript makes of it. `loaded`: what the name
   *  takes is read all the same, for the usages that are looked for next. */
  async places(path, pos, loaded = false) {
    const own = this.bound(path, pos)
    if (own?.sure && !loaded) return { state: 'found', ...own }
    const met = await this.settle(path, pos)
    if (own?.sure) return { state: 'found', ...own }
    // Cut short, what an import leads to may still be found.
    return own && (met.state === 'found' || (met.state === 'unknown' && !(own.alias && met.limit))) ? { ...own, ...met, state: 'found' } : met
  }

  /** Where a path leads to a file of the repository that TypeScript does not read (`'./card.css'`, `'./logo.svg?url'`), and the class of a
   *  CSS module to its rules (`styles.card`): the import names that one file. Undefined for everything else. */
  async sheet(path, pos, previous) {
    this.bound(path, pos)
    const { file, checker } = this.alone
    const node = ts.getTouchingPropertyName(file, pos)
    const { parent } = node
    if (!parent) return // in a comment it is the whole file
    const at = async (spec) => {
      if (previous) return this.assetPath(path, spec, previous)
      if (!/^\.\.?\//.test(spec) || this.resolve(spec, ROOT + path)) return
      return [spec, spec.replace(/[?#].*/, '')].map((x) => posix.join(posix.dirname(path), x)).find((x) => this.tree.has(x))
    }
    /** The places `startsOf` finds in the text of a file that is no code, all of them or none. TypeScript only counts its lines: to
     *  parse it as code takes seconds for a large one. */
    const answer = async (to, startsOf, length) => {
      if (this.links.has(to) || !TEXT.test(to)) return { state: 'unknown' }
      await this.load([to])
      if (this.big.has(to) || !this.texts.has(to)) return { state: 'unknown', limit: true }
      const text = this.texts.get(to)
      const starts = this.unreadable.has(to) || text.includes('\0') ? [] : startsOf(text)
      if (!starts.length || starts.length > MAX_ROWS) return { state: 'unknown', ...(starts.length ? { limit: true } : {}) }
      const plain = Object.assign(ts.createSourceFile(ROOT + to, '', ts.ScriptTarget.ESNext), { text, end: text.length })
      return { state: 'found', places: starts.map((i) => this.place(ROOT + to, i, length, plain)) }
    }
    if (file.imports.includes(node)) {
      if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) && shapeOf(file).own.has('require')) return
      const to = await at(node.text)
      return to && answer(to, () => [0], 0)
    }
    const of = ts.isPropertyAccessExpression(parent) ? parent.name === node && parent.expression : ts.isElementAccessExpression(parent) && parent.argumentExpression === node && ts.isStringLiteralLike(node) && parent.expression
    if (!of || !ts.isIdentifier(of)) return
    const by = checker.getSymbolAtLocation(of)?.declarations?.map((d) => (ts.isImportClause(d) ? d.parent : ts.isNamespaceImport(d) ? d.parent.parent : undefined))[0]
    const spec = by?.moduleSpecifier.text
    const to = spec && /\.module\.(css|scss|less)$/.test(spec) && await at(spec)
    if (previous && to && !/\.module\.(css|scss|less)$/.test(to)) return
    return to ? answer(to, (text) => rulesOf(text, node.text, !to.endsWith('.css')), node.text.length) : undefined
  }

  async define(spot) {
    const pos = await this.at(spot)
    if (pos === undefined) return this.nowhere(spot)
    const sheet = await this.sheet(spot.path, pos)
    if (sheet) return sheet
    const previous = await this.definitionAt(spot, pos)
    if (previous.self) return previous
    try {
      const asset = await this.sheet(spot.path, pos, previous)
      if (asset?.state === 'found') return asset
    } catch (error) {
      if (error instanceof Cancelled) throw error
      this.check()
    }
    return previous
  }

  async definitionAt(spot, pos) {
    const met = await this.places(spot.path, pos)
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
    return { state: 'found', places: [...new Map(places.map((p) => [`${p.path}:${p.line}:${p.col}`, p])).values()], ...(self ? { self } : {}) }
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
    if (PACKAGE_JSON.test(spot.path)) return yield* this.imported(spot, first)
    const pos = await this.at(spot)
    if (pos === undefined) return this.nowhere(spot)
    let met = await this.places(spot.path, pos, true)
    if (met.state !== 'found') return met
    if (met.module) return { state: 'none' }
    const here = () => met.defs.filter((d) => d.fileName.startsWith(ROOT) && this.tree.has(d.fileName.slice(ROOT.length)))
    // An export of CommonJS is no more than another name for what it exports.
    for (let i = 0; i < 10; i++) {
      const next = here().map((d) => this.behind(d)).find(Boolean)
      const then = next && (await this.places(...next, true))
      if (then?.state !== 'found' || then.module || String(then.defs.map(keyOf)) === String(met.defs.map(keyOf))) break
      met = then
    }
    const defs = here()
    if (!defs.length) return this.definition(spot)
    // One definition: search from there, so little else has to stay loaded.
    const from = defs.length === 1 ? { path: defs[0].fileName.slice(ROOT.length), pos: defs[0].textSpan.start } : { path: spot.path, pos }
    const kept = defs.length === 1 ? [from.path] : [...this.texts.keys()]
    /** All a file exports has no name there, only the one each importer gives it: the file, or the `module.exports` something is assigned to. */
    const exported = ts.getTouchingPropertyName(this.source(from.path), from.pos).parent
    const whole = defs.length === 1 && !!this.source(from.path).commonJsModuleIndicator && (defs[0].kind === 'module' || exportsOf(exported))
    const names = new Set([spot.word, ...(whole ? this.specs(from.path) : defs.map((d) => d.name).filter((n) => /^#?[\w$]+$/.test(n)))])
    const declared = new Set(defs.map(keyOf))
    if (whole && exportsOf(exported)) for (const n of [exported, exported.name]) declared.add(`${from.path}:${n.getStart()}`)
    /** A global of a declaration file: only code of projects that include that file sees it. */
    const global = this.ambient.includes(from.path) && (!ts.isExternalModule(this.source(from.path)) || !!ts.findAncestor(ts.getTouchingPropertyName(this.source(from.path), from.pos), (n) => n.flags & ts.NodeFlags.GlobalAugmentation))
    const near = (p) => {
      const [a, b] = [from.path.split('/'), p.split('/')]
      let i = 0
      while (i < a.length && a[i] === b[i]) i++
      return -i
    }
    /** Where this file uses it, by scope: nothing missing makes those unsure. */
    const mine = (!met.alias && met.uses?.()) || new Set()
    /** Each file looked at, and how many of the names were known then. */
    const done = new Map()
    const files = new Set()
    const carriers = new Set(whole ? [from.path] : [])
    /** `a` of each `exports.a = b` and `module.exports = { a: b }` met, a name of its own to TypeScript, and the files that are it as a whole. */
    const given = new Set(whole ? [from.path] : [])
    /** The files that export it, or something else: who can tell. */
    const either = new Set()
    const rows = new Set()
    const unsure = new Set()
    const self = this
    async function* search(list, again = false) {
      // Each file is read as its own project reads it, one project after the other: another one starts TypeScript over.
      const projects = new Map()
      for (const p of new Set(list)) {
        if ((!again && done.has(p)) || !CODE.test(p) || !self.tree.has(p)) continue
        const { key, ambient } = await self.project(p)
        // Another project's code does not see a global of this one, whatever has its name there.
        if (global && !ambient.includes(from.path)) continue
        projects.set(key, [...(projects.get(key) ?? []), p])
        files.add(p)
      }
      const groups = [...projects.values()].flatMap((all) => Array.from({ length: Math.ceil(all.length / BATCH) }, (_, i) => all.slice(i * BATCH, (i + 1) * BATCH)))
      for (const group of groups) {
        const known = names.size
        await self.configure(group[0])
        for await (const found of self.confirm(group, { from, kept, names, declared, whole, given, either, carriers, rows, unsure, mine })) {
          yield { rows: found, searched: done.size, files: files.size, unsure: unsure.size }
          await new Promise((ok) => setImmediate(ok))
        }
        for (const p of group) done.set(p, known)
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
    // A component of another kind, or a page: not read, so nobody can say that there is none.
    return { state: 'found', ...(!rows.size && (await this.io.grep([...names], false)).length ? { elsewhere: true } : {}) }
  }

  /** Where the code imports the package `word` that the package.json at `path` names, or named. Each file goes with the nearest package.json
   *  above it that names the package, as Node finds an installed one: the root's is also for the workspaces that don't name it. For a package
   *  that is gone, the files where no other one names it now. `last`: the review's files, so that a limit doesn't leave the others out. */
  async *imported({ path, word }, last) {
    await this.open()
    if (this.tree.has(path)) await this.load([path])
    this.compile(path)
    const own = posix.dirname(path)
    const read = new Map()
    /** What the package.json of a folder says, if there is one. Undefined where it could not be read. */
    const said = (d) => {
      const at = posix.join(d, 'package.json')
      if (!this.tree.has(at)) return {}
      if (!read.has(d)) {
        try {
          const json = JSON.parse(this.texts.get(at))
          read.set(d, { there: true, self: json.name === word, names: SECTIONS.some((x) => Object.hasOwn(json[x] ?? {}, word)) })
        } catch {
          read.set(d, undefined)
        }
      }
      return read.get(d)
    }
    /** Undefined where a package.json on the way could not be read. */
    const mine = (p) => {
      if (own !== '.' && !p.startsWith(`${own}/`)) return false
      let inner = true
      for (let d = posix.dirname(p); ; d = posix.dirname(d)) {
        const x = said(d)
        if (!x) return
        if (inner && x.self) return false // code that imports the name of its own package
        if (x.there) inner = false
        if (x.names) return d === own
        if (d === '.') return true
      }
    }
    const inside = new Set(last)
    const files = (await this.io.grep(["'", '"', '`'].flatMap((q) => [q + word + q, `${q}${word}/`]))).filter((p) => CODE.test(p) && !p.includes('node_modules/') && mine(p) !== false)
      .sort((a, b) => Number(inside.has(a)) - Number(inside.has(b)))
    let unsure = 0
    for (let i = 0; i < files.length; i += BATCH) {
      this.check()
      const group = files.slice(i, i + BATCH)
      const texts = await this.io.read(group)
      const rows = group.flatMap((p, k) => {
        const { file, found } = texts[k] && texts[k].length <= MAX_TEXT ? importsOf(ts, ROOT + p, texts[k], word) : {}
        if (!file || file.parseDiagnostics.length) return unsure++, []
        // `events` and `fs/promises` may be Node's own, `events/` is the package.
        const sure = mine(p) ? found.filter((x) => !x.local && !builtinModules.includes(x.text)) : []
        unsure += found.length - sure.length
        return sure.map((x) => this.place(file.fileName, x.start, x.length, file))
      })
      yield { rows, searched: i + group.length, files: files.length, unsure }
      await new Promise((ok) => setImmediate(ok))
    }
    return { state: 'found' }
  }

  /** The places in `group` that mean the symbol at `from`; in parts, where a file requires very often. */
  async *confirm(group, { from, kept, names, declared, whole, given, either, carriers, rows, unsure, mine }) {
    if (this.full() || this.texts.size > MAX_FILES * 2) this.reset()
    this.roots = new Set([from.path, ...this.ambient, ...carriers, ...group])
    this.version++
    await this.load([...kept, ...this.roots])
    const before = this.texts.size
    if (!this.remote) await this.load(group.filter((p) => this.texts.has(p)).flatMap((p) => [...this.deps(p)]).slice(0, MAX_ADDED / 2))
    const at = (p, node) => `${p}:${node.getStart()}`
    // TypeScript follows an import only through files it is asked about: the loaded ones that pass others' names on, too.
    let part = 0
    const look = (paths) => () => {
      const places = part ? [] : paths.flatMap((p) => [...this.occurrences(p, names)].map((node) => ({ p, node, ...this.meaning(node) })))
      const through = this.svc.getProgram().getSourceFiles().filter((f) => f.fileName.startsWith(ROOT) && this.tree.has(f.fileName.slice(ROOT.length)) && f.statements.some((x) => ts.isExportDeclaration(x))).map((f) => f.fileName)
      // In a file that requires very often each name is asked below: here TypeScript takes minutes for those.
      const some = [from.path, ...carriers, ...paths].filter((p) => !(this.source(p)?.commonJsModuleIndicator && this.source(p).imports.length > PART))
      const found = whole || part || !some.length ? [] : this.svc.getDocumentHighlights(ROOT + from.path, from.pos, [...new Set([...some.map((p) => ROOT + p), ...through])]) ?? []
      return { met: places, found: [...found, ...this.required(paths, { places, had: sureOf({ found }), declared, given, either, part })] }
    }
    const sureOf = ({ found }) => new Set(found.flatMap((f) => f.highlightSpans.map((h) => `${f.fileName.slice(ROOT.length)}:${h.textSpan.start}`)))
    for (; part === 0 || group.some((p) => (this.source(p)?.imports?.length ?? 0) > part * PART); part++) {
      let now
      for (let round = 0; ; round++) {
        this.check()
        now = this.asking(look(group))
        const next = this.spent || round >= MAX_ROUNDS || this.full() ? [] : [...now.unread].filter((p) => !this.big.has(p)).slice(0, Math.max(0, MAX_ADDED - (this.texts.size - before)))
        // Whether a file and the one it requires start each other takes what those lead to.
        const ahead = this.remote || this.spent ? [] : [...new Set([...given].map(fileOf))].flatMap((p) => this.reach(p).open).slice(0, Math.max(0, MAX_FILES - (this.texts.size - before)))
        if (!next.length && !ahead.length) break
        if (ahead.length) await this.load(ahead)
        if (next.length) await this.join(next)
      }
      const { found } = now
      if (!part) for (const key of [...unsure]) if (group.includes(key.slice(0, key.lastIndexOf(':')))) unsure.delete(key)
      // An import of another package is never the repository's own symbol.
      for (const { p, node, open, library } of now.met) if (open && !library) unsure.add(at(p, node))
      if (now.apart || group.some((p) => this.tagless(this.source(p)))) {
        const one = sureOf(now)
        const where = (d) => `${d.getSourceFile().fileName}:${d.pos}`
        const again = () => ({ ...look(group)(), forked: now.met.filter(({ node }) => this.forked(node)) })
        for (const x of this.otherwise([...names], again)) {
          for (const key of one.symmetricDifference(sureOf(x))) if (group.includes(key.slice(0, key.lastIndexOf(':')))) unsure.add(key)
          for (const { p, node } of x.forked) unsure.add(at(p, node))
          // Partly the symbol, partly the package's.
          x.met.forEach(({ p, node, symbol }, i) => one.has(at(p, node)) && String(symbol?.declarations?.map(where)) !== String(now.met[i].symbol?.declarations?.map(where)) && unsure.add(at(p, node)))
        }
      }
      for (const p of group) if (this.big.has(p)) unsure.add(`${p}:0`)
      if (now.unread.size) {
        // The limit came first: what a missing file can change is not certain, found or not.
        const sure = sureOf(now)
        for (const p of group) {
          const alone = this.asking(look([p]))
          if (alone.unread.size) for (const { node, library } of alone.met) if (!library && (!sure.has(at(p, node)) || this.asking(() => this.meaning(node)).unread.size)) unsure.add(at(p, node))
        }
      }
      for (const key of mine) unsure.delete(key)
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
      yield out.sort((a, b) => group.indexOf(a.path) - group.indexOf(b.path) || a.line - b.line || a.col - b.col)
    }
  }

  /** Where the value is that a name of CommonJS stands for: `b` of `exports.a = b`, or the name `require` gives something. */
  behind({ fileName, textSpan }) {
    const at = (file, node) => [file.fileName.slice(ROOT.length), node.getStart(file)]
    const file = this.source(fileName.slice(ROOT.length))
    if (!file?.commonJsModuleIndicator) return
    const node = ts.getTouchingPropertyName(file, textSpan.start)
    const { parent } = node
    if (!ts.isIdentifier(node) || shapeOf(file).own.has('require') || shapeOf(file).swaps) return
    if (ts.isShorthandPropertyAssignment(parent)) return at(file, node)
    if ((ts.isBindingElement(parent) || ts.isVariableDeclaration(parent)) && parent.name === node) return this.svc.getProgram().getTypeChecker().getSymbolAtLocation(node)?.flags & ts.SymbolFlags.Alias ? at(file, node) : undefined
    const from = (value, file, left = 5) => {
      while (value && ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.EqualsToken) value = value.right
      if (!value) return
      const spec = ts.isCallExpression(value) && file.imports.find((x) => x.parent === value)
      if (spec && left) {
        const to = this.source(this.resolve(spec.text, file.fileName)?.resolvedFileName.slice(ROOT.length))
        const whole = to && shapeOf(to).sure('default') && to.statements.find((x) => ts.isExpressionStatement(x) && isAssigned(x.expression) && [x.expression.left, x.expression.right.left].some((e) => e && exportsOf(e)))
        return whole ? from(whole.expression, to, left - 1) : undefined
      }
      const name = ts.isIdentifier(value) ? value : ts.isPropertyAccessExpression(value) || ts.isFunctionExpression(value) || ts.isClassExpression(value) ? value.name : undefined
      const by = name && exportedBy(name)
      return by && !by.maybe && shapeOf(file).sure(by.key ? keyText(by.key) : 'default') ? at(file, name) : undefined
    }
    const left = exportsOf(parent) ? parent : ts.isPropertyAccessExpression(parent) && parent.name === node ? parent : undefined
    return from(ts.isPropertyAssignment(parent) && parent.name === node ? parent.initializer : left && ts.isBinaryExpression(left.parent) && left.parent.left === left ? left.parent.right : undefined, file)
  }

  /** The files a file brings in, directly or not, itself too when it is one of them; `open`: those not read yet, so there may be more. */
  reach(path) {
    if (this.reached?.version !== this.version) this.reached = { version: this.version, by: new Map() }
    const { by } = this.reached
    if (by.has(path)) return by.get(path)
    const found = Object.assign(new Set(), { open: [] })
    const queue = [path]
    for (const p of queue) {
      if (!this.texts.has(p)) found.open.push(p)
      else for (const d of this.deps(p)) if (CODE.test(d) && !found.has(d)) (found.add(d), queue.push(d))
    }
    by.set(path, found)
    return found
  }

  /** Usages TypeScript leaves out: it goes from what `require` gives to the `exports.a` or `module.exports = { a }` behind it, not back.
   *  So each name that may be one is asked from its own side, together with its other places in that file. Sure are those of a plain
   *  export (`shapeOf`) that a plain `require` gives; the others go to `places` as open. */
  required(paths, { places, had, declared, given, either, part }) {
    const files = new Set([...declared].map(fileOf))
    const old = (p) => !!this.source(p)?.commonJsModuleIndicator
    const checker = this.svc.getProgram().getTypeChecker()
    const pass = (key) => {
      const p = fileOf(key)
      const by = old(p) && exportedBy(ts.getTouchingPropertyName(this.source(p), +key.slice(p.length + 1)))
      if (!by) return
      const name = by.key ? keyText(by.key) : 'default'
      if (by.maybe || name === undefined || !shapeOf(this.source(p)).sure(name)) either.add(p)
      if (name === undefined) places.push({ p, node: by.key, open: true })
      else given.add(by.key ? `${p}:${by.key.getStart()}` : p)
    }
    for (const key of [...had, ...declared]) pass(key)
    const doubted = (p) => !files.has(p) && [...either].some((f) => f !== p && this.reach(p).has(f))
    const swapped = new Map()
    /** Whether `p`, or a file it brings in, may have put something else in the place of what it takes from there, or of its member `name`. */
    const swaps = (p, name) => {
      const key = `${p}:${name ?? ''}`
      if (!swapped.has(key)) swapped.set(key, [p, ...this.reach(p)].some((f) => {
        const shape = this.source(f) && shapeOf(this.source(f))
        return shape && (shape.swaps || (old(f) && shape.own.has('require')) || shape.changed.has(name)) && [...files].some((d) => d !== f && old(d) && this.reach(f).has(d))
      }))
      return swapped.get(key)
    }
    const changed = (p, n) => (isMember(n) || ts.isBindingElement(n.parent)) && !isExports(n.parent.expression ?? n) && (swaps(p, n.text) || (isMember(n) && shapeOf(this.source(p)).changed.has(`${n.parent.expression?.getText()}[]`)))
    /** What a `require` in `p` gives may be something else: the file has its own `require`, or the two files start each other. */
    const loose = (p) => {
      if (doubted(p) || swaps(p)) return true
      if (!old(p)) return false
      const from = [...new Set([...files, ...[...given].map(fileOf)])].filter((f) => f !== p && old(f) && this.reach(p).has(f))
      return from.some((f) => this.reach(f).open.length > 0 || this.reach(f).has(p))
    }
    for (const key of had) {
      const p = fileOf(key)
      const node = ts.getTouchingPropertyName(this.source(p), +key.slice(p.length + 1))
      if (doubted(p) || swaps(p) || changed(p, node)) places.push({ p, node, open: true })
    }
    const out = []
    const add = (p, start, length) => {
      const key = `${p}:${start}`
      if (had.has(key)) return
      had.add(key)
      pass(key)
      out.push({ fileName: ROOT + p, highlightSpans: [{ textSpan: { start, length } }] })
    }
    const asked = new Set()
    const ask = (p, node, from) => {
      if (asked.has(node) || (isMember(node) && had.has(`${p}:${node.getStart()}`))) return
      const to = (this.svc.getDefinitionAtPosition(ROOT + p, node.getStart()) ?? []).map(keyOf)
      const is = (key) => declared.has(key) || given.has(key) || (fileOf(key) === from && given.has(from))
      const ours = to.some(is)
      if (!ours && !to.some((key) => files.has(fileOf(key)))) return
      const look = () => (this.svc.getDocumentHighlights(ROOT + p, node.getStart(), [...new Set([p, ...files])].map((x) => ROOT + x)) ?? []).flatMap((f) => f.highlightSpans.map((h) => keyOf({ fileName: f.fileName, textSpan: h.textSpan })))
      if (!ours && !look().some((key) => declared.has(key))) return
      const all = isMember(node) ? [node] : placesOf(node, checker)
      const { parent } = node
      const open = loose(p) || all.some((n) => changed(p, n)) || (memberOf(parent) === node && isExports(parent.expression) && !shapeOf(this.source(p)).sure(node.text)) ||
        // It is given another value somewhere.
        (all.length > 1 && (all.some((n) => ts.isAssignmentTarget(n)) || all.filter(isNaming).length > 1))
      for (const n of all) {
        asked.add(n)
        if (open) places.push({ p, node: n, open: true })
        else add(p, n.getStart(), n.getEnd() - n.getStart())
      }
    }
    // `module.exports = a`: whoever requires the file gives it a name, or takes it without one.
    for (const p of paths) for (const spec of (this.source(p)?.imports ?? []).slice(part * PART, (part + 1) * PART)) {
      const from = this.resolve(spec.text, ROOT + p)?.resolvedFileName.slice(ROOT.length)
      if (!given.has(from)) continue
      const by = spec.parent
      const { parent } = by
      if (ts.isImportDeclaration(by)) {
        const { name, namedBindings: more } = by.importClause ?? {}
        if (name) ask(p, name, from)
        if (more && (ts.isNamespaceImport(more) || more.elements.some((x) => (x.propertyName ?? x.name).text === 'default'))) places.push({ p, node: spec, open: true })
      } else if (ts.isExternalModuleReference(by)) ask(p, parent.name, from)
      else if (ts.isCallExpression(by) && ts.isExpressionStatement(parent)) continue
      else if (!ts.isCallExpression(by) || !ts.isIdentifier(by.expression)) places.push({ p, node: spec, open: true })
      else if (ts.isVariableDeclaration(parent)) ts.isIdentifier(parent.name) && ask(p, parent.name, from)
      else if (!loose(p) && (ts.isCallExpression(parent) || ts.isNewExpression(parent) || (memberOf(parent) && parent.expression === by) || exportedBy(spec))) add(p, spec.getStart() + 1, spec.text.length)
      else places.push({ p, node: spec, open: true })
    }
    for (const { p, node, open } of [...places]) {
      if (open || !(old(p) || [...files].some(old))) continue
      const { parent } = node
      ask(p, node)
      // `const { a: b } = require('./x')`, `const b = require('./x').a`: `b` is another name for it.
      const to = ts.isBindingElement(parent) ? parent.name : ts.isVariableDeclaration(parent.parent) && parent.parent.initializer === parent ? parent.parent.name : undefined
      if (to && had.has(`${p}:${node.getStart()}`) && ts.isIdentifier(to)) ask(p, to)
    }
    return out
  }

  /** A file that exports the symbol under another name: files that use that name can hold it too. */
  follow(path, file, start, names, carriers) {
    const { parent } = ts.getTouchingPropertyName(file, start)
    const given = file.commonJsModuleIndicator ? exportedBy(ts.getTouchingPropertyName(file, start)) : undefined
    if (given?.key) return void (keyText(given.key) !== undefined && names.add(keyText(given.key)))
    const isDefault = given || ts.isExportAssignment(parent) || (ts.isDeclaration(parent) && ts.getCombinedModifierFlags(parent) & ts.ModifierFlags.Default)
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
    was.dispose()
    finders.delete(source)
    if (paused?.finder === was) paused = undefined
  }
  const finderOf = (source, disk, remote, types, larger, declarations) => {
    let f = finders.get(source)
    // What it read of node_modules is what was there before an install.
    if (f?.ready && f.stamp !== f.installed()) f = letGo(source)
    if (!f || declarations) f = new Finder({ tree: () => ask(source, 'tree', []), read: async (paths) => (await ask(source, 'read', [paths])).map((x) => (x === 0 ? null : x ?? undefined)), grep: (names, within) => ask(source, 'grep', [names, within]), more: (free) => ask(source, 'more', [free]), log: (text) => parentPort.postMessage({ type: 'log', text }) }, { disk, remote, types, larger })
    if (declarations) { f.declarations = new Map(Object.entries(declarations)); return f }
    f.others = () => [...finders].forEach(([key, other]) => other !== f && letGo(key))
    finders.delete(source)
    finders.set(source, f)
    if (finders.size > 2) letGo(finders.keys().next().value)
    return f
  }
  /** From the texts alone. */
  const compare = ({ type, id, path, was, now, spans }) => {
    parentPort.postMessage({ type: 'turn', id })
    if (cancelled.has(id)) throw new Cancelled()
    return type === 'changed' ? { state: 'changed', changes: (PACKAGE_JSON.test(now[0]) ? changedPackages : changedExports)(OWN.ts, was, now) } : { state: 'forms', same: sameForm(() => OWN.ts, path, was, now, spans) }
  }
  const find = async ({ id, source, disk, remote, larger, want, spot, first, resume, loaded, declarations, npmCandidates }) => {
    running = id
    parentPort.postMessage({ type: 'turn', id })
    const stopped = () => cancelled.has(id)
    if (stopped()) throw new Cancelled()
    if (want !== 'usages') {
      const f = finderOf(source, disk, remote, want === 'type', larger, declarations)
      f.stopped = stopped
      f.spent = false
      try { return await (want === 'type' ? f.type(spot, npmCandidates) : f.definition(spot, loaded)) }
      finally { if (declarations) f.dispose() }
    }
    if (resume !== undefined && paused?.id !== resume) return { state: 'gone' }
    const search = resume !== undefined ? paused.search : finderOf(source, disk, remote, false, larger).usages(spot, first)
    const f = resume !== undefined ? paused.finder : finders.get(source)
    paused = undefined
    if (resume !== undefined) ts = f.compiler.ts // another search ran since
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
    turn = turn.then(() => (m.type === 'find' ? find(m) : compare(m))).then(
      (answer) => parentPort.postMessage({ type: 'done', id: m.id, answer }),
      (e) => parentPort.postMessage({ type: 'done', id: m.id, ...(e instanceof Unread ? { answer: { state: 'gone' } } : e instanceof Cancelled ? { answer: { state: 'cancelled' } } : { error: e instanceof Error ? e.message : String(e) }) })
    ).finally(() => cancelled.delete(m.id))
  })
}
