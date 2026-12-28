// An HTML file as a page, on the real screen: a wireframe of React and Babel that is pressed in, what was not loaded, both sides, wide, and
// every way out of its frame that was tried. The files are invented. The libraries come from npm through src/libraries.ts, as in the worker.
import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { libraries } from '../../src/libraries.ts'

const BASE = 'b'.repeat(40)

const checkout = (now) => `<!doctype html>
<html>
<head>
<title>Checkout</title>
<script src="https://cdn.tailwindcss.com"></script>
<script>tailwind.config = { theme: { extend: { colors: { brand: '#1f6feb' } } } }</script>
<link rel="stylesheet" href="./order.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">
<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@babel/standalone@7.26.4/babel.min.js"></script>
<script src="https://unpkg.com/acme-sketch@1.0.0/sketch.js" defer></script>
<script type="module">import { chart } from 'https://esm.sh/acme-chart'</script>
</head>
<body class="bg-slate-50 p-6">
<div id="root"></div>
<script type="text/babel">
  const rows = [['Mug', 24], ['Notebook', 24]]
  function Checkout() {
    const [code, setCode] = React.useState('')
    const [off, setOff] = React.useState(false)
    const total = rows.reduce((sum, [, price]) => sum + price, 0) * (off ? 0.9 : 1)
    React.useEffect(() => parent.postMessage({ total }, '*'), [total])
    return <form className="order mx-auto max-w-md rounded-lg border bg-white p-6 shadow-sm" onSubmit={(e) => { e.preventDefault(); setOff(code === 'SPRING') }}>
      <img src="" alt="" className="hidden" />
      <h1 className="text-xl font-semibold">Order summary</h1>
      <ul className="my-4 divide-y">{rows.map(([name, price]) => <li key={name} className="flex justify-between py-2"><span>{name}</span><span>\${price}.00</span></li>)}</ul>
      ${now ? `<div className="mb-4 flex gap-2">
        <input id="code" className="w-full rounded border px-3 py-2" placeholder="Discount code" value={code} onChange={(e) => setCode(e.target.value)} />
        <button id="apply" className="rounded border px-3 py-2">Apply</button>
      </div>
      {off && <p className="mb-2 text-green-700">10% off</p>}` : ''}
      <p className="mb-4 flex justify-between font-semibold"><span>Total</span><span>\${total.toFixed(2)}</span></p>
      <button type="button" className="w-full rounded bg-brand py-2 text-white">Pay now</button>
    </form>
  }
  ReactDOM.createRoot(document.getElementById('root')).render(<Checkout />)
</script>
</body>
</html>`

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
    dataScript: `const s = document.createElement('script'); s.src = 'data:text/javascript,window.ran=1'; document.body.append(s)`,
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
const triesPage = (O, U, last) => `<!doctype html><head><link rel="preconnect" href="${O}/static"><base href="${O}/"><meta http-equiv="refresh" content="0;url=${O}/refresh"></head><body>
<iframe srcdoc="<script>1</script>"></iframe><object data="${O}/object"></object>
<noscript><p title="</noscript><link rel=preconnect href=${O}/noscript>"></p></noscript>
<svg><style><a title="</style><link rel=preconnect href=${O}/svg>"></style></svg>
<template><link rel="preconnect" href="${O}/template"></template>
<div id="box"></div>
<script type="application/json" id="tries">${JSON.stringify(tries(O, U)).replaceAll('</', '<\\/')}</script>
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
  setTimeout(() => { parent.postMessage({ got, ran: window.ran }, '*'); ${last} }, 800)
</script></body>`

const heavy = {
  ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`design/s${i}.css`, `@import "s${i + 1}.css"; @import "s${i + 1}.css"; @import "s${i + 1}.css";`])),
  'design/heavy.html': `<!doctype html><style>@import "s0.css";</style><style>${'url('.repeat(50_000)}</style><style>${'@import '.repeat(20_000)}</style><style>${'/*'.repeat(50_000)}</style>
<script type="module">${'import a '.repeat(10_000)}</script>${Array.from({ length: 8_000 }, (_, i) => `<img src="https://a.example/${i}">`).join('')}<p>Heavy`
}

