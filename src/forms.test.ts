// What may be folded as "only formatting": a wrong yes hides a real change, so most cases here are ones that must stay visible.
import { assert, test } from 'orca/testing'
import typescript from '../vendor/typescript/typescript.cjs'
import { sameForm } from './forms.mjs'

const ts = () => typescript
/** Whether the lines between `head` and `tail` differ only in form. */
function same(path: string, was: string, now: string, head = '', tail = '') {
  const from = head ? head.split('\n').length + 1 : 1
  const lines = (x: string): [number, number] => [from, from + x.split('\n').length - 1]
  const file = (x: string) => [head, x, tail].filter(Boolean).join('\n')
  return sameForm(ts, path, file(was), file(now), [{ old: lines(was), new: lines(now) }])[0]
}

test('only form changed in TypeScript and JavaScript', () => {
  const yes: [string, string, string?, string?][] = [
    ['send(order, { retry: true })', 'send(\n  order,\n  { retry: true },\n)'],
    ["const a = 'x'", 'const a = "x";'],
    ["const a = 'it\\'s'", 'const a = "it\'s"'],
    ['const a = (b * c) + d', 'const a = b * c + d'],
    ['const f = x => x + 1', 'const f = (x) => x + 1'],
    ['if (a)\n{\n  b()\n}', 'if (a) {\n  b()\n}'],
    ['return a && b', 'return (\n  a && b\n)', 'function f() {'],
    ['a() // why\nb()', '  a() // why\n  b()'],
    ['if (a === "b") {', "if (a === 'b') {", 'c()', '}'],
    ['type A = { b: string }', 'type A = {\n  b: string;\n}']
  ]
  for (const [was, now, head, tail = head && '}'] of yes) assert.equal(same('a.ts', was, now, head, tail), true, now)
  assert.equal(same('a.tsx', 'const a = <p>Hello there</p>', 'const a = (\n  <p>\n    Hello there\n  </p>\n)'), true)
  assert.equal(same('a.tsx', 'const a = <p title="x">Hi</p>', "const a = <p title='x'>Hi</p>"), true)
})

test('a real change stays visible, however small', () => {
  const no: [string, string, string?, string?][] = [
    // Where JavaScript ends a statement by itself.
    ['return a', 'return\na', 'function f() {', '}'],
    ['return (\n  a\n)', 'return\n  a', 'function f() {', '}'],
    ['const a = b;\n(c || d).e()', 'const a = b\n(c || d).e()'],
    ['a\n++b', 'a++\nb'],
    ['throw a', 'throw\na', 'function f() {', '}'],
    ['x = 1\n;[b] = c', 'x = 1\n[b] = c'],
    // What parentheses, commas and semicolons decide.
    ['const a = (b + c) * d', 'const a = b + c * d'],
    ['const a = (b?.c).d', 'const a = b?.c.d'],
    ['const a = [b, , ]', 'const a = [b, ]'],
    ['"use strict"', '("use strict")'],
    ['for (;;) a()', 'for (;;); a()'],
    ['while (a) b()', 'while (a); b()'],
    ['const f = () => ({})', 'const f = () => {}'],
    // Inside a text, a regular expression, a comment.
    ["const a = 'b c'", "const a = 'b  c'"],
    ["const a = '\\u200b'", "const a = '\u200b'"],
    ['const a = /b c/', 'const a = /b  c/'],
    ['const a = b / c / d', 'const a = b / (c / d)'],
    ['const a = /[(]a/', 'const a = /[()]a/'],
    ['const a = `b\n  c`', 'const a = `b\nc`'],
    ['// b  c', '// b c'],
    ['a() // @ts-ignore', 'a()\n// @ts-ignore'],
    ['a(b, c)', 'a(\n  b,\n  c\n)', '// @ts-ignore'],
    ['a(/* b */ c)', 'a(\n  /* b */ c\n)'],
    // Other words.
    ['let a = b', 'const a = b'],
    ['a.b()', 'a?.b()'],
    ['async () => a', '() => a'],
    ['a !== b', 'a != b'],
    ['class A { b = 1; c() {} }', 'class A { b = 1; static c() {} }'],
    ['a = = b', 'a = = b;'] // cannot be read
  ]
  for (const [was, now, head, tail] of no) assert.equal(same('a.ts', was, now, head, tail), false, `${was} → ${now}`)
  assert.equal(same('a.tsx', 'const a = <p>Hello <b>you</b></p>', 'const a = <p>\n  Hello\n  <b>you</b>\n</p>'), false, 'the space before the name is gone')
  assert.equal(same('a.tsx', 'const a = <p>a; b</p>', 'const a = <p>a b</p>'), false)
  assert.equal(same('a.tsx', 'const a = <p>(a)</p>', 'const a = <p>a</p>'), false)
  assert.equal(same('a.tsx', 'const a = <p>{"a"}</p>', "const a = <p>{'b'}</p>"), false)
  assert.equal(same('a.tsx', "const a = <p>'a'</p>", 'const a = <p>"a"</p>'), false)
})

