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
    // A comment above may be about the first of the lines only, also over a blank line or counting them.
    ['a(b, c)', 'a(\n  b,\n  c\n)', '// @ts-ignore\n'],
    ['a(b, c)', 'a(\n  b,\n  c\n)', '// $FlowFixMe\n'],
    ['a(b, c)', 'a(\n  b,\n  c\n)', '/* whatever a tool reads */'],
    ['a(b, c)', 'a(\n  b,\n  c\n)', '/* c8 ignore next 2 */\nb()'],
    ['const a = (b)', 'const a = b', '/** @type {Foo} */'],
    ['(b).c()', 'b.c()', '/** @type {Foo} */'],
    ['(a) = function () {}', 'a = function () {}'],
    ['\u00a0\u00a0a()', '  a()'],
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
  for (const path of ['a.java', 'a.swift', 'a.kt']) assert.equal(same(path, ...sql, 'String q = """\n  a \\""" b', '  c \\""" d\n  """;'), false, path)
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
  assert.equal(same('a.css', 'color: red;', '\u00a0color: red;'), false, 'a no-break space is a letter of the name')
  for (const line of ['//go:generate mockgen', '//line a.go:1', '//export run']) assert.equal(same('a.go', line, `  ${line}`), false, line)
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
  // Conditions on other lines than the bracket's.
  const no: [string[], [string, string], [string, string]][] = [
    [['a.java', 'a.go', 'a.ts'], ['switch (a) {\ncase REFUND:\nlog()', '}'], ['switch (a) {\ncase CHARGE:\nlog()', '}']],
    [['a.java', 'a.go', 'a.ts'], ['if (a) {\nx()\n} else {', '}'], ['if (b) {\nx()\n} else {', '}']],
    [['a.java', 'a.swift', 'a.ts'], ['if (admin\n&& ready) {', '}'], ['if (guest\n&& ready) {', '}']],
    [['a.c'], ['#ifdef PROD\nx()\n#else', '#endif'], ['#ifdef TEST\nx()\n#else', '#endif']],
    [['a.ts', 'a.java', 'a.c'], ['switch (a) {\ncase 1:\ncase 2:', '}'], ['switch (a) {\ncase 3:\ncase 2:', '}']],
    [['a.ts'], ['when(admin, () => {', '})'], ['when(guest, () => {', '})']],
    [['a.ts'], ['when(() => {', '}, admin)'], ['when(() => {', '}, guest)']],
    [['a.ts'], ['when(() => { return admin }, () => {', '})'], ['when(() => { return guest }, () => {', '})']],
    [['a.ts'], ['@admin\nclass A {\nb() {', '}\n}'], ['@guest\nclass A {\nb() {', '}\n}']]
  ]
  for (const [paths, was, now] of no) for (const path of paths) assert.equal(under(path, was, now), false, `${path}: ${now[0]}`)
})

test('children of an element are not folded where it changed', () => {
  const inside = (was: string, now: string) => same('a.tsx', `<Can role="${was}">`, `<Can role="${now}">`, 'const a = (', 'x\n</Can>)')
  assert.equal(inside('admin', 'admin'), true)
  const under = (was: string, now: string, name = 'Can') => sameForm(ts, 'a.tsx', `const a = <Can role="${was}">\n<Wipe />\n</Can>`, `const a = <${name} role="${now}">\n  <Wipe />\n</${name}>`, [{ old: [2, 2], new: [2, 2] }])[0]
  assert.equal(under('admin', 'admin'), true)
  assert.equal(under('admin', 'guest'), false)
  assert.equal(under('admin', 'admin', 'Show'), false)
})

test('lines below an early exit are not folded where that exit changed', () => {
  /** Whether `  wipe()` folds after these lines, inside a function or a loop. */
  const below = (was: string[], now: string[], open = 'function f(a, b) {', then: string[] = []) => {
    const file = (lines: string[], wipe: string) => [open, ...lines, wipe, ...then, '}'].join('\n')
    const [o, n] = [was.length + 2, now.length + 2]
    return sameForm(ts, 'a.ts', file(was, '    wipe()'), file(now, '  wipe()'), [{ old: [o, o], new: [n, n] }])[0]
  }
  const guard = 'if (!a.isAdmin) return'
  assert.equal(below([guard, 'p1()'], [guard, 'p2()']), true)
  assert.equal(below([guard], ['if (!a.isAdmin)', '  return;']), true, 'in another form')
  const no: [string[], string[], string?][] = [
    [[guard], ['if (!a.isGuest) return']], [[guard], []], [[], [guard]], [['a()'], ['return a()']], [['return a()'], ['a()']],
    [['if (a) throw b'], ['if (b) throw b']], [['if (a) { p(); return }'], ['if (a) { q(); return }']],
    [['try { p() } catch { return }'], ['try { q() } catch { return }']], [[guard, 'if (b) return'], ['if (b) return', guard]],
    [['if (!a) continue'], ['if (a) continue'], 'for (const a of b) {'], [['if (!a) break'], ['if (a) break'], 'while (b) {'],
    [[guard, 'if (b) {'], ['if (b) {']]
  ]
  for (const [was, now, open] of no.slice(0, -1)) assert.equal(below(was, now, open), false, `${was} → ${now}`)
  // Above the block that the lines are in.
  assert.equal(below(no.at(-1)![0], no.at(-1)![1], undefined, ['}']), false)
  // Moved from above the lines to below them.
  assert.equal(sameForm(ts, 'a.ts', `function f(a) {\n${guard}\n    wipe()\n}`, `function f(a) {\n  wipe()\n${guard}\n}`, [{ old: [3, 3], new: [2, 2] }])[0], false)
  // In a loop, one below the lines decides about the next turn.
  assert.equal(below([], [], 'for (const a of b) {', ['if (a) break']), true)
  assert.equal(sameForm(ts, 'a.ts', 'while (a) {\n    wipe()\nif (b) break\n}', 'while (a) {\n  wipe()\nif (c) break\n}', [{ old: [2, 2], new: [2, 2] }])[0], false)
  // An exit of an inner function is none of this one, and one below comes later.
  assert.equal(below(['b.map((x) => { return x.old })'], ['b.map((x) => { return x.young })']), true)
  assert.equal(sameForm(ts, 'a.ts', 'function f(a) {\n    wipe()\nreturn 1\n}', 'function f(a) {\n  wipe()\nreturn 2\n}', [{ old: [2, 2], new: [2, 2] }])[0], true)
})

test('what stands beside the lines but does not decide about them may change', () => {
  /** Lines `n` of both texts. */
  const line = (path: string, n: number, was: string, now: string) => sameForm(ts, path, was, now, [{ old: [n, n], new: [n, n] }])[0]
  assert.equal(line('a.ts', 2, 'if (a) {\n  b()\nc(1)\n}', 'if (a) {\nb()\nc(2)\n}'), true)
  assert.equal(line('a.ts', 1, 'function a(b) {\nc(1)\n}', 'function a (b) {\nc(2)\n}'), true)
  assert.equal(line('a.ts', 2, 'class A {\n  b = 1\nc = 1\n}', 'class A {\nb = 1\nc = 2\n}'), true)
  assert.equal(line('a.tsx', 2, 'const a = <b>\n  <c />\n<d e="1" />\n</b>', 'const a = <b>\n<c />\n<d e="2" />\n</b>'), true)
})
