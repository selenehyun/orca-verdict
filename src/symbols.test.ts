// Definitions and usages by meaning: the real worker, its search process and TypeScript over a throwaway git repository. Every case
// here gives another answer when names are searched instead.
import { offSettings } from '../scripts/test-settings.mjs'
import childProcess, { type ChildProcess } from 'node:child_process'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { syncBuiltinESMExports } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { mock } from 'node:test'
import v8 from 'node:v8'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { REVIEW_EXT } from './build.mjs'
import { shownOf } from './form-spans'
import { type Hunk, textTag } from './format'
import { excludeReviews } from './ledger-io'
import { symbolRequests } from './symbols'
import type { SymbolAnswer, SymbolRows, SymbolWhere } from './protocol'
import { hostedTest } from './test-jail'
import { cliGone, makeRepo, usedVerdictHost } from './test-repo'
import { Cancelled, Finder, take } from './symbols-thread.mjs'
import * as main from './worker'

let worker: TestWorker | undefined
let root = ''
afterEach(async () => {
  await worker?.deactivate()
  await cliGone()
  await rm(root, { recursive: true, force: true })
})

const FILES = {
  'package.json': '{ "name": "shop", "dependencies": { "ledger-kit": "1" } }',
  'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
  'src/coupon.ts': 'export class Coupon {\n  apply(total: number) {\n    return total\n  }\n}\n',
  'src/theme.ts': 'export class Theme {\n  apply(name: string) {\n    return name\n  }\n}\n',
  'src/tax.ts': '// taxFor is described here\nexport function taxFor(region: string) {\n  return region.length\n}\nexport const label = "taxFor"\n',
  'src/index.ts': "export { taxFor as levy } from './tax'\n",
  'src/cart.ts': [
    "import { Coupon } from '@/coupon'",
    "import { Theme } from './theme'",
    "import { taxFor } from './tax'",
    "import { post } from 'ledger-kit'",
    'export const sum = new Coupon().apply(3) + taxFor("north")',
    'export const skin = new Theme().apply("dark")',
    'export function local(taxFor: number) {',
    '  return taxFor + 1',
    '}',
    'export const loose = (x: any) => x.apply(1)',
    'post(sum)',
    ''
  ].join('\n'),
  'src/deep/far.ts': "import { levy } from '../index'\nexport const far = levy('south')\n"
}

/** The type a box tells without a doubt; `unknown` where it says that the real one may be another. */
const sure = (a: SymbolAnswer) => (a.state === 'type' && !a.unsure ? a.signature : a.state === 'type' ? 'unknown' : a.state)

/** The repository with FILES on `feature`, and a tab bound to a review of it. */
async function open(review: object = {}, files: Record<string, string> = FILES) {
  const repo = await makeRepo()
  root = repo.root
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), text)
  }
  await repo.git('add', '.')
  await repo.git('commit', '-q', '-m', 'shop')
  const text = JSON.stringify({ version: 4, id: 't', title: 'T', files: [{ path: 'a.ts', hunks: [] }], findings: [], ...review })
  await mkdir(join(root, '.orca', 'reviews'), { recursive: true })
  await writeFile(join(root, '.orca', 'reviews', `t${REVIEW_EXT}`), text)
  worker = await mountWorker(main, {
    host: usedVerdictHost({ results: {
      'workspace.list': { workspaces: [{ id: 'ws-1', kind: 'worktree', name: 'feature', path: root, branch: 'feature', hostId: 'local' }], truncated: false },
      'workspace.readContext': { workspaceId: 'ws-1', branch: 'feature', displayName: 'feature', terminals: [] },
      'statusBar.update': { ok: true }
    } })
  })
  await worker.request('review.bind', { title: 'T', findingIds: [], id: 't', tags: [textTag(text)] })
  await excludeReviews(root) // begun by the bind, which does not wait for it: a test may remove the folder
  return repo
}
/** Asks about the `nth` place `word` is written on a line of the text the person sees. */
async function find(want: 'definition' | 'usages' | 'type', path: string, line: number, word: string, o: { nth?: number; where?: Partial<SymbolWhere>; text?: string; loaded?: true } = {}) {
  let at = -1
  const row = (o.text ?? (await readFile(join(root, path), 'utf8'))).split('\n')[line - 1]
  for (let i = o.nth ?? 1; i > 0; i--) at = row.indexOf(word, at + 1)
  const id = `${want}:${path}:${line}`
  const from = worker!.posts.length
  const answer = await worker!.request('symbols.find', { id, want, where: { ref: 'feature', ...o.where }, spot: { path, line, col: at + 1, word }, ...(o.loaded ? { loaded: true } : {}) })
  const rows = worker!.posts.slice(from).filter((p) => p.event === 'symbols.live').flatMap((p) => (p.payload as SymbolRows).rows)
  return { answer, rows: rows.map((r) => `${r.path}:${r.line}`), places: answer.state === 'found' ? answer.places?.map((r) => `${r.path}:${r.line}:${r.col}`) : undefined }
}

test('a definition is the one the code means, not one with the same name', async () => {
  await open()
  assert.deepEqual((await find('definition', 'src/cart.ts', 5, 'apply')).places, ['src/coupon.ts:2:3'])
  assert.deepEqual((await find('definition', 'src/cart.ts', 6, 'apply')).places, ['src/theme.ts:2:3'])
  // A parameter that shadows the import.
  assert.deepEqual((await find('definition', 'src/cart.ts', 8, 'taxFor')).places, ['src/cart.ts:7:23'])
  // Through a re-export under another name.
  assert.deepEqual((await find('definition', 'src/deep/far.ts', 2, 'levy')).places, ['src/tax.ts:2:17'])
  // `any`, a package that is not installed, a comment: said, never guessed.
  assert.deepEqual((await find('definition', 'src/cart.ts', 10, 'apply')).answer, { state: 'unknown' })
  assert.deepEqual((await find('definition', 'src/cart.ts', 11, 'post')).answer, { state: 'library', name: 'ledger-kit' })
  assert.deepEqual((await find('definition', 'src/tax.ts', 1, 'taxFor')).answer, { state: 'none' })
  const own = await find('definition', 'src/tax.ts', 2, 'taxFor')
  assert.equal(own.answer.state === 'found' && own.answer.self, true)
})

test('lines of a commit are told apart by what they mean: formatting, a change, and lines that are not there', async () => {
  const { git } = await open()
  await git('checkout', '-q', '-b', 'format')
  await writeFile(join(root, 'src/theme.ts'), 'export class Theme {\n  apply(\n    name: string,\n  ) {\n    return name + 1;\n  }\n}\n')
  await git('commit', '-qam', 'format')
  /** The hunk that the review shows, without the last line of the file. */
  const hunk = (name: string): Hunk => ({ header: '@@ -1,4 +1,6 @@', lines: [
    { type: 'ctx', text: 'export class Theme {', oldNo: 1, newNo: 1 }, { type: 'del', text: '  apply(name: string) {', oldNo: 2 },
    ...['  apply(', `    ${name}: string,`, '  ) {'].map((text, i) => ({ type: 'add' as const, text, newNo: i + 2 })),
    { type: 'del', text: '    return name', oldNo: 3 }, { type: 'add', text: '    return name + 1;', newNo: 5 }, { type: 'ctx', text: '  }', oldNo: 4, newNo: 6 }
  ] })
  const prove = async (name: string) => (await worker!.request('forms.prove', { was: { ref: 'feature', path: 'src/theme.ts' }, now: { ref: 'format', path: 'src/theme.ts' }, spans: [
    { old: [2, 2], new: [2, 4] }, { old: [3, 3], new: [5, 5] }
  ], shown: shownOf([hunk(name)]) })).same
  assert.deepEqual(await prove('name'), [true, false])
  assert.deepEqual(await prove('other'), [false, false], 'the file is another one than the review shows')
})

test('which exports changed for their users is told, and a search nobody asked for finds their usages', async () => {
  const { git } = await open()
  await git('checkout', '-q', '-b', 'dated')
  await writeFile(join(root, 'src/tax.ts'), FILES['src/tax.ts'].replace('region: string', 'region: string, date: Date'))
  await git('commit', '-qam', 'dated')
  const sides = { was: { ref: 'feature', path: 'src/tax.ts' }, now: { ref: 'dated', path: 'src/tax.ts' } }
  const children: ChildProcess[] = []
  const started = (m: unknown) => children.push((m as { process: ChildProcess }).process)
  subscribe('child_process', started)
  try {
    const { changes } = await worker!.request('symbols.changed', sides)
    assert.deepEqual(changes?.map((x) => [x.word, x.side, x.line, x.what]), [['taxFor', 'new', 2, 'added']])
    const spot = { path: 'src/tax.ts', line: 2, col: 17, word: 'taxFor' }
    const byItself = () => worker!.request('symbols.find', { id: 'quiet', want: 'usages', where: { ref: 'dated' }, spot, quiet: true })
    const from = worker!.posts.length
    assert.equal((await byItself()).state, 'found')
    assert.ok(worker!.posts.slice(from).flatMap((p) => (p.payload as SymbolRows).rows).some((r) => `${r.path}:${r.line}` === 'src/cart.ts:5'))
    const commands = children.flatMap((child) => child.spawnargs ? [child.spawnargs] : [])
    assert.ok(commands.some((args) => args.includes('--batch')))
    assert.ok(!commands.some(([bin, ...args]) => /(?:^|[/\\])gh(?:\.exe)?$/.test(bin!) || args.includes('--batch-check=%(objecttype)')))
  } finally {
    unsubscribe('child_process', started)
  }
})

test('a package in another version is told, and where it is imported', async () => {
  const { git } = await open()
  await git('checkout', '-q', '-b', 'newer')
  await writeFile(join(root, 'package.json'), FILES['package.json'].replace('"1"', '"2"'))
  await git('commit', '-qam', 'newer')
  const side = (ref: string) => ({ ref, path: 'package.json' })
  const { changes } = await worker!.request('symbols.changed', { was: side('feature'), now: side('newer') })
  assert.deepEqual(changes?.map((x) => [x.word, x.side, x.what]), [['ledger-kit', 'new', 'version']])
  const from = worker!.posts.length
  const ask = (word: string) => worker!.request('symbols.find', { id: word, want: 'usages', where: { ref: 'newer' }, spot: { path: 'package.json', line: 1, col: 1, word }, quiet: true })
  assert.equal((await ask('ledger-kit')).state, 'found')
  assert.deepEqual(worker!.posts.slice(from).flatMap((p) => (p.payload as SymbolRows).rows).map((r) => `${r.path}:${r.line} ${r.name}`), ['src/cart.ts:4 ledger-kit'])
  await assert.rejects(ask('ledger kit'))
})

test('pointing at a name gets an answer only from code a search has loaded', async () => {
  await open()
  const point = () => find('definition', 'src/cart.ts', 5, 'apply', { loaded: true })
  assert.deepEqual((await point()).answer, { state: 'gone' })
  await find('definition', 'src/cart.ts', 6, 'apply')
  assert.deepEqual((await point()).places, ['src/coupon.ts:2:3'])
  // Its import is not read yet, and is not read for this.
  assert.deepEqual((await find('definition', 'src/deep/far.ts', 2, 'levy', { loaded: true })).answer, { state: 'gone' })
  assert.deepEqual((await find('definition', 'src/deep/far.ts', 2, 'levy')).places, ['src/tax.ts:2:17'])
  assert.deepEqual((await find('definition', 'src/cart.ts', 5, 'apply', { loaded: true, where: { ref: 'main' } })).answer, { state: 'gone' })
})

test('a hover gets a type and its comment, from a process of its own that a search never meets', async () => {
  let starts = 0
  const started = () => { starts++ }
  await open({}, { ...FILES, 'src/tax.ts': '/**\n * Tax of a {@link Region}.\n * @param region where it is sold\n */\nexport function taxFor(region: string) {\n  return region.length\n}\n' })
  subscribe('child_process', started)
  try {
    assert.deepEqual((await find('type', 'src/cart.ts', 5, 'taxFor')).answer, { state: 'type', signature: '(alias) taxFor(region: string): number\nimport taxFor', docs: 'Tax of a `Region`.\n\n*@param* `region` — where it is sold', passing: true })
    const hovers = starts
    // The hover loaded nothing for the link, and the search starts its own.
    assert.deepEqual((await find('definition', 'src/cart.ts', 5, 'taxFor', { loaded: true })).answer, { state: 'gone' })
    await find('definition', 'src/cart.ts', 5, 'taxFor')
    assert.ok(starts > hovers)
    assert.deepEqual((await find('type', 'src/cart.ts', 11, 'post')).answer, { state: 'type', signature: 'import post', docs: '', unsure: true, cause: 'packages', passing: true })
  } finally {
    unsubscribe('child_process', started)
  }
})

test('usages leave out other symbols of that name, follow another export name, and start with the files under review', async () => {
  await open()
  assert.deepEqual((await find('usages', 'src/coupon.ts', 2, 'apply')).rows, ['src/cart.ts:5'])
  const { rows, answer } = await find('usages', 'src/tax.ts', 2, 'taxFor', { where: { files: ['src/deep/far.ts', 'src/cart.ts'] } })
  assert.deepEqual(rows, ['src/cart.ts:3', 'src/cart.ts:5', 'src/index.ts:1', 'src/index.ts:1', 'src/deep/far.ts:1', 'src/deep/far.ts:2'])
  assert.equal(answer.state, 'found')
})

test('a removed line is read on the base side, under the old path', async () => {
  await open()
  const git = (...args: string[]) => import('./git').then(({ run }) => run(root, ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args]))
  const base = (await git('rev-parse', 'HEAD')).trim()
  await git('mv', 'src/tax.ts', 'src/duty.ts')
  await writeFile(join(root, 'src/cart.ts'), 'export {}\n')
  await git('commit', '-q', '-am', 'move')
  assert.deepEqual((await find('definition', 'src/cart.ts', 5, 'taxFor', { where: { ref: base }, text: FILES['src/cart.ts'] })).places, ['src/tax.ts:2:17'])
})

test('uncommitted lines under review are read as the review shows them', async () => {
  const lines = [{ type: 'ctx', oldNo: 1, newNo: 1, text: '// taxFor is described here' }, { type: 'add', newNo: 2, text: 'const rate = 2' }, { type: 'add', newNo: 3, text: 'export const twice = rate * 2' }]
  await open({ repo: { base: 'feature', head: 'feature' }, files: [{ path: 'src/tax.ts', hunks: [{ header: '@@ -1,1 +1,3 @@', lines }] }] })
  const text = ['', 'const rate = 2', 'export const twice = rate * 2'].join('\n')
  assert.deepEqual((await find('definition', 'src/tax.ts', 3, 'rate', { text, where: { ref: 'HEAD' } })).places, ['src/tax.ts:2:7'])
  const shown = await worker!.request('symbols.text', { where: { ref: 'HEAD' }, path: 'src/tax.ts' })
  assert.equal('text' in shown && shown.text.split('\n')[3], 'export function taxFor(region: string) {')
})

test('uncommitted deletions at the end of a file are not searched', async () => {
  const text = 'export const seed = 1\nexport const a = seed\nexport const b = seed\n'
  const lines = [{ type: 'ctx', oldNo: 1, newNo: 1, text: 'export const seed = 1' }, { type: 'ctx', oldNo: 2, newNo: 2, text: 'export const a = seed' }, { type: 'del', oldNo: 3, text: 'export const b = seed' }]
  await open({ repo: { base: 'feature', head: 'feature' }, files: [{ path: 'src/seed.ts', hunks: [{ header: '@@ -1,3 +1,2 @@', lines }] }] }, { 'src/seed.ts': text })
  assert.deepEqual((await find('usages', 'src/seed.ts', 1, 'seed', { where: { ref: 'HEAD' } })).rows, ['src/seed.ts:2'])
})

test('hunks that do not add up to a file leave the file as committed', async () => {
  const shown = async (newNo: number, text: string) => {
    const lines = [{ type: 'ctx', oldNo: 1, newNo, text }, { type: 'add', newNo: newNo + 1, text: 'const x = 1' }]
    await open({ repo: { base: 'feature', head: 'feature' }, files: [{ path: 'a.ts', hunks: [{ header: '@@ -1 +1 @@', lines }] }] }, { 'a.ts': 'const a = 1\nconst b = 2\n' })
    const got = await worker!.request('symbols.text', { where: { ref: 'HEAD' }, path: 'a.ts' })
    await worker!.deactivate()
    await rm(root, { recursive: true, force: true })
    return 'text' in got && got.text
  }
  assert.equal(await shown(1, 'const a = 1'), 'const a = 1\nconst x = 1\nconst b = 2\n')
  assert.equal(await shown(4, 'const a = 1'), 'const a = 1\nconst b = 2\n')
  assert.equal(await shown(1, 'const z = 1'), 'const a = 1\nconst b = 2\n')
})

test('a search stops at the row limit, and goes on from there', async () => {
  const uses = Array.from({ length: 250 }, (_, i) => `export const n${i} = seed`)
  await open({}, { 'src/seed.ts': 'export const seed = 1\n', 'src/uses.ts': ["import { seed } from './seed'", ...uses].join('\n') })
  const first = await find('usages', 'src/seed.ts', 1, 'seed')
  assert.equal(first.rows.length, 200)
  assert.equal(first.answer.state === 'found' && first.answer.more, true)
  const from = worker!.posts.length
  const spot = { path: 'src/seed.ts', line: 1, col: 14, word: 'seed' }
  const resume = first.answer.state === 'found' ? first.answer.resume : undefined
  const rest = await worker!.request('symbols.find', { id: 'rest', want: 'usages', where: { ref: 'feature' }, spot, resume })
  assert.equal(worker!.posts.slice(from).flatMap((p) => (p.payload as SymbolRows).rows).length, 51)
  assert.equal(rest.state === 'found' && rest.more, undefined)
})

test('a cancelled search reads nothing more', async () => {
  const files = new Map(Object.entries(FILES))
  let reads = 0
  const finder = new Finder({ tree: async () => [...files.keys()], read: async (paths: string[]) => (reads++, paths.map((p) => files.get(p))), grep: async () => [...files.keys()] })
  finder.stopped = () => reads > 1
  await assert.rejects(finder.definition({ path: 'src/cart.ts', line: 5, col: 32, word: 'apply' }), (e: unknown) => e instanceof Cancelled)
  assert.equal(reads, 2)
})

test('a name is only ever text: no flag, pattern or path reaches git', async () => {
  await open()
  for (const word of ['--output=x', 'a b', '$(id)', '.*', ''])
    await assert.rejects(worker!.request('symbols.find', { id: 'x', want: 'usages', where: { ref: 'feature' }, spot: { path: 'src/tax.ts', line: 1, col: 1, word } }), /expected a name/)
  await assert.rejects(worker!.request('symbols.find', { id: 'x', want: 'usages', where: { ref: '--all' }, spot: { path: 'src/tax.ts', line: 1, col: 1, word: 'a' } }), /plain git ref/)
  // `$` is a letter of a name, never the end of a line.
  await rm(root, { recursive: true, force: true })
  await worker!.deactivate()
  await open({}, { 'src/a.ts': 'export const a$ = 1\nexport const a = 2\n', 'src/b.ts': "import { a$ } from './a'\nexport const b = a$\n" })
  assert.deepEqual((await find('usages', 'src/a.ts', 1, 'a$')).rows, ['src/b.ts:1', 'src/b.ts:2'])
})

