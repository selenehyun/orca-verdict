import { assert, test } from 'orca/testing'
import ts from '../vendor/typescript/typescript.cjs'
import { changedPackages } from './changed-packages.mjs'
import type { ReviewFile } from './format'
import { droppedOnlyAt } from './gh-model'
import { Finder, take } from './symbols-thread.mjs'

const json = (x: object) => JSON.stringify(x, null, 2)
/** `side:line name what` of each package that changed. */
const of = (was: string, now: string) => changedPackages(ts, ['package.json', was], ['package.json', now]).map((x: { side: string; line: number; word: string; what: string }) => `${x.side}:${x.line} ${x.word} ${x.what}`)

test('a package in another version or no longer asked for is a change, at its line', () => {
  const was = json({ name: 'shop', dependencies: { 'date-kit': '^3.6.0', '@acme/ui': '1.0.0', old: '1' }, devDependencies: { tool: '1' }, scripts: { 'date-kit': 'a' } })
  assert.deepEqual(of(was, json({ name: 'shop', dependencies: { 'date-kit': '^4.0.0', '@acme/ui': '1.0.1', fresh: '1' }, devDependencies: { tool: '1' }, scripts: { 'date-kit': 'b' } })), ['new:4 date-kit version', 'new:5 @acme/ui version', 'old:6 old unlisted'])
  assert.deepEqual(of(was, was.replaceAll('  ', '\t')), [], 'another layout')
  assert.deepEqual(of(json({ dependencies: { a: '1' } }), json({ devDependencies: { a: '1' } })), [], 'another list with the same version')
  assert.deepEqual(of(json({ dependencies: { a: '1' } }), json({ devDependencies: { a: '2' } })), ['new:3 a version'])
  assert.deepEqual(of(json({ peerDependencies: { a: '1' }, devDependencies: { a: '1' } }), json({ peerDependencies: { a: '1' }, devDependencies: { a: '2' } })), ['new:6 a version'], 'each list by itself')
  assert.deepEqual(of(json({ peerDependencies: { a: '1' }, devDependencies: { a: '2' } }), json({ peerDependencies: { a: '2' }, devDependencies: { a: '2' } })), ['new:3 a version'], 'as the other list had it')
  assert.deepEqual(of(json({ peerDependencies: { a: '1' }, dependencies: { a: '2' } }), json({ peerDependencies: { a: '1' }, devDependencies: { a: '2' } })), [], 'one of two went to another list')
  assert.deepEqual(of(was, ''), ['old:4 date-kit unlisted', 'old:5 @acme/ui unlisted', 'old:6 old unlisted', 'old:9 tool unlisted'], 'the file is gone')
  assert.deepEqual(of(was, '{ "dependencies": {'), [], 'a file that cannot be read says nothing')
})

/** `path:line what is written` of each import found, and how many places could not be told. `lost`: files that can't be read. `last`: the review's. */
async function imports(files: Record<string, string>, path: string, word: string, { lost = [], last = [] }: { lost?: string[]; last?: string[] } = {}) {
  const finder = new Finder({
    more: async () => false, tree: async () => Object.keys(files), read: async (list: string[]) => list.map((p) => (lost.includes(p) ? undefined : files[p])),
    // Files with uncommitted lines come whatever their kind (`over` in symbols.ts).
    grep: async (names: string[]) => Object.keys(files).filter((p) => /\.([cm]?[jt]sx?|md)$/.test(p) && names.some((n) => files[p].includes(n)))
  })
  const rows: string[] = []
  const end = await take(finder.usages({ path, line: 1, col: 1, word }, last), (x: { rows: { path: string; line: number; name: string }[] }) => rows.push(...x.rows.map((r) => `${r.path}:${r.line} ${r.name}`)))
  return { rows: rows.sort(), unsure: end.unsure ?? 0, state: end.state }
}

test('an import of a package is one of it or of a path below it, in every form, and nothing that is only spelled so', async () => {
  const found = await imports({
    'package.json': json({ dependencies: { 'date-kit': '4' } }),
    'a.ts': ["import { format } from 'date-kit'", "import type { Day } from 'date-kit'", 'export * from "date-kit/parse"', "const late = () => import('date-kit')", "type T = import('date-kit').T", "import old = require('date-kit')", "import 'date-kit/style.css'"].join('\n'),
    'b.cjs': "const kit = require('date-kit')\n/** @type {import('date-kit').Day} */\nlet day",
    'c.ts': ["import x from 'date-kit-extra'", "import y from './date-kit'", "import z from '@acme/date-kit'", "// import a from 'date-kit'", "const text = 'date-kit'", 'const code = `import b from "date-kit"`', "load('date-kit')", "/** @type {import('date-kit').Day} */", "declare module 'date-kit' {}"].join('\n')
  }, 'package.json', 'date-kit')
  assert.deepEqual(found, { rows: ['a.ts:1 date-kit', 'a.ts:2 date-kit', 'a.ts:3 date-kit/parse', 'a.ts:4 date-kit', 'a.ts:5 date-kit', 'a.ts:6 date-kit', 'a.ts:7 date-kit/style.css', 'b.cjs:1 date-kit', 'b.cjs:2 date-kit'], unsure: 0, state: 'found' })
})

