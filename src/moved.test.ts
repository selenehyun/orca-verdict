import { assert, test } from 'orca/testing'
import type { Hunk, ReviewFile } from './format'
import { findMoves } from './moved'

/** A hunk from the text of a diff, its first line being line `old` and `now`. */
function hunk(old: number, now: number, text: string): Hunk {
  const lines = text.split('\n').map((line): Hunk['lines'][number] => {
    const code = line.slice(1)
    return line[0] === '-' ? { type: 'del', oldNo: old++, text: code } : line[0] === '+' ? { type: 'add', newNo: now++, text: code } : { type: 'ctx', oldNo: old++, newNo: now++, text: code }
  })
  return { header: '@@', lines }
}
const file = (path: string, ...hunks: Hunk[]): ReviewFile => ({ path, hunks })
const block = `function retryDelay(attempt: number) {
  const base = 250 * 2 ** attempt
  if (base > MAX_DELAY) return MAX_DELAY
  return base + Math.random() * 100
}`
const all = (sign: string, text: string, indent = '') => text.split('\n').map((line) => sign + (line && indent + line)).join('\n')
const moved = (files: ReviewFile[]) => findMoves(files).map(({ from, to, same }) => `${from.path}:${from.start}-${from.end} > ${to.path}:${to.start}-${to.end} (${same.length})`)

test('moved: a block cut in one file and pasted in another, or elsewhere in the same one', () => {
  assert.deepEqual(moved([file('a.ts', hunk(10, 10, ` one\n${all('-', block)}\n two`)), file('b.ts', hunk(1, 40, all('+', block)))]), ['a.ts:11-15 > b.ts:40-44 (5)'])
  assert.deepEqual(moved([file('a.ts', hunk(10, 10, all('-', block)), hunk(60, 55, ` one\n${all('+', block)}`))]), ['a.ts:10-14 > a.ts:56-60 (5)'])
})

test('moved: the whole block may have another indentation, one line of it may not', () => {
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, all('-', block))), file('b.ts', hunk(1, 1, all('+', block, '    ')))]), ['a.ts:1-5 > b.ts:1-5 (5)'])
  // Python: the return left the condition.
  const py = 'def total(cart, region):\n    amount = sum(cart.prices)\n    if region.taxed and cart.total:\n        amount = add_tax(amount, region)\n        return round_up(amount)'
  const [move] = findMoves([file('a.py', hunk(1, 1, all('-', py))), file('b.py', hunk(1, 1, all('+', py.replace('        return', '    return'))))])
  assert.deepEqual(move.same, [[1, 1], [2, 2], [3, 3], [4, 4]])
})

test('not moved: lines that went into a loop or out of a condition on the way', () => {
  for (const [path, open, close] of [['a.py', ':', ''], ['a.ts', ' {', '\n}']]) {
    const loop = `for order in open_orders_of(day)${open}\n    record_price(order, prices)\n    check_stock(order, stock)\n    print_label(order, printer)`
    const after = 'save_total(day, total)\nnotify_owner(day, total)\nclose_books(day, ledger)'
    const was = `${loop}${close}\n${after}`
    const now = `${loop}\n${all('', after, '    ')}${close}`
    const lines = findMoves([file(path, hunk(10, 10, all('-', was))), file(`b/${path}`, hunk(10, 10, all('+', now)))]).flatMap((m) => m.same.map(([old]) => old))
    assert.deepEqual(lines.filter((n) => n < 14), [10, 11, 12, 13], path)
    assert.deepEqual(lines.filter((n) => n > 14), [], path)
  }
})

test('not moved: another indentation where that is another program', () => {
  for (const path of ['a.py', 'a.yaml', 'a.sh', 'a.unknown']) {
    assert.deepEqual(moved([file(path, hunk(1, 1, all('-', block))), file(`b/${path}`, hunk(1, 1, all('+', block, '  ')))]), [], path)
    assert.equal(moved([file(path, hunk(1, 1, all('-', block))), file(`b/${path}`, hunk(1, 1, all('+', block)))]).length, 1, path)
  }
})

test('not moved: another function that looks like it', () => {
  const was = 'function canRefund(order: Order) {\n  const age = daysSince(order.paidAt)\n  const open = order.lines.filter(isOpen)\n  if (age > REFUND_DAYS) return false\n  return order.paid && open.length\n}'
  const now = 'function canCancel(order: Order) {\n  const age = daysSince(order.paidAt)\n  const open = order.lines.filter(isOpen)\n  if (age > CANCEL_DAYS) return false\n  return !order.sent\n}'
  const tail = '\nconst limits = readLimits(settings)'
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, all('-', was + tail))), file('b.ts', hunk(1, 1, all('+', now + tail)))]), [])
})