/** The engine alone, over files in memory. `places` and `rows` as path:line. */
function engine(files: Record<string, string>, options: { disk?: string; remote?: boolean; types?: boolean; larger?: boolean } = {}) {
  const paths = () => Object.keys(files)
  const finder = new Finder({
    more: async () => false,
    tree: async () => paths(), read: async (list: string[]) => list.map((p) => files[p]),
    grep: async (names: string[], within?: string | string[] | false) => paths().filter((p) => /\.[cm]?[jt]sx?$/.test(p) === (within !== false) && names.some((n) => files[p].includes(n)) && (!within || (Array.isArray(within) ? within.includes(p) : p.startsWith(`${within}/`))))
  }, options)
  /** `word` in the first line that holds `text`. */
  const spot = (path: string, text: string, word: string) => {
    const lines = files[path].split('\n')
    const line = lines.findIndex((l) => l.includes(text))
    return { path, line: line + 1, col: lines[line].indexOf(text) + text.indexOf(word) + 1, word }
  }
  const definition = async (...at: [string, string, string]) => {
    const a = (await finder.definition(spot(...at))) as SymbolAnswer
    return a.state === 'found' ? a.places!.map((p) => `${p.path}:${p.line}`).join() : a.state === 'library' ? a.name : a.state
  }
  const usages = async (at: [string, string, string], first: string[] = []) => {
    const rows: string[] = []
    const end = await take(finder.usages(spot(...at), first), (b: SymbolRows) => rows.push(...b.rows.map((r) => `${r.path}:${r.line}`)))
    return { rows: rows.sort(), unsure: end.unsure }
  }
  return { finder, spot, definition, usages }
}

const REPLIES = {
  'http.ts': "export interface TextReply { read(): string }\nexport interface JsonReply { read(): object }\nexport interface TextOpts { kind: 'text' }\nexport interface JsonOpts { kind: 'json' }\nexport declare function request(o: TextOpts): TextReply\nexport declare function request(o: JsonOpts): JsonReply\n",
  'defaults.ts': "import type { JsonOpts } from './http'\nexport const json: JsonOpts = { kind: 'json' }\n",
  'config.ts': "export { json as options } from './defaults'\n",
  'use.ts': "import { request } from './http'\nimport { options } from './config'\nrequest(options).read()\nconst later = request(options)\nlater.read()\nrequest({ ...options }).read()\n"
}
test('an overload is chosen only once its arguments are read', async () => {
  for (const [text, word, want] of [['request(options).read', 'read', 'http.ts:2'], ['later.read', 'read', 'http.ts:2'], ['...options }).read', 'read', 'http.ts:2'], ['request(options).read', 'request', 'http.ts:6']])
    assert.equal(await engine(REPLIES).definition('use.ts', text, word), want, text)
  assert.deepEqual(await engine(REPLIES).usages(['http.ts', 'read(): string', 'read']), { rows: [], unsure: 0 })
  assert.deepEqual(await engine(REPLIES).usages(['http.ts', 'read(): object', 'read']), { rows: ['use.ts:3', 'use.ts:5', 'use.ts:6'], unsure: 0 })
  // The argument's type cannot be read at all: no answer, and no confirmed usage.
  const lost = { ...REPLIES, 'config.ts': "export { json as options } from 'not-here'\n" }
  assert.equal(await engine(lost).definition('use.ts', 'request(options).read', 'read'), 'unknown')
  assert.deepEqual(await engine(lost).usages(['http.ts', 'read(): string', 'read']), { rows: [], unsure: 3 })
})

const TASKS = {
  'base.ts': "import type { Task } from './index'\nexport class Base {\n  run() {}\n  isTask(): this is Task { return true }\n}\n",
  'task.ts': "import { Base } from './base'\nexport class Task extends Base {\n  run() {}\n  due = 1\n}\n",
  'index.ts': "export { Task } from './task'\nexport { NAME } from './names'\n", 'names.ts': "export const NAME = 'task' as const\n",
  'a.ts': 'export interface A { run(): void }\n', 'b.ts': 'export interface B { run(): void }\n', 'barrel.ts': "export type { A } from './a'\nexport type { Opts } from './opts'\n",
  'both.ts': "import type { A } from './barrel'\nimport type { B } from './b'\nexport interface Both extends A, B {}\n",
  'opts.ts': 'export interface Opts { retry: number }\n', 'plain.ts': 'export interface Plain { retry: number }\n'
}
const HEAD = "import { Base } from './base'\nimport { Task, NAME } from './index'\nimport type { Both } from './both'\nimport type { Opts } from './barrel'\nimport type { Plain } from './plain'\n"
const SHAPES: [string, string, string, string][] = [
  ['if (x instanceof Task) x.run()', 'x.run', 'run', 'task.ts:3'],
  ['class Q { task!: Base; go() { if (this.task instanceof Task) this.task.run() } }', 'this.task.run', 'run', 'task.ts:3'],
  ['if (o.task instanceof Task) o.task.run()', 'o.task.run', 'run', 'task.ts:3'],
  ['if (x.isTask()) x.run()', 'x.run', 'run', 'task.ts:3'],
  ['declare function mk<T extends Base>(o: { c?: new () => T }): T; mk({ c: Task }).run()', '}).run', 'run', 'task.ts:3'],
  ['declare const m: { [k: string]: Base; task: Task }; m[NAME].run()', '].run', 'run', 'task.ts:3'],
  ['declare const c: Both; c.run()', 'c.run', 'run', 'a.ts:1'],
  ['const p: { x: Opts } | { x: Plain } = { x: { retry: 1 } }', 'retry', 'retry', 'opts.ts:1,plain.ts:1']
]
test('a type not read yet does not leave another one standing', async () => {
  // Read in full first, and file by file where every read counts.
  for (const remote of [false, true])
    for (const [code, text, word, want] of SHAPES) {
      const use = `${HEAD}declare const x: Base\ndeclare const o: { task: Base }\n${code}\n`
      assert.equal(await engine({ ...TASKS, 'use.ts': use }, { remote }).definition('use.ts', text, word), want, code)
    }
})

test('past the file limit a type not read is asked for, and without room there is no answer', async () => {
  // 700 imports before the ones that decide, and then a chain as long.
  const files: Record<string, string> = { ...TASKS }
  const many = Array.from({ length: 700 }, (_, i) => `import './n${i}'\n`).join('')
  for (let i = 0; i < 700; i++) files[`n${i}.ts`] = 'export {}\n'
  const use = `${many}${HEAD}declare const x: Base\nif (x instanceof Task) x.run()\n`
  assert.equal(await engine({ ...files, 'use.ts': use }).definition('use.ts', 'x.run', 'run'), 'task.ts:3')
  const chain: Record<string, string> = { ...files, 'use.ts': use, 'index.ts': "export { Task } from './c0'\nexport { NAME } from './names'\n", 'c199.ts': "export { Task } from './task'\n" }
  for (let i = 0; i < 199; i++) chain[`c${i}.ts`] = `export { Task } from './c${i + 1}'\n`
  assert.equal(await engine(chain).definition('use.ts', 'x.run', 'run'), 'unknown')
})

test('an overload picked by an object with many keys is the one the last key names', async () => {
  const keys = Array.from({ length: 1600 }, (_, i) => `p${i}: ${i}`).join(', ')
  const files = {
    'http.ts': "export interface TextReply { read(): string }\nexport interface JsonReply { read(): object }\nexport declare function request(o: { kind: 'text' }): TextReply\nexport declare function request(o: { kind: 'json' }): JsonReply\n",
    'kind.ts': "export const json = 'json' as const\n", 'kinds.ts': "export { json } from './kind'\n", 'config.ts': `import { json } from './kinds'\nexport const options = { ${keys}, kind: json }\n`,
    'use.ts': "import { request } from './http'\nimport { options } from './config'\nrequest(options).read()\n"
  }
  assert.equal(await engine(files).definition('use.ts', 'request(options).read', 'read'), 'http.ts:2')
})

test('a key of an object literal goes to the type it is written for', async () => {
  // As `mark` of src/github.test.ts and `path` of src/pr-prompt.test.ts: a parameter's type behind another file.
  const files = {
    'model.ts': 'export interface Watch {\n  mark: string\n}\nexport interface FilePart {\n  path: string\n}\n', 'hub.ts': "import type { FilePart, Watch } from './model'\nexport type Hub = { watches: Record<string, Watch>; parts: FilePart[] }\n",
    'merge.ts': "import type { Hub } from './hub'\nexport function merge(old: Hub['watches'], next: Hub['watches']) { return { ...old, ...next } }\nexport const digest = (parts: Hub['parts']) => parts.length\n",
    'use.ts': "import { digest, merge } from './merge'\nmerge({}, { a: { mark: 'x' } })\ndigest([{ path: 'a.ts' }])\n"
  }
  assert.equal(await engine(files).definition('use.ts', 'mark:', 'mark'), 'model.ts:2')
  assert.equal(await engine(files).definition('use.ts', 'path:', 'path'), 'model.ts:5')
})

test('usages through an interface another file passes on are found', async () => {
  const files = {
    'i.ts': 'export interface I { run(): void }\n', 'index.ts': "export * from './i'\n", 'c.ts': "import type { I } from './index'\nexport class C implements I { run() {} }\n",
    'u.ts': "import type { I } from './i'\nexport const f = (i: I) => i.run()\n", 'v.ts': "import { C } from './c'\nnew C().run()\n"
  }
  assert.deepEqual(await engine(files).usages(['c.ts', 'run() {}', 'run']), { rows: ['i.ts:1', 'u.ts:2', 'v.ts:2'], unsure: 0 })
  assert.deepEqual(await engine(files).usages(['i.ts', 'run(): void', 'run']), { rows: ['c.ts:2', 'u.ts:2', 'v.ts:2'], unsure: 0 })
})

test('a default export is found under every name an import can give its file', async () => {
  const use = (spec: string) => `import T from '${spec}'\nT()\n`
  const files = {
    'package.json': '{ "workspaces": ["packages/*"] }', 'tsconfig.json': '{ "compilerOptions": { "paths": { "@money": ["./packages/tax-lib/src/index.ts"], "#*": ["./packages/*/src/index.ts"] } } }',
    'packages/tax-lib/package.json': '{ "name": "@a/levies", "imports": { "#own": "./src/index.ts" }, "exports": { ".": "./src/index.ts", "./rate": "./src/index.ts" } }', 'packages/tax-lib/src/index.ts': 'export default function taxFor() {}\n',
    'app/package.ts': use('@a/levies'), 'app/part.ts': use('@a/levies/rate'), 'app/alias.ts': use('@money'), 'app/star.ts': use('#tax-lib'), 'packages/tax-lib/own.ts': use('#own'), 'packages/tax-lib/src/near.ts': use('.')
  }
  const { rows, unsure } = await engine(files).usages(['packages/tax-lib/src/index.ts', 'taxFor', 'taxFor'])
  assert.deepEqual([[...new Set(rows.map((r) => r.replace(/:\d+$/, '')))], unsure], [['app/alias.ts', 'app/package.ts', 'app/part.ts', 'app/star.ts', 'packages/tax-lib/own.ts', 'packages/tax-lib/src/near.ts'], 0])
})

test('a name that stands in a file of a kind that is not searched is not said to have no usages', async () => {
  const files = { 'tax.ts': 'export function taxFor() {}\n', 'Cart.vue': "<script>import { taxFor } from './tax'</script>" }
  const end = async (all: Record<string, string>) => {
    const { finder, spot } = engine(all)
    return (await take(finder.usages(spot('tax.ts', 'taxFor', 'taxFor')), () => {})).elsewhere
  }
  assert.equal(await end({ 'tax.ts': files['tax.ts'], 'Cart.vue': files['Cart.vue'] }), true)
  assert.equal(await end({ 'tax.ts': files['tax.ts'], 'Cart.vue': '<script></script>' }), undefined)
  // And from git: only what no search reads.
  const { git } = await open({}, { 'src/tax.ts': files['tax.ts'], 'src/Cart.vue': files['Cart.vue'] })
  const found = (await find('usages', 'src/tax.ts', 1, 'taxFor')).answer
  assert.equal(found.state === 'found' && found.elsewhere, true)
  await writeFile(join(root, 'src/Cart.vue'), '<script>taxForm()</script>')
  await git('commit', '-qam', 'none')
  const none = (await find('usages', 'src/tax.ts', 1, 'taxFor')).answer
  assert.equal(none.state === 'found' && none.elsewhere, undefined)
})

test('a file too large to read is counted as one that could not be told', async () => {
  const big = { 'tax.ts': 'export function taxFor() {}\n', 'big.ts': `import { taxFor } from './tax'\ntaxFor()\n${'// pad pad pad\n'.repeat(110_000)}` }
  assert.deepEqual(await engine(big).usages(['tax.ts', 'taxFor', 'taxFor']), { rows: [], unsure: 1 })
  assert.equal(await engine({ ...big, 'use.ts': "import { more } from './big'\nmore()\n" }).definition('use.ts', 'more()', 'more'), 'unknown')
})

test('a workspace package is known however many others the repository has', async () => {
  const files: Record<string, string> = {}
  for (let i = 0; i < 310; i++) files[`examples/e${i}/package.json`] = '{}'
  Object.assign(files, { 'libs/kit/package.json': '{ "name": "kit" }', 'libs/kit/src/index.ts': 'export const cut = 1\n', 'package.json': '{ "workspaces": ["libs/*"] }', 'src/a.ts': "import { cut } from 'kit'\n" })
  assert.equal(await engine(files).definition('src/a.ts', 'cut', 'cut'), 'libs/kit/src/index.ts:1')
})

test('two files of a folder are read by the project each belongs to', async () => {
  const files = {
    'tsconfig.json': '{ "files": [], "references": [{ "path": "./app.json" }, { "path": "./node.json" }] }', 'app.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } }, "include": ["main.ts", "src"] }', 'node.json': '{ "include": ["vite.ts"] }',
    'vite.ts': 'export const v = 1\n', 'main.ts': "import { x } from '@/x'\nexport const y = x\n", 'src/x.ts': 'export const x = 1\n'
  }
  const { definition } = engine(files)
  assert.equal(await definition('vite.ts', 'v = 1', 'v'), 'vite.ts:1')
  assert.equal(await definition('main.ts', '= x', 'x'), 'src/x.ts:1')
})

/** Two apps with a project each, and a package both can use. */
const APPS = {
  'package.json': '{ "workspaces": ["packages/*", "apps/*"] }', 'packages/kit/package.json': '{ "name": "@x/kit" }', 'packages/kit/src/index.ts': 'export type Opts = {\n  mode: number }\nexport function make(o: Opts) { return o }\n',
  'apps/a/tsconfig.json': '{ "include": ["**/*"] }', 'apps/b/tsconfig.base.json': '{ "include": ["src", "types/*.d.ts"] }', 'apps/b/tsconfig.json': '{ "extends": "./tsconfig.base.json" }'
}
const GLOBALS: [string, string, string, string, string][] = [
  ['declare const ENV: { api: string }\n', 'export const x = ENV.api\n', 'ENV.api', 'ENV', 'apps/b/types/g.d.ts:2'],
  ['interface Window { config: { url: string } }\n', 'export const x = window.config.url\n', 'config.url', 'url', 'apps/b/types/g.d.ts:2'],
  ['interface ImportMetaEnv { KEY: string }\ninterface ImportMeta { env: ImportMetaEnv }\n', 'export const x = import.meta.env.KEY\n', 'env.KEY', 'KEY', 'apps/b/types/g.d.ts:2'],
  ['export {}\ndeclare global { const ENV: { api: string } }\n', 'export const x = ENV.api\n', 'ENV.api', 'ENV', 'apps/b/types/g.d.ts:3']
]
test('a global is the one of the project that holds the file, not of another app', async () => {
  for (const [text, use, at, word, want] of GLOBALS) {
    const files = { ...APPS, 'apps/a/g.d.ts': text, 'apps/a/main.ts': use, 'apps/b/types/g.d.ts': `\n${text}`, 'apps/b/src/main.ts': use }
    assert.equal(await engine(files).definition('apps/b/src/main.ts', at, word), want, text)
    assert.deepEqual(await engine(files).usages(['apps/b/src/main.ts', at, word]), { rows: ['apps/b/src/main.ts:1'], unsure: 0 }, text)
  }
  // Included by a project the nearest config only refers to, or by one further up.
  const [text, use, at, word] = GLOBALS[0]
  const referred = { 'web/tsconfig.json': '{ "files": [], "references": [{ "path": "./app.json" }] }', 'web/app.json': '{ "include": ["src"] }', 'web/src/env.d.ts': text, 'web/other.d.ts': text, 'web/src/main.ts': use }
  assert.equal(await engine(referred).definition('web/src/main.ts', at, word), 'web/src/env.d.ts:1')
  const above = { 'tsconfig.json': '{ "include": ["types", "lib/test"] }', 'types/env.d.ts': text, 'lib/tsconfig.json': '{ "include": ["src"] }', 'lib/src/g.d.ts': text, 'lib/test/main.ts': use }
  assert.equal(await engine(above).definition('lib/test/main.ts', at, word), 'types/env.d.ts:1')
})

test('a stand-in another app declares for a package does not hide the package', async () => {
  const files = { ...APPS, 'apps/a/shim.d.ts': "declare module '@x/kit' {\n  export function make(o: any): any\n}\n", 'apps/b/src/main.ts': "import { make } from '@x/kit'\nmake({ mode: 1 })\n" }
  assert.equal(await engine(files).definition('apps/b/src/main.ts', 'make({', 'make'), 'packages/kit/src/index.ts:3')
  assert.equal(await engine(files).definition('apps/b/src/main.ts', 'mode: 1', 'mode'), 'packages/kit/src/index.ts:2')
})

test('each file is searched as its own project reads it', async () => {
  const files = {
    ...APPS, 'packages/kit/tsconfig.json': '{}', 'apps/a/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./lib/*"] } } }', 'apps/b/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    'apps/a/lib/kit.ts': "export { make } from '@x/kit'\n", 'apps/a/main.ts': "import { make } from '@/kit'\nmake({ mode: 1 })\n", 'apps/b/src/kit.ts': 'export function make() {}\n', 'apps/b/main.ts': "import { make } from '@/kit'\nmake()\n"
  }
  assert.deepEqual(await engine(files).usages(['packages/kit/src/index.ts', 'function make', 'make']), { rows: ['apps/a/lib/kit.ts:1', 'apps/a/main.ts:1', 'apps/a/main.ts:2'], unsure: 0 })
})

test('code that adds to a module nobody here imports is still told', async () => {
  const files = {
    'src/index.ts': "export * from './app'\n", 'src/app.ts': 'export interface Vars {}\nexport class App { go() {} }\n',
    'src/mw.ts': "import { App } from './app'\ndeclare module '.' {\n  interface Vars { t: number }\n}\nexport const mw = (a: App) => a.go()\n",
    'src/use.ts': "import { mw } from './mw'\nimport { App } from './app'\nconst app = new App()\nmw(app)\n"
  }
  assert.equal(await engine(files).definition('src/use.ts', 'new App', 'App'), 'src/app.ts:2')
  assert.equal(await engine(files).definition('src/mw.ts', 'a.go', 'go'), 'src/app.ts:2')
  assert.deepEqual(await engine(files).usages(['src/app.ts', 'go() {}', 'go']), { rows: ['src/mw.ts:5'], unsure: 0 })
})

