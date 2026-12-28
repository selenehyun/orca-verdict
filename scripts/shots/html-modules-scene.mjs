// An HTML file whose page is made of ES modules, on the real screen: a board drawn with a library of esm.sh that an import map names, modules of the
// commit that need each other, what waits for a press (a package, a font, a picture of another site), and what stays out. The page's files and the
// libraries are invented, and the worker's answers are written here: src/libraries.test.ts and src/outside.test.ts have its rules.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ORCA = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
const FONTS = 'https://fonts.googleapis.com/css2?family=Acme+Mono', FONT = 'https://fonts.gstatic.com/s/acmemono/v1/a.woff2'
const LOGO = 'https://pictures.example/logo.svg', INSIDE = 'https://192.168.0.10/team.png', SCALE = 'https://esm.sh/acme-scale@%5E1.0.0/es2022/scale.mjs'

/** What each address gives. `at`: where the CDN has it, with the version. */
const SITES = {
  'https://esm.sh/acme-view@2': { name: 'acme-view', version: '2.1.0', at: 'https://esm.sh/acme-view@2.1.0?target=es2022', text: `export * from '/acme-view@2.1.0/es2022/view.mjs'; export { default } from '/acme-view@2.1.0/es2022/view.mjs'` },
  'https://esm.sh/acme-view@2.1.0/es2022/view.mjs': { name: 'acme-view', version: '2.1.0', text: `log('view'); export let drawn = 0
export const h = (tag, set, ...kids) => { const el = Object.assign(document.createElement(tag), set); el.append(...kids.flat()); return el }
export default (el, make) => { const again = () => { drawn++; el.replaceChildren(...[make(again)].flat()) }; again() }` },
  'https://esm.sh/acme-chart@1.0.0': { name: 'acme-chart', version: '1.0.0', at: 'https://esm.sh/acme-chart@1.0.0?target=es2022', text: `import { h } from '/acme-view@2.1.0/es2022/view.mjs'; import scale from '/acme-scale@^1.0.0/es2022/scale.mjs'
export const chart = (rows) => h('div', { className: 'chart' }, rows.map(([name, n]) => h('div', { className: 'bar', style: 'width: ' + scale(n) + '%' }, name)))` },
  [SCALE]: { name: 'acme-scale', version: '1.0.3', not: 'little', at: 'https://esm.sh/acme-scale@1.0.3/es2022/scale.mjs', text: `export default (n) => 20 + n * 16` },
  [FONTS]: { name: 'fonts.googleapis.com, fonts.gstatic.com', not: 'site', type: 'text/css', text: `@font-face { font-family: 'Acme Mono'; src: url(${FONT}) format('woff2') }` },
  [FONT]: { name: 'fonts.gstatic.com', not: 'site', type: 'font/woff2', base64: readFileSync(new URL('../../design/marketing/fonts/VerdictMono-Medium.woff2', import.meta.url), 'base64') },
  [LOGO]: { name: 'pictures.example', not: 'site', type: 'image/svg+xml', text: `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><rect width="28" height="28" rx="8" fill="#1f6feb"/><path d="M8 14l4 4 8-9" fill="none" stroke="#fff" stroke-width="3"/></svg>` },
  [INSIDE]: { not: 'local' }
}
const FILES = {
  'design/board.html': `<!doctype html>
<title>Board</title>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="board.css">
<script type="importmap">{ "imports": { "acme-view": "https://esm.sh/acme-view@2", "acme-chart": "https://esm.sh/acme-chart@1.0.0", "board/": "./board/" } }</script>
<script>window.said = []; window.log = (what) => { said.push(what); parent.postMessage({ said }, '*') }
addEventListener('error', (e) => { e.preventDefault(); log(e.message) })</script>
<header><img src="${LOGO}" alt=""><h1>Team board</h1><img src="${INSIDE}" alt=""></header>
<main></main>
<script type="module" src="board/main.js"></script>
<script type="module">import { chart } from 'acme-chart'; import { cards } from 'board/store.js'; document.body.append(chart([['To do', cards.length], ['Done', 1]])); log('chart')</script>
<script>log('parsed')</script>`,
  'design/board.css': `body { margin: 0; padding: 20px; font: 14px/1.5 'Acme Mono', system-ui, sans-serif; color: #1f2328; background: #f6f8fa } header { display: flex; gap: 10px; align-items: center } h1 { margin: 0; font-size: 18px }
main { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; margin: 16px 0 } section { padding: 12px; background: #fff; border: 1px solid #d1d9e0; border-radius: 8px } h2 { margin: 0 0 8px; font-size: 13px }
button { display: block; width: 100%; margin-top: 6px; padding: 8px; font: inherit; text-align: left; border: 1px solid #d1d9e0; border-radius: 6px; background: #fff } .bar { margin-top: 6px; padding: 4px 10px; color: #fff; background: #1f6feb; border-radius: 4px }`,
  // `store.js` and `card.js` import each other, both `main.js` and a library import `acme-view`.
  'design/board/main.js': `import draw, { drawn } from 'acme-view'
import * as view from 'acme-view'
import { card } from './card.js'
import { cards } from './store.js'
import names from './names.json' with { type: 'json' }
log('main ' + new URL(import.meta.url).pathname)
draw(document.querySelector('main'), (again) => [false, true].map((done) => view.h('section', {}, view.h('h2', { textContent: names[+done] }), cards.filter((x) => x.done === done).map((x) => card(x, again)))))
log('drawn ' + drawn + ' ' + view.drawn)
const { late } = await import('./late.js')
log(late)
import('./' + 'theme' + '.js').catch((e) => log(e.name))`,
  'design/board/card.js': `import { move } from './store.js'
import { h } from 'acme-view'
log('card')
export function card(x, again) { return h('button', { textContent: x.name, onclick: () => { move(x); again(); log('moved') } }) }`,
  'design/board/store.js': `import { card } from './card.js'
log('store ' + typeof card)
export const cards = ['Discount code', 'Order summary', 'Receipt'].map((name) => ({ name, done: false }))
export const move = (x) => { x.done = !x.done }`,
  'design/board/names.json': '["To do", "Done"]',
  'design/board/late.js': `log('late'); export const late = 'late is here'`
}

