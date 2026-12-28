import { assert, test } from 'orca/testing'
import ts from '../vendor/typescript/typescript.cjs'
import { changedExports } from './changed-exports.mjs'

/** `name what` of each export that changed, with its side when that is the old one. */
const of = (was: string, now: string, path = 'a.ts') => changedExports(ts, [path, was], [path, now]).map((x: { side: string; word: string; what?: string }) => `${x.side === 'old' ? '-' : ''}${x.word} ${x.what ?? '?'}`)

test('an export under another name, gone, with other parameters or of another type is a change, and what changed is said', () => {
  const tax = (head: string) => `export ${head} {\n  return 1\n}\n`
  const was = tax('function taxFor(region: string): number')
  assert.deepEqual(of(was, tax('function taxFor(region: string, date: Date): number')), ['taxFor added'])
  assert.deepEqual(of(was, tax('function taxFor(): number')), ['taxFor dropped'])
  assert.deepEqual(of(was, tax('function taxFor(region?: string): number')), ['taxFor params'])
  assert.deepEqual(of(was, tax('function taxFor(region: number): number')), ['taxFor params'])
  assert.deepEqual(of(was, tax('function taxFor(region: string): string')), ['taxFor type'])
  assert.deepEqual(of(was, tax('function levyFor(region: string): number')), ['-taxFor renamed'])
  assert.deepEqual(of(was, ''), ['-taxFor gone'])
  assert.deepEqual(of(was, was.replace('export ', '')), ['-taxFor gone'], 'it is still there, but no export')
  assert.deepEqual(of('export type Rate = { a: string }', 'export type Rate = { a: string; b: number }'), ['Rate type'])
  assert.deepEqual(of('export interface Rate { a: string }', 'export interface Rate { a?: string }'), ['Rate type'])
  assert.deepEqual(of('export class Cart { add(n: number) {} }', 'export class Cart { add(n: number, m: number) {} }'), ['Cart type'])
  assert.deepEqual(of('export const MAX = 3', "export const MAX = '3'"), ['MAX type'])
  assert.deepEqual(of('export const sum = (a: number) => a', 'export const sum = (a: number, b: number) => a + b'), ['sum added'])
})

test('a body, a value of the same kind, a comment, a private member and the form of the code are no change', () => {
  for (const [was, now] of [
    ['export function f(a: string) { return 1 }', '/** Said. */\nexport function f(\n  a: string,\n) {\n  return 2\n}'],
    ['export const MAX = 10 * 1024', 'export const MAX = 20 * 1024'],
    ["export const FILES = ['a']", "export const FILES = ['a', 'b']"],
    ['export const View = memo(function View({ a }: Props) { return a })', 'export const View = memo(function View({ a, b }: Props) { return b })'],
    ['export class Cart { private n = 1; add() { return 1 } }', "export class Cart { private n = 'a'; #m = 2; add() { return 2 } }"],
    ["export type Mode = 'a' | 'b'", 'export type Mode =\n  | "a"\n  | "b"'],
    ['function f(a: string) {}\nexport { f }', 'export function f(a: string) {}'],
    ['function inner(a: string) {}', 'function inner(a: string, b: string) {}'],
    ['export const a = 1', 'export const a = 1\nexport function more() {}']
  ]) assert.deepEqual(of(was!, now!), [], now)
})

test('what changed is not said where the syntax does not prove it', () => {
  assert.deepEqual(of('export type Rate = Old', 'export type Rate = New'), ['Rate ?'], 'one may stand for the other')
  assert.deepEqual(of('export function f(a: Old) {}', 'export function f(a: New) {}'), ['f ?'])
  assert.deepEqual(of('export function f() { return 1 }', 'export function f(): number { return 1 }'), ['f ?'])
  assert.deepEqual(of('export const f = make(1)', 'export const f = build(1)'), ['f ?'])
  assert.deepEqual(of('export function a() { return 1 }', 'export function b() { return 2 }'), ['-a gone'], 'another name is only sure when nothing else changed')
  assert.deepEqual(of('export const x = { a: 1 }', 'export const x = { ...y, b: 1 }'), ['x ?'], 'the spread may have it')
})

test('the lines of what differs, and exports of JavaScript', () => {
  assert.deepEqual(changedExports(ts, ['a.ts', 'export interface Rate {\n  a: string\n  b: string\n}\n'], ['a.ts', 'export interface Rate {\n  a: string\n  b: number\n}\n']), [
    { side: 'new', line: 1, col: 18, word: 'Rate', what: 'type', old: [3, 3], new: [3, 3] }
  ])
  assert.deepEqual(changedExports(ts, ['a.ts', 'export function f(\n  a: string\n) {\n  return a\n}\n'], ['a.ts', 'export function f(\n  a: string,\n  b: string\n) {\n  return a\n}\n'])[0], { side: 'new', line: 1, col: 17, word: 'f', what: 'added', old: [1, 3], new: [1, 4] })
  assert.deepEqual(of('exports.tax = function (a) { return a }', 'exports.tax = function (a, b) { return a }', 'a.js'), ['tax added'])
  assert.deepEqual(of('function tax(a) {}\nfunction own(a) {}\nmodule.exports = { tax }', 'function tax(a, b) {}\nfunction own(a, b) {}\nmodule.exports = { tax }', 'a.cjs'), ['tax added'])
  assert.deepEqual(of('function tax(a) {}\nmodule.exports = tax', 'function tax(a, b) {}\nmodule.exports = tax', 'a.cjs'), ['tax added'])
  assert.deepEqual(of('export function broken( {', 'export function broken(a) {}'), [], 'a file that cannot be read says nothing')
})
