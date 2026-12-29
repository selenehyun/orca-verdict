import { assert, test } from 'orca/testing'
import type { Hunk, ReviewFile } from './format'
import { buildSides, sameShared } from './diff-model'
import { foldSpans } from './form-spans'
import { addTitles, codeOf, type EndLook, findMoves, leftOut, moveEnds, partsAt, sizeOf, tally, withoutTitles } from './moved'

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

const steps = '  chargeCard(order, user)\n  writeLedger(order, ledger)\n  sendReceipt(order, user)'
const checks = '  checkLimit(order, limit)\n  checkStock(order, stock)\n  checkFraud(order, user)\n  checkRegion(order, user)'
const pay = (...parts: string[]) => `function pay(order, user) {\n${parts.join('\n')}\n}`

test('not moved: lines that leave a guard or change their turn inside their file', () => {
  const out = steps.replace(/^ {2}/gm, '')
  for (const path of ['a.ts', 'a.py', 'a.java']) {
    // Across a brace that stayed, out of it and into it, and from one branch to the other.
    assert.deepEqual(moved([file(path, hunk(40, 40, ` if (user.isAdmin) {\n   log(user)\n${all('-', steps)}\n }\n${all('+', out)}\n done()`))]), [], path)
    assert.deepEqual(moved([file(path, hunk(40, 40, ` for (const user of users) {\n   log(user)\n${all('+', steps)}\n }\n${all('-', out)}\n done()`))]), [], path)
    assert.deepEqual(moved([file(path, hunk(40, 40, ` if (user.isAdmin) {\n${all('-', steps)}\n } else {\n${all('+', steps)}\n }`))]), [], path)
    // Far apart too, and with the condition itself.
    assert.deepEqual(moved([file(path, hunk(40, 40, all('-', steps)), hunk(90, 87, all('+', steps)))]), [], path)
    assert.deepEqual(moved([file(path, hunk(40, 40, all('-', `  if (user.isNew) {\n${steps}\n  }`)), hunk(90, 85, all('+', `  if (user.isNew) {\n${steps}\n  }`)))]), [], path)
  }
  // A callback or a loop with a label is a step too, though its first line looks like a method's.
  const starts = [
    ['a.java', 'executor.submit(() -> {', '});'], ['a.java', 'transaction.execute((status) -> {', '});'], ['a.java', 'executor.submit(new Runnable() {', '});'],
    ['a.ts', "button.on('click', function () {", '})'], ['a.ts', 'setTimeout(function () {', '}, 10)'], ['a.js', 'app.use(function requireLogin(req, res, next) {', '})'],
    ['a.ts', 'install(app, { setup(user) {', '} })'], ['a.ts', 'register(class extends mixin(Base) {', '})'], ['a.ts', "test('1) refunds', function () {", '})'],
    ['a.cs', 'Task.Run(delegate () {', '});'], ['a.cs', 'Run(delegate () {', '});'], ['a.ts', 'outer: for (const order of orders) {', '}']
  ]
  for (const [path, open, close] of starts) {
    const call = `  ${open}\n${steps.replace(/^/gm, '  ')}\n  ${close}`
    assert.deepEqual(moved([file(path, hunk(40, 40, ` if (user.isAdmin) {\n   log(user)\n${all('-', call)}\n }\n${all('+', call.replace(/^ {2}/gm, ''))}\n done()`))]), [], open)
  }
  // Behind a function that moved, and at the top of a script.
  const helper = '  function rate(order) {\n    return order.total * RATE\n  }'
  assert.deepEqual(moved([file('a.ts', hunk(40, 40, `${all('-', `${helper}\n${steps}`)}\n   }\n${all('+', `${helper}\n${steps}`)}`))]), [])
  const script = 'const copy = await backUp(tables)\nconst done = await migrate(tables)\nawait announce(copy, done)'
  assert.deepEqual(moved([file('a.ts', hunk(40, 40, `${all('-', script)}\n stop()\n${all('+', script)}`))]), [])
})

