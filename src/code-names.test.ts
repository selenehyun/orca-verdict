// Which names a hover asks about, and what the engine alone says of those that are no plain declaration: no worker, no process.
import { assert, test } from 'orca/testing'
import { isKeyword, isUntold } from './code-names'
import type { SymbolAnswer } from './protocol'
import { Finder } from './symbols-thread.mjs'

async function type(files: Record<string, string>, text: string, word: string, path = 'm.ts') {
  const finder = new Finder({
    tree: async () => Object.keys(files), read: async (paths: string[]) => paths.map((p) => files[p]),
    grep: async (names: string[]) => Object.keys(files).filter((p) => names.some((n) => files[p].includes(n)))
  }, { types: true })
  const lines = files[path].split('\n')
  const line = lines.findIndex((l) => l.includes(text))
  const a = (await finder.type({ path, line: line + 1, col: lines[line].indexOf(text) + text.indexOf(word) + 1, word })) as SymbolAnswer
  finder.dispose()
  return a.state === 'type' ? a.signature.replace(/\s+/g, ' ') : a.state
}
const config = { 'tsconfig.json': '{ "compilerOptions": { "strict": true, "target": "es2022", "types": [] } }', 't.ts': 'export interface Foo { id: number }\n' }

test('what a library declares has a type in a file with imports, also with `any` in it and where the name is only a value or only a type', async () => {
  const files = { ...config, 'm.ts': "import type { Foo } from './t'\nconsole.log(JSON.parse('1'))\ninterface Held { part: Partial<Foo> }\ndeclare const all: Record<string, Held>\nObject.entries(all)\n" }
  assert.equal(await type(files, 'console.log', 'log'), '(method) Console.log(...data: any[]): void')
  assert.equal(await type(files, 'console.log', 'console'), 'var console: Console')
  assert.equal(await type(files, 'Partial<', 'Partial'), 'type Partial<T> = { [P in keyof T]?: T[P] | undefined; }')
  assert.equal(await type(files, 'Object.entries', 'entries'), '(method) ObjectConstructor.entries<Held>(o: { [s: string]: Held; } | ArrayLike<Held>): [string, Held][] (+1 overload)')
})

test('an `any` that is written shows while a package is missing, and one that comes from it does not', async () => {
  const files = { ...config, 'package.json': '{ "dependencies": { "k": "1" } }', 'm.ts': [
    "import { k } from 'k'", 'function tell(x: any) {}', 'function pass<T>(x: T): T { return x }', 'declare const free: any', 'tell(k)', 'pass(k.a)', 'free.one.two', 'k.lost', 'const gone = k.a',
    'declare class Box { constructor(a: string); constructor(a: number, b?: string) }', 'new Box(k.a)', ''
  ].join('\n') }
  assert.equal(await type(files, 'tell(k)', 'tell'), 'function tell(x: any): void')
  assert.equal(await type(files, 'free.one.two', 'two'), 'any')
  for (const [text, word] of [['pass(k.a)', 'pass'], ['k.lost', 'lost'], ['gone =', 'gone'], ['new Box', 'Box'], ['new Box', 'new']]) assert.equal(await type(files, text, word), 'unknown', word)
})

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
  // Resting on these says something; on the others nothing is asked.
  for (const text of ['|new Map()', '|super()', '|class A {}', 'x as |const']) assert.equal(at(isUntold, text), false, text)
  for (const text of ['|const a = 1', '|return x', 'let x: |number', '|typeof x']) assert.equal(at(isUntold, text), true, text)
})
