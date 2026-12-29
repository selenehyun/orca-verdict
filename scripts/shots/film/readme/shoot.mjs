// Shoot the approved README stories on the same editor bundle as the demo.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { open, root, sleep, virtual } from '../../../../design/marketing/src/browser.mjs'
import { REVIEW_EXT } from '../../../../src/build.mjs'
import { seeds } from './seeds.mjs'
import { tours } from './tours.mjs'
import { record, develop } from './render.mjs'

const name = process.argv[2], work = join(root, '.shots/film'), out = join(work, 'readme')
const names = name === 'all' ? Object.keys(tours) : [name]
if (names.some((name) => !Object.hasOwn(tours, name))) throw new Error(`Unknown film "${name}". Choose ${Object.keys(tours).join(', ')}, or all.`)
mkdirSync(out, { recursive: true })
virtual.set('/.shots/main.js', readFileSync(join(work, 'main.js')))

const AT = '2026-12-18T09:00:00Z'
const INIT = `{
  const D = Date; globalThis.__at = D.parse('${AT}')
  globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(globalThis.__at) } }
  let n = 0; crypto.randomUUID = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0')
  D.now = Date.now = () => globalThis.__at
  let handlers
  Object.defineProperty(window, '__handlers', { configurable: true, get: () => handlers, set: (v) => { handlers = Object.assign(v, window.__extra?.()) } })
  addEventListener('DOMContentLoaded', () => document.head.append(
    Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/design/marketing/src/tokens.css' }),
    Object.assign(document.createElement('style'), { textContent: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; font-variant-ligatures: none !important } kbd, [data-slot="keys"], [data-anchor="bar.send"] > .inline-flex { display: none !important }' })))
}`


async function capture(browser, name, theme) {
  const f = { ...seeds[name], ...tours[name] }
  const file = `feature-${name}${REVIEW_EXT}`
  virtual.set(`/scripts/shots/${file}`, JSON.stringify(f.review))
  if (f.rec) virtual.set(`/scripts/shots/feature-${name}.rec.json`, JSON.stringify(f.rec))
  const extra = await f.prepare?.(browser, theme) ?? ''
  const p = await browser.page({ width: f.w, height: f.h, scale: 2, init: extra + (f.init ?? '') + INIT })
  try {
    await p.go(`/scripts/shots/index.html?file=${file}&level=${f.level ?? 'off'}&mode=unified&theme=${theme}&locale=en&color=purple&director=${f.director ?? 'off'}&gh=${f.rec ? 'remote' : ''}&rec=feature-${name}.rec.json${f.query ?? ''}`)
    await p.until(`document.querySelector('.view-line, .card, .file')`, name)
    await p.ev('document.fonts.ready.then(() => 1)')
    const tool = tools(p)
    await f.before(p, tool)
    await p.still()
    return await develop(browser, await record(p, tool, f), { ...f, name, theme, out })
  } catch (error) {
    const failed = await p.shot().catch(() => null)
    if (failed) writeFileSync(join(work, 'pics', `failed-${name}-${theme}.png`), failed)
    throw new Error(`${name} (${theme}): ${error.message}`, { cause: error })
  } finally { await p.close() }
}

/** What a person does: a pointer, a key, a line of code on screen. */
function tools(p) {
  const mouse = (type, [x, y], o = {}) => p.cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, ...o })
  const until = async (expr, what = expr) => { for (let i = 0; i < 60; i++) { const v = await p.ev(`(async () => { const v = await (${expr}); return v instanceof Element || v instanceof Function ? true : v })()`); if (v) return v; await sleep(80) } throw new Error(`not on screen: ${what}`) }
  /** The middle of a word in the first line on screen that holds the text. */
  const word = async (text, word = text) => {
    const at = `(() => {
      for (const line of document.querySelectorAll('.view-line')) {
        if (!line.checkVisibility() || !line.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})) continue
        const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
        for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
          const i = n.textContent.replaceAll('\\u00a0', ' ').indexOf(${JSON.stringify(word)})
          if (i < 0) continue
          const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${word.length})
          const b = r.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
          if (b.width && line.contains(document.elementFromPoint(x, y))) return [x, y, b.left, b.right]
        }
      }
    })()`
    return until(at, `line "${text}"`)
  }
  const middle = (el) => until(`(() => {
    const e = (${el}); if (!e || e.disabled) return
    const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
    if (e.contains(document.elementFromPoint(x, y))) return [x, y]
  })()`, 'press target ' + el)
  const click = async (at) => { await mouse('mouseMoved', at); await mouse('mousePressed', at); await mouse('mouseReleased', at) }
  return { mouse, until, word, middle, click, press: async (el) => click(await middle(el)), type: (text) => p.cdp('Input.insertText', { text }) }
}

const browser = await open(work)
try {
  for (const name of names) {
    for (const theme of ['dark', 'light']) console.log(name, theme, await capture(browser, name, theme))
  }
} finally { browser.close() }
