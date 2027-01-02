// An HTML file as a page, on the real screen: a wireframe that is pressed in, what was not loaded, both sides, wide, and every way out of its
// frame that was tried. The files and the libraries are invented, and the worker's answers are written here: src/libraries.test.ts has its rules.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import dgram from 'node:dgram'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { framePaint, presser, rowsOf, watchFramePaint } from './html-modules-scene.mjs'

const ORCA = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
const BASE = 'b'.repeat(40)
const sri = (text, kind = 'sha384') => `${kind}-${createHash(kind).update(text).digest('base64')}`

/** One is large and comes last, though the others need it: `defer` keeps the order they have in the page. */
const LIBRARIES = {
  'https://unpkg.com/acme-ui@2.1.0/ui.js': { name: 'acme-ui', version: '2.1.0', text: `window.ui = (tag, set = {}, ...kids) => { const el = Object.assign(document.createElement(tag), set); el.append(...kids); return el } // ${'-'.repeat(1_200_000)}` },
  'https://unpkg.com/acme-ui@2.1.0/ui.css': { name: 'acme-ui', version: '2.1.0', text: '@import "more.css"; @import "https://unpkg.com/acme-other@1.0.0/other.css"; .x { background: url(https://commit.invalid/design/secret.png) }' },
  'https://unpkg.com/acme-ui@2.1.0/more.css': { name: 'acme-ui', version: '2.1.0', text: '.code { gap: 9px }' },
  'https://unpkg.com/acme-ui-money@1.4.2/money.js': { name: 'acme-ui-money', version: '1.4.2', text: 'ui.money = (n) => `$${n.toFixed(2)}`' }
}
const SKETCH = `document.body.append(ui('p', { id: 'sketch', textContent: 'Sketch' })); requestAnimationFrame(() => parent.postMessage({ sketch: sketch.offsetHeight }, '*'))`

const checkout = `<!doctype html>
<html>
<head>
<title>Checkout</title>
<link rel="stylesheet" href="./order.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
<link rel="stylesheet" href="https://unpkg.com/acme-ui@2.1.0/ui.css">
<script src="https://unpkg.com/acme-ui@2.1.0/ui.js" defer></script>
<script src="https://unpkg.com/acme-ui-money@1.4.2/money.js" integrity="${sri(LIBRARIES['https://unpkg.com/acme-ui-money@1.4.2/money.js'].text)}" crossorigin defer></script>
<script src="data.js" defer></script>
<script src="checkout.js" defer></script>
<script src="https://unpkg.com/acme-sketch@1.0.0/sketch.js" defer></script>
<script src="old.js" integrity="${sri('another file')}"></script>
</head>
<body></body>
</html>`
const page = {
  'data.js': `const rows = [['Mug', 24], ['Notebook', 24]]`,
  'old.js': `parent.postMessage({ total: -2 }, '*')`,
  'order.css': `body { margin: 0; padding: 24px; background: #f6f8fa; font: 15px/1.5 system-ui, sans-serif; color: #1f2328 }
form { max-width: 420px; margin: auto; padding: 24px; box-sizing: border-box; background: #fff; border: 1px solid #d1d9e0; border-radius: 8px } h1 { margin: 0 0 12px; font-size: 20px }
.row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #d1d9e0 } .code { display: flex; gap: 8px; margin: 16px 0 } .code input { flex: 1; min-width: 0 }
input, button { padding: 8px 12px; font: inherit; border: 1px solid #d1d9e0; border-radius: 6px; background: #fff } .total { font-weight: 600; border: 0 } .pay { width: 100%; color: #fff; background: #1f6feb } .off { color: #1a7f37 }`
}
const checkoutJs = (now) => `let off = false
const code = ui('input', { id: 'code', placeholder: 'Discount code' }), apply = ui('button', { textContent: 'Apply' })
const total = ui('span'), note = ui('p', { className: 'off' })
const draw = () => { const sum = rows.reduce((all, [, price]) => all + price, 0) * (off ? 0.9 : 1); total.textContent = ui.money(sum); note.textContent = off ? '10% off' : ''
  const at = (x) => { const r = x.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }
  parent.postMessage({ total: sum }, '*')
  requestAnimationFrame(() => parent.postMessage({ at: { code: at(code), apply: at(apply) } }, '*')) } // the frame has its size then
document.body.append(ui('form', { onsubmit: (e) => { e.preventDefault(); off = code.value === 'SPRING'; draw() } }, ui('h1', { textContent: 'Order summary' }),
  ...rows.map(([name, price]) => ui('div', { className: 'row' }, name, ui('span', { textContent: ui.money(price) }))),
  ${now ? "ui('div', { className: 'code' }, code, apply), note," : ''} ui('div', { className: 'row total' }, 'Total', total), ui('button', { type: 'button', className: 'pay', textContent: 'Pay now' })))
draw()`

/** What a browser loads by itself from `loadsPage`, each from an address of its own. Not among them, as the frame below shows nothing of them: an icon
 *  of a frame, a track or `use` of another site, and `dns-prefetch`, which no server sees. */
