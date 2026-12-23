// Definitions and usages by meaning: the real worker, its thread and TypeScript over a throwaway git repository. Every case
// here gives another answer when names are searched instead.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterEach, assert, mountWorker, test, type TestWorker } from 'orca/testing'
import { REVIEW_EXT } from './build.mjs'
import { textTag } from './format'
import { applyHunks } from './symbols'
import type { SymbolRows, SymbolWhere } from './protocol'
import { cliGone, makeRepo, usedVerdictHost } from './test-repo'
import { Cancelled, Finder } from './symbols-thread.mjs'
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
  assert.deepEqual((await find('definition', 'src/cart.ts', 5, 'apply', { loaded: true, where: { ref: 'main' } })).answer, { state: 'gone' })
})

test('usages leave out other symbols of that name, follow another export name, and start with the files under review', async () => {
  await open()
  assert.deepEqual((await find('usages', 'src/coupon.ts', 2, 'apply')).rows, ['src/cart.ts:5'])
  const { rows, answer } = await find('usages', 'src/tax.ts', 2, 'taxFor', { where: { files: ['src/deep/far.ts', 'src/cart.ts'] } })
  assert.deepEqual(rows, ['src/cart.ts:3', 'src/cart.ts:5', 'src/index.ts:1', 'src/deep/far.ts:1', 'src/deep/far.ts:2'])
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
