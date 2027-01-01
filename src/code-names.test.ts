// Which names a hover asks about, and what the engine alone says of those that are no plain declaration: no worker, no process.
import { assert, test } from 'orca/testing'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isKeyword, isUntold } from './code-names'
import type { SymbolAnswer } from './protocol'
import { Finder } from './symbols-thread.mjs'

/** The type; after it `?` and the reason where the box gives one below it, and `...` where the next rest asks again. */
async function type(files: Record<string, string>, text: string, word: string, path = 'm.ts', disk?: string, certainty = false) {
  const finder = new Finder({
    tree: async () => Object.keys(files), read: async (paths: string[]) => paths.map((p) => files[p]),
    grep: async (names: string[]) => Object.keys(files).filter((p) => names.some((n) => files[p].includes(n)))
  }, { types: true, disk })
  const lines = files[path].split('\n')
  const line = lines.findIndex((l) => l.includes(text))
  const a = (await finder.type({ path, line: line + 1, col: lines[line].indexOf(text) + text.indexOf(word) + 1, word })) as SymbolAnswer
  finder.dispose()
  return a.state === 'type' ? a.signature.replace(/\s+/g, ' ') + (a.cause ? ` ?${a.cause}` : '') + (a.passing ? ' ...' : '') + (certainty && a.unsure ? ' uncertain' : '') : a.state
}
const config = { 'tsconfig.json': '{ "compilerOptions": { "strict": true, "target": "es2022", "types": [] } }', 't.ts': 'export interface Foo { id: number }\n' }
/** Settings that take every package of global types. */
const open = { ...config, 'tsconfig.json': '{ "compilerOptions": { "strict": true, "target": "es2022", "jsx": "preserve", "types": ["*"] } }' }

test('what a library declares has a type in a file with imports, also with `any` in it and where the name is only a value or only a type', async () => {
  const files = { ...config, 'm.ts': "import type { Foo } from './t'\nconsole.log(JSON.parse('1'))\ninterface Held { part: Partial<Foo> }\ndeclare const all: Record<string, Held>\nObject.entries(all)\n" }
  assert.equal(await type(files, 'console.log', 'log'), '(method) Console.log(...data: any[]): void')
  assert.equal(await type(files, 'console.log', 'console'), 'var console: Console')
  assert.equal(await type(files, 'Partial<', 'Partial'), 'type Partial<T> = { [P in keyof T]?: T[P] | undefined; }')
  assert.equal(await type(files, 'Object.entries', 'entries'), '(method) ObjectConstructor.entries<Held>(o: { [s: string]: Held; } | ArrayLike<Held>): [string, Held][] (+1 overload)')
})

