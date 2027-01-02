// A press on the review map while the code still scrolls or news comes in: the button under the pointer stays as it is, for its click.
import assert from 'node:assert/strict'

const core = ['src/lib/money.ts', 'src/order/application/checkout.ts', 'src/order/application/refund.ts',
  'src/order/domain/coupon.ts', 'src/order/domain/price.ts', 'src/order/domain/rounding.ts', 'src/stock/reserve.ts']
const paths = ['src/api/types/coupon.ts', 'src/api/types/order.ts', 'src/api/types/price.ts', ...core, 'tests/money.test.ts', 'tests/tax.test.ts']
const [first, second, third] = paths
const last = paths.at(-1)
export const seed = `sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify({
  version: 4, id: 'map-press', title: 'Map press', summary: '', status: 'open', findings: [], notes: [],
  github: {
    url: 'https://github.com/selenehyun/verdict-sandbox/pull/1', owner: 'selenehyun', repo: 'verdict-sandbox', number: 1,
    headSha: 'b2b6a19efede89fc0a0c473b46cc38c4828a4d1b', baseSha: 'be5bdf9b0471079676c50ed16a21e412bd9c4fe4'
  },
  files: paths.map((path, i) => ({ path, status: 'modified', hunks: [{ header: '@@ -1,40 +1,40 @@', lines: [
    { type: 'del', oldNo: 1, text: `export const part = ${i}` }, { type: 'add', newNo: 1, text: `export const part = ${i + 1}` },
    ...Array.from({ length: 39 }, (_, k) => ({ type: 'ctx', oldNo: k + 2, newNo: k + 2, text: `export const line${k} = ${k}` }))
  ] }] }))
}))})
Object.defineProperty(window, '__handlers', { configurable: true, set(handlers) {
  Object.defineProperty(window, '__handlers', { configurable: true, value: handlers })
  handlers['review.order'] = () => new Promise((done) => {
    window.__model = () => done({ result: { steps: [{ id: 1, name: 'Reordered logic', reason: 'Read stock first.', paths: ${JSON.stringify(core.toReversed())}, bundles: [] }] } })
  })
} })`