test('each file goes with the nearest package.json that names the package', async () => {
  const use = "import '@acme/kit'\n"
  const files = {
    'package.json': json({ workspaces: ['apps/*'], dependencies: { '@acme/kit': '1' } }), 'scripts/run.ts': use,
    'apps/web/package.json': json({ name: 'web', dependencies: { '@acme/kit': '2' } }), 'apps/web/src/main.ts': use,
    'apps/api/package.json': json({ name: 'api' }), 'apps/api/main.ts': use
  }
  assert.deepEqual((await imports(files, 'package.json', '@acme/kit')).rows, ['apps/api/main.ts:1 @acme/kit', 'scripts/run.ts:1 @acme/kit'])
  assert.deepEqual((await imports(files, 'apps/web/package.json', '@acme/kit')).rows, ['apps/web/src/main.ts:1 @acme/kit'])
  // Past the 300 package.json files that are read for every search.
  const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`a/${i}/package.json`, '{}']))
  assert.deepEqual((await imports({ ...many, ...files, 'package.json': '{}' }, 'apps/web/package.json', '@acme/kit')).rows, ['apps/web/src/main.ts:1 @acme/kit'])
})

test('what may be another module, or could not be read, is counted as one that could not be told', async () => {
  const manifest = { 'package.json': json({ dependencies: { events: '3', kit: '1' } }) }
  assert.deepEqual(await imports({ ...manifest, 'a.ts': "import 'events'\nimport 'events/'\n" }, 'package.json', 'events'), { rows: ['a.ts:2 events/'], unsure: 1, state: 'found' })
  assert.deepEqual(await imports({ 'package.json': json({ dependencies: { fs: '1' } }), 'a.ts': "import 'fs/promises'\nimport 'node:fs/promises'\nimport 'fs/'\nimport 'fs/other'\n" }, 'package.json', 'fs'), { rows: ['a.ts:3 fs/', 'a.ts:4 fs/other'], unsure: 1, state: 'found' })
  assert.deepEqual(await imports({ ...manifest, 'a.ts': `import 'kit'\n${'// pad pad pad\n'.repeat(110_000)}`, 'b.ts': "import 'kit'" }, 'package.json', 'kit'), { rows: ['b.ts:1 kit'], unsure: 1, state: 'found' })
})

test('a package that went to another package.json is gone only for the files that no other one names it for', async () => {
  const use = "import 'kit'\n"
  const files = { 'package.json': json({ name: 'shop' }), 'apps/web/package.json': json({ name: 'web' }), 'apps/web/a.ts': use, 'apps/api/package.json': json({ name: 'api' }), 'apps/api/b.ts': use }
  const named = (name: string) => json({ name, dependencies: { kit: '1' } })
  assert.deepEqual((await imports({ ...files, 'package.json': named('shop') }, 'apps/web/package.json', 'kit')).rows, [], 'the root has it now')
  assert.deepEqual((await imports({ ...files, 'apps/web/package.json': named('web') }, 'package.json', 'kit')).rows, ['apps/api/b.ts:1 kit'], 'one workspace has it now')
})

test('what cannot be read leaves the number too low and never too high', async () => {
  const use = "import 'kit'\n"
  const kit = json({ dependencies: { kit: '1' } })
  const files = { 'package.json': kit, 'a.ts': use, 'lib/package.json': kit, 'lib/b.ts': use }
  const one = { rows: ['a.ts:1 kit'], unsure: 1, state: 'found' }
  assert.deepEqual(await imports({ ...files, 'c.ts': use }, 'package.json', 'kit', { lost: ['c.ts'] }), one, 'a source')
  assert.deepEqual(await imports({ ...files, 'c.ts': `${use}const = \n` }, 'package.json', 'kit'), one, 'a source that does not parse')
  assert.deepEqual(await imports(files, 'package.json', 'kit', { lost: ['lib/package.json'] }), one, 'a package.json')
  assert.deepEqual(await imports({ ...files, 'lib/package.json': kit + ' '.repeat(1_500_000) }, 'package.json', 'kit'), one, 'one that is too large')
  assert.deepEqual(await imports({ ...files, 'lib/package.json': '{ "dependencies": {' }, 'package.json', 'kit'), one, 'one that does not parse')
})

