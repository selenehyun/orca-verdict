// Shoot the demo from the current editor with seeded worker and GitHub replies.
import { readFileSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { open, root, virtual, sleep } from '../../../design/marketing/src/browser.mjs'
import { heldFrames } from './times.mjs'
import { REVIEW_EXT } from '../../../src/build.mjs'
import { Finder, take } from '../../../src/symbols-thread.mjs'

const work = join(root, '.shots/film'), out = join(work, 'pics'), SCALE = 3.2
registerHooks({ resolve: (name, from, next) => {
  try { return next(name, from) } catch (error) {
    if (!['ERR_MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT'].includes(error.code) || !/^\.\.?\//.test(name)) throw error
    return next(name + '.ts', from)
  }
} })
const [D, { submissionKey, newestSent }] = await Promise.all([import('./data.mjs'), import('../../../src/decisions.ts')])
virtual.set('/.shots/main.js', readFileSync(join(work, 'main.js')))
let job
const browser = await open(work)
const anchor = (n) => `document.querySelector('[data-anchor="${n}"]')`
const button = (t) => `[...document.querySelectorAll('button')].filter((b) => b.checkVisibility() && b.innerText.trim().startsWith('${t}')).at(-1)`
const INIT = (extra, sent) => `{ const D = Date; globalThis.__at = D.parse('2026-12-18T09:05:00Z')
  globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(globalThis.__at) } }
  D.now = Date.now = () => globalThis.__at
  window.__asked = [];
  const J = ${JSON.stringify(sent)}
  const extra = () => ({
    'agent.attach': async () => ({ workspace: { id: 'ws1', name: 'shop' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } }),
    'review.diskText': async () => ({ text: window.__text }), 'upload.part': async ({ token, text }) => { window.__up = (token ? window.__up : '') + text; return { token: 'up' } },
    'review.handoff': async (input) => { window.__submitted = (input.upload ? JSON.parse(window.__up) : input).submitted.text; return { gen: 'shot-worker' } },
    'skills.scan': async () => ({ list: [] }), 'skills.list': () => new Promise((done) => (window.__list = done)),
    ${job !== 'tour' ? '' : `'history.find': async () => ({ rows: J.history }), 'history.line': async () => ({ row: J.history[0] }), 'history.patch': async () => ({ path: 'src/price.ts', on: [3], hunks: [] }),
    'history.threads': async (input) => ({ threads: input.number === 96 ? J.threads : [] }),`}
    'file.picture': async ({ ref }) => ({ data: J.pictures[/^(b|main)/.test(ref) ? 0 : 1] }),
    'symbols.text': async ({ path }) => ({ text: J.code[path] ?? '' }), 'file.read': async ({ path }) => ({ text: J.code[path] ?? '' }),
    'symbols.find': (input) => new Promise((done) => __asked.push({ input, done: ({ answer, rows }) => { for (const batch of rows) for (const tell of __pon['symbols.live']) tell({ id: input.id, ...batch }); done(answer) } })),
    ${extra} })
  window.__edit = (change) => { const r = JSON.parse(window.__text); change(r); window.__replace(JSON.stringify(r)) }
  let handlers
  Object.defineProperty(window, '__handlers', { configurable: true, get: () => handlers, set: (v) => { handlers = Object.assign(v, extra()) } })
  addEventListener('DOMContentLoaded', () => document.head.append(
    Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/design/marketing/src/tokens.css' }),
    Object.assign(document.createElement('style'), { textContent: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; font-variant-ligatures: none !important } kbd, [data-anchor="bar.send"] > .inline-flex, [data-slot="keys"], .cost-wrap, #ask-keys, .card-foot .say, .card-foot .spacer, .card-resize { display: none !important }' }))) }`
async function pictures() {
  const summary = (after) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design/marketing/src/tokens.css"><style>
  * { box-sizing: border-box; margin: 0 } body { width: 420px; height: 286px; padding: 20px 24px; background: #1b1b1f; font: 400 15px 'Verdict Sans'; color: #f1f1f3 }
  main { height: 246px; padding: 18px 22px; border-radius: 10px; background: #2b2b32 } h3 { display: flex; align-items: center; justify-content: space-between; height: 28px; font-size: 18px; font-weight: 600; margin-bottom: 14px }
  p { display: flex; justify-content: space-between; line-height: 34px } .vip { color: #4cc764; font-weight: 600 } .total { font-weight: 600 }
  em { padding: 0 9px; border-radius: 9px; background: #6d4aff; color: #fff; font: 600 13px/22px 'Verdict Sans' }
  button { width: 100%; height: 42px; margin-top: 14px; border: 0; border-radius: 8px; background: #f1f1f3; color: #1c1c1f; font: 600 15px 'Verdict Sans' }</style>
  <main><h3>Order summary${after ? '<em>VIP</em>' : ''}</h3><p><span>2 items</span><span>$48.00</span></p><p><span>Shipping</span>${after ? '<span class="vip">Free</span>' : '<span>$4.99</span>'}</p>
  <p class="total"><span>Total</span><span>${after ? '$48.00' : '$52.99'}</span></p><button>Pay now</button></main>`
  const all = []
  for (const after of [false, true]) {
    virtual.set(`/component-${after}.html`, summary(after)); const p = await browser.page({ width: 420, height: 286, scale: 3 })
    await p.go(`/component-${after}.html`); await p.until(`document.readyState === 'complete' && document.querySelector('h3')`, 'component'); await p.ev(`document.fonts.ready.then(() => 1)`)
    all.push(`data:image/png;base64,${(await p.shot()).toString('base64')}`); await p.close()
  }
  return all
}
async function screen(data, run, { w = 700, h = 1500, list = false, rec, extra = '', query = '&home=1', ready } = {}) {
  virtual.set(`/scripts/shots/d-${job}${REVIEW_EXT}`, JSON.stringify(data)); if (rec) virtual.set(`/scripts/shots/d-${job}.rec.json`, JSON.stringify(rec))
  const p = await browser.page({ width: w, height: h, scale: SCALE, init: INIT(extra, { history: D.history, threads: D.threads, code: D.code, pictures: job === 'tour' ? await pictures() : [] }) })
  const mouse = (type, xy) => p.cdp('Input.dispatchMouseEvent', { type, x: xy[0], y: xy[1], button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 })
  let scene = job
  const until = async (expr, what = expr) => { for (let i = 0; i < 100; i++) { const v = await p.ev(`(async () => { const v = await (${expr}); return v instanceof Element ? true : v })()`); if (v) return v; await sleep(80) } throw new Error(`${scene}: not on screen: ${what}`) }
  const word = (text, part = text) => until(`(() => { for (const line of document.querySelectorAll('.view-line')) {
    if (!line.checkVisibility() || !line.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(text)})) continue
    const nodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
    for (let n = nodes.nextNode(); n; n = nodes.nextNode()) { const i = n.textContent.replaceAll('\\u00a0', ' ').indexOf(${JSON.stringify(part)}); if (i < 0) continue
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${part.length}); const b = r.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
      if (b.width && line.contains(document.elementFromPoint(x, y))) return [x, y] } } })()`, `line "${text}"`)
  const click = async (xy) => { await mouse('mouseMoved', xy); await mouse('mousePressed', xy); await mouse('mouseReleased', xy) }
  const press = async (el) => { const target = await until(`(() => {
      const e = (${el})
      if (!e || e.disabled) return
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
      if (e.contains(document.elementFromPoint(x, y))) return [x, y]
    })()`, 'press target ' + el)
    await click(target)
    return target
  }
  const box = (selector) => p.ev(`(() => {
    const element = (${selector})
    if (!element?.checkVisibility()) return null
    const r = element.getBoundingClientRect()
    return r.width && r.height ? [r.x, r.y, r.width, r.height] : null
  })()`)
  const save = (name, marks) => writeFileSync(join(out, `${name}.json`), JSON.stringify(marks))
  /** spots: buttons for the pointer. rows: every line of code and every head of a file, by which two pictures are laid over each other. */
  const snap = async (name, spots = {}, { rest = true, text = [] } = {}) => {
    scene = name
    for (const words of text) await until(`document.body.innerText.includes(${JSON.stringify(words)})`, `required text "${words}"`)
    const keys = await p.ev(`[...document.querySelectorAll('kbd, [data-anchor="bar.send"] > .inline-flex')].some((e) => e.checkVisibility())`)
    if (keys) throw new Error(`${name}: a keyboard shortcut is visible`)
    if (rest) await mouse('mouseMoved', [2, 2])
    await p.still(); writeFileSync(join(out, `${name}.png`), await p.shot())
    const rows = await p.ev(`(() => { const all = []; for (const s of document.querySelectorAll('section.file')) { if (!s.checkVisibility()) continue; const path = s.ariaLabel, seen = {}, b = s.getBoundingClientRect(); all.push([path, b.y, b.height, b.x])
      for (const e of s.querySelectorAll('.view-line')) { if (!e.checkVisibility() || e.closest('.peekview-widget, .line-history, .line-card')) continue; const r = e.getBoundingClientRect(), t = path + '|' + e.textContent.replaceAll('\\u00a0', ' '); if (!r.height) continue; seen[t] = (seen[t] ?? 0) + 1; all.push([t + '|' + seen[t], r.y, r.height, r.x]) } } return all.sort((a, b) => a[1] - b[1]) })()`)
    const m = { w, h, scale: SCALE, diff: await box(`document.querySelector('.diff')`), spots: {}, rows }
    if (!m.diff) throw new Error(`${name}: missing diff pane`)
    for (const [k, e] of Object.entries(spots)) { m.spots[k] = typeof e === 'string' ? await box(e) : e; if (!m.spots[k]) throw new Error(`${name}: missing ${k} (${e})`)
      const [x, y, width, height] = m.spots[k]
      if (x + width / 2 < 0 || x + width / 2 >= w || y + height / 2 < 0 || y + height / 2 >= h) throw new Error(`${name}: ${k} is outside the shot`) }
    save(name, m)
    console.log(name, w, h, JSON.stringify(m.spots), rows.length)
    return m
  }
  try {
    await p.go(`/scripts/shots/index.html?file=d-${job}${REVIEW_EXT}&level=off&mode=unified&theme=dark&locale=en&color=purple&director=off&gh=${rec ? 'remote' : ''}&rec=d-${job}.rec.json${query}`)
    await p.until(ready ?? `document.querySelector('.view-line, .card, .chip, .file')`, job)
    await p.ev(`Promise.all(['400 13px "Verdict Sans"', '600 13px "Verdict Sans"', '400 12px "Verdict Mono"'].map((x) => document.fonts.load(x)))`)
    if (!list) await p.ev(`(() => { const b = document.querySelector('[data-anchor="header.list"]'); if (b.ariaExpanded === 'true') b.click() })()`)
    await p.still(); await run({ p, mouse, until, word, click, press, snap, save })
    if (p.errors.length) throw new Error(p.errors[0])
  } catch (e) { const failed = await p.shot().catch(() => null); if (failed) writeFileSync(join(out, `failed-${job}.png`), failed); throw new Error(`${job}: ${e.message}`, { cause: e }) } finally { await p.close() }
}
const run = (a, b) => ({ session: 't1', id: 'run1', items: [{ name: 'code-review', status: a }, { name: 'checkout-rules', status: b }] })
const answers = (p, until) => {
    const f = new Finder(io, { types: true }), g = new Finder(io, {}); let n = 0
    const serve = async (done) => { for (let i = 0; i < 60 && !(await p.ev(`!!(${done})`)); i++) {
      const input = await p.ev(`__asked[${n}]?.input`); if (!input) { await sleep(80); continue }
      const rows = [], answer = input.want === 'type' ? await f.type(input.spot) : input.want === 'definition' ? await g.definition(input.spot) : await take(g.usages(input.spot, input.where.files), (x) => rows.push(x))
      if (rows.length) answer.sent = rows.flatMap((x) => x.rows).length
      await p.ev(`__asked[${n++}].done(${JSON.stringify({ answer, rows })}), 1`) } await until(done) }
    return serve
}
const io = { tree: async () => Object.keys(D.code), read: async (paths) => paths.map((x) => D.code[x]), grep: async (names) => Object.keys(D.code).filter((x) => names.some((n) => D.code[x].includes(n))) }
const jobs = {
  // No agent is open yet: the menu says that the run starts one.
  skills: () => screen(D.review(), async ({ p, until, press, snap }) => {
    const pop = `document.querySelector('.skills-pop')`, tick = (i) => `document.querySelectorAll('.skills-list input')[${i}]`
    await snap('s0', { skills: `document.querySelector('.skills-btn')` }); await press(`document.querySelector('.skills-btn')`); await snap('s1', { pop })
    await p.ev(`window.__list({ agent: 'claude', list: ${JSON.stringify(D.SKILLS)} }), 1`); await until(`document.querySelectorAll('.skills-list li').length === 4`)
    await snap('s2', { pop, a: tick(0), b: tick(1) }, { text: ['code-review', 'checkout-rules'] }); await press(tick(0)); await snap('s3', { pop, b: tick(1) }); await press(tick(1)); await snap('s4', { pop, run: button('Run (') })
  }, { extra: `'agent.attach': async () => ({ workspace: { id: 'ws1', name: 'shop' }, next: null })` }),
  tour: () => screen(D.review({ skillRun: run('running', 'queued') }), async ({ p, until, word, click, press, snap, save }) => {
    await until(`document.querySelector('.skill-chip')`)
    await until(`document.querySelectorAll('.moved-title').length >= 2`)
    const tour = await snap('t0', { chip: `document.querySelector('.skill-chip')`, move: `document.querySelector('section[aria-label="src/total.ts"] .moved-go')` })
    await click(await word('shipping(cart)', 'return'))
    tour.spots.tax = [...await press(`document.querySelector('.line-note')`), 0, 0]
    save('t0', tour)
    await until(`document.querySelectorAll('.line-history .lh-commit').length === 2 && document.querySelector('.line-history .lh-of [aria-expanded]')`)
    await p.ev(`document.querySelector('.line-history .lh-of [aria-expanded]').click()`); await until(`document.querySelector('.line-history .gh-c')`)
    await snap('t1', { history: `document.querySelector('.line-history')`, comment: `document.querySelector('.line-history .gh-c')` }, { text: ['Round once, on the invoice'] })
    const path = 'src/ui/OrderSummary.tsx'
    const open = anchor(`screens:${path}`)
    const screens = `document.querySelector('section[aria-label="${path}"] .screens')`
    await press(open)
    await until(`(() => {
      const panel = ${screens}, images = panel?.querySelectorAll('img')
      return images?.length === 2 && [...images].every((image) => image.naturalWidth > 0) && panel.innerText.includes('changed area')
    })()`, `t2: loaded before and after images and changed area count for ${path}`)
    await snap('t2', { screens, open }, { text: ['Images 1'] })
  }, { h: 3600 }),
  usages: () => screen(D.review({ skillRun: run('running', 'queued') }), async ({ p, until, word, click, press, snap }) => {
    await until(`document.querySelectorAll('.moved-title').length >= 2`); const serve = answers(p, until)
    const name = await word('export async function withRetry', 'withRetry'); await click(name); await p.key('F12', 'F12', 8)
    await serve(`document.querySelectorAll('.peekview-widget .referenceMatch').length > 1 && document.querySelector('.peekview-widget .preview .view-line')`)
    const use = `[...document.querySelectorAll('.peekview-widget .referenceMatch')].at(-1)`; await press(use); await serve(`document.querySelector('.peekview-widget .preview')?.innerText.replaceAll('\u00a0', ' ').includes('api.post')`)
    await snap('tu', { name: [...name, 0, 0], peek: `document.querySelector('.peekview-widget')`, use })
  }, { h: 3600 }),
  desk: () => screen({ ...D.review({ skillRun: run('done', 'done') }), findings: D.findings() }, async ({ p, mouse, until, word, press, snap }) => {
    const card = (id) => `document.querySelector('article#card-${id}')`, top = () => p.ev(`(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop > 0 && !e.closest('.monaco-editor')) e.scrollTop = 0 })()`), serve = answers(p, until)
    await until(`document.querySelector('.skill-chip')`); await until(card('empty')); await snap('d0', { file: `document.querySelector('.file-head')` }, { text: ['An empty cart crashes the checkout'] })
    const items = await word('cart.items[0]', 'items'); await mouse('mouseMoved', [items[0], items[1] + 1]); await mouse('mouseMoved', items)
    await serve(`[...document.querySelectorAll('.monaco-hover')].some((x) => x.innerText.includes('At least one'))`); await snap('d2', { items: [...items, 0, 0] }, { rest: false })
    await mouse('mouseMoved', [2, 2]); await sleep(500); await snap('d4', { dismiss: anchor('btn.dismiss') })
    await press(anchor('btn.dismiss')); await snap('d9', { reason: button('False positive') })
    await press(button('False positive')); await until(card('twice')); await snap('d10', { accept: anchor('btn.accept') })
    await press(anchor('btn.accept')); await until(`!document.querySelector('article.card')`); await snap('d12', { finish: anchor('bar.send'), bar: anchor('bar') })
    for (let i = 0; i < 9; i++) await p.key('J', 'KeyJ', 8) // every file was looked at
    await press(anchor('bar.send')); await until(anchor('finish.send')); await snap('d13', { dialog: `document.querySelector('.summary')`, send: anchor('finish.send') })
    // The hand-off as the worker writes it into the file, then the agent's review_attach_fix.
    await press(anchor('finish.send')); await until('!!window.__submitted'); const sent = JSON.parse(await p.ev('window.__submitted')), at = '2026-12-18T09:05:10Z', key = submissionKey(sent)
    const handoff = { at, path: 'live', agent: 'claude', terminalId: 't1', workspace: 'shop', key }
    await p.ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...sent, status: 'submitted', handoff }))}); window.__pon['handoff.done'].forEach((f) => f({ result: ${JSON.stringify({ ...handoff, file: 'shop' + REVIEW_EXT })} })), 1`)
    await until(`!document.querySelector('.summary') && document.querySelector('[data-anchor="header.status"]')?.textContent.startsWith('Sent')`); await press(`[...document.querySelectorAll('button, [role=tab]')].find((b) => b.innerText.trim().startsWith('Findings'))`); await top(); await snap('e0')
    await p.ev(`globalThis.__at += 6 * 60000; window.__edit((r) => { r.status = 'done'; r.checks = { at: '2026-12-18T09:11:00Z', items: [{ name: 'tests', status: 'pass' }] }; r.findings.find((f) => f.id === 'twice').fix = ${JSON.stringify(D.fix('2026-12-18T09:11:00Z', newestSent(sent) ?? at))} }), 1`)
    await until(anchor('btn.deltaNext')); await top(); await snap('e1', { next: anchor('btn.deltaNext'), bar: anchor('delta') }, { text: ['Since you last looked', '1 new fix', 'Next new'] })
    await press(anchor('btn.deltaNext')); await until(`${card('twice')}?.querySelector('[data-anchor="card.fix"]')`); await top(); await snap('e2', { ok: anchor('btn.fixOk'), fix: anchor('card.fix'), card: card('twice') }, { text: ['Fix OK', 'Fix again'] })
  }, { w: 1000, list: true }),
  github: async () => {
    const read = (name) => JSON.parse(readFileSync(join(root, 'scripts/shots', name), 'utf8'))
    // A short file, so that the way to its thread is short too.
    const data = read('readme-pr' + REVIEW_EXT), rec = read('readme-pr.rec.json'), file = 'src/coupon.ts'
    const was = (ten) => `export function discount(total: number, code?: string): number {\n  if (code === 'TEN') return ${ten}\n`
    data.files = [D.change(file, was('total - 10') + '  return total\n}\n', was('Math.max(0, total - 10)') + "  if (code === 'VIP') return total * 0.8\n  return total\n}\n")]
    const talk = rec.threads.find((t) => t.comments.some((c) => /combinable/.test(c.body))); rec.threads = [{ ...talk, path: file, line: 3, startLine: 2, originalLine: 3, originalStartLine: 2 }]
    await screen(data, async ({ until, snap }) => { const t = `document.querySelector('.gh-thread:not(.folded)')`; await until(t); await snap('g0', { thread: t, file: `document.querySelector('section.file')`, box: `${t}.querySelector('textarea')` }) }, { h: 1200, rec, query: '', ready: `document.querySelector('.gh-thread')` })
  }
}
try {
  for (job of Object.keys(jobs)) {
    console.time(job)
    await jobs[job]()
    console.timeEnd(job)
  }
  await import('./assets.mjs')
  const page = await browser.page({ width: 1920, height: 1080, scale: .25 })
  try {
    await page.go('/design/marketing/out/composition/index.html')
    await page.until('window.__film || document.readyState === "complete"', 'film composition')
    if (page.errors.length) throw new Error(page.errors.join('\n'))
    const film = await page.ev('window.__film.ready.then(() => window.FILM)')
    for (const [i, t] of heldFrames(film).entries()) {
      await page.ev(`window.__film.draw(${t}), true`)
      writeFileSync(join(work, 'holds', `${String(i + 1).padStart(2, '0')}.png`), await page.shot())
    }
  } finally { await page.close() }
} finally { browser.close() }