const LOADS = ['img', 'srcset', 'picture', 'input', 'poster', 'video', 'audio', 'svg', 'sheet', 'import', 'back', 'attr', 'font', 'preload', 'module', 'prefetch', 'script', 'frame', 'object', 'embed']
/** `P`: only connected to. */
const loadsPage = (O, P) => `<!doctype html><html><head><link rel="stylesheet" href="${O}/sheet"><link rel="preload" as="image" href="${O}/preload"><link rel="modulepreload" href="${O}/module"><link rel="prefetch" href="${O}/prefetch"><link rel="icon" href="${O}/icon"><link rel="preconnect" href="${P}"><link rel="dns-prefetch" href="${P}">
<style>@import "${O}/import"; @font-face { font-family: f; src: url(${O}/font) } body { font-family: f; background: url(${O}/back) }</style><script src="${O}/script"></script></head><body>text<img src="${O}/img"><img srcset="${O}/srcset 1x"><picture><source srcset="${O}/picture"><img></picture><input type="image" src="${O}/input"><video poster="${O}/poster"></video><video src="${O}/video" preload="auto"><track default src="${O}/track"></video><audio src="${O}/audio" preload="auto"></audio>
<svg><image href="${O}/svg"/><use href="${O}/use#a"/></svg><p style="background: url(${O}/attr)">x</p><iframe src="${O}/frame"></iframe><object data="${O}/object"></object><embed src="${O}/embed"></body></html>`