/** In the page before anything else: answers for the worker, noted in `__asked`. */
function worker(files, given, BASE) {
  window.__asked = []
  window.__said = []
  const allowed = new Set()
  addEventListener('message', (e) => { if (e.data?.got || e.data?.total || e.data?.refused || e.data?.reached) window.__said.push(e.data) })
  const base64 = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
  let handlers
  Object.defineProperty(window, '__handlers', { get: () => handlers, set: (v) => {
    handlers = Object.assign(v, {
      'file.read': async ({ path, ref }) => (window.__asked.push(path), { text: files[`${ref.startsWith(BASE) ? 'base' : 'head'}:${path}`] ?? files[path] ?? '' }),
      'page.file': async ({ path }) => (window.__asked.push(path), path === 'design/order.css' && window.__css ? { data: base64(window.__css) } : files[path] ? { data: base64(files[path]) } : { not: 'missing' }),
      'page.library': async ({ address, allow }) => {
        window.__asked.push(address)
        if (!address.includes('acme-sketch')) return given[address] ? { parts: address } : { not: 'address' }
        if (allow) allowed.add(address)
        const of = { name: 'acme-sketch', version: '1.0.0' }
        return allowed.has(address) ? { ...of, data: base64('document.body.insertAdjacentHTML("beforeend", "<p id=sketch>Sketch</p>")') } : { ...of, not: 'little', ask: true }
      },
      'answer.part': async ({ token, offset }) => { // as src/gh-model.ts partOf
        const text = JSON.stringify(given[token])
        return { text: text.slice(offset, offset + 300_000), ...(offset + 300_000 < text.length ? { next: offset + 300_000 } : {}) }
      }
    })
  } })
}

