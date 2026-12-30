// The choice between the changed pictures and all, in a file's box and at full width over the whole review: invented pictures, answered in
// place of the worker. PICTURES_OUT=<folder> takes the pictures for a pull request, PICTURES_BENCH=1 measures 60 pairs.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Runs in the page before anything else. `__hold(name)`: answers for that story wait until `__letGo(name)`. `__reads`: what was read.
 *  In sessionStorage: `many` stories of ProductCard, with `every` all changed, `tall` px high; `gif`: the picture file is animated, with the same
 *  first frame; `slow`: a comparison for the counts alone answers 1.5 s late; `silent`: the one for ProductCard / sale never does, with 2 only
 *  while it is shown. */
function seed() {
  const set = (name) => Number(sessionStorage.getItem(name))
  const kinds = {
    OrderSummary: { empty: 'same', default: 'same', vip: 'changed', coupon: 'same', clock: 'unstable', shipping: 'changed', many: 'same', random: 'unstable', refund: 'new', long: 'same', tax: 'same', gift: 'same', paid: 'same' },
    Receipt: { default: 'same', paid: 'same', late: 'unstable', refund: 'same' },
    ProductCard: { default: 'same', sale: 'changed', soldout: 'same' }
  }
  const many = set('many'), high = set('tall')
  if (many) kinds.ProductCard = Object.fromEntries(Array.from({ length: many }, (_, i) => [`story ${i + 1}`, set('every') || i % 10 === 9 ? 'changed' : 'same']))
  const screens = Object.entries(kinds).flatMap(([file, stories]) => Object.entries(stories).map(([name, kind]) => ({
    path: `src/${file}.stories.tsx`, name, ...(kind === 'new' ? {} : { base: `${file}/${name}/${kind}.base` }), head: `${file}/${name}/${kind}.head`, ...(kind === 'unstable' ? { unstable: true } : {})
  })))
  const draw = (title, side, kind) => {
    const [w, h] = many ? [1200, high || 800] : [640, 400]
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = canvas.getContext('2d')
    if (high) { // its change is far down
      g.fillStyle = '#eee'; g.fillRect(0, 0, w, h)
      if (side === 'head' && kind !== 'same') { g.fillStyle = '#080'; g.fillRect(200, h * .7, 300, 60) }
      kind = 'same'
    }
    g.scale(w / 640, (high ? 800 : h) / 400)
    g.fillStyle = '#f6f6f7'; g.fillRect(0, 0, 640, 400)
    g.fillStyle = '#fff'; g.fillRect(170, 60, 300, 280)
    g.fillStyle = '#1c1c1f'
    g.font = '600 20px sans-serif'; g.fillText(title, 190, 100)
    g.font = '16px sans-serif'; g.fillText('2 items', 190, 140); g.fillText('$48.00', 400, 140); g.fillText('Shipping', 190, 180)
    if (kind !== 'same' && side === 'head') { g.fillStyle = '#c9eed3'; g.fillRect(392, 162, 66, 26); g.fillStyle = '#1a7f37'; g.fillText('Free', 400, 180) } else g.fillText('$4.99', 400, 180)
    // A pixel nobody sees: such a pair is compared, not known by its bytes.
    if (side === 'head') { g.fillStyle = '#f5f6f7'; g.fillRect(2, 2, 1, 1) }
    g.fillStyle = '#1f6feb'; g.fillRect(190, 280, 260, 36)
    g.fillStyle = '#fff'; g.fillText('Pay now', 290, 304)
    return { data: canvas.toDataURL() }
  }
  // How many pairs are open at once, and the most there were.
  window.__at = window.__most = 0
  const Real = window.Worker, later = window.setTimeout
  window.setTimeout = (fn, ms, ...args) => later(fn, set('silent') && ms === 30_000 ? 3000 : ms, ...args)
  if (many || set('silent')) window.Worker = class {
    constructor(...args) {
      this.real = new Real(...args)
      this.real.onmessage = (e) => (this.done(), later(() => this.onmessage?.(e), this.late ? 1500 : 0))
      this.real.onerror = (e) => this.onerror?.(e)
    }
    done() { if (this.on) window.__at--; this.on = false }
    postMessage(message) {
      if (!Array.isArray(message) || !message[0]?.startsWith?.('data:')) return this.real.postMessage(message) // the code editor's
      this.late = set('slow') && !message[2]
      if (this.late) window.__late = message[1]
      this.on = true
      window.__most = Math.max(window.__most, ++window.__at)
      if (message[1] === window.__silent && (set('silent') === 1 || set('silent') === 2 && message[2])) window.__unanswered = (window.__unanswered ?? 0) + 1
      else this.real.postMessage(message)
    }
    terminate() { this.done(); this.real.terminate() }
  }
  const gates = {}
  const drawn = {}
  window.__hold = (name) => { gates[name] = {}; gates[name].wait = new Promise((go) => { gates[name].go = go }) }
  window.__letGo = (name) => { gates[name]?.go(); delete gates[name] }
  const decode = HTMLImageElement.prototype.decode
  HTMLImageElement.prototype.decode = async function () {
    if (gates['soldout decode'] && this.src === drawn['ProductCard/soldout/same.head']?.data) {
      window.__decodingSoldout = true
      await gates['soldout decode'].wait
    }
    return decode.call(this)
  }
  for (const name of JSON.parse(sessionStorage.getItem('hold') ?? '[]')) window.__hold(name)
  window.__reads = []
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'file.picture': async ({ path, ref }) => {
        window.__reads.push(path)
        await gates[path]?.wait
        return { ...draw('Empty cart', ref.startsWith('a') ? 'head' : 'base', set('gif') ? 'same' : 'changed'), ...(set('gif') ? { moves: true } : {}) }
      },
      'screens.find': async () => ({ projects: [{ key: 'k'.repeat(40), project: '', files: Object.fromEntries(Object.keys(kinds).map((file) => [`src/${file}.tsx`, [`src/${file}.stories.tsx`]])), making: { state: 'made', screens } }] }),
      'screens.picture': async ({ name }) => {
        window.__reads.push(name)
        const [file, story, rest] = name.split('/'), [kind, side] = rest.split('.')
        await gates[`${file}/${story}`]?.wait
        await gates[`${file}/${story}.${side}`]?.wait
        await gates.all?.wait
        drawn[name] ??= draw(file, side, kind)
        if (name === 'ProductCard/sale/changed.head') window.__silent = drawn[name].data
        return drawn[name]
      }
    })
  } })
}