test('moved within a file: a top-level constant only when it runs nothing where it stands', () => {
  const past = (text: string) => moved([file('a.ts', hunk(1, 1, `${all('-', text)}\n stop()\n${all('+', text)}`))]).length
  const plain = [
    "const states = [\n  'waiting for payment',\n  'paid and packed', // by hand\n  \"on its way\",\n  'delivered'\n]",
    "export const limits: Limits = {\n  refundDays: 30,\n  /* in milliseconds */\n  'retry-delays': [250, 500, -1],\n  nested: { cancel: true, note: null },\n  remindBefore: 7\n} as const",
    'const total = async (order: Order, rates: Rate[]): Promise<number> => {\n  const base = await sumOf(order.lines)\n  report(base, rates)\n  return base * rates.length\n}',
    'const total = function (order, rates) {\n  const base = sumOf(order.lines)\n  report(base, rates)\n  return base * rates.length\n};',
    'const isLate = (order) =>\n  order.paid === false &&\n  daysSince(order.sentAt) >= LATE_DAYS &&\n  !order.reminders.length'
  ]
  for (const text of plain) assert.equal(past(text), 1, text)
  const row = (value: string) => `const copies = [\n  'the first of the copies',\n  'the second of the copies',\n  ${value},\n  'the last of the copies'\n]`
  const runs = [
    'const copies = [\n  await backUp(tables, target),\n  await migrate(tables, target),\n  await announce(tables, target)\n]',
    'const found = { ok: await migrate(tables, target),\n  next: await announce(tables, target),\n  last: await clean(tables, target) }',
    ...['load(tables)', 'new Copy', 'await copy', 'sql`select`', '...copies', '(count = 1)', 'count++', "import('./a')", 'config.limit', 'count', '`${count}`', '[load]', 'ready ? 1 : 2'].map(row),
    'const total = 2500\n  * readRate(orders, region)\n  * readShare(orders, region)\n  * readTax(orders, region)',
    'const total = function (order, rates) {\n  const base = sumOf(order.lines)\n  report(base, rates)\n  return base * rates.length\n}(order, rates)',
    'const total = (order) => {\n  const base = sumOf(order.lines)\n  report(base, order)\n  return base\n}, share = readShare(orders)',
    'const total = ((order) => {\n  const base = sumOf(order.lines)\n  report(base, order)\n  return base\n})(order)',
    'const total = (\n  readRate(orders, region) +\n  readShare(orders, region) +\n  readTax(orders, region)\n)'
  ]
  for (const text of runs) assert.equal(past(text), 0, text)
  // To another file, only the text is said to have moved.
  assert.equal(moved([file('a.ts', hunk(1, 1, all('-', runs[0]))), file('b.ts', hunk(1, 1, all('+', runs[0])))]).length, 1)
})

test('not moved: another order inside a function that went to another file', () => {
  const went = (was: string, now: string) => findMoves([file('a.ts', hunk(1, 1, all('-', was))), file('b.ts', hunk(1, 1, now))]).flatMap((m) => m.same.map(([old]) => old))
  const early = went(pay(checks, steps), all('+', pay(steps, checks)))
  assert.deepEqual(early.filter((n) => n >= 6 && n <= 8), [], 'the charge before the checks')
  // Two that change places far behind a longer part that did not, and with a line between them that was there.
  const rest = (name: string) => Array.from({ length: 7 }, (_, i) => `  ${name}(${i})`).join('\n')
  const reads = Array.from({ length: 6 }, (_, i) => `  const part${i} = readPart(order, ${i})`).join('\n')
  const behind = went(pay(reads, rest('old'), checks, steps), all('+', pay(reads, rest('young'), steps, checks)))
  assert.deepEqual(behind, [1, 2, 3, 4, 5, 6, 7, 15, 16, 17, 18])
  assert.deepEqual(went(pay(checks, steps), `${all('+', `function pay(order, user) {\n${steps}`)}\n   log(order)\n${all('+', `${checks}\n}`)}`).filter((n) => n >= 6 && n <= 8), [])
  // Two constants at the top that run something: only one of them went the same way.
  const [migrated, sent] = ['migrate', 'send'].map((name) => `const ${name}Done = [\n  await ${name}(customers, target),\n  await ${name}(invoices, target)\n]`)
  assert.deepEqual(went(`${migrated}\n${sent}`, all('+', `${sent}\n${migrated}`)), [1, 2, 3, 4])
})

