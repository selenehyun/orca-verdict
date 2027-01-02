import assert from 'node:assert/strict'

const paths = [
  'src/api/types/coupon.ts', 'src/api/types/order.ts', 'src/lib/money.ts',
  'src/services/order/application/checkout.ts', 'src/services/order/application/refund.ts',
  'src/services/order/domain/coupon.ts', 'src/services/order/domain/price.ts',
  'src/services/order/domain/rounding.ts', 'src/services/stock/reserve.ts',
  'src/views/cart/CartSummary.tsx', 'tests/order/coupon.test.ts', 'pnpm-lock.yaml'
]
const review = {
  version: 4, id: 'gh-selenehyun-verdict-sandbox-1', title: 'Coupon discounts', summary: '', status: 'open',
  findings: [], notes: [],
  github: {
    url: 'https://github.com/selenehyun/verdict-sandbox/pull/1', owner: 'selenehyun', repo: 'verdict-sandbox', number: 1,
    headSha: 'b2b6a19efede89fc0a0c473b46cc38c4828a4d1b', baseSha: 'be5bdf9b0471079676c50ed16a21e412bd9c4fe4'
  },
  files: paths.map((path, index) => ({
    path, status: 'modified',
    hunks: [{ header: index < 2 ? '@@ -1,82 +1,82 @@' : '@@ -1,2 +1,2 @@', lines: [
      { type: 'ctx', oldNo: 1, newNo: 1, text: 'export function price(total: number) {' },
      { type: 'del', oldNo: 2, text: '  return total' },
      { type: 'add', newNo: 2, text: '  return total - coupon' },
      // Keep the first viewport within an API file when the model responds.
      ...(index < 2 ? Array.from({ length: 80 }, (_, i) => ({ type: 'ctx', oldNo: i + 3, newNo: i + 3, text: `  const part${i} = total` })) : [])
    ] }]
  }))
}

const domain = 'src/services/order/domain'
const domainOrder = ['rounding.ts', 'coupon.ts', 'price.ts'].map((name) => `${domain}/${name}`)
const core = [...paths.slice(2, 5), ...domainOrder, paths[8]]
export const seed = `sessionStorage.setItem('review-document', ${JSON.stringify(JSON.stringify(review))})
Object.defineProperty(window, '__handlers', { configurable: true, set(handlers) {
  Object.defineProperty(window, '__handlers', { configurable: true, value: handlers })
  handlers['review.order'] = async () => ({ result: { steps: [{ id: 1, name: 'Reordered logic', reason: 'Read rounding first.', paths: ${JSON.stringify(core)}, bundles: [] }] } })
} })`