/** `k` is not installed. What the name means here only if `k` holds nothing that changes it. */
const LOST: [string, string, string][] = [
  ["import { Task } from 'k'\nexport const f = (b: B) => b instanceof Task ? b.id : 0", 'b.id', 'id'],
  ["import type { A } from 'k'\ninterface M extends A, B {}\nexport const f = (c: M) => c.id", 'c.id', 'id'],
  ["import type { O } from 'k'\nexport const o: O = { mode: 1 }", 'mode', 'mode'],
  ["import { make } from 'k'\nmake({ mode: 1 })", 'mode', 'mode'],
  ["import type { A } from 'k'\ntype P = A extends number ? B : C\nexport const f = (c: P) => c.id", 'c.id', 'id'],
  ["import make from 'k'\nmake(() => ({ a: [{ mode: 1 }] }))", 'mode', 'mode'],
  ["import K = require('k')\nK.make({ mode: 1 })", 'mode', 'mode'],
  ["import type { A } from './star'\ninterface M extends A, B {}\nexport const f = (c: M) => c.id", 'c.id', 'id'],
  ["import { assert } from 'k'\nexport const f = (b: B) => { assert(b instanceof D); return b.id }", 'b.id', 'id'],
  ["import { isTask } from 'k'\nexport const f = (b: B) => isTask(b) ? b.id : 0", 'b.id', 'id'],
  ["import { o } from 'k'\ndeclare function f<T>(o: { kind: 'a' }, t: T): B\ndeclare function f<T>(o: { kind: 'b' }, t: T): C\nf(o, 1).id", ').id', 'id'],
  // The package's type is in the forms themselves, and nothing given has it.
  ["import type { K } from 'k'\ndeclare function f(o: { by: K }): B\ndeclare function f(o: { by: string }): C\nf({ by: 'x' }).id", ').id', 'id'],
  ["import type { K } from 'k'\ndeclare function f(o: { by: K }): B\ndeclare function f(o: { by: string }): C\nf({ by: 'x' })", "f({ by: 'x'", 'f'],
  // Narrowed by the package's class or guard some steps before the name.
  ["import { E } from 'k'\ndeclare const e: { b: B }\ne instanceof E ? e.b.id : 0", 'b.id', 'id'],
  ["import { E } from 'k'\ndeclare const e: { get(): B }\ne instanceof E ? e.get().id : 0", ').id', 'id'],
  ["import { E } from 'k'\ndeclare const e: { all: B[] }\ne instanceof E ? e.all[0].id : 0", '].id', 'id'],
  ["import { isE } from 'k'\ndeclare const e: { b: B }\nisE(e) ? e.b.id : 0", 'b.id', 'id'],
  ["import { E } from 'k'\ndeclare const e: { b: B }\nif (e instanceof E) { const b = e.b; b.id }", ' b.id', 'id'],
  ["import { E } from 'k'\ndeclare const e: { b: B }\nif (e instanceof E) { const { b } = e; b.id }", ' b.id', 'id'],
  ["import { E } from 'k'\ndeclare const e: { b: B; p: 1 } | { b: { id: string } }\ne instanceof E ? e.b.id : 0", 'b.id', 'id'],
  // The package's type is inside a type of the repository that is given.
  ["import type { K } from 'k'\ninterface Ctx { log: K }\ndeclare function f(o: { log: string }): B\ndeclare function f(o: object): C\ndeclare const c: Ctx\nf(c).id", 'f(c).id', 'id'],
  ["import type { K } from 'k'\ninterface In { log: K[] }\ninterface Ctx { in: In }\ndeclare function f(o: { c: { in: { log: string[] } }[] }): B\ndeclare function f(o: object): C\ndeclare const c: Ctx\nf({ c: [c] }).id", '}).id', 'id'],
  // It is in what a class field is made with, and nothing written says so.
  ...['log = new K()', 'log = k', 'get log() { return k }', 'log = new In()', 'log = make()'].map((log): [string, string, string] => [`import { K, k } from 'k'\ndeclare function make(): K\nclass In { a = k }\nclass Ctx { ${log} }\ndeclare function f(o: { log: { level: string } }): B\ndeclare function f(o: object): C\nf(new Ctx()).id`, ').id', 'id'])
]
test('a name whose meaning a package that is not installed can change has no answer', async () => {
  const types = { 'package.json': '{ "dependencies": { "k": "1" } }', 'star.ts': "export * from 'k'\n", 't.ts': 'export interface B { id: number }\nexport interface C { id: 2 }\nexport class D { id = 3 }\n' }
  for (const [code, at, word] of LOST) assert.equal(await engine({ ...types, 'm.ts': `${code}\nimport { D, type B, type C } from './t'\n` }).definition('m.ts', at, word), 'unknown', code)
  // Nor is it a confirmed usage.
  assert.deepEqual(await engine({ ...types, 'm.ts': `${LOST[0][0]}\nimport type { B } from './t'\n` }).usages(['t.ts', 'id: number', 'id']), { rows: [], unsure: 1 })
  // What `<a>` takes comes with React's types too, though no import names them. A component of the repository says so itself.
  const tag = 'const B = (p: { id: string }) => null\nconst x = <a href="" style={{ top: 1 }}><B id="" /></a>\n'
  for (const [at, word, line] of [['href=', 'href', 'unknown'], ['top:', 'top', 'unknown'], ['id=', 'id', 'm.tsx:1']]) assert.equal(await engine({ ...types, 'm.tsx': tag }).definition('m.tsx', at, word), line, word)
  assert.equal(await engine({ ...types, 'jsx.d.ts': 'declare namespace JSX {\n  interface IntrinsicElements {\n    a: { href: string; style: object }\n  }\n}\n', 'm.tsx': tag }).definition('m.tsx', 'href=', 'href'), 'jsx.d.ts:3')
  // Forms that take nothing of the package are told apart as ever, next to it too.
  const forms = "import { expect } from 'k'\nimport type { B, C } from './t'\ninterface A { kind: 'a' }\ndeclare function f(o: A): B\ndeclare function f(o: { kind: 'b' }): C\nexpect(f({ kind: 'b' }).id)\n"
  assert.equal(await engine({ ...types, 'm.ts': forms }).definition('m.ts', ').id', 'id'), 't.ts:2')
  const narrowed = "import { E } from 'k'\nimport type { B } from './t'\ndeclare const e: { b: B }\ne instanceof E ? e.b.id : 0\n"
  assert.deepEqual(await engine({ ...types, 'm.ts': narrowed }).usages(['t.ts', 'id: number', 'id']), { rows: [], unsure: 1 })
  // What a class has itself is its own, whatever the package's class holds.
  const own = "import * as K from 'k'\nclass Q extends K.Base<number> {\n  go() {}\n}\nnew Q().go()\n"
  assert.equal(await engine({ ...types, 'm.ts': own }).definition('m.ts', ').go', 'go'), 'm.ts:3')
  assert.deepEqual(await engine({ ...types, 'm.ts': own }).usages(['m.ts', 'go() {}', 'go']), { rows: ['m.ts:5'], unsure: 0 })
})

test('a name declared in the file is found there, whatever package its type is from', async () => {
  const code = [
    "import { useToast, type Kind } from 'toast-kit'",
    "import { lost } from './not-there'",
    'export function Save({ onDone }: { onDone: Kind }) {',
    '  const { showToast } = useToast()',
    '  const { showToast: say, queue: { drop } } = useToast()',
    '  const [first, ...others] = useToast()',
    '  const plain = useToast()',
    '  class Row { constructor(readonly kind: Kind) {} }',
    '  type Rows<Item extends Kind> = Item[]',
    '  enum Mode { Fast = plain() }',
    '  const run = { onError: (err: Kind) => showToast(err(1), { kind: 0 }), showToast }',
    '  try { say(1), drop(2), first(3), others(4), plain(5), onDone(6), lost(7) } catch (failed) { failed(8) }',
    '  return new Row(run) as unknown as Rows<Kind> | Mode',
    '}'
  ].join('\n')
  const files = { 'package.json': '{ "dependencies": { "toast-kit": "1" } }', 'save.tsx': code, 'other.ts': "import { Save } from './save'\nexport const showToast = Save\n" }
  for (const remote of [false, true]) {
    const { definition, usages } = engine(files, { remote })
    for (const [at, word, line] of [
      ['=> showToast(', 'showToast', 4], ['}), showToast }', 'showToast', 4], ['say(1)', 'say', 5], ['drop(2)', 'drop', 5], ['first(3)', 'first', 6], ['others(4)', 'others', 6], ['plain(5)', 'plain', 7],
      ['onDone(6)', 'onDone', 3], ['err(1)', 'err', 11], ['failed(8)', 'failed', 12], ['as Rows<', 'Rows', 9], ['= Item[]', 'Item', 9], ['| Mode', 'Mode', 10], ['lost(7)', 'lost', 2],
      // On the declaration itself, too.
      ['{ showToast }', 'showToast', 4]
    ] as [string, string, number][]) assert.equal(await definition('save.tsx', at, word), `save.tsx:${line}`, at)
    assert.equal(await definition('save.tsx', 'new Row(', 'Row'), 'save.tsx:8,save.tsx:8') // the class and its constructor
    assert.equal(await definition('save.tsx', '= useToast', 'useToast'), 'toast-kit')
    // Its usages, from a call and from the declaration. Not sure: the key of the package's type on line 5.
    for (const at of ['=> showToast(', '{ showToast }']) assert.deepEqual(await usages(['save.tsx', at, 'showToast'], ['save.tsx']), { rows: ['save.tsx:11', 'save.tsx:11'], unsure: 1 }, at)
  }
  // A global of a file without imports is also what other files declare it as.
  assert.equal(await engine({ 'globals.d.ts': 'declare var tool: string\n', 'b.ts': "var tool = 'a'\nconsole.log(tool)\n" }).definition('b.ts', '(tool)', 'tool'), 'b.ts:1,globals.d.ts:1')
})

test('a name declared in the file is not told by its scope where another file or an older rule of scopes could change that', async () => {
  // The default of a parameter does not see the body's own `var`.
  const param = { 'm.ts': 'const b = 1\nexport function f(a = b) {\n  var b = 2\n  return a + b\n}\n' }
  assert.equal(await engine(param).definition('m.ts', 'a = b', 'b'), 'm.ts:1')
  assert.deepEqual(await engine(param).usages(['m.ts', 'a = b', 'b']), { rows: ['m.ts:2'], unsure: 0 })
  // Another file adds to what is exported, or to a namespace.
  const theme = { 'theme.ts': 'export interface Theme { a: 1 }\nexport let t: Theme\n', 'aug.d.ts': "export {}\ndeclare module './theme' { interface Theme { b: 2 } }\n" }
  assert.equal(await engine(theme).definition('theme.ts', ': Theme', 'Theme'), 'theme.ts:1,aug.d.ts:2')
  const shop = { 'a.ts': 'namespace Shop {\n const rate = 1\n export namespace Tax { export const now = rate }\n}\n', 'b.d.ts': 'declare namespace Shop.Tax { const rate: 2 }\n' }
  assert.equal(await engine(shop).definition('a.ts', '= rate', 'rate'), 'b.d.ts:1')
  // The first search of all is for the usages of a type in a declaration file.
  assert.deepEqual(await engine({ 'g.d.ts': 'interface Loc { a: 1 }\nexport type P = Loc\nexport {}\n' }).usages(['g.d.ts', '= Loc', 'Loc']), { rows: ['g.d.ts:2'], unsure: 0 })
})

