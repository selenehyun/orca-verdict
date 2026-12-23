// Definitions and usages by meaning: the real worker, its thread and TypeScript over a throwaway git repository. Every case
// here gives another answer when names are searched instead.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { REVIEW_EXT } from './build.mjs'
import { textTag } from './format'
import { applyHunks, symbolRequests } from './symbols'
import type { SymbolAnswer, SymbolRows, SymbolWhere } from './protocol'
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
  return repo
}
/** Asks about the `nth` place `word` is written on a line of the text the person sees. */
async function find(want: 'definition' | 'usages', path: string, line: number, word: string, o: { nth?: number; where?: Partial<SymbolWhere>; text?: string; loaded?: true } = {}) {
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

test('hunks that do not add up to a file give no text', () => {
  const add = (newNo: number) => [{ header: '@@ -1 +1 @@', lines: [{ type: 'ctx' as const, oldNo: 1, newNo, text: 'a' }, { type: 'add' as const, newNo: newNo + 1, text: 'x' }] }]
  assert.equal(applyHunks('a\nb', add(1)), 'a\nx\nb')
  assert.equal(applyHunks('a\nb', add(4)), undefined)
  assert.equal(applyHunks('z\nb', add(1)), undefined)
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
function engine(files: Record<string, string>, options: { disk?: string } = {}) {
  const paths = () => Object.keys(files)
  const finder = new Finder({
    tree: async () => paths(), read: async (list: string[]) => list.map((p) => files[p]),
    grep: async (names: string[], within?: string | string[]) => paths().filter((p) => /\.[cm]?[jt]sx?$/.test(p) && names.some((n) => files[p].includes(n)) && (!within || (Array.isArray(within) ? within.includes(p) : p.startsWith(`${within}/`))))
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

test('a class not read yet does not leave the wider type standing', async () => {
  const files = {
    'base.ts': 'export class Base { run() {} }\n', 'task.ts': "import { Base } from './base'\nexport class Task extends Base { run() {} }\n", 'index.ts': "export { Task } from './task'\n",
    'use.ts': "import { Base } from './base'\nimport { Task } from './index'\nexport function go(x: Base) {\n  if (x instanceof Task) x.run()\n}\n"
  }
  assert.equal(await engine(files).definition('use.ts', 'x.run', 'run'), 'task.ts:2')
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

test('a search the thread cannot end is ended for it, and the others go on', async () => {
  // TypeScript makes a pattern of a config a regular expression: this one takes minutes.
  const slow = `${'b'.repeat(60)}/x.ts`
  await open({}, { ...FILES, [slow]: 'export const a = 1\n', 'tsconfig.json': JSON.stringify({ include: [`**/${'*b'.repeat(12)}*z/x.ts`] }), 'src/tsconfig.json': FILES['tsconfig.json'].replace('./src/', './') })
  // The test host has no way to abort a request: the handler, with the few host calls it makes.
  type Find = (input: object, context: object) => Promise<{ state: string; places?: { path: string; line: number }[] }>
  let ask!: Find
  const life = new AbortController()
  symbolRequests({ log() {}, panels: { post() {}, handle: (name: string, answer: Find) => name === 'symbols.find' && (ask = answer) } } as never, { tabWs: async () => ({ path: root }), tabText: async () => '' }, life.signal)
  const search = (path: string, line: number, col: number, word: string, signal: AbortSignal) => ask({ id: path, want: 'definition', where: { ref: 'feature' }, spot: { path, line, col, word } }, { panel: { id: 'p' }, signal })
  try {
    const stop = new AbortController()
    const stuck = search(slow, 1, 14, 'a', stop.signal)
    await new Promise((ok) => setTimeout(ok, 1500))
    const waiting = search('src/cart.ts', 6, 33, 'apply', life.signal)
    stop.abort()
    assert.equal((await stuck).state, 'unknown')
    assert.deepEqual((await waiting).places?.map((p) => `${p.path}:${p.line}`), ['src/theme.ts:2'])
  } finally {
    life.abort()
  }
})
