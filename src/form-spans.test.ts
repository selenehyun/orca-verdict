import { assert, test } from 'orca/testing'
import { buildSides } from './diff-model'
import { allForm, foldSpans, formKinds, formSpans, lineForLine } from './form-spans'
import type { Hunk, ReviewFile } from './format'
import { anchorLine } from './gh-model'

/** A hunk from line 1 on, of ' ', '-' and '+' lines. */
function file(path: string, ...text: string[]): ReviewFile {
  let [o, n] = [0, 0]
  const lines: Hunk['lines'] = text.map((l) => (l[0] === '-' ? { type: 'del', text: l.slice(1), oldNo: ++o } : l[0] === '+' ? { type: 'add', text: l.slice(1), newNo: ++n } : { type: 'ctx', text: l.slice(1), oldNo: ++o, newNo: ++n }))
  return { path, status: 'modified', hunks: [{ header: '@@ -1 +1 @@', lines }] }
}
const at = (f: ReviewFile) => formSpans(f).map((x) => [...x.old, ...x.new])

test('a reformatted statement is one span, a changed one none', () => {
  assert.deepEqual(at(file('a.ts', ' a', '-send(b, "c")', '+send(', "+  b,", "+  'c',", '+)', ' d')), [[2, 2, 2, 5]])
  assert.deepEqual(at(file('a.ts', ' a', '-send(b, c)', '+send(', '+  b,', '+  d', '+)')), [])
  assert.deepEqual(at(file('a.go', '-send(b, c)', '+send(', '+  b, c)')), [], 'only lines as they were, where nothing proves more')
  assert.deepEqual(at(file('a.py', '-a = 1', '+  a = 1')), [])
})

test('lines beside a real change fold but for the three next to it, that change stays', () => {
  const steps = ['one()', 'two()', 'three()', 'four()', 'five()', 'six()']
  const f = file('a.ts', ...steps.map((x) => `-  ${x}`), '-  last(1)', ...steps.map((x) => `+${x}`), '+last(2)', ' end()')
  assert.deepEqual(at(f), [[1, 3, 1, 3]])
  const shown = foldSpans(f, formSpans(f))
  assert.equal(buildSides(shown).original, '@@ -1 +1 @@\n⋯\n  four()\n  five()\n  six()\n  last(1)\nend()')
  assert.equal(buildSides(shown).modified, '@@ -1 +1 @@\n⋯\nfour()\nfive()\nsix()\nlast(2)\nend()')
  assert.deepEqual(buildSides(shown).newNos, [undefined, undefined, 4, 5, 6, 7, 8])
  assert.equal(anchorLine(shown, 'RIGHT', 8), 7, 'what counts lines agrees with the text')
  assert.equal(allForm(f, formSpans(f)), false)
  // Also when unchanged lines stand between.
  assert.deepEqual(at(file('a.ts', '-  one()', '+one()', ' ', ' ', '-two(1)', '+two(2)')), [])
  assert.deepEqual(at(file('a.ts', '-  one()', '+one()', ' ', ' ', ' ', '-two(1)', '+two(2)')), [[1, 1, 1, 1]])
  assert.deepEqual(at(file('a.ts', '-one()', '-two()', '-three()', '-/** One', '- *  word */', '+  one()', '+  two()', '+  three()', '+  /** Another', '+   *  word */')), [], 'other words in a comment are a real change')
})

test('the same text at two places is told apart', () => {
  const [a, b] = formSpans(file('a.ts', '-  wipe(user)', '+    wipe(user)', ' }', '-  wipe(user)', '+    wipe(user)'))
  assert.notEqual(a.id, b.id)
})

test('only the space, the tab and the end of the line are indentation', () => {
  assert.deepEqual(at(file('a.css', '-color: red;', '+\u00a0color: red;')), [])
  assert.deepEqual(at(file('a.css', '-color: red;', '+ \tcolor: red;\r')), [[1, 1, 1, 1]])
})

test('where nothing proves more than white space, one other change keeps the file open', () => {
  assert.deepEqual(at(file('a.go', '-wipe()', '+\twipe()', ' ', ' ', ' ', ' ', '-case refund:', '+case charge:')), [])
})

test('lines that went into a block or out of one stay visible', () => {
  assert.deepEqual(at(file('a.ts', '-one()', '-two()', '-three()', '+if (ready) {', '+  one()', '+  two()', '+  three()', '+}')), [])
  assert.deepEqual(at(file('a.ts', ' if (ready) {', '-  one()', '-  two()', '-  three()', '-}', '+}', '+one()', '+two()', '+three()')), [])
})

test('a line of a comment over several lines is not folded, those around it are', () => {
  const f = file('a.ts', '-one()', '-two()', '-three()', '-/** What', '- *  it is */', '+  one()', '+  two()', '+  three()', '+  /** What', '+   *  it is */')
  assert.deepEqual(at(f), [[1, 3, 1, 3]])
})

test('the row keeps a bracket open for the code below', () => {
  const f = file('a.ts', '-function a()', '-{', '+function a() {', '   b()', ' }')
  assert.equal(allForm(f, formSpans(f)), true)
  assert.equal(buildSides(foldSpans(f, formSpans(f))).modified, '@@ -1 +1 @@\n⋯ {\n  b()\n}')
})

