// An HTML file whose page is made of ES modules, on the real screen: a board drawn with a library of esm.sh that an import map names, modules of the
// commit that need each other, what waits for a press (a package, a font, an image of another site), and what stays out. The page's files and the
// libraries are invented, and the worker's answers are written here: src/libraries.test.ts and src/outside.test.ts have its rules.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ORCA = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
const FONTS = 'https://fonts.googleapis.com/css2?family=Acme+Mono', FONT = 'https://fonts.gstatic.com/s/acmemono/v1/a.woff2'
const LOGO = 'https://pictures.example/logo.svg', MOVED = 'https://files.example/logo.svg', INSIDE = 'https://192.168.0.10/team.png', SCALE = 'https://esm.sh/acme-scale@%5E1.0.0/es2022/scale.mjs'

/** What each address gives. `at`: where the CDN has it, with the version, or the address it is sent on to. */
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
  [LOGO]: { name: 'pictures.example', not: 'site', at: MOVED, type: 'image/svg+xml', text: `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><rect width="28" height="28" rx="8" fill="#1f6feb"/><path d="M8 14l4 4 8-9" fill="none" stroke="#fff" stroke-width="3"/></svg>` },
  [INSIDE]: { not: 'local' },
  ...Object.fromEntries(['one.example', 'two.example'].map((name) => [`https://${name}/a.svg`, { name, not: 'site', type: 'image/svg+xml', text: '<svg xmlns="http://www.w3.org/2000/svg"/>' }]))
}
export const framePaint = `<script>{
  const paint = () => document.fonts.ready.then(() => parent.postMessage({ previewPaintReady: true }, '*'))
  if (document.readyState === 'complete') paint()
  else addEventListener('load', paint, { once: true })
}</script>`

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
<script>log('parsed')</script>${framePaint}`,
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
  'design/board/late.js': `log('late'); export const late = 'late is here'`,
  // What the language and an import map say, for `RULES`.
  'design/rules/plain.js': `await null; log('plain waited')`,
  'design/rules/defer.js': `log('defer')`,
  'design/rules/lib.js': `log('lib'); export const lib = 'lib'`,
  'design/rules/other.js': `export const other = 'other'`,
  'design/rules/lock.js': `export let open; export const opened = new Promise((go) => { open = go })`,
  'design/rules/waits.js': `import { opened } from './lock.js'; log('waits'); await opened; log('waited')`,
  'design/rules/opens.js': `import { open } from './lock.js'; log('opens'); open()`,
  'design/rules/one.js': `import './slow.js'; import * as two from './two.js'; log('one ' + Object.getOwnPropertyNames(two))`,
  'design/rules/two.js': `import './slow.js'; import './one.js'; export const two = 2; log('two')`,
  'design/rules/slow.js': `await null; log('slow')`,
  'design/rules/early.js': `import { read } from './reads.js'; export let late = 1; export var old = 2; log('late ' + read())`,
  'design/rules/reads.js': `import { late, old } from './early.js'; export const read = () => late; log('old ' + old); try { read() } catch (e) { log(e.name) }`,
  'design/rules/star-a.js': `export * from './star-b.js'; export const a = 1`,
  'design/rules/star-b.js': `export * from './star-a.js'; export const b = 2`,
  'design/rules/config.js': `const { search, hash } = new URL(import.meta.url); log(search + hash); export default 0`,
  // Names that something has to give a module to run it, one variable under two names, and two that only look like one.
  'design/rules/names.js': `export function __verdict() { return 'ok' } export const System = 1, exports_1 = 2; const require = 3, exports = 4, context_1 = 5; export let __moduleName = 6; const { p, ...__rest } = { p: 0, q: 7 }; export { __rest }; export const sum = ({ __verdict_ }) => { const __verdict__ = __verdict_; return require + exports + context_1 + __verdict__ }`,
  'design/rules/go.js': `export let go; export const went = new Promise((ok) => { go = ok })`,
  'design/rules/base.js': `let n = 3; export { n as x, n as y }; export let z = 3`,
  'design/rules/as-x.js': `export { x as item, x as other } from './base.js'`,
  'design/rules/as-y.js': `import { y, z } from './base.js'; export { y as item, z as other }`,
  'design/rules/barrel.js': `export * from './as-x.js'; export * from './as-y.js'`,
  'design/rules/in/blocked.js': `import { other } from 'other'; import { lib } from 'lib'; log('not here ' + other + lib)`,
  'design/rules/in/other.js': `import { other } from 'other'; log(other)`,
  'design/rules/data': `{ "n": 7 }`,
  'design/rules/data.json': `{ "n": 8 }`,
  'design/rules/bad.json': `{ n: 9 }`,
  // `arguments` is the page's outside of functions, also in an arrow; a name that is worked out is so outside its method.
  'design/rules/top.js': `log(typeof arguments + ' ' + (() => typeof (arguments))() + ' ' + function () { return (() => arguments.length + typeof arguments)() }(1, 2)); try { arguments } catch (e) { log(e.name) }