test('usages of a name declared in the file are told apart with the types that are installed', async () => {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-installed-'))
  try {
    await mkdir(join(disk, 'node_modules/k'), { recursive: true })
    await writeFile(join(disk, 'node_modules/k/package.json'), '{ "version": "1.0.0", "types": "i.d.ts" }')
    await writeFile(join(disk, 'node_modules/k/i.d.ts'), 'export interface App { post(a: number): void }\nexport declare const app: App\nexport declare function make(): App\n')
    const files = {
      'package.json': '{ "dependencies": { "k": "1" } }',
      'm.ts': "import { app, make } from 'k'\nexport const post = make()\nfunction run() {\n  const post = make().post\n  post(1)\n  app.post(2)\n}\n",
      'o.ts': "import { app, make } from 'k'\nimport { post } from './m'\napp.post(1)\nmake().post(2)\npost.post(3)\n"
    }
    assert.deepEqual(await engine(files, { disk }).usages(['m.ts', '  post(1)', 'post']), { rows: ['m.ts:5'], unsure: 0 })
    assert.deepEqual(await engine(files, { disk }).usages(['m.ts', 'export const post', 'post']), { rows: ['o.ts:2', 'o.ts:5'], unsure: 0 })
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})

test('what the code states itself has an answer next to a package that is not installed', async () => {
  // Without React's types: every search in such a file looks for what is missing.
  const files = { 'package.json': '{ "dependencies": { "k": "1" } }', 't.ts': 'export interface B { id: number }\n', 'n.ts': 'export const total = 1\n' }
  const forms = "import type { K } from 'k'\ndeclare function f(o: { by: K }): 1\ndeclare function f(o: { by: number }): 2\n"
  for (const [code, at, word, want] of [
    ["import React from 'k'\nconst r = React.useContext(1) as B\nr.id", '\nr.id', 'id', 't.ts:1'],
    ["import ax from 'k'\nconst r: B = ax.get()\nr.id", '\nr.id', 'id', 't.ts:1'],
    ["import ax from 'k'\nax.post({ a: total })", 'a: total', 'total', 'n.ts:1'],
    // What a function does with a value does not change what the value is.
    [`${forms}f({ by: total })`, 'by: total', 'total', 'n.ts:1'],
    [`${forms}f({ ...total })`, '...total', 'total', 'n.ts:1']
  ]) assert.equal(await engine({ ...files, 'm.tsx': `${code}\nimport type { B } from './t'\nimport { total } from './n'\n` }).definition('m.tsx', at.trim(), word), want, code)
  assert.deepEqual(await engine({ ...files, 'm.tsx': "import ax from 'k'\nimport { total } from './n'\nax.post({ a: total })\n" }).usages(['n.ts', 'total', 'total']), { rows: ['m.tsx:2', 'm.tsx:3'], unsure: 0 })
})

test('usages of a function with many forms are found before the time runs out', async () => {
  // Each form names many types, as a router's do. Walked again for every call, this takes minutes. A .tsx file without
  // React's types is always looked at once more.
  const each = (text: (i: number) => string) => Array.from({ length: 2000 }, (_, i) => text(i)).join('\n')
  const files: Record<string, string> = { 'on.ts': `${each((i) => `interface T${i} { a: 1 }`)}\ninterface All {\n${each((i) => `  t${i}: T${i}`)}\n}\nexport interface App {\n${Array.from({ length: 40 }, (_, i) => `  on(at: '${i}', t?: All): void`).join('\n')}\n}\nexport declare const app: App\n` }
  for (let i = 10; i < 30; i++) files[`u${i}.tsx`] = `import { app } from './on'\n${"app.on('39')\n".repeat(8)}`
  const { rows, unsure } = await engine(files).usages(['on.ts', "on(at: '0'", 'on'])
  assert.deepEqual([rows.filter((x) => x.startsWith('u')).length, unsure], [160, 0])
})

test('settings the read limit cut off are read by the next search', async () => {
  const files: Record<string, string> = { 'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }', 'src/x.ts': 'export const x = 1\n', 'src/m.ts': "import { x } from '@/x'\nx\n" }
  const { finder, definition } = engine(files, { remote: true })
  let shut = true
  finder.io.read = async (list: string[]) => list.map((p) => (shut && p === 'tsconfig.json' ? null : files[p]))
  assert.equal(await definition('src/m.ts', "x }", 'x'), 'unknown')
  shut = finder.spent = false
  assert.equal(await definition('src/m.ts', "x }", 'x'), 'src/x.ts:1')
})

test('one place that two types share is one definition', async () => {
  const use = "interface O { a: number; b: string }\nconst o: Pick<O, 'a'> | Omit<O, 'b'> = { a: 1 }\n"
  assert.equal(await engine({ 'm.ts': use }).definition('m.ts', '{ a: 1', 'a'), 'm.ts:1')
})

test('a tsconfig TypeScript fails on does not fail the search', async () => {
  assert.equal(await engine({ 'tsconfig.json': '{ "references": [null] }', 'm.ts': 'const a = 1\nexport const b = a\n' }).definition('m.ts', '= a', 'a'), 'm.ts:1')
})

test('what another commit fills the heap with is let go before a search gives up', async () => {
  const { finder, definition } = engine(TASKS)
  // Half a gigabyte of numbers in place of the other commit's syntax trees.
  let other: number[] | undefined = new Array(70_000_000).fill(0.5)
  finder.others = () => (other = undefined)
  assert.equal(await definition('task.ts', 'extends Base', 'Base'), 'base.ts:2')
  assert.equal(other, undefined)
})

test('only a workspace package stands for its name, not a fixture', async () => {
  const files = {
    'package.json': '{ "workspaces": ["packages/*"], "dependencies": { "react": "19", "kit": "workspace:*" } }',
    'packages/kit/package.json': '{ "name": "kit" }', 'packages/kit/src/index.ts': 'export function cut() {}\n',
    'test/fixtures/react/package.json': '{ "name": "react" }', 'test/fixtures/react/index.js': 'exports.useState = function useState() {}\n',
    'test/fixtures/mono/package.json': '{ "workspaces": ["*"] }', 'test/fixtures/mono/kit/package.json': '{ "name": "kit" }', 'test/fixtures/mono/kit/index.ts': 'export function cut() {}\n',
    'src/a.ts': "import { useState } from 'react'\nimport { cut } from 'kit'\nuseState()\ncut()\n"
  }
  assert.equal(await engine(files).definition('src/a.ts', 'useState()', 'useState'), 'react')
  assert.equal(await engine(files).definition('src/a.ts', 'cut()', 'cut'), 'packages/kit/src/index.ts:1')
  const plain = { ...files, 'package.json': '{}', 'pnpm-workspace.yaml': "packages:\n  - 'packages/**'\n  - '!**/fixtures/**'\n" }
  assert.equal(await engine(plain).definition('src/a.ts', 'cut()', 'cut'), 'packages/kit/src/index.ts:1')
})

test('usages through files that export others are found', async () => {
  const uses = { 'lib/tax.ts': 'export function taxFor() {}\n', 'app/use.ts': "import { taxFor } from '../lib'\ntaxFor()\n", 'app/two.ts': "import { taxFor } from '../lib/tax'\ntaxFor()\n" }
  const all = ['app/two.ts:1', 'app/two.ts:2', 'app/use.ts:1', 'app/use.ts:2']
  assert.deepEqual(await engine({ ...uses, 'lib/index.ts': "export * from './tax'\n" }).usages(['lib/tax.ts', 'taxFor', 'taxFor']), { rows: all, unsure: 0 })
  assert.deepEqual(await engine({ ...uses, 'lib/index.ts': "export { taxFor } from './tax'\n" }).usages(['lib/tax.ts', 'taxFor', 'taxFor'], ['app/use.ts']), { rows: [...all, 'lib/index.ts:1'], unsure: 0 })
  // Looked at for the first name, and again for the name the other file gives it.
  const renamed = { ...uses, 'app/use.ts': "// not taxFor\nimport { levy } from '../lib'\nlevy()\n", 'lib/index.ts': "export { taxFor as levy } from './tax'\n" }
  assert.deepEqual((await engine(renamed).usages(['lib/tax.ts', 'taxFor', 'taxFor'], ['app/use.ts'])).rows, ['app/two.ts:1', 'app/two.ts:2', 'app/use.ts:2', 'app/use.ts:3', 'lib/index.ts:1', 'lib/index.ts:1'])
})

test('usages through require are found, however the file exports the name', async () => {
  const uses = {
    'u.js': "const { tax } = require('./lib')\ntax()\n", 'v.js': "const lib = require('./lib')\nlib.tax()\n",
    'r.js': "const { tax: levy } = require('./lib')\nlevy()\n", 'n.js': "const duty = require('./lib').tax\nduty()\n",
    'other.js': 'exports.tax = () => 2\n', 'no.js': "const { tax } = require('./other')\ntax()\n" // another one of that name
  }
  const all = ['n.js:1', 'n.js:1', 'n.js:2', 'r.js:1', 'r.js:1', 'r.js:2', 'u.js:1', 'u.js:2', 'v.js:2']
  for (const [lib, word, own] of [
    ['exports.tax = () => 1', 'tax', []],
    ['module.exports = { tax() {} }', 'tax', []],
    ['function tax() {}\nmodule.exports = { tax }', 'tax', ['lib.js:2']],
    ['function own() {}\nmodule.exports = { tax: own }', 'own', ['lib.js:2', 'lib.js:2']],
    ['class own {}\nexports.tax = own', 'own', ['lib.js:2', 'lib.js:2']]
  ] as [string, string, string[]][]) {
    const files = { ...uses, 'lib.js': `${lib}\n` }
    const rows = [...own, ...all].sort()
    assert.deepEqual(await engine(files).usages(['lib.js', word, word]), { rows, unsure: 0 }, lib)
    // From the other end: the place that was asked from is in the list, the definition is not.
    assert.deepEqual(await engine(files).usages(['r.js', 'levy()', 'levy']), { rows, unsure: 0 }, `${lib}, from a use`)
    assert.deepEqual(await engine(files).usages(['u.js', '{ tax', 'tax']), { rows, unsure: 0 }, `${lib}, from its require`)
  }
})

test('usages of what a file exports as a whole are found under each name require gives it, also where another file passes it on', async () => {
  const files = { 'deep.js': 'function tax() {}\nmodule.exports = tax\n', 'a.js': "const levy = require('./deep')\nlevy()\n", 'b.js': "use(require('./deep'))\nfunction use() {}\n" }
  const near = ['a.js:1', 'a.js:2', 'b.js:1', 'deep.js:2']
  assert.deepEqual(await engine(files).usages(['deep.js', 'tax()', 'tax']), { rows: near, unsure: 0 })
  assert.deepEqual(await engine(files).usages(['a.js', 'levy =', 'levy']), { rows: near, unsure: 0 })
  assert.deepEqual(await engine({ ...files, 'index.js': "exports.duty = require('./deep')\n", 'c.js': "const { duty } = require('./index')\nduty()\n" }).usages(['deep.js', 'tax()', 'tax']), { rows: [...near.slice(0, 3), 'c.js:1', 'c.js:2', 'deep.js:2', 'index.js:1', 'index.js:1'], unsure: 0 })
  assert.deepEqual(await engine({ ...files, 'index.js': "module.exports = require('./deep')\n", 'c.js': "const duty = require('./index')\nduty()\n" }).usages(['deep.js', 'tax()', 'tax']), { rows: [...near.slice(0, 3), 'c.js:1', 'c.js:2', 'deep.js:2', 'index.js:1'], unsure: 0 })
  // All it exports has no name of its own.
  const whole = { 'lib.js': 'exports.x = 1\n', 'a.js': "const lib = require('./lib')\nlib.x\n", 'b.js': "const other = require('./lib')\nother.x\n" }
  assert.deepEqual(await engine(whole).usages(['a.js', 'lib =', 'lib']), { rows: ['a.js:1', 'a.js:2', 'b.js:1', 'b.js:2'], unsure: 0 })
})

test('a list of usages is said to be short where require may give something else', async () => {
  const of = async (lib: string, use: string) => engine({ 'lib.js': lib, 'u.js': use }).usages(['lib.js', 'tax', 'tax'])
  assert.deepEqual(await of('function tax() {}\nfunction duty() {}\nif (globalThis.x) module.exports = tax\nelse module.exports = duty\n', "const levy = require('./lib')\nlevy()\n"), { rows: ['lib.js:3'], unsure: 2 })
  assert.deepEqual(await of('exports.tax = () => 1\n', "const lib = require('./' + process.argv[2])\nlib.tax()\n"), { rows: [], unsure: 1 })
})

test('types written in JSDoc lead to where they are declared, at a tag of JSX too', async () => {
  const files = {
    'shape.ts': 'export interface Shape { width: number }\n',
    'a.js': "/** @typedef {{ id: string }} Row */\n/** @type {Row} */\nconst row = { id: 'a' }\nrow.id\n/** @param {import('./shape').Shape} s */\nexport const area = (s) => s.width\n",
    'b.jsx': '/** @param {{ label: string }} props */\nexport function Button({ label }) {\n  return label\n}\n',
    'c.jsx': "import { Button } from './b'\nexport const App = () => <Button label=\"hi\" />\n"
  }
  const { definition, usages } = engine(files)
  assert.equal(await definition('a.js', 'row.id', 'id'), 'a.js:1')
  assert.equal(await definition('a.js', '@type {Row}', 'Row'), 'a.js:1')
  assert.equal(await definition('a.js', 's.width', 'width'), 'shape.ts:1')
  assert.equal(await definition('c.jsx', 'label=', 'label'), 'b.jsx:1')
  assert.deepEqual(await usages(['shape.ts', 'width', 'width']), { rows: ['a.js:6'], unsure: 0 })
})

test('JavaScript that nobody wrote a type for has a hover, but not where something missing could say more', async () => {
  const { finder, spot } = engine({
    'package.json': '{ "dependencies": { "gone": "1", "react": "18" } }',
    'a.js': [
      "import Base, { part } from 'gone'", "const fs = require('fs')",
      'function plain(a) { return [a] }', 'const next = (a) => plain(a)',
      'const far = (a) => part(a)', 'const further = (a) => far(a)', 'const read = (a) => fs.read(a)', 'const node = (a) => process.cwd(a)',
      'class Own { run(a) { return this.mine(a) } mine(a) { return a } }', 'class Sub extends Base { go(a) { return this.base(a) } }',
      "part('x', (event) => event)", ''
    ].join('\n'),
    'card.jsx': 'export const Card = (props) => <b>{props.t}</b>\nexport const size = (a) => a\n'
  }, { types: true })
  const type = async (path: string, text: string, word: string) => {
    const a = (await finder.type(spot(path, text, word))) as SymbolAnswer
    return sure(a)
  }
  assert.equal(await type('a.js', 'plain(a) {', 'plain'), 'function plain(a: any): any[]')
  assert.equal(await type('a.js', 'next =', 'next'), 'const next: (a: any) => any[]')
  assert.equal(await type('a.js', 'run(a)', 'run'), '(method) Own.run(a: any): any')
  assert.equal(await type('card.jsx', 'size =', 'size'), 'const size: (a: any) => any')
  for (const [text, word] of [['far =', 'far'], ['further =', 'further'], ['read =', 'read'], ['node =', 'node'], ['go(a)', 'go'], ['(event)', 'event']]) assert.equal(await type('a.js', text, word), 'unknown', word)
  assert.equal(await type('card.jsx', 'Card =', 'Card'), 'unknown') // React's types say what a tag is
})

test('JavaScript has no sure type where an installed package leads to one that is missing', async () => {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-half-'))
  try {
    await mkdir(join(disk, 'node_modules/half'), { recursive: true })
    await writeFile(join(disk, 'node_modules/half/package.json'), '{ "version": "1.0.0", "types": "i.d.ts" }')
    await writeFile(join(disk, 'node_modules/half/i.d.ts'), "import { X } from 'gone'\nexport declare const lost: X\nexport declare const kept: number\n")
    const { finder, spot } = engine({
      'package.json': '{ "dependencies": { "half": "1" } }',
      'a.js': "const { lost, kept } = require('half')\nconst one = (a) => a + lost\nconst two = (a) => a + kept\n"
    }, { types: true, disk })
    assert.equal(sure((await finder.type(spot('a.js', 'one =', 'one'))) as SymbolAnswer), 'unknown') // a string, if `lost` is one
    assert.equal(((await finder.type(spot('a.js', 'two =', 'two'))) as { signature?: string }).signature, 'const two: (a: any) => any')
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})

test('JavaScript has no sure type where a missing import has the name of a global, or missing global types may add to the library', async () => {
  const told = async (files: Record<string, string>, text: string, word: string) => {
    const { finder, spot } = engine(files, { types: true })
    const a = (await finder.type(spot('a.js', text, word))) as SymbolAnswer
    return sure(a)
  }
  for (const name of ['module', 'require', 'exports'])
    assert.equal(await told({ 'package.json': '{ "dependencies": { "gone": "1" } }', 'a.js': `import { value as ${name} } from 'gone'\nconst add = (a) => a + ${name}\n` }, 'add =', 'add'), 'unknown', name) // a string, if `value` is one
  const files = { 'tsconfig.json': '{ "compilerOptions": { "allowJs": true, "strict": true, "types": ["node"] }, "include": ["*.js"] }', 'package.json': '{ "devDependencies": { "@types/node": "24" } }', 'a.js': 'export const choose = (x) => [x].slice()\nexport const own = (x) => [x]\n' }
  assert.equal(await told(files, 'choose =', 'choose'), 'unknown') // a package may give Array another `slice`
  assert.equal(await told(files, 'own =', 'own'), 'const own: (x: any) => any[]')
})

test('JavaScript has no sure type where missing global types may add a form or a member to what the repository itself declares', async () => {
  const config = { 'tsconfig.json': '{ "compilerOptions": { "allowJs": true, "strict": true, "types": ["extra"] }, "include": ["*"] }', 'package.json': '{ "devDependencies": { "@types/extra": "1" } }' }
  const lib = 'export function choose(x: any): number\nexport function choose(x: any): any { return x }\nexport class Till { take(x: any): number { return 1 } }\nexport const one = (x: any) => 1\n'
  for (const [files, text, word, said] of [
    // Such a package holds `declare module './lib' { export function choose(x: any): string }`.
    [{ 'lib.ts': lib, 'a.js': "import { choose } from './lib'\nexport const pick = (x) => choose(x)\n" }, 'pick =', 'pick', 'unknown'],
    [{ 'lib.ts': lib, 'a.js': "import * as lib from './lib'\nexport const pick = (x) => lib.choose(x)\n" }, 'pick =', 'pick', 'unknown'],
    [{ 'lib.ts': lib, 'a.js': "const { choose } = require('./lib')\nconst pick = (x) => choose(x)\n" }, 'pick =', 'pick', 'unknown'],
    [{ 'lib.ts': lib, 'a.js': "import { Till } from './lib'\nexport const pick = (x) => new Till().take(x)\n" }, 'pick =', 'pick', 'unknown'],
    [{ 'all.d.ts': 'declare function choose(x: any): number\n', 'a.js': 'export const pick = (x) => choose(x)\n' }, 'pick =', 'pick', 'unknown'],
    [{ 'a.js': 'export function choose(x) { return [x] }\nexport const pick = (x) => choose(x)\n' }, 'pick =', 'pick', 'unknown'],
    [{ 'a.js': 'export class Till { take(x) { return [x] } pick(x) { return this.take(x) } }\n' }, 'pick(x)', 'pick', 'unknown'],
    // Through a file that passes the whole of another one on.
    [{ 'lib.js': 'module.exports = make\nfunction make(x) { return [x].slice() }\n', 'mid.js': "module.exports = require('./lib')\n", 'a.js': "const make = require('./mid')\nconst pick = (x) => make(x)\n" }, 'pick =', 'pick', 'unknown'],
    // Nothing can be added to these.
    [{ 'lib.ts': lib, 'a.js': "import { one } from './lib'\nexport const pick = (x) => one(x)\n" }, 'pick =', 'pick', 'const pick: (x: any) => number'],
    [{ 'a.js': 'function choose(x) { return [x] }\nexport const pick = (x) => choose(x)\n' }, 'pick =', 'pick', 'const pick: (x: any) => any[]'],
    [{ 'a.js': 'export function pick(x) { return [x] }\n' }, 'pick(x)', 'pick', 'function pick(x: any): any[]'],
    [{ 'a.js': '/** @returns {number} */\nexport function pick(x) { return Math.abs(x) }\n' }, 'pick(x)', 'pick', 'function pick(x: any): number'],
    [{ 'a.js': '/** @returns {number} */\nexport function pick(x, y = [x].slice()) { return Math.abs(x) }\n' }, 'pick(x', 'pick', 'unknown']
  ] as [Record<string, string>, string, string, string][]) {
    const { finder, spot } = engine({ ...config, ...files }, { types: true })
    const a = (await finder.type(spot('a.js', text, word))) as SymbolAnswer
    assert.equal(sure(a), said, files['a.js'])
  }
})

test('a usage is sure through a plain export and a plain require, and counted as not checked where the files on the way write something else', async () => {
  const lib = 'function tax() {}\n'
  const plain = "const { tax } = require('./lib')\ntax()\n"
  const whole = "const levy = require('./lib')\nlevy()\n"
  for (const [why, files, sure, unsure] of [
    ['a plain one', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': plain }, ['u.js:1', 'u.js:2'], 0],
    ['a literal key', { 'lib.js': `${lib}module.exports = { ['levy']: tax }\n`, 'u.js': "const { levy } = require('./lib')\nlevy()\n" }, ['u.js:1', 'u.js:2'], 0],
    ['exports of a compiler', { 'lib.js': `Object.defineProperty(exports, '__esModule', { value: true })\nexports.tax = void 0\n${lib}exports.tax = tax\n`, 'u.js': plain }, ['u.js:1', 'u.js:2'], 0],
    // require
    ['a file that puts another module in the cache', { 'lib.js': `${lib}module.exports = tax\n`, 'u.js': "require.cache[require.resolve('./lib')] = { exports: () => 1 }\nrequire('./lib')()\n" }, [], 1],
    ['a file that hands the cache on', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': `globalThis.swap(require.cache)\n${plain}` }, [], 2],
    ['a cache by another name', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': `const { cache } = require\ncache[require.resolve('./lib')] = {}\n${plain}` }, [], 2],
    ['the loader itself', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': `require('module')._load = () => ({})\n${plain}` }, [], 2],
    ['a cache changed by the file between', { 'lib.js': `${lib}module.exports = tax\n`, 'mid.js': "require.cache[require.resolve('./lib')] = {}\nmodule.exports = require('./lib')\n", 'u.js': "require('./mid')()\n" }, [], 1],
    ['a require of its own in the file between', { 'lib.js': `${lib}exports.tax = tax\n`, 'mid.js': "const require = globalThis.r\nconst { tax } = require('./lib')\nexports.tax = tax\n", 'u.js': "require('./mid').tax()\n" }, [], 1],
    ['a cache changed in TypeScript', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.ts': "require.cache[require.resolve('./lib')] = {} as any\nimport lib = require('./lib')\nlib.tax()\n" }, [], 1],
    ['a require that only finds files', { 'lib.js': `${lib}module.exports = tax\n`, 'u.js': "require.resolve('./lib')\nif (require.main === module) require('./lib')()\n" }, ['u.js:2'], 0],
    ['a member given another value', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': "const lib = require('./lib')\nlib.tax = () => 1\nlib.tax()\n" }, [], 2],
    ['a member given another value by the file between', { 'lib.js': `${lib}exports.tax = tax\n`, 'mid.js': "const lib = require('./lib')\nlib.tax = () => 1\nmodule.exports = lib\n", 'u.js': "require('./mid').tax()\n" }, [], 2],
    ['every member given another value', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': "const lib = require('./lib')\nfor (const k in lib) lib[k] = () => 1\nlib.tax()\n" }, [], 1],
    ['a member handed on by name', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': "const lib = require('./lib')\nObject.defineProperty(lib, 'tax', { value: 1 })\nlib.tax()\n" }, [], 1],
    ['a member of an object put over it', { 'lib.js': `${lib}exports.tax = tax\n`, 'u.js': "const lib = require('./lib')\nObject.assign(lib, { tax: 1 })\nlib.tax()\n" }, [], 1],
    ['a require that is a parameter', { 'lib.js': `${lib}module.exports = tax\n`, 'u.js': "function f(require) { return require('./lib')() }\n" }, [], 1],
    ['one of two files', { 'lib.js': `${lib}module.exports = tax\n`, 'two.js': 'module.exports = 1\n', 'u.js': "const f = globalThis.x ? require('./lib') : require('./two')\nf()\n" }, [], 1],
    ['a variable that changes', { 'lib.js': `${lib}module.exports = tax\n`, 'u.js': "let f = require('./lib')\nf = () => 1\nf()\n" }, [], 3],
    // exports
    ['one emptied later', { 'lib.js': `${lib}exports.tax = tax\nexports.tax = void 0\n`, 'u.js': "require('./lib').tax()\n" }, [], 1],
    ['one of several emptied later', { 'lib.js': `${lib}exports.tax = tax\nexports.b = exports.tax = void 0\n`, 'u.js': "require('./lib').tax()\n" }, [], 1],
    ['a computed one emptied later', { 'lib.js': `${lib}exports.tax = tax\nexports[globalThis.x] = void 0\n`, 'u.js': "require('./lib').tax()\n" }, [], 1],
    ['all of it emptied later', { 'lib.js': `${lib}module.exports = tax\nmodule.exports = void 0\n`, 'u.js': "require('./lib')()\n" }, [], 1],
    ['exports of a function', { 'lib.js': `${lib}function f(exports) { exports.tax = tax }\nexports.real = 1\n`, 'u.js': "require('./lib').tax()\n" }, [], 1],
    ['exports that is another object', { 'lib.js': `${lib}exports.real = 1\nexports = {}\nexports.tax = tax\n`, 'u.js': "require('./lib').tax()\n" }, [], 1],
    ['one replaced later', { 'lib.js': `${lib}exports.tax = tax\nmodule.exports = { other: 1 }\n`, 'u.js': "require('./lib').tax()\n" }, [], 1],
    ['one another object may replace', { 'lib.js': `${lib}module.exports = { tax, ...globalThis.more }\n`, 'u.js': plain }, [], 2],
    ['one of two values', { 'lib.js': `${lib}if (globalThis.x) module.exports = tax\nelse module.exports = 1\n`, 'u.js': "require('./lib')()\n" }, [], 1],
    ['one of two values, passed on', { 'lib.js': `${lib}if (globalThis.x) module.exports = tax\nelse module.exports = 1\n`, 'mid.js': "module.exports = require('./lib')\n", 'u.js': "require('./mid')()\n" }, [], 1],
    ['a value or another', { 'lib.js': `${lib}module.exports = globalThis.x || tax\n`, 'u.js': whole }, [], 2],
    ['a key that is computed', { 'lib.js': `${lib}module.exports = { [globalThis.x]: tax }\n`, 'u.js': "require('./lib').levy()\n" }, [], 1],
    // A file that starts before the one it needs has ended.
    ['a circle', { 'lib.js': `${lib}module.exports = tax\n`, 'a.js': "module.exports = require('./b')\n", 'b.js': "const early = require('./a')\nearly()\nmodule.exports = require('./lib')\n", 'u.js': "require('./a')\n" }, ['b.js:3'], 1]
  ] as [string, Record<string, string>, string[], number][]) {
    const found = await engine(files).usages(['lib.js', 'function tax', 'tax'])
    assert.deepEqual(found.rows.filter((r) => !r.startsWith('lib.js')), sure, why)
    assert.ok(unsure ? found.unsure! >= unsure : !found.unsure, `${why}: ${found.unsure}`)
  }
})

test('a namespace of an ES module is still the one of its file', async () => {
  const files = { 'lib.ts': 'export const tax = 1\n', 'u.ts': "import * as lib from './lib'\nlib.tax\n", 'v.ts': "import * as other from './lib'\nother.tax\n" }
  assert.deepEqual(await engine(files).usages(['u.ts', 'as lib', 'lib']), { rows: [], unsure: 0 })
  assert.deepEqual(await engine(files).usages(['lib.ts', 'tax', 'tax']), { rows: ['u.ts:2', 'v.ts:2'], unsure: 0 })
})

test('a file that requires very often comes in parts', async () => {
  const n = 1500
  const { finder, spot } = engine({ 'lib.js': 'function tax() {}\nmodule.exports = tax\n', 'u.js': Array.from({ length: n }, (_, i) => `const t${i} = require('./lib')\n`).join('') })
  const rows: string[] = []
  const search = finder.usages(spot('lib.js', 'tax', 'tax'))
  let parts = 0
  for (let end: SymbolAnswer | undefined; !end || ('more' in end && end.more); parts++) end = (await take(search, (b: SymbolRows) => rows.push(...b.rows.map((r) => `${r.path}:${r.line}`)), { maxRows: Infinity, maxMs: 0 })) as SymbolAnswer
  assert.equal(new Set(rows).size, n + 1)
  assert.equal(rows.length, n + 1)
  assert.ok(parts > 3, `${parts} parts`) // what is there after each is shown, and the next goes on
})

test('the path of an imported file that is no code leads to that file', async () => {
  const { definition } = engine({
    'a.js': "import './look/card.css'\nimport logo from './logo.svg?url'\nconst page = require('./page.html')\nimport('./lazy.css')\nimport shot from './shot.png'\nimport './gone.css'\nlog('./look/card.css')\nimport 'pkg/own.css'\nimport typed from './typed.css'\nimport './odd#1.css'\n",
    'own.js': "function f(require) { return require('./lazy.css') }\n", 'odd#1.css': '',
    'look/card.css': '.a {}\n', 'logo.svg': '<svg/>\n', 'page.html': '<p>\n', 'lazy.css': '', 'shot.png': '\x89PNG\0', 'pkg/own.css': '', 'typed.css': '', 'typed.css.d.ts': 'declare const x: 1\nexport default x\n',
    'any.d.ts': "declare module '*.css' { const all: Record<string, string>; export default all }\n" // says less than the file
  })
  assert.equal(await definition('a.js', "import './look/card", 'card'), 'look/card.css:1')
  assert.equal(await definition('a.js', './logo', 'logo'), 'logo.svg:1')
  assert.equal(await definition('a.js', './page', 'page'), 'page.html:1')
  assert.equal(await definition('a.js', './odd', 'odd'), 'odd#1.css:1')
  assert.ok(!/css:/.test(await definition('own.js', './lazy', 'lazy')))
  assert.notEqual(await definition('a.js', './typed', 'typed'), 'typed.css:1') // its own declarations say what the import is
  for (const [text, word] of [['./shot', 'shot'], ["log('./look/card", 'card']]) assert.ok(!/:/.test(await definition('a.js', text, word)), word)
  for (const [text, word] of [['./gone', 'gone'], ["'pkg/own", 'own']]) assert.ok(!/css:/.test(await definition('a.js', text, word)), word)
})

test('asset imports use the paths and baseUrl of their own project', async () => {
  const { definition } = engine({
    'app/tsconfig.json': '{"extends":"../config/base.json"}',
    'config/base.json': JSON.stringify({ compilerOptions: { paths: {
      '@/*': ['../broad/*'],
      '@/images/*': ['../missing/*', '../assets/*', '../later/*'],
      '@assets/*': ['../assets/*'],
      '@card.module.css': ['../assets/card.module.css'],
      '@/exact.svg': ['../assets/logo.svg'],
      '@/gone.svg': ['../missing/gone.svg'],
      '@/escape.svg': ['../../r/assets/logo.svg'],
      '@/link.svg': ['../assets/link.svg', '../assets/logo.svg']
    } } }),
    'app/a.ts': [
      "import '@/images/logo.svg?url'",
      "import '@assets/logo.svg'",
      "import '@/exact.svg'",
      "import '@/gone.svg'",
      "import '@/escape.svg'",
      "import '@/link.svg'",
      "import styles from '@card.module.css'",
      'styles.card'
    ].join('\n'),
    'assets/logo.svg': '<svg/>', 'later/logo.svg': '<svg/>', 'broad/images/logo.svg': '<svg/>',
    'broad/exact.svg': '<svg/>', 'broad/gone.svg': '<svg/>', 'assets/link.svg/': 'logo.svg',
    'assets/card.module.css': '/* card */\n.card {}',
    'web/jsconfig.json': '{"compilerOptions":{"baseUrl":"../assets"}}',
    'web/a.js': "import 'logo.svg'"
  })
  for (const [path, text, word] of [
    ['app/a.ts', '@/images/logo.svg?url', 'logo'],
    ['app/a.ts', '@assets/logo.svg', 'logo'],
    ['app/a.ts', '@/exact.svg', 'exact'],
    ['web/a.js', 'logo.svg', 'logo']
  ]) assert.equal(await definition(path, text, word), 'assets/logo.svg:1', text)
  for (const name of ['gone', 'escape', 'link']) assert.equal(await definition('app/a.ts', `@/${name}.svg`, name), 'unknown', name)
  assert.equal(await definition('app/a.ts', 'styles.card', 'card'), 'assets/card.module.css:2')
})

test('a missing wildcard asset leaves the package declaration in use', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"paths":{"*":["./src/*"]}}}',
    'package.json': '{"dependencies":{"pkg":"1"}}',
    'a.ts': "import styles from 'pkg/style.css'\nstyles.card",
    'types.d.ts': "declare module 'pkg/style.css' { export const card: string }"
  })
  assert.equal(await definition('a.ts', 'styles.card', 'card'), 'types.d.ts:1')
})

test('baseUrl does not take over a workspace package import', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"baseUrl":"./src"}}',
    'package.json': '{"workspaces":["packages/*"],"dependencies":{"pkg":"workspace:*"}}',
    'packages/pkg/package.json': '{"name":"pkg","exports":{"./style.css":"./style.css"}}',
    'packages/pkg/style.css': '.package {}',
    'src/pkg/style.css': '.local {}', 'src/local.css': '.local {}',
    'a.ts': "import 'pkg/style.css'\nimport 'local.css'"
  })
  assert.equal(await definition('a.ts', 'pkg/style.css', 'style'), 'unknown')
  assert.equal(await definition('a.ts', 'local.css', 'local'), 'src/local.css:1')
})

