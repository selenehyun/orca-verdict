// A press on the review map while the code still scrolls: the map follows the file in view, and the box under the pointer must stay for its click.
import assert from 'node:assert/strict'

const paths = ['src/api/types/coupon.ts', 'src/api/types/order.ts', 'src/api/types/price.ts',
  'src/lib/money.ts', 'src/lib/tax.ts', 'src/lib/total.ts', 'tests/money.test.ts', 'tests/tax.test.ts', 'tests/total.test.ts']
export const seed = `sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify({
  version: 3, id: 'map-press', title: 'Map press', summary: '', status: 'open', repo: { base: 'main', head: 'x' }, findings: [], notes: [],
  files: paths.map((path, i) => ({ path, status: 'modified', hunks: [{ header: '@@ -1,40 +1,40 @@', lines: [
    { type: 'del', oldNo: 1, text: `export const part = ${i}` }, { type: 'add', newNo: 1, text: `export const part = ${i + 1}` },
    ...Array.from({ length: 39 }, (_, k) => ({ type: 'ctx', oldNo: k + 2, newNo: k + 2, text: `export const line${k} = ${k}` }))
  ] }] }))
}))})`

export async function scene({ ev, cdp, key, mouse, sleep, logs }) {
  const until = async (what, expr) => {
    for (let i = 0; i < 160; i++) { if (await ev(expr)) return; await sleep(50) }
    assert.fail(what)
  }
  const diff = `document.querySelector('.diff')`
  const box = (path) => `document.querySelector('.review-order-box[data-order-focus="file:${path}"]')`
  const reached = `document.querySelector('.review-order-step[aria-current="step"] .review-order-file')?.textContent`
  const inView = `document.querySelector('.review-order-box[aria-current="true"]')?.dataset.orderFocus`
  const name = (path) => path.split('/').at(-1)
  const over = async (el) => {
    const at = await ev(`(() => {
      const el = ${el}
      el.closest('.review-order-box')?.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      return el.contains(document.elementFromPoint(x, y)) && [x, y]
    })()`)
    assert.ok(at, `nothing covers ${el}`)
    await mouse('mouseMoved', ...at, 0, 0)
    return at
  }
  const press = async (at, during) => {
    await mouse('mousePressed', ...at)
    await during()
    await mouse('mouseReleased', ...at, 1, 0)
  }
  const rest = async () => {
    for (let last, same = 0; same < 5; await sleep(50)) {
      const now = await ev(`${diff}.scrollTop`)
      same = now === last ? same + 1 : 0
      last = now
    }
  }
  const go = async (path) => {
    await press(await over(box(path)), () => {})
    await until(`at ${path}`, `${reached} === '${name(path)}'`)
    await rest()
  }

  await until('the review is drawn', `!!${diff}?.querySelector('.view-line') && !!document.querySelector('[data-order-focus="toggle"]')`)
  await ev(`document.querySelector('[data-order-focus="toggle"]').click()`)
  await until('the map is open', `!!${box(paths[0])} && document.querySelector('.review-order-map').getAnimations().length === 0`)

  // By the clock, as a person does it: a jump, then a press of 100 ms on another box.
  const lost = []
  const rounds = Number(process.env.ROUNDS ?? 1)
  const target = paths[4]
  for (const rate of [1, 6]) for (const jump of ['key', 'box']) for (const wait of [0, 60, 120, 200, 300]) for (let n = 0; n < rounds; n++) {
    await go(paths[0])
    await cdp('Emulation.setCPUThrottlingRate', { rate })
    if (jump === 'key') await key('J', 'KeyJ', 8)
    else await press(await over(box(paths[8])), () => {})
    const at = await over(box(target))
    await sleep(wait)
    await press(at, () => sleep(100))
    await sleep(rate === 1 ? 100 : 300) // the click is handled
    if (await ev(reached) !== name(target)) lost.push(`${jump} ${wait} ms, ${rate}x: ${await ev(reached)}`)
    await cdp('Emulation.setCPUThrottlingRate', { rate: 1 })
  }
  console.log(`lost ${lost.length} of ${20 * rounds}`, JSON.stringify(lost))

  // The same without the clock: the code reaches another file while the button is down.
  const follow = async (file) => {
    await ev(`${diff}.scrollTop += ${diff}.querySelector('.file[aria-label="${file}"]').getBoundingClientRect().top - ${diff}.getBoundingClientRect().top`)
    await until(`the map follows to ${file}`, `${inView} === 'file:${file}'`)
  }
  const wrong = []
  for (const [what, from, el, want] of [
    ['a box', paths[0], box(paths[4]), paths[4]],
    ['the label of the box in view', paths[4], `${box(paths[4])}.querySelector('small')`, paths[4]],
    ['a step', paths[0], `document.querySelector('.review-order-step:last-child')`, paths[6]]
  ]) {
    await go(from)
    await ev(`(window.__clicks = 0, window.__count ??= (addEventListener('click', () => { window.__clicks++ }, true), true))`)
    await press(await over(el), () => follow(paths[2]))
    await sleep(200)
    const got = [await ev('window.__clicks'), await ev(reached)]
    if (JSON.stringify(got) !== JSON.stringify([1, name(want)])) wrong.push(`${what}: ${JSON.stringify(got)}`)
  }

  // The keyboard stays on its box, and Enter goes to its file.
  await go(paths[0])
  await ev(`(window.__box = ${box(paths[4])}).focus()`)
  await follow(paths[2])
  if (!await ev(`document.activeElement === window.__box && window.__box.isConnected`)) wrong.push('the focused box is another element')
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await until('Enter goes to the file', `${reached} === '${name(paths[4])}'`)
  assert.deepEqual([lost, wrong], [[], []])
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS map press at ${await ev('innerWidth')} px`)
}