globalThis.arguments = 'the page'; const { arguments: own } = { arguments }; log(own + ' ' + [() => arguments][0]() + ' ' + { arguments: 1 }.arguments); delete globalThis.arguments`,
  'design/rules/unnamed.js': `export default function () {}`,
  'design/rules/undeclared.js': `log('not here'); { let never } export { never }`,
  'design/rules/method.js': `export class C { [await Promise.resolve('method')]() { return 42 } static get [typeof arguments]() { return arguments.length } }`
}
const module = (code) => `<script type="module">${code}</script>`
const RULES = `<!doctype html>
<title>Rules</title>
<template><script type="importmap">{ "imports": { "gone": "./rules/lib.js" } }</script></template>
<script type="importmap">{ "imports": { "lib": "./rules/lib.js" }, "scopes": { "./rules/in/": { "lib": null } } }</script>
<script type="importmap">{ "scopes": { "./rules/in/": { "lib": "./rules/lib.js", "other": "./rules/other.js" } } }</script>
<script>window.said = []; window.log = (what) => { said.push(what); parent.postMessage({ said }, '*') }; addEventListener('error', (e) => e.preventDefault())</script>
<body>
${module(`document.body.dataset.ready = 'yes'; log('no import')`)}
<script type="module" src="rules/plain.js"></script>
<script defer src="rules/defer.js"></script>
${module(`import './rules/waits.js'; import './rules/opens.js'; log('entry')`)}
<script type="module" src="rules/one.js"></script>
<script type="module" src="rules/two.js"></script>
${module(`import { lib, none } from 'lib'; log('not here')`)}
<script type="module" src="rules/early.js"></script>
${module(`import * as a from './rules/star-a.js'; import * as b from './rules/star-b.js'; log(Object.keys(a) + ' ' + Object.keys(b))`)}
${module(`import './rules/config.js?variant=a'; import './rules/config.js?variant=b'; import './rules/config.js?variant=a'; import './rules/config.js#one'; import './rules/config.js#two'; import './rules/config.js#one'`)}
<script type="module" src="rules/in/blocked.js"></script>
<script type="module" src="rules/in/other.js"></script>
${module(`import data from './rules/data' with { type: 'json' }; log('data ' + data.n)`)}
${module(`import data from './rules/data.json'; log('not here')`)}
${module(`import data from './rules/data.json' with { type: 'json' }; import('./rules/data.json').catch((e) => log('json ' + data.n + ' ' + e.name))`)}
${module(`import { __verdict, System, exports_1, __moduleName, __rest, sum } from './rules/names.js'; log([typeof context_1, __verdict(), System, exports_1, __moduleName, __rest.q, sum({ __verdict_: 8 })].join())`)}
${module(`import { go, went } from './rules/go.js'; go('went'); log(await went)`)}
${module(`import { item } from './rules/barrel.js'; log('item ' + item)`)}
${module(`import { other } from './rules/barrel.js'; log('not here')`)}
${module(`import data from './rules/bad.json' with { type: 'json' }; log('not here')`)}
${module(`log('stops'); throw new Error('no board')`)}
${module(`import 'gone'; log('not here')`)}
${module(`import './rules/top.js'; import unnamed from './rules/unnamed.js'; log('named ' + unnamed.name)`)}
${module(`import './rules/undeclared.js'; log('not here')`)}
${module(`import { C } from './rules/method.js'; log('method ' + new C().method() + ' ' + C.undefined)`)}
<script type="text/babel" data-type="module">log('not here')</script>
<script>log('parsed')</script>`

/** In the page before anything else: answers for the worker. `__asked`: what each was asked, and whether the person let its site.
 *  What they always allow outlives a reload, as the worker's storage does. */
function worker(files, sites) {
  Object.assign(window, { __asked: [], __said: [], __files: files })
  // `__other`: the review goes by another list by now.
  const list = () => window.__other ? 'other' : 'allowed'
  const kept = () => JSON.parse(localStorage.getItem(list()) ?? '{"loads":[],"sites":[],"versions":[]}')
  window.__tell = (takenBack) => { for (const tell of window.__pon['page.allowedNow']) tell({ takenBack }) }
  const keep = (now) => localStorage.setItem(list(), JSON.stringify(now))
  // Only the frame that shows: one that is on its way out may still speak.
  addEventListener('message', (e) => {
    if (e.data?.said && e.source === document.querySelector('.page-frames iframe')?.contentWindow) {
      window.__said = e.data.said
      window.__speaking = e.source
    }
  })
  const base64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (x) => String.fromCharCode(x)).join(''))
  /** The answer with a large file, made once for all its parts. */
  const answers = new Map()
  const whole = (path) => answers.get(files[path]) ?? answers.set(files[path], JSON.stringify({ data: base64(files[path]) })).get(files[path])
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'file.read': async ({ path }) => ({ text: files[path] ?? '' }),
      'page.file': async ({ path }) => (window.__asked.push(path), files[path]) === undefined ? { not: 'missing' } : files[path].length > 700_000 ? { parts: path, size: whole(path).length } : { data: base64(files[path]) },
      'answer.part': async ({ token, offset }) => { // as src/gh-model.ts partOf
        const text = whole(token), next = offset + 500_000
        return { text: text.slice(offset, next), ...(next < text.length ? { next } : {}) }
      },
      // `__unread`: nothing that is stored can be read; `__unlisted`: only this can't. `__trouble`: `held`, which takes long, `late`, which is stored and answered long after, `full`, or whatever else keeps it from being stored. `__unknown`: GitHub was not read yet.
      'page.allowed': async ({ load = [], always = [], takeBack }) => {
        if (window.__unread || window.__unlisted) throw new Error('not readable')
        const was = kept()
        if (load.length || always.length || takeBack) {
          const isLate = window.__trouble === 'late'
          if (window.__trouble && !isLate) await new Promise((go) => setTimeout(go, window.__trouble === 'held' ? 2000 : 200)) // long enough that its button loses the focus
          if (window.__trouble === 'full') return { ...was, repo: list(), full: true }
          if (window.__trouble && !isLate) throw new Error('storage is full')
          const add = (list, more = []) => [...new Set([...list, ...more])].filter((x) => x !== takeBack)
          keep({ loads: [...new Set([...was.loads, ...load])], sites: add(was.sites, always), versions: add(was.versions) })
          if (always.length || takeBack) window.__tell(takeBack)
          if (isLate) await new Promise((go) => setTimeout(go, 2000))
        }
        return window.__unknown ? { loads: kept().loads, sites: [], versions: [] } : { ...kept(), repo: list() }
      },
      'page.library': async ({ address, allow, sites: let_ = [] }) => {
        if (window.__hold) await (window.__holding = window.__hold) // a page that is being made waits here
        const { sites: always, versions } = window.__unknown || window.__unread ? { sites: [], versions: [] } : kept()
        const lets = (to) => let_.includes(new URL(to).host) || always.includes(new URL(to).host)
        window.__asked.push(`${address}${allow ? ` ${allow}` : ''}${lets(address) ? ' of its site' : ''}`)
        await new Promise((go) => setTimeout(go, 20))
        const { text, base64: data, not, ...of } = sites[address] ?? { not: 'missing' }
        const id = `${of.name}@${of.version}`
        if (allow && !versions.includes(id) && !window.__unknown) (keep({ ...kept(), versions: [...versions, id] }), window.__tell())
        if (not === 'site' && lets(address) && !lets(of.at ?? address)) return { name: new URL(of.at).host, at: of.at, not, ask: true }
        if (not && !(not === 'site' ? lets(address) : allow || versions.includes(id))) return { ...(of.name ? { name: of.name } : {}), ...(of.version ? { version: of.version } : {}), not, ...(not === 'local' || not === 'missing' ? {} : { ask: true }) }
        const via = of.via ?? [...new Set([address, of.at ?? address].map((x) => new URL(x).host))]
        const needs = not === 'site' ? via.filter((host) => !let_.includes(host)) : not && of.version && !window.__unknown ? [id] : []
        return { at: address, ...(allow && window.__unknown ? { notKept: true } : {}), ...(not === 'site' ? { via } : {}), ...of, needs, data: data ?? base64(text) }
      },
      'page.stop': async () => ({})
    })
  } })
}

/** Presses a visible control with trusted input, retrying if a redraw moved it before the click. */
export const presser = ({ ev, click, shot, wait, query }) => async (selector) => {
  const target = query(selector)
  await wait(target)
  await ev(`${target}?.scrollIntoView({ block: 'nearest' })`)
  const until = performance.now() + 5000
  while (performance.now() < until) {
    const at = await ev(`(() => {
      const to = ${target}
      if (!to) return
      const r = to.getBoundingClientRect(), at = [r.x + r.width / 2, r.y + r.height / 2]
      if (!to.contains(document.elementFromPoint(...at))) {
        to.scrollIntoView({ block: 'center' })
        return
      }
      let reached = false
      const see = (e) => {
        if (!e.isTrusted) return
        if (e.composedPath().includes(${target})) reached = true
        else { e.preventDefault(); e.stopImmediatePropagation() }
      }
      addEventListener('click', see, true)
      window.__finishHtmlPress = () => {
        removeEventListener('click', see, true)
        delete window.__finishHtmlPress
        return reached
      }
      return at
    })()`)
    if (!at) {
      await ev('new Promise(requestAnimationFrame)')
      continue
    }
    let reached
    try { await click(...at) }
    finally { reached = await ev('window.__finishHtmlPress()') }
    if (reached) return
  }
  await shot('timeout')
  assert.fail(`Click never reached ${selector}`)
}

/** All that is not loaded, unfolded: what it is, and whether it has a button. */
export async function rowsOf(ev) {
  for (let i = 0; i < 20 && await ev(`(() => { const to = document.querySelector('.page-out:not(.page-in) .page-fold[aria-expanded="false"]'); to?.click(); return !!to })()`); i++);
  return ev(`[...document.querySelectorAll('.page-out:not(.page-in) > ul > li')].flatMap((x) => x.querySelector('ul') ? [...x.querySelectorAll('li')].map((y) => [y.querySelector('code').textContent, !!y.querySelector('button')]) : [[x.querySelector('b').textContent, true]])`)
}

/** The recorder's parent page cannot see an opaque frame's fonts and media loading. */
function waitForFrames() {
  const waiting = new Map()
  const seen = new WeakSet()
  new MutationObserver(() => {
    for (const [frame, done] of waiting) if (!frame.isConnected) { waiting.delete(frame); done() }
    for (const frame of document.querySelectorAll('.page-frames iframe')) {
      if (seen.has(frame) || !frame.srcdoc.includes('previewPaintReady')) continue
      seen.add(frame)
      void window.__trace?.outside?.(new Promise((done) => waiting.set(frame, done)))
    }
  }).observe(document, { childList: true, subtree: true })
  const ready = new WeakSet(), media = new WeakMap()
  addEventListener('message', ({ source, data }) => {
    if (!data?.previewPaintReady && !Array.isArray(data?.said)) return
    for (const [frame, done] of waiting) {
      if (frame.contentWindow !== source) continue
      if (data.previewPaintReady) ready.add(frame)
      if (Array.isArray(data.said)) media.set(frame, data.said)
      if (!ready.has(frame)) continue
      const said = media.get(frame) ?? []
      if (frame.srcdoc.includes('data:video/webm;') && !said.includes('video 160')) continue
      if (frame.srcdoc.includes('data:audio/wav;') && !said.includes('sound 0.1')) continue
      waiting.delete(frame)
      done()
    }
  })
}
export async function watchFramePaint(cdp) {
  if (process.env.TRACE) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${waitForFrames})()` })
}