for (const suffix of ['url', 'raw', 'inline']) test('a stylesheet imported with ' + suffix + ' is not a CSS module object', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"paths":{"@/*":["./*"]}}}',
    'a.ts': "import value from '@/card.module.css?" + suffix + "'\nvalue.card",
    'card.module.css': '.card {}',
    'types.d.ts': "declare module '*?" + suffix + "' { const value: string; export default value }"
  })
  assert.equal(await definition('a.ts', 'value.card', 'card'), 'unknown')
  assert.equal(await definition('a.ts', 'card.module.css', 'module'), 'card.module.css:1')
})

test('an excluded file does not use a nearby config for assets', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"include":["src"],"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
    'demo/a.ts': "import '@/logo.svg'",
    'src/logo.svg': '<svg/>'
  })
  assert.equal(await definition('demo/a.ts', '@/logo.svg', 'logo'), 'unknown')
})

test('an unread extended config leaves asset resolution uncertain', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"extends":"./missing","compilerOptions":{"baseUrl":"./src"}}',
    'a.ts': "import 'logo.svg'",
    'src/logo.svg': '<svg/>'
  })
  assert.equal(await definition('a.ts', 'logo.svg', 'logo'), 'unknown')
})

test('asset aliases come from the project at the end of a chain of references', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"files":[],"references":[{"path":"./app/solution.json"}],"compilerOptions":{"paths":{"@/*":["./wrong/*"]}}}',
    'app/solution.json': '{"files":[],"references":[{"path":"./client.json"},{"path":"../tsconfig.json"}]}',
    'app/client.json': '{"files":["a.ts"],"compilerOptions":{"paths":{"@/*":["../right/*"]}}}',
    'app/a.ts': "import '@/logo.svg'",
    'wrong/logo.svg': '<svg/>', 'right/logo.svg': '<svg/>'
  })
  assert.equal(await definition('app/a.ts', '@/logo.svg', 'logo'), 'right/logo.svg:1')
})

test('a suffixed asset uses its literal alias first, then the alias without the suffix', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"paths":{"@/*":["./broad/*"],"@/logo.svg":["./actual/logo.svg"],"@/other.svg?url":["./actual/other.svg"]}}}',
    'a.ts': "import '@/logo.svg?url'\nimport '@/other.svg?url'",
    'broad/logo.svg?url': '<svg/>', 'broad/other.svg': '<svg/>',
    'actual/logo.svg': '<svg/>', 'actual/other.svg': '<svg/>'
  })
  assert.equal(await definition('a.ts', 'logo.svg', 'logo'), 'actual/logo.svg:1')
  assert.equal(await definition('a.ts', 'other.svg', 'other'), 'actual/other.svg:1')
})

test('a relative import keeps its literal backslash', async () => {
  const { definition } = engine({
    'a.ts': "import './icons\\\\small.svg'",
    'icons/small.svg': '<svg/>', 'icons\\small.svg': '<svg/>'
  })
  assert.equal(await definition('a.ts', 'small.svg', 'small'), 'icons\\small.svg:1')
})

for (const paths of [undefined, { 'icons/*': ['./*'] }]) test('another app’s dependency leaves the ' + (paths ? 'paths alias' : 'baseUrl file') + ' in use', async () => {
  const { definition } = engine({
    'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: './assets', paths } }),
    'other/package.json': '{"devDependencies":{"icons":"1"}}',
    'app/a.ts': "import 'icons/logo.svg'",
    'assets/logo.svg': '<svg/>', 'assets/icons/logo.svg': '<svg/>'
  })
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), paths ? 'assets/logo.svg:1' : 'assets/icons/logo.svg:1')
})

test('a package name without exports leaves the plain baseUrl file in use', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"baseUrl":"./assets"}}',
    'app/package.json': '{"name":"icons"}',
    'app/a.ts': "import 'icons/logo.svg'",
    'assets/icons/logo.svg': '<svg/>'
  })
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), 'assets/icons/logo.svg:1')
})

test('an unrelated workspace leaves the plain baseUrl file in use', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"baseUrl":"./assets"}}',
    'package.json': '{"workspaces":["packages/*"]}',
    'packages/icons/package.json': '{"name":"icons"}',
    'app/a.ts': "import 'icons/logo.svg'",
    'assets/icons/logo.svg': '<svg/>'
  })
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), 'assets/icons/logo.svg:1')
})

test('a paths target takes precedence over a declared dependency', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"paths":{"icons/*":["./assets/*"]}}}',
    'package.json': '{"workspaces":["packages/*"]}',
    'app/package.json': '{"dependencies":{"icons":"workspace:*"}}',
    'packages/icons/package.json': '{"name":"icons","exports":{"./logo.svg":"./logo.ts"}}',
    'packages/icons/logo.ts': 'export default "package"',
    'app/a.ts': "import 'icons/logo.svg'",
    'assets/logo.svg': '<svg/>'
  })
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), 'assets/logo.svg:1')
})

for (const owner of [1, 39]) test('a wide project graph stops at ' + (owner === 1 ? 'its owner' : 'the settings budget'), async () => {
  const references = Array.from({ length: 40 }, (_, i) => ({ path: './p' + i + '.json' }))
  const files = Object.fromEntries(references.map(({ path }, i) => [path.slice(2), JSON.stringify({
    files: [i === owner ? 'a.ts' : 'other.ts'], compilerOptions: { paths: { '@/*': ['./*'] } }
  })]))
  const { definition, finder } = engine({
    ...files, 'tsconfig.json': JSON.stringify({ files: [], references }),
    'a.ts': "import '@/logo.svg'", 'other.ts': '', 'logo.svg': '<svg/>'
  })
  const reads: string[] = []
  const read = finder.io.read
  finder.io.read = async (names: string[]) => {
    reads.push(...names.filter((name) => name.endsWith('.json')))
    return read(names)
  }
  await finder.open()
  finder.compile('a.ts')
  assert.equal(!!(await finder.assetProject('a.ts')), owner === 1)
  assert.deepEqual(reads, ['tsconfig.json', ...references.slice(0, owner === 1 ? 2 : 31).map(({ path }) => path.slice(2))])
  assert.equal(await definition('a.ts', 'logo.svg', 'logo'), owner === 1 ? 'logo.svg:1' : 'unknown')
})

test('a cycle with no owner visits each project once before returning unknown', async () => {
  const { definition, finder } = engine({
    'tsconfig.json': '{"files":[],"references":[{"path":"./a.json"},{"path":"./other.json"}]}',
    'a.json': '{"files":[],"references":[{"path":"./b.json"}]}',
    'b.json': '{"files":[],"references":[{"path":"./tsconfig.json"}]}',
    'other.json': '{"files":[]}',
    'a.ts': "import '@/logo.svg'", 'logo.svg': '<svg/>'
  })
  const reads: string[] = []
  const read = finder.io.read
  finder.io.read = async (names: string[]) => {
    reads.push(...names.filter((name) => name.endsWith('.json')))
    return read(names)
  }
  await finder.open()
  finder.compile('a.ts')
  assert.equal(await finder.assetProject('a.ts'), undefined)
  assert.deepEqual(reads, ['tsconfig.json', 'a.json', 'b.json', 'other.json'])
  assert.equal(await definition('a.ts', 'logo.svg', 'logo'), 'unknown')
})

test('baseUrl does not hide the nearest package’s own exports', async () => {
  const { definition } = engine({
    'app/package.json': '{"name":"icons","exports":{"./logo.svg":"./real/logo.svg"}}',
    'app/tsconfig.json': '{"compilerOptions":{"baseUrl":"./assets"}}',
    'app/a.ts': "import 'icons/logo.svg'",
    'app/assets/icons/logo.svg': '<svg/>', 'app/real/logo.svg': '<svg/>'
  })
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), 'unknown')
})

test('an asset alias keeps its TypeScript declaration', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"paths":{"@/*":["./icons/*"]}}}',
    'a.ts': "import logo from '@/logo.svg'",
    'icons/logo.svg': '<svg/>', 'icons/logo.svg.d.ts': 'declare const logo: string\nexport default logo'
  })
  assert.equal(await definition('a.ts', '@/logo.svg', 'logo'), 'icons/logo.svg.d.ts:1')
})

test('the asset settings budget does not limit ordinary definitions', async () => {
  const references = Array.from({ length: 16 }, (_, i) => ({ path: './targets/p' + i + '.json' }))
  const files: Record<string, string> = {
    'tsconfig.json': JSON.stringify({ files: [], references }),
    'app/a.ts': "import '@/value'\nimport '@/logo.svg'",
    'app/value.ts': 'export const value = 7', 'app/logo.svg': '<svg/>', 'other.ts': ''
  }
  for (let i = 0; i < references.length; i++) {
    files['targets/p' + i + '.json'] = JSON.stringify({ extends: './base' + i + '.json', files: [i === 15 ? '../app/a.ts' : '../other.ts'] })
    files['targets/base' + i + '.json'] = '{"compilerOptions":{"paths":{"@/*":["../app/*"]}}}'
  }
  const { definition } = engine(files)
  assert.equal(await definition('app/a.ts', '@/value', 'value'), 'app/value.ts:1')
  assert.equal(await definition('app/a.ts', '@/logo.svg', 'logo'), 'unknown')
})

test('ordinary definitions keep their original places', async () => {
  const { definition } = engine({
    'tsconfig.json': '{"compilerOptions":{"paths":{"@/*":["./*"]}}}',
    'a.ts': "import { value } from '@/value'\nimport './logo.svg'\nimport styles from './card.module.css'\nimport logo from '@/typed.svg'\nconst local = value\nconsume(local)\nstyles.card",
    'value.ts': '\nexport const value = 7',
    'logo.svg': '<svg/>', 'card.module.css': '\n.card {}',
    'typed.svg': '<svg/>', 'typed.svg.d.ts': 'declare const logo: string\nexport default logo'
  })
  for (const [text, word, want] of [
    ['@/value', 'value', 'value.ts:2'],
    ['./logo.svg', 'logo', 'logo.svg:1'],
    ['styles.card', 'card', 'card.module.css:2'],
    ['@/typed.svg', 'typed', 'typed.svg.d.ts:1'],
    ['consume(local)', 'local', 'a.ts:5']
  ]) assert.equal(await definition('a.ts', text, word), want)
})

test('a root package name does not hide an asset’s declaration', async () => {
  const { definition } = engine({
    'package.json': '{"name":"icons","exports":{"./logo.svg":"./package.svg"}}',
    'tsconfig.json': '{"compilerOptions":{"paths":{"icons/*":["./assets/*"]}}}',
    'a.ts': "import 'icons/logo.svg'",
    'assets/logo.svg': '<svg/>', 'package.svg': '<svg/>',
    'assets/logo.svg.d.ts': 'declare const logo: string\nexport default logo'
  })
  assert.equal(await definition('a.ts', 'logo.svg', 'logo'), 'assets/logo.svg.d.ts:1')
})

const ASSET_WORKSPACE = {
  'package.json': '{"workspaces":["packages/*"]}',
  'packages/colors/package.json': '{"name":"colors","exports":{".":"./index.ts","./logo.svg":"./index.ts"}}',
  'packages/colors/index.ts': 'export const red = 1',
  'tsconfig.json': '{"files":[],"references":[{"path":"./app/solution.json"}]}',
  'app/solution.json': '{"files":[],"references":[{"path":"./client.json"}]}',
  'app/client.json': '{"files":["a.ts"],"extends":"./shared.json"}',
  'app/shared.json': '{"compilerOptions":{"paths":{"colors/*":["./assets/*"]}}}',
  'app/assets/logo.svg': '<svg/>',
  'app/a.ts': "import { red } from 'colors'\nconsole.log(red)"
}

test('an ordinary workspace import reads only the files needed for its definition', async () => {
  const { definition, finder } = engine(ASSET_WORKSPACE)
  const reads: string[] = []
  const read = finder.io.read
  finder.io.read = async (paths: string[]) => {
    reads.push(...paths)
    return read(paths)
  }
  assert.equal(await definition('app/a.ts', "'colors'", 'colors'), 'packages/colors/index.ts:1')
  assert.deepEqual(reads, ['package.json', 'packages/colors/package.json', 'app/a.ts', 'tsconfig.json', 'app/solution.json', 'packages/colors/index.ts'])
})

test('an asset setting read failure keeps the package export definition', async () => {
  const { definition, finder, spot } = engine({ ...ASSET_WORKSPACE, 'app/a.ts': "import 'colors/logo.svg'" })
  const read = finder.io.read
  let failure: Error = new Error('config read failed')
  let attempted = false
  finder.io.read = async (paths: string[]) => {
    if (paths.includes('app/client.json')) {
      attempted = true
      throw failure
    }
    return read(paths)
  }
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), 'packages/colors/index.ts:1')
  assert.equal(attempted, true)
  failure = new Cancelled()
  await assert.rejects(finder.definition(spot('app/a.ts', 'logo.svg', 'logo')), (error) => error === failure)
})

test('an explicit asset with its own declaration does not replace a package export', async () => {
  const { definition } = engine({
    ...ASSET_WORKSPACE,
    'app/a.ts': "import 'colors/logo.svg'",
    'app/assets/logo.d.svg.ts': 'declare const logo: string\nexport default logo'
  })
  assert.equal(await definition('app/a.ts', 'logo.svg', 'logo'), 'packages/colors/index.ts:1')
})