test('the kinds of form that changed, each by itself', () => {
  const none = undefined
  const cases: [string, string, string[] | undefined][] = [
    ['  a()\n  b()', '    a()\n  b()', ['indent']],
    ['\ta()', '  a()', ['indent']],
    ['a(b,c)', 'a(b, c)', ['spaces']],
    ['a()  \nb()', 'a()\nb()', ['spaces']],
    ['a()', 'a() ', ['spaces']],
    ['f((a), b)', 'f(a, b)', ['parens']],
    ['a( b )', 'a(\n  b\n)', ['breaks']],
    ['a()\n\n\nb()', 'a()\n\nb()', ['breaks']],
    ['[a, b,]', '[a, b]', ['commas']],
    ['a()\nb()', 'a();\nb();', ['semicolons']],
    [`a("it's", "b")`, `a('it\\'s', 'b')`, ['quotes']],
    ['a = (b)', 'a = b', ['parens']],
    ['x => x', '(x) => x', ['parens']],
    // Mixes: only what is there, always in the same order.
    [`const b = r(i, { c: i.c, l: i.l })`, `const b = r(i, {\n  c: i.c,\n  l: i.l,\n});`, ['breaks', 'commas', 'semicolons']],
    [`  return (a)`, `return a;`, ['indent', 'semicolons', 'parens']],
    [`f("a",(b))\n  g()`, `f(\n  'a',\n  b,\n);\ng();`, ['indent', 'breaks', 'commas', 'semicolons', 'quotes', 'parens']],
    // White space on an empty line, also on the last one and beside an empty line that went.
    [`f("a")\n\t\t\ng("b")`, `f('a')\n\ng('b')`, ['spaces', 'quotes']],
    ['a();\n\t', 'a()\n', ['spaces', 'semicolons']],
    ['a()\n\t\n\t\nb()', 'a()\n\nb()', ['spaces', 'breaks']],
    ['a()\n\t\n\nb()', 'a()\n\nb()', ['breaks']],
    // A bracket that came at the end of a line leaves the next line's where it was.
    ['f(\n  a ||\n  b && c\n)', 'f(\n  a ||\n  (b && c)\n)', ['parens']],
    // Not for sure: another end of the line, a mark that went over it, an escape alone, nothing that shows, another word.
    ['a()\r', '  a()', none],
    ['a()\r\nb()\nc()\r', 'a();\r\nb();\r\nc();\r', none],
    ['const a = b()\n;[1].map(f)\nc()', 'const a = b();\n[1].map(f);\nc();', none],
    [`a('\\"')`, `a('"')`, none],
    ['a()', 'a()', none],
    ['a(b)', 'a(c)', none],
    ['a(b', 'a)b', none]
  ]
  for (const [was, now, kinds] of cases) assert.deepEqual(formKinds(was, now), kinds, `${was} → ${now}`)
  for (const [was, now, kinds] of cases) assert.deepEqual(formKinds(now, was), kinds, `${now} → ${was}`)
})

test('one kind of form changed, and each two together', () => {
  const kinds = ['indent', 'spaces', 'breaks', 'commas', 'semicolons', 'quotes', 'parens']
  const text = (...on: string[]) => {
    const to = (kind: string, now: string, was: string) => (on.includes(kind) ? now : was)
    const [tab, space, line, comma, semi, quote] = [to('indent', '    ', '  '), to('spaces', '  ', ' '), to('breaks', '\n\n', '\n'), to('commas', ',', ''), to('semicolons', ';', ''), to('quotes', "'", '"')]
    return `${tab}const a =${space}[${quote}x${quote}, y${comma}]${semi}\n${on.includes('spaces') ? '\t' : ''}${line}${tab}f(\n${tab}  ${to('parens', '(b)', 'b')}\n${tab})${semi}`
  }
  for (const [i, x] of kinds.entries()) for (const y of kinds.slice(i)) assert.deepEqual(formKinds(text(), text(x, y)), [...new Set([x, y])])
})

test('hidden, the new lines stand on both sides as unchanged ones, with their own numbers', () => {
  const f = file('a.ts', ' a', '-send(b, "c")', '+send(', "+  b,", "+  'c',", '+)', ' d', ' ', ' ', '-e', '+f')
  const shown = foldSpans(f, formSpans(f), true)
  const sides = buildSides(shown)
  assert.equal(sides.original, "@@ -1 +1 @@\na\nsend(\n  b,\n  'c',\n)\nd\n\n\ne")
  assert.equal(sides.modified, "@@ -1 +1 @@\na\nsend(\n  b,\n  'c',\n)\nd\n\n\nf")
  assert.deepEqual(sides.newNos, [undefined, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.deepEqual(sides.oldNos, [undefined, 1, 0, 0, 0, 0, 3, 4, 5, 6], 'none of them is a line of the old file')
  assert.deepEqual([sides.folds, sides.pairs.length], [[], 9])
  assert.deepEqual(sides.dropped, [], 'nor was one dropped on the way of moved code')
  assert.equal(anchorLine(shown, 'RIGHT', 3), 4)
  assert.equal(anchorLine(shown, 'LEFT', 2), undefined, 'the old line has no place')
})

test('old lines keep their numbers only when each is the new line at its place', () => {
  const only = (...text: string[]) => lineForLine(formSpans(file('a.ts', ...text))[0])
  assert.equal(only('-  one()', '-  two()', '+one()', '+two();'), true)
  assert.equal(only('-send(b, c)', '+send(', '+  b, c)'), false)
  assert.equal(only('-send(b,', '-  c, d)', '+send(b, c,', '+  d)'), false)
})