/** The review with `files` and what `sites` answer, and what a scene does with it. */
export async function stage({ ev, cdp, click, sleep, OUT, logs, name }, scene, files, sites) {
  await watchFramePaint(cdp)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})(${JSON.stringify(files)}, ${JSON.stringify(sites)})` })
  await cdp.begins?.()
  await cdp('Page.reload')
  const shot = async (what) => writeFileSync(join(OUT, `${scene}-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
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
  const press = presser({ ev, click, shot, wait, query })
  const rows = () => rowsOf(ev)
  /** Another commit, with this text of the page: waits until that very page runs. */
  const commit = async (sha, html) => {
    await ev(`{ window.__asked = []; window.__said = []; window.__files['design/board.html'] = ${JSON.stringify(html)}; const doc = JSON.parse(window.__text); doc.github.headSha = window.__gh.pr.headSha = '${sha.repeat(40)}'; window.__replace(JSON.stringify(doc)) }`)
    const title = /<title>.*?<\/title>/.exec(html)[0]
    await wait(`${query('iframe')}?.srcdoc.includes(${JSON.stringify(title)}) && window.__said.includes('parsed')`)
  }
  const page = () => ev(`${query('iframe')}.srcdoc`)
  /** The review, under Orca's policy for its frames, and then the page. */
  const preview = async () => {
    await wait(query('.file .view-lines'))
    await ev(`document.head.append(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: ${JSON.stringify(ORCA)} }))`)
    assert.deepEqual(await ev('window.__asked'), [])
    await press('[data-anchor="file-view:preview:design/board.html"]')
  }
  return { shot, wait, query, press, rows, commit, page, preview }
}