test('a class of a CSS module leads to its rules, all of them, or nowhere', async () => {
  const sheet = [
    '/* .card { */ .card { color: red; background: url(a.card{) }', '.card:hover, .card b { color: blue }', '@media (width > 1px) { .list > .card { top: 0 } }',
    '.card-title, .a\\.card, .card\\:x { top: 0 }', '.x:not(.card) { top: 0 }', ':global(.card), :global(.free) { top: 0 }', '@layer a.card { .one { content: ".card {" } }', ''
  ].join('\n')
  const files = {
    'a.jsx': "import styles from './a.module.css'\nimport * as all from './b.module.scss'\nimport plain from './plain.css'\nconst one = [styles.card, styles['card-title'], styles.free, styles.none, styles.one]\nconst two = [all.item, all.wide, all.box, all['box-top'], all.late]\nconst f = (styles) => styles.inner\nconst p = plain.card\n",
    'a.module.css': `${sheet}.inner {}\n`, 'plain.css': '.card {}\n',
    'b.module.scss': '// .item {\n.item { .wide & { top: 0 } }\n@mixin m { top: 0 }\n.box { &-top { top: 0 } }\n.box-top { top: 0 }\n@at-root .late { top: 0 }\n',
    'c.jsx': "import a from './c.module.scss'\nimport b from './d.module.css'\nimport c from './e.module.less'\nimport d from './f.module.scss'\nconst x = [a.card, b.card, c.card, d.box__a]\n",
    'c.module.scss': '.card { top: 0 }\n.#{$name} { top: 0 }\n', 'd.module.css': ':global .card { top: 0 }\n', 'e.module.less': '.card() { top: 0 }\n', 'f.module.scss': '.box__a { top: 0 }\n.box { $self: &; #{$self}__a { top: 0 } }\n',
    'any.d.ts': "declare module '*.css' { const all: Record<string, string>; export default all }\n"
  }
  const { definition } = engine(files)
  for (const [path, text, word, want] of [
    ['a.jsx', 'styles.card', 'card', 'a.module.css:1,a.module.css:2,a.module.css:3'], ['a.jsx', "'card-title'", 'title', 'a.module.css:4'], ['a.jsx', 'styles.one', 'one', 'a.module.css:7'],
    ['a.jsx', 'all.item', 'item', 'b.module.scss:2'], ['a.jsx', 'all.wide', 'wide', 'b.module.scss:2'], ['a.jsx', 'all.box,', 'box', 'b.module.scss:4'], ['a.jsx', 'all.late', 'late', 'b.module.scss:6'],
    ['a.jsx', 'styles.free', 'free', 'unknown'], ['a.jsx', 'styles.none', 'none', 'unknown'], ['a.jsx', "'box-top'", 'top', 'unknown'],
    ['c.jsx', 'a.card', 'card', 'unknown'], ['c.jsx', 'b.card', 'card', 'unknown'], ['c.jsx', 'c.card', 'card', 'unknown'], ['c.jsx', 'd.box__a', 'box__a', 'unknown']
  ]) assert.equal(await definition(path, text, word), want, `${path} ${text}`)
  for (const [text, word] of [['=> styles.inner', 'inner'], ['plain.card', 'card']]) assert.ok(!/css:/.test(await definition('a.jsx', text, word)), text)
})

test('a stylesheet that cannot be read for certain gives no rule', async () => {
  const rule = '.card { top: 0 }\n'
  const sheets: [string, string, string][] = [
    ['css', '.a { content: "x\\\n.card { text }"; }\n', 'unknown'], ['css', `.a { content: "x\\\n.card { text }"; }\n${rule}`, '3'], ['css', '.a { content: "x\n.card { text }\n', 'unknown'],
    ['css', '.other { --data: { .card { color: red } }; }\n', 'unknown'], ['css', `@keyframes k { 50% { top: 0 } }\n@layer a { @media (width > 1px) { ${rule}} }\n.a\\{b { ${rule}}\n`, '2,4'],
    ['css', '.x:not(:is(:where(.card))) { top: 0 }\n', 'unknown'], ['css', `// it's */ no comment\n${rule}`, 'unknown'], ['css', `} ${rule}`, 'unknown'],
    ['scss', `@mixin unused { ${rule}}\n`, 'unknown'], ['scss', `${rule}@include wide { ${rule}}\n`, 'unknown'], ['scss', `@if $a { ${rule}}\n`, 'unknown'], ['scss', `%x { ${rule}}\n`, 'unknown'],
    ['scss', `// it's\n@mixin m { top: 0 }\n@media #{$wide} { ${rule}}\n.a { @include m { top: 0 } &:hover { ${rule}} }\n`, '3,5'], ['scss', `.a { content: "#{f(".card { }")}" }\n`, 'unknown'],
    ['less', `.unused() { ${rule}}\n`, 'unknown'], ['less', `.m(@a; @b) { ${rule}}\n`, 'unknown'], ['less', `.a when (@b) { ${rule}}\n`, 'unknown'], ['less', '.x:extend(.card all) { top: 0 }\n', 'unknown'], ['less', `@rules: { ${rule}}\n`, 'unknown'], ['less', `.m() { top: 0 }\n@media @phone { ${rule}}\n`, '2'],
    ['css', '.card {}\n'.repeat(200), Array.from({ length: 200 }, (_, i) => i + 1).join()], ['css', '.card {}\n'.repeat(201), 'unknown']
  ]
  for (const [kind, sheet, want] of sheets) {
    const { definition } = engine({ 'a.js': `import styles from './a.module.${kind}'\nstyles.card\n`, [`a.module.${kind}`]: sheet })
    assert.equal((await definition('a.js', 'styles.card', 'card')).replaceAll(`a.module.${kind}:`, ''), want, sheet.slice(0, 200))
  }
  const { finder, spot } = engine({ 'a.js': "import styles from './a.module.css'\nstyles.card\n", 'a.module.css': '.a {}\n.card { color: red }' })
  const last = (await finder.definition(spot('a.js', 'styles.card', 'card'))) as SymbolAnswer
  assert.deepEqual(last.state === 'found' && last.places, [{ path: 'a.module.css', line: 2, col: 2, name: 'card', text: '.card { color: red }' }])
})

test('a rule counts only when every bracket before it is closed', async () => {
  for (const [kind, sheet, want] of [
    ['css', '.card:is(.x, :is(.y)) { top: 0 }\n.a:has(> .card) { top: 0 }\n.card[data-x="("] { top: 0 }\n', '1,2,3'], ['less', '.m(@a; @b) { top: 0 }\n.card { .m(1; 2); }\n', '2'],
    ['css', '.card:is(.x { color: red }\n', 'unknown'], ['css', '.card[data-x { color: red }\n', 'unknown'], ['css', '.card:is([data-x) { color: red }\n', 'unknown'], ['css', '.card:is(.x)) { color: red }\n', 'unknown'],
    ['css', '.card:is(.x { color: red }\n.b) { top: 0 }\n', 'unknown'], ['css', '.card:not(.x { color: red }\n.b) { top: 0 }\n', 'unknown'], ['css', '.a { color: rgb(1; }\n.card { top: 0 }\n', 'unknown'],
    // Also in what is no class of the module.
    ['css', '.card:not([data-x]) { top: 0 }\n:global(.a[data-x]) .card { top: 0 }\n', '1,2'], ['scss', '.card:not(#{f([1])}) { top: 0 }\n', '1'],
    ['css', '.card:not([data-x) { color: red }\n', 'unknown'], ['css', '.card:global([data-x) { color: red }\n', 'unknown'], ['css', '.card:not(.x}) { color: red }\n', 'unknown'],
    ['css', '.card:not(") { color: red }\n', 'unknown'], ['scss', '.card:not(#{[}) { color: red }\n', 'unknown']
  ]) {
    const { definition } = engine({ 'a.js': `import styles from './a.module.${kind}'\nstyles.card\n`, [`a.module.${kind}`]: sheet })
    assert.equal((await definition('a.js', 'styles.card', 'card')).replaceAll(`a.module.${kind}:`, ''), want, sheet)
  }
})

test('an import leads to no file that could not be read or may be no text', async () => {
  const files: Record<string, string> = { 'a.js': "import './gone.css'\nimport './shot.ppm'\nimport './empty.css'\n", 'gone.css': '', 'shot.ppm': 'P6 1 1 255 abc', 'empty.css': '' }
  const { finder, definition } = engine(files)
  const { read } = finder.io
  finder.io.read = async (paths: string[]) => (await read(paths)).map((x: string, i: number) => (paths[i] === 'gone.css' ? undefined : x))
  assert.equal(await definition('a.js', './gone', 'gone'), 'unknown')
  assert.equal(await definition('a.js', './shot', 'shot'), 'unknown')
  assert.equal(await definition('a.js', './empty', 'empty'), 'empty.css:1')
})

test('an import leads to no link of git: its text is only a path', async () => {
  const { git } = await open({}, { 'a.js': "import './card.css'\nimport './real.css'\n", 'real.css': '.card {}\n' })
  await symlink('../outside.css', join(root, 'card.css'))
  await git('add', 'card.css')
  await git('commit', '-q', '-m', 'link')
  assert.deepEqual((await find('definition', 'a.js', 1, 'card')).answer, { state: 'unknown' })
  assert.deepEqual((await find('definition', 'a.js', 2, 'real')).places, ['real.css:1:1'])
})

test('two usages on a line are two', async () => {
  assert.deepEqual((await engine({ 'a.ts': 'export function f() {}\nf(); f()\n' }).usages(['a.ts', 'f() {', 'f'])).rows, ['a.ts:2', 'a.ts:2'])
})

test('a first search cancelled while it opens the commit leaves the next one whole', async () => {
  const { finder, definition } = engine({ 'package.json': '{}', 'a.ts': 'const a = 1\nexport const b = a\n' })
  let asks = 0
  finder.stopped = () => asks++ > 0
  await assert.rejects(definition('a.ts', '= a', 'a'), (e: unknown) => e instanceof Cancelled)
  finder.stopped = undefined
  assert.equal(await definition('a.ts', '= a', 'a'), 'a.ts:1')
})

test('installed declarations are counted once, however many searches read them', async () => {
  root = (await makeRepo()).root
  await mkdir(join(root, 'node_modules/kit'), { recursive: true })
  await writeFile(join(root, 'node_modules/kit/package.json'), '{ "name": "kit", "types": "index.d.ts" }')
  await writeFile(join(root, 'node_modules/kit/index.d.ts'), `export declare function make<T>(x: T): T\n${'// x\n'.repeat(250_000)}`)
  const files: Record<string, string> = { 'package.json': '{ "dependencies": { "kit": "1" } }', 'c.ts': 'export class C { go() {} }\n' }
  for (let i = 0; i < 12; i++) files[`u${i}.ts`] = "import { make } from 'kit'\nimport { C } from './c'\nmake(new C()).go()\n"
  const { definition } = engine(files, { disk: root })
  for (let i = 0; i < 12; i++) assert.equal(await definition(`u${i}.ts`, '.go', 'go'), 'c.ts:1', `search ${i + 1}`)
})

test('a search that goes on reads names as its own project does', async () => {
  const files: Record<string, string> = { 'a/tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }', 'b/tsconfig.json': '{}', 'b/x.ts': 'export const q = 1\nq\n', 'a/src/s.ts': 'export const seed = 1\n' }
  for (let i = 10; i < 40; i++) files[`a/src/u${i}.ts`] = "import { seed } from '@/s'\nseed\nseed\n"
  const { finder, spot, definition } = engine(files)
  const search = finder.usages(spot('a/src/s.ts', 'seed', 'seed'))
  let rows = 0
  const count = (b: SymbolRows) => (rows += b.rows.length)
  await take(search, count, { maxRows: 20 })
  assert.equal(await definition('b/x.ts', 'q = 1', 'q'), 'b/x.ts:1')
  assert.equal((await take(search, count, { maxRows: 999 })).unsure, 0)
  assert.equal(rows, 90)
})

test('a search paused on a commit that is let go starts over', async () => {
  const uses = Array.from({ length: 250 }, (_, i) => `export const n${i} = seed`)
  const repo = await open({}, { 'src/seed.ts': 'export const seed = 1\n', 'src/uses.ts': ["import { seed } from './seed'", ...uses].join('\n') })
  const paused = await find('usages', 'src/seed.ts', 1, 'seed')
  for (const n of ['one', 'two']) {
    await repo.git('commit', '-q', '--allow-empty', '-m', n)
    assert.deepEqual((await find('definition', 'src/seed.ts', 1, 'seed')).places, ['src/seed.ts:1:14'])
  }
  const resume = paused.answer.state === 'found' ? paused.answer.resume : undefined
  assert.deepEqual(await worker!.request('symbols.find', { id: 'rest', want: 'usages', where: { ref: 'feature~2' }, spot: { path: 'src/seed.ts', line: 1, col: 14, word: 'seed' }, resume }), { state: 'gone' })
})

/** Two searches at once, straight at the handler: the test host has no way to abort a request. */
async function handler(life: AbortSignal) {
  type Find = (input: object, context: object) => Promise<{ state: string; limit?: true; places?: { path: string; line: number }[]; signature?: string; cause?: string; name?: string }>
  let ask!: Find
  symbolRequests({ log() {}, settings: offSettings, storage: offSettings, panels: { post() {}, handle: (name: string, answer: Find) => name === 'symbols.find' && (ask = answer) } } as never, { tabWs: async () => ({ path: root }), tabText: async () => '' }, life)
  return (path: string, line: number, col: number, word: string, signal = life, want = 'definition', ref = 'feature') => ask({ id: path, want, where: { ref }, spot: { path, line, col, word } }, { panel: { id: 'p' }, signal })
}
/** The process the next search starts, once it was sent a message that `is` the one. */
const engineSent = (is: (m: { type: string; id?: number; value?: unknown }) => boolean) => new Promise<ChildProcess>((ok) => {
  // Told of before it is started: what it runs is known right after.
  subscribe('child_process', function made({ process: child }) {
    queueMicrotask(() => {
      if (!child.spawnargs?.some((a) => a.endsWith('symbols-process.mjs'))) return
      unsubscribe('child_process', made)
      const send = child.send!
      child.send = (m) => {
        const sent = send.call(child, m)
        if (is(m as Parameters<typeof is>[0])) ok(child)
        return sent
      }
    })
  })
})
test('the larger heap is for one process at a time, started when a search needs it, and not again where it ended one', async () => {
  const repo = await open({}, { 'package.json': '{ "dependencies": { "big": "1" } }', 'b.ts': "import { big } from 'big'\nexport const b = big({ y: 2 } as const).y\n" })
  await mkdir(join(root, 'node_modules/big'), { recursive: true })
  await writeFile(join(root, 'node_modules/big/package.json'), '{ "version": "1.0.0", "types": "i.d.ts" }')
  await writeFile(join(root, 'node_modules/big/i.d.ts'), `export declare function big<T>(x: T): T\n${'//'.padEnd(12e6)}\n`)
  const life = new AbortController()
  const search = await handler(life.signal)
  let free = 1e9
  const made: ChildProcess[] = []
  const add = ({ process: child }: { process: ChildProcess }) => {
    made.push(child)
    ;(child as unknown as { prependListener(name: string, f: (m: { what?: string; args?: number[] }) => void): void }).prependListener('message', (m) => { if (m.what === 'more') m.args = [free] })
  }
  subscribe('child_process', add as never)
  const engines = () => made.filter((c) => c.spawnargs?.some((a) => a.endsWith('symbols-process.mjs')))
  const heaps = () => engines().map((c) => (c.spawnargs.at(-1) === 'large' ? 'large' : 'first')).join()
  const type = (ref?: string) => search('b.ts', 2, 14, 'b', life.signal, 'type', ref)
  const definition = async () => (await search('b.ts', 2, 41, 'y')).places?.map((p) => p.line).join()
  const sha = async () => (await repo.git('rev-parse', 'feature')).trim()
  try {
    assert.equal((await type()).cause, 'limit') // little is free
    assert.equal(heaps(), 'first')
    free = 8e9
    assert.equal((await type()).signature, 'const b: 2')
    assert.equal(heaps(), 'first,large')
    assert.equal(await definition(), '2') // the hovers' one has nothing to do: it is given up
    assert.equal(heaps(), 'first,large,first,large')
    const large = engines()[3]
    const { send } = large
    const held: object[] = []
    large.send = (m) => (held.push(m as object), true)
    const busy = definition()
    while (!held.length) await new Promise((ok) => setTimeout(ok, 5))
    assert.equal((await type()).cause, 'limit') // that one is at work
    assert.equal(heaps(), 'first,large,first,large,first')
    large.send = send
    for (const m of held) send!.call(large, m)
    assert.equal(await busy, '2')
    // It ran out of memory: searches are answered as at first, also after many other commits and next to one that has the larger heap.
    const old = await sha()
    ;(large as unknown as { emit(...x: unknown[]): void }).emit('exit', 134, null)
    assert.equal((await type()).cause, 'limit')
    for (let i = 0; i < 5; i++) {
      await writeFile(join(root, 'n.ts'), `export const n = ${i}\n`)
      await repo.git('add', 'n.ts')
      await repo.git('commit', '-q', '-m', `n ${i}`)
      assert.equal((await search('n.ts', 1, 14, 'n')).state, 'found')
    }
    const before = heaps()
    assert.equal((await type(old)).cause, 'limit')
    assert.equal(heaps(), before)
    assert.equal((await type()).signature, 'const b: 2')
    assert.equal(heaps(), `${before},large`)
    assert.equal((await type(old)).cause, 'limit')
    assert.equal(heaps(), `${before},large`)
  } finally {
    unsubscribe('child_process', add as never)
    life.abort()
  }
})
test('a larger process that ends before its first word leaves the search to one with the first heap', async () => {
  await open()
  const life = new AbortController()
  const heaps: string[] = []
  // In place of the processes, so nothing is started or ended. The first heap asks for more, and else has its answer.
  const mocked = mock.method(childProcess, 'fork', (_file: string, [heap = 'first']: string[]) => {
    heaps.push(heap)
    const on: Record<string, (...x: unknown[]) => void> = {}
    let id: number | undefined
    return {
      unref() {},
      on: (event: string, fn: () => void) => { on[event] = fn },
      send: (m: { type: string; id: number; source: string }) => setTimeout(() => {
        if (heap === 'large') return on.exit(1, null)
        if (m.type === 'told') return on.message({ type: 'done', id, answer: { state: 'unknown', cause: 'limit' } })
        if (m.type !== 'find') return
        id = m.id
        on.message({ type: 'turn', id })
        on.message({ type: 'ask', id, n: 1, source: m.source, what: 'more', args: [8e9] })
      }, 0)
    }
  })
  syncBuiltinESMExports()
  try {
    const search = await handler(life.signal)
    for (let i = 0; i < 2; i++) {
      assert.deepEqual(await search('src/cart.ts', 6, 33, 'apply'), { state: 'unknown', cause: 'limit' })
      assert.deepEqual(heaps, ['first', 'large', 'first'])
    }
  } finally {
    life.abort()
    mocked.mock.restore()
    syncBuiltinESMExports()
  }
})