/** In the page before anything else: answers for the worker. `__asked`: what each was asked, and whether the person let its site. */
function worker(files, sites) {
  Object.assign(window, { __asked: [], __said: [] })
  const allowed = new Set()
  addEventListener('message', (e) => { if (e.data?.said) window.__said = e.data.said })
  const base64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'file.read': async ({ path }) => ({ text: files[path] ?? '' }),
      'page.file': async ({ path }) => files[path] === undefined ? { not: 'missing' } : { data: base64(files[path]) },
      'page.library': async ({ address, allow, site }) => {
        window.__asked.push(`${address}${allow ? ` ${allow}` : ''}${site ? ' of its site' : ''}`)
        await new Promise((go) => setTimeout(go, 20))
        const { text, base64: data, not, ...of } = sites[address] ?? { not: 'missing' }
        if (allow) allowed.add(address)
        if (not && !(not === 'site' ? site : allowed.has(address))) return { ...(of.name ? { name: of.name } : {}), ...(of.version ? { version: of.version } : {}), not, ...(not === 'local' || not === 'missing' ? {} : { ask: true }) }
        return { at: address, ...of, data: data ?? base64(text) }
      },
      'page.stop': async () => ({})
    })
  } })
}

export async function scene({ ev, cdp, click, sleep, OUT, logs, name }) {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})(${JSON.stringify(FILES)}, ${JSON.stringify(SITES)})` })
  await cdp('Page.reload')
  const shot = async (what) => writeFileSync(join(OUT, `html-modules-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) {
      const value = await ev(expr).catch(() => undefined)
      if (value) return value
      await sleep(50)
    }
    await shot('timeout')
    assert.fail(`Timed out: ${expr}\nsaid: ${await ev('JSON.stringify(window.__said)')}\nasked: ${await ev('window.__asked.join(", ")')}\n${logs.slice(-8).join('\n')}`)
  }
  const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const press = async (selector) => {
    await wait(query(selector))
    await ev(`${query(selector)}.scrollIntoView({ block: 'nearest' })`)
    await sleep(100)
    await click(...await ev(`(() => { const r = ${query(selector)}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
  }
  const rows = () => ev(`[...document.querySelectorAll('.page-out li')].map((x) => [x.querySelector('b')?.textContent ?? '', x.querySelector('code').textContent, !!x.querySelector('button')])`)
  const load = async (address) => {
    await ev('window.__said = []')
    await press(`[data-anchor="page.load:${address}"]`)
    await wait(`!${query(`[data-anchor="page.load:${address}"]`)} && window.__said.length`)
    await sleep(500)
  }
  const page = () => ev(`${query('iframe')}.srcdoc`)

  await wait(query('.file .view-lines'))
  await ev(`document.head.append(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: ${JSON.stringify(ORCA)} }))`)
  assert.deepEqual(await ev('window.__asked'), [])
  await press('[data-anchor="file-view:preview:design/board.html"]')
  await wait('window.__said.length >= 10')
  await sleep(300)
  // Each module ran once, after the page was read, what is imported first, with the values the others have by now.
  const ran = ['parsed', 'view', 'store function', 'card', 'main /design/board/main.js', 'drawn 1 1', 'late', 'late is here', 'TypeError']
  const said = await ev('window.__said')
  assert.deepEqual(said.filter((x) => !/Failed to load/.test(x)), ran)
  assert.equal(said.filter((x) => /Failed to load the module "\/acme-scale@\^1\.0\.0\/es2022\/scale\.mjs"/.test(x)).length, 1, 'the module whose package waits does not run')
  const waits = [['fonts.googleapis.com, fonts.gstatic.com', FONTS, true], ['pictures.example', LOGO, true], ['', INSIDE, false], ['acme-scale 1.0.3', SCALE, true], ['', 'design/board/main.js: import(…)', false]]
  assert.deepEqual((await rows()).toSorted(), waits.toSorted())
  assert.deepEqual((await ev(`${query('.file-preview .screens-name .gh-hint')}.textContent`)).split(' · ').toSorted(), ['acme-chart 1.0.0', 'acme-view 2.1.0'])
  assert.ok(!(await ev('window.__asked')).some((x) => x.endsWith('of its site') || x.startsWith(FONT)))
  await ev(`${query('.file')}.scrollIntoView()`)
  await sleep(300)
  await shot('before')

  // A package deep in the graph, by its button: the page goes on with it.
  await load(SCALE)
  await wait(`window.__said.includes('chart')`)
  assert.ok((await ev('window.__asked')).includes(`${SCALE} 1.0.3`))
  // A font: its style sheet and its file with one press, of the two sites the row names. No other site comes with it.
  await load(FONTS)
  assert.deepEqual((await ev('window.__asked')).filter((x) => x.endsWith('of its site') && !x.startsWith(FONTS)), [`${FONT} of its site`])
  assert.ok((await page()).includes('data:font/woff2;base64,d09G'))
  await load(LOGO)
  assert.ok((await page()).includes('<img src="data:image/svg+xml;base64,'))
  assert.deepEqual((await rows()).toSorted(), waits.filter(([, , ask]) => !ask).toSorted())
  await ev(`${query('.file')}.scrollIntoView()`)
  await sleep(300)
  await shot('after')

  // A new commit with the same addresses: the choice holds.
  await ev(`{ window.__asked = []; const doc = JSON.parse(window.__text); doc.github.headSha = '${'d'.repeat(40)}'; window.__gh.pr.headSha = '${'d'.repeat(40)}'; window.__replace(JSON.stringify(doc)) }`)
  await wait(`window.__asked.includes(${JSON.stringify(`${FONT} of its site`)})`)
  await sleep(500)
  assert.equal((await rows()).filter(([, , ask]) => ask).length, 0)
  assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'), true)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS html-modules')
}