export async function scene(o) {
  const { cdp, ev, sleep, logs } = o
  // The seeded files already have their bytes. Decode those text URLs in order without racing Chrome's data URL loader.
  // Only while a scene is recorded: else the real loader answers, under Orca's policy.
  if (process.env.TRACE) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{
    const fetch = window.fetch
    const prefix = 'data:text/plain;charset=utf-8;base64,'
    window.fetch = async (url, ...options) => {
      if (typeof url !== 'string' || !url.startsWith(prefix)) return fetch(url, ...options)
      const bytes = Uint8Array.from(atob(url.slice(prefix.length)), (byte) => byte.charCodeAt(0))
      return { text: async () => new TextDecoder().decode(bytes) }
    }
  }` })
  const { shot, wait, query, press, rows, commit, page, preview } = await stage(o, 'html-modules', FILES, SITES)
  /** Lets a row load, and waits for a new frame that has `part` in it and has said `last`. */
  const load = async (name, part, last) => {
    await ev(`window.__said = []; window.__was = ${query('iframe')}`)
    await press(`[data-anchor="page.load:${name}"]`)
    await wait(`${query('iframe')} && ${query('iframe')} !== window.__was && ${query('iframe')}.srcdoc.includes(${JSON.stringify(part)}) && window.__said.includes(${JSON.stringify(last)}) && !${query(`[data-anchor="page.load:${name}"]`)}`)
  }

  await preview()
  await wait(`window.__said.includes('TypeError') && window.__said.length >= 10`)
  // Each module ran once, after the page was read, what is imported first, with the values the others have by now.
  const ran = ['parsed', 'view', 'store function', 'card', 'main /design/board/main.js', 'drawn 1 1', 'late', 'late is here', 'TypeError']
  const said = await ev('window.__said')
  assert.deepEqual(said.filter((x) => !/Failed to load/.test(x)), ran)
  assert.equal(said.filter((x) => /Failed to load the module "\/acme-scale@\^1\.0\.0\/es2022\/scale\.mjs"/.test(x)).length, 1, 'the module whose package waits does not run')
  assert.ok(!(await ev('window.__asked')).some((x) => x.endsWith('of its site') || x.startsWith(FONT)))
  await ev(`${query('.file')}.scrollIntoView()`)
  await sleep(300)
  await shot('before')
  const never = [['https://192.168.0.10/team.png', false], ['design/board/main.js: import(…)', false]]
  assert.deepEqual(await rows(), [['fonts.googleapis.com/css2?family=Acme+Mono', true], ['logo.svg', true], ['acme-scale 1.0.3', true], ...never])

  // A package deep in the graph, by its button: the page goes on with it.
  await load('acme-scale 1.0.3', 'acme-scale@1.0.3', 'chart')
  assert.ok((await ev('window.__asked')).includes(`${SCALE} 1.0.3`))
  // A font: its style sheet and its file with one press, of the two sites the row names. No other site comes with it.
  await load('fonts.googleapis.com, fonts.gstatic.com', 'data:font/woff2;base64,d09G', 'chart')
  assert.deepEqual((await ev('window.__asked')).filter((x) => x.endsWith('of its site') && !x.startsWith(FONTS)), [`${FONT} of its site`])
  // The page can't be made while the person lets something load: nothing is kept of that, also not once it is opened again.
  await ev(`{ const { parseFromString } = DOMParser.prototype; DOMParser.prototype.parseFromString = () => { throw new Error('no page') }; window.__parse = () => { DOMParser.prototype.parseFromString = parseFromString } }`)
  await press('[data-anchor="page.load:pictures.example"]')
  await wait(`${query('.page-frames [role="alert"]')} && ${query('.page-told[role="alert"]')}`)
  await ev('window.__parse(); window.__asked = []')
  await press('[data-anchor="file-view:code:design/board.html"]')
  await press('[data-anchor="file-view:preview:design/board.html"]')
  await wait(query('[data-anchor="page.load:pictures.example"]'))
  assert.ok(!(await ev('window.__asked')).includes(`${LOGO} of its site`))
  // The image is sent on to a site that no row named: that one asks for itself, and nothing was taken from it.
  await press('[data-anchor="page.load:pictures.example"]')
  await wait(query('[data-anchor="page.load:files.example"]'))
  assert.equal(await ev(`document.activeElement.dataset.anchor`), 'page.load:files.example', 'the next row that waits has the focus')
  assert.deepEqual(await rows(), [['logo.svg', true], ...never])
  await load('files.example', '<img src="data:image/svg+xml;base64,', 'chart')
  assert.deepEqual(await rows(), never)
  await ev(`${query('.file')}.scrollIntoView()`)
  await sleep(300)
  await shot('after')

  // A new commit with the same addresses: the choice holds.
  await commit('d', FILES['design/board.html'].replace('<title>Board', '<title>New board'))
  await wait(`window.__said.includes('chart')`)
  assert.ok((await ev('window.__asked')).includes(`${FONT} of its site`))
  assert.deepEqual(await rows(), never)

  // The file has come and its choice is being stored when a new commit comes: nothing is said for the old page, and the new one's buttons get no focus.
  const parsed = `<script>window.said = []; window.log = (what) => { said.push(what); parent.postMessage({ said }, '*') }; log('parsed')</script>`
  const picture = (title, host) => `<title>${title}</title>${parsed}<img src="https://${host}/a.svg">${framePaint}`
  await commit('c', picture('Stored late', 'one.example'))
  await ev(`window.__trouble = 'late'`)
  await press('[data-anchor="page.load:one.example"]')
  await wait(`JSON.parse(localStorage.getItem('allowed')).loads.includes('https://one.example/a.svg')`)
  await commit('b', picture('Next', 'two.example'))
  await wait(query('[data-anchor="page.load:two.example"]'))
  const heard = `window.__heard = []; new MutationObserver((all) => all.forEach((x) => x.addedNodes.forEach((y) => window.__heard.push(y.textContent)))).observe(document.body, { childList: true, subtree: true })`
  await ev(`${heard}; window.__trouble = ''; 0`)
  await sleep(2300)
  assert.equal(await ev('document.activeElement === document.body'), true)
  assert.deepEqual(await ev(`window.__heard.filter((x) => x.includes('불러온') || x.includes('불러왔'))`), [])

  // What a browser does with modules, one rule each. The order is a browser's own.
  await commit('e', RULES)
  await wait(`window.__said.some((x) => x.startsWith('method')) && document.querySelectorAll('.page-out li li').length >= 8`)
  assert.deepEqual(await ev('window.__said'), [
    'parsed', 'no import', 'plain waited', 'defer', 'waits', 'opens', 'waited', 'entry', 'slow', 'two', 'one two', 'old undefined', 'ReferenceError', 'late 1', 'a,b a,b', '?variant=a', '?variant=b', '#one', '#two', 'other', 'data 7', 'json 8 TypeError', 'undefined,ok,1,2,6,7,20', 'went', 'item 3', 'stops', 'undefined undefined 2object', 'ReferenceError', 'the page the page 1', 'named default', 'method 42 0'
  ])
  // What a browser refuses is in the list with its reason, and stops nothing else.
  assert.deepEqual(await ev(`Object.fromEntries([...document.querySelectorAll('.page-out li li')].map((x) => [x.querySelector('code').textContent, x.querySelector('.page-about').textContent]))`), {
    'design/board.html: <script> 10': "모듈이 실행 중에 멈췄어요: SyntaxError: The requested module 'lib' does not provide an export named 'none'",
    'design/board.html: <script> 22': "모듈이 실행 중에 멈췄어요: SyntaxError: The requested module './rules/barrel.js' contains conflicting star exports for name 'other'",
    'design/board.html: <script> 24': '모듈이 실행 중에 멈췄어요: Error: no board',
    lib: 'import map에서 이 모듈의 주소를 찾지 못했어요.',
    gone: 'import map에서 이 모듈의 주소를 찾지 못했어요.',
    'design/rules/bad.json': '올바른 JavaScript나 JSON이 아니에요.',
    'design/rules/undeclared.js': '올바른 JavaScript나 JSON이 아니에요.',
    'design/rules/data.json': "JSON은 import에 type: 'json'이 있어야 불러와요."
  })

  // The limits of one page: 150 files, and 32 MB with what a module of JSON becomes in the page. A module of 5 MB is one by its bytes.
  await commit('f', `<title>Many</title>${Array.from({ length: 151 }, (_, i) => `<img src="p/${i + 1}.png">`).join('')}${parsed}`)
  assert.equal(await ev('new Set(window.__asked).size'), 151, 'the page itself, and 150 files')
  assert.deepEqual((await rows()).map(([address]) => address).filter((x) => /\/1(?:49|5\d)\.png/.test(x)), ['design/p/149.png', 'design/p/150.png', 'design/p/151.png'].map((x) => x.replace('design/p/151', 'p/151')))
  await ev(`for (let i = 0; i < 34; i++) window.__files['design/big' + i + '.json'] = JSON.stringify('"'.repeat(370_000))`)
  await commit('9', `<title>Big</title>${parsed}${Array.from({ length: 34 }, (_, i) => module(`import x from './big${i}.json' with { type: 'json' }; log(x.length)`)).join('')}`)
  await wait(`window.__said.length + document.querySelectorAll('.page-out li li').length === 35`)
  assert.ok((await ev('window.__said')).length > 5 && await ev(`${query('iframe')}.srcdoc.length`) < 32 * 1024 * 1024)
  // 2 million letters of 3 bytes. And 60 short modules, each with 100 names whose addresses have 8,000 letters: what they mean is in the page too.
  await ev(`window.__files['design/long.js'] = '/*' + '가'.repeat(2_000_000) + '*/ log("not here")'; window.__files['design/table.js'] = 'export {}'`)
  await ev(`{ window.__read = 0; const { fetch } = window; window.fetch = (what, ...how) => { window.__read = Math.max(window.__read, String(what).length); return fetch(what, ...how) } }`)
  const names = Array.from({ length: 100 }, (_, i) => `far${i}`)
  await commit('8', `<title>Long</title><script type="importmap">${JSON.stringify({ imports: Object.fromEntries(names.map((x) => [x, `./table.js?${x}${'x'.repeat(8000)}`])) })}</script>${parsed}${module(`import './long.js'`)}${module(`log('after')`)}${
    Array.from({ length: 60 }, (_, i) => module(`${names.map((x) => `import '${x}'`).join(';')}; log('far ${i}')`)).join('')}`)
  await wait(`window.__said.includes('after')`)
  assert.ok(await ev('window.__read') < 5 * 1024 * 1024, 'what is too large by its bytes is not even read as text')
  const large = (await rows()).map(([address]) => address)
  assert.ok(large.includes('design/long.js') && large.filter((x) => x.includes('<script>')).length > 5, large.join())
  assert.ok(!(await ev('window.__said')).includes('not here') && await ev(`${query('iframe')}.srcdoc.length`) < 32 * 1024 * 1024)
  // Within the limit until it is written out, where each space of 2 bytes has 6: over it by its bytes, and far below by its letters.
  await ev(`for (let i = 0; i < 4; i++) window.__files['design/wide' + i + '.js'] = (i < 3 ? 'import "./wide' + (i + 1) + '.js";' : '') + 'log(/*' + '가'.repeat(1_600_000) + '*/ 1)'`)
  await ev(`{ window.__files['design/board.html'] = '<title>Wide</title>' + '\u00a0'.repeat(2_500_000) + ${JSON.stringify(module(`import './wide0.js'`))}; const doc = JSON.parse(window.__text); doc.github.headSha = window.__gh.pr.headSha = '7'.repeat(40); window.__replace(JSON.stringify(doc)) }`)
  await wait(query('.page-frames [role="alert"]'))
  assert.ok((await ev('window.__asked')).includes('design/wide3.js'))
  assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'), true)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  console.log('PASS html-modules')
}