for (const hears of [true, false])
  test(`a search nobody asked for ends as cancelled when somebody asks${hears ? '' : ', also when the process has to end for it: then none starts by itself there again'}`, async () => {
    await open()
    const life = new AbortController()
    let started!: () => void
    const running = new Promise<void>((ok) => { started = ok })
    let forks = 0
    // In place of the process, so the order is certain: it is on the first search until it hears that somebody asked, or for good.
    const mocked = mock.method(childProcess, 'fork', () => {
      forks++
      const on: Record<string, (x: unknown) => void> = {}
      let first = false
      return {
        unref() {},
        on: (event: string, fn: () => void) => { on[event] = fn },
        send: (m: { type: string; id: number }) => setTimeout(() => {
          const answer = (id: number, state: string) => on.message({ type: 'done', id, answer: { state } })
          if (m.type === 'cancel') return hears && (answer(m.id, 'cancelled'), first = false)
          if (m.id === 1) (on.message({ type: 'turn', id: 1 }), started())
          else if (!first) (on.message({ type: 'turn', id: m.id }), answer(m.id, 'found'))
          first ||= m.id === 1
        }, 0)
      }
    })
    syncBuiltinESMExports()
    try {
      const on: Record<string, (input: object, context: object) => Promise<unknown>> = {}
      symbolRequests({ log() {}, settings: offSettings, storage: offSettings, panels: { post() {}, handle: (name: string, answer: (typeof on)[string]) => { on[name] = answer } } } as never, { tabWs: async () => ({ path: root }), tabText: async () => '' }, life.signal)
      const context = { panel: { id: 'p' }, signal: life.signal }
      const find = (quiet?: true) => on['symbols.find']({ id: 'x', want: 'usages', where: { ref: 'feature' }, spot: { path: 'src/tax.ts', line: 2, col: 17, word: 'taxFor' }, ...(quiet ? { quiet } : {}) }, context)
      const quiet = find(true)
      await running
      assert.deepEqual(await find(), { state: 'found' })
      assert.deepEqual(await quiet, { state: 'cancelled' })
      assert.deepEqual(await find(true), { state: hears ? 'found' : 'gone' })
      const side = { ref: 'feature', path: 'src/tax.ts' }
      if (!hears) assert.deepEqual(await on['symbols.changed']({ was: side, now: side }, context), { changes: null })
      assert.deepEqual(await find(), { state: 'found' }, 'one that is asked for still runs')
      assert.equal(forks, hears ? 1 : 2)
    } finally {
      life.abort()
      mocked.mock.restore()
      syncBuiltinESMExports()
    }
  })

/** The system refuses the next process with this error number; Node does the rest. */
const refuseNext = (errno: number) => subscribe('child_process', function made({ process: child }) {
  unsubscribe('child_process', made)
  ;(child as unknown as { _handle: { spawn(): number } })._handle.spawn = () => -errno
})
// An abort is how V8 ends a process whose thread needs more memory than Node leaves it at its limit. Without a free file
// descriptor (24, EMFILE) Node returns a process that never started; without memory (12, ENOMEM) it throws.
for (const [how, errno] of [['cancelled'], ['aborted'], ['aborted with no file descriptor for the next process', 24], ['aborted with no memory for the next process', 12]] as [string, number?][])
  hostedTest(`a search the thread cannot end, ${how}, ends alone, and the others go on`, async () => {
    // TypeScript makes a pattern of a config a regular expression: this one takes minutes.
    const slow = `${'b'.repeat(60)}/x.ts`
    await open({}, { ...FILES, [slow]: 'export const a = 1\n', 'tsconfig.json': JSON.stringify({ include: [`**/${'*b'.repeat(12)}*z/x.ts`] }), 'src/tsconfig.json': FILES['tsconfig.json'].replace('./src/', './') })
    const life = new AbortController()
    const search = await handler(life.signal)
    // The thread is lost once it is told what the config says: nothing is read after that.
    const lost = engineSent((m) => Array.isArray(m.value) && m.value.some((text) => String(text).includes('*b*b')))
    const queued = engineSent((m) => m.type === 'find' && m.id === 2)
    try {
      const stop = new AbortController()
      const stuck = search(slow, 1, 14, 'a', stop.signal)
      const engine = await Promise.race([lost, stuck.then(() => assert.fail('it ended before it was lost'))])
      const waiting = search('src/cart.ts', 6, 33, 'apply')
      await queued
      if (errno) refuseNext(errno)
      if (how === 'cancelled') stop.abort()
      else engine.kill('SIGABRT')
      assert.deepEqual(await stuck, { state: 'unknown', limit: true, stopped: true, cause: 'limit' })
      if (errno) assert.deepEqual(await waiting, { state: 'unknown', limit: true, stopped: true, cause: 'limit' })
      const { places } = await (errno ? search('src/cart.ts', 6, 33, 'apply') : waiting)
      assert.deepEqual(places?.map((p) => `${p.path}:${p.line}`), ['src/theme.ts:2'])
    } finally {
      life.abort()
    }
  })

test('a process that ends before it says anything is no limit, also when its channel fails first', async () => {
  await open()
  const life = new AbortController()
  const search = await handler(life.signal)
  try {
    subscribe('child_process', function made({ process: child }) {
      queueMicrotask(() => {
        if (!child.spawnargs?.some((a) => a.endsWith('symbols-process.mjs'))) return
        unsubscribe('child_process', made)
        const ended = child as unknown as { emit(event: string, ...told: unknown[]): void }
        ended.emit('error', new Error('channel closed'))
        ended.emit('exit', 3, null)
      })
    })
    await assert.rejects(search('src/cart.ts', 6, 33, 'apply'), /symbols process ended: 3/)
  } finally {
    life.abort()
  }
})

hostedTest('a search that takes all the memory ends alone', async () => {
  const huge = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`huge/h${i}.ts`, `export const n = 1\n${'n;'.repeat(700_000)}`]))
  await open({}, { ...FILES, ...huge, 'huge/all.ts': `${Object.keys(huge).map((_, i) => `import './h${i}'\n`).join('')}export const a = { n: 1 }.n\n` })
  const life = new AbortController()
  const search = await handler(life.signal)
  try {
    const [first, waiting] = await Promise.all([search('huge/all.ts', 9, 27, 'n'), search('src/cart.ts', 6, 33, 'apply')])
    assert.ok(first.state === 'unknown')
    assert.equal(first.limit, true)
    assert.equal(first.cause, 'limit')
    assert.deepEqual(waiting.places?.map((p) => `${p.path}:${p.line}`), ['src/theme.ts:2'])
  } finally {
    life.abort()
  }
})

test('a type something missing decides is not told as sure, and one the code states is', async () => {
  const files = { 'package.json': '{ "dependencies": { "k": "1" } }', 't.ts': 'export interface Foo { id: number }\n' }
  const type = async (code: string, at: string, word: string) => {
    const path = code.includes('</') ? 'm.tsx' : 'm.ts'
    const { finder, spot } = engine({ ...files, [path]: `${code}\nexport {}\n` }, { types: true })
    const a = (await finder.type(spot(path, at, word))) as SymbolAnswer
    return sure(a)
  }
  for (const [code, at, word, want] of [
    // A package that is not installed: named by an import, or only by the globals it would declare.
    ["import { k } from 'k'\nconst v = k(1)", 'v =', 'v', 'unknown'],
    ['const v = process.cwd()', 'v =', 'v', 'unknown'],
    ['const v = { a: process, b: 1 }', 'v =', 'v', 'unknown'],
    ["$('a').each((i, el) => el.id)", 'el)', 'el', 'unknown'],
    ['let t: NodeJS.Timeout\nconst v = t.ref', 'v =', 'v', 'unknown'],
    ['declare function g(a: string): 1\ndeclare function g(a: number): 2\nconst v = g(gone)', 'v =', 'v', 'unknown'],
    // TypeScript says `any` here for the missing type and for whatever stands in for it.
    ["import type { K } from 'k'\ndeclare const t: K\nfor (const v of t.items) v", 'v of', 'v', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\nconst [v] = t.items", '[v]', 'v', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\nconst v = [...t.items]", 'v =', 'v', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\nconst v = new Set(t.items)", 'v =', 'v', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\nconst v = t.a + t.b", 'v =', 'v', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\nconst v = t.a + 1", 'v =', 'v', 'unknown'],
    ['const v = process.pid + 1', 'v =', 'v', 'unknown'],
    ['for (const v of process.argv) v', 'v of', 'v', 'unknown'],
    ["import type { K } from 'k'\ndeclare namespace JSX { interface Element {} interface ElementChildrenAttribute { children: {} } }\ndeclare function Form(p: { children: (m: K) => any }): JSX.Element\nconst x = <Form>{({ v }) => v}</Form>", '{ v }', 'v', 'unknown'],
    // Nor is a type TypeScript took from what is expected of the call; one the missing type has no part in is.
    ["import type { K } from 'k'\ndeclare const t: K\ndeclare function keep<T extends string>(x: readonly T[]): T[]\ndeclare function want(x: readonly ('a' | 'b')[]): void\nwant(keep(t.xs))", 'keep(t', 'keep', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\ndeclare class Box<T extends string> { constructor(x: readonly T[]); x: T }\nconst b: Box<'a' | 'b'> = new Box(t.xs)", 'Box(t', 'Box', 'unknown'],
    ["import type { K } from 'k'\ndeclare const t: K\ndeclare function log<T>(x: T, more: unknown): T\nlog(1, t.a)", 'log(1', 'log', 'function log<1>(x: 1, more: unknown): 1'],
    // So a written `any` is not told either while Node's types may be missing.
    ["const v = JSON.parse('1')", 'v =', 'v', 'unknown'],
    // What is written is its type.
    ["import type { K } from 'k'\nconst v = (x: K) => 1", 'v =', 'v', 'const v: (x: K) => number'],
    ["import type { Foo } from './t'\nconst v = (x: Foo) => x.id", 'x.id', 'id', '(property) Foo.id: number'],
    // Names TypeScript itself has another meaning for, or none it says: what Node's types, a bundler's or an unread package would add.
    ['const v = setTimeout(() => {}, 1)', 'v =', 'v', 'unknown'],
    ["const v = require('fs')", 'v =', 'v', 'unknown'],
    ['const v = module.id', 'v =', 'v', 'unknown'],
    ['const v = globalThis.process', 'v =', 'v', 'unknown'],
    ['const v = import.meta.env', 'v =', 'v', 'unknown'],
    ['const v = { a: window.dataLayer }', 'v =', 'v', 'unknown'],
    ["import 'k/more'\nconst v = [1].sum()", 'v =', 'v', 'unknown'],
    ['const v = () => [1].sum()', 'v =', 'v', 'unknown'],
    ['const v = document.title', 'v =', 'v', 'const v: string']
  ]) assert.equal(await type(code, at, word), want, code)
})

test('why a type or a definition is not known is said only where that is certain', async () => {
  const above = await mkdtemp(join(tmpdir(), 'verdict-why-'))
  const disk = join(above, 'repo')
  const put = async (path: string, text: string) => (await mkdir(dirname(join(disk, path)), { recursive: true }), writeFile(join(disk, path), text))
  const files = {
    'package.json': '{ "dependencies": { "toast-kit": "^2.0.0", "plain-js": "1", "big-kit": "1" }, "devDependencies": { "@types/node": "20" } }',
    'app/package.json': '{ "dependencies": { "toast-kit": "^2.0.0" } }',
    'save.ts': [
      "import { useToast } from 'toast-kit'", "import { plain } from 'plain-js'", "import { gone } from './not-there'", "import { other } from 'not-asked-for'", "import { join } from 'node:path'", "import { big } from 'big-kit'",
      'const { showToast } = useToast()', 'const a = plain()', 'const b = gone()', 'const c = other()', 'const d = join()', 'const e = nowhere()', 'const f = (x: any) => x.y', 'const g = [useToast(), gone()]', 'showToast.later()', 'const h = big', 'const i = [big, gone()]', 'export {}'
    ].join('\n')
  }
  const why = async (at: string, word: string, path = 'save.ts') => {
    const { finder, spot } = engine({ ...files, 'web/save.ts': files['save.ts'] }, { types: true, disk })
    const a = (await finder.type(spot(path, at, word))) as SymbolAnswer
    return a.state === 'unknown' || (a.state === 'type' && a.unsure) ? a.cause : a.state
  }
  try {
    await put('node_modules/plain-js/package.json', '{ "version": "1.0.0" }') // there, and has no types
    await put('node_modules/big-kit/package.json', '{ "version": "1.0.0", "types": "i.d.ts" }')
    await put('node_modules/big-kit/i.d.ts', `export declare const big: 1\n${'//'.padEnd(45_000_000)}\n`)
    for (const [at, word, want] of [
      ['{ showToast }', 'showToast', 'packages'], ['= useToast', 'useToast', 'packages'], ['d = ', 'd', 'packages'], ['h = ', 'h', 'limit'],
      // Installed without types, no file, no package of the project, a global nothing declares: something else than an install is missing.
      ['a = ', 'a', undefined], ['b = ', 'b', undefined], ['c = ', 'c', undefined], ['e = ', 'e', undefined],
      // Installing, or more room, would still leave the other half open.
      ['g = ', 'g', undefined], ['i = ', 'i', undefined]
    ] as const) assert.equal(await why(at, word), want, at)
    // It may be there: by Yarn's own loader, also in a folder of the repository; above the checkout; for another app; in another version.
    for (const path of ['.pnp.cjs', '.pnp.js', 'web/.pnp.cjs', '../node_modules/toast-kit/package.json', 'web/node_modules/toast-kit/package.json', 'app/node_modules/toast-kit/package.json', 'node_modules/toast-kit/package.json']) {
      await put(path, '{ "version": "1.0.0" }')
      assert.equal(await why('{ showToast }', 'showToast', 'web/save.ts'), undefined, path)
      await rm(join(disk, path.replace('/package.json', '')), { recursive: true })
    }
    assert.equal(await why('{ showToast }', 'showToast', 'web/save.ts'), 'packages')
    const { finder, spot } = engine(files)
    assert.deepEqual(await finder.definition(spot('save.ts', '.later', 'later')), { state: 'unknown', cause: 'packages' })
    assert.deepEqual(await finder.definition(spot('save.ts', 'x.y', 'y')), { state: 'unknown' })
  } finally {
    await rm(above, { recursive: true, force: true })
  }
})

test('what is installed as resolutions, overrides or a dependency next to a peer range ask is read', async () => {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-asked-'))
  try {
    await mkdir(join(disk, 'node_modules/kit'), { recursive: true })
    await writeFile(join(disk, 'node_modules/kit/i.d.ts'), 'export declare const kit: 1\n')
    const type = async (version: string, manifest: object, more: Record<string, string> = {}) => {
      await writeFile(join(disk, 'node_modules/kit/package.json'), JSON.stringify({ version, types: 'i.d.ts' }))
      const { finder, spot } = engine({ 'package.json': JSON.stringify(manifest), 'a.ts': "import { kit } from 'kit'\nconst v = kit\n", ...more }, { types: true, disk })
      const a = (await finder.type(spot('a.ts', 'v = ', 'v'))) as SymbolAnswer
      return sure(a)
    }
    const dependencies = { kit: '^2' }
    for (const more of [{ resolutions: { kit: '1.0.0' } }, { resolutions: { 'x/kit': '1.0.0' } }, { overrides: { kit: '1.0.0' } }, { overrides: { x: { kit: '1.0.0' } } }, { pnpm: { overrides: { 'x>kit@^2': '1.0.0' } } }])
      assert.equal(await type('1.0.0', { dependencies, ...more }), 'const v: 1', JSON.stringify(more))
    assert.equal(await type('1.0.0', { dependencies }, { 'pnpm-workspace.yaml': "packages:\n  - a\noverrides:\n  'kit': 1.0.0\n" }), 'const v: 1')
    assert.equal(await type('2.0.0', { devDependencies: dependencies, peerDependencies: { kit: '^1' } }), 'const v: 1')
    assert.equal(await type('abc', { dependencies }), 'const v: 1')
    // No version is said: what is installed counts.
    for (const kit of ['npm:kit-fork@3.0.0', '$kit', 'workspace:*']) assert.equal(await type('1.0.0', { dependencies, overrides: { kit } }), 'const v: 1', kit)
    // The override was raised as well, and nothing is installed since; or it is for another package.
    for (const more of [{ overrides: { kit: '2.0.0' } }, { overrides: { kit: { '.': '2.0.0', x: '1.0.0' } } }, { resolutions: { '@a/kit': '1.0.0' } }, { overrides: { kit: { x: '1.0.0' } } }])
      assert.equal(await type('1.0.0', { dependencies, ...more }), 'unknown', JSON.stringify(more))
    assert.equal(await type('1.0.0', { dependencies }, { 'pnpm-workspace.yaml': "overrides:\n  kit: '2.0.0' # raised\n" }), 'unknown')
    for (const at of ['@a/x/kit', '**/kit']) assert.equal(await type('1.0.0', { dependencies, resolutions: { [at]: '1.0.0' } }), 'const v: 1', at)
    // Another version than asked for, by nothing that says so.
    assert.equal(await type('1.0.0', { dependencies, resolutions: { 'kit-more': '1.0.0' } }), 'unknown')
    // An install that ends while the first look loads is one after it.
    const { finder, spot } = engine({ 'package.json': JSON.stringify({ dependencies }), 'a.ts': 'const v = 1\n' }, { types: true, disk })
    const { grep } = finder.io
    Object.assign(finder.io, { grep: async (...at: unknown[]) => (await writeFile(join(disk, 'node_modules/.package-lock.json'), '{}'), grep(...at)) })
    await finder.type(spot('a.ts', 'v = ', 'v'))
    assert.notEqual(finder.stamp, finder.installed())
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})

test('a package installed while the search process runs is read by the next hover', async () => {
  await open()
  const type = async () => (await find('type', 'src/cart.ts', 11, 'post')).answer
  assert.deepEqual(await type(), { state: 'type', signature: 'import post', docs: '', unsure: true, cause: 'packages', passing: true })
  await mkdir(join(root, 'node_modules/ledger-kit'), { recursive: true })
  await writeFile(join(root, 'node_modules/ledger-kit/package.json'), '{ "version": "1.0.0", "types": "i.d.ts" }')
  await writeFile(join(root, 'node_modules/ledger-kit/i.d.ts'), 'export declare function post(sum: number): void\n')
  await writeFile(join(root, 'node_modules/.package-lock.json'), '{}')
  assert.equal((await type() as { signature?: string }).signature, '(alias) post(sum: number): void\nimport post')
})

/** `name` in a.ts, with packages that fill the first room for declarations from the start. */
async function crowded(use: (type: (name: string, options?: { larger?: boolean; more?: (free: number) => void; made?: (finder: Finder) => void }) => Promise<string | undefined>) => Promise<void>) {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-room-'))
  const kit = async (folder: string, text: string, megabytes: number) => {
    const at = join(disk, 'node_modules', folder)
    await mkdir(at, { recursive: true })
    await writeFile(join(at, 'package.json'), '{ "version": "1.0.0", "types": "i.d.ts" }')
    await writeFile(join(at, 'i.d.ts'), `${text}\n${'//'.padEnd(megabytes * 1e6)}\n`)
  }
  const files = {
    'package.json': '{ "dependencies": { "small": "1", "big": "1", "huge": "1", "absent": "1" }, "devDependencies": { "@types/tool": "1" } }',
    'a.ts': "import { small } from 'small'\nimport { big } from 'big'\nimport { huge } from 'huge'\nimport { absent } from 'absent'\nimport { gone } from './gone'\nconst s = small\nconst b = big.x\nconst h = huge\nconst p = absent()\nconst g = gone()\nconst t = tool\nexport {}\n"
  }
  try {
    await kit('small', 'export declare const small: 1', 1)
    await kit('big', 'export declare const big: { x: 2 }', 12)
    await kit('huge', 'export declare const huge: 3', 46)
    await kit('@types/tool', 'declare const tool: 4', 12)
    await use(async (name, { larger, more, made } = {}) => {
      const { finder, spot } = engine(files, { types: true, disk, larger })
      Object.assign(finder.io, { more: async (free: number) => (more?.(free), false) })
      made?.(finder)
      const a = (await finder.type(spot('a.ts', `${name} = `, name))) as SymbolAnswer
      return a.state === 'type' && !a.unsure ? a.signature : a.state === 'type' || a.state === 'unknown' ? a.cause : a.state
    })
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
}

test('more room for declarations is asked for only where that is why a name is not known', () => crowded(async (type) => {
  for (const [name, first, asks, second] of [
    ['s', 'const s: 1', 0, 'const s: 1'], ['p', 'packages', 0, 'packages'], ['g', undefined, 0, undefined],
    ['b', 'limit', 1, 'const b: 2'], ['t', undefined, 1, 'const t: 4'], ['h', 'limit', 1, 'limit']
  ] as [string, string | undefined, number, string?][]) {
    let asked = 0
    assert.equal(await type(name, { more: () => asked++ }), first, name)
    assert.equal(asked, asks, name)
    assert.equal(await type(name, { larger: true }), second, name)
  }
}))

test('declarations that earlier names read are let go before more room is asked for', async () => {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-turns-'))
  try {
    for (const [folder, text] of [['one', 'export declare const one: 1'], ['two', 'export declare const two: 2'], ['@types/tool', 'declare const tool: 3']]) {
      const at = join(disk, 'node_modules', folder)
      await mkdir(at, { recursive: true })
      await writeFile(join(at, 'package.json'), '{ "version": "1.0.0", "types": "i.d.ts" }')
      await writeFile(join(at, 'i.d.ts'), `${text}\n${'//'.padEnd(8e6)}\n`)
    }
    const files = { 'a.ts': "import { one } from 'one'\nexport const a = one\n", 'b.ts': "import { two } from 'two'\nexport const b = two\n", 'c.ts': 'export const c = tool\n' }
    for (const [types, ...names] of [[[], 'a', 'b', 'a'], [['tool'], 'a', 'c']] as [string[], ...string[]][]) {
      const { finder, spot } = engine({ 'package.json': '{ "dependencies": { "one": "1", "two": "1", "@types/tool": "1" } }', 'tsconfig.json': JSON.stringify({ compilerOptions: { types } }), ...files }, { types: true, disk })
      let asked = 0
      Object.assign(finder.io, { more: async () => (asked++, false) })
      for (const name of names) {
        const a = (await finder.type(spot(`${name}.ts`, `${name} = `, name))) as SymbolAnswer
        assert.equal(a.state === 'type' && a.signature, `const ${name}: ${'abc'.indexOf(name) + 1}`, `${names} ${name} ${asked}`)
      }
      assert.equal(asked, 0)
    }
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})

test('the other commit is let go before the larger room is called full', () => crowded(async (type) => {
  let finder: Finder | undefined
  let other = 2e9 // from the first declaration on, as if it had come before
  const real = v8.getHeapStatistics
  const mocked = mock.method(v8, 'getHeapStatistics', () => ({ ...real(), used_heap_size: finder?.libTexts.size ? other : 0 }))
  syncBuiltinESMExports()
  try {
    assert.equal(await type('b', { larger: true, made: (f) => void ((finder = f).others = () => { other = 0 }) }), 'const b: 2')
    assert.equal(other, 0)
  } finally {
    mocked.mock.restore()
    syncBuiltinESMExports()
  }
}))

test('memory that programs hold does not count as free on a Mac, and none does when it cannot be told', () => crowded(async (type) => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' })
  let said: string | undefined = 'Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free: 10.\nPages active: 500.\nPages inactive: 400.\nPages speculative: 7.\nPages purgeable: 20.\nFile-backed pages: 300.\n'
  const mocked = mock.method(childProcess, 'execFileSync', () => { if (said === undefined) throw new Error('no vm_stat'); return said })
  syncBuiltinESMExports()
  try {
    const free: number[] = []
    await type('b', { more: (n) => free.push(n) })
    said = undefined
    await type('b', { more: (n) => free.push(n) })
    assert.deepEqual(free, [330 * 16384, 0])
  } finally {
    Object.defineProperty(process, 'platform', platform)
    mocked.mock.restore()
    syncBuiltinESMExports()
  }
}))

test('a type is not told where the project may have another one', async () => {
  const [timer, json, clone] = ['const v = setTimeout(() => {}, 1)', "const v = JSON.parse('1')", "import { k } from 'k'\nconst v = k"]
  const config = (options = {}) => JSON.stringify({ compilerOptions: { target: 'es2022', strict: true, ...options } })
  const manifest = (packages = {}, more = {}) => JSON.stringify({ devDependencies: { typescript: '5.9.3', ...packages }, ...more })
  const type = async (code: string, files: Record<string, string>, { installed, remote, path = 'm.ts' }: { installed?: Record<string, string>; remote?: boolean; path?: string } = {}) => {
    const disk = await mkdtemp(join(tmpdir(), 'verdict-types-'))
    try {
      for (const [at, text] of Object.entries(installed ?? {})) {
        await mkdir(dirname(join(disk, at)), { recursive: true })
        await writeFile(join(disk, at), text)
      }
      const { finder, spot } = engine({ [path]: `${code}\nexport {}\n`, 'tsconfig.json': config(), 'package.json': manifest(), ...files }, { types: true, remote, ...(installed ? { disk } : {}) })
      const a = (await finder.type(spot(path, code.includes('(v)') ? '(v)' : 'v =', 'v'))) as SymbolAnswer
      return sure(a).replace(/^.*?\bv: /, '')
    } finally {
      await rm(disk, { recursive: true, force: true })
    }
  }

  // Lit's way to name its elements, in a file this one imports or not. Without a clone only an imported one is read.
  const lit = { 'my-button.ts': "export class MyButton extends HTMLElement {}\ndeclare global { interface HTMLElementTagNameMap { 'my-button': MyButton } interface WindowEventMap { cart: CustomEvent<number> } }\n" }
  const [button, cart] = ["const v = document.createElement('my-button')", "addEventListener('cart', (v) => { v })"]
  for (const [code, want] of [
    [button, 'unknown'], [`import './my-button'\n${button}`, 'MyButton'], [cart, 'unknown'], [`import './my-button'\n${cart}`, 'CustomEvent<number>'],
    ["const v = document.createElement('div')", 'HTMLDivElement'], ["const v = document.querySelector('.foo-bar')", 'Element | null'], ["document.body.addEventListener('keydown', (v) => { v })", 'KeyboardEvent']
  ]) assert.equal(await type(code, lit, { remote: true }), want, code)
  assert.equal(await type(button, lit), 'MyButton')
  assert.equal(await type("const v = document.querySelector('sl-button')", { 'main.ts': "import 'shoelace'\n" }), 'unknown', 'of a library another file imports')

  // A package that changes the language's own types.
  const reset = { 'package.json': manifest({ '@total-typescript/ts-reset': '1' }) }
  const kit = { 'node_modules/@total-typescript/ts-reset/package.json': '{ "version": "1.0.0", "types": "i.d.ts" }', 'node_modules/@total-typescript/ts-reset/i.d.ts': 'export {}\ndeclare global { interface JSON { parse(text: string): "reset" } }\n' }
  const whole = { 'tsconfig.json': config({ types: [] }) } // no package of global types is missing: a written `any` is told
  assert.equal(await type(json, { ...whole, 'main.ts': "import 'dotenv/config'\n" }), 'any')
  assert.equal(await type('function f(v: any) { const w = (v) }', whole), 'any')
  assert.equal(await type(json, { ...reset, 'src/reset.ts': "import '@total-typescript/ts-reset'\n" }, { remote: true }), 'unknown')
  assert.equal(await type(json, { ...reset, 'src/reset.ts': "import '@total-typescript/ts-reset'\n" }, { installed: kit }), '"reset"')

  // A file that adds to a package which isn't there takes nothing from the rest.
  assert.equal(await type('const v = [1].length', { 'theme.d.ts': "import 'csstype'\ndeclare module 'csstype' { interface Properties { '--gap'?: string } }\n" }, { remote: true }), 'number')
  // As many declarations as a Node service with its packages takes.
  const many = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`node_modules/k/f${i}.d.ts`, `export interface F${i} { id: ${i} }\n`]))
  assert.equal(await type(clone, { 'package.json': manifest({ k: '1' }) }, { installed: { ...many, 'node_modules/k/package.json': '{ "version": "1.0.0", "types": "i.d.ts" }', 'node_modules/k/i.d.ts': `${Object.keys(many).map((_, i) => `import type { F${i} } from './f${i}'\n`).join('')}export declare const k: F899['id']\n` } }), '899')

  // Node's types where pnpm puts them: in the app alone. And a repository with more manifests than are read.
  const app = { 'package.json': '{}', 'apps/a/package.json': manifest({ '@types/node': '20' }), 'apps/a/tsconfig.json': config() }
  const node = { 'apps/a/node_modules/@types/node/package.json': '{ "version": "20.1.0", "types": "i.d.ts" }', 'apps/a/node_modules/@types/node/i.d.ts': 'declare namespace NodeJS { interface Timeout { ref(): this } }\ndeclare function setTimeout(run: () => void, ms?: number): NodeJS.Timeout\n' }
  assert.equal(await type(timer, app, { path: 'apps/a/m.ts', installed: node }), 'NodeJS.Timeout')
  assert.equal(await type(timer, { 'package.json': '{}', ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`p/${i}/package.json`, '{}'])) }, { remote: true }), 'unknown')

  // What is installed is of another version than the commit asks for; and the declarations its `module` alone leads to.
  const k = { 'node_modules/k/package.json': '{ "version": "1.2.0", "types": "old.d.ts", "exports": { "types": "./new.d.ts" } }', 'node_modules/k/old.d.ts': 'export declare const k: "old"\n', 'node_modules/k/new.d.ts': 'export declare const k: "new"\n' }
  for (const [range, module, want] of [['^1.0.0', 'nodenext', '"new"'], ['^2.0.0', 'nodenext', 'unknown'], ['catalog:', 'nodenext', '"new"'], ['^1.0.0', 'commonjs', '"old"']])
    assert.equal(await type(clone, { 'tsconfig.json': config({ module }), 'package.json': manifest({ k: range }, { type: 'module' }) }, { installed: k }), want, `${range} ${module}`)
  // The project's own `module` counts next to a config that is not here.
  assert.equal(await type(clone, { 'tsconfig.json': '{ "extends": "@tsconfig/gone/tsconfig.json", "compilerOptions": { "module": "commonjs" } }', 'package.json': manifest({ k: '^1.0.0' }) }, { installed: k }), '"old"')

  // A config that a tool writes and git ignores, in a workspace without installed packages.
  assert.equal(await type('const v = [1].find(Boolean)', { 'tsconfig.json': '{ "extends": "./.tool/tsconfig.json" }' }, { installed: { '.tool/tsconfig.json': '{ "compilerOptions": { "strict": false, "target": "es2022" } }' } }), 'number')

  // And the declarations it has there, as an Orca plugin has: also for a file that is imported for them alone.
  const typings = { '.tool/tsconfig.json': '{ "compilerOptions": { "strict": true, "target": "es2022", "typeRoots": ["."], "types": ["host"] } }', '.tool/host.d.ts': "declare module 'host' { export const v: 'host' }\n" }
  assert.equal(await type("import * as h from 'host'\nconst v = h.v", { 'tsconfig.json': '{ "extends": "./.tool/tsconfig.json" }', 'h.d.ts': "import 'host'\n" }, { installed: typings }), '"host"')

  // TypeScript before 5.5 does not narrow by this callback.
  for (const [version, want] of [['~5.4.5', 'unknown'], ['^4.9.0', 'unknown'], ['^5.0.0', 'number[]'], ['~5.6.2', 'number[]']])
    assert.equal(await type('const v = [1, undefined].filter((x) => x !== undefined)', { 'package.json': manifest({ typescript: version }) }), want, version)
})