export async function scene({ ev, cdp, key, sleep, logs, OUT, name }) {
  const out = process.env.PICTURES_OUT
  const shot = async (stage, to = out ?? OUT) => writeFileSync(join(to, `changed-pictures-${stage}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr, why = expr, tries = 120) => {
    for (let i = 0; i < tries; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    await shot('failed', OUT)
    throw new Error(`Timed out: ${why}\n${await ev(`document.querySelector('.wide .screens, .screens')?.innerText`)}\n${logs.slice(-6).join('\n')}`)
  }
  const file = (n) => `.file[aria-label="${n.includes('.') ? n : `src/${n}.tsx`}"]`
  const box = (n) => `${file(n)} .screens`
  const wide = '.wide .screens'
  const at = (where, anchor) => `${where} [data-anchor^="screens.${where === wide ? 'full.' : ''}${anchor}:"]`
  const press = (where) => ev(`document.querySelector(${JSON.stringify(where)}).click(); true`)
  const text = (where) => ev(`document.querySelector(${JSON.stringify(where)})?.innerText.replace(/\\s+/g, ' ').trim()`)
  /** What the box shows: its title, its place among the chosen, the two choices, and whether both pictures are there. */
  const state = (where) => ev(`(() => { const e = document.querySelector(${JSON.stringify(where)}); return [e.querySelector('.screens-name b').textContent, e.querySelector('.screens-position')?.textContent, [...e.querySelectorAll('.screens-choice .seg')].map((x) => x.textContent.trim()).join(' | ')] })()`)
  const is = async (where, title, position, choice) => {
    const want = JSON.stringify([title, position, choice])
    let got
    for (let i = 0; i < 120; i++, await sleep(50)) if ((got = JSON.stringify(await state(where))) === want) return
    await shot('failed', OUT)
    assert.equal(got, want)
  }
  const pictures = (where, n) => wait(`document.querySelectorAll(${JSON.stringify(`${where} .screens-shot img`)}).length === ${n}`)
  const focused = () => ev('document.activeElement.dataset.anchor')
  const said = () => ev(`[...document.querySelectorAll('.question-status [data-kind]')].map((x) => x.textContent).join(' // ')`)
  const load = async (hold = []) => {
    await ev(`sessionStorage.setItem('hold', ${JSON.stringify(JSON.stringify(hold))}); true`)
    await cdp('Page.reload')
    await wait(`!!document.querySelector('${file('ProductCard')} [data-anchor^="screens:"]') && !!document.querySelector('.view-line')`)
    await sleep(400)
  }
  const seeded = (values) => ev(`(() => { for (const x of ['many', 'every', 'tall', 'gif', 'slow', 'silent']) sessionStorage.removeItem(x); for (const [k, v] of Object.entries(${JSON.stringify(values)})) sessionStorage.setItem(k, v) })(); true`)
  const about = (where) => ev(`document.querySelector('${where} .screens-position').title`)
  const open = async (n) => {
    if (await ev(`document.querySelector('${file(n)} [data-anchor^="screens:"]').ariaExpanded !== 'true'`)) await press(`${file(n)} [data-anchor^="screens:"]`)
    await ev(`document.querySelector('${file(n)}').scrollIntoView({ block: 'start' }); true`)
  }
  const fits = async (where) => assert.deepEqual(await ev(`(() => {
    const box = document.querySelector(${JSON.stringify(where)}), all = [...box.querySelectorAll('.screens-head :is(.btn, .segmented, .screens-position)')].map((x) => x.getBoundingClientRect()), r = box.getBoundingClientRect()
    const over = all.some((a, i) => all.some((b, j) => i < j && a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5))
    return [box.scrollWidth > box.clientWidth, over, all.some((a) => a.left < r.left || a.right > r.right || !a.width)]
  })()`), [false, false, false], `${where}: every control is in the box, over no other`)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${seed})()` })

  if (process.env.PICTURES_BENCH) {
    await seeded({ many: 60 })
    await load(['all'])
    await open('ProductCard')
    const used = async () => (await cdp('Runtime.getHeapUsage')).usedSize / 1048576
    // Drawn before, so that only the reading and comparing is measured.
    await ev(`window.__letGo('all'); Promise.all([...Array(60).keys()].flatMap((i) => ['base', 'head'].map((side) => window.__handlers['screens.picture']({ name: 'ProductCard/story ' + (i + 1) + '/' + (i % 10 === 9 ? 'changed' : 'same') + '.' + side })))).then(() => (window.__hold('all'), true))`)
    const before = await used()
    await press(at(box('ProductCard'), 'wide'))
    await ev(`window.__start = performance.now(); window.__letGo('all'); true`)
    let most = 0
    while (await ev(`document.querySelector('.wide .screens-position').textContent.includes('비교 중')`)) most = Math.max(most, await used())
    console.log('60 pairs of 1200 × 800:', JSON.stringify({ ms: await ev('Math.round(performance.now() - window.__start)'), pictures: await text(at(wide, 'all')), before: Math.round(before), most: Math.round(most), after: Math.round(await used()) }))
    return
  }

  // ---- The box of a file ----
  await load()
  await open('OrderSummary')
  const order = box('OrderSummary')
  await is(order, 'OrderSummary / vip', '1 / 3', '변경 3 | 전체 13')
  await pictures(order, 2)
  await sleep(300)
  await fits(order)
  await shot('box')
  assert.match(await text(`${order} .screens-foot`), /이미지 2개/)
  const tall = await ev(`document.querySelector('${order}').offsetHeight`)
  await press(at(order, 'next'))
  await is(order, 'OrderSummary / shipping', '2 / 3', '변경 3 | 전체 13')
  await press(at(order, 'next'))
  await is(order, 'OrderSummary / refund', '3 / 3', '변경 3 | 전체 13')
  await press(at(order, 'next'))
  await is(order, 'OrderSummary / vip', '1 / 3', '변경 3 | 전체 13')
  assert.match(await said(), /OrderSummary \/ vip, 이미지 3개 중 1번째/)
  await press(at(order, 'all'))
  await is(order, 'OrderSummary / vip', '3 / 13', '변경 3 | 전체 13')
  await press(at(order, 'next'))
  await is(order, 'OrderSummary / coupon', '4 / 13', '변경 3 | 전체 13')
  await press(at(order, 'next'))
  await is(order, 'OrderSummary / clock', '5 / 13', '변경 3 | 전체 13')
  assert.equal(await ev(`getComputedStyle(document.querySelector('${order} .screens-foot')).visibility`), 'hidden', 'nothing is left out')

  // The choice is the review's: the next file has it too. There no picture changed.
  await open('Receipt')
  const receipt = box('Receipt')
  await is(receipt, 'Receipt / default', '1 / 4', '변경 0 | 전체 4')
  await pictures(receipt, 2)
  const same = await ev(`document.querySelector('${receipt}').offsetHeight`)
  await press(at(receipt, 'changed'))
  await is(receipt, 'Receipt', '0 / 0', '변경 0 | 전체 4')
  assert.equal(await text(`${receipt} .screens-none`), '변경된 이미지가 없어요.')
  assert.equal(await ev(`document.querySelector('${receipt}').offsetHeight`), same, 'the box keeps its height')
  await fits(receipt)
  await sleep(300)
  await shot('none')
  // The one that is not of the choice made room for the next that is.
  await open('OrderSummary')
  await is(order, 'OrderSummary / shipping', '2 / 3', '변경 3 | 전체 13')
  await pictures(order, 2)
  assert.equal(await ev(`document.querySelector('${order}').offsetHeight`), tall)

  // ---- Full width, over the files ----
  await press(at(order, 'wide'))
  await is(wide, 'OrderSummary / shipping', 'PR 전체에서 2 / 5', '변경 5 | 전체 21')
  assert.equal(await text(`${wide} .screens-path`), 'src/OrderSummary.tsx')
  await fits(wide)
  const arrow = at(wide, 'next')
  await ev(`document.querySelector(${JSON.stringify(arrow)}).focus(); true`)
  const next = async () => {
    await key('Enter', 'Enter')
    await cdp('Input.dispatchKeyEvent', { type: 'char', text: '\r' })
  }
  await next()
  await is(wide, 'OrderSummary / refund', 'PR 전체에서 3 / 5', '변경 5 | 전체 21')
  await next()
  await is(wide, 'ProductCard / sale', 'PR 전체에서 4 / 5', '변경 5 | 전체 21')
  assert.equal(await text(`${wide} .screens-path`), 'src/ProductCard.tsx')
  assert.equal(await focused(), 'screens.full.next:', 'the focus stays on the arrow over the border of a file')
  await wait(`[...document.querySelectorAll('.question-status [data-kind]')].some((x) => x.textContent.startsWith('ProductCard / sale, src/ProductCard.tsx, 이미지 5개 중 4번째'))`, 'title, file and place are said')
  await pictures(wide, 2)
  await wait(`!!document.querySelector('${wide} .screens-paint')`)
  await sleep(300)
  await fits(wide)
  await shot('border')
  await next()
  await is(wide, 'empty-cart.png', 'PR 전체에서 5 / 5', '변경 5 | 전체 21')
  await next()
  await is(wide, 'OrderSummary / vip', 'PR 전체에서 1 / 5', '변경 5 | 전체 21')
  await press(at(wide, 'previous'))
  await press(at(wide, 'previous'))
  await is(wide, 'ProductCard / sale', 'PR 전체에서 4 / 5', '변경 5 | 전체 21')
  await press(at(wide, 'all'))
  await is(wide, 'ProductCard / sale', 'PR 전체에서 19 / 21', '변경 5 | 전체 21')
  await press(at(wide, 'changed'))
  // Back at the file of the picture, whose box was never opened: at its button.
  await key('Escape', 'Escape')
  await wait(`document.querySelector('.wide').hidden && document.activeElement.dataset.anchor === 'screens:src/ProductCard.tsx'`)
  const inView = (where) => ev(`(() => { const r = document.querySelector('${where}').getBoundingClientRect(), d = document.querySelector('.diff').getBoundingClientRect(); return r.top >= d.top - 1 && r.top < d.bottom - 100 })()`)
  await sleep(300)
  assert.ok(await inView(file('ProductCard')), 'the file of the picture is in view')
  assert.equal(await ev(`!!document.querySelector('${box('ProductCard')}')`), false, 'no box opened by itself')
  // And at its box where that is open.
  await open('ProductCard')
  await is(box('ProductCard'), 'ProductCard / sale', '1 / 1', '변경 1 | 전체 3')
  await press(at(box('ProductCard'), 'wide'))
  await press(at(wide, 'previous'))
  await is(wide, 'OrderSummary / refund', 'PR 전체에서 3 / 5', '변경 5 | 전체 21')
  await press('[data-anchor="wide.close"]')
  await wait(`document.activeElement.dataset.anchor === 'screens.wide:src/OrderSummary.tsx'`)
  await is(order, 'OrderSummary / refund', '3 / 3', '변경 3 | 전체 13')
  await sleep(300)
  assert.ok(await inView(order), 'the box of the picture is in view')

  // ---- Results that arrive late ----
  await sleep(500) // the choices are saved 300 ms after a change
  await load(['OrderSummary/vip', 'ProductCard/soldout.base', 'ProductCard/soldout.head'])
  await ev(`document.querySelector('.diff').scrollTop = 0; true`)
  await wait(`!!document.querySelector('${order}')`)
  await press(at(order, 'wide'))
  // Refund was the last one seen. All but the held ones are compared; only the progress says more is to come.
  await is(wide, 'OrderSummary / refund', '비교 중 19 / 21', '변경 | 전체 21')
  await fits(wide)
  await sleep(300)
  await shot('comparing')
  assert.ok(await ev(`window.__reads.length > 0`))
  // A held one can be gone to. It turns out the same and stays; nothing around it moves, and its arrow is the same button.
  await press(at(wide, 'next'))
  await is(wide, 'ProductCard / sale', '비교 중 19 / 21', '변경 | 전체 21')
  await press(at(wide, 'next'))
  await is(wide, 'ProductCard / soldout', '비교 중 19 / 21', '변경 | 전체 21')
  const places = () => ev(`[...document.querySelectorAll('${wide} .screens-head :is(.btn, .segmented)')].filter((x) => !x.matches('.screens-views')).map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.width].map(Math.round).join() }).join(' ')`)
  const were = await places()
  await ev(`window.__letGo('OrderSummary/vip'); true`)
  await is(wide, 'ProductCard / soldout', '비교 중 20 / 21', '변경 | 전체 21')
  // Start showing the head while the count still waits for the base. Keep the decode pending through the count.
  await wait(`['base', 'head'].every((side) => window.__reads.includes('ProductCard/soldout/same.' + side))`)
  await ev(`window.__arrow = document.querySelector(${JSON.stringify(arrow)}); window.__hold('soldout decode'); window.__letGo('ProductCard/soldout.head'); true`)
  await wait('window.__decodingSoldout', 'the head is being decoded for display')
  await ev(`window.__letGo('ProductCard/soldout.base'); true`)
  await wait(`document.querySelector('${wide} .screens-position').textContent.startsWith('PR 전체에서')`)
  const counted = await state(wide)
  await ev(`window.__letGo('soldout decode'); true`)
  await pictures(wide, 2)
  await shot('settled')
  const settled = ['ProductCard / soldout', 'PR 전체에서 – / 5', '변경 5 | 전체 21']
  assert.deepEqual([counted, await state(wide)], [settled, settled], 'the count is correct during and after decoding')
  assert.equal(await places(), were, 'no control moves when the counts come')
  assert.equal(await ev(`window.__arrow === document.querySelector(${JSON.stringify(arrow)})`), true, 'a press on the arrow is not lost to a result')
  await press(at(wide, 'next'))
  await is(wide, 'empty-cart.png', 'PR 전체에서 5 / 5', '변경 5 | 전체 21')
  await press(at(wide, 'next'))
  await is(wide, 'OrderSummary / vip', 'PR 전체에서 1 / 5', '변경 5 | 전체 21')
  await press(at(wide, 'previous'))
  await is(wide, 'empty-cart.png', 'PR 전체에서 5 / 5', '변경 5 | 전체 21')
  await key('Escape', 'Escape')

  // Closed, it compares no more.
  await load(['all'])
  await ev(`document.querySelector('.diff').scrollTop = 0; true`)
  await wait(`!!document.querySelector('${order}')`)
  await press(at(order, 'wide'))
  await wait(`document.querySelector('.wide .screens-position')?.textContent.includes('비교 중') && window.__reads.length > 0`)
  await sleep(300)
  await ev(`window.__file = document.querySelector('${order}'); true`)
  await key('Escape', 'Escape')
  await ev(`for (const s of document.querySelectorAll('.diff')) s.style.visibility = 'visible'; window.__letGo('all'); true`)
  await sleep(800)
  assert.equal(await ev(`window.__reads.some((x) => x.startsWith('ProductCard/default'))`), false, 'a file whose box is closed is not read once full width closed')

  // A new commit under full width: the picture of the own file stays, and all that is new is compared again.
  await press(at(order, 'wide'))
  await is(wide, 'OrderSummary / vip', 'PR 전체에서 1 / 5', '변경 5 | 전체 21')
  await press(at(wide, 'previous'))
  await is(wide, 'empty-cart.png', 'PR 전체에서 5 / 5', '변경 5 | 전체 21')
  const reads = await ev(`window.__reads.filter((x) => x === 'assets/empty-cart.png').length`)
  await ev(`(() => { const r = JSON.parse(window.__text); r.github.headSha = 'c'.repeat(40); window.__replace(JSON.stringify(r)) })(); true`)
  await wait(`window.__reads.filter((x) => x === 'assets/empty-cart.png').length > ${reads}`)
  await wait(`document.querySelector('${wide} .screens-name b')?.textContent === 'empty-cart.png' && document.querySelectorAll('${wide} .screens-shot img').length === 2`)
  await key('Escape', 'Escape')

  // An animated picture whose file changed stays among the changed ones, also when its first frame is the same.
  await sleep(500)
  await seeded({ gif: 1, silent: 1 })
  await load()
  await open('OrderSummary')
  await press(at(order, 'wide'))
  // And a comparison that never answers gives its place back: it is not compared, and is counted with the changed ones on both sides.
  await is(wide, 'OrderSummary / vip', 'PR 전체에서 1 / 5', '변경 5 | 전체 21')
  assert.match(await about(wide), /변경 5개 \(비교하지 못한 이미지 1개\)/)
  await press(at(wide, 'previous'))
  await is(wide, 'empty-cart.png', 'PR 전체에서 5 / 5', '변경 5 | 전체 21')
  assert.match(await ev(`document.querySelector('${wide}').ariaLabel`), /첫 장면만 비교했고 같아요/)
  await key('Escape', 'Escape')

  // Back at a folded file, which has neither a box nor a button: at its name.
  const cart = file('assets/empty-cart.png')
  await press(`${cart} .file-head .name`)
  await wait(`document.querySelector('${cart} .file-head .name').ariaExpanded === 'false'`)
  await open('OrderSummary')
  await press(at(order, 'wide'))
  await press(at(wide, 'previous'))
  await is(wide, 'empty-cart.png', 'PR 전체에서 5 / 5', '변경 5 | 전체 21')
  await key('Escape', 'Escape')
  await wait(`document.activeElement === document.querySelector('${cart} .file-head .name')`, 'the name of the folded file has the focus')
  await press(`${cart} .file-head .name`)

  // Compared for the counts and as the one shown at once, and only the latter never answers: what the other found stays.
  await sleep(500)
  await seeded({ silent: 2 })
  await load(['ProductCard/sale'])
  await open('OrderSummary')
  await press(at(order, 'wide'))
  await wait(`document.querySelector('${wide} .screens-position')?.textContent === '비교 중 20 / 21'`)
  await ev(`sessionStorage.setItem('slow', '1'); window.__letGo('ProductCard/sale'); true`)
  await wait('window.__silent && window.__late === window.__silent', 'it is compared for the counts')
  for (let i = 0; i < 5 && (await state(wide))[0] !== 'ProductCard / sale'; i++) await press(at(wide, 'next'))
  await wait('window.__unanswered === 1', 'and as the one shown')
  await sleep(3500)
  await is(wide, 'ProductCard / sale', 'PR 전체에서 4 / 5', '변경 5 | 전체 21')
  assert.doesNotMatch(await about(wide), /비교하지 못한/)
  assert.equal(await ev('window.__unanswered'), 1, 'it is not asked again and again')
  await key('Escape', 'Escape')

  // More pictures than are kept come in while one side of a pair is awaited: its other side is not dropped.
  await sleep(500)
  await seeded({ many: 40, every: 1 })
  await load(['ProductCard/story 5.head'])
  await open('ProductCard')
  await press(at(box('ProductCard'), 'wide'))
  await wait(`document.querySelector('${wide} .screens-position')?.textContent === '비교 중 57 / 58'`)
  await ev(`window.__letGo('ProductCard/story 5.head'); true`)
  await wait(`document.querySelector('${wide} .screens-position').textContent.startsWith('PR 전체에서')`)
  assert.doesNotMatch(await about(wide), /비교하지 못한/)
  assert.ok(await ev('window.__most > 1'), 'small pairs are compared side by side')
  await key('Escape', 'Escape')

  // Long pictures. One comparison for the counts ends after the one of the picture shown: that one keeps the place of its first change.
  await sleep(500)
  await seeded({ many: 6, every: 1, tall: 6000 })
  const others = [1, 3, 4, 5, 6].map((n) => `ProductCard/story ${n}`)
  await load(others) // the second one was seen last
  await key('Escape', 'Escape') // the person is here: the place read before is held no more
  await open('ProductCard')
  const card = box('ProductCard')
  // It is read only near the screen, and what is drawn above it moves it away.
  const cropped = `(document.querySelector('${card}').scrollIntoView({ block: 'center' }), document.querySelector('${card} .screens-crop')?.scrollTop > 0)`
  await wait(cropped)
  await press(at(card, 'wide'))
  await ev(`sessionStorage.setItem('slow', '1'); window.__letGo('ProductCard/story 3'); true`)
  await wait('window.__late', 'the next one is compared for the counts')
  await press(at(wide, 'next'))
  await wait(`document.querySelector('${wide} .screens-crop')?.scrollTop > 0`)
  await ev(`window.__lost = 0; new MutationObserver(() => { if (!document.querySelector('${wide} .screens-crop')) window.__lost++ }).observe(document.querySelector('${wide}'), { subtree: true, childList: true, attributes: true }); true`)
  await sleep(2500)
  assert.equal(await ev('window.__lost'), 0, 'the long picture stays at its first change')
  // Pairs this large are open one at a time, beside the one shown.
  await ev(`sessionStorage.removeItem('slow'); ${JSON.stringify(others)}.forEach(window.__letGo); true`)
  await wait(`document.querySelector('${wide} .screens-position').textContent.startsWith('PR 전체에서')`, 'the remaining large pairs are counted', 600)
  assert.doesNotMatch(await about(wide), /비교하지 못한/)
  assert.ok(await ev('window.__most <= 2'), 'large pairs are not compared side by side')
  await key('Escape', 'Escape')

  // The box under a file's head stays where it is over a redraw: a long picture keeps its scroll.
  await wait(cropped)
  await ev(`(() => { const e = document.querySelector('${card} .screens-crop'); e.scrollTop = 40; window.__crop = e })(); true`)
  await sleep(100)
  await ev(`document.querySelector('${file('OrderSummary')} .file-head .name').click(); true`)
  await sleep(300)
  assert.deepEqual(await ev(`(() => { const e = document.querySelector('${card} .screens-crop'); return [e === window.__crop, e.scrollTop] })()`), [true, 40], 'the box below a head keeps its scroll over a redraw')
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC') || l.includes('not compared') || l.includes('not read')), [])
}