/** A checkout where these packages are installed: each with its version and its declarations, or none. */
async function installed(packages: Record<string, [version: string, types?: string]>, use: (disk: string) => Promise<void>) {
  const disk = await mkdtemp(join(tmpdir(), 'verdict-names-'))
  try {
    for (const [name, [version, types]] of Object.entries(packages)) {
      const at = join(disk, 'node_modules', name)
      await mkdir(at, { recursive: true })
      await writeFile(join(at, 'package.json'), JSON.stringify({ name, version, ...(types ? { types: 'i.d.ts' } : { main: 'i.js' }) }))
      await writeFile(join(at, types ? 'i.d.ts' : 'i.js'), types ?? '')
    }
    await use(disk)
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
}

test('only a type that comes from a missing package has the reason below it, and the exact one shows once that is installed', async () => {
  const files = { ...open, 'package.json': '{ "dependencies": { "k": "1", "react": "19" }, "devDependencies": { "@types/node": "24" } }', 'm.tsx': [
    "import { k } from 'k'", "import { useState } from 'react'", 'function tell(x: any) {}', 'function pass<T>(x: T): T { return x }', 'declare const free: any', 'tell(k)', 'pass(k.a)', 'free.one.two', 'k.lost', 'const gone = k.a', 'const sum = [gone]',
    'declare class Box { constructor(a: string); constructor(a: number, b?: string) }', 'new Box(k.a)', 'const cwd = process.cwd()', 'const Card = () => <b />', "console.log(k, 'x')", 'const n = parseInt(k.a)', ';[1].slice()', 'Math.random()', 'const part: Partial<Box> = {}', 'const more = k.a + 1', 'for (const row of k.a) {}', 'const Tag = () => <b title="x" />', 'const given = free + 1', ''
  ].join('\n') }
  const box = 'constructor Box(a: string): Box (+1 overload) ?packages ...'
  for (const [text, word, said] of [
    ['pass(k.a)', 'pass', 'function pass<any>(x: any): any ?packages ...'], ['k.lost', 'lost', 'any ?packages ...'], ['gone =', 'gone', 'const gone: any ?packages ...'], ['sum =', 'sum', 'const sum: any[] ?packages ...'],
    ['new Box', 'Box', box], ['new Box', 'new', box], ['cwd =', 'cwd', 'const cwd: any ?packages ...'], ['Card =', 'Card', 'const Card: () => any ?packages ...'],
    ['more =', 'more', 'const more: any ?packages ...'], ['row of', 'row', 'const row: any ?packages ...'], ['title=', 'title', '(property) title: string ?packages ...'],
    // What these say does not come from it.
    ['tell(k)', 'tell', 'function tell(x: any): void ...'], ['free.one.two', 'two', 'any ...'], ['given =', 'given', 'const given: any ...'], ['console.log', 'log', '(method) Console.log(...data: any[]): void ...'], ['console.log', 'console', 'var console: Console ...'],
    ['n = parseInt', 'n', 'const n: number ...'], ['parseInt(', 'parseInt', 'function parseInt(string: string, radix?: number): number ...'], ['[1].slice', 'slice', '(method) Array<number>.slice(start?: number, end?: number): number[] ...'],
    ['Math.random', 'random', '(method) Math.random(): number ...'], ['Partial<', 'Partial', 'type Partial<T> = { [P in keyof T]?: T[P] | undefined; } ...']
  ]) assert.equal(await type(files, text, word, 'm.tsx'), said, text)
  await installed({
    k: ['1.0.0', "export declare const k: { a: 'a'; lost: 7 }\ndeclare global { interface Console { log(x: { a: 'a' }, y: 'x'): 'patched' } }\n"], '@types/node': ['24.0.0', 'declare const process: { cwd(): string }\n'],
    react: ['19.0.0', 'export declare function useState(): void\ndeclare global { namespace JSX { interface Element { tag: 1 } interface IntrinsicElements { b: {} } } }\n']
  }, async (disk) => {
    for (const [text, word, said] of [
      ['k.lost', 'lost', '(property) lost: 7'], ['gone =', 'gone', 'const gone: "a"'], ['cwd =', 'cwd', 'const cwd: string'], ['Card =', 'Card', 'const Card: () => JSX.Element'], ['console.log', 'log', '(method) Console.log(x: { a: "a"; }, y: "x"): "patched" (+1 overload)']
    ]) assert.equal(await type(files, text, word, 'm.tsx', disk), said, text)
  })
})

test('what code works out from a package has the reason in whatever form it is written, and what the code itself calls `any` has none', async () => {
  const head = "import { k } from 'k'\ndeclare const free: any\nfunction own(x: any): any { return x }\nfunction inner() { return k.a + 1 }\nconst step = k.a + 1\ntype If<T, K> = T extends K ? K : any\ndeclare function numeric<T>(x: T): If<T, number>\ndeclare function textual<T>(x: T): If<T, string>\ndeclare function big<T>(x: T): If<T, bigint>\ndeclare function object<T>(x: T): T extends string | number | bigint ? any : 1\n"
  const told = (sum: string, disk?: string, word = 'v', certainty = false) => type({ ...config, 'package.json': '{ "dependencies": { "k": "2" } }', 'm.ts': `${head}const v = ${sum}\nfor (const one of (${sum})) {}\n` }, word === 'v' ? 'v =' : 'one of', word, 'm.ts', disk, certainty)
  assert.equal(await told('k.a + 1n', undefined, 'one'), 'const one: any ?packages ...')
  const forms = ['(k.a + 1)', '(k.a + 1)!', '(k.a + 1) satisfies any', 'await (k.a + 1)', 'free ? k.a + 1 : k.a', '(k.a + 1) ?? k.b', '(0, k.a + 1)', '[...[k.a + 1]][0]', 'k`x` + 1', "k['a'] + 1", '(k.a + 1n)', '-k.a * 2n', 'k.a + k.b', '({ ...k }).a', 'k.f?.() + 1', 'numeric(k.a)', 'textual(k.a)', 'big(k.a)', 'object(k.a)', '(() => k.a + 1)()', 'inner()', 'step']
  for (const form of forms) assert.equal(await told(form), 'const v: any ?packages ...', form)
  for (const form of ['-k.a', 'k.a * k.b', 'k.a * k.b * k.c', '-k.a * k.b', '(k.a - k.b) * k.c']) assert.equal(await told(form), 'const v: number ?packages ...', form)
  for (const form of ['k.a * 2', 'k.a - 1', 'k.a / 2', 'k.a % 60', 'k.a | 0', 'k.a * Date.now()', 'k.a * 2 + 1']) assert.equal(await told(form, undefined, 'v', true), 'const v: number ...', form)
  for (const form of ['(free + 1)', '(k.a + 1) as any', 'own(k.a + 1)', 'free[k.a]', 'numeric(free)']) assert.equal(await told(form), 'const v: any ...', form)
  for (const [version, types, sum, said] of [
    ['1.0.0', 'any', '(k.a + 1)', 'any ?version ...'], ['2.0.0', 'any', '(k.a + 1)', 'any'], ['2.0.0', '{ a: number }', '(k.a + 1)', 'number'],
    ['1.0.0', 'any', 'k.a + 1n', 'any ?version ...'], ['2.0.0', '{ a: bigint }', 'k.a + 1n', 'bigint'],
    ['1.0.0', '{ a: any }', 'numeric(k.a)', 'any ?version ...'], ['2.0.0', '{ a: number }', 'numeric(k.a)', 'number']
  ]) await installed({ k: [version, `export declare const k: ${types}\n`] }, async (disk) => assert.equal(await told(sum, disk), `const v: ${said}`, `${version} ${sum}`))
})

test('unknown through an unresolved import has a reason', async () => {
  const files = { ...config, 'package.json': '{"dependencies":{"sample":"1.0.0"}}',
    'm.ts': "import { thing } from 'sample'\nexport const value = [thing as unknown]\nexport const local = [] as unknown[]" }
  assert.equal(await type(files, 'value =', 'value'), 'const value: unknown[] ?packages ...')
  assert.equal(await type(files, 'local =', 'local'), 'const local: unknown[] ...')
})

test('a package that is installed without types is not missing', () => installed({ runtime: ['1.0.0'] }, async (disk) => {
  const files = { ...config, 'package.json': '{ "dependencies": { "runtime": "1" } }', 'm.ts': "import 'runtime'\nimport { run } from 'runtime'\nconst a = run()\nMath.random()\n" }
  assert.equal(await type(files, 'a = ', 'a', 'm.ts', disk), 'const a: any')
  assert.equal(await type(files, 'Math.random', 'random', 'm.ts', disk), '(method) Math.random(): number')
}))

test('a package installed in another version than the commit asks for is read, and named as the reason', () => installed({
  kit: ['1.0.0', "export declare const kit: { a: 1 }\n"], '@types/node': ['20.0.0', "declare const process: { cwd(): string }\ndeclare module 'fs' { export const size: 3 }\n"]
}, async (disk) => {
  const files = { ...open, 'package.json': '{ "dependencies": { "kit": "^2.0.0" }, "devDependencies": { "@types/node": "^24.0.0" } }', 'm.ts': "import { kit } from 'kit'\nimport { size } from 'fs'\nconst a = kit.a\nconst cwd = process.cwd()\nconst b = size\nconst own = 5\nconsole.log(a)\n" }
  for (const [text, word, said] of [
    ['a = kit', 'a', 'const a: 1 ?version ...'], ['cwd =', 'cwd', 'const cwd: string ?version ...'], ['b = size', 'b', 'const b: 3 ?version ...'], ['own =', 'own', 'const own: 5 ...'], ['console.log', 'log', '(method) Console.log(...data: any[]): void ...']
  ]) assert.equal(await type(files, text, word, 'm.ts', disk), said, text)
  assert.equal(await type({ ...files, 'package.json': '{ "dependencies": { "kit": "^1.0.0" }, "devDependencies": { "@types/node": "^20.0.0" } }' }, 'a = kit', 'a', 'm.ts', disk), 'const a: 1')
}))

test('names without a place of their own have a type: `this`, a constructor, a member of a mapped type or of a tuple', async () => {
  const files = { ...config, 'm.ts': "import type { Foo } from './t'\ntype Read<T> = { [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K] }\nclass Till { constructor(a: number) {} self() { return this } }\nclass Own extends Till { constructor() { super(1) } }\nconst read = (x: Read<Foo>) => x.getId()\ntype Pair = [left: Foo, right?: string]\nnew Till(1)\nexport {}\n" }
  assert.equal(await type(files, 'return this', 'this'), 'this: this')
  for (const [text, word] of [['constructor(a', 'constructor'], ['super(1)', 'super'], ['new Till', 'new']]) assert.equal(await type(files, text, word), 'constructor Till(a: number): Till', word)
  assert.equal(await type(files, 'x.getId', 'getId'), '(property) getId: () => number')
  assert.equal(await type(files, 'left: Foo', 'left'), 'Foo')
})

test('a word of the language is a name where the code uses it as one', () => {
  /** `word` where `|` stands. */
  const at = (is: typeof isKeyword, text: string, file?: string) => {
    const from = text.indexOf('|')
    const line = text.replace('|', '')
    return is(line, from, /^\w+/.exec(line.slice(from))![0], file === undefined ? undefined : () => file)
  }
  for (const text of ['const |number = 5', 'f((|string) => 1)', '|type in seen', '|set as Foo', '<label |for="x">', '<Tab |default={x} />', 'a.|delete(b)', '{ |default: 1 }']) assert.equal(at(isKeyword, text), false, text)
  assert.equal(at(isKeyword, 'if (|number > 2) return', 'function f(number: number) {}'), false)
  for (const text of ['let x: |number', '|type A = 1', 'import |type { A }', 'x |satisfies Y', '|return x', '|for (const a of b)', '|new Map()']) assert.equal(at(isKeyword, text), true, text)
  // A type, also where the file has a variable of that name; elsewhere the name may be the variable's.
  const named = 'function f(number: number) {}\nconst number = 7\nconst string = 1\n'
  for (const text of ['function f(number: |number) {}', 'f(a?: |number)', 'let x: |number', 'let x: |number = 1', 'let x: |string="a"']) assert.equal(at(isKeyword, text, named), true, text)
  for (const text of ['a ? b : |number', 'f(a ? b : |number)', 'send({ a: |number })', 'i < |number', 'f(a, |number)', '<label |for = "x" />']) assert.equal(at(isKeyword, text, named), false, text)
  // Resting on these says something; on the others nothing is asked.
  for (const text of ['|new Map()', '|super()', '|class A {}', 'x as |const']) assert.equal(at(isUntold, text), false, text)
  for (const text of ['|const a = 1', '|return x', 'let x: |number', '|typeof x']) assert.equal(at(isUntold, text), true, text)
})

test('a name of several lines that may be a type or a value is asked about, and TypeScript tells them apart', async () => {
  const text = 'const number = 1\ntype A = [\n  number,\n]\nconst x = {\n  item: number,\n}\nexport {}\n'
  for (const line of ['  number,', '  item: number,']) assert.equal(isUntold(line, line.indexOf('number'), 'number', () => text), false, line)
  assert.equal(await type({ ...config, 'm.ts': text }, '  number,', 'number'), 'none')
  assert.equal(await type({ ...config, 'm.ts': text }, 'item: number', 'number'), 'const number: 1')
})