export async function scene({ ev, cdp, click, key, sleep, OUT, logs, name }) {
  const wide = name.endsWith('-1400')
  const hits = [], calls = []
  const outside = createServer((q, r) => (hits.push(q.url), r.end())).listen(0, '127.0.0.1')
  const udp = dgram.createSocket('udp4').on('message', () => calls.push('udp')).bind(0)
  await Promise.all([outside, udp].map((x) => new Promise((ok) => x.once('listening', ok))))
  const dir = mkdtempSync(join(tmpdir(), 'html-preview-'))
  const load = libraries(dir, (text) => console.log(text))
  const given = {}
  const named = ['https://cdn.tailwindcss.com/', ...[...checkout(true).matchAll(/https:\/\/unpkg\.com\/(?!acme)[^"]+/g)].map((m) => m[0]), 'https://fonts.googleapis.com/css2?family=Inter']
  for (const address of named) {
    for (let i = 0; i < 3 && !given[address]?.data; i++) given[address] = await load(address, async () => false)
    if (!address.includes('fonts')) assert.ok(given[address].data, `${address}: ${given[address].not}`)
  }
  rmSync(dir, { recursive: true, force: true })
  const O = `http://127.0.0.1:${outside.address().port}`
  const files = {
    'base:design/checkout.html': checkout(false), 'head:design/checkout.html': checkout(true),
    'design/order.css': '.order { border-top: 4px solid #1f6feb; }',
    'design/receipt.html': `<!doctype html><title>Receipt</title><style>body { font: 16px sans-serif; padding: 24px } #end { margin-top: 1200px }</style><h1>Receipt</h1><a href="#end">Terms</a><p id="end">Terms of sale</p><script>addEventListener("scroll", () => parent.postMessage({ total: scrollY }, "*")); addEventListener("click", () => { const reached = []; if (open("${O}/window")) reached.push("window"); try { top.location = "${O}/top"; reached.push("top") } catch {} parent.postMessage({ reached }, "*") })</script>`,
    ...heavy,
    'design/tries.html': triesPage(O, udp.address().port, wide ? `location.href = '${O}/moved'` : `box.firstChild.method = 'post'; box.firstChild.submit()`)
  }
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(${worker})(${JSON.stringify(files)}, ${JSON.stringify(given)}, ${JSON.stringify(BASE)})` })
  await cdp('Page.reload')

  const shot = async (what) => writeFileSync(join(OUT, `html-${what}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) {
      const value = await ev(expr).catch(() => undefined)
      if (value) return value
      await sleep(50)
    }
    await shot('timeout')
    assert.fail(`Timed out: ${expr}\n${logs.slice(-8).join('\n')}`)
  }
  const query = (selector) => `document.querySelector(${JSON.stringify(selector)})`
  const at = (path) => `.file[aria-label="design/${path}"]`
  const press = async (selector) => {
    await wait(query(selector))
    await ev(`${query(selector)}.scrollIntoView({ block: 'nearest' })`)
    await sleep(100)
    await click(...await ev(`(() => { const r = ${query(selector)}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
    await sleep(100)
  }
  const show = (path, view) => press(`[data-anchor="file-view:${view}:design/${path}"]`)
  const frame = `${at('checkout.html')} iframe`
  const text = (selector) => ev(`${query(selector)}?.innerText.replace(/\\s+/g, ' ').trim()`)
  const total = async () => (await ev('window.__said.filter((x) => x.total).at(-1)?.total'))
  /** A press at a place in the wireframe, from the top middle of its frame. */
  const inside = async (x, y, of = frame) => {
    const [left, top] = await ev(`(() => { const r = ${query(of)}.getBoundingClientRect(); return [r.x + r.width / 2, r.y] })()`)
    await click(left + x, top + y)
    await sleep(150)
  }

  // Nothing is read, asked for or drawn before the press.
  await wait(query(`${at('checkout.html')} .view-lines`))
  assert.deepEqual([await ev('window.__asked'), await ev(`document.querySelectorAll('iframe').length`)], [[], 0])
  await show('checkout.html', 'preview')
  await wait(query(frame))
  await wait('window.__said.length')
  assert.equal(await total(), 48)
  const asked = await ev('window.__asked')
  assert.deepEqual(asked.filter((x) => /package|base/.test(x)), [], 'only the side that shows is read')
  await ev(`${query(at('checkout.html'))}.scrollIntoView()`)
  await sleep(700) // Tailwind draws its styles
  const head = await text(`${at('checkout.html')} .file-preview .screens-name`)
  for (const used of ['react 18.3.1', 'react-dom 18.3.1', '@babel/standalone 7.26.4', 'tailwindcss 3.4.17']) assert.ok(head.includes(used), head)
  const list = await ev(`[...document.querySelectorAll('.page-out li')].map((x) => [x.querySelector('code').textContent, !!x.querySelector('button')])`)
  assert.deepEqual(list.sort(), [['https://esm.sh/acme-chart', false], ['https://fonts.googleapis.com/css2?family=Inter', false], ['https://unpkg.com/acme-sketch@1.0.0/sketch.js', true]])
  await shot('not-loaded')

  // The person lets the package load; the row then names it.
  await press('.page-out li button')
  await wait(`${query('.page-out')}.querySelectorAll('li').length === 2`)
  assert.match(await text(`${at('checkout.html')} .file-preview .screens-name`), /acme-sketch 1\.0\.0/)
  await wait('window.__said.length > 1')
  await sleep(700)

  // The wireframe is worked with: its form, its state and its redraws. A redraw of the review leaves it as it is.
  if (wide) {
    const [code, apply] = [[-60, 190], [165, 190]]
    await inside(...code)
    await cdp('Input.insertText', { text: 'SPRING' })
    await inside(...apply)
    await wait('window.__said.at(-1).total < 48')
    assert.equal(Math.round(await total() * 100), 4320)
    const said = await ev('window.__said.length')
    await ev('window.__on.theme.forEach((fn) => fn())')
    await sleep(400)
    assert.equal(await ev('window.__said.length'), said, 'the page did not start again')
    // A new commit: the page that shows stays, as it was left, where nothing in it changed. Where its style sheet did, the new page comes.
    const commit = (sha) => ev(`{ const doc = JSON.parse(window.__text); doc.github.headSha = '${sha}'; window.__gh.pr.headSha = '${sha}'; window.__replace(JSON.stringify(doc)) }`)
    const reads = () => ev(`window.__asked.filter((x) => x === 'design/order.css').length`)
    await ev(`{ const x = ${query(frame)}; x.mine = 1; window.__least = Infinity; const watch = () => { window.__least = Math.min(window.__least, ${query(`${at('checkout.html')} .file-preview`)}?.offsetHeight ?? 0); requestAnimationFrame(watch) }; watch() }`)
    const once = await reads()
    await commit('d'.repeat(40))
    for (let i = 0; i < 100 && await reads() === once; i++) await sleep(50)
    assert.equal(await reads(), once + 1, 'the new commit is read')
    await sleep(600)
    assert.deepEqual([await ev('window.__said.length'), await ev(`${query(frame)}.mine`)], [said, 1], 'the same page runs on')
    await ev(`window.__css = '.order { border-top: 8px solid #1a7f37; }'`)
    await commit('e'.repeat(40))
    await wait(`!${query(frame)}.mine && window.__said.length > ${said}`)
    assert.ok(await ev('window.__least') > 400, 'the preview never collapses')
    await sleep(700)
  }
  await shot('after')

  await press('[data-anchor="page.side:design/checkout.html"]')
  await wait(`document.querySelectorAll('${frame}').length === 2`)
  await sleep(1500)
  assert.equal(await ev(`[...document.querySelectorAll('${frame}')].every((x) => x.checkVisibility())`), true)
  await shot('side')
  await press('[data-anchor="screens.wide:design/checkout.html"]')
  await wait(`document.querySelectorAll('.wide iframe').length === 2`)
  await sleep(1500)
  await shot('wide')
  await key('Escape', 'Escape')
  await wait(`!document.querySelector('.wide iframe')`)
  await wait(`document.activeElement.dataset.anchor === 'screens.wide:design/checkout.html'`)
  assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'), true)
  await show('checkout.html', 'code')
  assert.equal(await ev(`document.querySelectorAll('iframe').length`), 0, 'Code ends the page')

  // A new file has one side, and a link to a place in the page goes there.
  await show('receipt.html', 'preview')
  await wait(query(`${at('receipt.html')} iframe`))
  assert.equal(await ev(`!!${query(`${at('receipt.html')} .file-preview .segmented`)}`), false)
  await sleep(500)
  const [across] = await ev(`[${query(`${at('receipt.html')} iframe`)}.clientWidth]`)
  await inside(50 - across / 2, 122, `${at('receipt.html')} iframe`)
  await wait('window.__said.at(-1).total > 400')
  assert.deepEqual(await wait('window.__said.find((x) => x.reached)?.reached'), [], 'a press opens no window and moves no tab')
  await show('receipt.html', 'code')

  // Files made to stop the review: style sheets that import each other again and again, endless addresses, comments without an end.
  await ev(`{ window.__stop = 0; let was = performance.now(); setInterval(() => { const now = performance.now(); window.__stop = Math.max(window.__stop, now - was); was = now }, 10) }`)
  await show('heavy.html', 'preview')
  await wait(query(`${at('heavy.html')} iframe`))
  await sleep(300)
  assert.ok(await ev('window.__stop') < 1500, `the review stopped for ${await ev('window.__stop')} ms`)
  assert.ok(await ev(`document.querySelectorAll('.page-out li').length`) <= 450, 'the list has an end')
  console.log('longest stop', Math.round(await ev('window.__stop')), 'ms')
  await show('heavy.html', 'code')

  // Every way out. The page itself says what it could do; the server and the UDP port say what arrived.
  // Moving the frame itself is Orca's to stop: this is the line of its policy that does.
  await ev(`document.head.append(Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: "frame-src 'none'" }))`)
  await show('tries.html', 'preview')
  const said = await wait('window.__said.find((x) => x.got)')
  assert.deepEqual(said, { got: { static: [] }, ran: 0 })
  if (!wide) await wait('window.__said.some((x) => x.refused)')
  await sleep(1000)
  assert.deepEqual([hits, calls], [[], []], 'nothing left the frame')
  assert.match(await ev('location.pathname'), /\/index\.html$/)
  assert.ok((await ev(`document.querySelectorAll('.page-out li').length`)) <= 25)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC ')), [])
  outside.close()
  udp.close()
  console.log('PASS html-preview')
}
