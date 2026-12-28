// The lines a diff skips, opened from the `@@` row (PERSIST=1 node scripts/shots/real.mjs off sample unified|split gaps, and GH=remote with sandbox-pr1 for what a
// pull request takes no comment on): invented code. src/checkout.ts skips 9 lines before its first hunk, then 5, then 55, with a line more on the new
// side from the second hunk on; docs/notes.txt is below the screen, where the colours of the code do not read it yet.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const steps = ['reserve', 'charge', 'receipt', 'ship', 'thank', 'close']
const checkout = `import { post } from './http'
import { ratesFor } from './rates'
import { log } from './log'
import type { Cart, Order } from './types'

const RETRIES = 2
const PAUSE = 200

/** Turns a cart into a paid order. */
export async function checkout(id: string, currency: string) {
  const cart = await loadCart(id)
  const total = cart.items.reduce(sum, 0)
  if (!total) return empty(cart)
  const rate = await ratesFor(currency)
  const tax = total * rate.tax
  const shipping = shippingOf(cart, rate)
  const coupon = cart.coupon ?? none
  log('checkout', cart.id)
  log('total', total)
  log('tax', tax)
  const order = await createOrder(cart)
  return pay(order, total)
}
${steps.map((name) => `
/** One step after the payment, tried again when it fails. */
export async function ${name}(order: Order) {
  for (let i = 0; i <= RETRIES; i++) {
    const done = await post('/${name}', { order: order.id })
    if (done.ok) return done
    log('${name} again', i)
  }
  throw new Error('${name}')
}`).join('\n')}

export const all = [${steps.join(', ')}]
export const last = 'close'
`.split('\n')
const limits = Array.from({ length: 34 }, (_, i) => `Limit ${i + 1}: ${(i + 1) * 100} orders an hour`)
const edits = { 'src/checkout.ts': { 12: ['  const total = sumOf(cart.items, currency)'], 22: ['  const paid = await pay(order, total + tax)', '  return paid'], 82: ["  throw new Error('close failed')"] }, 'docs/limits.txt': Object.fromEntries([2, 9, 16, 23, 30].map((no) => [no, [`Limit ${no}: ${no * 125} orders an hour`]])), 'docs/notes.txt': { 2: ['Note two'], 20: ['Note twenty'] } }

/** The new text and the hunks of some lines replaced, with two lines around each as they are. */
function change(path, base) {
  const head = []
  const hunks = []
  let end = 0
  base.forEach((text, i) => {
    const no = i + 1
    const now = edits[path][no]
    if (Object.keys(edits[path]).some((at) => Math.abs(at - no) <= 2)) {
      if (no !== end + 1 || !hunks.length) hunks.push({ lines: [] })
      end = no
      hunks.at(-1).lines.push(...(now ? [{ type: 'del', oldNo: no, text }, ...now.map((line, k) => ({ type: 'add', newNo: head.length + 1 + k, text: line }))] : [{ type: 'ctx', oldNo: no, newNo: head.length + 1, text }]))
    }
    head.push(...(now ?? [text]))
  })
  for (const hunk of hunks) {
    const [was, is] = ['oldNo', 'newNo'].map((side) => hunk.lines.filter((l) => l[side]))
    hunk.header = `@@ -${was[0].oldNo},${was.length} +${is[0].newNo},${is.length} @@`
  }
  return { file: { path, status: 'modified', hunks }, base: base.join('\n'), head: head.join('\n') }
}
const files = [change('src/checkout.ts', checkout), change('docs/limits.txt', limits), change('docs/notes.txt', Array.from({ length: 24 }, (_, i) => `Note ${i + 1}`))]

/** The review the page opens with, and what the worker reads of its files. */
export function seed(github) {
  const review = { version: 3, title: 'Charge the tax with the order', summary: '', status: 'open', files: files.map((x) => x.file), findings: [], notes: [], ...(github
    ? { github: { url: 'https://github.com/selenehyun/verdict-sandbox/pull/1', owner: 'selenehyun', repo: 'verdict-sandbox', number: 1, headSha: 'b2b6a19efede89fc0a0c473b46cc38c4828a4d1b', baseSha: 'be5bdf9b0471079676c50ed16a21e412bd9c4fe4' } }
    : { repo: { base: 'b'.repeat(40), head: 'a'.repeat(40), headSha: 'a'.repeat(40), mergeBase: 'b'.repeat(40) } }) }
  return `sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify(review))})
  window.__texts = ${JSON.stringify(Object.fromEntries(files.map((x) => [x.file.path, [x.base, x.head]])))}
  window.__reads = []
  Object.defineProperty(window, '__handlers', { configurable: true, set(handlers) {
    Object.defineProperty(window, '__handlers', { value: handlers, writable: true, configurable: true })
    handlers['file.read'] = async ({ path, ref }) => {
      __reads.push(path)
      if (window.__failRead && path === 'docs/notes.txt') throw new Error(__failRead)
      return { text: __texts[path][ref.includes('...') || /^(b{40}|d{40}|be5b)/.test(ref) ? 0 : 1] }
    }
  } })`
}