export async function scene({ ev, cdp, key, click, sleep, logs }) {
  const until = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    const ui = await ev(`[document.activeElement?.outerHTML.slice(0, 200), document.querySelector('.ph')?.innerText, ...[...document.querySelectorAll('.tree-folder')].map((el) => el.title)]`)
    throw Error(`Timed out: ${expr} (${JSON.stringify(ui)})`)
  }
  const toggle = `document.querySelector('[data-anchor="files.viewToggle"]')`
  const enter = async () => {
    const event = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }
    await cdp('Input.dispatchKeyEvent', { ...event, type: 'keyDown' })
    await cdp('Input.dispatchKeyEvent', { ...event, type: 'keyUp' })
  }
  const map = `document.querySelector('[data-order-focus="toggle"]')`
  const folder = `document.querySelector('.tree-folder[title="src/api/types"]')`
  const firstKey = 'file.src/api/types/coupon.ts'
  const all = '[...document.querySelectorAll(".plist .frow")]'
  const current = 'document.querySelector(".plist .frow.cur")?.dataset.anchor'
  const diffScroll = 'document.querySelector(".diff").scrollTop'
  const openList = async () => {
    await until(`!!${toggle}`)
    if (await ev('document.body.classList.contains("list-collapsed")')) await key('b', 'KeyB')
    await until('!document.body.classList.contains("list-collapsed")')
  }

  await openList()
  assert.equal(await ev('!!document.querySelector(".file-tree")'), false, 'list by default')
  const before = await ev(diffScroll)
  await ev(`${toggle}.focus()`)
  await enter()
  await until(`!!${folder}`)
  assert.equal(await ev(`document.activeElement === ${toggle}`), true, 'keyboard focus stays on the switch')
  assert.equal(await ev(diffScroll), before, 'switching keeps the diff in place')

  await ev(`${folder}.focus()`)
  await enter()
  await until(`${folder}?.ariaExpanded === "false"`)
  assert.equal(await ev(`document.activeElement === ${folder}`), true, 'keyboard focus stays on the folded folder')
  await until('Object.values(JSON.parse(sessionStorage.getItem("mem") || "{}")).some((x) => Object.entries(x?.orderExpanded ?? {}).some(([key, open]) => key.startsWith("tree:") && open === false))')
  await cdp('Page.reload')
  await openList()
  await until(`${folder}?.ariaExpanded === "false"`)
  assert.equal(await ev(`${all}.some((row) => row.dataset.anchor === ${JSON.stringify(firstKey)})`), false, 'view and folder fold survive reopening')

  const press = async (el) => {
    const center = `(() => {
      const el = ${el}
      if (!el) return null
      const r = el.getBoundingClientRect()
      const x = r.left + r.width / 2, y = r.top + r.height / 2
      return el.contains(document.elementFromPoint(x, y)) ? [x, y] : null
    })()`
    // While the diff still scrolls, the map is drawn anew for the file in view: a press that is under way then makes no click.
    for (let last, same = 0; same < 4;) {
      await until(center)
      const now = JSON.stringify([await ev(center), await ev(diffScroll)])
      same = now === last ? same + 1 : 0
      last = now
      await sleep(50)
    }
    const [x, y] = await ev(center)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await click(x, y)
  }
  await press(map)
  await press(`document.querySelector('.review-order-box[data-order-focus="file:src/api/types/coupon.ts"]')`)
  await until(`${folder}?.ariaExpanded === "true" && ${current} === ${JSON.stringify(firstKey)}`)
  assert.equal(await ev(`(() => {
    const row = document.querySelector('.plist .frow.cur').getBoundingClientRect()
    const list = document.querySelector('.plist').getBoundingClientRect()
    return row.top >= list.top && row.bottom <= list.bottom
  })()`), true, 'the map opens the closed folder and reveals the file')

  await ev(`${map}.click()`)
  await ev(`for (const id of [...document.querySelectorAll('.review-order-groups > .review-order-group > button[aria-expanded="false"]')].map((step) => step.parentElement.dataset.orderGroup)) {
    document.querySelector('[data-order-group="' + id + '"] > button').click()
  }`)
  const order = await ev(`${all}.map((row) => row.dataset.anchor)`)
  assert.deepEqual(order, paths.map((path) => `file.${path}`))
  await ev('document.activeElement.blur()')
  for (const next of order.slice(1)) {
    await key('J', 'KeyJ', 8)
    await until(`${current} === ${JSON.stringify(next)}`)
  }
  // Before this check, a jump from the map took the person from the conversation to the files.
  await ev(`document.querySelector('[data-anchor="tab.conversation"]').click()`)
  await press(map)
  await press(`document.querySelector('.review-order-box[data-order-focus="file:src/api/types/order.ts"]')`)
  await until(`document.querySelector('.review-order-step[aria-current="step"] .review-order-file')?.textContent === 'order.ts'`)
  assert.equal(await ev(`document.querySelector('.tab[aria-selected="true"]').dataset.anchor`), 'tab.conversation', 'the map leaves the chosen tab, as in the list')
  await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
  const domainFolder = `document.querySelector('.tree-folder[title="${domain}"]')`
  await ev(`${domainFolder}.click()`)
  await until(`(() => {
    const fold = ${domainFolder}
    return fold?.ariaExpanded === 'false' && Object.values(JSON.parse(sessionStorage.getItem('mem') || '{}')).some((x) => x?.orderExpanded?.[fold.dataset.anchor] === false)
  })()`)
  await ev(`document.querySelector('.diff').scrollTop = 0`)
  await ev(`orca.settings.set('cursorLevel', 'normal')`)
  await until(`document.querySelector('[data-order-group="step:1"] > button')?.title === 'Read rounding first.'`)
  await openList()
  assert.equal(await ev(`${domainFolder}?.ariaExpanded`), 'false', 'the folder stays closed when the model changes its first file')
  await ev(`${domainFolder}.click()`)
  assert.deepEqual(await ev(`${all}.map((row) => row.dataset.anchor).filter((path) => path.startsWith('file.${domain}/'))`), domainOrder.map((path) => `file.${path}`))
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log(`PASS files tree at ${await ev('innerWidth')} px`)
}
