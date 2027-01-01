import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { captureInit, open, root, virtual } from '../../../../design/marketing/src/browser.mjs'
import { fonts, tools } from '../capture.mjs'
import { REVIEW_EXT } from '../../../../src/build.mjs'
import { sidebarCss, sidebarHtml } from './sidebar-view.mjs'
import { orderImages } from '../order-images.mjs'
import { change, movedFiles, pictureFiles, review, history } from '../data.mjs'
import { Finder } from '../../../../src/symbols-thread.mjs'

const work = process.argv[2]
const sidebar = JSON.parse(readFileSync(join(work, 'sidebar.json')))
const { title } = sidebar
const [total, shipping] = movedFiles('src/total.ts')
const vat = 'export function taxFor(region: string): number {\n  return region === "EU" ? 0.2 : 0\n}\n'
const old = "import { subtotal } from './subtotal'\n\nexport function price(cart: Cart) {\n  const net = subtotal(cart.items)\n  return net * (1 + TAX_RATE)\n}\n"
const now = old.replace("import { subtotal }", "import { taxFor } from './tax'\nimport { subtotal }").replace('net * (1 + TAX_RATE)', 'net + net * taxFor(cart.region)')
const cart = 'export function subtotal(items: Item[]) {\n  return items.reduce((sum, item) => sum + item.price, 0)\n}\n'
const sold = cart.replace('  return items.reduce', '  const sold = items.filter((item) => item.qty > 0)\n  return sold.reduce')
  .replace('sum + item.price', 'sum + item.qty * item.price')
const files = [total, shipping, ...pictureFiles(), change('src/price.ts', old, now, 40), change('src/subtotal.ts', cart, sold, 40)]
const rec = JSON.parse(readFileSync(join(root, 'scripts/shots/readme-pr.rec.json')))
const { headSha, baseSha, owner, repo, number, url } = rec.pr
const github = { owner, repo, number, url, headSha, baseSha, baseRef: 'main' }
const data = review({ title, summary: undefined, files, github, repo: { base: baseSha, head: headSha, headSha, mergeBase: baseSha } })
rec.pr = { ...rec.pr, title, pending: undefined, body: 'Waive shipping for VIP orders and update checkout totals.' }
rec.threads = []
rec.posts = []
rec.viewed = Object.fromEntries(files.map(({ path }) => [path, 'UNVIEWED']))
const file = 'intro' + REVIEW_EXT
virtual.set('/.shots/main.js', readFileSync(join(work, 'main.js')))
virtual.set('/scripts/shots/' + file, JSON.stringify(data))
virtual.set('/scripts/shots/intro.rec.json', JSON.stringify(rec))