test('an import has the whole name between its quotes, and none is certain by a require of the file itself', async () => {
  const manifest = { 'package.json': json({ dependencies: { kit: '1' } }) }
  assert.deepEqual(await imports({ ...manifest, 'a.ts': "import 'kit/a\\'b'\n" }, 'package.json', 'kit'), { rows: ["a.ts:1 kit/a\\'b"], unsure: 0, state: 'found' })
  assert.deepEqual(await imports({ ...manifest, 'a.js': "const load = (require) => require('kit')\nrequire('kit')\n" }, 'package.json', 'kit'), { rows: ['a.js:2 kit'], unsure: 1, state: 'found' })
  for (const own of ["const f = function require(x) { return require('kit') }", "const C = class require { static x = require('kit') }"]) {
    assert.deepEqual(await imports({ ...manifest, 'a.ts': `import 'kit'\n${own}\n` }, 'package.json', 'kit'), { rows: ['a.ts:1 kit'], unsure: 1, state: 'found' }, own)
  }
  assert.deepEqual((await imports({ ...manifest, 'a.js': "const o = { require() { return require('kit') } }\n" }, 'package.json', 'kit')).rows, ['a.js:1 kit'], 'a method is no name there')
})

test('a workspace that imports its own name does not use the package of that name', async () => {
  const files = { 'package.json': json({ dependencies: { kit: '1' } }), 'a.ts': "import 'kit'\n", 'lib/package.json': json({ name: 'kit' }), 'lib/b.ts': "import 'kit'\n" }
  assert.deepEqual(await imports(files, 'package.json', 'kit'), { rows: ['a.ts:1 kit'], unsure: 0, state: 'found' })
})

test("the review's own files don't take the room of the others, and only code is read", async () => {
  const files = { 'package.json': json({ dependencies: { kit: '1' } }), 'a.ts': "import 'kit'\n".repeat(200), 'z.ts': "import 'kit'\n" }
  const { rows } = await imports(files, 'package.json', 'kit', { last: ['a.ts'] })
  assert.deepEqual([rows.length, rows.at(-1)], [200, 'z.ts:1 kit'])
  assert.deepEqual(await imports({ 'package.json': files['package.json'], 'notes.md': files['z.ts'] }, 'package.json', 'kit'), { rows: [], unsure: 0, state: 'found' })
})

test('a removal is only told when no other package.json is in the review', () => {
  const github = { url: 'https://github.com/acme/shop/pull/1', owner: 'acme', repo: 'shop', number: 1, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) }
  const edit = (path: string, del: string, add?: string, more: Partial<ReviewFile> = {}): ReviewFile => ({ path, hunks: [{ header: '@@ -3,2 +3,2 @@', lines: [{ type: 'del', oldNo: 3, text: del }, ...(add ? [{ type: 'add' as const, newNo: 3, text: add }] : []), { type: 'ctx', oldNo: 4, newNo: 4, text: '    "kit": "1"' }] }], ...more })
  const root = edit('package.json', '    "kit": "1",')
  const added: ReviewFile = { path: 'web/package.json', hunks: [{ header: '@@ -0,0 +1,1 @@', lines: [{ type: 'add', newNo: 1, text: '{ "name": "web" }' }] }] }
  const told = (files: ReviewFile[], from: Partial<Parameters<typeof droppedOnlyAt>[0]> = { github }) => droppedOnlyAt({ files, ...from }, 'package.json')
  assert.equal(told([root, edit('web/a.ts', 'a', 'b')]), true, 'one package.json')
  assert.equal(told([root, added]), false, 'beside a new one')
  assert.equal(told([root, edit('web/package.json', '    "kit": "1",')]), false, 'two drop it')
  assert.equal(told([root, edit('web/package.json', '  "dependencies": {', '  "overrides": {')]), false, 'the group has another name')
  assert.equal(told([root, edit('web/package.json', '  "version": "1.0.0",', '  "version": "1.0.1",')]), false, 'any other edit')
  assert.equal(told([root, { path: 'web/package.json', hunks: [], note: 'missing' }]), false, 'without its lines')
  assert.equal(told([root, { path: 'apps/client/package.json', previousPath: 'apps/web/package.json', hunks: [], note: 'renamed' }]), false, 'a workspace folder is moved')
  assert.equal(told([root, { ...added, path: 'web/new.json', previousPath: 'web/package.json' }]), false, 'one has another name now')
  assert.equal(told([root, edit('web/package.json', '{}', undefined, { status: 'deleted' })]), false, 'one is deleted')
  assert.equal(told([{ ...root, previousPath: 'web/package.json' }]), false, 'it was moved itself')
  assert.equal(told([{ ...root, status: 'deleted' }]), false, 'it was deleted itself')
  assert.equal(told([root], { github: { ...github, filesCapped: 3000 } }), false, 'GitHub sent only some files')
  assert.equal(told([root], { repo: { base: 'main', head: 'feature', headSha: 'a'.repeat(40) } }), true)
  assert.equal(told([root], { repo: { base: 'main', head: 'feature', readAt: 'a'.repeat(40) } }), false, 'the review may have only some files')
})