export async function scene({ ev, cdp, click, drag, key, sleep, OUT, name, logs, github }) {
  const split = name.includes('split')
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const got = await ev(expr)
      if (got) return got
      await sleep(100)
    }
    throw new Error(`Timed out: ${expr}\n${await ev('document.body.innerText.slice(0, 1500)')}\n${logs.join('\n')}`)
  }
  const capture = async (stage) => writeFileSync(join(OUT, `gaps-${name}-${stage}.png`), Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const section = (path) => `[...document.querySelectorAll('section.file')].find((x) => x.ariaLabel === '${path}')`
  const file = 'src/checkout.ts', plain = 'docs/notes.txt'
  /** The names of the buttons of a gap, those that show and take a press. */
  const buttons = (path, k) => ev(`[...${section(path)}.querySelectorAll('.gap-btn')].filter((b) => b.dataset.anchor.startsWith('gap.${path}.${k}.')).filter((b) => { const at = b.getBoundingClientRect(); return document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)?.closest('button') === b }).map((b) => b.ariaLabel)`)
  const press = async (path, k, what) => {
    const sel = `[data-anchor="gap.${path}.${k}.${what}"]`
    const at = await wait(`(() => { const b = document.querySelector('${sel}')?.getBoundingClientRect(); return b?.width && { x: b.x + b.width / 2, y: b.y + b.height / 2 } })()`)
    await click(at.x, at.y)
    await sleep(700)
  }
  /** What a side shows, top to bottom: each line's number and text. */
  const lines = (path, side = 'modified') => ev(`(() => {
    const on = ${section(path)}.querySelector('.editor.${side}')
    const top = (x) => Math.round(x.getBoundingClientRect().top)
    const nos = new Map([...on.querySelectorAll('.margin .line-numbers')].map((x) => [top(x), x.textContent]))
    return [...on.querySelectorAll('.lines-content > .view-lines > .view-line')].sort((a, b) => top(a) - top(b)).map((x) => [nos.get(top(x)) ?? '', x.textContent.replaceAll('\\u00a0', ' ')]).filter(([no, text]) => no || /^(@@|Fold|Can't)/.test(text)) // without the rest of a wrapped line
  })()`)
  const numbers = async (path, side) => (await lines(path, side)).map(([no]) => Number(no))
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const at = (text) => ev(`(() => { const x = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)}) && !x.closest('.line-delete'))?.getBoundingClientRect(); return x && [x.left + 30, x.top + x.height / 2] })()`)
  const tall = (height) => cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height, deviceScaleFactor: 1, mobile: false })
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await wait(`document.querySelectorAll('.gap-btn').length > 4`)
  await sleep(1500)

  if (github) {
    // GitHub takes no comment on an opened line: none is offered, the "+" says why, and a question can still be asked.
    await press(file, 1, 'all')
    const select = async (from, to) => {
      await drag(await at(from), [(await at(to))[0] + 60, (await at(to))[1]])
      await wait(`document.querySelector('.gh-sel button')?.checkVisibility()`)
      return ev(`[...document.querySelectorAll('.gh-sel button')].map((b) => b.ariaLabel)`)
    }
    assert.ok((await select('const cart = await', 'const total = sumOf')).includes('Comment'))
    assert.ok(!(await select('const coupon', "log('checkout'")).includes('Comment'))
    const [x, y] = await at("log('checkout'")
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 20, y })
    const [left, top] = await wait(`(() => { const b = document.querySelector('.editor.modified .gh-plus')?.getBoundingClientRect(); return b && Math.abs(b.top + b.height / 2 - ${y}) < 8 && [b.left + b.width / 2, b.top + b.height / 2] })()`)
    await click(left, top)
    await wait(`document.body.innerText.includes('GitHub takes no comment on lines outside its diff')`)
    await wait(`document.querySelector('.gh-compose .gh-where')?.textContent.includes('18')`)
    assert.equal(await ev(`!!document.querySelector('.gh-compose [data-send="comment"]')`), false)
    await ev(`document.querySelector('.gh-compose textarea').focus()`)
    await cdp('Input.insertText', { text: 'Why is this logged?' })
    await sleep(300)
    await capture('ask')
    // Folded under the box, its text stays at hand under the file's header.
    await press(file, 1, 'all')
    assert.equal(await ev(`${section(file)}.querySelector('.gh-top .gh-compose textarea')?.value`), 'Why is this logged?')
    await press(file, 1, 'all')
    assert.equal(await ev(`${section(file)}.querySelector('.track .gh-compose textarea')?.value`), 'Why is this logged?')
    assert.deepEqual(logs.filter((x) => x.startsWith('EXC')), [])
    console.log(`PASS gaps ${name} github`)
    process.exit(0)
  }

  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) }) }
  const tab = async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }) }
  const readsOf = (path) => ev(`__reads.filter((x) => x === '${path}').length`)
  const rowOf = async (path, text) => (await lines(path)).find(([, x]) => x.includes(text))?.[1]

  // Closed: the row is as it was, and nothing was read for it.
  assert.equal(await ev(`${section(plain)}.querySelectorAll('.gap-btn').length`), 1, 'drawn a screen ahead')
  assert.equal(await readsOf(plain), 0, 'nothing is read for the buttons')
  await ev(`window.__failRead = 'git merge-base failed: Command failed: git merge-base ${'b'.repeat(40)} ${'a'.repeat(40)}\\nfatal: Not a valid commit name ${'b'.repeat(40)}'`)
  await tall(2600)
  await sleep(700)
  assert.deepEqual(await buttons(file, 0), ['Show 9 hidden lines'])
  assert.deepEqual(await buttons(file, 1), ['Show 5 hidden lines'])
  assert.deepEqual(await buttons(file, 2), ['Show the first 20 hidden lines', 'Show the last 20 hidden lines', 'Show 55 hidden lines'])
  assert.deepEqual(await buttons(plain, 1), ['Show 13 hidden lines'])
  assert.deepEqual(await numbers(file), [0, ...range(10, 14), 0, ...range(20, 25), 0, ...range(81, 85)])
  const reads = await readsOf(file)
  assert.equal(reads, 2, 'each side once, for its colours')
  await capture('closed')

  // One gap opens under its row, with the numbers of both sides, and closes again. The text read for the colours is used.
  await press(file, 1, 'all')
  assert.deepEqual(await numbers(file), [0, ...range(10, 14), 0, ...range(15, 25), 0, ...range(81, 85)])
  assert.equal(await rowOf(file, 'Fold'), 'Fold 5 lines')
  assert.deepEqual(await buttons(file, 1), ['Fold 5 lines'])
  assert.deepEqual((await lines(file)).find(([no]) => no === '17'), ['17', '  const coupon = cart.coupon ?? none'])
  await capture('opened')
  await press(file, 1, 'all')
  assert.deepEqual(await numbers(file), [0, ...range(10, 14), 0, ...range(20, 25), 0, ...range(81, 85)])

  // Steps come from both ends until what is left opens at once. The old side is one line behind there.
  await press(file, 2, 'down')
  await press(file, 2, 'up')
  const open = [0, ...range(10, 14), 0, ...range(20, 45), 0, ...range(61, 85)]
  assert.deepEqual(await numbers(file), open)
  if (split) assert.deepEqual(await numbers(file, 'original'), [0, ...range(10, 14), 0, ...range(20, 44), 0, ...range(60, 84)])
  assert.deepEqual(await buttons(file, 2), ['Show 15 hidden lines'])
  assert.equal(await readsOf(file), reads, 'a version is read once')
  await capture('steps')

  // The review is written again, as for an answer: the lines stay open. The change itself is what it was.
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings.push({ id: 'f', file: '${file}', line: 22, severity: 'warning', title: 'The tax is charged twice', message: 'Seeded.', thread: [] }); window.__replace(JSON.stringify(r)) })()`)
  await wait(`!!document.querySelector('.card')`)
  await sleep(700)
  assert.deepEqual(await numbers(file), open)
  assert.deepEqual(await ev(`[...${section(file)}.querySelectorAll('.plus, .minus')].slice(0, 2).map((x) => x.textContent).sort()`), ['+4', '−3'])
  // Its history is asked about by the number the line had.
  await ev("window.__of = []; window.__handlers['history.find'] = async (input) => (__of.push(input.line), { rows: [] })")
  for (let i = 0; i < 5 && !(await ev('__of.length')); i++) { // the new card can still move the lines
    await click(...await at("post('/reserve'"))
    await sleep(400)
    await key('t', 'KeyT')
    await sleep(600)
  }
  assert.deepEqual(await ev('__of'), [28])
  await key('Escape', 'Escape')

  // Focus view keeps what the person opened, and the row moves over the lines when all are open: the code being read stands still.
  await key('f', 'KeyF')
  await sleep(900)
  assert.deepEqual((await numbers(file)).filter((n) => n > 25 && n < 81), [...range(26, 45), ...range(61, 80)])
  await key('f', 'KeyF')
  await sleep(900)
  await tall(500)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await wait(`(() => { const d = document.querySelector('main.diff'), b = document.querySelector('[data-anchor="gap.${file}.2.all"]')?.getBoundingClientRect(); if (b?.width && b.top < 420) return true; d.scrollTop += 60; return false })()`)
  await sleep(700)
  const place = await ev(`(() => { const x = [...document.querySelectorAll('.editor.modified .view-line')].map((x) => [x.textContent, x.getBoundingClientRect().top]).filter(([, y]) => y > 200).sort((a, b) => a[1] - b[1])[0]; return x })()`)
  assert.ok(place)
  await press(file, 2, 'all')
  const now = await ev(`[...document.querySelectorAll('.editor.modified .view-line')].filter((x) => x.textContent === ${JSON.stringify(place[0])}).map((x) => x.getBoundingClientRect().top)`)
  assert.ok(now.some((y) => Math.abs(y - place[1]) <= 1), `the code being read stood still: ${place} ${now}`)

  // Without a finding all files are open again.
  await ev(`(() => { const r = JSON.parse(window.__text); r.findings = []; window.__replace(JSON.stringify(r)) })()`)

  // Why a gap does not open stands in its row, and another press tries again. A text of another version never shows.
  await tall(2600)
  await sleep(500)
  await press(plain, 1, 'all')
  const closed = [0, ...range(1, 4), 0, ...range(18, 22)]
  assert.deepEqual(await numbers(plain), closed)
  assert.match(await rowOf(plain, "Can't"), /^Can't show these lines: the commit is not/) // the rest can be on a wrapped line
  assert.match(await ev(`(({ title, ariaDescription }) => title || ariaDescription)(document.querySelector('[data-anchor="gap.${plain}.1.all"]'))`), /^Show 13 hidden lines\nCan't show these lines: the commit is not on this computer\ngit merge-base failed: .*\nfatal: Not a valid commit name b+$/)
  await capture('failed')
  await ev(`window.__failRead = undefined; window.__kept = __texts['${plain}']; __texts['${plain}'] = __kept.map((x) => 'One more\\n' + x)`)
  await press(plain, 1, 'all')
  assert.match(await rowOf(plain, "Can't"), /another version/)
  assert.deepEqual(await numbers(plain), closed)

  // By keyboard: Tab reaches the button, Enter opens, and the first opened line has the focus. A later commit closes everything.
  await ev(`${section(plain)}.querySelector('.file-head button:last-of-type').focus()`)
  for (let i = 0; i < 12 && !(await ev(`!!document.activeElement.closest('.gap-btn')`)); i++) { await tab(); await sleep(60) }
  assert.equal(await ev('document.activeElement.ariaLabel'), 'Show 13 hidden lines')
  await ev(`(() => { __texts['${plain}'] = __kept; const r = JSON.parse(window.__text); r.repo.headSha = r.repo.head = 'c'.repeat(40); r.repo.base = r.repo.mergeBase = 'd'.repeat(40); window.__replace(JSON.stringify(r)) })()`)
  await sleep(900)
  assert.deepEqual(await numbers(file), [0, ...range(10, 14), 0, ...range(20, 25), 0, ...range(81, 85)], 'a new commit closes the gaps')
  await ev(`document.querySelector('[data-anchor="gap.${plain}.1.all"]').focus()`)
  await enter()
  await wait(`${section(plain)}.querySelector('.view-lines').textContent.includes('Note\\u00a010')`)
  await sleep(500)
  assert.deepEqual(await numbers(plain), [0, ...range(1, 4), 0, ...range(5, 22)])
  assert.equal(await ev(`!!document.activeElement.closest('.editor.modified') && !document.activeElement.closest('.gap-btn')`), true)
  assert.deepEqual(logs.filter((x) => x.startsWith('EXC') && !x.startsWith('EXC Error: Soft Assertion Failed')), [])
  console.log(`PASS gaps ${name}`)
  process.exit(0)
}