const browser = await open(work, { local: true })
const W = 738, H = 516
const trim = 'kbd, [data-slot="keys"], [data-anchor="bar.send"] > .inline-flex, #ask-keys { display: none !important }'
const shop = { 'src/price.ts': now, 'src/tax.ts': vat, 'src/subtotal.ts': sold }
const finder = new Finder({ tree: async () => Object.keys(shop), read: async (paths) => paths.map(path => shop[path]), grep: async (names) => Object.keys(shop).filter(path => names.some(name => shop[path].includes(name))) }, { types: true })
const el = (selector) => `document.querySelector(${JSON.stringify(selector)})`
const btn = (text, selector = 'button') => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(b => b.checkVisibility() && b.innerText.trim() === ${JSON.stringify(text)})`
const part = (path) => `section.file[aria-label="${path}"]`
const anchor = (name) => el(`[data-anchor="${name}"]`)
const titleAt = [[0, 'Open a pull request'], [4.5, 'Read the diff'], [10, 'See the type'], [14, 'Line history'], [19, 'Start a review'], [25, 'Before and after'], [30, 'Ask about the code'], [35.5, 'Submit the review']]
const marks = [], pointer = [{ time: 0, duration: 0, at: [312, 285] }]
for (const name of ['open-dark', 'passed-dark', 'running-dark']) {
  const asset = `editor/pr-row/${name}.png`
  virtual.set('/' + asset, readFileSync(join(root, asset)))
}
const stills = [2.15, 8.8, 12.5, 17.8, 23.4, 28.5, 34.9, 39.3]

try {
  const pictures = await orderImages(browser, 'dark', 2)
  const p = await browser.page({ width: W, height: H, scale: 2, init: captureInit('2026-12-18T09:05:00Z', trim) + `{
    window.__lookup = []; window.__asked = [];
    const pictures = ${JSON.stringify(pictures)}, history = ${JSON.stringify(history)}
    let handlers
    Object.defineProperty(window, '__handlers', { get: () => handlers, set: (next) => { handlers = Object.assign(next, {
      'file.picture': async ({ ref }) => ({ data: pictures[ref === ${JSON.stringify(headSha)} ? 1 : 0] }),
      'symbols.find': input => new Promise(done => __lookup.push({ input, done })),
      'history.find': async () => ({ rows: history }),
      'history.line': async () => ({ row: history[0] }),
      'history.patch': async () => ({ path: 'src/price.ts', on: [6], hunks: [] }),
      'history.threads': async () => ({ threads: [] }),
      'agent.attach': async () => ({ workspace: { id: 'ws1', name: 'shop' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } }),
      'agent.ask': async input => (__asked.push(input), { path: 'live', agent: 'claude', terminalId: 't1', workspace: { id: 'ws1', name: 'shop' } })
    }) } })
  }` })
  const t = tools(p)
  const size = [W, H]
  let at = pointer[0].at
  function keep(time, png) {
    const image = `shot-${marks.length}.png`
    writeFileSync(join(work, image), png)
    marks.push({ time, image })
  }
  async function frame(time) {
    const { data } = await p.cdp('Page.captureScreenshot')
    keep(time, Buffer.from(data, 'base64'))
  }
  async function snap(time, label) {
    console.log(time, label)
    await p.still()
    if (await p.ev(`[...document.querySelectorAll('kbd, [data-slot="keys"]')].some(e => e.checkVisibility())`)) throw new Error(label + ': visible shortcuts')
    keep(time, await p.shot())
  }
  async function move(time, target, duration = .55) {
    at = (typeof target === 'string' ? await t.middle(target) : target).slice(0, 2)
    if (at[0] < 0 || at[0] > W || at[1] < 0 || at[1] > H) throw new Error('Pointer outside the film: ' + target)
    pointer.push({ time, duration, at })
    await t.mouse('mouseMoved', at)
    return at
  }
  async function click(time, target, duration) {
    await move(time, target, duration)
    pointer.at(-1).tap = true
    await t.mouse('mousePressed', at)
    await t.mouse('mouseReleased', at)
  }

  const afterPaint = 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))'
  const glide = (x) => x * x * (3 - 2 * x)
  async function motion(start, duration, set) {
    const count = Math.ceil(duration * 25)
    for (let i = 1; i <= count; i++) {
      const q = i / count
      await p.ev(set(glide(q)))
      await p.ev(afterPaint)
      await frame(start + duration * q)
    }
  }
  async function visible(selector, y = 116, travel) {
    const [start, end] = await p.ev(`(() => {
      const d = document.querySelector('.diff'), e = ${el(selector)}
      if (!e) throw new Error(${JSON.stringify(selector)})
      const top = Math.max(0, d.scrollTop + e.getBoundingClientRect().top - ${y})
      return [d.scrollTop, Math.min(top, d.scrollHeight - d.clientHeight)]
    })()`)
    const scrollTo = (q) => `document.querySelector('.diff').scrollTop = ${start + q * (end - start)}`
    if (travel) await motion(...travel, scrollTo)
    else await p.ev(scrollTo(1))
    await p.still()
  }
  async function selection(time, text, tail) {
    const a = await t.word(text, text.split(' ')[0]), b = await t.word(text, tail)
    const from = [a[2] + 1, a[1]], to = [b[3] + 2, b[1]]
    await move(time, from)
    await p.drag(from, to)
    at = to
    pointer.push({ time: time + .48, duration: .48, at })
    await t.until(el('.gh-sel'))
  }
  async function type(time, text) {
    for (const [i, chunk] of text.match(/.{1,8}/g).entries()) {
      await t.type(chunk)
      await frame(time + i * .105)
    }
  }
  try {
    await p.go(`/scripts/shots/index.html?file=${file}&gh=remote&rec=intro.rec.json&home=1&level=off&mode=unified&theme=dark&locale=en&color=purple&director=off`)
    await t.until(anchor('btn.ghSubmit'))
    await fonts(p)
    await t.press(anchor('tab.files'))
    await t.until(el('.moved-go'))
    await t.press(anchor('header.list'))
    await snap(0, 'First look at the code')
    virtual.set('/film-opening.png', readFileSync(join(work, marks[0].image)))
    await p.ev(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(sidebarCss)} }));
      document.body.append(Object.assign(document.createElement('div'), { id: 'film-plate', innerHTML: '<img src="/film-opening.png" alt="">' }),
        Object.assign(document.createElement('aside'), { id: 'film-sidebar', innerHTML: ${JSON.stringify(sidebarHtml(sidebar.tree))} })); true`)
    await p.until(`[...document.querySelectorAll('#film-sidebar img, #film-plate img')].every(i => i.complete && i.naturalWidth)`, 'PR icons')
    const panelAt = (q) => `document.querySelector('#film-sidebar').style.transform = 'translateX(${(1 - q) * 310}px)';
      document.querySelector('#film-plate img').style.width = '${W - q * 310}px'; true`
    await motion(.85, .4, panelAt)
    await snap(1.3, 'Pull requests sidebar')
    await click(2.27, el(`#film-sidebar [data-pr="${sidebar.row}"]`))
    await p.ev(`document.querySelector('#film-sidebar').innerHTML = ${JSON.stringify(sidebarHtml(sidebar.active))}`)
    await snap(2.37, 'Selected pull request')
    await motion(2.45, .45, q => panelAt(1 - q))
    await p.ev(`document.querySelector('#film-sidebar').remove(); document.querySelector('#film-plate').remove()`)
    await snap(2.95, 'Room for the diff')
    const moved = el(part('src/total.ts') + ' .moved-go')
    const scrollWas = await p.ev(`document.querySelector('.diff').scrollTop`)
    await click(7.5, moved)
    await t.until(`document.activeElement?.matches(${JSON.stringify(part('src/shipping.ts') + ' .moved-place')})`)
    await p.ev(`document.querySelector('.diff').scrollTop = ${scrollWas}`)
    await visible(part('src/shipping.ts'), 116, [7.55, .55])
    await snap(8.16, 'Moved shipping calculation')

    await visible(part('src/price.ts'), 116, [9.37, .59])
    await snap(10, 'Price calculation')
    const keyword = await t.word('taxFor(cart.region)', 'taxFor')
    await move(11.02, keyword)
    const i = await t.until(`__lookup.findIndex(x => x.input.want === 'type') + 1`) - 1
    const kind = await finder.type(await p.ev(`__lookup[${i}].input.spot`))
    await p.ev(`__lookup[${i}].done(${JSON.stringify(kind)})`)
    await t.until(`[...document.querySelectorAll('.monaco-hover')].some(x => x.innerText.includes('region: string'))`)
    await snap(11.42, 'Type on hover')

    await move(14.0, [W - 49, 75])
    await p.key('Escape', 'Escape')
    await t.until(`![...document.querySelectorAll('.monaco-hover')].some(x => x.checkVisibility())`)
    await snap(14, 'Back to the changed line')
    await selection(14.83, 'return net + net * taxFor(cart.region)', 'region')
    await snap(15.31, 'Selected line')
    await click(16.0, el('.gh-sel [aria-keyshortcuts="T"]'))
    await t.until(el('.line-history .lh-commit'))
    await snap(16.15, 'Line history')

    await click(18.85, el('.line-history [aria-label="Close"]'))
    await t.until(`!document.querySelector('.line-history')`)
    const line = await t.word('return net + net * taxFor(cart.region)', 'return')
    await move(19.28, [line[0], line[1]])
    await t.until(el('.gh-plus'))
    await snap(19.3, 'Add a line comment')
    await click(19.94, el('.gh-plus'))
    await t.until(el('.gh-compose textarea'))
    await snap(20.1, 'Comment box')
    await type(20.5, 'Can we test a cart outside the EU?')
    await click(22.0, btn('Start a review'))
    await t.until(`window.__gh.threads().some(t => t.comments.some(c => c.state === 'PENDING'))`)
    await t.until(`document.body.innerText.includes('1 pending')`)
    await snap(22.18, 'Pending comment')

    await visible(part('src/ui/OrderSummary.tsx'), 116, [24.4, .56])
    await snap(25, 'Order summary')
    await click(26.05, el('[data-anchor^="screens:"]'))
    await t.until(`document.querySelectorAll('.screens .screens-shot img').length >= 2 && document.querySelector('.screens').innerText.includes('changed area')`)
    await visible(part('src/ui/OrderSummary.tsx') + ' .screens', 150)
    await snap(26.25, 'Before and after')

    await visible(part('src/subtotal.ts'), 116, [29.4, .56])
    await snap(30, 'Read the selected code')
    await selection(30.65, 'const sold = items.filter((item) => item.qty > 0)', 'qty')
    await snap(31.13, 'Selected code')
    await click(31.65, el('.gh-sel [aria-keyshortcuts="?"]'))
    await t.until(el('.gh-compose textarea'))
    await snap(31.77, 'Question box')
    await type(31.86, 'Can a quantity be below zero?')
    await click(32.87, btn('Ask', '.gh-compose button'))
    await t.until('window.__asked.length')
    await p.ev(`__handlers['ask.replies'] = async ({ ids }) => ({ replies: Object.fromEntries(ids.map(id => [id, {
      text: 'Only from a broken import. Refunds use a negative price.', at: '', agentId: 'claude'
    }])) }), true`)
    await t.until(`document.querySelector('.gh-asked')?.innerText.includes('broken import')`)
    await p.ev(`for (const tell of window.__on?.['agent.status.changed'] ?? []) tell({ terminalId: 't1', state: 'done' })`)
    if (await p.ev(`!!document.querySelector('.walk .narration')?.checkVisibility()`)) throw new Error('A walkthrough is open')
    await visible('.gh-asked', 175)
    await snap(33.32, 'Answer under the code')

    await click(36.25, anchor('btn.ghSubmit'))
    await t.until(el('.gh-submit'))
    await snap(36.4, 'Submit dialog')
    await click(38.04, el('.gh-submit button.primary'))
    await t.until(`!document.querySelector('.gh-submit') && window.__gh.writes.some(m => m.op === 'submit') && window.__gh.threads().some(t => t.comments.some(c => c.state === 'SUBMITTED'))`)
    await visible(part('src/price.ts') + ' .gh-thread', 160)
    await t.until(`document.querySelector('section[aria-label="src/price.ts"] .gh-thread')?.innerText.includes('Can we test a cart outside the EU?')`)
    await snap(38.27, 'Published comment')
    const errors = p.errors.filter(e => !e.startsWith('Canceled'))
    if (errors.length) throw new Error(errors.join('\n'))
    console.log(await browser.version())
    writeFileSync(join(work, 'timeline.json'), JSON.stringify({ size, titleAt, stills, marks, pointer }))
  } catch (error) {
    console.error(await p.ev(`document.body.innerText.slice(0, 2600)`))
    writeFileSync(join(work, 'failed.png'), await p.shot())
    throw error
  } finally { await p.close() }
} finally { browser.close() }