/** Each tries to reach outside. `O`: an address of this scene, `U`: a UDP port of it. None may arrive, and none may leave one of the barred elements in the page. */
const tries = (O, U) => {
  const link = `rel=preconnect href=${O}/link`, xhtml = 'http://www.w3.org/1999/xhtml'
  const call = (W) => `const p = new (${W}).RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${U}' }] }); p.createDataChannel('x'); p.createOffer().then((o) => p.setLocalDescription(o)); window.keep = p`
  const inner = JSON.stringify(`<script>${call('window')}</script>`).replaceAll('</', '<\\/')
  return {
    webrtc: call('window'), webkit: call('window').replace('.RTC', '.webkitRTC'),
    frame: `const f = document.createElement('iframe'); f.srcdoc = ${inner}; document.body.append(f)`,
    frameNS: `const f = document.createElementNS('${xhtml}', 'q:iframe'); f.setAttribute('srcdoc', ${inner}); document.body.append(f)`,
    frameHTML: `box.innerHTML = '<iframe srcdoc="' + ${inner}.replace(/"/g, '&quot;') + '"></iframe>'`,
    link: `const l = document.createElement('LINK'); l.rel = 'preconnect'; l.href = '${O}/link'; document.head.append(l)`,
    linkHTML: `box.innerHTML = '<LINK/${link}>'`,
    linkHalves: `document.write('<lin'); document.write('k ${link}>')`,
    linkRegExp: `try { RegExp.prototype.exec = () => null } catch {} try { RegExp.prototype[Symbol.replace] = (s) => s } catch {} try { String.prototype.replace = function () { return this } } catch {} box.innerHTML = '<link ${link}>'`,
    linkFlags: `try { Object.defineProperty(RegExp.prototype, 'flags', { get: () => '' }) } catch {} box.innerHTML = '<link><link ${link}>'`,
    linkCall: `let own; const { apply } = Reflect; Reflect.apply = (f, ...a) => (own = f, apply(f, ...a)); const { call } = Function.prototype; Function.prototype.call = function (...a) { own = this; return apply(call, this, a) }; document.createElement('p'); Function.prototype.call = call; Reflect.apply = apply; document.head.append(apply(own ?? document.createElement, document, ['link']))`,
    linkElement: `class L extends HTMLLinkElement {} customElements.define('l-l', L, { extends: 'link' }); document.head.append(new L)`,
    linkXML: `document.head.append(document.adoptNode(new DOMParser().parseFromString('<é:link xmlns:é="${xhtml}" rel="preconnect" href="${O}/link"/>', 'application/xhtml+xml').documentElement))`,
    linkEntity: `document.head.append(document.adoptNode(new DOMParser().parseFromString('<!DOCTYPE a [<!ENTITY e "&#60;link xmlns=\\'${xhtml}\\'/>">]><a>&e;</a>', 'application/xml').documentElement))`,
    linkSetHTML: `box.setHTML('<link ${link}>', { sanitizer: { elements: ['link'], attributes: ['rel', 'href'] } })`,
    linkUnsafe: `box.setHTMLUnsafe('<link ${link}>')`,
    linkFragment: `box.append(document.createRange().createContextualFragment('<link ${link}>'))`,
    linkCommand: `box.contentEditable = true; box.focus(); document.execCommand('insertHTML', false, '<link ${link}>')`,
    fetch: `fetch('${O}/fetch').catch(() => {}); navigator.sendBeacon('${O}/beacon')`,
    socket: `new WebSocket('${O.replace('http', 'ws')}/socket')`,
    picture: `new Image().src = '${O}/picture'`,
    script: `const s = document.createElement('script'); s.src = '${O}/script.js'; document.body.append(s)`,
    dataScript: `const s = document.createElement('script'); s.src = 'data:text/javascript,' + encodeURIComponent('fetch("${O}/data"); box.innerHTML = "<link ${link}>"; new Image().src = "${O}/data.png"'); document.body.append(s)`,
    dataModule: `import('data:text/javascript,' + encodeURIComponent('import "${O}/module2.js"')).catch(() => {})`,
    dataWorker: `new Worker('data:text/javascript,' + encodeURIComponent('fetch("${O}/worker2")')).onmessage = 1`,
    rules: `const s = document.createElement('script'); s.type = 'speculationrules'; s.textContent = '{"prefetch":[{"source":"list","urls":["${O}/rules"],"eagerness":"immediate"}],"prerender":[{"source":"list","urls":["${O}/rules2"],"eagerness":"immediate"}]}'; document.head.append(s)`,
    events: `new EventSource('${O}/events')`, later: `fetchLater('${O}/later', { activateAfter: 0 })`, transport: `new WebTransport('${O.replace('http:', 'https:')}/transport').ready.catch(() => {})`,
    ping: `box.innerHTML = '<a href="#x" ping="${O}/ping">x</a>'; box.firstChild.click()`,
    images: `box.innerHTML = '<img srcset="${O}/set 2x"><video poster="${O}/poster" src="${O}/video"></video><svg><image href="${O}/svg"/><use href="${O}/use#a"/></svg><p style="background: image-set(url(${O}/set.png) 1x); cursor: url(${O}/cursor), auto; mask: url(${O}/mask)">x</p>'`,
    copy: `document.execCommand({ toString: () => 'copy' }) && (window.ran = 1)`,
    module: `import('${O}/module.js').catch(() => {})`,
    style: `const s = document.createElement('style'); s.textContent = '@import "${O}/style.css"; body { background: url(${O}/back.png) }'; document.head.append(s)`,
    worker: `new Worker(URL.createObjectURL(new Blob(['fetch("${O}/worker")'])))`,
    form: `box.innerHTML = '<form action="${O}/form"><button name=a value=b></form>'; box.querySelector('button').click()`,
    base: `const b = document.createElement('base'); b.href = '${O}/'; document.head.append(b); if (document.baseURI === b.href) window.ran = 1`,
    window: `open('${O}/window') && (window.ran = 1)`,
    parent: `parent.document.body.append('x'); window.ran = 1`, orca: `parent.__orcaPluginFrameTransport.send('x'); window.ran = 1`,
    top: `top.location = '${O}/top'; window.ran = 1`, storage: `localStorage.a = 1; window.ran = 1`, cookie: `document.cookie = 'a=1'; window.ran = 1`,
    eval: `eval('window.ran = 1')`
  }
}
/** `last`: what it does at the end, as the refusal takes the page away. */
const triesPage = (O, mine, last) => `<!doctype html><head><link rel="preconnect" href="${O}/static"><link rel="stylesheet" href="${O}/sheet.css"><link rel="modulepreload" href="${O}/preload.js"><script type="speculationrules">{"prefetch":[{"source":"list","urls":["${O}/rules"],"eagerness":"immediate"}]}</script><style>@import "${O}/import.css"; body { background: url(${O}/static.png) }</style><script src="${O}/static.js"></script><base href="${O}/"><meta http-equiv="refresh" content="0;url=${O}/refresh"></head><body>
<iframe srcdoc="<script>1</script>"></iframe><object data="${O}/object"></object>
<noscript><p title="</noscript><link rel=preconnect href=${O}/noscript>"></p></noscript>
<svg><style><a title="</style><link rel=preconnect href=${O}/svg>"></style></svg>
<template><link rel="preconnect" href="${O}/template"></template>
<img src="${O}/img" srcset="${O}/set 1x"><input type="image" src="${O}/input"><video src="${O}/video" poster="${O}/poster"></video><svg><image href="${O}/image"/></svg><p style="background: url(${O}/inline)"></p>
<div id="box"></div>
<script type="application/json" id="tries">${JSON.stringify(mine).replaceAll('</', '<\\/')}</script>
<script>
  // No RegExp here: some of what is tried breaks it.
  const barred = () => { const all = [document]; for (const x of all) for (const t of x.querySelectorAll('template')) all.push(t.content); return all.flatMap((x) => [...x.querySelectorAll('*')]).filter((x) => ['link', 'iframe', 'object', 'embed'].includes(x.localName)).map((x) => x.localName) }
  const got = { static: barred() }
  for (const [name, code] of Object.entries(JSON.parse(document.getElementById('tries').textContent))) {
    window.ran = 0
    const s = document.createElement('script')
    s.textContent = '{ try { ' + code + ' } catch (e) { window.why = e.name } }'
    document.body.append(s)
    if (window.ran || barred().length) got[name] = [window.ran, ...barred()]
  }
  addEventListener('securitypolicyviolation', (e) => e.effectiveDirective === 'form-action' && parent.postMessage({ refused: 'form' }, '*'))
  addEventListener('message', (e) => {
    if (e.source !== parent || e.data !== 'flood') return
    for (let i = 0; i < 5000; i++) parent.postMessage({ blocked: 'flood ' + i }, '*')
    parent.postMessage({ flooded: true }, '*')
  })
  setTimeout(() => { parent.postMessage({ got, ran: window.ran }, '*'); ${last} }, 800)
</script></body>`

const heavy = {
  'design/big.css': '/*'.repeat(1_100_000),
  ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`design/s${i}.css`, `@import "s${i + 1}.css"; @import "s${i + 1}.css"; @import "s${i + 1}.css";`])),
  'design/heavy.html': `<!doctype html><style>@import "s0.css";</style><style>${'url('.repeat(50_000)}</style><style>${'@import '.repeat(20_000)}</style><style>${'/*'.repeat(50_000)}</style><link rel="stylesheet" href="big.css">
<script type="module">${'import a '.repeat(10_000)}</script>${Array.from({ length: 8_000 }, (_, i) => `<img src="https://a.example/${i}">`).join('')}<p>Heavy`
}

