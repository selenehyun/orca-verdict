import { assert, test } from 'orca/testing'
import { buildSides } from './diff-model'
import { allForm, foldSpans, formSpans } from './form-spans'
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