export async function scene({ ev, cdp, mouse, sleep, logs }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 160; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(`${what}: ${expr}`)
  }
  const diff = `document.querySelector('.diff')`
  const boxOf = (name) => `document.querySelector('.review-order-box[data-order-focus="${name}"]')`
  const box = (path) => boxOf(`file:${path}`)
  const step = (id) => `document.querySelector('[data-order-focus="step:${id}"]')`
  const reached = `document.querySelector('.review-order-step[aria-current="step"] .review-order-file')?.textContent`
  const inView = `document.querySelector('.review-order-box[aria-current="true"]')?.dataset.orderFocus`
  const name = (path) => path.split('/').at(-1)
  const over = async (el) => {
    const at = await ev(`(() => {
      const el = ${el}
      el.closest('.review-order-box')?.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect(), x = r.left + Math.min(r.width / 2, 20), y = r.top + r.height / 2
      return el.contains(document.elementFromPoint(x, y)) && [x, y]
    })()`)
    assert.ok(at, `nothing covers ${el}`)
    await mouse('mouseMoved', ...at, 0, 0)
    return at
  }
  const press = async (el, during, leave) => {
    const at = await over(el)
    await mouse('mousePressed', ...at)
    await during?.()
    if (leave) await mouse('mouseMoved', ...leave)
    await mouse('mouseReleased', ...leave ?? at, 1, 0)
  }
  /** The code is at this file, and the scroll event of that place is over. */
  const scroll = async (path) => {
    const off = `(${diff}.querySelector('.file[aria-label="${path}"]').getBoundingClientRect().top - ${diff}.getBoundingClientRect().top)`
    await ev(`${diff}.scrollTop += ${off}`)
    await until(`the code is at ${path}`, `Math.abs(${off}) < 2`)
    await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
  }
  /** From the first file, with the jump there over. */
  const start = async () => {
    await press(box(first))
    await until('at the first file', `${reached} === '${name(first)}' && ${inView} === 'file:${first}'`)
    for (let was, same = 0; same < 5; await sleep(50)) {
      const now = await ev(`${diff}.scrollTop`)
      same = now === was ? same + 1 : 0
      was = now
    }
  }
  const wrong = []
  const opens = async (what, path) => {
    for (let i = 0; i < 40 && await ev(reached) !== name(path); i++) await sleep(50)
    const got = await ev(reached)
    if (got !== name(path)) wrong.push(`${what}: ${got}, not ${name(path)}`)
  }
  const same = (what, got, want) => { if (got !== want) wrong.push(`${what}: ${got}, not ${want}`) }

  await until('the review is drawn', `!!${diff}?.querySelector('.view-line') && !!document.querySelector('[data-order-focus="toggle"]') && !!document.querySelector('.gh-pr')`)
  await ev(`document.querySelector('[data-order-focus="toggle"]').click()`)
  await until('the map is open', `!!${box(first)} && document.querySelector('.review-order-map').getAnimations().length === 0`)
  await cdp('Emulation.setCPUThrottlingRate', { rate: 6 })

  await start()
  await press(box(last), () => scroll(third))
  await opens('a box', last)

  await start()
  await scroll(second)
  await until('the map follows', `${inView} === 'file:${second}'`)
  await press(`${box(second)}.querySelector('small')`, () => scroll(third))
  await opens('the label of the box in view', second)

  await start()
  await press(step(3), () => scroll(third))
  await opens('a step', 'tests/money.test.ts')

  // Let go beside it: nothing opens, and the map catches up.
  await start()
  await press(box(last), () => scroll(third), [1, 1])
  await sleep(300)
  same('the file after a press let go elsewhere', await ev(reached), name(first))
  same('the map after it', await ev(inView), `file:${third}`)

  // The tab is hidden during the press, and the release goes to another one: back here, the map catches up before the pointer moves.
  await start()
  await mouse('mousePressed', ...await over(box(last)))
  await scroll(third)
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' })
  await cdp('Target.activateTarget', { targetId })
  await until('the tab is hidden', 'document.hidden')
  await cdp('Target.closeTarget', { targetId })
  await cdp('Page.bringToFront')
  await until('the tab is back', '!document.hidden')
  for (let i = 0; i < 40 && await ev(inView) !== `file:${third}`; i++) await sleep(50)
  same('the map after the tab was hidden', await ev(inView), `file:${third}`)

  // A press elsewhere holds nothing back: the scrollbar moves the map along.
  await start()
  await press(`document.querySelector('h1')`, async () => {
    await scroll(third)
    same('the map during a press elsewhere', await ev(inView), `file:${third}`)
  })

  await start()
  await ev(`${box(last)}.focus()`)
  await scroll(third)
  same('the focus while the map follows', await ev(`document.activeElement.dataset.orderFocus`), `file:${last}`)
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await opens('Enter', last)

  // The model's order comes during the press, with another file first. Before any file is viewed: those keep their place.
  await start()
  await ev(`orca.settings.set('cursorLevel', 'normal')`)
  await until('the model is asked', `typeof window.__model === 'function'`)
  await press(step(1), async () => {
    await ev('__model()')
    await until('the order is in', `sessionStorage.getItem('mem')?.includes('Reordered logic')`)
    await scroll(third)
  })
  await opens('a step that gets another order', core[0])
  await until('the new order is drawn', `${step(1)}.textContent.includes('Reordered logic')`)

  // GitHub says during the press that the first file of the bundle is viewed.
  await start()
  await ev(`(() => {
    const load = __handlers['gh.load'], stack = __handlers['gh.stack']
    const held = new Promise((done) => { window.__answer = done })
    __handlers['gh.load'] = async (input) => (await held, load(input))
    __handlers['gh.stack'] = (input) => (window.__applied = true, stack(input)) // asked for right after the answer is taken in
    document.querySelector('.gh-pr .icon-btn:last-child').click()
  })()`)
  await press(boxOf('step:1:src/order/application/'), async () => {
    await ev(`__gh.viewed['${core[2]}'] = 'VIEWED'; __answer()`)
    await until('the viewed state is taken in', 'window.__applied')
    await scroll(third)
  })
  await opens('a bundle', core[2])
  await until('the bundle counts it', `${boxOf('step:1:src/order/application/')}.textContent.includes('1/2')`)

  assert.deepEqual(wrong, [])
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS map press at ${await ev('innerWidth')} px`)
}