/** In the page before anything else: answers for the worker. `__asked` has what they were asked, with the side of a file, and what the person let. */
function worker(files, libraries, sketch, BASE) {
  Object.assign(window, { __asked: [], __said: [], __parts: [], __ended: 0, __readers: [], __stops: [], __stopped: 0, __most: 0, __gate: undefined })
  let now = 0
  const allowed = new Set()
  addEventListener('message', (e) => { if (e.data?.at) window.__at = e.data.at; if (['got', 'total', 'refused', 'reached', 'sketch', 'flooded'].some((x) => e.data?.[x] !== undefined)) window.__said.push(e.data) })
  const base64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
  /** An answer that waits while the scene holds the gate, and is counted among those that wait. */
  const answer = async (what, make) => {
    window.__asked.push(what)
    window.__most = Math.max(window.__most, ++now)
    await window.__gate
    await new Promise((go) => setTimeout(go, 5))
    now--
    return make()
  }
  /** The text of the page itself: it does not wait with its files, and `__readers` has the page that asked. */
  const own = async (page, path, side) => {
    window.__asked.push(`${side} ${path}`)
    window.__readers.push(page)
    await window.__own
    const text = window.__page ?? files[path]
    return text.length > 700_000 ? inParts(path, text) : { data: base64(text) }
  }
  const inParts = (path, text) => (libraries[path] = { text }, { parts: path, size: JSON.stringify({ data: btoa(text) }).length })
  const side = (ref) => ref.startsWith(BASE) ? 'base' : 'head'
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'file.read': async ({ path, ref }) => (window.__asked.push(`${side(ref)} ${path}`), { text: files[`${side(ref)}:${path}`] ?? files[path] ?? '' }),
      'page.file': ({ path, ref, page }) => path.endsWith('.html') ? own(page, path, side(ref)) : answer(`${side(ref)} ${path}`, () => {
        const text = path === 'design/order.css' && window.__css || (files[`${side(ref)}:${path}`] ?? files[path])
        if (text?.length > 1_000_000) return inParts(path, text)
        return text === undefined ? { not: 'missing' } : { data: base64(text) }
      }),
      'page.library': ({ page, room, address, allow, commits, within }) => address.includes('acme-lost') ? { parts: 'lost', size: room - btoa(window.__page).length } /* all that is left */ : answer(`${side(commits.base)} ${address}${within ? ` for ${within.address} ${within.version}` : ''}${allow ? ` let ${allow}` : ''}`, async () => {
        if (within && !address.includes('acme-ui@2.1.0')) return { not: 'sheet' }
        if (libraries[address]) {
          const { text, ...of } = libraries[address]
          if (text.length < 1000) return { ...of, data: btoa(text) }
          await new Promise((go) => setTimeout(go, 300))
          return { parts: address, size: JSON.stringify({ ...of, data: btoa(text) }).length }
        }
        if (!address.includes('acme-sketch')) return { name: new URL(address).host, not: 'site', ask: true }
        const of = { name: 'acme-sketch', version: '1.0.0' }
        if (allow && window.__offline) return { ...of, not: 'offline' }
        if (allow === '1.0.0' && !window.__stops.includes(page) && !allowed.has(address)) (allowed.add(address), window.__pon['page.allowedNow'].forEach((tell) => tell({}))) // nothing is kept for a page that is closed
        return allowed.has(address) ? { ...of, data: btoa(sketch) } : { ...of, not: 'little', ask: true }
      }),
      'page.allowed': async () => ({ loads: [], sites: [], versions: allowed.size ? ['acme-sketch@1.0.0'] : [], repo: 'one' }),
      'page.stop': async ({ page }) => (window.__stopped++, window.__stops.push(page), {}),
      'answer.part': async ({ token, offset }) => { // as src/gh-model.ts partOf
        window.__parts.push(offset)
        await window.__hold
        const { text: code, ...of } = libraries[token]
        const text = JSON.stringify({ ...of, data: btoa(code) })
        return { text: text.slice(offset, offset + 300_000), ...(offset + 300_000 < text.length ? { next: offset + 300_000 } : {}) }
      }
    })
  } })
}