test('lines inside a text or comment that began above are not folded', () => {
  const sql = ['  select a,', '    select a,'] as const
  assert.equal(same('a.ts', ...sql, 'const q = `', '`'), false)
  assert.equal(same('a.ts', ...sql, '/*', '*/'), false)
  assert.equal(same('a.go', ...sql, 'const q = `', '`'), false)
  assert.equal(same('a.go', ...sql, '/*', '*/'), false)
  assert.equal(same('a.java', ...sql, 'String q = """', '""";'), false)
  assert.equal(same('a.rs', ...sql, 'let q = "', '";'), false)
  assert.equal(same('a.cs', ...sql, 'var q = @"', '";'), false)
  assert.equal(same('a.cpp', ...sql, 'auto q = R"(', ')";'), false)
  assert.equal(same('a.go', 'b := `x ', 'b := `x', '', '`'), false, 'its end is in the text')
})

test('other languages fold indentation only, and only where it means nothing', () => {
  for (const path of ['a.go', 'a.java', 'a.rs', 'a.css', 'a.json', 'a.c', 'a.swift', 'a.kt', 'a.cs']) assert.equal(same(path, 'a\n"b"', '  a\n  "b"'), true, path)
  for (const path of ['a.py', 'a.yaml', 'a.yml', 'Makefile', 'a.md', 'a.haml', 'a.pug', 'a.vue', 'a.html', 'a.sh', 'a.rb', 'a.php', 'a.zzz']) assert.equal(same(path, 'a', '  a'), false, path)
  assert.equal(same('a.go', 'f(a, b)', 'f(\n  a,\n  b)'), false)
  assert.equal(same('a.go', 'return a', 'return  a'), false)
  assert.equal(same('a.rs', "fn a<'x>(b: &'x str) {", "    fn a<'x>(b: &'x str) {", '', '}'), true)
})

test('lines under another condition are not folded, whatever their own form', () => {
  const steps = 'one()\ntwo()\nthree()'
  const deep = steps.replace(/^/gm, '  ')
  /** `steps` between other lines on each side. */
  const under = (path: string, was: [string, string], now: [string, string]) => {
    const n = (x: string) => (x ? x.split('\n').length : 0) + 1
    const [a, b] = [n(was[0]), n(now[0])]
    const file = ([head, tail]: [string, string], x: string) => [head, x, tail].filter(Boolean).join('\n')
    return sameForm(ts, path, file(was, steps), file(now, deep), [{ old: [a, a + 2], new: [b, b + 2] }])[0]
  }
  for (const path of ['a.ts', 'a.java', 'a.c', 'a.go']) {
    assert.equal(under(path, ['if (a) {', '}'], ['if (a) {', '}']), true, path)
    assert.equal(under(path, ['log()', ''], ['log()\nif (a) {', '}']), false, `${path}: into a guard`)
    assert.equal(under(path, ['if (a) {\nlog()', '}'], ['if (a) {\nlog()\n}', '']), false, `${path}: out of it`)
    assert.equal(under(path, ['if (a) {', '}'], ['if (b) {', '}']), false, `${path}: another condition`)
    assert.equal(under(path, ['if (a) {', '} else {\nx()\n}'], ['if (a) {\nx()\n} else {', '}']), false, `${path}: the other branch`)
    assert.equal(under(path, ['while (a) {\n', '}'], ['if (a) {\n', '}']), false, `${path}: a loop`)
    if (path !== 'a.go') assert.equal(under(path, ['', ''], ['if (a)', '']), false, `${path}: without brackets`)
  }
  assert.equal(under('a.ts', ['function f() {', '}'], ['function g() {', '}']), false)
  assert.equal(under('a.ts', ["it('x', () => {", '})'], ["it.skip('x', () => {", '})']), false)
  assert.equal(under('a.java', ['if (a)\n{', '}'], ['if (b)\n{', '}']), false)
  assert.equal(under('a.c', ['#if A', '#endif'], ['#if B', '#endif']), false)
  assert.equal(under('a.c', ['#if A', '#endif'], ['#if A', '#endif']), true)
  assert.equal(under('a.css', ['a {', '}'], ['b {', '}']), false)
})