test('moved: whole functions and methods, in any order', () => {
  const other = pay(checks).replace('pay', 'check')
  assert.deepEqual(moved([file('a.ts', hunk(1, 1, all('-', `${pay(steps)}\n${other}`))), file('b.ts', hunk(1, 1, all('+', `${other}\n${pay(steps)}`)))]), ['a.ts:1-5 > b.ts:7-11 (5)', 'a.ts:6-11 > b.ts:1-6 (6)'])
  const method = pay(steps).replace('function pay(order, user)', 'private async pay(order: Order, user: User): Promise<void>').replace(/^/gm, '  ')
  assert.deepEqual(moved([file('a.ts', hunk(10, 10, `${all('-', method)}\n   next() {\n   }\n${all('+', method)}`))]), ['a.ts:10-14 > a.ts:12-16 (5)'])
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
  assert.deepEqual([move.from, move.to], [{ path: 'a.ts', start: 1, end: 6, name: 'retryDelay, delays' }, { path: 'b.ts', start: 1, end: 7, name: 'retryDelay, delays' }])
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

test('moved: what moved has its name only when all of it is declared there', () => {
  const name = (text: string, path = 'a.ts') => findMoves([file(path, hunk(1, 1, all('-', text))), file(`b/${path}`, hunk(1, 1, all('+', text)))])[0]?.from.name
  const method = `  async retry(attempt: number) {\n${block.split('\n').slice(1, -1).map((line) => `  ${line}`).join('\n')}\n  }`
  assert.equal(name(`/** How long to wait. */\nexport ${block}`), 'retryDelay')
  assert.equal(name(method), 'retry')
  assert.equal(name(`func (c *Client) Retry(attempt int) int {\n\tbase := 250 * attempt\n\tif base > maxDelay {\n\t\treturn maxDelay\n\t}\n\treturn base + jitter(attempt)\n}`, 'a.go'), 'Retry')
  assert.equal(name(`${block}\n${block.replace('retryDelay', 'pause').replaceAll('base', 'wait')}\nconst LIMIT = 5\nconst MAX_DELAY = 9000`), 'retryDelay, pause +2')
  assert.equal(name(block.split('\n').slice(1, -1).join('\n')), undefined, 'steps of a function')
  assert.equal(name("  const first = orders.at(0)\n  const last = orders.at(-1)\n  const total = sum(orders)"), undefined, 'variables inside one')
})

/** What a block that went from one file to another says at both ends: [removed, added, edited] and the lines each end has of it. */
function told(was: string, now: string, path = 'a.ts') {
  const ends = [...moveEnds([file(path, hunk(1, 1, all('-', was))), file(`b/${path}`, hunk(1, 1, all('+', now)))]).values()].flat()
  assert.deepEqual(ends.map((end) => end.side), ['old', 'new'])
  assert.deepEqual(tally(ends[0].steps), tally(ends[1].steps), 'both ends agree')
  const { removed, added, edited } = tally(ends[0].steps)
  return [[removed, added, edited], ends[0].changed, ends[1].changed]
}
const long = `${block}\nconst delays = attempts.map(retryDelay)\nconst slowest = Math.max(...delays)\nreport('delays', delays, slowest)`

test('moved: what happened on the way, told apart and the same at both ends', () => {
  const [base, check] = ['  const base = 250 * 2 ** attempt\n', '  if (base > MAX_DELAY) return MAX_DELAY\n']
  assert.deepEqual(told(long, long), [[0, 0, 0], [], []])
  assert.deepEqual(told(long, long.replace(check, '')), [[1, 0, 0], [3], []], 'only removed')
  assert.deepEqual(told(long, long.replace(check, `${check}  log(base)\n  count(base)\n`)), [[0, 2, 0], [], [4, 5]], 'only added')
  assert.deepEqual(told(long, long.replace('250', '500')), [[0, 0, 1], [2], [2]], 'one for one is an edit')
  assert.deepEqual(told(long, long.replace(base, '  const base = 500\n  log(base)\n  count(base)\n')), [[0, 2, 1], [2], [2, 3, 4]], 'one for three')
  assert.deepEqual(told(long.replace(base, `${base}  log(base)\n  count(base)\n`), long.replace('250', '500')), [[2, 0, 1], [2, 3, 4], [2]], 'three for one')
  assert.deepEqual(told(long, long.replace('250', '500').replace('  return base', '  log(base)\n  return base')), [[0, 1, 1], [2], [2, 4]], 'two spots')
})

test('moved: an empty line went or came, it was not edited into code', () => {
  const spaced = long.replace('  if (base', '\n  if (base')
  assert.deepEqual(told(spaced, long), [[1, 0, 0], [3], []])
  assert.deepEqual(told(long, spaced), [[0, 1, 0], [], [3]])
  assert.deepEqual(told(spaced, long.replace('  if (base', '  log(base)\n  if (base')), [[1, 1, 0], [3], [3]])
  assert.deepEqual(told(spaced.replace('250', '500'), long), [[1, 0, 1], [2, 3], [2]])
})

test('moved: a brace between two edited lines came along', () => {
  const was = long.replace('  if (base', '  if (attempt > 9) {\n    log(attempt)\n  }\n  count(base)\n  if (base')
  const now = was.replace('log(attempt)', 'warn(attempt)').replace('count(base)', 'measure(base)')
  assert.deepEqual(told(was, now), [[0, 0, 2], [4, 6], [4, 6]])
})

test('moved: a dropped line stands at the new place where it was, with no number, and what follows the block is not of it', () => {
  const second = 'function capDelay(delay: number, limit: number) {\n  const capped = Math.min(delay, limit)\n  report({ delay, capped, limit })\n  return capped\n}'
  const check = '  if (base > MAX_DELAY) return MAX_DELAY'
  const files = [file('a.ts', hunk(1, 1, all('-', `${block}\n${second}`))), file('b.ts', hunk(0, 1, all('+', `${block.replace(`${check}\n`, '')}\none()\ntwo()\nthree()\nfour()\nfive()\nsix()\n${second}`)))]
  const ends = moveEnds(files).get('b.ts')!
  assert.deepEqual(ends.map(({ at, changed, steps }) => [at.start, at.end, changed, tally(steps)]), [[1, 4, [], { removed: 1, added: 0, edited: 0 }], [11, 15, [], { removed: 0, added: 0, edited: 0 }]])
  const sides = buildSides(addTitles(files[1], ends))
  assert.equal(sides.original, `@@\n${check}`)
  assert.deepEqual(sides.oldNos, [undefined, 0])
  assert.deepEqual(sides.newNos, [undefined, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0, 11, 12, 13, 14, 15])
  // Compared up to it, at it and after it.
  assert.deepEqual(partsAt(sides, ends), [{ old: [2, 2], new: [2, 5], step: false }, { old: [2, 3], new: [5, 5], step: true }, { old: [3, 3], new: [5, 19], step: false }])
  // Copied across it, it is left out.
  assert.equal(codeOf(['one', check, 'two', '⇆', 'three'], [4, 0, 5, 0, 6], { startLineNumber: 1, startColumn: 2, endLineNumber: 5, endColumn: 3 }), 'ne\ntwo\nth')
})

test('moved: the old text of an edited line stands above the new one', () => {
  const files = [file('a.ts', hunk(1, 1, all('-', long))), file('b.ts', hunk(1, 1, ` top()\n${all('+', long.replace('250', '500').replace('Math.max', 'most'))}`))]
  const ends = moveEnds(files).get('b.ts')!
  const sides = buildSides(addTitles(files[1], ends))
  assert.deepEqual([sides.oldNos, sides.dropped], [[undefined, 1, 0, 0], [{ at: [3, 5], size: 1 }, { at: [4, 10], size: 1 }]])
  assert.deepEqual(partsAt(sides, ends)[1], { old: [3, 4], new: [5, 6], step: true })
  assert.deepEqual(sameShared(sides, sides, [2]), [1, 2], 'two dropped lines with one number are no other text of the file')
})

test('moved: a changed block in the gap of another one has parts of its own, each line in one part', () => {
  const outer = (gap: string) => `function outer(order, user) {\n  const saved = saveDraft(order, user)\n  report(saved, order.id)\n  const first = firstOf(saved, order)\n  const next = nextOf(first, user)\n  const third = thirdOf(next, first)\n${gap}\n  const left = leaveDesk(order, saved)\n  const more = countMore(left, user)\n  return leavePage(saved, more)\n}`
  const inner = (limit: number) => `  const alpha = readFirst(order, 1)\n  const beta = readSecond(order, 2)\n  const gamma = compute(alpha, ${limit})\n  const delta = readThird(beta, gamma)`
  const files = [file('a.ts', hunk(1, 1, `${all('-', outer('  oldWay(saved)'))}\n keep()`)), file('b.ts', hunk(1, 1, ` top()\n-gone(9)\n${all('+', outer(inner(500)))}\n end()`)), file('c.ts', hunk(1, 1, `${all('-', inner(250))}\n keep()`))]
  const ends = moveEnds(files).get('b.ts')!
  const sides = buildSides(addTitles(files[1], ends))
  assert.deepEqual(sides.original.split('\n'), ['@@', 'top()', 'gone(9)', '  oldWay(saved)', '  const gamma = compute(alpha, 250)', 'end()'])
  assert.deepEqual(sides.newNos, [undefined, 1, 0, 2, 3, 4, 5, 6, 7, 0, 8, 9, 10, 11, 12, 13, 14, 15, 16])
  assert.deepEqual(partsAt(sides, ends), [
    { old: [3, 4], new: [3, 10], step: false }, { old: [4, 5], new: [10, 10], step: true }, // above the title of the block in the gap
    { old: [5, 5], new: [10, 13], step: false }, { old: [5, 6], new: [13, 14], step: true }, { old: [6, 6], new: [14, 19], step: false }
  ])
})

test('moved: the title is a line of its side above the block, with no number of the file', () => {
  const files = [file('a.ts', hunk(10, 10, ` one\n-gone\n${all('-', block)}\n two`)), file('b.ts', hunk(1, 40, all('+', block)))]
  const ends = moveEnds(files)
  const [from, to] = files.map((f) => buildSides(addTitles(f, ends.get(f.path)!)))
  assert.deepEqual([from.oldNos, from.newNos], [[undefined, 10, 11, 0, 12, 13, 14, 15, 16, 17], [undefined, 10, 11]])
  assert.deepEqual(to.newNos, [undefined, 0, 40, 41, 42, 43, 44])
  assert.equal(withoutTitles(from.original), buildSides(files[0]).original)
  // Lines at its start that show as one row of formatting changes: above the first line that shows.
  const span = { id: 'x', old: [12, 13] as [number, number], new: [11, 11] as [number, number], text: ['', ''] as [string, string], spaced: [], sure: false, table: false }
  const both = file('a.ts', hunk(10, 10, ` one\n-gone\n${all('-', block)}\n+function retryDelay(attempt: number) {\n two`))
  assert.deepEqual(buildSides(addTitles(foldSpans(both, [span]), ends.get('a.ts')!)).oldNos, [undefined, 10, 11, undefined, 0, 14, 15, 16, 17])
})

/** What each side of the files shows with moved code folded or hidden: a line's number, `T` for a title, `~` for a dropped line's text, `/` where lines are left out.
 *  `away`: the new place shows what changed. */
function shows(files: ReviewFile[], { fold = false, away = true, pins = {} as Record<string, { side: 'old' | 'new'; from: number; to?: number }[]> } = {}) {
  const ends = moveEnds(files)
  return files.map((f) => {
    const mine = ends.get(f.path) ?? []
    const looks = mine.map((end): EndLook => {
      const elsewhere = end.side === 'old' && away
      const out = leftOut(end, (pins[f.path] ?? []).filter((x) => x.side === end.side), elsewhere)
      return { end, out, open: false, away: elsewhere, title: fold || sizeOf(out) <= end.at.end - end.at.start }
    })
    const sides = buildSides(addTitles(f, mine, looks))
    return (['old', 'new'] as const).map((on) => [on === 'old' ? sides.oldNos : sides.newNos, (on === 'old' ? sides.original : sides.modified).split('\n')] as const).map(([nos, text], i) =>
      nos.flatMap((no, k) => [no === undefined ? '@' : no || (/^[⇄⇆]$/.test(text[k]) ? 'T' : '~'), ...sides.cuts.filter((x) => x.on === (i ? 'new' : 'old') && x.line === k + 1).map((x) => `/${x.size}`)]).join(' '))
  })
}
const sending = `function sendForm(order: Order) {
  const draft = readDraft(order)
  const checked = checkDraft(draft, 250)
  lockForm(order.id)
  track(order.id, 'sent')
  const sent = post(draft, checked)
  report(sent, order.id)
  return leavePage(sent)
}`
const there = (now: string) => [file('a.ts', hunk(1, 1, ` one\n${all('-', sending)}\n two`)), file('b.ts', hunk(1, 1, ` one\n${all('+', now)}\n two`))]

test('moved code hidden or folded: a block that only moved goes at both ends', () => {
  assert.deepEqual(shows(there(sending)), [['@ 1 /9 11', '@ 1 2'], ['@ 1 2', '@ 1 /9 11']])
  assert.deepEqual(shows(there(sending), { fold: true }), [['@ 1 T /9 11', '@ 1 2'], ['@ 1 2', '@ 1 T /9 11']])
  const within = [file('a.ts', hunk(1, 1, ` one\n${all('-', sending)}\n two`), hunk(60, 51, ` three\n${all('+', sending)}`))]
  assert.deepEqual(shows(within), [['@ 1 /9 11 @ 60', '@ 1 2 @ 51 /9']])
})

test('moved code hidden: what changed on the way stays, with a line on each side of it', () => {
  // Line 3 of it is edited and line 5 dropped; one line is added before `report`.
  const now = sending.replace('250', '500').replace("  track(order.id, 'sent')\n", '').replace('  report(', '  log(sent)\n  report(')
  assert.deepEqual(shows(there(now)), [['@ 1 /9 11', '@ 1 2'], ['@ 1 ~ ~ 2', '@ 1 T /1 3 4 5 6 7 8 /2 11']])
  // Where the new place shows nothing, the old one shows what went.
  assert.deepEqual(shows(there(now), { away: false })[0], ['@ 1 T /1 3 4 5 6 7 /3 11', '@ 1 2'])
  // Only dropped lines: they have no line of their own at the new place.
  const dropped = sending.replace("  track(order.id, 'sent')\n", '')
  assert.deepEqual(shows(there(dropped)), [['@ 1 /9 11', '@ 1 2'], ['@ 1 ~ 2', '@ 1 T /3 5 6 /3 10']])
  assert.deepEqual(shows(there(dropped), { away: false })[0], ['@ 1 T /3 5 6 7 /3 11', '@ 1 2'])
})

test('moved code hidden: a line somebody said something about stays', () => {
  const files = there(sending)
  assert.deepEqual(shows(files, { pins: { 'b.ts': [{ side: 'new', from: 5 }, { side: 'old', from: 8 }] } }), [['@ 1 /9 11', '@ 1 2'], ['@ 1 2', '@ 1 T /2 4 5 6 /4 11']])
  assert.deepEqual(shows(files, { pins: { 'a.ts': [{ side: 'old', from: 9, to: 11 }] } })[0], ['@ 1 T /6 8 9 10 11', '@ 1 2'])
  // Beside the block it is not about it.
  assert.deepEqual(shows(files, { pins: { 'b.ts': [{ side: 'new', from: 11 }] } })[1], ['@ 1 2', '@ 1 /9 11'])
})

test('moved code hidden: a deleted file has its old lines on the new side', () => {
  const [a, b] = there(sending)
  const gone = { ...a, status: 'deleted' as const, hunks: [{ ...a.hunks![0], lines: a.hunks![0].lines.filter((l) => l.type === 'del') }] }
  assert.deepEqual(shows([gone, b])[0], ['@', '@ /9'])
  assert.deepEqual(shows([gone, b], { fold: true })[0], ['@', '@ T /9'])
})