test('a TypeScript of the checkout whose bytes are not published ones never runs', async () => {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-changed-'))
  try {
    const at = join(disk, 'node_modules/typescript')
    const ran = join(disk, 'ran')
    await mkdir(join(at, 'lib'), { recursive: true })
    await writeFile(join(at, 'package.json'), '{ "version": "5.9.3", "main": "lib/typescript.js" }')
    await writeFile(join(at, 'lib/typescript.js'), `require('node:fs').writeFileSync(${JSON.stringify(ran)}, '')\n`)
    const files = { 'm.ts': 'const v = [1]\nv.length\nexport {}\n', 'tsconfig.json': '{ "compilerOptions": { "target": "es2022", "strict": true } }', 'package.json': '{ "devDependencies": { "typescript": "~5.9.3" } }' }
    const { finder, spot } = engine(files, { types: true, disk })
    const told = (await finder.type(spot('m.ts', 'v =', 'v'))) as SymbolAnswer
    assert.equal(told.state === 'type' && told.signature, 'const v: number[]')
    assert.equal(await engine(files, { disk }).definition('m.ts', 'v.length', 'v'), 'm.ts:1')
    await assert.rejects(readFile(ran), /ENOENT/)
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})

test('a type is told under the settings of its project, or not as sure', async () => {
  const [find, item, caught, timer, body, step] = ['const v = [1].find(Boolean)', 'const a = [1]\nconst v = a[0]', 'try {} catch (v) { v }', 'const v = setTimeout(() => {}, 1)', 'const v = document.body', 'const v = [1].values().map(String).toArray()']
  const type = async (settings: object | undefined, code: string, more: Record<string, string> = {}, options = {}) => {
    const { finder, spot } = engine({ 'm.ts': `${code}\nexport {}\n`, ...(settings ? { 'tsconfig.json': JSON.stringify({ compilerOptions: { target: 'es2022', ...settings } }) } : {}), ...more }, { types: true, ...options })
    const a = (await finder.type(spot('m.ts', code === caught ? '(v)' : 'v =', 'v'))) as SymbolAnswer
    return sure(a).replace(/^\w+ v: /, '')
  }
  const typescript = (version: string) => ({ 'package.json': JSON.stringify({ devDependencies: { typescript: version } }) })
  const node = { 'package.json': '{ "devDependencies": { "@types/node": "20" } }' }
  const unread = { ...typescript('^6.0.3'), 'tsconfig.json': '{ "extends": "@tsconfig/node22/tsconfig.json" }' }
  for (const [settings, code, want, more] of [
    [{ strict: false }, find, 'number'],
    [{ strict: false, strictNullChecks: true }, find, 'number | undefined'],
    [{ strict: true }, item, 'number'],
    [{ strict: true, noUncheckedIndexedAccess: true }, item, 'number | undefined'],
    [{ strict: true }, caught, 'unknown'],
    [{ strict: true, useUnknownInCatchVariables: false }, caught, 'any'],
    // Not written: what the project's TypeScript takes for it. One that is not known tells only what is so either way.
    [{}, find, 'number', typescript('^5.9.3')],
    [{}, find, 'number | undefined', typescript('~6.0.2')],
    [{}, find, 'unknown'],
    [{}, item, 'number'],
    [undefined, find, 'unknown'],
    [undefined, item, 'number'],
    // What ES2025 brought: named, or what TypeScript 6 takes when no target is written. 5 takes ES5 then.
    [{ strict: true, target: 'es2025', lib: ['es2025'] }, step, 'string[]'],
    [{ strict: true, target: undefined }, step, 'string[]', typescript('~6.0.2')],
    [{ strict: true, target: 'es2024' }, step, 'unknown', typescript('~6.0.2')],
    // 5 takes a newer one with this `module`.
    [{ strict: true, target: undefined, module: 'nodenext' }, 'const v = [1].toSorted()', 'number[]', typescript('~5.9.3')],
    // Settings that cannot be read: only what is so with any of them.
    [undefined, "const v = 'a'.length", 'number', unread],
    [undefined, item, 'unknown', unread],
    [undefined, "const v = [1][0] ?? 'x'", 'unknown', unread], // a number when strict alone, which is neither of the two ways
    [undefined, find, 'unknown', unread],
    [undefined, body, 'unknown', unread],
    [undefined, timer, 'unknown', unread],
    // Nor what no year has yet, or only one that TypeScript 5 doesn't know.
    [undefined, 'const v = Temporal.Now.instant()', 'unknown', unread],
    [undefined, "const v = new Map<string, number>().getOrInsert('a', 1)", 'unknown', unread],
    [undefined, step, 'unknown', unread],
    [undefined, "const v = 'a'.isWellFormed()", 'boolean', unread],
    [{ strict: true, lib: ['es2099'] }, item, 'unknown'],
    // The DOM, where the project has it.
    [{ strict: true }, body, 'HTMLElement'],
    [{ strict: true, lib: ['es2022'] }, body, 'unknown'],
    [{ strict: true, types: [] }, timer, 'number'],
    [{ strict: true, types: [] }, timer, 'number', node],
    [{ strict: true }, timer, 'unknown', node],
    [{ strict: true, types: ['node'] }, body, 'HTMLElement', node],
    [{ strict: true, types: ['@cloudflare/workers-types'] }, body, 'unknown']
  ] as [object | undefined, string, string, Record<string, string>?][]) assert.equal(await type(settings, code, more), want, JSON.stringify([settings, code, more]))

  // Without React's types nothing says what a tag takes, also where the project adds one of its own, and what the attribute is given says nothing of it.
  const { finder, spot } = engine({ 'm.tsx': "import { useState } from 'react'\ndeclare const on: boolean\nexport const v = () => <input checked={on} />\n", 'tags.d.ts': 'declare namespace JSX { interface IntrinsicElements { "my-tag": {} } }\n', 'package.json': '{ "dependencies": { "react": "19" } }', 'tsconfig.json': '{ "compilerOptions": { "strict": true, "jsx": "react-jsx" } }' }, { types: true })
  assert.equal(sure((await finder.type(spot('m.tsx', 'checked=', 'checked'))) as SymbolAnswer), 'unknown')

  // A global that code of the project declares, not imported here.
  const global = { 'types.d.ts': 'interface Registry { a: 1 }\n', 'reg.ts': "export {}\ndeclare global { interface Registry { b: 2 } }\n" }
  assert.equal(await type({ strict: true }, 'const v = null! as Registry extends { b: infer B } ? B : 0', global), '2')

  // What is installed is read: the config it extends, and Node's types.
  const disk = await mkdtemp(join(tmpdir(), 'verdict-types-'))
  try {
    for (const [path, text] of Object.entries({
      '@tsconfig/loose/tsconfig.json': '{ "compilerOptions": { "strict": false, "target": "es2022" } }',
      '@types/node/package.json': '{ "name": "@types/node", "version": "20.0.0", "types": "index.d.ts" }',
      '@types/node/index.d.ts': 'declare namespace NodeJS { interface Timeout { ref(): this } }\ndeclare function setTimeout(run: () => void, ms?: number): NodeJS.Timeout\n'
    })) {
      await mkdir(dirname(join(disk, 'node_modules', path)), { recursive: true })
      await writeFile(join(disk, 'node_modules', path), text)
    }
    const extended = { ...node, 'tsconfig.json': '{ "extends": "@tsconfig/loose/tsconfig.json" }' }
    assert.equal(await type(undefined, find, extended, { disk }), 'number')
    assert.equal(await type(undefined, timer, extended, { disk }), 'NodeJS.Timeout')
    // One that is not there may leave Node's types out.
    assert.equal(await type(undefined, timer, { ...extended, 'tsconfig.json': '{ "extends": "@tsconfig/gone/tsconfig.json" }' }, { disk }), 'unknown')
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})