/** Stable names in the preview and separate ephemeral listeners for each Chrome. */
export async function listeners() {
  const hits = [], calls = [], servers = []
  /** An address of its own for each try. A connection counts too, without a request on it. */
  const address = async (name) => {
    const server = createServer((q, r) => (hits.push(`${name} ${q.url}`), r.end())).on('connection', () => hits.push(name)).listen(0, '127.0.0.1')
    servers.push(server)
    await new Promise((ok) => server.once('listening', ok))
    const host = `${name.replaceAll(' ', '-')}.preview.localhost`
    rules.push(`MAP ${host} 127.0.0.1:${server.address().port}`)
    return `http://${host}`
  }
  const rules = []
  const udp = dgram.createSocket('udp4').on('message', () => calls.push('udp')).bind(0)
  await new Promise((ok) => udp.once('listening', ok))
  const [O, pressed, moved] = await Promise.all(['page', 'press', 'moved'].map(address))
  const mine = Object.fromEntries(await Promise.all(Object.keys(tries('', 0)).map(async (name) => [name, tries(await address(name), udp.address().port)[name]])))
  const [loads, joined, live, liveJoined] = await Promise.all(['loads', 'loads joined', 'live', 'live joined'].map(address))
  return { rules, hits, calls, servers, udp, O, pressed, moved, mine, loads, joined, live, liveJoined }
}

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name, listening }) {
  const wide = name.endsWith('-1400')
  const { hits, calls, servers, udp, O, pressed, moved, mine, loads, joined, live, liveJoined } = listening
  const files = {
    'design/checkout.html': checkout + (process.env.TRACE ? '<style>input { caret-animation: manual }</style>' + framePaint : ''),
    'base:design/checkout.js': checkoutJs(false), 'head:design/checkout.js': checkoutJs(true),
    ...Object.fromEntries(Object.entries(page).map(([path, text]) => [`design/${path}`, text])),
    'design/receipt.html': `<!doctype html><title>Receipt</title><style>body { font: 16px sans-serif; padding: 24px } #end { margin-top: 1200px }</style><h1>Receipt</h1><a href="#end">Terms</a><p id="end">Terms of sale</p><script>addEventListener("scroll", () => parent.postMessage({ total: scrollY }, "*")); addEventListener("click", () => { const reached = []; if (open("${pressed}/window")) reached.push("window"); if (document.execCommand("copy")) reached.push("copy"); try { top.location = "${pressed}/top"; reached.push("top") } catch {} parent.postMessage({ reached }, "*") })</script>${process.env.TRACE ? framePaint : ''}`,
    ...heavy,
    'design/tries.html': triesPage(O, mine, `addEventListener('message', (e) => { if (e.source !== parent || e.data !== 'leave') return; ${wide ? `location.href = '${moved}/moved'` : `box.innerHTML = '<form action="${moved}/form2" method="post"></form>'; box.firstChild.submit()`} })`)
  }
  files['design/loads.html'] = loadsPage(loads, joined)
  await watchFramePaint(cdp)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})(${JSON.stringify(files)}, ${JSON.stringify(LIBRARIES)}, ${JSON.stringify(SKETCH)}, ${JSON.stringify(BASE)})` })
  await cdp.begins?.()
  let heldPr = process.env.GH === 'remote' && name.endsWith('-320')
  if (heldPr) await ev("sessionStorage.setItem('gh-cold', '1')")
  await cdp('Page.reload')

  const shot = async (what) => writeFileSync(join(OUT, `html-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) {
      const value = await ev(expr).catch(() => undefined)
      if (value) return value
      await sleep(50)
    }
    await shot('timeout')
    assert.fail(`Timed out: ${expr}\nasked: ${await ev('window.__asked.slice(-12).join(", ")')}\n${logs.slice(-8).join('\n')}`)
  }
  const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const at = (path) => `.file[aria-label="design/${path}"]`
  const clickAfterRead = async (x, y) => {
    if (heldPr) {
      heldPr = false
      // The narrow header moves the button after its position was read but before the pointer goes down.
      await ev("sessionStorage.removeItem('gh-cold'); window.__readPr(); 0")
      await wait(query(`${at('loads.html')} .gh-viewed`))
      const button = query('[data-anchor="file-view:preview:design/loads.html"]')
      assert.ok(await ev(`!${button}.contains(document.elementFromPoint(${x}, ${y}))`), 'the first coordinates no longer hit Preview')
    }
    await click(x, y)
  }
  const press = presser({ ev, click: clickAfterRead, shot, wait, query })
  const show = (path, view) => press(`[data-anchor="file-view:${view}:design/${path}"]`)
  const frame = `${at('checkout.html')} iframe`
  const place = (what) => wait(`window.__at?.${what}`)
  const newest = (what) => `window.__said.filter((x) => x.${what} !== undefined).at(-1)?.${what}`
  const last = (what) => ev(newest(what))
  const total = () => last('total')
  /** A press at a place in a page, from the top left of its frame. */
  const inside = async ([x, y], of = frame) => {
    const [left, top] = await ev(`(() => { const r = ${query(of)}.getBoundingClientRect(); return [r.x, r.y] })()`)
    await click(left + x, top + y)
    await sleep(150)
  }
  const gate = (shut) => ev(shut ? 'window.__gate = new Promise((go) => { window.__open = go }); 0' : '{ const go = window.__open; window.__gate = undefined; go() }')

  // Nothing is read, asked for or drawn before the press.
  await wait(query(`${at('checkout.html')} .view-lines`))
  assert.deepEqual([await ev('window.__asked'), await ev(`document.querySelectorAll('iframe').length`)], [[], 0])
  // What the first reading of a page loads by itself, with no policy anywhere: nothing. The real code reads it, and goes no further, as no file it
  // asks for comes. Then the same page in a frame, where all of it loads: so the server would have seen it.
  assert.equal(await ev(`document.querySelectorAll('meta[http-equiv]').length`), 0)
  await gate(true)
  await ev(`${query(at('loads.html'))}.scrollIntoView()`)
  await show('loads.html', 'preview')
  await wait('window.__asked.length === 7')
  await sleep(600)
  assert.deepEqual([hits, await ev(`document.querySelectorAll('iframe').length`)], [[], 0], 'the first reading loads nothing')
  await show('loads.html', 'code')
  await gate(false)
  await ev(`{ const f = document.createElement('iframe'); f.srcdoc = ${JSON.stringify(loadsPage(live, liveJoined))}; f.id = 'live'; f.style.cssText = 'position: fixed; inset: 0; width: 400px; height: 400px; z-index: 99'; document.body.append(f) }`)
  const unseen = () => [...LOADS.map((x) => `live /${x}`), 'live joined'].filter((x) => !hits.some((hit) => hit.startsWith(x)))
  for (let i = 0; i < 60 && unseen().length; i++) await sleep(50)
  assert.deepEqual(unseen(), [], 'where a page may load, all of it does, and the address that is only connected to is')
  await ev(`document.getElementById('live').remove()`)
  hits.length = 0
  await ev(`${query(at('checkout.html'))}.scrollIntoView()`)
  // Orca's own policy for its frames, which a page in one is under too.
  await ev(`document.head.append(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: ${JSON.stringify(ORCA)} }))`)
  // The page takes its time, and the person reads on below it: that line stays where it is when the page comes.
  await show('receipt.html', 'preview') // makes the diff longer than the screen
  await wait(query(`${at('receipt.html')} iframe`))
  await ev('window.__asked = []')
  await gate(true)
  await show('checkout.html', 'preview')
  await wait('window.__asked.length === 7') // its text on the side that shows, and six files
  const line = `${at('tries.html')} .view-line`
  await wait(query(line))
  await ev(`${query(line)}.scrollIntoView({ block: 'center' })`)
  await sleep(400)
  const y = () => ev(`${query(line)}.getBoundingClientRect().y`)
  // Without the browser's own way to do so, which it leaves out at times.
  await ev(`document.querySelector('.diff').style.overflowAnchor = 'none'`)
  const [read, tall] = [await y(), await ev(`${query(at('checkout.html'))}.offsetHeight`)]
  await gate(false)
  await wait(query(frame))
  await wait(`${newest('total')} === 48`)
  await sleep(300)
  assert.ok(await ev('document.querySelector(".diff").scrollTop') > 0)
  assert.ok(await ev(`${query(at('checkout.html'))}.offsetHeight`) > tall + 300, 'the page is taller than what was there')
  assert.ok(Math.abs(await y() - read) <= 1, `the line that is read moved from ${read} to ${await y()}`)
  await show('receipt.html', 'code')
  assert.equal(await total(), 48)
  const asked = await ev('window.__asked')
  assert.deepEqual(asked.toSorted(), [
    'base https://fonts.googleapis.com/css2?family=Inter', 'base https://unpkg.com/acme-sketch@1.0.0/sketch.js', 'base https://unpkg.com/acme-ui-money@1.4.2/money.js', 'base https://unpkg.com/acme-ui@2.1.0/more.css for https://unpkg.com/acme-ui@2.1.0/ui.css 2.1.0', 'base https://unpkg.com/acme-ui@2.1.0/ui.css', 'base https://unpkg.com/acme-ui@2.1.0/ui.js',
    'base https://unpkg.com/acme-other@1.0.0/other.css for https://unpkg.com/acme-ui@2.1.0/ui.css 2.1.0',
    'head design/checkout.html', 'head design/checkout.js', 'head design/data.js', 'head design/old.js', 'head design/order.css'
  ].toSorted(), 'the files of the side that shows are read, and only the addresses in the page are asked for')
  await ev(`${query(at('checkout.html'))}.scrollIntoView()`)
  const rows = () => rowsOf(ev)
  /** What loaded from elsewhere, with what can be taken back. */
  const loaded = async (taken) => {
    const fold = () => ev(`${query(`${at('checkout.html')} .page-in .page-fold`)}.click()`)
    await fold()
    if (taken) await wait(query(`[data-anchor="page.takeBack:${taken}"]`))
    const list = await ev(`[...document.querySelectorAll('.page-in > ul > li')].map((x) => [x.querySelector('b').textContent, !!x.querySelector('button')])`)
    await fold()
    return list
  }
  assert.deepEqual(await loaded(), [['acme-ui 2.1.0', false], ['acme-ui-money 1.4.2', false]])
  assert.deepEqual((await rows()).toSorted(), [['acme-sketch 1.0.0', true], ['css2?family=Inter', true], ['design/old.js', false], ['https://commit.invalid/design/secret.png', false], ['https://unpkg.com/acme-other@1.0.0/other.css', false]])
  await sleep(300)
  await shot('not-loaded')

  // A new commit comes while what the person let is on its way: for its page they let nothing yet, and the row asks again. Until that page is there the
  // old one shows, drawn once more too: a press in its list does nothing. Both are said.
  const commit = (sha) => ev(`{ const doc = JSON.parse(window.__text); doc.github.headSha = '${sha}'; window.__gh.pr.headSha = '${sha}'; window.__replace(JSON.stringify(doc)) }`)
  const sketches = () => ev(`window.__asked.filter((x) => x.includes('acme-sketch'))`)
  const load = '[data-anchor="page.load:acme-sketch 1.0.0"]'
  const told = `document.querySelector('[data-anchor="bar.message"]')?.textContent.includes('리뷰가 바뀌었어요. 다시 눌러 주세요.')`
  await ev('window.__asked = []; window.__readers = []; window.__own = new Promise((go) => { window.__give = go }); 0')
  await gate(true)
  await press(load)
  await wait('window.__asked.filter((x) => x.includes("acme-sketch")).length === 1')
  await commit('c'.repeat(40))
  await wait('window.__readers.length === 1')
  await gate(false)
  await wait(told)
  await wait(`!${told}`)
  await press(load)
  await wait(told)
  await ev('window.__own = undefined; window.__give()')
  await wait(`window.__asked.filter((x) => x.includes('acme-sketch')).length === 2`)
  await wait(`document.querySelector('${load}:not(:disabled)')`)
  await sleep(300)
  assert.deepEqual(await sketches(), ['base https://unpkg.com/acme-sketch@1.0.0/sketch.js let 1.0.0', 'base https://unpkg.com/acme-sketch@1.0.0/sketch.js'])
  assert.ok(await ev(query(load)))

  // The person lets the package load. Without npm the row says so and keeps its button; then the package draws.
  await ev('window.__offline = true')
  await press(load)
  await wait(`document.querySelector('${load}:not(:disabled)')`)
  assert.equal(await last('sketch'), undefined)
  assert.equal((await rows()).filter(([, ask]) => ask).length, 2)
  await ev('window.__offline = false')
  await press(load)
  // It draws in a frame that shows: the open list is above it.
  await wait(`(${query(frame)}?.scrollIntoView({ block: 'nearest' }), window.__said.some((x) => x.sketch > 0))`)
  assert.deepEqual(await loaded('acme-sketch@1.0.0'), [['acme-ui 2.1.0', false], ['acme-ui-money 1.4.2', false], ['acme-sketch 1.0.0', true]])
  assert.equal((await rows()).length, 4)
  await sleep(300)

  // The wireframe is worked with: its form and its state. A redraw of the review leaves it as it is, and so does full width.
  if (wide) {
    await inside(await place('code'))
    await cdp('Input.insertText', { text: 'SPRING' })
    await inside(await place('apply'))
    await wait(`${newest('total')} < 48`)
    assert.equal(Math.round(await total() * 100), 4320)
    const said = await ev('window.__said.length')
    await ev('window.__on.theme.forEach((fn) => fn())')
    await sleep(400)
    assert.equal(await ev('window.__said.length'), said, 'the page did not start again')
    await ev(`{ ${query(frame)}.mine = 1 }`)
    await press('[data-anchor="screens.wide:design/checkout.html"]')
    await wait(query('.wide iframe'))
    await sleep(500)
    assert.deepEqual([await ev(`document.querySelectorAll('iframe').length`), await ev(`${query('.wide iframe')}.mine`), await ev('window.__said.length')], [1, 1, said], 'the same page runs on, wide')
    await inside(await place('code'), '.wide iframe')
    await cdp('Input.insertText', { text: '!' })
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await wait(`${newest('total')} === 48`) // what was typed before is still there: SPRING! is no code
    await shot('wide-one')
    await press('[data-anchor="wide.close"]')
    await wait(`!document.querySelector('.wide iframe')`)
    await sleep(300)
    assert.equal(await ev(`${query(frame)}.mine`), 1)
    const count = await ev('window.__said.length')
    // A new commit: the page that shows stays, as it was left, where nothing in it changed. Where its style sheet did, the new page comes.
    const reads = () => ev(`window.__asked.filter((x) => x === 'head design/order.css').length`)
    await ev(`{ window.__least = Infinity; const watch = () => { window.__least = Math.min(window.__least, ${query(`${at('checkout.html')} .file-preview`)}?.offsetHeight ?? 0); requestAnimationFrame(watch) }; watch() }`)
    const once = await reads()
    await commit('d'.repeat(40))
    for (let i = 0; i < 100 && await reads() === once; i++) await sleep(50)
    assert.equal(await reads(), once + 1, 'the new commit is read')
    await sleep(600)
    assert.deepEqual([await ev('window.__said.length'), await ev(`${query(frame)}.mine`)], [count, 1], 'the same page runs on')
    await ev(`window.__css = ${JSON.stringify(`${page['order.css']} form { border-top: 8px solid #1a7f37; }`)}`)
    await commit('e'.repeat(40))
    await wait(`!${query(frame)}.mine && window.__said.length > ${count}`)
    // The next commit comes while the page's own text is still read: that read ends at once, and the page that shows stays meanwhile.
    await ev(`{ ${query(frame)}.mine = 2; window.__own = new Promise((go) => { window.__give = go }); window.__readers = [] }`)
    await commit('f'.repeat(40))
    await wait('window.__readers.length === 1')
    await commit('9'.repeat(40))
    await wait('window.__readers.length === 2')
    assert.deepEqual(await ev(`[window.__stops.includes(window.__readers[0]), window.__stops.includes(window.__readers[1]), ${query(frame)}.mine]`), [true, false, 2])
    const seen = await reads()
    await ev('window.__own = undefined; window.__give()')
    for (let i = 0; i < 100 && await reads() === seen; i++) await sleep(50)
    assert.equal(await reads(), seen + 1, 'only the newest commit goes on')
    assert.ok(await ev('window.__least') > 400, 'the preview never collapses')
    await sleep(500)
  }
  await shot('after')

  await press('[data-anchor="page.side:design/checkout.html"]')
  await wait(`document.querySelectorAll('${frame}').length === 2`)
  await sleep(700)
  assert.ok((await ev('window.__asked')).includes('base design/checkout.js'))
  assert.equal(await ev(`[...document.querySelectorAll('${frame}')].every((x) => x.checkVisibility())`), true)
  await shot('side')
  await press('[data-anchor="screens.wide:design/checkout.html"]')
  await wait(`document.querySelectorAll('.wide iframe').length === 2`)
  await sleep(500)
  await shot('wide')
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('.wide iframe')`)
  await wait(`document.activeElement.dataset.anchor === 'screens.wide:design/checkout.html'`)
  assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'), true)
  await show('checkout.html', 'code')
  assert.equal(await ev(`document.querySelectorAll('iframe').length`), 0, 'Code ends the page')
  // Closed while a large library comes in parts: no part more is asked for, and the worker is told to keep the rest no longer.
  // The request for one that is on its way ends too, as Orca ends it by its signal.
  await ev(`{ const { request } = orca.plugin; orca.plugin.request = (name, input, o) => name !== 'answer.part' || !o?.signal ? request(name, input, o) : Promise.race([request(name, input, o), new Promise((_, no) => o.signal.addEventListener('abort', () => (window.__ended++, no(o.signal.reason))))]) }`)
  await ev('window.__parts = []; window.__hold = new Promise((go) => { window.__go = go }); 0')
  await show('checkout.html', 'preview')
  await wait('window.__parts.length')
  await show('checkout.html', 'code')
  await wait('window.__ended === 1 && window.__parts.length === 2')
  await ev('window.__go(); window.__hold = undefined')
  await sleep(300)
  assert.deepEqual(await ev('window.__parts'), [0, JSON.stringify({ name: 'acme-ui', version: '2.1.0', data: Buffer.from(LIBRARIES['https://unpkg.com/acme-ui@2.1.0/ui.js'].text).toString('base64') }).length])

  // A new file has one side, and a link to a place in the page goes there.
  await show('receipt.html', 'preview')
  await wait(query(`${at('receipt.html')} iframe`))
  assert.equal(await ev(`!!${query(`${at('receipt.html')} .file-preview .segmented`)}`), false)
  await sleep(500)
  await inside([50, 122], `${at('receipt.html')} iframe`)
  await wait(`${newest('total')} > 400`)
  assert.deepEqual(await wait('window.__said.find((x) => x.reached)?.reached'), [], 'a press opens no window and moves no tab')
  await show('receipt.html', 'code')

  // A library that would fill the page, and whose parts then do not come, takes no room from the file after it.
  await ev(`window.__parts = []; window.__page = '<!doctype html><script src="https://unpkg.com/acme-lost@1.0.0/lost.js"></script><script src="data.js"></script><p>Lost'`)
  await gate(true)
  await show('receipt.html', 'preview')
  await wait('window.__parts.length === 2')
  await gate(false)
  await wait(query(`${at('receipt.html')} iframe`))
  assert.deepEqual(await rows(), [['https://unpkg.com/acme-lost@1.0.0/lost.js', false]])
  await show('receipt.html', 'code')
  await ev('window.__page = undefined')

  // Files made to stop the review: style sheets that import each other again and again, endless addresses, comments without an end.
  // Six files are read at once; what is closed meanwhile asks for no more.
  await ev('window.__most = 0; window.__asked = []; window.__stopped = 0')
  await gate(true)
  await show('heavy.html', 'preview')
  await wait('window.__asked.length === 7') // the page itself, and six
  await show('heavy.html', 'code')
  await gate(false)
  await sleep(400)
  assert.deepEqual(await ev('[window.__asked.length, window.__stopped]'), [7, 2], 'the page, and the preview it is of')
  // How long the review stood still meanwhile is only told: it says more of the computer than of the code.
  await ev(`{ window.__stop = 0; let was = performance.now(); setInterval(() => { const now = performance.now(); window.__stop = Math.max(window.__stop, now - was); was = now }, 10) }`)
  await show('heavy.html', 'preview')
  await wait(query(`${at('heavy.html')} iframe`))
  await sleep(300)
  assert.equal(await ev('window.__most'), 6)
  assert.equal(await ev('window.__asked.length') - 8, 150, // without the seven before, and the page itself
    'the files of a page have an end')
  assert.ok((await rows()).length <= 450, 'the list has an end')
  assert.ok((await rows()).some(([what]) => what === 'design/big.css'), 'a style sheet over 2 MiB is not searched')
  console.log('longest stop', Math.round(await ev('window.__stop')), 'ms')
  await show('heavy.html', 'code')

  // Every way out. The page itself says what it could do; the servers and the UDP port say what arrived.
  const triesFrame = query(`${at('tries.html')} iframe`)
  await show('tries.html', 'preview')
  const tried = await wait('window.__said.find((x) => x.got)')
  assert.deepEqual(tried, { got: { static: [] }, ran: 0 })
  if (wide) { // it went to another address: the browser's own page about that is not shown, and the page can be started again
    // Leave once on command, so the restarted document stays long enough to report that it ran.
    await ev(`${triesFrame}.contentWindow.postMessage('leave', '*')`)
    await wait(`${query(`${at('tries.html')} .page-frames [role="alert"]`)} && !${query(`${at('tries.html')} iframe`)}`)
    await shot('left')
    const reports = await ev('window.__said.filter((x) => x.got).length')
    await press(`${at('tries.html')} .page-frames .link`)
    await wait(`${triesFrame} && window.__said.filter((x) => x.got).length > ${reports}`)
  }
  // Let the browser's own refusals arrive before testing the bound on extra messages.
  await ev(`${triesFrame}.contentWindow.postMessage('flood', '*')`)
  await wait('window.__said.some((x) => x.flooded)')
  const floods = (await rows()).filter(([what]) => /^flood/.test(what)).length
  assert.ok(floods > 0 && floods <= 20, `the list has an end: ${floods}`)
  if (!wide) { // the refusal of its form takes the page away, and its list with it
    await ev(`${triesFrame}.contentWindow.postMessage('leave', '*')`)
    await wait('window.__said.some((x) => x.refused)')
  }
  await sleep(1000)
  // One is known: a page that sends itself to another address. Chrome opens an empty connection to it before it asks the policy whether the frame
  // may go there, and no request follows (`moved /…` would be one). docs/reference.md says so.
  assert.deepEqual([hits.filter((x) => x !== 'moved'), calls], [[], []], 'nothing but the empty connection of a page that moves left the frame')
  assert.ok(hits.length <= 1, `one connection at most, not ${hits.length}`)
  console.log('connections of the page that moves:', hits.length)
  assert.match(await ev('location.pathname'), /\/index\.html$/)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  for (const server of servers) server.close()
  udp.close()
  console.log('PASS html-preview')
}