test('moved: lines changed on the way are in the block, but not the same', () => {
  const now = block.replace('250', '500').replace('  return base', '  log(base)\n  return base')
  const [move, ...rest] = findMoves([file('a.ts', hunk(1, 1, all('-', `${block}\nconst delays = attempts.map(retryDelay)`))), file('b.ts', hunk(1, 1, all('+', `${now}\nconst delays = attempts.map(retryDelay)`)))])
  assert.equal(rest.length, 0)
  assert.deepEqual([move.from, move.to], [{ path: 'a.ts', start: 1, end: 6 }, { path: 'b.ts', start: 1, end: 7 }])
  assert.deepEqual(move.same, [[1, 1], [3, 3], [4, 5], [5, 6], [6, 7]])
})

test('not moved: too little code, only imports, comments or braces', () => {
  for (const text of [
    'const first = readTheFirstPageOfTheList(cursor)\nconst second = readTheSecondPageOfTheList(cursor)',
    "import { alpha } from './somewhere/alpha'\nimport { beta } from './somewhere/beta'\nimport { gamma } from './somewhere/gamma'\nimport { delta } from './somewhere/delta'",
    'import {\n  type AlphaOptions,\n  type BetaOptions as Beta,\n  gammaOptions,\n  type DeltaOptions\n} from "./a"',
    '// Copyright of the people who wrote it\n// Licensed under the terms of the file\n// that comes with it, without a warranty',
    '    }\n  }\n})\n\n}'
  ]) assert.deepEqual(moved([file('a.ts', hunk(1, 1, all('-', text))), file('b.ts', hunk(1, 1, all('+', text)))]), [], text)
})

test('not moved: a copy among several, and a change in place', () => {
  const gone = file('a.ts', hunk(1, 1, all('-', block)))
  assert.deepEqual(moved([gone, file('b.ts', hunk(1, 1, all('+', block))), file('c.ts', hunk(1, 1, all('+', block)))]), [])
  assert.deepEqual(moved([gone, file('c.ts', hunk(1, 1, all('-', block))), file('b.ts', hunk(1, 1, all('+', block)))]), [])
  // Only indented further, under a new condition.
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, `${all('-', block)}\n+if (ready) {\n${all('+', block, '  ')}\n+}`))]), [])
  assert.deepEqual(moved([gone, file('b.ts', hunk(1, 1, all('+', block).replaceAll('+', ' ')))]), [], 'code that was there already')
})

test('not moved: another indentation inside a text of several lines', () => {
  const sql = 'const report = await query(`\n  select region, sum(total) as total\n  from orders where paid = true\n  group by region order by total desc\n`)\nreturn report.rows.map(toRow)'
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, all('-', sql))), file('b.ts', hunk(1, 1, all('+', sql, '  ')))]), [])
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, all('-', sql))), file('b.ts', hunk(1, 1, all('+', sql)))]), ['a.ts:1-6 > b.ts:1-6 (6)'])
  // The text starts above the block.
  const rows = '  select region, sum(total) as total\n  from orders where paid = true\n  group by region order by total desc'
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, ` const sql = \`\n${all('-', rows)}`)), file('b.ts', hunk(1, 1, ` const sql = \`\n${all('+', rows, '  ')}`))]), [])
  // Or above its hunk, which shows only its end.
  const mail = 'Dear customer (and friend),\nyour order (all of it) left our warehouse today.\nIt should reach you (at home) within three days.\nThe people of the shop (both of us)'
  const sent = (indent: string, end = '\n `') => moved([file('a.ts', hunk(20, 20, all('-', mail) + end)), file('b.ts', hunk(30, 30, all('+', mail, indent) + end))])
  assert.deepEqual(sent('  '), [])
  assert.equal(sent('').length, 1)
  // Nor does the hunk show its end: words, not code.
  assert.deepEqual(moved([file('a.ts', hunk(20, 20, all('-', mail.replace(/[()]/g, '')))), file('b.ts', hunk(30, 30, all('+', mail.replace(/[()]/g, ''), '  ')))]), [])
})

test('moved: each line is in one block only', () => {
  const other = `function capDelay(delay: number, limit: number) {
  const capped = Math.min(delay, limit)
  report('delay', { delay, capped, limit })
  return capped
}`
  const moves = findMoves([file('a.ts', hunk(1, 1, all('-', `${block}\n${other}`))), file('b.ts', hunk(1, 1, all('+', other)), hunk(80, 80, all('+', block)))])
  assert.deepEqual(moves.map(({ from, to }) => [from.start, from.end, to.start, to.end]), [[1, 5, 80, 84], [6, 10, 1, 5]])
})
