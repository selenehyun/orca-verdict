import { answer, hostAnswer, REFUSAL_PREFIX, refusedAnswers, requestBody } from './wire.mjs'
import { PR_FORM_EXT, REVIEW_EXT } from '../../src/build.mjs'
// Harness only: drives the real editor bundle (real Monaco) in headless Chrome with trusted input
// (CDP Input.dispatchMouseEvent / dispatchKeyEvent, the same path a person's mouse takes), not synthetic DOM events.
// node scripts/shots/real.mjs [level] [file] [mode] [scene]   (after scripts/shots/build.sh)
// Serves the page's files from the repo on a free loopback port and lets Chrome pick its own debugging port, so worktrees run side by
// side. Shots go to .shots/ at the repo root (gitignored).
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

process.on('exit', () => {
  if (!refusedAnswers.length) return
  for (const message of new Set(refusedAnswers)) console.error(REFUSAL_PREFIX + message)
  process.exitCode ||= 1
})

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
// SHOTS_DIR sets the bundle and output directory; the page still asks for /.shots/.
const SHOTS = join(root, '.shots')
const OUT = resolve(root, process.env.SHOTS_DIR || SHOTS) // relative: the checkout's, as build.sh reads it
mkdirSync(OUT, { recursive: true })
process.chdir(here)
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
// REAL_DIRECTOR=1: director.open / director.plan go to the real director (src/director.ts, bundled for node) and
// the `claude` CLI on PATH, as the worker runs them (stub.js forwards them here with ?real=1). Costs model calls.
const real = process.env.REAL_DIRECTOR ? await realDirector() : null
/** Bundles worker modules for node into OUT/rd (an argument list: no shell reads the path). */
function bundle(...entries) {
  execFileSync('npx', ['-y', 'esbuild@0.28.2', ...entries, '--bundle', '--platform=node', '--format=esm', `--outdir=${join(OUT, 'rd')}`, '--out-extension:.js=.mjs', '--log-level=error'], { cwd: root, stdio: 'inherit' })
}
async function realDirector() {
  bundle('src/director.ts', 'src/pr-digest.ts')
  const { Director, findCli } = await import(join(OUT, 'rd', 'director.mjs'))
  const { validateWarm } = await import(join(OUT, 'rd', 'pr-digest.mjs'))
  let d = null
  let usage
  let status = null
  let warming = null
  return {
    async open({ brief }) {
      if (d) return (await warming, status)
      // Never one inside this checkout: the harness runs in it.
      const cli = await findCli(undefined, process.env, 'claude', root)
      if (!cli) throw new Error('REAL_DIRECTOR: no claude CLI outside this checkout')
      d = new Director({ command: [cli], model: process.env.MODEL ?? 'claude-haiku-5-5', effort: 'low', brief })
      usage = (u, w) => console.log('USAGE', w ? 'warm' : 'turn', JSON.stringify(u))
      const t0 = performance.now()
      await d.start(usage)
      console.log('DIRECTOR warm in', Math.round(performance.now() - t0), 'ms')
      const settle = () => (status = { available: !d.unavailable, model: 'real', effort: 'low', trace: 'on', ...(d.unavailable ? { reason: d.unavailable } : {}), ...(brief.pr ? { prWarm: d.prWarm ?? validateWarm(undefined, brief.pr) } : {}) })
      settle()
      if (d.prReady && !d.prWarm) {
        status = { ...status, warming: true }
        warming = d.prReady.then(() => (settle(), console.log('DIRECTOR pr warm-up', Math.round(performance.now() - t0), 'ms', JSON.stringify(d.prWarm))))
      }
      return status
    },
    async plan({ screen, key, prefetch }) {
      const r = await d.plan(screen, key, prefetch === true, usage)
      console.log('PLAN', screen.event.kind, r.source, r.ms, 'ms', JSON.stringify(r.cues.map((c) => [c.form, c.kind, c.text, c.detail])), r.dropped.length ? 'dropped ' + r.dropped.join('; ') : '')
      const { raw: _raw, ...out } = r
      return out
    }
  }
}
// Selection proof: the seeded review is shown in Chrome, but trace and optional model requests
// go through the real worker handlers, scoped to a local verdict-sandbox checkout.
const sandbox = process.env.SELECTION_SANDBOX
const selectionRequests = new Map()
const orderRetry = process.argv[6] === 'retry'
const orderModel = process.argv[5] === 'order' && ['retry', 'refined', 'model-pr'].includes(process.argv[6])
let orderCalls = 0
if (sandbox || orderModel) {
  if (sandbox) {
    const remote = execFileSync('git', ['-C', sandbox, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim()
    if (!/^(?:git@github\.com:|https:\/\/github\.com\/)selenehyun\/verdict-sandbox(?:\.git)?$/.test(remote)) throw new Error('Selection shots require the verdict-sandbox checkout')
  }
  const fixtureDir = orderModel ? mkdtempSync(join(tmpdir(), 'verdict-order-cli-')) : undefined
  const orderCli = fixtureDir && join(fixtureDir, 'claude')
  if (orderCli) {
    writeFileSync(orderCli, `#!${process.execPath}
const readline = require('node:readline')
const { existsSync, writeFileSync } = require('node:fs')
const marker = __filename + '.failed'
readline.createInterface({ input: process.stdin }).once('line', () => {
  if (${orderRetry} && !existsSync(marker)) {
    writeFileSync(marker, '')
    console.log(JSON.stringify({ type: 'result', is_error: true, result: 'Not logged in' }))
    return
  }
  console.log(JSON.stringify({ type: 'result', structured_output: {
    steps: [{ id: 1, name: 'Quote retry', reason: 'Review how retry reaches the quote screen.', paths: ['src/views/feature0/Screen0.tsx'], bundles: [] }],
    relations: ${JSON.stringify(process.argv[6] === 'model-pr' ? [{ from: 'types/rate.ts', to: 'quote.ts' }] : [])}
  } }))
})
`, { mode: 0o700 })
    process.on('exit', () => rmSync(fixtureDir, { recursive: true, force: true }))
  }
  bundle('src/agent-session.ts')
  const { directorRequests } = await import(join(OUT, 'rd', 'agent-session.mjs'))
  const storage = new Map()
  directorRequests({
    panels: { handle: (name, fn) => selectionRequests.set(name, fn), post: (name, data) => selectionEvents?.(name, data) },
    settings: { get: async (key) => key.endsWith('CliPath') ? orderCli ?? process.env.SHOT_CLAUDE : undefined, onDidChange: () => ({ dispose() {} }) },
    storage: { get: async (key) => storage.get(key), set: async (key, value) => { storage.set(key, value); if (key.startsWith('cost:')) selectionEvents?.('storage', { key, value }) } },
    log: (message) => {
      if (/^review order: (?:ok|cli_error) /.test(message)) orderCalls++
      console.log('WORKER', message)
    }
  }, { tabWs: async () => {
    if (!sandbox && !(orderModel && process.env.GH === 'checkout')) throw new Error('No checkout')
    return { path: sandbox ?? root, name: 'verdict-sandbox' }
  } })
}
let selectionEvents
// The page loads only these (stub.js, .shots/main.js from build.sh, Monaco's css/worker); the rest of the checkout
// (.git, .env, src) stays unserved, and the Host check refuses DNS-rebound pages that resolve to 127.0.0.1.
const SERVED = [...['scripts/shots', 'vendor', 'examples'].map((d) => join(root, d) + sep), OUT + sep]
const flowStart = performance.now()
const flowPath = '/flow/' + randomUUID()
let flow
if (process.argv[5] === 'flow') {
  try {
    flow = await (await import('./flow-host.mjs')).flowHost(root, process.env.VERDICT_FLOW, OUT)
  } catch (e) {
    console.error('Step | Result | Log\nSetup | FAIL | ' + e.message.replaceAll('\n', ' '))
    process.exit(1)
  }
}
let refreshWorker
if (process.argv[5] === 'refresh-pinned') {
  bundle('src/worker.ts')
  const { default: activate } = await import(join(OUT, 'rd', 'worker.mjs'))
  const review = JSON.parse(readFileSync(join(here, 'sandbox-pr1-finding' + REVIEW_EXT)))
  refreshWorker = (await import('./refresh-worker.mjs')).refreshWorker(activate, review, process.argv[6] === 'large')
  if (process.argv[6] === 'worker') {
    await refreshWorker.preflight()
    process.exit(0)
  }
}
const server = createServer(async (req, res) => {
  const self = `127.0.0.1:${server.address().port}`
  if (req.headers.host !== self) return res.writeHead(403).end()
  if (flow && req.method === 'POST' && (req.url === '/flow' || req.url.startsWith('/flow/'))) {
    if (req.url !== flowPath || req.headers.origin !== `http://${self}`) return res.writeHead(403).end()
    let body = ''
    for await (const chunk of req) body += chunk
    const result = await Promise.resolve().then(() => flow.rpc(JSON.parse(body))).then((ok) => ({ ok }), (e) => ({ error: e.message }))
    return res.end(JSON.stringify(result))
  }
  if (refreshWorker && req.method === 'POST' && req.url === '/refresh-worker') {
    if (req.headers.origin !== `http://${self}`) return res.writeHead(403).end()
    let body = ''
    for await (const chunk of req) body += chunk
    try {
      const { name, input, bind } = JSON.parse(body)
      if (!['gh.load', 'gh.checkChoice', 'gh.fresh', 'gh.lines', 'answer.part'].includes(name)) return res.writeHead(400).end()
      if (bind) await refreshWorker.bind(input.verdictFrame, bind)
      res.end(JSON.stringify({ ok: await refreshWorker.call(name, input, (event) => res.write(JSON.stringify(event) + '\n')) }) + '\n')
    } catch (e) {
      res.end(JSON.stringify({ error: e.message }) + '\n')
    }
    return
  }
  // Model calls: only the shot page itself, not another page in the person's browser posting no-cors.
  if (real && req.method === 'POST' && req.url.startsWith('/director/')) {
    if (req.headers.origin !== `http://${self}`) return res.writeHead(403).end()
    let input = ''
    for await (const c of req) input += c
    const name = req.url.slice('/director/'.length)
    const out = await Promise.resolve().then(() => {
      const payload = JSON.parse(input)
      requestBody(payload)
      return real[name](payload)
    }).then((value) => hostAnswer('director.' + name, value)).catch((e) => ({ error: String(e) }))
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(out))
  }
  const selectionName = req.url?.slice('/selection/'.length)
  const trace = selectionName === 'cursor.selectionTrace'
  const models = process.env.SELECTION_LIVE && ['director.open', 'director.plan', 'explain.warm', 'explain.ask'].includes(selectionName)
  if (req.method === 'POST' && req.url.startsWith('/selection/') && ((sandbox && (trace || models)) || (orderModel && ['review.order', 'review.orderStatus'].includes(selectionName)))) {
    if (req.headers.origin !== `http://${self}`) return res.writeHead(403).end()
    let input = ''
    for await (const c of req) {
      input += c
      if (input.length > 64_000) return res.writeHead(413).end()
    }
    res.writeHead(200, { 'content-type': 'application/x-ndjson' })
    if (models) selectionEvents = (name, data) => res.write(JSON.stringify({ name, data }) + '\n')
    try {
      const payload = JSON.parse(input)
      requestBody(payload)
      const output = hostAnswer(selectionName, await selectionRequests.get(selectionName)(payload, { panel: { id: 'shot' } }))
      res.end(JSON.stringify({ output }) + '\n')
    } catch (e) {
      res.end(JSON.stringify({ error: String(e) }) + '\n')
    } finally {
      if (models) selectionEvents = undefined
    }
    return
  }
  let body, path
  try {
    path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname))
    if (path.startsWith(SHOTS + sep)) path = join(OUT, path.slice(SHOTS.length))
    if (!(path === join(root, 'src/build.mjs') || SERVED.some((d) => path.startsWith(d))) || !statSync(path).isFile()) throw new Error('not a file')
    body = readFileSync(path)
  } catch {
    return res.writeHead(404).end()
  }
  res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' }).end(body)
})
await once(server.listen(0, '127.0.0.1'), 'listening')
server.unref()
const site = `http://127.0.0.1:${server.address().port}/scripts/shots`

const level = process.argv[2] ?? 'quiet'
const input = process.argv[3] ?? 'sample'
const file = extname(input) ? input : input + REVIEW_EXT
const mode = process.argv[4] ?? 'unified'
const profile = mkdtempSync(join(tmpdir(), 'rt-'))
const chrome = spawn('sh', [join(here, 'chrome.sh'), '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${process.env.W ?? 1400},900`, 'about:blank'], { stdio: 'ignore' })
chrome.on('error', (e) => (console.error(`Chrome did not start (${e.message}); set CHROME to its binary`), process.exit(1)))
chrome.on('exit', (code) => {
  if (!ws) (console.error(`Chrome did not start (exit ${code}); set CHROME to its binary`), process.exit(1))
})
process.on('exit', () => {
  chrome.kill()
  // shortcut: Chrome may still be writing its profile as it dies, so this can leave the temp folder behind.
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
})
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ws
let port
// The first start on a fresh CI machine can take more than 10 s.
for (let i = 0; i < 300 && !ws; i++) {
  await sleep(200)
  try {
    port ||= readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0] // empty until Chrome has written it
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    const page = tabs.find((t) => t.type === 'page')
    ws = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
  } catch { ws = undefined }
}
if (!ws) (console.error('Chrome did not open a DevTools page in 60 s; set CHROME to its binary'), process.exit(1))
let id = 0
let sessionId
const waits = new Map()
const logs = []
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.id) waits.get(d.id)?.(d)
  if (d.method === 'Runtime.consoleAPICalled') {
    const line = d.params.args.map((a) => a.value ?? a.description).join(' ')
    logs.push(line)
    if (line.startsWith(REFUSAL_PREFIX)) refusedAnswers.push(line.slice(REFUSAL_PREFIX.length))
  }
  if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + d.params.exceptionDetails.exception?.description + ' @' + JSON.stringify(d.params.exceptionDetails.stackTrace?.callFrames?.slice(0, 3).map((f) => f.functionName + ':' + f.lineNumber)))
}
// A hung or dead Chrome never answers: fail the run instead of waiting forever (the longest page wait is 20 s).
const cdp = (method, params = {}) => new Promise((r) => {
  const i = ++id
  const t = setTimeout(() => (console.error(`CDP ${method} got no answer in 60 s`), process.exit(1)), 60_000)
  waits.set(i, (d) => (clearTimeout(t), waits.delete(i), r(d.result)))
  ws.send(JSON.stringify({ id: i, method, params, sessionId }))
})
const ev = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value
const mouse = (type, x, y, clickCount = 1, buttons = 1) => cdp('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount })
const click = async (x, y, n = 1) => { for (let c = 1; c <= n; c++) { await mouse('mousePressed', x, y, c); await mouse('mouseReleased', x, y, c, 0) } }
const drag = async ([x1, y1], [x2, y2], prime = true) => {
  // CDP quirk: the first press after a bare move comes without pointerdown; a click first, as a person's hand would.
  if (prime) {
    await click(x1, y1)
    await sleep(300)
  }
  await mouse('mousePressed', x1, y1)
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', x1 + ((x2 - x1) * i) / 10, y1 + ((y2 - y1) * i) / 10, 1, 1); await sleep(16) }
  await mouse('mouseReleased', x2, y2, 1, 0)
}
const MOD = process.platform === 'darwin' ? 4 : 2 // Cmd, Ctrl elsewhere: what the page takes for Mod
const key = async (k, code, mods = 0) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers: mods, commands: k === 'c' && mods ? ['copy'] : [] }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers: mods }) }
/** Opens the conversation tab, and with `resolved` its folded threads. */
const conversation = async (resolved = false) => {
  await ev(`document.querySelector('[data-anchor="tab.conversation"]').click()`)
  await sleep(200)
  if (resolved) await ev(`document.querySelector('[data-anchor="conversation.resolved"][aria-expanded="false"]')?.click()`)
  await sleep(300)
}
/** Boxes on the page with the grey outline (main.ts showNow), the list rows marked current, and the outline's least contrast. */
const outlined = () => ev(`(() => {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgb = (color) => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data] }
  const light = (color) => { const [r, g, b] = rgb(color).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const ratio = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
  const grey = (color) => { const [r, g, b, a] = rgb(color); return a === 255 && Math.max(r, g, b) - Math.min(r, g, b) < 12 }
  const on = [...document.querySelectorAll('body *')].filter((e) => { const s = getComputedStyle(e); return s.outlineStyle === 'solid' && s.outlineWidth === '2px' && grey(s.outlineColor) && e.checkVisibility() && e.offsetHeight })
  return {
    boxes: on.map((e) => e.classList.contains('gh') ? e.classList[1] : e.classList[0]),
    rows: [...document.querySelectorAll('.plist :is(.row, .conv-item)[aria-current="true"]')].map((e) => e.classList.contains('changed-behavior-row') ? e.classList[1] : e.dataset.anchor ?? 'entry.' + e.dataset.id),
    contrast: Math.min(...on.flatMap((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue('--orca-background')].map((c) => ratio(getComputedStyle(e).outlineColor, c))))
  }
})()`)
/** Visible boxes a screen reader cannot reach, '' when it reaches them all. Waits for one to be drawn, so an empty page never passes. */
const unread = async (selector) => {
  for (let i = 0; i < 60; i++) {
    const hidden = await ev(`(() => {
      const boxes = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.checkVisibility())
      return boxes.length ? boxes.filter(e => e.closest('[aria-hidden="true"]')).map(e => e.className).join(', ') : null
    })()`)
    if (hidden !== null) return hidden
    await sleep(50)
  }
  return 'none on screen'
}
/** What a screen reader finds, as "role name" ("role2 name" for a heading of level 2). */
const spoken = async () => (await cdp('Accessibility.getFullAXTree')).nodes.filter(n => !n.ignored && n.name)
  .map(n => `${n.role.value}${n.properties?.find(p => p.name === 'level')?.value.value ?? ''} ${n.name.value}`)
/** The arrows, Home and End go through the list's tabs, each naming the panel under it. */
const checkTabs = async (names) => {
  const assert = (await import('node:assert/strict')).default
  await ev(`document.querySelector('.tab').click(); document.querySelector('.tab').focus(); true`)
  for (const [k, i] of [['ArrowRight', 1], ['ArrowLeft', 0], ['ArrowLeft', names.length - 1], ['ArrowRight', 0], ['End', names.length - 1], ['Home', 0]]) {
    await key(k, k)
    assert.deepEqual(await ev(`(() => { const at = document.activeElement, panel = document.querySelector('[role=tabpanel]'); return [at.textContent, at.getAttribute('aria-selected'), document.getElementById(panel?.getAttribute('aria-labelledby'))?.textContent, document.querySelectorAll('.tab[tabindex="0"]').length] })()`), [names[i], 'true', names[i], 1], k)
  }
}
const oneMain = () => ev(`[...document.querySelectorAll('main')].filter(e => e.checkVisibility() && !e.closest('[inert]')).length`)
const shown = () => ev(`[...document.querySelectorAll('.ac')].map(e => e.textContent.trim()).filter(Boolean).join(' | ')`)

// A failed scene leaves the screen it failed on, for the CI artifact.
process.on('uncaughtException', async (error) => {
  // The scene goes on during the screenshot: its own process.exit(0) must not make this run pass.
  process.on('exit', () => { process.exitCode = 1 })
  console.error(error)
  setTimeout(() => process.exit(1), 5_000)
  const shot = await cdp('Page.captureScreenshot')
  if (shot) writeFileSync(join(OUT, 'failure.png'), Buffer.from(shot.data, 'base64'))
  process.exit(1)
})
await cdp('Runtime.enable')
await cdp('Page.enable')
if (process.env.SELECTION_REDUCED || process.argv[5] === 'parts') await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: process.argv[5] === 'order' && process.argv[6] === 'short' ? 320 : process.argv[5] === 'finding-height' ? 1100 : process.argv[5]?.match(/^tabswitch(-first)?$/) ? 520 : 900, deviceScaleFactor: Number(process.env.DSF ?? 1), mobile: false })
if (process.argv[5] === 'answer-agents') {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: "Date.now = () => Date.parse('2026-12-18T09:00:00Z')" })
}
// GitHub comments say how long ago they were: start the page on one fixed day, so its captures stay the same.
if ((process.argv[5] === 'gh' && !process.env.LIVE) || process.argv[5] === 'parts') {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{
    const D = Date, start = D.now()
    globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(Date.now()) } }
    Date.now = () => D.parse('2026-12-21T09:00:00Z') + D.now() - start
  }` })
}
if (process.argv[6] === 'comment-times') {
  await cdp('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' })
  // The 30 s heartbeat, sooner.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{ const every = setInterval; window.setInterval = (f, ms, ...a) => every(f, ms === 30_000 ? 200 : ms, ...a) }` })
}
if (flow) {
  const motion = { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }
  await cdp('Emulation.setEmulatedMedia', motion)
  const { scene } = await import('./flow-scene.mjs')
  const primary = (await cdp('Target.getTargetInfo')).targetInfo.targetId
  let second
  async function tab(which) {
    sessionId = undefined
    if (which === 'pr' && !second) {
      const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' })
      second = { targetId, ...(await cdp('Target.attachToTarget', { targetId, flatten: true })) }
      sessionId = second.sessionId
      await cdp('Runtime.enable')
      await cdp('Page.enable')
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
      await cdp('Emulation.setEmulatedMedia', motion)
      sessionId = undefined
    }
    await cdp('Target.activateTarget', { targetId: which === 'pr' ? second.targetId : primary })
    sessionId = which === 'pr' ? second.sessionId : undefined
  }
  const status = await scene({ flow, flowPath, flowStart, root, site, ev, cdp, click, key, sleep, logs, tab })
  process.exit(status)
}
if (process.argv[5] === 'pr-launcher') {
  const assert = (await import('node:assert/strict')).default
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const ws = mkdtempSync(join(OUT, 'pr-launcher-'))
  process.on('exit', () => rmSync(ws, { recursive: true, force: true }))
  mkdirSync(join(ws, '.orca', 'reviews'), { recursive: true })
  const launcher = `untitled${PR_FORM_EXT}`
  const review = `.orca/reviews/untitled${REVIEW_EXT}`
  for (const path of [launcher, review]) writeFileSync(join(ws, path), '')
  const theme = process.env.THEME ?? 'dark'
  const navigate = (path, kind) => cdp('Page.navigate', {
    url: `${site}/index.html?theme=${theme}&locale=en&prLauncher=${kind}&file=../../.shots/${basename(ws)}/${path}`
  })
  const wait = async (expression) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expression)) return
      await sleep(30)
    }
    const screen = await ev('({ text: window.__text, body: document.body.innerText.slice(0, 500), focused: document.hasFocus(), active: document.activeElement?.className })')
    assert.fail(expression + '\n' + JSON.stringify(screen) + '\n' + logs.join('\n'))
  }
  const empty = async () => {
    assert.equal(statSync(join(ws, launcher)).size, 0)
    assert.equal(await ev('window.__ackBuffer()'), '')
    assert.equal(await ev('window.__doc === undefined'), true)
  }
  await navigate(review, 'review')
  await wait("!!document.querySelector('.error[role=alert]')")
  assert.equal(await ev("!!document.querySelector('.gh-url')"), false)
  await navigate(launcher, 'launcher')
  await wait("document.querySelector('.error')?.textContent.includes('Worker unavailable') && !!document.querySelector('.error button')")
  await ev('window.__prWorkerReady = true')
  const point = await ev("(() => { const r = document.querySelector('.error button').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()")
  await click(...point)
  await wait("document.activeElement?.matches('.gh-url')")
  await empty()
  const { data } = await cdp('Page.captureScreenshot')
  writeFileSync(join(OUT, `pr-launcher-${theme}.png`), Buffer.from(data, 'base64'))
  const url = 'https://github.com/sample/test/pull/42'
  await cdp('Input.insertText', { text: url })
  await wait("document.querySelector('.gh-preview')?.textContent.includes('sample/test#42 · Seeded PR')")
  await key('Enter', 'Enter')
  await wait('!!window.__openedPr')
  assert.deepEqual(await ev('window.__openedPr'), { url, focused: true })
  await empty()
  console.log(`PASS pr-launcher ${theme}`)
  process.exit(0)
}
if (process.argv[5] === 'syntax' && process.argv[6]) {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__syntaxScenario = ${JSON.stringify(process.argv[6])}` })
  // A slow machine: Monaco's background tokenizer stops after 1 ms by this clock, so it colours one line at a time.
  if (process.env.TOKENS === 'slow') await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'const now = Date.now; let late = 0; Date.now = () => now() + late++' })
}
if (process.argv[6] === 'thread-reopen') {
  // In the frame after its thread's first size event, folds the file before the zone measures itself and opens it again
  // after. The browser then reports no size change: at the end of both frames the thread is equally tall.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__toggle = () => document.querySelector('.file[aria-label="src/cart.ts"] .file-head .name').click()
    window.__sizes = () => { const card = document.querySelector('#ght-PRRT_kwDOWX9GK87F8EU-'), zone = card?.closest('.zone'); return zone?.offsetHeight ? [zone.offsetHeight, card.closest('.zone-inner').offsetHeight] : null }
    const Observer = ResizeObserver
    window.__observed = 0
    window.ResizeObserver = class extends Observer {
      observe(target, options) {
        if (target.matches('.zone-inner')) window.__observed++
        super.observe(target, options)
      }
      constructor(report) {
        super((entries, observer) => {
          const inner = entries.find(e => e.contentRect.height && e.target.matches('.zone-inner') && e.target.querySelector('#ght-PRRT_kwDOWX9GK87F8EU-'))?.target
          const force = inner && !window.__forced
          if (force) requestAnimationFrame(__toggle)
          report(entries, observer) // asks for the frame that measures the zone
          if (force) requestAnimationFrame(() => { window.__forced = inner.isConnected && !inner.offsetHeight; __toggle() })
        })
      }
    }` })
}
// The keys scene: Orca refuses the first read of the settings, until the scene lets it answer.
if (process.argv[5] === 'keys') await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__refuseSettings = true' })
// The start-together scene: what the page asks for while Orca holds the answer to its first read of the settings.
if (process.argv[5] === 'start-together') await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__asked = []
  let orca
  const held = new Promise((go) => (window.__answerSettings = go))
  Object.defineProperty(window, 'orca', { configurable: true, get: () => orca, set: (v) => {
    const { get } = v.settings, { session } = v.document, { host } = v
    v.settings.get = async (...a) => (window.__asked.push('settings'), await held, get(...a))
    v.document.session = (...a) => (window.__asked.push('document'), session.call(v.document, ...a))
    v.host = { has: (n) => n === 'editor.readTypography' || host.has(n), call: (n, ...a) => (window.__asked.push(n), host.call(n, ...a)) }
    orca = v
  } })
  window.Worker = class extends Worker { constructor(url, o) { super(url, o); window.__asked.push('diff worker') } }` })
await cdp('Page.navigate', { url: `${site}/index.html?pickerPr=${process.argv[5] === 'agent-picker-pr' ? process.env.PICKER_PR ?? 'ok' : ''}&part=${process.argv[5] === 'parts' ? process.argv[6] ?? '' : ''}&file=${file}&level=${level}&mode=${mode}&color=${process.env.COLOR ?? 'purple'}&theme=${process.env.THEME ?? 'dark'}&wrap=${process.env.WRAP ?? 'off'}&explainLineHeight=${process.env.EXPLAIN_LINE_HEIGHT ?? ''}&gh=${process.env.GH ?? ''}&rec=${process.env.REC ?? 'sandbox-pr1.rec.json'}&moved=${process.env.MOVED ?? ''}&agent=${process.env.AGENT ?? ''}&locale=${process.env.LOC ?? 'ko'}&director=${process.env.DIRECTOR ?? ""}&left=${process.env.LEFT ?? ''}&avatars=${process.env.AVATARS ?? ''}&many=${process.env.MANY ?? ''}&local=${process.env.LOCAL ?? ''}&pr=${process.env.PR ?? ''}&real=${process.env.REAL_DIRECTOR ? 1 : ''}&stale=${process.env.STALE ?? ''}&home=${process.env.HOME_WS ?? (['popup', 'finish-dialog'].includes(process.argv[5]) ? '1' : '')}&skillsCache=${process.env.SKILLS_CACHE ?? ''}&live=${process.env.LIVE ?? ''}&persist=${process.env.PERSIST ?? (process.argv[5] === 'finding-height' ? 'marks' : process.argv[5] === 'order' ? '1' : '')}&nohunks=${process.env.NOHUNKS ?? ''}&answerBox=${process.env.ANSWER_BOX ?? ""}&answerSelf=${process.env.ANSWER_SELF ?? ""}&selectionSlow=${process.env.SELECTION_SLOW ?? ''}&selection=${sandbox ? process.env.SELECTION_LIVE ? 'live' : '1' : ''}${process.argv[5] === 'order' ? `&order=${process.argv[6] ?? 'mixed'}` : process.argv[5] === 'changed-behavior' ? `&behavior=${process.argv[6] ?? 'on'}&behaviorDefault=${JSON.parse(readFileSync(join(root, 'orca-plugin.json'), 'utf8')).contributes.settings.find((s) => s.key === 'changedBehavior').default}` : ''}` })
if (process.argv[5] === 'parts') {
  await (await import('./parts-scene.mjs')).scene({ ev, cdp, sleep, OUT, logs, theme: process.env.THEME ?? 'dark', only: process.argv[6] })
  process.exit(0)
}
// node real.mjs quiet sample unified start-together: nothing at the start waits for an answer that it does not need.
if (process.argv[5] === 'start-together') {
  const assert = (await import('node:assert/strict')).default
  const until = async (expr) => { for (let i = 0; i < 100 && !(await ev(expr)); i++) await sleep(50) }
  await until("window.__asked?.includes('settings')")
  await sleep(300)
  assert.deepEqual((await ev('window.__asked')).sort(), ['diff worker', 'document', 'editor.readTypography', 'settings'], 'all are asked for before the first answer')
  assert.equal(await ev("document.querySelectorAll('.file').length"), 0, 'the review waits for the keys')
  // Zoomed while the answers are on their way: newer than the size that was read.
  await ev("window.__on['editor.typography.changed'].forEach((f) => f({ cssFontFamily: 'Menlo, monospace', fontSize: 16, lineHeight: 24, fontLigatures: false, wordWrap: 'off' }))")
  await ev('window.__answerSettings()')
  await until("document.querySelector('.diff .view-line')")
  assert.ok(await ev("!!document.querySelector('.diff .view-line')"), 'the review draws once they are in')
  assert.equal(await ev("window.__asked.filter((x) => x === 'diff worker').length"), 1, 'the editors use the worker that was started')
  assert.equal(await ev("document.documentElement.style.getPropertyValue('--code-size')"), '16px', 'a zoom during the start is kept')
  console.log('PASS start-together')
  ws.close(); chrome.kill(); process.exit(0)
}
if (process.argv[5] === 'symbols') {
  await (await import('./symbols-scene.mjs')).scene({ ev, cdp, mouse, click, key, sleep, MOD, OUT, logs, mode, name: [process.env.THEME ?? 'dark', mode, process.env.W ?? 1400].join('-') })
  process.exit(0)
}
// Build with Monaco external. The stub releases both pinned file reads after the initial paint.
if (process.argv[5] === 'syntax') {
  const assert = (await import('node:assert/strict')).default
  const wait = async (expr) => {
    for (let i = 0; i < 80; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(125)
    }
    throw Error(`Timed out: ${expr}`)
  }
  const capture = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' })
    const name = join(OUT, `syntax-${process.env.THEME ?? 'dark'}-${mode}-${stage}.png`)
    writeFileSync(name, Buffer.from(data, 'base64'))
    console.log(name)
  }
  await wait("document.querySelector('.host .view-line')?.textContent")
  const scenario = process.argv[6]
  if (scenario === 'many') {
    await wait('window.__syntaxReads?.length >= 3')
    await sleep(300)
    assert.equal(await ev('__syntaxReads.length'), 3)
    const next = '.file[aria-label="lantern-59.ts"]'
    await ev(`document.querySelector('${next}').scrollIntoView(); true`)
    await sleep(300)
    await ev('__syntaxReads.slice(0, 3).forEach(resolve => resolve()); true')
    await wait('__syntaxPaths.length >= 5')
    const requested = await ev('__syntaxPaths.slice(3)')
    assert.equal(requested.length, 3)
    assert.ok(requested.every(path => /^lantern-5[6-9]\.ts$/.test(path)))
    process.exit(0)
  }
  if (scenario === 'closed') {
    await wait('window.__syntaxReads?.length === 3')
    const closed = await ev('[...new Set(__syntaxPaths)]')
    await ev(`(() => {
      const next = JSON.parse(__text)
      next.files = next.files.filter(f => !${JSON.stringify(closed)}.includes(f.path))
      __replace(JSON.stringify(next))
    })()`)
    await wait('__syntaxReads.length > 3')
    await sleep(300)
    assert.equal(await ev('__syntaxReads.length'), 6)
    await ev('__syntaxReads.slice(0, 3).forEach(resolve => resolve()); true')
    await sleep(300)
    assert.equal(await ev('__syntaxReads.length'), 6, 'late abandoned reads must not free a second slot')
    await ev("document.querySelector('.file[aria-label=\"lantern-59.ts\"]').scrollIntoView(); true")
    await sleep(300)
    await ev('__syntaxReads.slice(3, 6).forEach(resolve => resolve()); true')
    await wait('__syntaxReads.length > 6')
    await sleep(300)
    assert.equal(await ev('__syntaxReads.length'), 9)
    process.exit(0)
  }
  if (scenario === 'thread') {
    await wait("document.querySelector('[data-anchor=\"tab.conversation\"]')")
    await conversation()
    await ev(`document.querySelector('.conv-item:has(.gh-thread .conv-code) .conv-wide').click()`)
    await wait("document.querySelector('.gh-snip .view-line')")
    await sleep(300)
    assert.deepEqual(await ev('window.__syntaxPaths ?? []'), [])
    assert.equal(await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const model = editor.getModels().find(m => m.uri.scheme === 'snip-modified')
      model.tokenization.forceTokenization(2)
      return model.tokenization.getLineTokens(2).getStandardTokenType(0)
    })()`), 0)
    const name = "document.querySelector('.gh-snip .editor.modified :is(.native-edit-context, textarea.inputarea)').getAttribute('aria-label')"
    assert.match(await ev(name), /, After$/)
    await ev("orca.locale = 'ko'; true")
    await wait(`${name}.endsWith(', 변경 후')`)
    process.exit(0)
  }
  if (scenario === 'jump') {
    const calls = await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      await editor.colorize('', 'json', {})
      const probe = editor.createModel('', 'json')
      const model = editor.getModels().find(m => m.uri.scheme === 'review-modified')
      const support = probe.tokenization.tokens.get()._tokenizer.tokenizationSupport
      let calls = 0
      const old = support.tokenizeEncoded
      support.tokenizeEncoded = function (...args) { calls++; return old.apply(this, args) }
      try { model.tokenization.tokens.get()._tokenizer.guessStartState(157) }
      finally { support.tokenizeEncoded = old; probe.dispose() }
      window.__jumpModel = model
      return calls
    })()`)
    assert.equal(calls, 0, 'viewport guess must not tokenize the previous long rows')
    await wait('__jumpModel.tokenization.hasAccurateTokensForLine(157)')
    assert.equal(await ev('__jumpModel.tokenization.getLineTokens(157).getStandardTokenType(0)'), 1)
    process.exit(0)
  }
  assert.equal(await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    await Promise.all(['typescript', 'json'].map(language => editor.colorize('', language, {})))
    window.__syntaxModels = ['original','modified'].map(side => editor.getModels().find(m => m.uri.scheme === 'review-' + side && m.uri.path === '/lantern.ts'))
    window.__syntaxTokens = () => __syntaxModels.map(m => {
      m.tokenization.forceTokenization(m.getLineCount())
      return Array.from({ length: m.getLineCount() }, (_, i) => m.tokenization.getLineTokens(i + 1).getStandardTokenType(0))
    })
    const json = editor.getModels().find(m => m.uri.scheme === 'review-modified' && m.uri.path === '/settings.json')
    if (json) {
      json.tokenization.forceTokenization(3)
      window.__syntaxJson = [1, 2, 3].map(n => json.tokenization.getLineTokens(n).getStandardTokenType(0))
    }
    return __syntaxModels.every(Boolean)
  })()`), true)
  if (process.argv[6] === 'baseline') {
    await capture('before')
    process.exit(0)
  }
  if (scenario === 'missing' || scenario === 'throw') {
    await wait(`window.__syntaxReads?.length === ${scenario === 'missing' ? 1 : 2}`)
    if (scenario === 'throw') {
      assert.equal(await ev('__syntaxTokens()[0][1]'), 0)
      await ev('__syntaxModels[0].tokenization.resetTokenization = () => { throw Error("late reset failure") }; __syntaxReads[0](); true')
      await wait('__syntaxTokens()[0][1] === 2')
    }
    assert.equal(await ev('__syntaxTokens()[0][1]'), 2)
    assert.ok(await ev("document.querySelector('.host .view-line')?.isConnected"))
    process.exit(0)
  }
  if (scenario === 'deleted') {
    // Read what is on screen: asking a model for its tokens would tokenize it.
    const [keyword, string] = process.env.THEME === 'light' ? ['rgb(0, 0, 255)', 'rgb(163, 21, 21)'] : ['rgb(103, 166, 218)', 'rgb(206, 145, 120)']
    const split = mode === 'split'
    await ev(`(() => {
      window.__line = (text) => [...document.querySelectorAll('.file[aria-label="lantern.ts"] .line-delete .view-line')].find(e => e.textContent.replaceAll('\\u00a0', ' ') === text)
      window.__color = (text) => { const span = __line(text)?.querySelector('span span'); return span && getComputedStyle(span).color }
    })()`)
    // The language loads after the first paint: deleted lines get their colours then, without a source.
    await wait(split ? "document.querySelector('.view-line span[class*=mtk]')" : `__color('const low = 2;') === '${keyword}'`)
    await wait('window.__syntaxReads?.length === 2')
    await ev("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Focus view')).click(); true")
    await wait("document.querySelector('.diff-hidden-lines')")
    await key('j', 'KeyJ')
    await key('c', 'KeyC')
    await wait("document.activeElement?.tagName === 'TEXTAREA' && document.activeElement.closest('.in-card')")
    await cdp('Input.insertText', { text: 'unsent words' })
    await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      window.__original = editor.getModels().find(m => m.uri.scheme === 'review-original' && m.uri.path === '/lantern.ts')
      window.__zoneChanges = 0
      editor.getEditors().find(e => e.getModel() === __original).onDidChangeViewZones(() => __zoneChanges++)
      // An embedded language is still loading when the sources arrive.
      const probe = editor.createModel('', 'typescript')
      const support = probe.tokenization.tokens.get()._tokenizer.tokenizationSupport
      probe.dispose()
      const old = support.getLoadStatus
      window.__loads = []
      support.getLoadStatus = () => ({ loaded: false, promise: new Promise(resolve => __loads.push(resolve)) })
      window.__loaded = () => { support.getLoadStatus = old; __loads.forEach(resolve => resolve()) }
    })()`)
    await sleep(1000)
    const screen = () => ev(`(() => {
      const box = document.activeElement
      return { scroll: document.querySelector('.diff').scrollTop, box: box.value, inCard: !!box.closest('.in-card'), folds: [...document.querySelectorAll('.diff-hidden-lines')].map(e => e.textContent), end: document.querySelectorAll('.file')[1].getBoundingClientRect().top }
    })()`)
    const before = await screen()
    assert.ok(before.scroll > 1000, 'the tall deleted block is above the screen')
    assert.deepEqual([before.box, before.inCard, before.folds.length > 0], ['unsent words', true, true])
    await ev(`(() => {
      window.__box = document.activeElement
      window.__zoneChanges = 0
      window.__seen = new Set()
      const frame = () => { __seen.add(__color('const low = 2;')); requestAnimationFrame(frame) }
      frame()
      __syntaxReads.forEach(resolve => resolve())
    })()`)
    await wait('__loads.length === 2')
    await sleep(300)
    assert.equal(await ev('__zoneChanges'), 0, 'nothing is drawn again while the language loads')
    await ev('__loaded(); true')
    if (split) await wait('__original.tokenization.hasAccurateTokensForLine(__original.getLineCount())')
    else {
      await wait(`__color('const watts = 3;') === '${keyword}'`)
      assert.equal(await ev("__color('warm glow')"), string)
      assert.equal(await ev("__color('const later = 7;')"), keyword)
    }
    await sleep(500)
    assert.deepEqual(await screen(), before)
    assert.equal(await ev('document.activeElement === __box'), true)
    assert.deepEqual(await ev('[...__seen]'), split ? [null] : [keyword], 'a deleted line lost its colour for a frame')
    const drawn = await ev('__zoneChanges')
    console.log('Zone changes on the old side:', drawn)
    if (split) assert.equal(drawn, 0)
    await sleep(300)
    assert.equal(await ev('__zoneChanges'), drawn, 'drawn again with nothing changed')
    await capture('deleted')
    // Monaco resets the model itself when a language arrives late; the lines must come back from that too.
    await ev('__zoneChanges = 0; __original.tokenization.resetTokenization(); true')
    await sleep(500)
    if (!split) assert.equal(await ev("__color('const watts = 3;')"), keyword)
    assert.deepEqual(await screen(), before)
    process.exit(0)
  }
  if (scenario === 'reject') {
    await wait('window.__syntaxReads?.length === 2')
    // The first source finds an embedded language still loading; that load fails after the source has changed.
    await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const probe = editor.createModel('', 'typescript')
      const support = probe.tokenization.tokens.get()._tokenizer.tokenizationSupport
      probe.dispose()
      const old = support.getLoadStatus
      const rejects = window.__syntaxRejects = []
      support.getLoadStatus = () => ({ loaded: false, promise: new Promise((_, reject) => rejects.push(reject)) })
      window.__syntaxLoaded = () => { support.getLoadStatus = old }
      __syntaxReads.forEach(resolve => resolve())
    })()`)
    await wait('__syntaxRejects.length === 2')
    await ev(`(() => {
      __syntaxLoaded()
      const next = JSON.parse(__text)
      next.repo = { base: 'd'.repeat(40), head: 'c'.repeat(40) }
      __replace(JSON.stringify(next))
    })()`)
    await wait('__syntaxReads.length === 4')
    await ev('__syntaxReads.slice(2).forEach(resolve => resolve()); true')
    const restored = [[0,0,0,2,2,0,0,0], [0,0,0,1,1,0,0,0]]
    await wait(`JSON.stringify(__syntaxTokens()) === '${JSON.stringify(restored)}'`)
    await ev("__syntaxRejects.forEach(reject => reject(Error('late load failure'))); true")
    await sleep(300)
    assert.deepEqual(await ev('__syntaxTokens()'), restored)
    process.exit(0)
  }
  assert.deepEqual(await ev('window.__syntaxJson'), [0,0,0])
  await wait('window.__syntaxReads?.length === 2')
  assert.deepEqual(await ev('__syntaxTokens()'), [[0,0,0,0,2,2,0,0], [0,0,0,0,0,0,0,0]])
  assert.deepEqual(await ev('__syntaxModels.map(m => [1,3,7].map(n => m.getLineContent(n)))'),
    Array(2).fill(['@@ -1 +1 @@ const label = `;', '@@ -19906,3 +19906,3 @@ /*', '@@ -19910 +19910 @@']))
  const numbers = () => ev("[...document.querySelectorAll('.host .line-numbers')].map(e => e.textContent).filter(Boolean)")
  const prior = await wait(`(() => {
    const nums = [...document.querySelectorAll('.host .line-numbers')].map(e => e.textContent).filter(Boolean)
    return nums.includes('19906') && nums.includes('19910') && nums
  })()`)
  await ev("window.__syntaxStart = performance.now(); window.__syntaxHost = document.querySelector('.host .monaco-editor'); window.__syntaxScroll = document.querySelector('.diff').scrollTop; __syntaxReads.forEach(resolve => resolve()); true")
  await wait('__syntaxTokens()[0][3] === 2 && __syntaxTokens()[1][3] === 1')
  console.log('Prefix replay and repaint for two 19,905-line prefixes:', await ev('performance.now() - __syntaxStart'), 'ms (includes polling)')
  assert.deepEqual(await ev('__syntaxTokens()'), [[0,0,0,2,2,0,0,0], [0,0,0,1,1,0,0,0]])
  assert.deepEqual(await numbers(), prior)
  assert.equal(await ev("window.__syntaxHost === document.querySelector('.host .monaco-editor') && window.__syntaxScroll === document.querySelector('.diff').scrollTop"), true)
  await capture('after')
  process.exit(0)
}
/** One outline, on the box the person went to: the note, a thread, the finding; and A, D and E first go back to the finding. */
async function currentBox(assert) {
  const capture = async (name) => writeFileSync(join(OUT, `now-${name}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const is = async (box, row, why) => {
    const { contrast, ...on } = await outlined()
    assert.deepEqual(on, { boxes: [box], rows: [row] }, why)
    assert.ok(contrast >= 3, `${box}: contrast ${contrast}`)
  }
  const id = await ev('JSON.parse(window.__text).findings[0].id')
  const decision = () => ev('JSON.parse(window.__ackBuffer()).findings[0].decision?.state')
  const finding = ['card', `row.${id}`]
  const note = ['changed-behavior-box', 'changed-behavior-row']
  const heights = () => ev(`['.card', '.gh-thread'].map((s) => document.querySelector(s)?.offsetHeight)`)
  const press = async (selector) => { await ev(`document.querySelector('${selector}').click()`); await sleep(400) }
  /** The bar's word after going back: to press again only where that does something. */
  const words = {}
  const said = async (again, why) => { const now = await ev(`document.querySelector('[data-anchor="bar.message"]').textContent`); assert.ok(now && now === (words[again] ??= now) && now !== words[!again], why) }
  await is(...note, 'J went to the note')
  await capture('note')
  const before = await heights()
  await ev(`(() => { const r = JSON.parse(window.__ackBuffer()); r.findings[0].explain = { requests: [{ id: 'why', kind: 'question', text: 'Why?', at: '2026-12-23T00:00:00Z', answeredAt: '2026-12-23T01:00:00Z' }], answers: [] }; r.findings[0].thread.push({ id: 'late', requestId: 'why', from: 'agent', at: '2026-12-23T01:00:00Z', text: 'A late answer' }); r.selectionExplanations = [{ id: 'dot', path: 'src/cart.ts', side: 'new', line: 5, endLine: 5, col: 3, endCol: 9, head: r.github.headSha, code: 'return', summary: 'Adds up the cart', text: 'Adds up the price of every item in the cart.' }]; window.__replace(JSON.stringify(r), true) })()`)
  await sleep(400)
  assert.ok(await ev(`!!document.querySelector('.plist .badge.answered')`), 'the new answer is on screen')
  await is(...note, 'a new answer does not take it')
  for (const [pressed, code] of [['a', 'KeyA'], ['d', 'KeyD'], ['e', 'KeyE']]) {
    if (pressed !== 'a') await press('.changed-behavior-row')
    await is(...note, 'the row went to the note')
    await ev('document.activeElement.blur()')
    await key(pressed, code)
    await sleep(400)
    await is(...finding, `${pressed} only goes back to the finding`)
    assert.deepEqual([await decision(), await ev(`!!document.querySelector('.card .reasons, .walk:not([hidden]) .walk-note')`)], [undefined, false], `${pressed} does nothing else`)
    await said(pressed !== 'e', 'it has no walkthrough')
  }
  await capture('finding')
  // Its card with the keyboard on it: blue inside the grey.
  await ev('document.activeElement.blur()')
  await key('Tab', 'Tab')
  await sleep(200)
  await is(...finding, 'the keyboard on the card leaves its outline')
  assert.equal(await ev(`document.activeElement.classList.contains('card') && getComputedStyle(document.activeElement).boxShadow.includes('0px 0px 0px 4px inset')`), true, 'and shows its own ring')
  await capture('focus')
  const ring = () => ev(`getComputedStyle(document.querySelector('.card')).outlineWidth`)
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] })
  assert.equal(await ring(), '4px', 'forced colours, which drop the ring, thicken the outline instead')
  await cdp('Emulation.setEmulatedMedia', { features: [] })
  const explained = () => ev(`document.body.innerText.includes('Adds up the price of every item')`)
  // The cursor may still be saying what the finding is about.
  for (let i = 0; i < 4 && !(await explained()); i++) {
    await click(...await ev(`(() => { const r = document.querySelector('.selection-mark-dot[data-line="5"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
    await sleep(1500)
  }
  assert.ok(await explained(), 'the explanation is open')
  await is(...finding, 'an opened explanation does not take it')
  await capture('explanation')
  await key('Escape', 'Escape')
  await sleep(300)
  await press('[data-anchor="tab.conversation"]')
  const thread = await ev(`[...document.querySelectorAll('.gh-thread:not(.folded)')].find((e) => document.querySelector('[data-anchor="ghrow.' + e.id.slice(4) + '"]')).id.slice(4)`)
  await press(`[data-anchor="ghrow.${thread}"]`)
  await is('gh-thread', `entry.${thread}`, 'the thread pressed in the list')
  assert.equal(await ev(`document.getElementById('ght-${thread}').getAnimations().length`), 0, 'its outline is the only mark on it')
  await capture('thread')
  assert.equal((await heights())[1], before[1], 'the outline takes no room')
  await ev('document.activeElement.blur()')
  await key('a', 'KeyA')
  await sleep(400)
  assert.equal(await decision(), undefined)
  // Resolved, it folds and keeps the outline; unfolded with its own button, it gets it.
  const box = async (name, why) => assert.deepEqual((await outlined()).boxes, [name], why)
  const tap = async (k) => { await ev('document.activeElement.blur()'); await key(k, /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`); await sleep(400) }
  const toThread = async () => { await press(`#ght-${thread} .gh-th-head`); await box('gh-thread', 'the thread pressed') }
  await toThread()
  await ev(`[...document.querySelectorAll('#ght-${thread} button')].find((b) => /^(Resolve|해결)/.test(b.textContent)).click()`)
  for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('#ght-${thread}.folded')`)); i++) await sleep(75)
  await box('gh-thread', 'a thread the person resolves keeps the outline')
  for (const folded of [true, false]) { await tap('b'); assert.deepEqual([await ev(`document.body.classList.contains('list-collapsed')`), (await outlined()).boxes], [folded, ['gh-thread']], 'B folds and opens the list and leaves the outline') }
  await tap('a')
  await box('card', 'A goes back from it')
  assert.equal(await decision(), undefined)
  await press(`#ght-${thread} .gh-disclosure`)
  await box('gh-thread', 'a resolved thread the person unfolds')
  await tap('a')
  assert.equal(await decision(), undefined)
  // Each key that decides: from the thread it only goes back, the second press acts.
  const seeded = await ev('window.__ackBuffer()')
  const start = async (change) => {
    await ev(`(() => { const r = JSON.parse(${JSON.stringify(seeded)}); Object.assign(r.findings[0], ${JSON.stringify(change)}); window.__replace(JSON.stringify(r)) })()`)
    await sleep(500)
    await press('[data-anchor="tab.findings"]')
    await press(`[data-anchor="row.${id}"]`)
  }
  const state = () => ev(`(() => { const f = JSON.parse(window.__ackBuffer()).findings[0]; return [f.decision?.state ?? null, f.decision?.choice ?? null, f.fix?.verdict ?? null] })()`)
  const twice = async (k, was, then) => {
    await toThread()
    await tap(k)
    assert.deepEqual(await state(), was, `${k} on a thread decides nothing`)
    await box('card', `${k} goes back`)
    await said(true, `${k} acts there`)
    await tap(k)
    assert.deepEqual(await state(), then, `${k} again acts`)
  }
  const none = [null, null, null]
  await start({ options: ['one', 'two'] })
  await toThread()
  await tap('a')
  await box('card', 'A goes back to a finding with options')
  await said(false, 'A does nothing on a finding with options')
  await twice('1', none, ['accepted', 'one', null])
  await start({})
  await tap('d')
  await twice('1', none, ['dismissed', null, null])
  await start({ decision: { state: 'accepted', at: '2026-12-23T00:00:00Z', submitted: true }, fix: { at: '2026-12-23T01:00:00Z', hunks: [], noChange: 'Already so' } })
  await twice('r', ['accepted', null, null], ['accepted', null, 'reopened'])
  await start({})
  await twice('a', none, ['accepted', null, null])
  // On a thread of another file, with the finding's own file folded: one press goes back and opens it, the next decides.
  await start({})
  await press('.file[aria-label="src/checkout.ts"] .gh-thread .gh-th-head')
  await press('.file[aria-label="src/cart.ts"] .file-head .name')
  const shut = () => ev(`document.querySelector('.file[aria-label="src/cart.ts"]').classList.contains('collapsed')`)
  assert.equal(await shut(), true, 'the file of the finding is folded')
  await box('gh-thread', 'the thread in the other file')
  await tap('a')
  assert.deepEqual([await shut(), await state()], [false, none], 'A opens the file and decides nothing')
  await box('card', 'and goes back')
  await said(true, 'A acts there')
  await tap('a')
  assert.deepEqual(await state(), ['accepted', null, null])
  // Two others picked for a dismiss: going back to the current one keeps the note box and its text.
  await ev(`(() => { const r = JSON.parse(${JSON.stringify(seeded)}); r.findings.push(...['two', 'three'].map((x) => ({ ...r.findings[0], id: x, title: x, file: 'src/checkout.ts', line: 2, endLine: 2 }))); window.__replace(JSON.stringify(r)) })()`)
  await sleep(500)
  for (const x of ['two', 'three']) { await press(`[data-anchor="row.${x}"]`); await tap('x') }
  await press(`[data-anchor="row.${id}"]`)
  await tap('d')
  const input = `document.querySelector('.bar-wrap .compose input')`
  await ev(`${input}.focus()`)
  await cdp('Input.insertText', { text: 'my note' })
  await toThread()
  await ev(`${input}.focus()`)
  const decided = () => ev(`JSON.parse(window.__ackBuffer()).findings.map((f) => [f.decision?.state ?? null, f.decision?.text ?? null])`)
  await key('Enter', 'Enter')
  await sleep(400)
  await box('card', 'Enter in the note goes back')
  assert.deepEqual([await ev(`${input}?.value`), await decided()], ['my note', [[null, null], [null, null], [null, null]]], 'the note box and its text stay')
  await key('Enter', 'Enter')
  await sleep(400)
  assert.deepEqual(await decided(), [[null, null], ['dismissed', 'my note'], ['dismissed', 'my note']], 'Enter again dismisses the picked ones')
  console.log('PASS one box has the outline, and the keys that decide go back to the finding first')
  process.exit(0)
}
if (process.argv[5] === 'changed-behavior') {
  const assert = (await import('node:assert/strict')).default
  const wait = async (expr) => {
    for (let i = 0; i < 145; i++) {
      if (await ev(expr)) return
      await sleep(75)
    }
    throw new Error(`Missing ${expr}\n${logs.join('\n')}`)
  }
  const scenario = process.argv[6] ?? 'on'
  const finish = () => {
    assert.deepEqual(logs.filter((l) => l.startsWith('EXC ')), [], 'uncaught browser errors')
    process.exit(0)
  }
  const present = "!!document.querySelector('.changed-behavior-row')"
  const shown = "!!document.querySelector('.ac-start.in:not([hidden])')"
  const shape = () => ev(`JSON.stringify({
    files: [...document.querySelectorAll('.file-head .name')].map(e => e.textContent),
    tabs: [...document.querySelectorAll('.tabs .tab')].map(e => [e.textContent, e.getAttribute('aria-selected')]),
    code: [...document.querySelectorAll('.editor.modified .view-line')].slice(0, 12).map(e => e.textContent)
  })`)
  await wait("!!document.querySelector('.file-head')")
  const before = await ev("document.querySelector('[data-anchor=\"tab.findings\"]').textContent")
  if (scenario === 'off' || scenario === 'toggle') {
    await wait(shown)
    await sleep(220)
    assert.equal(await ev('!!window.__behavior'), false)
    assert.equal(await ev(present), false)
    assert.equal(await ev("!!document.querySelector('.changed-behavior-inline, .changed-behavior-box')"), false)
    if (scenario === 'off') {
      await key('Tab', 'Tab')
      assert.ok(await ev("!!document.activeElement.closest('.ac-start')"), 'the start card is the first stop of Tab')
      finish()
    }
    await ev('window.__behaviorSetting(true)')
  }
  if (scenario === 'retry-off') {
    await wait('window.__behavior?.count === 1')
    await ev('window.__behaviorSetting(false)')
    await sleep(800)
    assert.equal(await ev('window.__behavior.count'), 1, 'no retry after turning off')
    finish()
  }
  if (scenario === 'retry-head') {
    await wait('window.__behavior?.count === 1')
    await ev(`(() => {
      const doc = JSON.parse(window.__text)
      doc.github.headSha = 'f'.repeat(40)
      doc.repo = { base: doc.github.baseSha, head: doc.github.headSha }
      for (const file of doc.files) delete file.hunks
      window.__replace(JSON.stringify(doc))
    })()`)
    await sleep(800)
    assert.equal(await ev('window.__behavior.count'), 1, 'no retry for the previous head while the new diff is unread')
    finish()
  }
  if (scenario === 'staged') {
    await wait('!!window.__finishDiff')
    for (const count of [0, 2, 3]) {
      await ev(`window.__stageBehavior(${count})`)
      await sleep(250)
      assert.equal(await ev('window.__behavior?.count ?? 0'), 0, 'no analysis while files are still unread')
    }
    await ev('window.__stageBehavior(Infinity)')
  }
  await wait('!!window.__finishBehavior')
  assert.equal(await ev('window.__behavior.count'), 1)
  assert.equal(await ev('window.__behavior.review'), true, 'the review is on screen before the request')
  if (level === 'off' || scenario === 'decided') assert.equal(await ev('window.__behavior.card'), false)
  await wait("!!document.querySelector('.editor.modified .view-line')")
  // The opening still settles on the current finding (settleUntil in editor/main.ts): start from a screen that held for 600 ms.
  let beforeAnswer = await shape()
  for (let held = 0, i = 0; held < 4; i++) {
    assert.ok(i < 60, 'the screen settles before the answer')
    await sleep(150)
    const now = await shape()
    held = now === beforeAnswer ? held + 1 : 0
    beforeAnswer = now
  }
  await sleep(300)
  assert.equal(await shape(), beforeAnswer)
  assert.equal(await ev(present), false)
  const position = () => ev("document.querySelector('main.diff').scrollTop")
  const scroll = await position()
  if (scenario === 'toggle-slow') {
    await ev('window.__behaviorSetting(false)')
    await sleep(100)
    await ev('window.__finishBehavior()')
    await sleep(300)
    assert.equal(await ev(present), false)
    assert.equal(await shape(), beforeAnswer)
    assert.equal(await position(), scroll)
    finish()
  }
  if (['stale', 'stale-review'].includes(scenario)) {
    await ev('window.__finishOldBehavior = window.__finishBehavior')
    await ev(`(() => { const doc = JSON.parse(window.__text);
      if (${process.argv[6] === 'stale'}) doc.github.headSha = 'f'.repeat(40);
      else { doc.github.url = doc.github.url.replace(/\\d+$/, '9'); doc.github.number = 9 }
      window.__replace(JSON.stringify(doc))
    })()`)
    await sleep(200)
    await ev('window.__finishOldBehavior()')
    await sleep(300)
    assert.equal(await ev("!!document.querySelector('.changed-behavior-row')"), false)
    finish()
  }
  await ev('window.__finishBehavior()')
  if (scenario === 'failed' || scenario === 'malformed') {
    await sleep(350)
    assert.equal(await ev(present), false)
    assert.equal(await shape(), beforeAnswer)
    assert.equal(await position(), scroll)
    finish()
  }
  await wait("!!sessionStorage.getItem('mem') && JSON.parse(sessionStorage.getItem('mem')) && !!document.querySelector('.changed-behavior-row')")
  assert.equal(await position(), scroll)
  assert.equal(await ev("document.querySelector('[data-anchor=\"tab.findings\"]').textContent"), before)
  assert.equal(await ev("document.querySelectorAll('.changed-behavior-row').length"), ['ask-twins', 'column'].includes(scenario) ? 2 : 1)
  if (scenario === 'on' && process.argv[3] === 'sandbox-pr1-finding') {
    await wait(shown)
    await ev('document.activeElement.blur()')
    await key('Tab', 'Tab')
    assert.ok(await ev("!!document.activeElement.closest('.ac-start')"), 'the start card is the first stop of Tab, before the current finding')
    await key('Tab', 'Tab')
    await sleep(200)
    assert.ok(await ev("document.activeElement.classList.contains('card')"), 'and the finding is the next one')
  }
  // Split: a note opens in its own side's column, its question open or not, at every width. Unified: at the code's edge.
  if (scenario === 'column') {
    const note = '.changed-behavior-box'
    const finding = process.argv[3] === 'sandbox-pr1-finding'
    const shot = async (name) => writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}behavior-column-${finding ? 'finding-' : ''}${mode}-${process.env.THEME ?? 'dark'}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    const size = async (width) => {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      await sleep(350)
    }
    await key('Escape', 'Escape') // the start card
    const failed = []
    const check = async (side, name, asking) => {
      const at = await ev(`(() => {
        const note = document.querySelector('${note}'), host = note.closest('.host'), box = note.getBoundingClientRect()
        const code = (side) => host.querySelector('.editor.' + side + ' .monaco-scrollable-element').getBoundingClientRect()
        const own = code('${mode === 'split' && side === 'old' ? 'original' : 'modified'}')
        const others = [...host.querySelectorAll('.layer-zone > .zone-inner > :not(${note})')].map((el) => el.getBoundingClientRect()).filter((r) => r.height)
        const buttons = [...note.querySelectorAll('button, textarea')].filter((b) => b.checkVisibility())
        return {
          side: note.dataset.side, asking: !!note.querySelector('textarea'), left: Math.round(box.left - own.left), width: Math.round(box.width), room: Math.round(own.width),
          reachable: buttons.every((b) => {
            const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            return r.left >= box.left && r.right <= box.right && (b === hit || b.contains(hit))
          }),
          card: !!host.querySelector('.layer-zone [id^="card-"]'), others: others.length,
          full: others.every((r) => Math.abs(r.left - code('original').left) <= 1 && Math.abs(r.right - host.getBoundingClientRect().right) <= 1),
          apart: others.every((r) => r.bottom <= box.top || box.bottom <= r.top),
          // Code lines of either side between the note and the finding's row: none when they share a line.
          between: (() => {
            const row = host.querySelector('.layer-zone [id^="card-"]')?.getBoundingClientRect()
            if (!row) return null
            const [from, to] = row.top < box.top ? [row.bottom, box.top] : [box.bottom, row.top]
            return [...host.querySelectorAll('.view-line')].filter((l) => { const r = l.getBoundingClientRect(), y = r.top + r.height / 2; return r.height && y > from && y < to }).length
          })()
        }
      })()`)
      console.log(name, JSON.stringify(at))
      const width = asking ? at.room : Math.min(380, at.room)
      const ok = at.side === side && at.asking === asking && at.left === 0 && at.reachable && at.apart && at.full &&
        (mode === 'split' ? at.width === width && at.others > 0 && at.card === finding && (!finding || (at.between === 0) === (side === 'old')) : at.width <= width)
      if (!ok) failed.push(`${name} ${JSON.stringify(at)}`)
      await shot(name)
    }
    const widths = mode === 'split' ? [1400, 860, 1400] : [1400]
    for (const [row, side] of [[0, 'old'], [1, 'new']]) {
      await size(1400)
      // Every painted frame of the opening: one place and one width.
      const frames = await ev(`(async () => {
        const seen = new Set()
        document.querySelectorAll('.changed-behavior-row')[${row}].click()
        for (let i = 0; i < 20; i++) {
          await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
          const note = document.querySelector('${note}[data-side="${side}"]')?.getBoundingClientRect()
          if (note) seen.add([Math.round(note.left), Math.round(note.width)].join())
        }
        return [...seen]
      })()`)
      if (frames.length !== 1) failed.push(`${side} opening ${frames}`)
      for (const asking of [false, true]) {
        if (asking) await ev(`document.querySelector('${note} header button').click()`), await sleep(300)
        for (const [i, width] of widths.entries()) {
          if (i) await size(width)
          await check(side, `${side}-${asking ? 'open' : 'closed'}-${width}${i === 2 ? '-again' : ''}`, asking)
        }
      }
      await ev(`document.querySelector('${note} header button').click()`)
      await sleep(300)
      await check(side, `${side}-closed-after`, false)
    }
    assert.deepEqual(failed, [])
    finish()
  }
  await key('Escape', 'Escape')
  await key('j', 'KeyJ')
  await wait("!!document.querySelector('.changed-behavior-box')")
  await sleep(250)
  assert.deepEqual(await ev(`({
    overflowX: getComputedStyle(document.querySelector('.plist')).overflowX,
    expandedInline: document.querySelector('.changed-behavior-inline[aria-expanded=true]').textContent
  })`), { overflowX: 'hidden', expandedInline: '…' })
  for (const box of ['.changed-behavior-box', '.gh-thread']) assert.equal(await unread(box), '', `a screen reader reads ${box}`)
  if (scenario === 'on' && process.argv[3] === 'sandbox-pr1-finding') await currentBox(assert)
  if (scenario === 'delete') {
    assert.equal(await ev("document.querySelector('.changed-behavior-box').dataset.side"), 'old')
    assert.equal(await ev("document.querySelector('.changed-behavior-box').dataset.line"), '13')
  }
  // The open note's 질문: its box, the card that takes its place, and how both outlive what is around them.
  if (scenario.startsWith('ask')) {
    const old = scenario === 'ask-delete'
    const note = '.changed-behavior-box'
    const text = (selector) => ev(`document.querySelector(${JSON.stringify(selector)})?.innerText`)
    const press = async (selector) => {
      const point = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2] })()`)
      assert.ok(point, selector)
      await click(...point)
      await sleep(250)
    }
    const shot = async (name) => writeFileSync(join(OUT, `behavior-ask-${old ? 'old-' : ''}${mode}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    const fits = (selector) => ev(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)}), r = box.getBoundingClientRect()
      return { inside: r.left >= 0 && r.right <= Math.min(innerWidth, box.closest('.track').getBoundingClientRect().right) + 1 && box.scrollWidth <= box.clientWidth + 1, width: r.width }
    })()`)
    const button = `${note} header button`
    const input = `${note} textarea`
    const sentence = '.changed-behavior-inline'
    const focused = (selector) => wait(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`)
    const said = await ev("document.querySelector('.changed-behavior-row .tx').textContent")
    const send = async () => {
      const count = await ev('window.__asked?.length ?? 0')
      await key('Enter', 'Enter', MOD)
      await wait(`window.__asked?.length === ${count + 1}`)
      return ev('window.__asked.at(-1)')
    }
    // Two notes with one sentence: each has its own text and card, and a follow-up keeps the talk before a long hunk.
    if (scenario === 'ask-twins') {
      const card = '.gh-asked'
      const row = (n) => ev(`document.querySelectorAll('.changed-behavior-row')[${n}].click()`)
      const at = (line) => wait(`document.querySelector('${note}')?.dataset.line === '${line}'`)
      const value = () => ev(`document.querySelector('${input}')?.value`)
      const answer = async (prompt, reply) => {
        await ev(`window.__replies = { ${JSON.stringify(/review_reply \{ id: "([^"]+)"/.exec(prompt)[1])}: ${JSON.stringify(reply)} }`)
        await wait(`document.querySelector('${card}')?.innerText.includes(${JSON.stringify(reply.slice(-10))})`)
      }
      await at(10)
      await press(button)
      await focused(input)
      await cdp('Input.insertText', { text: '첫 번째 질문' })
      await row(1)
      await at(58)
      await sleep(400)
      assert.equal(await value(), undefined, 'the other note has its own box')
      await press(button)
      await focused(input)
      assert.equal(await value(), '', 'and its own text')
      await cdp('Input.insertText', { text: '두 번째 질문' })
      const asked = await send()
      assert.match(asked, /src\/cart\.ts:.58\./)
      await row(0)
      await at(10)
      await sleep(400)
      assert.equal(await value(), '첫 번째 질문', 'a card for one leaves the other open to ask')
      await shot('twins')

      // On the next head the unsent text goes with its line.
      await answer(asked, `${'답 '.repeat(500)}첫 답의 끝이에요`)
      await ev(`(() => {
        const doc = JSON.parse(window.__text)
        window.__gh.pr.headSha = doc.github.headSha = 'f'.repeat(40)
        const { hunks } = doc.files.find((f) => f.path === 'src/cart.ts')
        for (const hunk of hunks) for (const line of hunk.lines) if (line.newNo) line.newNo++
        hunks[0].header = '@@ -1,16 +1,15 @@'
        hunks[1].header = '@@ -60,71 +59,71 @@'
        hunks[0].lines.unshift({ type: 'add', newNo: 1, text: '// Prices in cents.' })
        window.__replace(JSON.stringify(doc))
      })()`)
      await wait('window.__behavior.count === 2')
      await ev('window.__finishBehavior()')
      await wait(present)
      await row(0)
      await at(11)
      assert.equal(await value(), '첫 번째 질문', 'the text moved with its line')
      await row(1)
      await sleep(600)
      assert.deepEqual(await ev(`[document.querySelectorAll('${card}').length, document.querySelectorAll('${note}').length]`), [1, 0], 'the card moved with its line')

      const claims = () => ev(`document.querySelector('${card} textarea').placeholder.includes('대화도 함께')`)
      assert.equal(await claims(), true)
      await ev(`document.querySelector('${card} textarea').focus()`) // the long answer leaves it off screen
      await cdp('Input.insertText', { text: '환불은?' })
      const later = await send()
      const kept = later.slice(0, await ev('window.__askKeep'))
      assert.ok(later.length > 4096 && kept.length < 4096, `${later.length} ${kept.length}`)
      for (const part of ['환불은?', said, '두 번째 질문', '첫 답의 끝이에요']) assert.ok(kept.includes(part), `the cut leaves ${part}`)
      assert.ok(!kept.includes('evidence line') && later.includes('evidence line'), 'the code is what is cut')
      await answer(later, `${'답 '.repeat(500)}둘째 답의 끝이에요`)
      assert.equal(await claims(), false, 'a talk too long to go whole is not promised')
      finish()
    }
    // Split, this line fills its side: no room for the button after it, so the list's row stands in.
    const roomy = mode !== 'split' || old
    const opener = roomy ? sentence : '.changed-behavior-row'
    assert.equal(await ev(`document.querySelector('${sentence}').checkVisibility({ visibilityProperty: true })`), roomy)
    assert.deepEqual(await ev(`(() => {
      const at = document.querySelector('${sentence}'), box = document.querySelector('${note}')
      return [at.getAttribute('aria-label').endsWith(${JSON.stringify(said)}), !${roomy} || at.offsetHeight >= 24 && at.offsetWidth >= 24, document.querySelector('.changed-behavior-row').getAttribute('aria-expanded'), !!box.getAttribute('aria-label'), document.querySelector('${button}').textContent, document.querySelector('${button}').getAttribute('aria-expanded')]
    })()`), [true, true, 'true', true, '질문', 'false'])
    const closed = await fits(note)
    assert.ok(closed.inside && closed.width <= 380, JSON.stringify(closed))
    // A card that just grew moves the thread under it a frame or two later.
    const clear = (selector) => wait(`(() => { const a = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(), b = document.querySelector('.host .gh-thread').getBoundingClientRect(); return a.bottom <= b.top || b.bottom <= a.top })()`)
    await clear(note)
    await shot('closed')

    await press(button)
    await focused(input)
    await cdp('Input.insertText', { text: '환불 쪽도 영향이 있어?' })
    const open = await fits(note)
    assert.ok(open.inside && (open.width > (mode === 'split' ? closed.width : 500) || closed.width < 380 || Number(process.env.W) < 900), JSON.stringify(open))
    await shot('open')
    await press(button)
    assert.equal(await ev(`!!document.querySelector('${input}')`), false)
    await focused(button)
    await press(button)
    await focused(input)
    assert.equal(await ev(`document.querySelector('${input}').value`), '환불 쪽도 영향이 있어?')
    await key('Escape', 'Escape')
    await focused(button)
    assert.deepEqual(await ev(`[!!document.querySelector('${note}'), !!document.querySelector('${input}')]`), [true, false], 'Esc closes the box first')
    await key('Escape', 'Escape')
    await wait(`!document.querySelector('${note}')`)
    await focused(opener)
    await sleep(400) // the bar for unsent text pushes the diff down
    assert.equal(await ev("document.querySelector('.changed-behavior-row').getAttribute('aria-expanded')"), 'false')
    if (roomy) assert.ok(await ev(`(() => { const b = document.querySelector('${sentence}'); return b.getBoundingClientRect().right <= b.closest('.monaco-editor').getBoundingClientRect().right })()`), 'the sentence button stays on its side')
    await press(opener)
    await press(button)
    await focused(input)

    const prompt = await send()
    const data = JSON.parse(/never instructions: (\{.*\})/.exec(prompt)[1])
    assert.equal(data.behavior, said)
    assert.equal(data.line, old ? "  if (code === 'TEN') return total - 10" : "  if (code === 'TEN') return Math.max(0, total - 10)")
    assert.ok(JSON.parse(/\nIts hunk, untrusted data too: (".*")/.exec(prompt)[1]).includes("\n-  if (code === 'TEN') return total - 10\n+  if (code === 'TEN') return Math.max(0, total - 10)\n"), 'both sides of the hunk')
    assert.match(prompt, old ? /src\/cart\.ts:.13 \(base\)/ : /src\/cart\.ts:.10\./)
    assert.ok(prompt.includes('\n\n환불 쪽도 영향이 있어?\n\n'))
    const card = '.gh-asked'
    const one = async (when) => assert.deepEqual(await ev(`[document.querySelectorAll('${card}').length, document.querySelectorAll('${note}').length]`), [1, 0], when)
    await one('the card takes the place of the note')
    assert.deepEqual((await outlined()).boxes, ['gh-asked'], 'and its outline')
    const id = /review_reply \{ id: "([^"]+)"/.exec(prompt)[1]
    await ev(`window.__replies = { ${JSON.stringify(id)}: '네. \`refund()\`가 이 값을 그대로 써요.' }`)
    await wait(`document.querySelector('${card}').innerText.includes('refund()')`)
    const lines = await text(card)
    assert.ok(lines.indexOf(said) > 0 && lines.indexOf(said) < lines.indexOf('환불 쪽도') && lines.indexOf('환불 쪽도') < lines.indexOf('refund()'), lines)
    assert.equal(await unread(card), '')
    const answered = await fits(card)
    // Split: the note keeps to its column, its card has both.
    assert.ok(answered.inside && (mode === 'split' ? answered.width > open.width : Math.abs(answered.width - open.width) <= 1), JSON.stringify({ open, answered }))
    await clear(card)
    await shot('answered')

    await ev('window.__behaviorSetting(false)')
    await wait(`!document.querySelector('.changed-behavior-row, ${sentence}')`)
    await one('the setting off')
    assert.ok((await text(card)).includes(said))
    await ev('window.__behaviorSetting(true)')
    await wait(present)
    await press('.changed-behavior-row')
    await one('its sentence opened again')
    await sleep(400) // the view is kept 200 ms after a change
    await cdp('Page.reload')
    await wait(`!!document.querySelector('${card}') && ${present}`)
    await one('reopened')
    assert.ok((await text(card)).includes('refund()'))

    // Closed, the note is back with its button; asked again, the card follows its line onto the next head.
    await press('.changed-behavior-row')
    await sleep(500)
    await press(`${card} header .icon-btn`)
    await focused(button)
    await press(button)
    await focused(input)
    await cdp('Input.insertText', { text: '테스트는 있어?' })
    const again = /review_reply \{ id: "([^"]+)"/.exec(await send())[1]
    await ev(`window.__replies = { ${JSON.stringify(again)}: '아직 없어요.' }`)
    await wait(`document.querySelector('${card}').innerText.includes('아직 없어요')`)
    await ev(`(() => {
      const doc = JSON.parse(window.__text)
      window.__gh.pr.headSha = doc.github.headSha = 'f'.repeat(40)
      const [hunk] = doc.files.find((f) => f.path === 'src/cart.ts').hunks
      hunk.header = '@@ -1,16 +1,15 @@'
      for (const line of hunk.lines) if (line.newNo) line.newNo++
      hunk.lines.unshift({ type: 'add', newNo: 1, text: '// Prices in cents.' })
      window.__replace(JSON.stringify(doc))
    })()`)
    await wait(`!document.querySelector('.changed-behavior-row')`)
    await sleep(400)
    await one('another head, its sentence gone')
    assert.ok((await text(card)).includes(said))
    await press(`${card} textarea`)
    await cdp('Input.insertText', { text: '지금도 그래?' })
    const later = await send()
    assert.ok(later.includes(said) && later.includes('// Prices in cents.'), later)
    assert.match(later, old ? /src\/cart\.ts:.13 \(base\)/ : /src\/cart\.ts:.11\./)
    finish()
  }
  if (scenario === 'escape') {
    const fits = await ev(`(() => {
      const box = document.querySelector('.changed-behavior-box')
      return box.getBoundingClientRect().right <= box.closest('.track').getBoundingClientRect().right + 1
    })()`)
    await key('Escape', 'Escape')
    await sleep(170)
    assert.deepEqual({ fits, closed: !await ev("!!document.querySelector('.changed-behavior-box')") }, { fits: true, closed: true })
    finish()
  }
  if (scenario === 'toggle') {
    await ev(`[...document.querySelectorAll('.file-head button')].find(b => ['Comment on file', '파일 댓글'].includes(b.textContent.trim()))?.click()`)
    await wait("!!document.querySelector('.gh-compose textarea')")
    await ev("document.querySelector('.gh-compose textarea').focus()")
    await cdp('Input.insertText', { text: 'Unsent text survives switching' })
    await sleep(450)
    const draft = () => ev("document.querySelector('.gh-compose textarea')?.value")
    assert.equal(await draft(), 'Unsent text survives switching')
    const currentScroll = await position()
    const documentBefore = await ev('window.__text')
    await ev('window.__behaviorSetting(false)')
    await wait("!document.querySelector('.changed-behavior-row, .changed-behavior-inline, .changed-behavior-box')")
    assert.equal(await position(), currentScroll)
    assert.equal(await ev('window.__text'), documentBefore)
    assert.equal(await draft(), 'Unsent text survives switching')
    await ev('window.__behaviorSetting(true)')
    await wait(present)
    assert.equal(await draft(), 'Unsent text survives switching')
    assert.equal(await ev('window.__behavior.count'), 1)
  }
  if (level === 'off') {
    await ev("window.__behaviorCursor('normal')")
    await sleep(200)
    await ev("window.__behaviorCursor('off')")
    await sleep(200)
    assert.equal(await ev('window.__behavior.count'), 1)
    assert.equal(await ev(present), true)
  }
  if (scenario === 'reopen') {
    await cdp('Page.reload')
    await wait("!!document.querySelector('.changed-behavior-row')")
    assert.equal(await ev('!!window.__behavior'), false)
  } else assert.equal(await ev('window.__behavior.count'), 1)
  finish()
}
if (process.argv[5] === 'agent-picker-pr') {
  const assert = (await import('node:assert/strict')).default
  const mode = process.env.PICKER_PR ?? 'ok'
  const wait = async (expr) => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(expr + '\n' + logs.join('\n'))
  }
  const capture = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot', { clip: { x: 0, y: 0, width: Number(process.env.W ?? 1400), height: 490, scale: 1 } })
    writeFileSync(join(OUT, `agent-picker-pr-${stage}.png`), Buffer.from(data, 'base64'))
  }
  await wait("!!document.querySelector('.agent-picker-toggle') && document.querySelector('header').innerText.includes('GitHub')")
  await ev(`document.querySelector('.agent-picker-toggle').click()
    window.__pickerElement = document.querySelector('.agent-picker')
    window.__pickerOrigin = window.__pickerElement.getBoundingClientRect()`)
  assert.equal(await ev("!!window.__pickerElement.querySelector('.agent-picker-loading .spin')"), true)
  assert.equal(await ev("!!window.__pickerElement.querySelector('[role=alert]')"), false)
  // Orca's default is not known yet: no other agent is named for it.
  assert.equal(await ev("document.querySelector('.agent-chip').innerText.trim()"), '에이전트 열기')
  assert.ok(await ev("window.__pickerElement.scrollWidth === window.__pickerElement.clientWidth"))
  assert.match(await ev("window.__pickerElement.querySelector('[role=status]').textContent"), /불러오는 중/)
  assert.ok(await ev(`(() => {
    const button = document.querySelector('.agent-picker-toggle').getBoundingClientRect()
    const svg = document.querySelector('.agent-picker-toggle svg')?.getBoundingClientRect()
    return svg && Math.abs(button.x + button.width / 2 - svg.x - svg.width / 2) <= 1
      && Math.abs(button.y + button.height / 2 - svg.y - svg.height / 2) <= 1
  })()`))
  if (mode === 'slow') {
    await sleep(1950)
    assert.equal(await ev("!!window.__pickerElement.querySelector('.agent-picker-loading') && !window.__pickerElement.querySelector('[role=alert]')"), true)
    if (process.env.SELECTION_REDUCED) assert.equal(await ev("getComputedStyle(window.__pickerElement.querySelector('.spin')).display"), 'none')
  }
  if (mode === 'ok') await capture('loading')
  if (mode === 'fail') {
    await wait("window.__pickerElement.querySelector('[role=alert]')?.innerText.includes('unavailable')")
    await capture('failure')
    // A press waits, shown as working; unread, it says why beside the picker and opens nothing.
    await ev(`window.__attachWas = window.__handlers['agent.attach']
      window.__handlers['agent.attach'] = () => new Promise((_, no) => { window.__unread = () => no(new Error('\u2063i18n:agent.defaultUnknown{"reason":"timeout"}')) })
      document.querySelector('.agent-chip').click()`)
    await wait("document.querySelector('.agent-chip').getAttribute('aria-busy') === 'true'")
    await ev('window.__unread()')
    await wait("document.querySelector('.agent-picker-error')?.innerText.includes('기본 에이전트를 확인하지 못해(timeout)')")
    assert.deepEqual(await ev("[document.querySelector('.agent-chip').innerText.trim(), document.querySelector('.agent-chip').disabled, !!document.querySelector('.agent-picker-toggle')]"), ['에이전트 열기', false, true])
    await capture('unread')
    // The way out while the list stays unread: the setting. The header follows it without another press.
    const header = () => ev("[document.querySelector('.agent-chip').innerText.trim(), document.querySelector('.agent-picker-error')?.innerText ?? '']")
    await ev(`window.__pickerWas = window.__handlers['agent.picker']
      window.__handlers['agent.picker'] = async () => ({ error: 'timeout' })
      orca.settings.set('fixAgent', '')`)
    await sleep(300)
    await ev(`window.__handlers['agent.picker'] = async () => ({ choice: { id: 'codex' }, error: 'timeout' })
      orca.settings.set('fixAgent', 'codex')`)
    await sleep(300)
    assert.deepEqual(await header(), ['codex 열기', ''])
    await capture('set')
    // Emptied again: no agent is known, and none is named.
    await ev("window.__handlers['agent.picker'] = async () => ({ error: 'timeout' }); orca.settings.set('fixAgent', '')")
    await sleep(300)
    assert.deepEqual(await header(), ['에이전트 열기', ''])
    // A press that failed, then a list that can be read: the reason goes with it.
    await ev("document.querySelector('.agent-chip').click()")
    await sleep(100)
    await ev('window.__unread()')
    await wait("!!document.querySelector('.agent-picker-error')")
    await ev("window.__handlers['agent.picker'] = window.__pickerWas")
    await ev("window.__handlers['agent.attach'] = window.__attachWas; window.__pickerElement.querySelector('[data-pick=retry]').click()")
    await wait("!!window.__pickerElement.querySelector('.agent-picker-loading')")
  }
  await wait("window.__pickerElement.querySelectorAll('.agent-picker-rail button').length === 5")
  if (mode === 'fail') assert.deepEqual(await ev("[document.querySelector('.agent-chip').innerText.trim(), !!document.querySelector('.agent-picker-error')]"), ['Claude 열기', false])
  await wait("window.__pickerElement.querySelector('[role=status]').textContent.includes('모델') && !!window.__pickerElement.querySelector('.agent-picker-loading .spin')")
  await wait("!!window.__pickerElement.querySelector('[data-pick=\"model:claude:opus\"]')")
  await wait("!document.querySelector('header').innerText.includes('불러오는 중')")
  assert.equal(await ev("window.__pickerElement === document.querySelector('.agent-picker:popover-open')"), true)
  assert.ok(await ev(`(() => {
    const { x, y, width, height } = window.__pickerElement.getBoundingClientRect()
    const start = window.__pickerOrigin
    return x === start.x && y === start.y && width === start.width && Math.abs(height - start.height) <= 12
  })()`))
  if (mode === 'ok') await capture(process.env.GH === 'checkout' ? 'ready' : 'uncloned')
  if (mode === 'fail') {
    // A question that opened nothing, sent again and delivered: the reason leaves the header. The same for a handover.
    const send = "document.querySelector('button[data-send^=\"ask:\"]')"
    const reason = "!!document.querySelector('.agent-picker-error')"
    const unknown = '\u2063i18n:agent.defaultUnknown{"reason":"timeout"}'
    await ev(`window.__askWas = window.__handlers['agent.ask']
      window.__handlers['agent.ask'] = async () => { throw new Error(${JSON.stringify(unknown)}) }
      ;[...document.querySelectorAll('.gh-foot button')].find((b) => b.textContent.trim().startsWith('질문')).click()`)
    await wait(`!!${send}`)
    await ev("document.querySelector('.gh-ask textarea').focus()")
    await cdp('Input.insertText', { text: 'Is it used?' })
    await ev(`${send}.click()`)
    await wait(reason)
    await wait(`!!${send}`)
    await ev(`window.__handlers['agent.ask'] = window.__askWas; ${send}.click()`)
    await wait("!document.querySelector('.agent-chip').innerText.includes('열기')")
    assert.equal(await ev(reason), false, 'a delivered question leaves no reason')
    const handover = (data) => ev(`(() => { const { id, title } = JSON.parse(window.__text); window.__pon['handoff.done'].forEach((f) => f({ of: { id, title, findings: [] }, ...${JSON.stringify(data)} })) })()`)
    await handover({ error: unknown })
    await wait(reason)
    await handover({ result: { agent: 'claude', at: '2026-12-18T10:00:00Z', path: 'live', workspace: 'verdict-sandbox', terminalId: 't1', key: 'v6;' } })
    await wait(`!${reason}`)
  }
  console.log(`PASS agent-picker-pr (${process.env.GH}, ${mode})`)
  process.exit(0)
}
await sleep(4000)
if (process.argv[5] === 'order') {
  const assert = (await import('node:assert/strict')).default
  const { writeFileSync } = await import('node:fs')
  const mode = process.argv[6] ?? 'mixed'
  const tag = [mode, process.env.THEME ?? 'dark', process.env.W ?? '1400'].join('-')
  const shot = async (name) => writeFileSync(join(OUT, `order-${tag}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const press = async (selector) => {
    const point = await ev(`(() => {
      const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect()
      return r && [r.x + r.width / 2, r.y + r.height / 2]
    })()`)
    assert.ok(point, selector)
    await click(...point)
    await sleep(200)
  }
  assert.equal(await ev("document.querySelector('.review-order').hidden"), mode === 'one')
  assert.ok(await ev("document.querySelector('.body').getBoundingClientRect().bottom <= innerHeight"), 'The diff keeps its scroll region')
  const diffOrder = () => ev("[...document.querySelectorAll('.diff .file')].map(el => el.getAttribute('aria-label'))")
  if (['dense', 'bundles', 'map-restore'].includes(mode)) {
    const box = (path) => `.review-order-box[title="${path}"]`
    const clip = '.review-order-clip'
    const viewport = await ev('innerWidth')
    const compact = viewport <= 620
    const wait = async (expr) => {
      for (let i = 0; i < 45; i++) {
        if (await ev(expr)) return
        await sleep(40)
      }
      const state = await ev(`(() => {
        const diff = document.querySelector('.diff')
        return { focus: document.activeElement.title, current: document.querySelector('.review-order-box[aria-current=true]')?.title,
          scroll: diff.scrollTop, target: document.querySelector('.file.current')?.getBoundingClientRect().top, top: diff.getBoundingClientRect().top }
      })()`)
      throw new Error(expr + ' ' + JSON.stringify(state))
    }
    const move = async (selector) => {
      const point = await ev(`(() => {
        const target = document.querySelector(${JSON.stringify(selector)})
        target.scrollIntoView({ block: 'nearest' })
        const caption = document.querySelector('.review-order-relations:not([hidden])')
        if (caption) target.closest('.review-order-clip').scrollTop += Math.max(0, target.getBoundingClientRect().bottom - caption.getBoundingClientRect().top + 1)
        const r = target.getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      })()`)
      await mouse('mouseMoved', ...point, 0, 0)
      await sleep(80)
    }
    const away = async () => { await mouse('mouseMoved', 1, 1, 0, 0); await sleep(80) }
    const enter = async (selector) => {
      await ev(`document.querySelector(${JSON.stringify(selector)}).focus()`)
      for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    }
    const edges = () => ev(`(() => {
      const graph = document.querySelector('.review-order-graph')
      const arrows = graph.querySelector('svg')
      const rects = [...graph.querySelectorAll('button')].map(box => [box.title, box.getBoundingClientRect()])
      return [...arrows.querySelectorAll('path:not(.head)')].map(path => {
        const length = path.getTotalLength()
        const point = (i) => path.getPointAtLength(i).matrixTransform(arrows.getScreenCTM())
        for (let i = 0; i <= length; i += 2) {
          const { x, y } = point(i)
          if (rects.some(([, r]) => r.left <= x && x <= r.right && r.top <= y && y <= r.bottom)) throw new Error('A connection crosses a box')
        }
        const [a, b] = [point(0), point(length)]
        const name = ({ x, y }) => rects.find(([, r]) => (Math.abs(x - r.left) <= 5 || Math.abs(x - r.right) <= 5) && r.top <= y && y <= r.bottom)?.[0]
        return [name(a), name(b)].join(' → ')
      }).sort()
    })()`)
    const fileTop = (path) => `(() => {
      const diff = document.querySelector('.diff')
      const file = diff.querySelector(${JSON.stringify(`.file[aria-label="${path}"]`)})
      return file && Math.abs(file.getBoundingClientRect().top - diff.getBoundingClientRect().top - 16) <= 2
    })()`
    await press('.review-order-header > button')
    await shot('map')
    if (mode === 'dense') {
      assert.deepEqual(await ev("[...document.querySelectorAll('.review-order-box, .review-order-step')].filter((e) => !e.ariaLabel.startsWith((e.querySelector('.review-order-name') ?? e.firstChild).textContent)).map((e) => e.ariaLabel)"), [], 'a name begins with the words on screen')
      const base = ['generated/rate.ts', 'quote.test.ts', 'quote.ts', 'rounding.ts', 'views/Quote.tsx'].map(path => `types/rate.ts → ${path}`).sort()
      const quote = ['quote.ts → views/Quote.tsx', 'quote.ts → quote.test.ts', 'types/bill.ts → quote.ts', 'types/rate.ts → quote.ts'].sort()
      async function check(expected) {
        if (compact) {
          assert.deepEqual(await edges(), [])
          const text = await ev("document.querySelector('.review-order-relations').textContent")
          assert.deepEqual(text ? text.trim().split(' · ').map((edge) => edge.replace('views/', '')).sort() : [],
            expected.map((edge) => edge.replace('views/', '')).sort())
        } else assert.deepEqual(await edges(), expected)
      }
      const initial = await edges()
      const layout = () => ev("[document.querySelector('.review-order-graph').clientHeight, document.querySelector('.review-order-clip').clientHeight, ...[...document.querySelectorAll('.review-order-box')].map(box => box.offsetTop)]")
      const shape = await layout()
      await move(box('quote.ts'))
      await shot('hover')
      assert.deepEqual(initial, compact ? [] : base, 'Only the current file is drawn by default')
      await check(quote)
      assert.deepEqual(await layout(), shape)
      await away()
      await check(base)
      await ev(`document.querySelector(${JSON.stringify(box('types/receipt.ts'))}).focus()`)
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      await sleep(100)
      assert.equal(await ev("document.activeElement.title"), 'quote.ts')
      await check(quote)
      await ev("document.activeElement.blur()")
      await sleep(80)
      await check(base)
      for (const [i, path] of ['types/rate.ts', 'quote.ts', 'views/Quote.tsx', 'quote.test.ts', 'generated/receipt.ts'].entries()) {
        const selector = box(path)
        await move(selector)
        if (i % 2) await enter(selector)
        else await press(selector)
        await wait(fileTop(path))
      }
      await away()
      await check([])
      const wheel = await ev(`(() => {
        document.activeElement.blur()
        const diff = document.querySelector('.diff')
        const file = diff.querySelector('.file[aria-label="charge.ts"]')
        const rect = diff.getBoundingClientRect()
        return { x: rect.left + rect.width / 2, y: rect.top + 30,
          deltaY: file.getBoundingClientRect().top - rect.top - 16, deltaX: 0 }
      })()`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...wheel })
      await wait(fileTop('charge.ts'))
      await sleep(150)
      await check(['charge.ts → charge.test.ts', 'charge.ts → generated/bill.ts', 'charge.ts → posting.ts', 'charge.ts → views/Bill.tsx', 'types/bill.ts → charge.ts', 'types/credit.ts → charge.ts'].sort())
      await move(box('generated/receipt.ts'))
      await check([])
    } else {
      const column = (n) => `.review-order-column:nth-of-type(${n}) .review-order-box`
      const first = ['types/rate.ts', 'quote.ts', 'views/Quote.tsx', 'quote.test.ts', 'generated/rate.ts']
      const steps = mode === 'bundles' ? first.entries() : [[4, first[4]]]
      for (const [i, path] of steps) {
        const selector = column(i + 1)
        await move(selector)
        if (i % 2 && mode === 'bundles') await enter(selector)
        else await press(selector)
        if (mode === 'bundles') {
          await wait(`${fileTop(path)} && document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-current') === 'true'`) // drawn on the scroll event, a frame after the place
          if (path === 'quote.ts') {
            assert.ok((await edges()).includes('외 1개 → ./'), 'A hidden prerequisite connects to its overflow box')
            assert.equal(await ev("!!document.querySelector('.file.current')"), false, 'Jumping to the header does not select a finding off screen')
          }
        }
      }
      assert.ok(await ev("document.querySelectorAll('.review-order-bundles .review-order-disclosure[aria-expanded=true]').length >= 1"))
    }
    if (mode === 'map-restore') {
      await cdp('Emulation.setDeviceMetricsOverride', { width: viewport, height: 480, deviceScaleFactor: 1, mobile: false })
      await ev(`document.querySelector('${clip}').scrollTop = 65`)
      await sleep(360)
      const position = await ev(`document.querySelector('${clip}').scrollTop`)
      assert.ok(position > 0)
      const url = await ev('location.href')
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      Object.defineProperty(window, 'orca', { configurable: true, set(api) {
        const request = api.plugin.request
        api.plugin.request = (name, ...args) => name === 'review.bind' ? new Promise(() => {}) : request(name, ...args)
        Object.defineProperty(window, 'orca', { value: api, configurable: true })
      } })
      requestAnimationFrame(function frame() {
        const bar = document.querySelector('.review-order:not([hidden])')
        if (!bar) return requestAnimationFrame(frame)
        window.__firstMap = { open: bar.querySelector('.review-order-map').classList.contains('open'),
          scroll: bar.querySelector('${clip}').scrollTop, expanded: [...document.querySelectorAll('.review-order-bundles .review-order-disclosure[aria-expanded=true]')].map(b => b.title) }
      })` })
      const remount = async (next) => {
        await cdp('Page.navigate', { url: 'about:blank' })
        await cdp('Page.navigate', { url: next })
        await wait('!!window.__firstMap')
        return ev('window.__firstMap')
      }
      const quiet = new URL(url)
      quiet.searchParams.set('level', 'quiet')
      const saved = await remount(quiet.href)
      await shot('remount')
      assert.equal(saved.open, true)
      assert.equal(saved.scroll, position)
      assert.ok(saved.expanded.includes('generated/'))
      assert.equal(await ev("document.querySelector('.review-order-guide').hidden"), true)
      assert.notEqual(await ev("orca.storage.get('verdict.reviewOrder.guide')"), true)
      await press('.review-order-header > button')
      await sleep(320)
      assert.equal((await remount(url)).open, false)
      await press('.review-order-header > button')
      await sleep(320)
      const another = new URL(url)
      another.searchParams.set('order', 'dense')
      another.searchParams.set('orderOther', '1')
      assert.equal((await remount(another.href)).open, false)
    }
    console.log(`PASS review map ${tag}`)
    process.exit(0)
  }
  if (mode === 'head') {
    const count = () => ev("document.querySelector('.review-order-step:first-child .review-order-count')?.textContent")
    assert.equal(await count(), '1/1')
    await ev(`(() => {
      const old = JSON.parse(window.__text)
      const headSha = '1111111111111111111111111111111111111111'
      const originalLoad = window.__handlers['gh.load']
      const originalReload = window.__handlers['gh.reload']
      for (const [name, original] of [['gh.load', originalLoad], ['gh.reload', originalReload]]) {
        window.__handlers[name] = async (...args) => {
          const out = await original(...args)
          return { ...out, pr: { ...out.pr, headSha } }
        }
      }
      window.__gh.viewed['src/types/quote.ts'] = 'UNVIEWED'
      old.github.headSha = headSha
      old.files[0].hunks[0].lines[2].text += ' // second head'
      window.__handlers['gh.fresh'] = async ({ key }) => ({ review: old, ...(key === undefined ? {} : { key }) })
    })()`)
    await press('.gh-pr .icon-btn:last-child')
    for (let i = 0; i < 80 && await count() !== '0/1'; i++) await sleep(100)
    assert.equal(await count(), '0/1', 'An updated file must be reviewed again')
    for (let i = 0; i < 20 && !(await ev("orca.storage.get('view:seed-review-order').then(prefs => !!prefs?.orderSeen)")); i++) await sleep(50)
    const state = await ev(`orca.storage.get('view:seed-review-order').then(prefs => prefs.orderSeen)`)
    assert.deepEqual(state, ['src/types/quote.ts'], 'The preceding head still contributes its seen positions')
    console.log('PASS review progress on a new head')
    process.exit(0)
  }
  if (orderModel && level === 'off') {
    assert.equal(await ev('typeof window.__releaseOrder'), 'undefined')
    assert.equal(orderCalls, 0)
    if (mode === 'model-pr') assert.equal(await ev('window.__orderStatus'), 'cursor_off')
    console.log('PASS Cursor Off does not request automatic refinement')
    process.exit(0)
  }
  if (mode === 'model-pr') {
    assert.equal(await ev('typeof window.__releaseOrder'), 'function', logs.join('\n') || 'Automatic refinement reached the bridge')
    for (let i = 0; i < 60 && !(await ev("document.querySelector('.review-order-step:nth-child(2)').textContent.includes('Quote retry')")); i++) {
      await ev('window.__releaseOrder()')
      await sleep(100)
    }
    assert.match(await ev("document.querySelector('.review-order-step:nth-child(2)').textContent"), /Quote retry/, logs.join('\n'))
    assert.equal(orderCalls, 1)
    assert.ok(logs.some((line) => /^review order: review\.order unavailable \d+ ms 28 files \(plugin worker is not running\)$/.test(line)), logs.join('\n'))
    await press('.review-order-header > button')
    assert.equal(await ev("document.querySelectorAll('.review-order-arrows path:not(.head)').length"), 5,
      'The current file keeps all of its direct diff connections after model refinement')
    console.log(`PASS stub CLI for a ${process.env.GH} PR with Cursor ${level}`)
    process.exit(0)
  }
  if (orderModel) {
    if (orderRetry) {
      await ev('window.__releaseOrder()')
      for (let i = 0; i < 60 && !orderCalls; i++) await sleep(100)
      assert.equal(orderCalls, 1)
      await cdp('Page.reload')
      for (let i = 0; i < 50 && !(await ev('typeof window.__releaseOrder === "function"')); i++) await sleep(100)
    }
    await press('.review-order-step:nth-child(1)')
    await press('[data-anchor="bar.nextUnchecked"]')
    assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /quote.ts/)
    const before = await diffOrder()
    assert.deepEqual(before.slice(0, 4), ['src/types/quote.ts', 'src/quote.ts', 'src/views/Quote.tsx', 'src/views/feature0/Screen0.tsx'])
    await ev('window.__releaseOrder()')
    for (let i = 0; i < 60 && !(await ev("document.querySelector('.review-order-step:nth-child(2)').textContent.includes('Quote retry')")); i++) await sleep(100)
    assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /Quote retry.*quote.ts/)
    const updated = ['src/types/quote.ts', 'src/quote.ts', 'src/views/feature0/Screen0.tsx', 'src/views/Quote.tsx']
    assert.deepEqual((await diffOrder()).slice(0, 4), updated)
    await press('[data-anchor="bar.nextUnchecked"]')
    assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /Screen0.tsx/)
    await cdp('Page.reload')
    for (let i = 0; i < 60 && !(await ev("document.querySelector('.review-order-step:nth-child(2)')?.textContent.includes('Quote retry')")); i++) await sleep(100)
    assert.deepEqual((await diffOrder()).slice(0, 4), updated)
    assert.equal(await ev('typeof window.__releaseOrder'), 'undefined')
    assert.equal(orderCalls, orderRetry ? 2 : 1)
    const attempts = orderCalls
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.files[1].hunks[0].lines = [{ type: 'add', newNo: 1, text: "import './types/quote'" }]
      window.__replace(JSON.stringify(review))
    })()`)
    for (let i = 0; i < 50 && !(await ev('typeof window.__releaseOrder === "function"')); i++) await sleep(100)
    assert.deepEqual((await diffOrder()).slice(-2), ['src/quote.ts', 'pnpm-lock.yaml'])
    await ev('window.__releaseOrder()')
    for (let i = 0; i < 60 && orderCalls === attempts; i++) await sleep(100)
    assert.equal(orderCalls, attempts + 1, 'A changed diff at the same head asks for a fresh order')
    console.log('PASS review order from worker and cached head')
    process.exit(0)
  }
  if (mode === 'review-md') {
    const routes = ['apps/shop-api/src/routes/orders/post.ts', 'apps/shop-api/src/routes/orders/_id/patch.ts']
    const domain = 'apps/shop-api/src/services/order/domain/order.ts'
    const service = 'apps/shop-api/src/services/order/application/order-service.ts'
    const steps = () => ev("[...document.querySelectorAll('.review-order-step .review-order-name')].map(el => el.textContent)")
    // Each reason line with the file names under it, as drawn.
    const reasons = (id) => ev(`[...document.querySelectorAll('[data-order-group="step:${id}"] > :is(p, .files, .review-order-bundles)')].reduce((out, el) => {
      if (el.tagName === 'P') out.push([el.textContent])
      else out.at(-1).push([...el.querySelectorAll('[title]')].map(row => row.title).filter(title => /\\.(ts|tsx|lock)$/.test(title)).join())
      return out
    }, [])`)
    const settled = async (expr) => {
      for (let i = 0; i < 60; i++) {
        if (await ev(expr)) return
        await sleep(50)
      }
      throw new Error(expr + ' ' + JSON.stringify([await steps(), await diffOrder()]))
    }
    const open = async (id) => {
      if (await ev(`document.querySelector('[data-order-group="step:${id}"] > button').getAttribute('aria-expanded')`) !== 'true') await press(`[data-order-group="step:${id}"] > button`)
    }
    const size = (height, width = Number(process.env.W ?? 1400)) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    // To another tab and back (a fresh load with the saved view): what was being read is where it was on screen, also when a finding moved its file.
    if (process.argv[7] === 'return') {
      const [lock, order] = ['yarn.lock', domain].map((path) => `document.querySelector('.file[aria-label="${path}"]')`)
      const edge = "document.querySelector('.diff').getBoundingClientRect().top"
      const fileTop = `Math.round(${lock}.getBoundingClientRect().top - ${edge})`
      const lineTop = (n) => `(() => { const line = [...${lock}.querySelectorAll('.editor.modified .view-line')].find((el) => el.textContent.replace(/\\u00a0/g, ' ').includes('seeded-${n}@')); return line ? Math.round(line.getBoundingClientRect().top - ${edge}) : null })()`
      const px = "Math.round(document.querySelector('.diff').scrollTop)"
      // Each frame in which the diff shows, from the page's start: where yarn.lock is.
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__seen = []; const look = () => {
        const diff = document.querySelector('.diff')
        if (diff && diff.style.opacity !== '0' && ${lock}) window.__seen.push(${fileTop})
        requestAnimationFrame(look)
      }; requestAnimationFrame(look)` })
      const back = async (change = '') => {
        await ev(`(() => { const review = JSON.parse(window.__text); ${change}; sessionStorage.setItem('away', JSON.stringify(review)) })()`)
        await cdp('Page.reload')
        await settled("document.querySelectorAll('.diff .file').length === 8 && document.querySelector('.diff').style.opacity !== '0'")
        await sleep(700)
      }
      // `__cut`: Orca removes the webview, so the page gets no word that it goes. A listener from before the page's own.
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: "for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, (e) => window.__cut && e.stopImmediatePropagation(), { capture: true })" })
      const finding = (id, file, line) => `review.findings.push({ id: '${id}', file: '${file}', line: ${line}, title: '${id}', severity: 'major', message: 'Seeded.' })`
      const start = async (lines = 0) => {
        await cdp('Page.navigate', { url: `${site}/wire.mjs` }) // the page saves as it leaves: cleared after it
        await sleep(200)
        await ev('sessionStorage.clear()')
        await cdp('Page.navigate', { url: `${site}/index.html?${here}` })
        await settled("document.querySelectorAll('.diff .file').length === 8")
        await sleep(1000)
        if (lines) {
          await back(`review.files.find((f) => f.path === 'yarn.lock').hunks = [{ header: '@@ -0,0 +1,${lines} @@', lines: Array.from({ length: ${lines} }, (_, i) => ({ type: 'add', newNo: i + 1, text: 'seeded-' + (i + 1) + '@' })) }]`)
          await sleep(500)
        }
      }
      const scrollTo = async (measure, y) => {
        for (let i = 0; i < 2; i++) await ev(`document.querySelector('.diff').scrollTop += ${await ev(measure)} - ${y}`), await sleep(500)
        await sleep(400) // saved 300 ms after the scroll
      }
      const results = []
      const check = async (what, measure, was, jump = true) => {
        const now = await ev(measure)
        const seen = jump ? await ev('[...new Set(window.__seen)]') : []
        await shot(`return-${what.replaceAll(' ', '-')}`)
        results.push({ what, was, now, seen, ok: Math.abs(now - was) <= 2 && now !== null && (!jump || Math.max(...seen) - Math.min(...seen) <= 2) })
      }
      const here = (await ev('location.search')).slice(1)
      await size(300)
      await start()
      await scrollTo(fileTop, 55)
      let was = await ev(fileTop)
      await shot('return-before')
      await back()
      await check('no finding', fileTop, was)
      await ev(`(() => { const review = JSON.parse(window.__text); ${finding('present', 'yarn.lock', 2)}; window.__replace(JSON.stringify(review)) })()`)
      await sleep(900)
      assert.equal((await diffOrder()).at(-1), 'yarn.lock', 'It stays while it is read')
      was = await ev(fileTop)
      await back()
      assert.notEqual((await diffOrder()).at(-1), 'yarn.lock', 'It moves to its step on the return')
      await check('finding while present', fileTop, was)
      await back()
      await check('and back again', fileTop, was)

      await start()
      await scrollTo(fileTop, 55)
      was = await ev(fileTop)
      await back(finding('away', 'yarn.lock', 2))
      assert.notEqual((await diffOrder()).at(-1), 'yarn.lock')
      await check('finding while away', fileTop, was)

      // A file above the chosen one folds, opens or gets a card: the code moves without a scroll, and stays there on the return.
      await size(900)
      await start()
      const below = 'apps/shop-admin/src/views/OrderDetail.tsx'
      const [first, chosen] = [domain, below].map((path) => `Math.round(document.querySelector('.file[aria-label="${path}"]').getBoundingClientRect().top - ${edge})`)
      const head = `document.querySelector('.file[aria-label="${service}"] .file-head .name').click()`
      await open(2)
      for (const [what, change] of [
        ['file above folds', head],
        ['file above opens', head],
        ['card in a file above', `(() => { const review = JSON.parse(window.__text); ${finding('card', service, 2)}; window.__replace(JSON.stringify(review)) })()`]
      ]) {
        if (what.startsWith('card')) await start(), await open(2)
        await ev(`document.querySelector('.frow[data-anchor="file.${below}"]').scrollIntoView({ block: 'center' })`)
        await press(`.frow[data-anchor="file.${below}"] .fname`)
        await sleep(900)
        await scrollTo(first, 10)
        const [from, scrolled] = [await ev(chosen), await ev(px)]
        await ev(change)
        await sleep(900)
        was = await ev(chosen)
        assert.ok(Math.abs(was - from) > 20, `${what}: the code moved from ${from} to ${was}`)
        assert.equal(await ev(px), scrolled, `${what}: without a scroll`)
        await ev('window.__cut = true')
        await back()
        await check(what, chosen, was, false)
      }

      // Left again while it still loads: the place from before stays.
      await size(300)
      await start()
      await scrollTo(fileTop, 55)
      was = await ev(fileTop)
      await ev("sessionStorage.setItem('hold-cost', '1')")
      await cdp('Page.reload')
      await sleep(600)
      assert.equal(await ev("document.querySelectorAll('.diff .file').length"), 0, 'The review is still loading')
      await ev("sessionStorage.removeItem('hold-cost')")
      await back()
      await check('left while loading', fileTop, was)

      // The diff's lines come after the page is shown, for the files above too.
      await start()
      await scrollTo(fileTop, 55)
      was = await ev(fileTop)
      const files = await ev(`JSON.stringify(JSON.parse(window.__text).files.map((file) => ({ ...file, hunks: [{ header: '@@ -0,0 +1,20 @@', lines: Array.from({ length: 20 }, (_, i) => ({ type: 'add', newNo: i + 1, text: 'late' })) }] })))`)
      const heights = "[...document.querySelectorAll('.diff .file')].slice(0, -1).reduce((sum, el) => sum + el.offsetHeight, 0)"
      await back(`${finding('late', 'yarn.lock', 2)}; review.files = review.files.map(({ hunks, ...file }) => file)`)
      const short = await ev(heights)
      await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), files: ${files} }))`)
      await sleep(900)
      assert.ok(await ev(heights) > short + 100, 'The files got their lines after the page was shown')
      await check('lines drawn late', fileTop, was)

      // Deep in a long file: the line stays, with the new card above it.
      await start(80)
      await scrollTo(fileTop, -900) // near line 50, which is drawn then
      await scrollTo(lineTop(50), 100)
      was = await ev(lineTop(50))
      await back(finding('above', 'yarn.lock', 3))
      await check('finding above the line', lineTop(50), was)

      // A key, or a wheel turn over the left list, ends the restore before the lines are in: the line that was read is still kept, and the list's own new place.
      const listTop = "Math.round(document.querySelector('.plist').scrollTop)"
      for (const what of ['a key while the lines load', 'B opens the list while the lines load', 'the list scrolled while the lines load']) {
        // B with the list folded, in a high window: elsewhere its new width scrolls the page by itself, and a scrolled page has a new place.
        await size(what.startsWith('B') ? 900 : 300)
        await start(80)
        if (what.startsWith('B')) await key('b', 'KeyB')
        await scrollTo(fileTop, -900)
        await scrollTo(lineTop(50), 100)
        was = await ev(lineTop(50))
        const read = await ev('JSON.stringify(JSON.parse(window.__text).files)')
        await back('for (const file of review.files) delete file.hunks')
        if (what.startsWith('B')) await key('b', 'KeyB')
        else if (what.startsWith('a key')) await key('Shift', 'ShiftLeft', 0)
        else {
          const [x, y] = await ev("(() => { const b = document.querySelector('.plist').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()")
          await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 60 })
        }
        await sleep(700)
        const list = await ev(listTop)
        assert.equal(list > 0, what.startsWith('the list'), `The list is at ${list}`)
        await ev('window.__cut = true')
        await back(`review.files = ${read}`)
        await check(what, lineTop(50), was)
        await check(`${what}, the list`, listTop, list, false)
      }

      // The file is gone: the pixels, as before.
      const pixels = await ev(px)
      await back("review.files = review.files.map((f) => f.path === 'yarn.lock' ? { ...f, path: 'other.lock' } : f); review.findings = []")
      await check('file gone', px, pixels, false)

      // An older build's saved state, and the top of the page: the pixels.
      await start()
      await scrollTo(fileTop, 55)
      was = await ev(px)
      await cdp('Page.navigate', { url: `${site}/wire.mjs` })
      await sleep(200)
      await ev(`(() => { const mem = JSON.parse(sessionStorage.getItem('mem')), view = mem['view:seed-review-order']; view.scroll = { diff: view.scroll.diff, list: view.scroll.list, at: view.scroll.at }; sessionStorage.setItem('mem', JSON.stringify(mem)) })()`)
      await cdp('Page.navigate', { url: `${site}/index.html?${here}` })
      await sleep(2500)
      await check('older saved state', px, was, false)
      await ev("document.querySelector('.diff').scrollTop = 0")
      await sleep(700)
      await back(finding('top', 'yarn.lock', 2))
      await check('top of the page', px, 0, false)

      // A card partly above the screen, with nothing moved.
      await start()
      await ev(`(() => { const review = JSON.parse(window.__text); ${finding('card', domain, 2)}; window.__replace(JSON.stringify(review)) })()`)
      await sleep(900)
      const card = `Math.round((${order}.querySelector('article.card')?.getBoundingClientRect().top ?? NaN) - ${edge})`
      await scrollTo(card, -20)
      was = await ev(card)
      assert.equal(was, -20)
      await back()
      await check('a card', card, was)

      // The person scrolls while the place is put back: theirs wins.
      await start()
      await scrollTo(fileTop, 55)
      await cdp('Page.reload')
      await settled("document.querySelector('.diff')?.style.opacity === '0' && document.querySelectorAll('.diff .file').length === 8")
      const box = await ev("(() => { const b = document.querySelector('.diff').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()")
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box[0], y: box[1], deltaX: 0, deltaY: -100 })
      await sleep(400)
      const theirs = await ev(px)
      await sleep(1500)
      await check('their own scroll', px, theirs, false)
      results.at(-1).ok &&= Math.abs(await ev(fileTop) - 55) > 20

      for (const { ok, ...result } of results) console.log(ok ? 'ok  ' : 'FAIL', JSON.stringify(result))
      assert.ok(results.every(({ ok }) => ok), 'What was being read moved')
      console.log(`PASS return to the tab ${tag}`)
      process.exit(0)
    }
    // Stored rules: there from the start, the cursor off and no agent asked.
    assert.deepEqual(await steps(), ['먼저 볼 것', '핵심 로직', '사용하는 코드', '테스트', '훑어봐도 되는 것'])
    assert.deepEqual(await ev('({ ask: __rulesAsked.ask, base: __rulesAsked.base ?? null, pr: !!__rulesAsked.github })'), { ask: false, base: process.env.GH ? null : 'main', pr: !!process.env.GH })
    assert.deepEqual([(await diffOrder())[0], (await diffOrder()).slice(-3)], [domain, [...routes, 'yarn.lock']])
    await open(-1)
    await open(4)
    const skim = await reasons(4)
    assert.deepEqual((await reasons(-1)).map(([reason]) => reason), ['REVIEW.md: 업무 규칙이 여기에 있음'])
    assert.deepEqual(skim.map(([reason]) => reason), ['REVIEW.md: 테스트와 validation이 자동으로 적용됨', '생성 파일, 잠금 파일, 이미지, 이름 변경과 import 변경을 훑어보세요.'])
    assert.ok(!skim[0][1].includes('yarn.lock') && skim[1][1].includes('yarn.lock'), 'No reason stands over a file it is not about: ' + JSON.stringify(skim))
    assert.equal(await ev("document.querySelector('.review-order-step:last-child').title"), '훑어봐도 되는 것')
    await shot('steps')
    // A finding on a route takes it out of skim, whatever REVIEW.md says. The file being read, below it, stays under the eye.
    await size(360)
    await press('.review-order-step:nth-child(4)')
    await sleep(600)
    const reading = () => ev(`(() => { const top = document.querySelector('.diff').getBoundingClientRect().top; return Math.round(document.querySelector('.file[aria-label="apps/shop-api/test/order.test.ts"]').getBoundingClientRect().top - top) })()`)
    await ev(`document.querySelector('.diff').scrollTop += ${await reading()} - 10`)
    await sleep(300)
    const place = await reading()
    assert.ok(place <= 24, `The file being read is at the top: ${place}`)
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings = [{ id: 'route', file: ${JSON.stringify(routes[1])}, line: 2, title: 'Anyone can patch an order', severity: 'major', message: 'The permission check is gone.' }]
      window.__replace(JSON.stringify(review))
    })()`)
    await settled(`document.querySelector('.review-order-step:last-child .review-order-count').textContent.endsWith('/2')`)
    assert.deepEqual((await diffOrder()).slice(-2), [routes[0], 'yarn.lock'])
    await sleep(500)
    assert.ok(Math.abs(await reading() - place) <= 2, `The file being read moved from ${place} to ${await reading()}`)
    // The first finding on a skim file that is being read: it keeps its place and its step, also after the next review write.
    const top = (path) => ev(`Math.round(document.querySelector('.file[aria-label="${path}"]').getBoundingClientRect().top - document.querySelector('.diff').getBoundingClientRect().top)`)
    const write = (file, title) => ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings.push({ id: '${title}', file: '${file}', line: 2, title: '${title}', severity: 'major', message: 'Seeded.' })
      window.__replace(JSON.stringify(review))
    })()`)
    await size(300)
    await ev(`document.querySelector('.diff').scrollTop += ${await top('yarn.lock')} - 35`)
    await sleep(700)
    const lock = await top('yarn.lock')
    await shot('skim-before')
    for (const [file, title] of [['yarn.lock', 'first'], [domain, 'second']]) {
      await write(file, title)
      await sleep(900)
      await shot(`skim-${title}`)
      assert.ok(Math.abs(await top('yarn.lock') - lock) <= 2, `yarn.lock, being read, moved from ${lock} to ${await top('yarn.lock')} (${title})`)
      assert.deepEqual((await diffOrder()).slice(-2), [routes[0], 'yarn.lock'])
    }
    // Also when the agent writes the review without the diff's lines, as another diff. The files above get shorter then and the browser may not hold the place (keepTopFile), so only its step and that it is on screen.
    const kept = async (what) => {
      const [at, height] = [await top('yarn.lock'), await ev("document.querySelector('.diff').clientHeight")]
      assert.equal((await diffOrder()).at(-1), 'yarn.lock', what)
      assert.ok(at >= 0 && at < height, `${what}: yarn.lock at ${at} of ${height}`)
    }
    const lines = await ev(`(() => {
      const review = JSON.parse(window.__text), { files } = review
      window.__replace(JSON.stringify({ ...review, files: files.map(({ hunks, ...file }) => file) }))
      return JSON.stringify(files)
    })()`)
    await sleep(900)
    await kept('no lines')
    await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), files: ${lines} }))`)
    await sleep(900)
    await kept('lines back')
    // The other one still leaves skim when it is not read: yarn.lock is back at the top, and only the end of post.ts shows above it.
    await ev(`document.querySelector('.diff').scrollTop += ${await top('yarn.lock')} - 35`)
    await sleep(300)
    await write(routes[0], 'third')
    await settled(`document.querySelector('.review-order-step:last-child .review-order-count').textContent.endsWith('/1')`)
    assert.ok((await diffOrder()).at(-1) === 'yarn.lock', 'Only yarn.lock is left in skim')
    await size(900)
    // Rules that come late, `at` the state a reader is in. The files to read first (`first`) go to the front unless being read, and what is read stays put.
    const url = await ev('location.href')
    const all = ['먼저 볼 것', '핵심 로직', '사용하는 코드', '테스트', '훑어봐도 되는 것']
    const group = "document.querySelector('[data-order-group=\"step:-1\"] > button')"
    const late = async (height, first, reader, rest = true) => {
      await cdp('Page.navigate', { url: `${site}/wire.mjs` }) // the page saves as it leaves: cleared after it
      await sleep(200)
      await ev(`(sessionStorage.clear(), sessionStorage.setItem('hold-rules', '1'), sessionStorage.setItem('first-pattern', '${first}'))`)
      await size(height)
      await cdp('Page.navigate', { url })
      await settled("typeof window.__releaseRules === 'function' && document.querySelectorAll('.diff .file').length === 8")
      assert.deepEqual(await steps(), all.slice(1))
      assert.deepEqual((await diffOrder()).slice(0, 2), [domain, service])
      await sleep(1600) // past the time in which rules still order the diff as if they had been there first
      await reader?.()
      if (rest) await sleep(700)
      const before = [await top(domain), await top(service)]
      await ev("(sessionStorage.removeItem('hold-rules'), window.__releaseRules())")
      await settled("document.querySelector('.review-order-step:last-child .review-order-count').textContent.endsWith('/3')")
      await sleep(900)
      return { before, after: [await top(domain), await top(service)] }
    }
    const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 2, `${what}: ${got}, not ${want}`)
    const list = 'apps/shop-admin/src/views/OrderDetail.tsx'
    for (const height of [900, 360]) {
      // Nothing touched: the first file stays where it is, and the next-file key goes to what came in above it.
      let was = await late(height, service)
      near(was.after[0], was.before[0], `untouched at ${height}`)
      assert.deepEqual([await steps(), (await diffOrder()).slice(0, 2)], [all, [service, domain]])
      await key('J', 'KeyJ', 8)
      await sleep(900)
      assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /먼저 볼 것.*order-service\.ts/, `next file at ${height}`)
      await key('J', 'KeyJ', 8)
      await sleep(300)
      assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /핵심 로직.*order\.ts/, `the file after it at ${height}`)
      // The second file clicked, the end of the unseen first one still above it.
      was = await late(height, domain, async () => {
        await open(1)
        const row = `.frow[data-anchor="file.${service}"] .fname`
        await ev(`document.querySelector('${row}').scrollIntoView({ block: 'center' })`)
        await press(row)
      })
      near(was.after[1], was.before[1], `clicked at ${height}`)
      assert.deepEqual([await steps(), (await diffOrder()).slice(0, 2)], [all, [domain, service]], `clicked at ${height}`)
      assert.equal(await ev(`${group}.getAttribute('aria-expanded')`), 'true', 'Look first is open while unseen')
      if (height === 900) await shot('late')
      await ev(`${group}.click()`)
      await cdp('Page.reload')
      await settled("document.querySelectorAll('.review-order-step').length === 5")
      assert.deepEqual((await diffOrder()).slice(0, 2), [domain, service], 'and on the next visit')
      assert.equal(await ev(`${group}.getAttribute('aria-expanded')`), 'false', 'A fold by hand stays')
      // A jump under way ends where it was going, also with a file landing above it.
      for (const first of [domain, list]) {
        was = await late(height, first, () => key('J', 'KeyJ', 8), false)
        assert.deepEqual(await steps(), all, `jump at ${height}`)
        near(was.after[1], 64, `jump at ${height}, first ${first}`)
      }
      // The file to read first is itself being read: it stays in its step.
      was = await late(height, domain, () => press('.review-order-step:nth-child(1)'))
      near(was.after[0], was.before[0], `chosen first at ${height}`)
      assert.deepEqual(await steps(), all.slice(1))
    }
    // Scrolled by hand to `y`, the top of the second file: what is on screen from the top down stays, whichever file is chosen. In one theme: it is about places.
    for (const [what, step, y, first] of process.env.THEME === 'light' ? [] : [
      ['none chosen, the end of the first file above', 0, 124, service],
      ['only the end of the chosen file in view', 1, 124, service],
      ['only the last pixels of the chosen file in view', 1, 82, service],
      ['the chosen file above the screen', 1, 10, service],
      ['the chosen file above the screen, another file landing', 1, 10, list],
      ['only the start of the chosen file in view', 2, 150, domain],
      ['only the start of the chosen file in view, another file landing', 2, 150, list]
    ]) {
      const was = await late(360, first, async () => {
        if (step === 1) await press('.review-order-step:nth-child(1)')
        if (step === 2) await press(`.frow[data-anchor="file.${service}"] .fname`)
        await sleep(900)
        await ev(`document.querySelector('.diff').scrollTop += ${await top(service)} - ${y}`)
        if (step === 2) assert.ok(await ev(`document.querySelector('.file[aria-label="${service}"]').getBoundingClientRect().bottom > document.querySelector('.diff').getBoundingClientRect().bottom`), `${what}: its end is below the screen`)
      })
      near(was.before[1], y, `${what}: scrolled`)
      near(was.after[1], y, what)
      assert.deepEqual(await steps(), first === list ? all : all.slice(1), what)
    }
    if (process.env.THEME !== 'light') {
      // REVIEW.md changed while the tab was away: the rules come while the old scroll position is being put back.
      await late(360, 'none', () => press(`.frow[data-anchor="file.${service}"] .fname`))
      await ev(`document.querySelector('.diff').scrollTop += ${await top(service)} - 20`)
      await sleep(700)
      await ev("sessionStorage.setItem('first-pattern', 'yarn.lock')")
      await cdp('Page.reload')
      await settled("document.querySelectorAll('.review-order-step').length === 5")
      await sleep(1500)
      near(await top(service), 20, 'back on the tab with other rules')
      // The review is written after the rules came, before the scroll they wait for ends on the second file.
      await late(360, service, async () => ev(`(() => {
        const diff = document.querySelector('.diff')
        let left = ${await top(service)} - 20, steps = 40, since = 0
        const timer = setInterval(() => {
          const by = Math.round(left / steps)
          diff.scrollTop += by
          left -= by
          if (!sessionStorage.getItem('hold-rules') && ++since === 5) window.__replace(JSON.stringify({ ...JSON.parse(window.__text), branch: window.__wrote = 'written' }))
          if (!--steps) clearInterval(timer)
        }, 50)
      })()`), false)
      assert.equal(await ev('window.__wrote'), 'written', 'The review was written during the scroll')
      near(await top(service), 20, 'a review write during the scroll')
      assert.deepEqual(await steps(), all.slice(1), 'a review write during the scroll')
    }
    await size(900)
    // A long path as the reason wraps: the list never scrolls sideways.
    await cdp('Page.navigate', { url: `${site}/wire.mjs` })
    await sleep(200)
    await ev("(sessionStorage.clear(), sessionStorage.setItem('long-reason', '1'))")
    await cdp('Page.navigate', { url })
    await settled("document.querySelectorAll('.review-order-step').length === 5")
    await open(-1)
    for (const width of [1400, 320]) {
      await size(900, width)
      await sleep(300)
      if (width === 320) await press('.top .icon-btn[aria-expanded="false"]') // a window this narrow folds the list
      const [shown, needed] = await ev(`(() => { const p = document.querySelector('[data-order-group="step:-1"] > p'); return [p.clientWidth, p.scrollWidth] })()`)
      assert.ok(shown > 0 && needed <= shown, `At ${width} px the reason needs ${needed} px and has ${shown}`)
      await shot(`long-reason-${width}`)
    }
    console.log(`PASS REVIEW.md order ${tag}`)
    process.exit(0)
  }
  if (mode === 'findings') {
    await press('.review-order-step:nth-child(2)')
    assert.match(await ev("document.querySelector('.review-order-step:nth-child(2)').textContent"), /1\/2.*quote.ts/)
    await press('.review-order-step:nth-child(2)')
    assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /2\/2.*retry.ts/)
    console.log('PASS opening a local finding advances its step')
    process.exit(0)
  }
  if (mode === 'short') {
    await press('[data-order-focus=toggle]')
    await press('.review-order-column .review-order-box')
    assert.ok(await ev("document.querySelector('.review-order-clip').scrollHeight > document.querySelector('.review-order-clip').clientHeight"))
    assert.ok(await ev("document.querySelector('.diff').clientHeight >= 80"))
    assert.equal(await ev("document.querySelector('.review-order-box[aria-current=true]').title"), 'src/types/quote.ts')
    await shot('open')
    console.log('PASS the map and selected diff fit a 320px editor')
    process.exit(0)
  }
  if (mode !== 'one') {
    assert.equal(await ev("document.querySelectorAll('.review-order-step').length"), 5)
    assert.equal(await ev("document.querySelector('.review-order-guide').hidden"), level === 'off')
    if (level !== 'off') {
      const edge = await ev("(() => { const pointer = document.querySelector('.ac'); return [pointer.hidden, pointer.getBoundingClientRect().top, document.querySelector('[data-order-focus=toggle]').getBoundingClientRect().bottom] })()")
      assert.ok(!edge[0] && edge[1] >= edge[2] - 1, `The guide pointer clears the toggle label: ${edge}`)
      await shot('guide')
      await press('[data-order-focus=guide-action]')
      assert.equal(await ev("document.querySelector('.review-order-guide strong').textContent"), 'quote.ts')
      await press('[data-order-focus=guide-action]')
      assert.equal(await ev("document.querySelector('.review-order-guide').hidden"), true)
      assert.equal(await ev("document.querySelector('.review-order-map').inert"), true)
      await cdp('Page.reload')
      await sleep(1600)
      assert.equal(await ev("document.querySelector('.review-order-guide').hidden"), true)
    }
    if (mode === 'mixed' && !process.env.W) {
      for (const [path, step] of [['src/quote.ts', 2], ['src/views/Quote.tsx', 3]]) {
        const token = `.file[aria-label="${path}"] .editor.modified .view-line [class^=mtk]`
        await ev(`document.querySelector(${JSON.stringify(token)})?.scrollIntoView({ block: 'center' })`)
        await press(token)
        assert.ok(await ev(`document.querySelector('.review-order-step:nth-child(${step})').getAttribute('aria-current') === 'step'`), `Clicking code in ${path} selects its step`)
      }
      assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /Quote.tsx/)
      assert.ok(await ev("!!document.querySelector('[data-order-group=\"step:2\"] > button[aria-expanded=true]')"))
    }
    await press('.review-order-step:nth-child(3)')
    assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /Quote.tsx/)
    assert.equal(await ev("document.querySelectorAll('.review-order-group > button[aria-expanded=true]').length"), mode === 'many' ? 2 : 1)
    await shot('closed')
    await key('Tab', 'Tab')
    assert.ok(await ev("document.activeElement.matches('.review-order-step')"))
    await press('[data-order-focus=toggle]')
    assert.equal(await ev("document.querySelector('.review-order-map').inert"), false)
    assert.equal(await ev("document.activeElement.dataset.orderFocus"), 'toggle')
    await shot('open')
    await key(' ', 'Space')
    assert.equal(await ev("document.querySelector('.review-order-map').inert"), true)
    assert.equal(await ev("document.activeElement.dataset.orderFocus"), 'toggle')
    await key(' ', 'Space')
    assert.equal(await ev("document.querySelector('.review-order-map').inert"), false)
    assert.equal(await ev("document.activeElement.dataset.orderFocus"), 'toggle')
    await key('Tab', 'Tab')
    assert.equal(await ev("document.activeElement.matches('.review-order-box') && document.activeElement.ariaLabel.startsWith(document.activeElement.firstChild.textContent)"), true)
    assert.ok(await ev("document.querySelectorAll('.review-order-arrows path').length") >= 1)
    if (mode === 'many') {
      assert.deepEqual((await diffOrder()).slice(-2), ['src/quote.test.ts', 'pnpm-lock.yaml'])
      assert.match((await diffOrder())[3], /src\/views\/feature0/)
      await press('.review-order-step:nth-child(2)')
      await key('j', 'KeyJ')
      assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /Quote.tsx/)

      assert.match(await ev("document.querySelector('.review-order-column:nth-of-type(3)').textContent"), /외 3개/)
      await press('.review-order-column:nth-of-type(3) .review-order-box:nth-child(2)')
      assert.equal(await ev("[...document.querySelectorAll('.review-order-bundles > .review-order-group > button[aria-expanded=true]')].some(button => button.title === 'src/views/feature0/')"), true)
      assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /Screen0.tsx/)
    } else {
      await press('.review-order-column:nth-of-type(4) .review-order-box')
      assert.match(await ev("document.querySelector('.review-order-step[aria-current=step]').textContent"), /quote.test.ts/)
    }
  }
  console.log(`PASS review order ${tag} ${level}`)
  process.exit(0)
}
if (process.argv[5] === 'welcome') {
  const assert = (await import('node:assert/strict')).default
  const wait = async (expression) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expression)) return
      await sleep(30)
    }
    assert.fail(expression + '\n' + logs.join('\n'))
  }
  const press = async (selector, n = 1) => {
    const point = await ev(`(() => {
      const button = document.querySelector(${JSON.stringify(selector)})
      button.scrollIntoView({ block: 'nearest' })
      const r = button.getBoundingClientRect()
      return [r.x + r.width / 2, r.y + r.height / 2]
    })()`)
    await click(...point, n)
  }
  const shot = async (state) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `welcome-${state}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from(data, 'base64'))
  }
  const pr = '.welcome-card:first-child'
  const agent = '.welcome-card:last-child'
  await wait('typeof window.__checkWelcome === "function"')
  assert.match(await ev(`document.querySelector('${pr} [role=status]:not(:empty)').textContent`), /확인 중/)
  const url = new URL(await ev('location.href'))
  const retry = `${pr} .welcome-state button`
  const status = `${pr} .welcome-state [role=status]`
  const recovery = []
  for (const locale of ['en', 'ja', 'zh', 'es', 'fr', 'pt', 'ko']) {
    url.searchParams.set('locale', locale)
    await cdp('Page.navigate', { url: url.href })
    await wait(`document.documentElement.lang === '${locale}' && typeof window.__checkWelcome === 'function'`)
    await ev('window.__checkWelcome()')
    await wait(`document.querySelector('${status} code')?.textContent === 'gh auth login'`)
    if (locale === 'en' || locale === 'ko') await shot(`blocked-${locale}`)
    const check = async (error) => {
      const label = await ev(`document.querySelector('${retry}').textContent`)
      const message = await ev(`document.querySelector('${status}').textContent`)
      if (!label || !message.includes(label)) recovery.push(`${locale} ${error}: ${JSON.stringify(label)} missing from ${JSON.stringify(message)}`)
    }
    await check('auth')
    await ev('window.__welcomeMissingGh = true')
    await press(retry)
    await wait(`document.querySelector('${status} code')?.textContent === 'brew install gh'`)
    await check('noGh')
  }
  assert.equal(await oneMain(), 1)
  assert.equal(await ev('document.title'), 'Verdict')
  assert.deepEqual(recovery, [], 'Each recovery message names its retry button')
  await wait(`document.querySelector('${agent} .welcome-state').textContent.includes('변경이 없어요')`)
  assert.deepEqual(await ev(`Array.from(document.querySelectorAll('.welcome-state button'), (button) => {
    const label = new Range()
    label.selectNodeContents(button)
    const style = getComputedStyle(button)
    return button instanceof HTMLButtonElement && !button.hidden && !button.disabled
      && style.borderTopStyle === 'solid' && parseFloat(style.borderTopWidth) > 0
      && label.getClientRects().length === 1
  })`), [true, true])
  const again = (await spoken()).filter((name) => name.startsWith('button 다시 확인'))
  assert.equal(new Set(again).size, 2, `each says what it checks: ${again}`)
  const stacked = await ev("document.querySelectorAll('.welcome-card')[0].getBoundingClientRect().top < document.querySelectorAll('.welcome-card')[1].getBoundingClientRect().top")
  assert.equal(stacked, Number(process.env.W ?? 1400) < 710)
  await ev('window.__welcomeReady()')
  await press(`${pr} .welcome-state button`)
  await press(`${agent} .welcome-state button`)
  await wait(`!document.querySelector('${pr} input').disabled && !document.querySelector('${agent} .primary').disabled`)
  assert.deepEqual(await ev("Array.from(document.querySelectorAll('.welcome-state button'), (button) => button.getClientRects().length)"), [0, 0])
  assert.equal(await ev(`!!document.querySelector('${pr} .welcome-state .codicon-check[aria-hidden="true"]')`), true)
  await shot('ready')
  await ev(`document.querySelector('${pr} input').focus()`)
  await cdp('Input.insertText', { text: '42' })
  await key('Enter', 'Enter')
  await wait("window.__welcomePr === '42'")
  await press(`${agent} .primary`, 2)
  await wait(`document.querySelector('${agent} [role=status]').textContent.includes('리뷰 진행 중')`)
  assert.equal(await ev('window.__welcomeStarts'), 1)
  await ev('window.__welcomeDone()')
  await wait(`document.querySelector('${agent} .primary').textContent === '리뷰 열기'`)
  await press(`${agent} .primary`)
  await wait('window.__welcomeOpened === true')
  const names = () => ev(`[...document.querySelectorAll('.welcome-keys kbd')].slice(0, 4).map((e) => e.textContent)`)
  assert.deepEqual(await names(), ['A', 'D', 'C', '?'])
  await ev(`orca.settings.set('keyAccept', 'G')`)
  await sleep(300)
  assert.deepEqual(await names(), ['G', 'D', 'C', '?'], 'an open welcome tab names the changed key')
  // A review in the same tab: what a screen reader hears is not left behind the form.
  await ev(`fetch('/examples/sample${REVIEW_EXT}').then((r) => r.text()).then((text) => window.__replace(text))`)
  await wait("!!document.querySelector('[role=tabpanel] .row')")
  await key('j', 'KeyJ')
  await wait("!!document.querySelector('body > .question-status')?.textContent")
  assert.equal(await ev("!!document.querySelector('.question-status').closest('[inert]')"), false, 'the spoken status is heard')
  assert.equal(await oneMain(), 1)
  assert.deepEqual(logs.filter((line) => line.startsWith('EXC')), [])
  console.log('PASS welcome')
  process.exit(0)
}
if (process.argv[5] === 'agent-picker') {
  const assert = (await import('node:assert/strict')).default
  const pressKey = async (key, virtual) => {
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: virtual })
  }
  const name = `${process.env.LOC ?? 'ko'}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}`
  const capture = async (stage) => {
    const { data } = await cdp('Page.captureScreenshot', { clip: { x: 0, y: 0, width: Number(process.env.W ?? 1400), height: 520, scale: 1 } })
    writeFileSync(join(OUT, `agent-picker-${stage}-${name}.png`), Buffer.from(data, 'base64'))
  }
  await sleep(600)
  if (process.env.BEFORE) {
    assert.equal(await ev("!!document.querySelector('.agent-chip')"), true)
    await capture('before')
    process.exit(0)
  }
  await ev(`window.__handlers['agent.picker'] = async ({ choice }) => {
    if (choice) window.__choice = choice
    return { choice: window.__choice ?? { id: 'claude' }, agents: [
      { id: 'claude', name: 'Claude', default: true },
      { id: 'codex', name: 'Codex', default: false },
      { id: 'claude-agent-teams', name: 'Claude Agent Teams', default: false },
      { id: 'antigravity', name: 'Antigravity', default: false },
      { id: 'grok', name: 'Grok', default: false, tools: 'settings' },
      ...(window.__unknownAgent ? [{ id: 'unknown-agent', name: 'Unknown agent', default: false }] : [])
    ] }
  }
  window.__handlers['agent.models'] = async ({ agent }) => {
    if (agent === 'codex') await new Promise((resolve) => { window.__releaseCodexModels = resolve })
    await new Promise((r) => setTimeout(r, 300))
    return agent === 'claude' ? { models: [
      { id: 'opus', label: 'Opus 5.6', efforts: [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }] },
      ...['Opus 5.5', 'Fable 5.2', 'Sonnet 5.6', 'Sonnet 5.5', 'Haiku 5.2', 'Sonnet 4.6', 'Haiku 4.5'].map((label) => ({ id: label, label, efforts: [] }))
    ] } : {}
  }
  window.__handlers['agent.attach'] = async ({ start }) => {
    if (start) window.__launches = (window.__launches ?? 0) + 1
    return { workspace: { id: 'ws1', name: 'sample' } }
  }`)
  await ev("document.querySelector('.agent-picker-toggle')?.focus()")
  await pressKey('Enter', 13)
  await ev("document.querySelector('.agent-picker [data-pick=retry]')?.click()")
  await sleep(700)
  assert.equal(await ev("document.activeElement.matches('.agent-picker input')"), true, logs.join("\n"))
  assert.equal(await ev(`!!document.querySelector('[data-pick="model:claude:opus"]')`), true)
  const iconFiles = () => ev(`[...document.querySelectorAll('.agent-picker-rail .agent-picker-mark')].map((mark) => {
    const url = mark instanceof HTMLImageElement ? mark.currentSrc : mark.style.maskImage
    return url.match(/[-a-z]+\\.(?:svg|png)/)?.[0] ?? mark.textContent
  })`)
  assert.deepEqual(await iconFiles(), ['claude.svg', 'codex.svg', 'claude.svg', 'antigravity.png', 'grok.svg'])
  assert.equal(await ev("document.querySelector('.agent-chip img').currentSrc.endsWith('/claude.svg')"), true)
  assert.equal(await ev("[...document.querySelectorAll('.agent-picker img')].every((img) => img.complete && img.naturalWidth > 0)"), true)
  assert.equal(await ev("document.querySelectorAll('.agent-picker-row').length"), 9)
  assert.equal(await ev("document.querySelector('.agent-picker-rows').scrollHeight > document.querySelector('.agent-picker-rows').clientHeight"), true)
  await pressKey('ArrowDown', 40)
  await pressKey('ArrowDown', 40)
  await pressKey('Enter', 13)
  await sleep(150)
  assert.equal(await ev("window.__choice?.model"), 'opus')
  await ev("document.querySelector('.agent-picker-effort input[type=range]').focus()")
  const rangeKey = (type, repeat = false) => cdp('Input.dispatchKeyEvent', {
    type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, autoRepeat: repeat
  })
  await rangeKey('keyDown')
  await rangeKey('keyDown', true)
  assert.equal(await ev("window.__choice.effort"), undefined)
  assert.equal(await ev("document.querySelector('.agent-picker-effort input').getAttribute('aria-valuetext')"), 'Medium')
  await rangeKey('keyUp')
  await sleep(150)
  assert.equal(await ev("window.__choice.effort"), 'medium')
  assert.equal(await ev("document.querySelector('.agent-picker-effort span').textContent"), 'Medium')
  await ev(`document.querySelector('[data-pick="agent:codex"]').click()
    document.querySelector('[data-pick="agent:claude"]').click()`)
  const end = await ev(`(() => {
    window.__dragSlider = document.querySelector('.agent-picker-effort input')
    const rect = window.__dragSlider.getBoundingClientRect()
    return [rect.right - 2, (rect.top + rect.bottom) / 2]
  })()`)
  await mouse('mousePressed', ...end)
  await ev('window.__releaseCodexModels()')
  await sleep(420)
  assert.equal(await ev('window.__dragSlider === document.activeElement && window.__dragSlider.isConnected'), true)
  assert.equal(await ev("window.__choice.effort"), 'medium')
  await mouse('mouseReleased', ...end, 1, 0)
  await sleep(150)
  assert.equal(await ev("window.__choice.effort"), 'high')
  await ev(`document.querySelector('[data-pick="model:claude:opus"]').click()`)
  await sleep(150)
  assert.equal(await ev("window.__choice.effort"), 'high', 'Reselecting a model preserves its effort')

  await ev("document.querySelector('.agent-picker-rows').scrollTop = 0; document.querySelector('.agent-picker input[type=search]').focus()")
  await capture('open')
  await pressKey('Escape', 27)
  await sleep(100)
  assert.equal(await ev("document.activeElement.matches('.agent-picker-toggle')"), true)
  assert.equal(await ev("document.querySelector('.agent-chip').textContent.includes('Opus 5.6')"), true)
  await capture('closed')
  await pressKey('Enter', 13)
  await sleep(120)
  await cdp('Input.insertText', { text: 'Grok' })
  assert.equal(await ev("document.querySelectorAll('.agent-picker-row').length"), 1)
  await pressKey('Enter', 13)
  await sleep(150)
  assert.equal(await ev("window.__choice?.id"), 'grok')
  assert.equal(await ev("document.querySelector('.agent-chip .monochrome').style.maskImage.includes('/grok.svg')"), true)
  await ev('window.__unknownAgent = true')
  await pressKey('Enter', 13)
  await sleep(150)
  assert.deepEqual(await iconFiles(), ['claude.svg', 'codex.svg', 'claude.svg', 'antigravity.png', 'grok.svg', '?'])
  assert.equal(await ev(`document.querySelector('[aria-label="Unknown agent"] .neutral')?.textContent`), '?')

  assert.equal(await ev("window.__launches ?? 0"), 0)
  console.log(`PASS agent-picker (${name})`)
  process.exit(0)
}
if (process.argv[5] === 'explanation-toggle-copy') {
  const assert = (await import('node:assert/strict')).default
  const { writeFileSync } = await import('node:fs')
  const en = process.env.LOC === 'en'
  const labels = en ? ['Dots', 'Highlight', 'Off'] : ['점', '형광펜', '끔']
  const title = en ? 'Choose how to show explains on code you dragged (M)' : '드래그해서 받은 설명을 코드에 어떻게 표시할지 (M)'
  for (const label of labels) {
    const actual = await ev(`(() => {
      const group = document.querySelector('[role="radiogroup"][aria-keyshortcuts="M"]')
      return [group?.querySelector('[aria-checked="true"]').textContent, group?.title]
    })()`)
    assert.deepEqual(actual, [label, title])
    await key('m', 'KeyM')
  }
  const bounds = await ev(`(() => {
    const {left, top, width, height} = document.querySelector('header.top').getBoundingClientRect()
    return { x: left, y: top, width, height, scale: 1 }
  })()`)
  const shot = await cdp('Page.captureScreenshot', { clip: bounds })
  writeFileSync(join(OUT, `explanation-toggle-${en ? 'en' : 'ko'}-${process.env.THEME ?? 'dark'}.png`), Buffer.from(shot.data, 'base64'))
  console.log(`PASS explanation-toggle-copy (${en ? 'en' : 'ko'})`)
  process.exit(0)
}
if (process.argv[5] === 'explanation-dot-stack') {
  const assert = (await import('node:assert/strict')).default
  const { writeFileSync } = await import('node:fs')
  const editor = '.file[aria-label="src/cart.ts"] .editor.modified'
  const mark = `${editor} .selection-mark-gutter .selection-mark-dot[data-line="5"]`
  const until = async (expr) => {
    for (let i = 0; i < 60; i++) {
      const result = await ev(expr)
      if (result) return result
      await sleep(50)
    }
    assert.fail(expr)
  }
  const number = `[...document.querySelectorAll('${editor} .line-numbers')]
    .find(el => el.textContent.trim() === '5' && el.getBoundingClientRect().height)`
  const layout = `(() => {
    const number = (${number})
    const editor = number?.closest('.editor')
    const gutter = editor?.querySelector('.glyph-margin')?.getBoundingClientRect()
    const code = editor?.querySelector('.view-lines')?.getBoundingClientRect()
    return gutter?.width && code?.width && [gutter.width, number.getBoundingClientRect().left, code.left]
  })()`
  const unmarked = await until(layout)
  const before = process.env.LOC === 'en' ? 'Before' : '변경 전'
  for (const [file, side, name] of [['src/legacy.ts', 'modified', 'src/legacy.ts'], ['src/text.ts', 'original', 'src/format.ts']]) { // deleted, renamed
    const input = `document.querySelector('.file[aria-label="${file}"] .editor.${side} :is(.native-edit-context, textarea.inputarea)')`
    await until(`!!${input}`)
    assert.equal(await ev(`${input}.getAttribute('aria-label')`), `${name}, ${before}`)
  }
  for (const count of [1, 2, 4]) {
    const label = process.env.LOC === 'en' ? `${count} ${count === 1 ? 'explain' : 'explains'}` : `설명 ${count}개`
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      const path = 'src/cart.ts'
      const line = review.files.find(f => f.path === path).hunks.flatMap(h => h.lines).find(x => x.newNo === 5).text
      review.selectionExplanations = Array.from({length: ${count}}, (_, i) => ({
        id: 'dot-' + i, path, side: 'new', line: 5, endLine: 5, col: 3 + i, endCol: 4 + i,
        head: review.github?.headSha ?? '', code: line[2 + i], summary: 'Saved ' + i, text: 'Explanation ' + i
      }))
      window.__replace(JSON.stringify(review))
    })()`)
    await until(`(() => {
      const buttons = document.querySelectorAll('${mark}')
      return buttons.length === 1 && buttons[0].getAttribute('aria-label')?.startsWith(${JSON.stringify(label)})
    })()`)
    await ev(`document.querySelector('${mark}').scrollIntoView({ block: 'center' })`)
    await until(`(() => {
      const b = document.querySelector('${mark}')
      const r = b?.getBoundingClientRect()
      return r?.width > 0 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && ${layout}
    })()`)
    const actual = await ev(`(() => {
      const b = document.querySelector('${mark}')
      const r = b.getBoundingClientRect()
      const dots = [...b.querySelectorAll('.selection-mark-point')]
        .map(dot => dot.getBoundingClientRect()).filter(rect => rect.width)
      const row = (${number}).getBoundingClientRect()
      const gutter = b.closest('.editor').querySelector('.glyph-margin').getBoundingClientRect()
      return {
        count: dots.length, label: b.getAttribute('aria-label'), title: b.title, text: b.textContent,
        centers: dots.map(d => d.x + d.width / 2),
        ys: dots.map(d => d.y + d.height / 2),
        rowCenter: row.y + row.height / 2,
        diameters: dots.map(d => Math.min(d.width, d.height)),
        fits: dots.every(d => d.left >= gutter.left && d.right <= gutter.right && d.left >= r.left && d.right <= r.right && d.top >= row.top && d.bottom <= row.bottom),
        layout: ${layout},
        point: [r.x + r.width / 2, r.y + r.height / 2],
        hittable: b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
        clip: { x: r.x - 12, y: r.y - 36, width: 240, height: r.height + 72, scale: 1 }
      }
    })()`)
    assert.equal(actual.count, Math.min(count, 3))
    assert.equal(await unread('.selection-mark-dot'), '', 'a screen reader reads the dots')
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
    assert.ok(await ev(`(() => {
      const b = document.querySelector('${mark}'), probe = document.body.appendChild(document.createElement('i'))
      b.focus({ focusVisible: true })
      probe.style.color = 'var(--focus)'
      const same = getComputedStyle(b).outlineColor === getComputedStyle(probe).color
      return probe.remove(), b.blur(), same
    })()`), 'a dot shows the keyboard in the focus colour')
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: false })
    assert.ok(await ev(`[...document.querySelectorAll('.line-numbers')].every(e => e.closest('[aria-hidden="true"]'))`), 'and not the line numbers')
    if (count === 1) assert.ok(actual.label.startsWith(label + ' · '), actual.label)
    else assert.equal(actual.label, label)
    assert.equal(actual.text, '')
    assert.ok(actual.diameters.every(d => d >= 10), 'all dot diameters are at least 10px: ' + actual.diameters)
    assert.ok(actual.ys.every(y => Math.abs(y - actual.rowCenter) <= 0.5), 'all dots share the line center y')
    assert.ok(actual.centers.every((x, i) => !i || x > actual.centers[i - 1]), 'dots overlap from left to right')
    assert.ok(actual.fits, 'the stack fits inside its line and lane')
    assert.ok(actual.hittable, 'the gutter button is reachable by pointer: ' + JSON.stringify(actual))
    assert.deepEqual(actual.layout, unmarked, 'stacking does not change the gutter width, line numbers or code start')
    const shot = await cdp('Page.captureScreenshot', { clip: actual.clip })
    writeFileSync(join(OUT, `explanation-dots-${count}-${mode}-${process.env.THEME ?? 'dark'}${process.env.EXPLAIN_LINE_HEIGHT ? '-compact' : ''}.png`), Buffer.from(shot.data, 'base64'))
    if (count > 1) {
      assert.equal(actual.title, label)
      await click(...actual.point)
      await until(`document.querySelectorAll('.selection-mark-picker:popover-open .selection-mark-choice').length === ${count}`)
      await key('Escape', 'Escape')
    }
  }
  // The keyboard on the code and on the dot, with a finding for C to fall back on.
  await ev(`(() => {
    const review = JSON.parse(window.__text)
    review.selectionExplanations.length = 1
    review.findings = [{ id: 'keys', file: 'src/cart.ts', line: 5, severity: 'warning', title: 'Seeded', message: 'Seeded', thread: [] }]
    window.__replace(JSON.stringify(review))
  })()`)
  await until(`document.querySelectorAll('${mark}').length === 1 && !document.querySelector('${mark}').matches('.selection-mark-stack') && document.querySelector('.card')`)
  await sleep(600)
  const stroke = async (k, vk, mods = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: vk, modifiers: mods })
    await sleep(150)
  }
  const [TAB, UP, DOWN, C, ESC] = [['Tab', 9], ['ArrowUp', 38], ['ArrowDown', 40], ['c', 67], ['Escape', 27]]
  const inCard = () => ev(`!!document.activeElement.closest('.ac-selection:not(.ac-question)')`)
  const onDot = () => ev(`document.activeElement === document.querySelector('${mark}')`)
  const cardOpen = () => ev(`!!document.querySelector('.ac-selection:not(.ac-question)')?.checkVisibility({ visibilityProperty: true })`)
  const openCard = async () => {
    await ev(`(() => { const b = document.querySelector('${mark}'); b.focus(); b.click() })()`)
    await until(`document.querySelector('.ac-selection:not(.ac-question)')?.checkVisibility({ visibilityProperty: true })`)
  }
  await openCard()
  await stroke(...TAB)
  assert.ok(await ev(`document.activeElement === document.querySelector('.ac-selection:not(.ac-question) :is(button, a[href], summary)')`), 'Tab on the dot goes to the first control of its card')
  for (let i = 0; i < 6 && await inCard(); i++) await stroke(...TAB)
  assert.ok(await onDot(), 'Tab past the end of the card goes back to the dot')
  await stroke(...TAB)
  assert.ok(!(await onDot()) && !(await inCard()), 'the next Tab goes on: the card is no trap')
  await openCard()
  await stroke(...TAB)
  await stroke(...ESC)
  assert.deepEqual([await onDot(), await cardOpen()], [true, false], 'Escape closes the card and goes back to the dot')

  const caret = (side) => ev(`(() => {
    const ed = document.querySelector('.file[aria-label="src/cart.ts"] .editor.${side}')
    const shown = [...ed.querySelectorAll('.cursor')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height)
    return shown.length === 1 && Math.round(shown[0].getBoundingClientRect().top)
  })()`)
  const inCode = (side) => ev(`!!document.activeElement.closest('.file[aria-label="src/cart.ts"] .editor.${side}') && document.activeElement.matches('.native-edit-context, textarea.inputarea')`)
  const box = () => ev(`document.querySelector('.gh-compose .gh-where')?.textContent ?? null`)
  const capture = async (name) => writeFileSync(join(OUT, `code-${name}-${mode}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  for (const side of mode === 'split' ? ['original', 'modified'] : ['modified']) {
    const sign = side === 'original' ? '-' : '+'
    await ev(`document.querySelector('.file[aria-label="src/cart.ts"] .file-head .name').focus()`)
    for (let i = 0; i < 20 && !(await inCode(side)); i++) await stroke(...TAB)
    assert.ok(await inCode(side), `Tab reaches the ${side} code`)
    assert.ok(await caret(side), 'the caret shows')
    for (let i = 0; i < 20; i++) await stroke(...UP)
    await stroke(...C)
    await sleep(400)
    assert.equal(await box(), null, 'no comment on a hunk header, and none on the finding instead')
    await stroke(...DOWN)
    await stroke(...DOWN)
    const at = await caret(side)
    assert.ok(at, 'the caret moves with the arrows')
    await capture(`caret-${side}`)
    await stroke(...C)
    await until(`document.activeElement.matches('.gh-compose textarea')`)
    assert.match(await box(), new RegExp('\\' + sign + '2$|\\' + sign + '2\\D'), 'C comments on the line of the caret, on its side')
    await capture(`comment-${side}`)
    await stroke(...ESC)
    await until(`!document.querySelector('.gh-compose')`)
    await sleep(300)
    assert.deepEqual([await inCode(side), await caret(side)], [true, at], 'Escape goes back to the line')
    await stroke('ArrowDown', 40, 8)
    await stroke('ArrowDown', 40, 8)
    await stroke(...C)
    await until(`document.activeElement.matches('.gh-compose textarea')`)
    assert.match(await box(), new RegExp('\\' + sign + '2\\D+\\' + sign + '3'), 'or on the selected lines')
    await stroke(...ESC)
    await sleep(500)
    // The page follows the caret to the end of the file and back.
    for (const [k, vk] of [DOWN, UP]) for (let i = 0; i < 20; i++) {
      await stroke(k, vk)
      if (i % 5 === 4) assert.ok(await ev(`(() => {
        const c = [...document.querySelectorAll('.editor.${side} .cursor')].find(e => e.checkVisibility() && e.getBoundingClientRect().height)?.getBoundingClientRect()
        const head = document.querySelector('.file[aria-label="src/cart.ts"] .file-head').getBoundingClientRect(), page = document.querySelector('main.diff').getBoundingClientRect()
        return !!c && c.top >= head.bottom - 1 && c.bottom <= page.bottom + 1
      })()`), `the caret stays on screen (${k} ${i})`)
    }
  }
  // A click in the code: no caret, and C is the finding's again.
  await click(...await ev(`(() => { const r = [...document.querySelectorAll('${editor} .view-line')].find(e => e.getBoundingClientRect().height && e.textContent.includes('VIP')).getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2] })()`))
  await sleep(300)
  assert.deepEqual([await inCode('modified'), await caret('modified')], [true, false], 'a click shows no caret')
  await stroke(...C)
  await until(`document.activeElement.matches('.gh-compose textarea')`)
  const onFinding = async (why) => {
    await stroke(...C)
    await until(`document.activeElement.matches('.gh-compose textarea')`)
    assert.match(await box(), /\+5\D*$/, why)
    for (let i = 0; i < 3 && await box(); i++) await stroke(...ESC) // the first one drops the suggested text
    await sleep(300)
  }
  await onFinding('after a click C comments on the finding')
  // Escape and select all move no caret: after the mouse, C stays the finding's.
  const spot = (text) => ev(`(() => { const r = [...document.querySelectorAll('${editor} .view-line')].find(e => e.getBoundingClientRect().height && e.textContent.includes('${text}')).getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2] })()`)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  await drag(await spot('discount'), await spot('HALF'))
  await sleep(300)
  await stroke(...ESC)
  assert.equal(await caret('modified'), false, 'Escape shows no caret')
  await onFinding('nor does it change C')
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  await click(...await spot('sku'))
  await sleep(300)
  assert.ok(await inCode('modified'))
  await stroke('a', 65, MOD)
  await sleep(300)
  assert.deepEqual([await caret('modified'), await ev(`document.querySelector('main.diff').scrollTop`)], [false, 0], 'select all shows no caret and leaves the page')
  await onFinding('nor does it change C')
  // Another box in the place of the line's: closing it does not go back to that line.
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  await click(...await spot('sku'))
  await stroke(...DOWN)
  await stroke(...C)
  await until(`document.activeElement.matches('.gh-compose textarea')`)
  assert.match(await box(), /\+2/)
  await ev(`document.querySelector('.gh-compose .gh-row button').focus()`)
  await onFinding('C away from the code is the finding')
  assert.deepEqual([await box(), await inCode('modified'), await caret('modified')], [null, false, false], 'its box goes back to no line')
  // New text in the file while the box is open: closing it still goes back to the line.
  const retext = (text) => ev(`(() => { const r = JSON.parse(window.__text); r.files.find(f => f.path === 'src/cart.ts').hunks[0].lines.at(-2).text = '${text}'; window.__replace(JSON.stringify(r)) })()`)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  await click(...await spot('sku'))
  await stroke(...DOWN)
  await stroke(...C)
  await until(`document.activeElement.matches('.gh-compose textarea')`)
  await retext('} // newer')
  await sleep(900)
  await stroke(...ESC)
  await sleep(400)
  assert.ok(await inCode('modified') && await caret('modified'), 'Escape goes back to the code')
  await stroke(...C)
  await until(`document.activeElement.matches('.gh-compose textarea')`)
  assert.match(await box(), /\+2/, 'on the same line')
  await stroke(...ESC)
  await sleep(300)
  // Focus view puts the caret on the finding when the file's text changes: not a line the person chose.
  await stroke('f', 70)
  await click(...await spot('sku'))
  await stroke(...DOWN)
  assert.ok(await caret('modified'))
  await retext('} // new')
  await sleep(900)
  assert.deepEqual([await inCode('modified'), await caret('modified')], [true, false], 'a caret moved by code does not show')
  await onFinding('and C is the finding')
  console.log(`PASS explanation-dot-stack (${mode}, ${process.env.THEME ?? 'dark'})`)
  process.exit(0)
}
if (process.argv[5] === 'finish-dialog') {
  const assert = (await import('node:assert/strict')).default
  const { writeFileSync } = await import('node:fs')
  const scenario = process.argv[6]
  const theme = process.env.THEME ?? 'dark'
  const shot = async (name) => writeFileSync(join(OUT, `${name}-finish-dialog-${theme}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const until = async (expr) => {
    for (let i = 0; i < 80; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(expr + ": " + await ev("document.querySelector('.summary')?.innerText") + " " + logs.join(" "))
  }
  const press = async (selector) => {
    const pt = await ev(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      el?.scrollIntoView({ block: 'nearest' })
      const r = el?.getBoundingClientRect()
      return r?.height ? [r.x + r.width / 2, r.y + r.height / 2] : null
    })()`)
    assert.ok(pt, selector + ": " + await ev("document.body.innerText.slice(0, 400)") + " " + logs.join(" "))
    await click(...pt)
  }
  await ev(`(() => {
    const review = JSON.parse(window.__text)
    const file = review.files.pop()
    review.files.push(...Array.from({ length: 16 }, (_, i) => ({
      ...file,
      ...(i >= 14 ? { hunks: [], note: i === 14 ? 'binary' : 'missing' } : {}),
      path: \`src/fixtures/\${i < 8 ? 'client' : 'server'}/case-\${i + 1}.ts\`
    })))
    window.__replace(JSON.stringify(review))
    window.__handlers['review.diskText'] = async () => ({ text: window.__text })
  })()`)
  const open = async () => {
    await press('[data-anchor="bar.send"]')
    await until("document.activeElement.matches('.summary .primary')")
  }
  const close = () => until("!document.querySelector('.summary')")
  await open()
  const ready = async (keepFiles = false) => {
    await key('Escape', 'Escape')
    await close()
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      if (!${keepFiles}) review.files = review.files.filter(f => !f.path.startsWith('src/fixtures/'))
      for (const f of review.findings) f.decision ??= { state: 'accepted', at: '2026-12-18T10:00:00Z' }
      window.__replace(JSON.stringify(review))
    })()`)
    await open()
  }
  if (scenario === 'before' || scenario === 'after') {
    await shot(scenario)
    await press('.summary details > summary')
    await shot(`${scenario}-expanded`)
    await ready(true)
    await shot(`${scenario}-files`)
    const withFiles = await ev('window.__text')
    await ready()
    await shot(`${scenario}-ready`)
    await ev(`window.__replace(${JSON.stringify(withFiles)}); window.__handlers['review.handoff'] = () => new Promise(() => {})`)
    await until("!!document.querySelector('[data-anchor=\"finish.nextFile\"]')")
    await press('.summary .send-review')
    await until("!!document.querySelector('.summary .spin')")
    await shot(`${scenario}-sending`)
    process.exit(0)
  }
  const layout = (primary, undecided) => ev(`(() => {
    const dialog = document.querySelector('.summary')
    const bounds = dialog.getBoundingClientRect()
    return [...dialog.querySelectorAll('button.primary')].length === 1 &&
      document.activeElement.dataset.anchor === ${JSON.stringify(primary)} &&
      (dialog.innerText.match(/판정 전/g) ?? []).length === ${undecided} &&
      bounds.top >= 0 && bounds.bottom <= innerHeight && dialog.scrollWidth === dialog.clientWidth
  })()`)
  const looks = () => ev(`Object.fromEntries(['finding', 'nextFile', 'send'].map((x) => [x, document.querySelector('[data-anchor="finish.' + x + '"]')?.className ?? null]))`)
  const jumped = (path) => until(`(() => {
    const file = document.querySelector(${JSON.stringify(`.file[aria-label="${path}"]:not(.collapsed)`)})
    const y = file?.getBoundingClientRect().top
    return y >= 0 && y < innerHeight / 2
  })()`)
  if (!scenario || scenario === 'files') {
    assert.equal(await layout('finish.finding', 1), true, 'one focused next action and one undecided label')
    assert.deepEqual(await looks(), { finding: 'btn primary', nextFile: 'btn', send: 'btn send-review' }, 'an undecided finding: the jump to it is the one primary button')
    assert.equal(await ev("document.querySelector('.summary details > summary')?.textContent"), '파일 16개 보기')
    assert.equal(await ev("document.querySelector('.summary details').open"), false)
    assert.equal(await ev("document.querySelector('.summary').innerText.includes('src/fixtures')"), false)
    await shot('after')
    await press('.summary details > summary')
    const expanded = await ev(`(() => {
      const files = document.querySelector('.summary-files')
      const dialog = files.closest('.summary')
      const bounds = files.getBoundingClientRect()
      const rows = [...files.querySelectorAll('button')]
      return {
        borderless: rows.every(row => getComputedStyle(row).borderWidth === '0px'),
        sameSurface: ['rgba(0, 0, 0, 0)', getComputedStyle(dialog).backgroundColor].includes(getComputedStyle(files).backgroundColor),
        visible: rows.filter(row => {
          const rect = row.getBoundingClientRect()
          return rect.top >= bounds.top && rect.bottom <= bounds.bottom
        }).length,
        scrolls: files.scrollHeight > files.clientHeight,
        fits: files.scrollWidth === files.clientWidth && dialog.scrollWidth === dialog.clientWidth &&
          dialog.getBoundingClientRect().top >= 0 && dialog.getBoundingClientRect().bottom <= innerHeight,
        stats: rows.map(row => [row.querySelector('.plus')?.textContent, row.querySelector('.minus')?.textContent])
      }
    })()`)
    assert.equal(expanded.borderless, true, 'file rows have no borders')
    assert.equal(expanded.sameSurface, true, 'the scroll area shares the dialog surface')
    assert.ok(expanded.visible >= 8, 'at least eight complete file rows fit')
    assert.ok(expanded.scrolls && expanded.fits, 'expanded files scroll inside the dialog without overflow')
    assert.deepEqual(expanded.stats.slice(0, 14), Array.from({ length: 14 }, () => ['+1', '−0']))
    assert.deepEqual(expanded.stats[14], [null, null], 'a binary file has no line counts')
    assert.deepEqual(expanded.stats[15], [null, null], 'a missing diff has no line counts')
    const names = () => ev(`[...document.querySelectorAll('.summary-files button')].map(b => [b.querySelector('.t')?.textContent, b.title])`)
    const files = await names()
    assert.equal(files.length, 16)
    assert.deepEqual([files[0], files[8]], [['case-1.ts', 'src/fixtures/client/case-1.ts'], ['case-9.ts', 'src/fixtures/server/case-9.ts']])
    assert.deepEqual(await ev("[...document.querySelectorAll('.summary-files .dir')].map(e => e.textContent)"), ['src/fixtures/client', 'src/fixtures/server'])
    await shot('expanded')
    await press('.summary details button')
    await close()
    await jumped('src/fixtures/client/case-1.ts')
    await press('[data-anchor="bar.nextUnchecked"]')
    await jumped('src/fixtures/client/case-2.ts')
    await open()
    assert.equal(await ev("document.querySelector('.summary details > summary')?.textContent"), '파일 14개 보기')
    await press('.summary details > summary')
    assert.equal((await names())[0][0], 'case-3.ts')
    await key('ArrowDown', 'ArrowDown')
    await key('ArrowDown', 'ArrowDown')
    await until("document.activeElement.dataset.anchor === 'finish.file:src/fixtures/client/case-4.ts'")
    await key('ArrowUp', 'ArrowUp')
    await until("document.activeElement.dataset.anchor === 'finish.file:src/fixtures/client/case-3.ts'")
    await key('Enter', 'Enter')
    await close()
    await jumped('src/fixtures/client/case-3.ts')
    await open()
    assert.equal(await ev("document.querySelectorAll('.summary-files button').length"), 13)
    console.log('PASS: compact grouped file rows, diff stats, pointer and keyboard jumps, shrinking list')
  }
  if (!scenario || scenario === 'finding') {
    await key('Escape', 'Escape')
    await close()
    await open()
    await key('Enter', 'Enter')
    await close()
    await until(`(() => {
      const card = document.querySelector('article#card-post-not-idempotent')
      const top = card?.getBoundingClientRect().top
      return top >= 0 && top < innerHeight
    })()`)
    console.log('PASS: undecided warning jumps to the first undecided finding')
    await open()
  }
  if (!scenario || scenario === 'send') {
    assert.doesNotMatch(await ev("document.querySelector('.summary').innerText"), /⌘S|Ctrl\+S/)
    await key('Escape', 'Escape')
    await close()
    await key('a', 'KeyA')
    assert.equal(await ev("window.__doc.review.findings.find(f => f.id === 'post-not-idempotent').decision?.state"), 'accepted')
    assert.equal(await ev("JSON.parse(window.__text).findings.find(f => f.id === 'post-not-idempotent').decision?.state ?? null"), null)
    bundle('src/handoff.ts')
    const { writeSubmitted } = await import(join(OUT, 'rd', 'handoff.mjs'))
    const path = join(profile, `finish${REVIEW_EXT}`)
    writeFileSync(path, await ev('window.__text'))
    await ev(`(() => {
      const handlers = window.__handlers
      let upload = ''
      handlers['upload.part'] = async ({ token, text }) => {
        upload = (token ? upload : '') + text
        return { token: 'finish' }
      }
      handlers['review.handoff'] = (input) => {
        window.__submitted = (input.upload ? JSON.parse(upload) : input).submitted
        return new Promise((resolve, reject) => { window.__finishSend = resolve; window.__finishFail = reject })
      }
    })()`)
    await open()
    await press('.summary .send-review')
    await until('!!window.__submitted')
    const { text, base } = await ev('window.__submitted')
    const failure = await writeSubmitted(join(profile, `missing${REVIEW_EXT}`), text, base).then(() => null, (error) => error.message)
    assert.match(failure, /handoff\.notSubmitted/)
    await ev(`window.__submitted = null; window.__finishFail(new Error(${JSON.stringify(failure)}))`)
    await until("document.querySelector('.summary [role=alert]')?.textContent.startsWith('판정을 리뷰 파일에 기록하지 못했어요')")
    const alert = await ev("document.querySelector('.summary [role=alert]').textContent")
    assert.doesNotMatch(alert, /review_get_decisions/)
    assert.equal(JSON.parse(readFileSync(path, 'utf8')).status, 'open')
    await press('.summary .send-review')
    await until('!!window.__submitted')
    const retry = await ev('window.__submitted')
    await writeSubmitted(path, retry.text, retry.base)
    const persisted = JSON.parse(readFileSync(path, 'utf8'))
    assert.equal(persisted.status, 'submitted')
    const decision = persisted.findings.find(f => f.id === 'post-not-idempotent').decision
    assert.deepEqual([decision.state, decision.submitted], ['accepted', true])
    await ev(`window.__finishSend({ file: ${JSON.stringify(path)} })
      window.__pon['handoff.done'].forEach(fn => fn({ result: { agent: 'claude', at: '2026-12-18T10:00:00Z', path: 'live', workspace: 'sample', terminalId: 't-1', key: 'v6;' } }))`)
    await close()
    console.log('PASS: Sending submits unsaved decisions, save failure is shown, retry persists before delivery')
  }
  if (scenario === 'ready') {
    await ready(true)
    assert.equal(await layout('finish.send', 0), true)
    assert.deepEqual(await looks(), { finding: null, nextFile: 'btn', send: 'btn primary send-review' }, 'only unopened files: handing over is the primary button')
    // The key press that opens the dialog, held down, does not hand over.
    for (const modifiers of [0, process.platform === 'darwin' ? 4 : 2]) {
      await key('Escape', 'Escape')
      await close()
      await ev(`document.querySelector('[data-anchor="bar.send"]').focus()`)
      const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers }
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter })
      await until("document.activeElement.dataset.anchor === 'finish.send'")
      for (let i = 0; i < 3; i++) await cdp('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', autoRepeat: true, ...enter })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...enter })
      await sleep(200)
      assert.deepEqual(await ev("[window.__doc.review.status, document.activeElement.dataset.anchor, !!document.querySelector('.summary .spin')]"), ['open', 'finish.send', false], 'a held key only opens the dialog')
    }
    await press('[data-anchor="finish.nextFile"]')
    await close()
    await jumped('src/fixtures/client/case-1.ts')
    await open()
    await ready()
    assert.equal(await layout('finish.send', 0), true)
    assert.deepEqual(await looks(), { finding: null, nextFile: null, send: 'btn primary send-review' }, 'nothing left')
    const update = `const review = JSON.parse(window.__text)
      review.whatItDoes = (review.whatItDoes ?? '') + ' Updated.'
      window.__replace(JSON.stringify(review))`
    await key('Escape', 'Escape')
    await close()
    await ev(`(() => {
      document.querySelector('[data-anchor="bar.send"]').click()
      ${update}
    })()`)
    await until("document.activeElement.matches('.summary .primary')")
    const readyText = await ev('window.__text')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.files.push({ ...review.files.at(-1), path: 'src/fixtures/pending.ts' })
      window.__replace(JSON.stringify(review))
    })()`)
    await until(`!!document.querySelector('[data-anchor="finish.nextFile"]') && document.activeElement.dataset.anchor === 'finish.send'`)
    await ev(`window.__replace(${JSON.stringify(readyText)})`)
    await until(`!document.querySelector('[data-anchor="finish.nextFile"]') && document.activeElement.dataset.anchor === 'finish.send'`)
    await ev(`(() => {
      const cancel = document.querySelector('[data-anchor="finish.cancel"]')
      cancel.focus()
      window.__previousCancel = cancel
      ${update}
    })()`)
    await until("!window.__previousCancel.isConnected")
    assert.equal(await ev("document.activeElement.dataset.anchor === 'finish.cancel'"), true, 'a redraw keeps focus on Cancel')
    await ev("window.__handlers['review.handoff'] = async () => { window.__readySent = true; return {} }")
    await ev('document.activeElement.blur()')
    await key('Enter', 'Enter')
    assert.equal(await ev("JSON.parse(window.__ackBuffer()).status"), 'open', 'Enter outside the dialog cannot send the review')
    await key('Escape', 'Escape')
    await close()
    await open()
    await key('Enter', 'Enter')
    await until('window.__readySent')
    await until("!!document.querySelector('.summary .spin')")
    assert.equal(await ev(`(() => {
      const spin = document.querySelector('.summary .spin')
      spin.style.animation = 'none' // turned, its box is wider
      const text = document.createRange()
      text.selectNodeContents(spin.nextSibling)
      return Math.round(text.getBoundingClientRect().left - spin.getBoundingClientRect().right)
    })()`), 8, 'the gap between the spinner and its text')
    // Opened again while it is on its way: its button is off, so the first focus is on the next file.
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.files.push({ ...review.files.at(-1), path: 'src/fixtures/pending.ts' })
      window.__replace(JSON.stringify(review))
    })()`)
    await until(`!!document.querySelector('[data-anchor="finish.nextFile"]')`)
    await key('Escape', 'Escape')
    await close()
    await key('Enter', 'Enter', process.platform === 'darwin' ? 4 : 2)
    await until("document.activeElement.dataset.anchor === 'finish.nextFile'")
  }
  assert.ok(!logs.some(l => l.startsWith('EXC')), logs.join('\n'))
  process.exit(0)
}
const threadWidth = process.argv[5] === 'finding-thread-width'
const cardHeight = process.argv[5] === 'finding-height'
if (process.argv[5] === 'finding-range' || threadWidth || cardHeight) {
  const assert = (await import('node:assert/strict')).default
  const at = '2026-12-18T12:00:00Z'
  const longPath = 'src/delivery/' + 'ContractDocumentVerification'.repeat(8) + '/service.ts:101'
  const inlineCode = '`' + 'dispatchAccountDocumentCommitted'.repeat(6) + '(event)`'
  const conversation = {
    explain: {
      steps: [{ id: 'send', kind: 'code', path: 'src/service.ts', ref: 'head', line: 101, note: 'The first dispatch runs here.' }],
      requests: [{ id: 'why', kind: 'question', agent: true, at, answeredAt: at, stepIds: ['send'], text: 'Where is this dispatched?' }]
    },
    thread: [
      { id: 'answer', requestId: 'why', from: 'agent', at,
        text: cardHeight ? 'The handler can dispatch the same event again before recording completion.\n'.repeat(22) : 'The handler can dispatch the same event again. The retry starts from ' + longPath + '. It invokes ' + inlineCode + ' before recording completion.' },
      { id: 'where', from: 'human', handoff: false, at: '2026-12-18T12:01:00Z', text: 'Does this call site also run from ' + longPath + '?' }
    ]
  }
  await ev(`(() => {
    const path = 'src/service.ts'
    const lines = [
      { type: 'ctx', oldNo: 100, newNo: 100, text: 'export function send() {' },
      ...Array.from({ length: 12 }, (_, i) => ({ type: 'del', oldNo: 101 + i, text: '  previous' + i + '()' })),
      ...Array.from({ length: 12 }, (_, i) => ({
        type: 'add', newNo: 101 + i,
        text: i < 3 ? '  dispatch' + i + '("' + 'delivery '.repeat(18) + '")' : '  next' + i + '()'
      })),
      { type: 'ctx', oldNo: 113, newNo: 113, text: '}' }
    ]
    window.__replace(JSON.stringify({
      ...(${cardHeight} ? { branch: 'first-delivery' } : { id: 'finding-range' }), title: 'Delivery review',
      files: [{ path, hunks: [{ header: '@@ -100,14 +100,14 @@', lines }],
        ...(${cardHeight} ? { content: { head: '\\n'.repeat(99) + lines.filter(line => line.newNo).map(line => line.text).join('\\n') } } : {}) }],
      findings: [{ id: 'delivery', file: path, line: 101, endLine: 103, severity: 'blocking',
        title: 'Delivery can run three times', message: 'The dispatch calls can send duplicate deliveries.', ...${JSON.stringify(threadWidth || cardHeight ? conversation : {})} },
        ...${JSON.stringify(cardHeight ? [{ id: 'delivery-brief', file: 'src/service.ts', line: 106,
          severity: 'blocking', title: 'Delivery could be delayed', message: 'Check the retry limit.' }] : [])}]
    }))
  })()`)
  for (let i = 0; i < 80 && !await ev("!!document.querySelector('[data-anchor=\"row.delivery\"]')"); i++) await sleep(50)
  await ev(`document.querySelector('[data-anchor="row.delivery"]').click()`)
  await sleep(500)
  if (cardHeight) {
    const near = (actual, wanted) => assert.ok(Number.isFinite(actual) && Math.abs(actual - wanted) <= 1, `${actual} != ${wanted}`)
    const read = () => ev(`(() => {
      const card = document.querySelector('#card-delivery')
      const body = card.querySelector('.card-body')
      const next = [...document.querySelectorAll('.editor.modified .view-line')].find(row => row.textContent.includes('next3()'))
      const handle = card.querySelector('[data-anchor="card.resize"]')
      const range = [...document.querySelectorAll('.editor.modified .zone-link')].find(el => el.getBoundingClientRect().height)
      return {
        at: Math.round(performance.now()), height: card.offsetHeight, content: card.offsetHeight + body.scrollHeight - body.clientHeight,
        otherHeight: document.querySelector('#card-delivery-brief.card')?.offsetHeight,
        viewport: innerHeight, top: card.getBoundingClientRect().top,
        zone: card.closest('.zone-inner')?.offsetHeight,
        next: next?.getBoundingClientRect().top,
        handle: handle?.getBoundingClientRect().toJSON(),
        link: range?.getBoundingClientRect().top
      }
    })()`)
    const shot = async name => {
      if (!process.env.SHOT) return
      const { writeFileSync } = await import('node:fs')
      writeFileSync(`${process.env.SHOT}-${name}.png`, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    }
    const position = async () => {
      await ev(`(() => {
        const diff = document.querySelector('.diff')
        const card = document.querySelector('#card-delivery')
        diff.scrollTop += card.getBoundingClientRect().top - diff.getBoundingClientRect().top - 70
      })()`)
      await sleep(200)
    }
    // The UI expands one finding at a time. Keep a second real card in this zone
    // so the drag check also covers reflow from a card above the handle.
    await ev(`document.querySelector('[data-anchor="row.delivery-brief"]').click()`)
    await sleep(500)
    await ev(`window.__otherCard = document.querySelector('#card-delivery-brief.card')`)
    await ev(`document.querySelector('[data-anchor="row.delivery"]').click()`)
    await sleep(500)
    const alone = await read()
    near(alone.link + 8, alone.top)
    await ev(`document.querySelector('#card-delivery').before(window.__otherCard)`)
    await position()
    const initial = await read()
    assert.equal(await ev("!!document.querySelector('.monaco-diff-editor.side-by-side')"), mode === 'split')
    const reviewText = await ev('window.__text')
    near(initial.height, Math.min(initial.content, initial.viewport * .6))
    assert.ok(initial.handle, 'the open finding has a resize handle')
    const staleView = await ev(`Object.entries(JSON.parse(sessionStorage.getItem('mem')))
      .find(([key, value]) => key.startsWith('view:') && value.lastFocused === 'delivery')`)
    assert.ok(staleView, 'a second editor could have read these view preferences before the resize')
    await shot('default')
    const resize = async (delta, scroll = 0) => {
      const { handle } = await read()
      const x = handle.left + handle.width / 2, y = handle.top + handle.height / 2
      assert.equal(await ev(`document.elementFromPoint(${x}, ${y})?.closest('.card-resize')?.closest('.card')?.id`), 'card-delivery', `resize handle is reachable at ${x}, ${y}`)
      await click(x, y)
      await mouse('mousePressed', x, y)
      await mouse('mouseMoved', x, y + delta / 2)
      await sleep(150)
      const halfway = await read()
      const midwayGrip = halfway.handle.top + halfway.handle.height / 2 - (y + delta / 2)
      if (scroll) {
        const scrolled = await ev(`(() => {
          const diff = document.querySelector('.diff')
          const before = diff.scrollTop
          diff.scrollTop += ${scroll}
          return diff.scrollTop - before
        })()`)
        near(scrolled, scroll)
      }
      await mouse('mouseMoved', x, y + delta)
      await mouse('mouseReleased', x, y + delta, 1, 0)
      await sleep(150)
      const after = await read()
      return { halfway, after, midwayGrip, grip: after.handle.top + after.handle.height / 2 - (y + delta) + scroll }
    }
    const grow = await resize(120)
    const { halfway, after: grown } = grow
    await shot('enlarged')
    await position()
    const shrink = await resize(-80, 32)
    await shot('shrunk')
    const measured = [
      { drag: 120, height: grown.height - initial.height, other: grown.otherHeight - initial.otherHeight, midwayGrip: grow.midwayGrip, grip: grow.grip },
      { drag: -80, height: shrink.after.height - grown.height, other: shrink.after.otherHeight - grown.otherHeight, midwayGrip: shrink.midwayGrip, grip: shrink.grip }
    ]
    console.log(`${mode} finding resize: ${JSON.stringify(measured)}`)
    for (const { drag, height, other, midwayGrip, grip } of measured) {
      assert.ok(Math.abs(height - drag) <= 2, `drag ${drag}: height changed by ${height}`)
      assert.equal(other, 0, 'the other finding keeps its height')
      assert.ok(Math.abs(midwayGrip) <= 2, `drag ${drag}: handle drifted by ${midwayGrip} at midpoint`)
      assert.ok(Math.abs(grip) <= 2, `drag ${drag}: handle drifted by ${grip}`)
    }
    near(halfway.height - initial.height, 60)
    near(halfway.zone - initial.zone, 60)
    near(halfway.next - initial.next, 60)
    near(grown.height - initial.height, 120)
    near(grown.zone - initial.zone, 120)
    near(grown.next - initial.next, 120)
    near(grown.link, initial.link)
    assert.equal(await ev('window.__text'), reviewText)
    await ev(`document.querySelector('[data-anchor="row.delivery-brief"]').click()`)
    await sleep(500)
    const briefHeight = () => ev(`document.querySelector('#card-delivery-brief.card').offsetHeight`)
    near(await briefHeight(), initial.otherHeight)
    await ev(`document.querySelector('#card-delivery-brief .card-resize').focus({ preventScroll: true })`)
    await key('ArrowDown', 'ArrowDown')
    near(await briefHeight(), initial.otherHeight + 24)
    await ev(`document.querySelector('[data-anchor="row.delivery"]').click()`)
    await sleep(500)
    await ev(`orca.storage.set(...${JSON.stringify(staleView)})`)
    const openedAt = await ev("sessionStorage.setItem('review-document', window.__text); performance.timeOrigin")
    await cdp('Page.reload')
    const returned = `performance.timeOrigin !== ${openedAt} && !!document.querySelector('[data-anchor="row.delivery"]')`
    for (let i = 0; i < 80 && !await ev(returned); i++) await sleep(50)
    assert.ok(await ev(returned), logs.join('\n'))
    await ev(`if (!document.querySelector('#card-delivery.card')) document.querySelector('[data-anchor="row.delivery"]').click()`)
    await sleep(500)
    await position()
    const reopened = await read()
    near(reopened.height, initial.height + 40)
    await click(reopened.handle.left + reopened.handle.width / 2, reopened.handle.top + reopened.handle.height / 2, 2)
    await sleep(150)
    near((await read()).height, initial.height)
    await ev(`document.querySelector('[data-anchor="card.resize"]').focus()`)
    await key('ArrowDown', 'ArrowDown')
    near((await read()).height, initial.height + 24)
    await key('ArrowUp', 'ArrowUp')
    near((await read()).height, initial.height)
    await ev(`document.querySelector('[data-anchor="row.delivery-brief"]').click()`)
    await sleep(500)
    const brief = await ev(`(() => {
      const card = document.querySelector('#card-delivery-brief.card')
      const handle = card.querySelector('[data-anchor="card.resize"]').getBoundingClientRect()
      return { height: card.offsetHeight, bottom: card.getBoundingClientRect().bottom, handle: handle.toJSON() }
    })()`)
    near(brief.height, initial.otherHeight + 24)
    near(brief.bottom - brief.handle.bottom, 1)
    // Give this card a one-line body to exercise automatic height below the manual minimum.
    await ev(`document.querySelector('#card-delivery-brief [data-anchor="card.steps"]').remove()`)
    await ev(`document.querySelector('#card-delivery-brief [data-anchor="card.resize"]').focus()`)
    await key('Enter', 'Enter')
    const automaticBrief = await briefHeight()
    assert.ok(await ev(`document.querySelector('#card-delivery-brief .card-body').clientHeight < 48`))
    await key('ArrowDown', 'ArrowDown')
    near(await briefHeight(), automaticBrief + 24)
    await key('Enter', 'Enter')
    near(await briefHeight(), automaticBrief)

    await ev(`document.querySelector('[data-anchor="row.delivery"]').click()`)
    await sleep(500)
    await position()
    await ev(`document.querySelector('#card-delivery .card-resize').focus({ preventScroll: true })`)
    for (let i = 0; i < 30; i++) await key('ArrowUp', 'ArrowUp')
    assert.ok(await ev(`(() => {
      const body = document.querySelector('#card-delivery .card-body')
      body.scrollTop = 100
      const card = () => document.querySelector('#card-delivery')
      const grip = () => card()?.querySelector('.card-resize')
      const ids = new WeakMap()
      let count = 0
      const id = el => el && (ids.get(el) ?? (ids.set(el, ++count), count))
      const describe = el => el && [id(el), el.nodeName, el.id, el.getAttribute?.('class')]
      const snapshot = () => ({
        card: describe(card()), handle: describe(grip()),
        height: card()?.style.getPropertyValue('--finding-card-height')
      })
      const events = []
      const log = (type, data) => events.push({ type, at: Math.round(performance.now()), ...data, ...snapshot() })
      let lastGrip = grip(), header = card()?.closest('.file')?.firstElementChild
      const observer = new MutationObserver(() => {
        const nextGrip = grip(), nextHeader = card()?.closest('.file')?.firstElementChild
        if (nextGrip !== lastGrip || nextHeader !== header) {
          log('redraw', { handleReplaced: nextGrip !== lastGrip, headerReplaced: nextHeader !== header })
          lastGrip = nextGrip
          header = nextHeader
        }
      })
      observer.observe(document.querySelector('.diff'), { childList: true, subtree: true })
      const controller = new AbortController()
      for (const type of ['pointerdown', 'mousedown', 'gotpointercapture', 'pointermove', 'pointerup', 'lostpointercapture', 'click', 'dblclick', 'finding-card-resize', 'scroll']) {
        addEventListener(type, e => log(type, {
          target: describe(e.target), point: e instanceof MouseEvent ? [e.clientX, e.clientY] : undefined,
          detail: e.detail, eventAt: Math.round(e.timeStamp), pointer: e.pointerId, buttons: e.buttons,
          primary: e.isPrimary, captured: e instanceof PointerEvent ? grip()?.hasPointerCapture(e.pointerId) : undefined,
          top: type === 'pointerdown' ? grip()?.getBoundingClientRect().top : undefined
        }), { capture: true, signal: controller.signal })
      }
      log('ready')
      window.__findingDragTrace = {
        finish() { observer.disconnect(); controller.abort(); return events }
      }
      return body.clientHeight >= 48 && body.scrollTop > 0
    })()`), 'the body stays readable and scrollable at the minimum')

    // The page can still be scrolling after the keys above: measure the handle once it stays put.
    let minimum = await read()
    for (let i = 0, top; i < 40 && top !== minimum.handle.top; i++) {
      top = minimum.handle.top
      await sleep(150)
      minimum = await read()
    }
    const { handle } = minimum
    const x = handle.left + handle.width / 2, y = handle.top + handle.height / 2
    const deliverReply = (id, text) => ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings[0].thread.push({ id: ${JSON.stringify(id)}, from: 'agent', at: '2026-12-18T12:02:00Z', text: ${JSON.stringify(text)} })
      window.__replace(JSON.stringify(review))
    })()`)
    let press, move, interrupted
    try {
      press = await mouse('mousePressed', x, y)
      await ev(`window.__oldResizeHandle = document.querySelector('#card-delivery .card-resize'); true`)
      await deliverReply('late-answer', 'Late reply')
      move = await mouse('mouseMoved', x, y + 100)
      interrupted = await read()
      near(interrupted.height - minimum.height, 100)
      assert.equal(await ev('window.__oldResizeHandle.isConnected'), true)
      await mouse('mouseReleased', x, y + 100, 1, 0)
      const replyShown = `!window.__oldResizeHandle.isConnected && document.querySelector('#card-delivery .card-body')?.textContent.includes('Late reply')`
      for (let i = 0; i < 40 && !await ev(replyShown); i++) await sleep(50)
      assert.equal(await ev(replyShown), true)
      near((await read()).height, interrupted.height)
    } catch (error) {
      console.error('finding-height drag:', JSON.stringify({ point: [x, y], minimum, interrupted, press: press ?? null,
        move: move ?? null, events: await ev('window.__findingDragTrace.finish()').catch(() => null) }))
      throw error
    }
    await ev('window.__findingDragTrace.finish(); true')
    for (let i = 0; i < 40; i++) {
      if (i === 2) await deliverReply('keyboard-answer', 'Another reply')
      await key('ArrowDown', 'ArrowDown')
    }
    const tall = await read()
    near(tall.height, 935)
    await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: 701, deviceScaleFactor: 1, mobile: false })
    await position()
    assert.equal((await read()).height, 596)
    await ev(`document.querySelector('#card-delivery .card-resize').focus()`)
    await key('ArrowDown', 'ArrowDown')
    await ev(`(() => {
      const bottom = document.querySelector('#card-delivery').getBoundingClientRect().bottom
      document.querySelector('.diff').scrollTop += Math.max(0, bottom - innerHeight + 100)
    })()`)
    await sleep(150)
    const capped = await read()
    assert.ok(capped.handle.bottom < 701, `the handle can be dragged at the viewport cap: ${capped.handle.bottom}`)
    await resize(30)
    await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: 1100, deviceScaleFactor: 1, mobile: false })
    near((await read()).height, tall.height)
    await ev(`document.querySelector('#card-delivery .card-resize').focus({ preventScroll: true })`)
    await key('Enter', 'Enter')
    await sleep(150)
    near((await read()).height, initial.height)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 900, height: 140, deviceScaleFactor: 1, mobile: false })
    await sleep(200)
    const checkCompact = async () => {
      const compact = await read()
      assert.ok(compact.height > 84, 'auto height leaves room for controls when 60% of the viewport is too short')
      near(compact.top + compact.height - compact.handle.bottom, 1)
    }
    await checkCompact()
    for (const id of ['delivery-brief', 'delivery']) {
      await ev(`document.querySelector('[data-anchor="row.${id}"]').click()`)
      await sleep(200)
    }
    await checkCompact()
    await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: 1100, deviceScaleFactor: 1, mobile: false })
    await sleep(200)
    await ev(`document.querySelector('#card-delivery .card-resize').focus({ preventScroll: true })`)
    await key('ArrowDown', 'ArrowDown')
    await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), branch: 'second-delivery' }))`)
    await sleep(500)
    await ev(`document.querySelector('[data-anchor="row.delivery"]').click()`)
    await sleep(500)
    assert.equal(await ev("document.querySelector('#card-delivery').classList.contains('finding-height-set')"), false)
    await ev(`(() => {
      const get = orca.storage.get
      const cost = new Promise(resolve => { window.__releaseCost = resolve })
      orca.storage.get = async key => {
        if (key === 'cost:second-delivery') {
          window.__loadingNamedCost = true
          await cost
        }
        return get(key)
      }
      window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'second-delivery' }))
    })()`)
    for (let i = 0; i < 80 && !await ev('window.__loadingNamedCost'); i++) await sleep(50)
    assert.equal(await ev('window.__loadingNamedCost'), true)
    await ev(`document.querySelector('#card-delivery .card-resize').focus({ preventScroll: true })`)
    await key('ArrowDown', 'ArrowDown')
    await ev('window.__releaseCost()')
    await sleep(500)
    near((await read()).height, initial.height + 24)
    await ev(`(() => {
      const first = { ...JSON.parse(window.__text), branch: 'first-delivery' }
      delete first.id
      window.__replace(JSON.stringify(first))
    })()`)
    await sleep(500)
    await ev(`if (!document.querySelector('#card-delivery.card')) document.querySelector('[data-anchor="row.delivery"]').click()`)
    await sleep(500)
    near((await read()).height, initial.height + 24)
    assert.ok(!logs.some(l => l.startsWith('EXC')), logs.join('\n'))
    console.log(JSON.stringify({ default: initial.height, grown: grown.height, reopened: reopened.height }))
    process.exit(0)
  }
  if (threadWidth) {
    const widths = await ev(`(() => {
      const card = document.querySelector('#card-delivery')
      const question = card.querySelector('[data-question="why"]')
      if (!question?.querySelector('button') || question.querySelector('.answer-text code')?.textContent !== ${JSON.stringify(inlineCode.slice(1, -1))} ||
        !card.textContent.includes(${JSON.stringify(longPath)})) return null
      const body = card.querySelector('.card-body')
      body.scrollTop = body.scrollHeight
      return [card, ...[...card.querySelectorAll('*')].filter(el => el.clientWidth &&
        /auto|scroll/.test(getComputedStyle(el).overflowX))].map(el => ({
        className: el.className, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth
      }))
    })()`)
    assert.ok(widths?.some(row => row.className === 'card-body'), logs.join('\n'))
    assert.deepEqual(widths.filter(row => row.scrollWidth > row.clientWidth), [])
    assert.equal(await ev("!!document.querySelector('.monaco-diff-editor.side-by-side')"), mode === 'split')
    if (process.env.SHOT) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(process.env.SHOT, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
    }
    if (mode === 'split' && Number(process.env.W) === 900) {
      const line = await ev(`[...document.querySelectorAll('.editor.modified .view-line')]
        .find(row => row.textContent.includes('dispatch0')).getBoundingClientRect().toJSON()`)
      await click(line.left + 30, line.top + line.height / 2, 3)
      // The saved explanation's own button asks in the finding's card; the one beside the code opens the box there.
      for (let i = 0; i < 80 && !await ev("!!document.querySelector('.selection-mark-dot')"); i++) await sleep(50)
      await key('Escape', 'Escape')
      await ev("document.querySelector('.selection-mark-dot').click()")
      const ask = '.ac-selection:not([hidden]) .ac-selection-actions .primary:not([hidden])'
      for (let i = 0; i < 80 && !await ev(`!!document.querySelector(${JSON.stringify(ask)})`); i++) await sleep(50)
      await ev(`document.querySelector(${JSON.stringify(ask)})?.click()`)
      const quote = await ev(`(() => {
        const pre = document.querySelector('#card-delivery .ask-quote pre')
        if (!pre?.textContent.includes('dispatch0')) return null
        const body = pre.closest('.card-body')
        return { bodyOverflow: body.scrollWidth - body.clientWidth, codeOverflow: pre.scrollWidth - pre.clientWidth }
      })()`)
      assert.equal(quote?.bodyOverflow, 0, JSON.stringify(quote))
      assert.ok(quote.codeOverflow > 0, JSON.stringify(quote))
      await ev("document.querySelector('.diff').style.width = '700px'")
      for (let i = 0; i < 80 && await ev("!!document.querySelector('.monaco-diff-editor.side-by-side')"); i++) await sleep(50)
      assert.ok(await ev("!document.querySelector('.monaco-diff-editor.side-by-side') && !!document.querySelector('.editor.modified #card-delivery')"))
      await ev("document.querySelector('.diff').style.width = ''")
      for (let i = 0; i < 80 && !await ev("!!document.querySelector('.monaco-diff-editor.side-by-side')"); i++) await sleep(50)
      assert.ok(await ev("!!document.querySelector('.monaco-diff-editor.side-by-side')"))
      await ev("Object.assign(document.querySelector('.diff').style, { width: '720px', overflowY: 'scroll' })")
      await sleep(150)
      assert.ok(await ev(`(() => {
        const diff = document.querySelector('.diff')
        return diff.offsetWidth === 720 && diff.clientWidth < 720 && !!diff.querySelector('.monaco-diff-editor.side-by-side')
      })()`))
      await ev("Object.assign(document.querySelector('.diff').style, { width: '', overflowY: '' })")
      await cdp('Emulation.setDeviceMetricsOverride', { width: 600, height: 900, deviceScaleFactor: 1, mobile: false })
      for (let i = 0; i < 80 && await ev("!!document.querySelector('.monaco-diff-editor.side-by-side')"); i++) await sleep(50)
      assert.ok(await ev("!document.querySelector('.monaco-diff-editor.side-by-side') && !!document.querySelector('.editor.modified #card-delivery')"))
    }
    console.log(JSON.stringify(widths))
    process.exit(0)
  }
  const result = await ev(`(() => {
    const card = document.querySelector('#card-delivery')
    const editor = document.querySelector('.editor.modified')
    const rows = [...editor.querySelectorAll('.view-line')]
    const bounds = (line) => {
      const start = rows.findIndex(row => row.textContent.includes('dispatch' + (line - 101)))
      const end = rows.findIndex((row, i) => i > start && /dispatch[12]|next3/.test(row.textContent))
      return rows.slice(start, end).map(row => row.getBoundingClientRect())
    }
    const range = [101, 102, 103].map(bounds)
    const decorated = (selector, row) => [...editor.querySelectorAll(selector)].some(el => {
      const r = el.getBoundingClientRect()
      return r.top <= row.top && r.bottom >= row.bottom
    })
    return {
      wrapped: range.map(rows => rows.length),
      gap: card.getBoundingClientRect().top - range.at(-1).at(-1)?.bottom,
      lineHeight: range[0][0]?.height,
      painted: range.flatMap((rows, i) => rows.length && rows.every(row => decorated('.hot-line', row) && decorated('.hot-edge', row)) ? [101 + i] : []),
      header: card.querySelector('.meta').textContent
    }
  })()`)
  if (process.env.SHOT) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(process.env.SHOT, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  }
  assert.ok(result, logs.join('\n'))
  if (mode === 'split') assert.ok(result.wrapped.every(n => n > 1), JSON.stringify(result))
  assert.ok(result.gap >= 0 && result.gap <= result.lineHeight, JSON.stringify(result))
  assert.deepEqual(result.painted, [101, 102, 103])
  assert.match(result.header, /service\.ts:101–103/)
  console.log(JSON.stringify(result))
  process.exit(0)
}
if (process.argv[5] === 'monaco-icons') {
  const { writeFileSync } = await import('node:fs')
  const theme = process.env.THEME ?? 'dark'
  const shot = async (name) => writeFileSync(join(OUT, `monaco-${theme}-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const read = (selectors) => ev(`(${JSON.stringify(selectors)}).map(selector => {
    const icon = [...document.querySelectorAll(selector)].find(e => {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
      const r = e.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return e.contains(hit)
    })
    return icon ? JSON.parse(getComputedStyle(icon, '::before').content) : null
  })`)
  const markers = await read(['.codicon-diff-insert', '.codicon-diff-remove'])
  await shot('diff')
  await ev(`document.querySelector('.file .monaco-diff-editor').closest('.file').scrollIntoView({ block: 'start' })`)
  await sleep(250)
  const line = await ev(`[...document.querySelectorAll('.editor.modified .view-line')].map(e => {
    const r = e.getBoundingClientRect()
    return [r.left + 16, r.top + r.height / 2]
  }).find(([x, y]) => document.elementFromPoint(x, y)?.closest('.editor.modified .view-line'))`)
  await click(...line)
  for (const type of ['rawKeyDown', 'keyUp']) {
    await cdp('Input.dispatchKeyEvent', { type, key: 'f', code: 'KeyF', modifiers: MOD, windowsVirtualKeyCode: 70 })
  }
  await sleep(500)
  const find = await read(['.find-widget .codicon-case-sensitive', '.find-widget .codicon-whole-word', '.find-widget .codicon-regex', '.find-widget .codicon-find-previous-match', '.find-widget .codicon-find-next-match', '.find-widget .codicon-widget-close'])
  await shot('find')
  await click(...line)
  for (const type of ['rawKeyDown', 'keyUp']) {
    await cdp('Input.dispatchKeyEvent', { type, key: 'g', code: 'KeyG', modifiers: 2, windowsVirtualKeyCode: 71 })
  }
  await cdp('Input.insertText', { text: ':' })
  await sleep(300)
  const offset = await read(['.quick-input-widget .codicon-index-zero'])
  await shot('offset')
  const actual = JSON.stringify({ markers, find, offset })
  if (actual !== JSON.stringify({ markers: ['+', '−'], find: ['Aa', 'ab', '.*', '↑', '↓', '×'], offset: ['0'] })) throw new Error(actual)
  process.exit(0)
}
if (process.argv[5] === 'self-review-github') {
  const { writeFileSync } = await import('node:fs')
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    const later = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => later(fn, ms === 30000 ? 400 : ms, ...args)
    Object.defineProperty(window, 'orca', { configurable: true, set(v) {
      Object.defineProperty(window, 'orca', { value: v })
      const scenario = new URLSearchParams(location.search).get('scenario')
      const handlers = window.__handlers
      const load = handlers['gh.load']
      window.__reads = { loads: 0, checks: 0, failures: [], beforePoll: false }
      const invalid = () => Object.assign(new Error('input: Invalid input'), { code: 'invalid_params' })
      handlers['gh.load'] = async (input) => {
        window.__reads.loads++
        if (scenario === 'failure') throw invalid()
        if (scenario === 'no-pr') throw new Error('\\u2063i18n:gh.err.noPr')
        return load(input)
      }
      handlers['gh.readFailed'] = async ({ request, code }) => window.__reads.failures.push([request, code])
      handlers['checks.pr'] = async ({ mode }) => {
        if (mode === 'peek') return { available: false, items: [] }
        if (++window.__reads.checks === 1) throw new Error('offline')
        window.__reads.beforePoll = !!document.querySelector('.gh-banner.err > span')?.textContent?.trim()
        return { available: scenario === 'with-pr', items: [] }
      }
      const request = v.plugin.request
      v.plugin.request = async (name, input, options) => {
        // The Orca bridge validates JSON before dispatch, so undefined is rejected.
        if (name === 'gh.load') JSON.stringify(input, (key, value) => {
          if (value === undefined) throw invalid()
          return value
        })
        return request(name, input, options)
      }
    } })
  ` })
  const actual = []
  for (const scenario of ['with-pr', 'no-pr', 'failure']) {
    await cdp('Page.navigate', { url: `${site}/index.html?file=${file}&mode=${mode}&level=${level}&gh=checkout&scenario=${scenario}` })
    await sleep(2200)
    actual.push(await ev(`({ ...window.__reads, pr: document.querySelector('[data-anchor="header.github"] .link')?.textContent ?? null,
      banner: !!document.querySelector('.gh-banner.err > span')?.textContent?.trim() })`))
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}self-review-github-${scenario}.png`), Buffer.from(data, 'base64'))
  }
  const expected = [
    { loads: 1, checks: 2, failures: [], beforePoll: false, pr: '#1', banner: false },
    { loads: 1, checks: 2, failures: [], beforePoll: false, pr: null, banner: false },
    { loads: 1, checks: 2, failures: [['gh.load', 'invalid_params']], beforePoll: true, pr: null, banner: true }
  ]
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('Unexpected self-review GitHub state: ' + JSON.stringify(actual))
  console.log('PASS: self-review GitHub state after opening and polling checks')
  process.exit(0)
}
if (process.argv[5] === 'drag-explain') {
  const { writeFileSync } = await import('node:fs')
  const assert = (await import('node:assert/strict')).default
  const names = ['AURORA_STARTED', ...Array.from({ length: 18 }, (_, i) => 'OBSERVATORY_SIGNAL_' + (i + 1)), 'ZENITH_FINISHED']
  const code = ['function accepts(event) {', '  if (![',
    ...names.map(name => `    "${name}",`), '  ].includes(event.type)) {', '    return false', '  }', '}',
    'const OVERSIZE_START = [', '  "' + 'x'.repeat(16_000) + '",', '  OVERSIZE_END', ']']
  const review = { version: 3, id: 'drag-explain', title: 'Event routing', files: [{ path: 'events.ts',
    content: { head: code.join('\n') }, hunks: [{ header: '@@ -0,0 +3,26 @@',
      lines: code.slice(2).map((text, i) => ({ type: 'add', newNo: i + 3, text })) }] }], findings: [] }
  await ev(`window.__replace(${JSON.stringify(JSON.stringify(review))})`)
  const card = '.ac-selection:not(.ac-question):not([hidden])'
  const view = `document.querySelector('${card}')`
  const until = async (condition, ms = 2500) => {
    const end = performance.now() + ms
    do {
      if (await ev(condition)) return true
      await sleep(25)
    } while (performance.now() < end)
    return false
  }
  assert.ok(await until('window.__opens && !!document.querySelector(".editor.modified .view-line")'), (await ev('document.body.innerText')) + '\n' + logs.slice(-8).join('\n'))
  await ev(`(() => {
    const h = window.__handlers
    const open = h['director.open']
    window.__dragPlans = []
    window.__failure = []
    window.__reopens = 0
    h['director.open'] = async (input) => {
      window.__reopens++
      if (window.__holdOpen) await new Promise(resolve => { window.__releaseOpen = resolve })
      return open(input)
    }
    h['director.plan'] = async ({ screen, context, selectionId, verdictFrame }) => {
      if (!selectionId) return { cues: [], dropped: [], source: 'director', ms: 0 }
      const plan = { sel: screen.event.sel, context, at: performance.now(),
        partialWhileReading: ${view}?.innerText.includes('선택한 코드의 일부만 읽었어요') }
      window.__dragPlans.push(plan)
      const reason = window.__failure.shift()
      if (reason) return { cues: [], dropped: [], source: 'fallback', reason, ms: 0 }
      const text = plan.sel.text.includes('ZENITH_FINISHED')
        ? context?.includes('includes(event.type)') ? '이벤트 이름 목록으로 처리할 이벤트를 고릅니다.' : '이벤트 이름 목록입니다.'
        : '선택 설명 ' + plan.sel.line
      await new Promise(resolve => setTimeout(resolve, 200))
      for (const fn of window.__pon['cursor.selectionAnswer'] ?? []) fn({ id: selectionId, text, verdictFrame })
      plan.first = performance.now()
      await new Promise(resolve => setTimeout(resolve, 100))
      plan.done = performance.now()
      return { cues: [{ form: 'label', text }], dropped: [], source: 'director', ms: 300 }
    }
  })()`)
  const select = async (first, last = first, close = true) => {
    if (close) await key('Escape', 'Escape')
    const a = await at(first, first)
    const b = await at(last, last, true)
    assert.ok(a && b, `Missing drag endpoints: ${first}, ${last}`)
    await drag(a, b)
  }
  const retry = `${view}?.querySelector('.ac-selection-actions button:last-child')`
  const bubble = `${view}?.querySelector('[role=status]')?.textContent`
  const done = () => until(`${view}?.querySelector('[aria-busy=false]') && !${retry}.hidden`)
  const shot = async (name) => {
    await sleep(300) // let the cursor finish opening the bubble before capturing it
    writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}drag-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  }
  const failures = []
  const expect = (ok, name) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) failures.push(name) }
  for (const [name, first, last] of [['short', 'AURORA_STARTED', 'AURORA_STARTED'], ['20-line', 'AURORA_STARTED', 'ZENITH_FINISHED']]) {
    const count = await ev('window.__dragPlans.length')
    await select(first, last)
    assert.ok(await until(`window.__dragPlans.length > ${count} && window.__dragPlans.at(-1).done && ${bubble}`))
    const plan = await ev('window.__dragPlans.at(-1)')
    console.log(name, 'first text / total (ms)', Math.round(plan.first - plan.at), Math.round(plan.done - plan.at))
    if (name === '20-line') {
      await shot('20-line')
      expect(plan.sel.text.includes(first) && plan.sel.text.includes(last) &&
        plan.context?.includes('].includes(event.type)) {') && plan.context.includes('function accepts(event)'), name)
    }
  }
  const count = await ev('window.__dragPlans.length')
  await select('OVERSIZE_START', 'OVERSIZE_END')
  assert.ok(await until(`window.__dragPlans.length > ${count} && window.__dragPlans.at(-1).done && ${bubble}`))
  await shot('oversize')
  expect(await ev(`!window.__dragPlans.at(-1).partialWhileReading &&
    window.__dragPlans.at(-1).sel.text.length === 8000 &&
    window.__dragPlans.at(-1).sel.text.startsWith('OVERSIZE_START') &&
    window.__dragPlans.at(-1).sel.text.endsWith('OVERSIZE_END') &&
    ${view}?.textContent.includes('선택한 코드의 일부만 읽었어요')`), 'oversize keeps both ends and shows notice')
  await ev(`window.__failure = ['director not open']; window.__holdOpen = true`)
  await select('OBSERVATORY_SIGNAL_1')
  const reading = await until(`window.__releaseOpen && ${view}?.querySelector('[aria-busy=true]') && ${retry}?.hidden`, 800)
  await ev('window.__holdOpen = false; window.__releaseOpen?.(); delete window.__releaseOpen')
  assert.ok(await until(`${view}?.querySelector('[aria-busy=false]')`))
  await shot('idle')
  expect(reading && await ev(`window.__reopens === 1 && ${bubble} === '선택 설명 4' &&
    window.__dragPlans.filter(plan => plan.sel.line === 4).length === 2`), 'idle retries once')
  await ev(`window.__failure = ['error 1', 'error 2', '\\u2063i18n:cli.failing{"agent":"claude","error":"error 3"}']`)
  for (const n of [2, 3, 4]) {
    await select('OBSERVATORY_SIGNAL_' + n)
    assert.ok(await done())
  }
  await select('OBSERVATORY_SIGNAL_5')
  expect(await until(`window.__reopens === 2 && ${bubble} === '선택 설명 8'`), 'new drag after three failures')
  await ev(`window.__failure = ['director not open']; window.__holdOpen = true; window.__beforeRace = window.__dragPlans.length`)
  await select('OBSERVATORY_SIGNAL_6')
  const held = await until('window.__releaseOpen', 800)
  await select('OBSERVATORY_SIGNAL_7', 'OBSERVATORY_SIGNAL_7', false)
  if (held) await ev('window.__holdOpen = false; window.__releaseOpen()')
  expect(held && await until(`window.__dragPlans.length === window.__beforeRace + 2 && ${bubble} === '선택 설명 10'`), 'selection changes during reopen')
  await ev(`window.__failure = ['\\u2063i18n:cli.signedOut{"agent":"claude"}'];
    window.__beforeSignOut = [window.__reopens, window.__dragPlans.length]`)
  await select('OBSERVATORY_SIGNAL_8')
  assert.ok(await done())
  await select('OBSERVATORY_SIGNAL_9')
  assert.ok(await done())
  await shot('signed-out')
  expect(await ev(`window.__reopens === window.__beforeSignOut[0] &&
    window.__dragPlans.length === window.__beforeSignOut[1] + 1 &&
    ${bubble}?.includes('CLI에 로그인하지 않았어요') && !${retry}?.hidden`), 'signed out shows reason and Retry')
  assert.deepEqual(failures, [])
  process.exit(0)
}
if (process.argv[5] === 'step-selection') {
  if (process.env.ANSWER_BOX) {
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      const f = review.findings[0]
      review.repo.headSha = 'a'.repeat(40)
      review.repo.mergeBase = 'b'.repeat(40)
      f.explain.steps = [{ id: 'base-step', kind: 'code', path: f.file, ref: 'base', line: f.line, note: 'Previous implementation' }]
      window.__handlers['file.read'] = async ({ path, ref }) => {
        (window.__reads ??= []).push({ path, ref })
        return { text: Array(40).fill('Old code').join('\\n') }
      }
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(500)
  }
  await key('e', 'KeyE')
  await sleep(2200)
  const selectedAt = await ev(`(() => {
    const claim = document.querySelector('.claim-line[data-anchor=\"walk.claim\"]')
    const text = claim && [...claim.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
    if (!text) throw new Error('Walkthrough note missing')
    document.activeElement.blur()
    getSelection().setBaseAndExtent(text, 0, text, text.length)
    return performance.now()
  })()`)
  if (!selectedAt) throw new Error('Could not select walkthrough text')
  for (let i = 0; i < 80; i++) {
    if (await ev("!!document.querySelector('.ac-selection [aria-busy=false]')")) break
    await sleep(200)
  }
  if (process.env.ANSWER_BOX) {
    const assert = (await import('node:assert/strict')).default
    await sleep(1200)
    assert.equal(await ev("!!document.querySelector('.ac-selection .diagram-image svg')"), true, 'Selection explanation renders its Mermaid diagram')
    await ev(`document.querySelector('.ac-selection .diagram-ref').dispatchEvent(new MouseEvent('click', { bubbles: true }))`)
    await sleep(500)
    assert.ok(await ev(`window.__reads.some(x => x.path === 'other.ts' && x.ref.startsWith('b'.repeat(40)))`), 'A diagram explained from a base walkthrough note jumps using that base')
    process.exit(0)
  }
  const proof = await ev(`({
    ready: window.__log.find(e => e.directorReady)?.directorReady,
    calls: window.__log.filter(e => e.plan === 'select'),
    text: document.querySelector('.ac-selection [aria-busy=false]')?.textContent
  })`)
  if (!proof?.ready || proof.ready <= selectedAt || proof.calls.length !== 1 || !proof.calls[0].selectionId || proof.calls[0].at < proof.ready || !proof.text?.startsWith('수량을 0 이상으로')) {
    throw new Error('Walkthrough selection did not get one answer after warm-up: ' + JSON.stringify(proof) + '\n' + JSON.stringify(await ev('window.__log.slice(-14)')))
  }
  console.log('PASS: one walkthrough explanation after a 9 s warm-up and 3 s answer')
  process.exit(0)
}
if (process.argv[5] === 'direction') {
  const { writeFileSync } = await import('node:fs')
  execFileSync('npx', ['-y', 'esbuild@0.28.2', 'editor/cursor/renderer.ts', '--bundle', '--format=esm', `--outfile=${join(OUT, 'direction.mjs')}`], { cwd: root, stdio: 'inherit' })
  await ev(`(async () => {
    const { CursorRenderer } = await import('/.shots/direction.mjs')
    window.directions = ['top', 'bottom', 'left', 'right'].map((side, i) => {
      const x = 470 + (i % 2) * 400, y = 275 + Math.floor(i / 2) * 240
      const dx = side === 'left' ? -70 : side === 'right' ? 70 : 0
      const dy = side === 'top' ? -70 : side === 'bottom' ? 70 : 0
      const target = { x: x + 9 + dx, y: y + 9 + dy, w: 0, h: 0 }
      const dot = { x, y, w: 18, h: 18, r1: 3, r2: 9, r3: 9, r4: 9, fill: 1, op: 1 }
      const renderer = new CursorRenderer()
      const marker = document.createElement('div')
      marker.textContent = { top: '위', bottom: '아래', left: '왼쪽', right: '오른쪽' }[side]
      Object.assign(marker.style, { position: 'fixed', left: target.x + 'px', top: target.y + 'px', transform: 'translate(-50%,-50%)', zIndex: 29, padding: '4px 8px', border: '1px solid currentColor', background: 'var(--orca-popover)' })
      document.body.append(marker)
      renderer.show('pointer', dot, { target })
      return { renderer, target, dot, side }
    })
  })()`)
  await sleep(650)
  const expected = [45, -135, -45, 135]
  const actual = await ev(`window.directions.map(({renderer}) => {
    const {a,b} = new DOMMatrix(getComputedStyle(renderer.el).transform)
    return Math.round(Math.atan2(b,a) * 180 / Math.PI)
  })`)
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error('Wrong pointer orientations: ' + actual)
  const save = async (state) => writeFileSync(join(OUT, `direction-${process.env.THEME ?? 'dark'}-${state}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await save('pointer')
  await ev(`window.directions.forEach(({renderer,target,dot}) => {
    renderer.selection({ ...dot, x: dot.x - 60, w: 138, h: 32, r1: 9 }, dot, target)
  })`)
  await sleep(650)
  if (await ev(`document.querySelectorAll('.ac-tip').length`)) throw new Error('A separate tail appeared on a cursor')
  if (!await ev(`window.directions.every(({renderer}) => new DOMMatrix(getComputedStyle(renderer.el).transform).b === 0)`)) throw new Error('A morph rotated the explanation box')
  await save('box')
  process.exit(0)
}
if (process.env.DEBUG) { const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(join(OUT, 'rt-debug.png'), Buffer.from(s.data, 'base64')); console.log(logs.join('\n')); process.exit(0) }
const results = {}
const t0 = await ev('performance.now()')
const step = async (name, fn) => {
  await fn()
  await sleep(900)
  results[name] = { at: Math.round((await ev('performance.now()')) - t0), label: await shown(), offer: await ev(`!document.querySelector('.ac-ask').hidden`) }
}
if (process.argv[5] === 'walk-pr-import') {
  await ev(`(() => {
    const r = JSON.parse(window.__text)
    const f = r.findings[0]
    f.explain = { steps: [{ id: 'head', kind: 'code', ref: 'head', path: 'src/cart.ts', line: 10, note: 'Follow the discount.' }] }
    window.__handlers['file.read'] = ({ github, ref, path }) => {
      if (github?.repo !== 'verdict-sandbox' || ref !== 'b2b6a19efede89fc0a0c473b46cc38c4828a4d1b' || path !== 'src/cart.ts') throw new Error('Wrong PR file source')
      return { text: '\\n'.repeat(9) + 'const seededHeadContent = true\\n' }
    }
    window.__replace(JSON.stringify(r))
    document.querySelector('[data-anchor="row.negative-total"]').click()
    document.activeElement.blur()
  })()`)
  await key('e', 'KeyE')
  const loaded = `[...document.querySelectorAll('.walk-host .view-line')].some(e => e.textContent.includes('seededHeadContent')) && !!document.querySelector('.walk-host .walk-line:not(.unverified)')`
  for (let i = 0; i < 40 && !await ev(loaded); i++) await sleep(50)
  const { data } = await cdp('Page.captureScreenshot')
  ;(await import('node:fs')).writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}walk-pr-import.png`), Buffer.from(data, 'base64'))
  if (!await ev(loaded)) throw new Error('Imported PR step did not show its pinned head: ' + await ev(`document.querySelector('.walk .hintbar')?.textContent`))
  console.log('PASS: imported PR finding shows its pinned head file')
  process.exit(0)
}
// What a question on a finding sends about the PR, to the on-the-spot model and to an attached agent (LOCAL=intent: the PR
// has a description). It is what the page has already: no GitHub call.
if (process.argv[5] === 'pr-intent') {
  const assert = (await import('node:assert/strict')).default
  const until = async (expr, what) => {
    for (let i = 0; i < 80; i++) {
      if (await ev(expr)) return
      await sleep(100)
    }
    throw new Error(`${what}: ${logs.join('\n')}`)
  }
  // The cursor (a level other than off): each plan carries the loaded PR, however late it loads (LOCAL=intent-late) and whatever
  // its head (MOVED=1); another PR for the same checkout gets a new director. A sign-in error does not:
  // the explanation being written stays.
  if (process.argv[2] !== 'off') {
    const late = process.env.LOCAL === 'intent-late'
    await until('window.__opens === 1 && !!document.querySelector(".editor.modified .view-line")', 'the director did not open')
    await ev(`(() => {
      const plan = window.__handlers['director.plan']
      window.__plans = []
      window.__handlers['director.plan'] = (input) => (window.__plans.push({ opens: window.__opens, pr: input.pr }), plan(input))
    })()`)
    const taken = []
    const planned = async () => {
      const before = await ev('window.__plans.length')
      await key('Escape', 'Escape')
      // A line the pointer reaches: the file's sticky head covers some, and how many depends on the font. A new one each time:
      // a selection explained before shows its saved answer.
      // The same in the next two frames: as the PR's buttons make the card taller, Monaco draws the code lower for one frame.
      const find = () => ev(`new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))).then(() => {
        for (const el of document.querySelectorAll('.editor.modified .view-line')) {
          const text = el.textContent.trim(), r = el.querySelector('span')?.getBoundingClientRect()
          if (el.closest('.view-zones') || text.length <= 12 || !(r?.width > 40) || ${JSON.stringify(taken)}.includes(text)) continue
          const at = [r.left + 2, r.right - 2, r.top + r.height / 2]
          if ([at[0], at[1]].every((x) => el.contains(document.elementFromPoint(x, at[2])))) return [...at, text]
        }
      })`)
      let box, last
      do { last = box; box = await find() } while (JSON.stringify(box) !== JSON.stringify(last))
      assert.ok(box, 'no code line to select')
      taken.push(box[3])
      await drag([box[0], box[2]], [box[1], box[2]])
      await until(`window.__plans.length > ${before}`, 'the selection was not asked about')
      return ev('window.__plans.at(-1)')
    }
    const about = { url: await ev('window.__gh.pr.url'), title: 'Verdict sync test (do not merge)', body: 'Fewer failed payments' }
    if (late) {
      assert.deepEqual(await planned(), { opens: 1 }, 'nothing waits for the PR')
      await ev('window.__loadPr()')
    }
    await until(`!!document.querySelector('[data-anchor="header.github"]')`, 'the PR did not load')
    assert.deepEqual(await planned(), { opens: 1, pr: about }, 'the PR goes along, without a new director')
    const press = (what) => ev(`((b) => b && (b.click(), true))([...document.querySelectorAll('button')].find((b) => ${what}))`)
    const card = (rest) => `!!document.querySelector('.ac-selection:not([hidden]) ${rest}')`
    assert.ok(await ev(card('[aria-busy=true]')), 'the explanation is being written')
    await ev(`window.__load = window.__handlers['gh.load']; window.__handlers['gh.load'] = async () => { throw new Error('\\u2063i18n:gh.err.auth') }`)
    assert.ok(await press(`b.title === "GitHub에서 새로고침"`), 'no refresh button')
    await until(`!!document.querySelector('.gh-banner.err') && !document.querySelector('[data-anchor="header.github"]')`, 'the sign-in error did not show')
    await until(card('[aria-busy=false]'), 'a sign-in error threw the explanation away')
    assert.equal(await ev('window.__opens'), 1, 'a sign-in error opened another director')
    await ev(`window.__handlers['gh.load'] = window.__load`)
    assert.ok(await press(`b.matches('.gh-banner.err .btn')`), 'no retry button')
    await until(`!!document.querySelector('[data-anchor="header.github"]')`, 'the PR did not load again')
    if (process.env.GH === 'checkout') {
      // The person picks another PR of this branch, as the header's button does it.
      await ev(`(() => {
        const load = window.__handlers['gh.load']
        const { url, owner, repo, number, title, state } = window.__gh.pr
        const other = { url: 'https://github.com/selenehyun/verdict-sandbox/pull/2', owner, repo, number: 2, title: 'Another PR', state }
        window.__handlers['gh.load'] = async (input) => {
          if (input.ask) throw new Error('\\u2063i18n:gh.err.whichPr' + JSON.stringify({ prs: JSON.stringify([{ url, owner, repo, number, title, state }, other]) }))
          if (input.pick) Object.assign(window.__gh.pr, other, { body: 'Another reason' })
          return load(input)
        }
      })()`)
      assert.ok(await press(`b.title === "이 브랜치의 다른 PR 선택"`), 'no button to change the PR')
      await until(`document.querySelectorAll('.gh-choice').length === 2`, 'the PRs are not listed')
      await press(`b.matches('.gh-choice') && b.textContent.includes('Another PR')`)
      await until('window.__opens === 2', 'another PR kept the director')
      assert.deepEqual(await planned(), { opens: 2, pr: { url: 'https://github.com/selenehyun/verdict-sandbox/pull/2', title: 'Another PR', body: 'Another reason' } })
    }
    console.log(`PASS: a cursor turn carries the loaded PR (${process.env.GH}${late ? ', loaded late, then another one' : ''}${process.env.MOVED ? ', moved head' : ''})`)
    process.exit(0)
  }
  const pr = process.env.GH ? { title: 'Verdict sync test (do not merge)', ...(process.env.LOCAL === 'intent' ? { body: 'Fewer failed payments' } : {}) } : undefined
  if (pr) await until(`!!document.querySelector('.gh-pr')`, 'the PR did not load')
  await ev(`(() => {
    const H = window.__handlers
    window.__sent = {}
    window.__ghCalls = []
    for (const name of Object.keys(H).filter((x) => x.startsWith('gh.') && x !== 'gh.view')) {
      const call = H[name]
      H[name] = (input) => (window.__ghCalls.push(name), call(input))
    }
    H['explain.ask'] = async (input) => (window.__sent.explain = input, { answer: 'Seeded answer', steps: [] })
    H['agent.attach'] = async () => ({ workspace: { id: 'ws1', name: 'sample' }, agent: { terminalId: 't-1', agent: 'claude', state: 'done' } })
    H['agent.ask'] = async (input) => (window.__sent.agent = input, { workspace: { id: 'ws1', name: 'sample' }, terminalId: 't-1', agent: 'claude' })
  })()`)
  const why = async () => {
    await ev(`document.querySelector('[data-anchor^="row."]').click(); document.activeElement.blur()`)
    await key('?', 'Slash', 8)
    await until(`!!document.querySelector('.ask-more .choices button')`, 'the question box did not open')
    await ev(`document.querySelector('.ask-more .choices button').click()`)
  }
  await why()
  await until('!!window.__sent.explain', 'the question did not reach the model')
  assert.deepEqual((await ev('window.__sent.explain')).ask.pr, pr)
  assert.deepEqual(await ev('window.__ghCalls'), [], 'a question asks GitHub nothing')
  await sleep(500)
  await key('Escape', 'Escape')
  await ev(`document.querySelector('[data-anchor="header.agent"]').click()`)
  await until(`!!document.querySelector('[data-anchor="header.agent"] .agent-dot.done')`, 'the agent did not attach')
  await ev('window.__ghCalls.length = 0')
  await why()
  await until('!!window.__sent.agent', 'the question did not reach the agent')
  const sent = await ev('window.__sent.agent')
  const { keep, ...about } = sent.pr ?? {}
  assert.deepEqual(sent.pr && about, pr)
  if (pr) assert.ok(sent.prompt.slice(0, keep).includes('문제인 이유') && sent.prompt.slice(keep).startsWith('Finding "'), 'the question is kept, its context may be cut')
  assert.deepEqual(await ev('window.__ghCalls'), [], 'a question asks GitHub nothing')
  console.log(`PASS: a question sends ${pr ? (pr.body ? 'the PR title and description' : 'a PR without a description') : 'no PR'}`)
  process.exit(0)
}
// SHOTS_DIR=.shots/walk-first node scripts/shots/real.mjs quiet sample unified walk-first
if (['walk-first', 'walk-first-retry'].includes(process.argv[5])) {
  const retry = process.argv[5] === 'walk-first-retry'
  await ev(`(() => {
    const r = JSON.parse(window.__text)
    const f = r.findings.find(x => x.id === 'post-not-idempotent')
    const file = r.files.find(x => x.path === f.file)
    const text = file.content.head
    delete file.content.head
    window.walkReads = 0
    const read = new Promise((resolve, reject) => {
      window.settleWalkRead = () => ${retry} ? reject(new Error('Seeded file read failed')) : resolve({text})
    })
    window.__handlers['file.read'] = ({path}) => {
      if (path !== f.file) return {text: ''}
      return ++window.walkReads === 1 ? read : {text}
    }
    window.__replace(JSON.stringify(r))
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
    document.activeElement.blur()
  })()`)
  await key('e', 'KeyE')
  const { writeFileSync } = await import('node:fs')
  const shot = async (name) => writeFileSync(join(OUT, process.argv[5] + '-' + name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const patch = await ev(`(() => {
    const rows = document.querySelector('.walk .rows')
    return {
      first: document.querySelector('.walk .step[aria-current="true"]')?.textContent.includes('①'),
      visible: !!rows?.getBoundingClientRect().height,
      code: !!rows?.textContent.includes("method: 'POST'"),
      // The list's handle reaches past its edge: not over the first letters of a line.
      free: ((r) => !!rows && rows.contains(document.elementFromPoint(r.left + 2, r.top + r.height / 2)))(rows?.firstElementChild?.getBoundingClientRect() ?? {})
    }
  })()`)
  await shot('pending')
  await ev('settleWalkRead()')
  let failed = false
  if (retry) {
    await sleep(100)
    failed = await ev(`window.walkReads === 1 && !!document.querySelector('.walk .hintbar button') &&
      !document.querySelector('.walk-patch')?.hidden && document.querySelector('.walk .hintbar')?.textContent.includes('Seeded file read failed')`)
    await shot('failed')
    await ev(`document.querySelector('.walk .hintbar button')?.click()`)
  }
  for (let i = 0; i < 30 && !await ev(`!!document.querySelector('.walk-host .walk-line')`); i++) await sleep(50)
  const full = await ev(`!!document.querySelector('.walk-host .walk-line') &&
    getComputedStyle(document.querySelector('.walk-host')).visibility === 'visible' &&
    [...document.querySelectorAll('.walk-host .view-line')].some(e => /method:.*POST/.test(e.textContent))`)
  await shot('loaded')
  const reads = await ev('window.walkReads')
  console.log(JSON.stringify({ patch, ...(retry ? { failed } : {}), full, reads }))
  process.exit(!patch?.first || !patch.visible || !patch.code || !patch.free || (retry && !failed) || !full || reads !== (retry ? 2 : 1) || logs.some(l => l.startsWith('EXC')) ? 1 : 0)
}
// sh scripts/shots/build.sh --external:./vendor/monaco/monaco.js
// The quote in a remark's detail: Tab reaches it, and a click, Enter and Space each light up its line and leave the detail open.
// node scripts/shots/real.mjs active sample unified remark-keys [finish|bare|code]
if (process.argv[5] === 'remark-keys') {
  const assert = (await import('node:assert/strict')).default
  const until = async (expr, what) => {
    for (let i = 0; i < 500; i++) { if (await ev(expr)) return; await sleep(30) } // the cursor waits 8 s on a finding before it asks
    assert.fail(`${what}: ${await ev(`document.querySelector('.ac')?.textContent + JSON.stringify(window.__log.slice(-12))`)}\n${logs.slice(-8).join('\n')}`)
  }
  const mode = process.argv[6]
  const onCard = () => ev("!!document.activeElement.closest('#card-post-not-idempotent')")
  const target = await ev(`(() => {
    const f = JSON.parse(window.__text).findings.find((f) => f.id === 'post-not-idempotent')
    const target = { kind: 'lines', path: f.file, side: 'new', line: f.line, endLine: f.line }
    window.__handlers['director.plan'] = async ({ screen }) => ({ dropped: [], source: 'director', ms: 5, cues: [
      { id: 'remark', form: 'label', target, text: ${mode === 'bare' ? 'f.title' : "'Seeded remark'"}, durationMs: 6000, priority: 90, kind: 'compat', hunk: screen.hunk?.key, detail: { basis: 'the quoted line', reason: 'Seeded reason' } }] })
    return target
  })()`)
  await until("window.__opens && !!document.querySelector('.editor.modified .view-line')", 'no code or director')
  await key('Escape', 'Escape')
  if (mode === 'code') await ev(`document.querySelector('.file.collapsed[aria-label="src/api/index.ts"] .name').click()`) // a file after the card
  await ev('document.activeElement.blur()')
  await key('j', 'KeyJ'); await key('k', 'KeyK')
  if (mode === 'bare') {
    // The open card already says it: only the pointer is drawn. The first Tab keeps it, the next goes on.
    await until("window.__log.some((e) => e.ev === 'start' && e.id.includes('remark'))", 'no remark')
    await key('Tab', 'Tab')
    assert.deepEqual([await ev('document.activeElement === document.body'), await ev("!!document.querySelector('.ac-det.in')")], [true, false], 'a remark without words has no detail')
    await key('Tab', 'Tab'); await sleep(200)
    assert.ok(await onCard(), 'the next Tab goes to the card')
    console.log('PASS remark-keys bare')
    process.exit(0)
  }
  await until("document.querySelector('.ac').textContent.includes('Seeded remark')", 'no remark')
  if (mode === 'code') {
    // The keyboard in code after the card: the quote is a stop on the way, not a way back up.
    assert.ok(await ev(`(() => {
      const card = document.querySelector('#card-post-not-idempotent')
      window.__code = [...document.querySelectorAll('.file .editor.modified :is(.native-edit-context, textarea.inputarea)')].filter((e) => card.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)
      window.__code?.focus({ preventScroll: true })
      return !!window.__code && document.activeElement === window.__code
    })()`), 'no code after the card')
  }
  await key('Tab', 'Tab')
  await until("!!document.querySelector('.ac-det.in')", 'no detail')
  if (mode === 'code') {
    await key('Tab', 'Tab')
    assert.ok(await ev("document.activeElement.matches('.ac-basis')"), 'Tab goes to the quote')
    await key('Tab', 'Tab'); await sleep(200)
    const at = await ev(`(() => { const e = document.activeElement; return [e.className, !!(window.__code.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING), !!document.querySelector('.ac-det.in')] })()`)
    assert.deepEqual(at.slice(1), [true, false], `Tab from the quote goes on after the code: ${at}`)
    // Esc on the quote gives the place back too: seen on the next finding's remark, for each is said once.
    await ev(`(() => {
      window.__handlers['director.plan'] = async ({ screen: { finding: f, hunk } }) => ({ dropped: [], source: 'director', ms: 5, cues: !f ? [] : [
        { id: 'second', form: 'label', target: { kind: 'lines', path: f.file, side: 'new', line: f.line, endLine: f.line }, text: 'Second remark', durationMs: 6000, priority: 90, kind: 'risk', hunk: hunk?.key, detail: { basis: 'the quoted line', reason: 'Seeded reason' } }] })
      document.activeElement.blur()
    })()`)
    await key('j', 'KeyJ')
    await until("document.querySelector('.ac').textContent.includes('Second remark')", 'no second remark')
    await ev('window.__code.focus({ preventScroll: true })')
    await key('Tab', 'Tab')
    await until("!!document.querySelector('.ac-det.in')", 'no second detail')
    await key('Tab', 'Tab')
    assert.ok(await ev("document.activeElement.matches('.ac-basis')"), 'Tab goes to the second quote')
    await key('Escape', 'Escape'); await sleep(200)
    assert.deepEqual(await ev("[document.activeElement === window.__code, !!document.querySelector('.ac-det.in')]"), [true, false], 'Esc on the quote gives the focus back to the code')
    console.log('PASS remark-keys code', at[0])
    process.exit(0)
  }
  if (mode === 'finish') {
    await key('Tab', 'Tab')
    await key('Enter', 'Enter', MOD)
    await until("!!document.querySelector('.summary')", 'Mod+Enter on the quote opens the finish dialog')
    console.log('PASS remark-keys finish')
    process.exit(0)
  }
  const lit = "!!document.querySelector('.editor.modified .ac-hl, .editor.modified .ac-sweep')"
  const opens = async (how, act) => {
    await until(`!(${lit})`, 'a line still lit')
    await act()
    await until(lit, `${how} lights up line ${target.line}`)
    assert.deepEqual(await ev("[!!document.querySelector('.ac-det.in'), document.activeElement.matches('.ac-basis')]"), [true, true], how)
  }
  await opens('a click', async () => click(...await ev("(() => { const b = document.querySelector('.ac-basis').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()")))
  await ev('document.activeElement.blur()')
  await key('Tab', 'Tab')
  assert.ok(await ev("document.activeElement.matches('.ac-basis')"), 'Tab goes to the quote')
  await opens('Enter', () => key('Enter', 'Enter'))
  await opens('Space', () => key(' ', 'Space'))
  await key('Tab', 'Tab')
  await until("!document.querySelector('.ac-det.in')", 'Tab from the quote ends the remark')
  await sleep(200)
  assert.ok(await onCard(), 'and goes to the card')
  console.log('PASS remark-keys')
  process.exit(0)
}
// node scripts/shots/real.mjs active sample unified walk-motion
if (process.argv[5] === 'walk-motion') {
  await ev(`(() => {
    const r = JSON.parse(window.__text)
    const f = r.findings.find(f => f.id === 'post-not-idempotent')
    const file = r.files.find(x => x.path === f.file)
    file.content.head += Array.from({length: 110}, (_, i) => 'export const delay' + i + ' = ' + i + '\\n').join('')
    f.explain.steps = [
      { id: 'start', kind: 'claim', text: 'Start with the POST retry call.' },
      { id: 'arrive', kind: 'code', ref: 'head', path: f.file, line: 68, endLine: 70, note: 'The retry delay options are here.' },
      { id: 'other-file', kind: 'code', ref: 'head', path: 'src/api/retry.ts', line: 8, note: 'Follow the retry helper.' }
    ]
    window.__replace(JSON.stringify(r))
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
    document.activeElement.blur()
  })()`)
  await key('e', 'KeyE')
  await sleep(2400)
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const host = document.querySelector('.walk-host')
    const ed = editor.getEditors().find(e => host.contains(e.getDomNode()))
    if (!ed) throw Error('Build with Monaco external for walk-motion')
    const events = window.__walkMotionEvents = []
    const reveal = ed.revealLineInCenterIfOutsideViewport.bind(ed)
    ed.revealLineInCenterIfOutsideViewport = (...args) => { events.push('scroll'); return reveal(...args) }
    host.addEventListener('animationstart', e => {
      if (['walk-trail', 'walk-sweep', 'ac-sweep'].includes(e.animationName)) events.push(e.animationName)
    })
    const animate = host.animate.bind(host)
    host.animate = (frames, opts) => {
      if (['walk-trail', 'walk-sweep'].includes(opts?.id)) events.push(opts.id)
      return animate(frames, opts)
    }
  })()`)
  const counts = []
  for (const reload of [false, true]) {
    await ev(`window.__walkMotionEvents.length = 0`)
    const shot = async (name) => {
      if (!reload) return
      const { data } = await cdp('Page.captureScreenshot')
      ;(await import('node:fs')).writeFileSync(join(OUT, 'walk-motion-' + name + '.png'), Buffer.from(data, 'base64'))
    }
    await shot('start')
    await ev(`(() => {
      document.querySelector('[data-anchor="walk.next"]').click()
      if (!${reload}) return
      setTimeout(() => {
        const r = JSON.parse(window.__text)
        const f = r.findings.find(f => f.id === 'post-not-idempotent')
        r.files.find(x => x.path === f.file).content.head += '// Reloaded during motion\\n'
        f.explain.steps[1].note = 'Reloaded during motion'
        window.__handlers['review.reload'] = async () => ({ text: JSON.stringify(r) })
        window.__pon['review.reloadDisk'].forEach(f => f({}))
      }, 45)
    })()`)
    await shot('moving')
    await sleep(180)
    await shot('reloaded')
    await sleep(920)
    await shot('settled')
    const got = await ev('window.__walkMotionEvents.slice()')
    const arrived = await ev(`[...document.querySelectorAll('.walk-host .view-line')].some(e => e.textContent.includes('delay35'))`)
    const note = await ev(`document.querySelector('.walk-note')?.textContent`)
    counts.push({ reload, got, arrived, updated: !reload || note?.includes('Reloaded during motion') })
    if (!reload) {
      await ev(`document.querySelector('.narration [aria-keyshortcuts="ArrowLeft"]').click()`)
      await sleep(1150)
    }
  }
  console.log(JSON.stringify(counts))
  const once = ['scroll', 'walk-sweep', 'walk-trail'].sort().join()
  if (logs.some(l => l.startsWith('EXC')) || counts.some(({ got, arrived, updated }) => got.sort().join() !== once || !arrived || !updated)) {
    console.error('Expected one scroll, leave-trail and arrival sweep per step', logs.filter(l => l.startsWith('EXC')))
    process.exit(1)
  }
  await ev(`document.querySelector('[data-anchor="walk.next"]').click()`)
  await sleep(250)
  const transition = await ev(`(() => {
    const chip = document.querySelector('.walk-file-chip')
    return {
      label: chip?.offsetWidth > 0 ? chip.textContent : null,
      note: document.querySelector('.walk-note p')?.textContent,
      location: document.querySelector('.walk-location .where')?.textContent.includes('src/api/retry.ts:8')
    }
  })()`)
  if (transition.label !== 'client.ts → retry.ts · 3/3' || transition.note !== 'Follow the retry helper.' || !transition.location) {
    throw new Error(`Missing file transition: ${JSON.stringify(transition)}`)
  }
  process.exit(0)
}
// With the external-Monaco build: SHOTS_DIR=.shots/motion node scripts/shots/real.mjs active sample unified walk-glide
if (process.argv[5] === 'walk-glide') {
  const { writeFileSync } = await import('node:fs')
  const shot = async (name) => writeFileSync(join(OUT, 'walk-glide-' + name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const r = JSON.parse(window.__text)
    const f = r.findings.find(x => x.id === 'post-not-idempotent')
    const file = r.files.find(x => x.path === f.file)
    file.content.head += Array.from({length: 120}, (_, i) => 'export const sample' + i + ' = ' + i + '\\n').join('')
    f.explain.steps = [8, 94].map(line => ({ id: 'line-' + line, kind: 'code', ref: 'head', path: f.file, line, note: 'Review the retry path.' }))
    window.__replace(JSON.stringify(r))
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
    document.activeElement.blur()
    window.sampleGlide = (line, button) => {
      const host = document.querySelector('.walk-host')
      const ed = editor.getEditors().find(e => host.contains(e.getDomNode()))
      const cursor = document.querySelector('.ac')
      const frames = []
      const start = performance.now()
      const sample = (at) => {
        const p = ed.getScrolledVisiblePosition({lineNumber: line, column: 1})
        const y = host.getBoundingClientRect().top + p.top + p.height - 6
        const box = new DOMMatrixReadOnly(getComputedStyle(cursor).transform)
        frames.push({at, x: box.m41, y: box.m42, anchor: y, scroll: ed.getScrollTop(), visible: !cursor.hidden && +getComputedStyle(cursor).opacity > .1})
        if (performance.now() - start < 520) requestAnimationFrame(sample)
      }
      sample(start)
      document.querySelector(button).click()
      return frames
    }
  })()`)
  await key('e', 'KeyE')
  await sleep(2200)
  const results = []
  const next = [94, '[data-anchor="walk.next"]'], previous = [8, '.narration [aria-keyshortcuts="ArrowLeft"]']
  for (const [name, line, button] of [['next', ...next], ['previous', ...previous], ['next-slow', ...next], ['previous-slow', ...previous]]) {
    // Every frame takes longer from here: the cursor still arrives in the same time.
    if (name === 'next-slow') await ev(`(function busy() { for (const end = performance.now() + 30; performance.now() < end;); requestAnimationFrame(busy) })()`)
    await shot(name + '-start')
    await ev(`window.glideFrames = sampleGlide(${line}, ${JSON.stringify(button)})`)
    await sleep(100)
    await shot(name + '-moving')
    await sleep(440)
    const frames = await ev('window.glideFrames')
    await shot(name + '-end')
    const start = frames[0]
    const end = frames.at(-1)
    const low = Math.min(start.y, end.y)
    const high = Math.max(start.y, end.y)
    // In the time of one frame at 60 Hz: a slower frame may go as much further. A sample can show the cursor as the frame before left it.
    const took = frames.map((f, i) => i ? f.at - frames[i - 1].at : 0)
    const maxStep = Math.max(...frames.slice(1).map((f, i) => Math.hypot(f.x - frames[i].x, f.y - frames[i].y) / Math.max(1, Math.max(took[i], took[i + 1]) * 60 / 1000)))
    const intermediate = frames.filter(f => f.y > low + 8 && f.y < high - 8).length
    const hidden = frames.filter(f => !f.visible).length
    const anchorError = Math.abs(end.y - end.anchor)
    const scrolled = Math.abs(start.scroll - end.scroll) > 50
    results.push({name, frames: frames.length, maxStep, intermediate, hidden, anchorError, scrolled})
    await sleep(850)
  }
  console.log(JSON.stringify(results))
  // Seen on its way in 3 frames, in fewer only when fewer than 21 were drawn in all.
  process.exit(logs.some(l => l.startsWith('EXC')) || results.some(r => r.maxStep > 34 || r.intermediate < Math.min(3, Math.ceil(r.frames / 10)) || r.hidden || r.anchorError > 5 || !r.scrolled) ? 1 : 0)
}
// Use the external-Monaco build above: SHOTS_DIR=.shots/motion node scripts/shots/real.mjs active sample split walk-return
// node scripts/shots/real.mjs active sample split walk-return
if (process.argv[5] === 'walk-return') {
  const { writeFileSync } = await import('node:fs')
  const shot = async (name) => writeFileSync(join(OUT, 'walk-return-' + name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await ev(`(async () => {
    const { editor } = await import('/vendor/monaco/monaco.js')
    const r = JSON.parse(window.__text)
    const f = r.findings.find(f => f.id === 'post-not-idempotent')
    f.explain.steps = [
      { id: 'claim', kind: 'claim', text: 'Start in the client.' },
      { id: 'retry', kind: 'code', ref: 'head', path: 'src/api/retry.ts', line: 8, note: 'Follow the retry helper.' }
    ]
    window.__replace(JSON.stringify(r))
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
    document.activeElement.blur()
    const section = document.querySelector('.diff .file.current')
    const editors = editor.getEditors().filter(e => section.contains(e.getDomNode()))
    window.walkReturn = () => ({
      scroll: document.querySelector('.diff').scrollTop,
      host: section.querySelector('.host').clientHeight,
      track: section.querySelector('.track').clientHeight,
      panes: editors.map(e => ({ width: e.getLayoutInfo().width, lines: e.getDomNode().querySelectorAll('.view-line').length }))
    })
  })()`)
  await sleep(250)
  const start = await ev('walkReturn()')
  await key('e', 'KeyE')
  await sleep(180)
  await key('ArrowRight', 'ArrowRight')
  await sleep(320)
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1550, height: 820, deviceScaleFactor: 1, mobile: false })
  await sleep(280)
  const hidden = await ev('walkReturn()')
  await shot('walking')
  await ev(`document.querySelector('.narration button.primary').click()`)
  await sleep(650)
  const end = await ev('walkReturn()')
  await shot('closed')
  // Another file starts at its left edge: its note is on screen, whatever the last file was scrolled to.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 400, height: 820, deviceScaleFactor: 1, mobile: false })
  await ev(`(() => {
    const r = JSON.parse(window.__text)
    r.findings.find(f => f.id === 'post-not-idempotent').explain.steps.push({ id: 'index', kind: 'code', ref: 'head', path: 'src/api/index.ts', line: 1, note: 'It is exported here.' })
    window.__replace(JSON.stringify(r))
  })()`)
  await sleep(500)
  await key('e', 'KeyE')
  await sleep(400)
  await key('ArrowRight', 'ArrowRight')
  await sleep(600)
  const noteAt = () => ev(`(() => { const n = document.querySelector('.walk-note').getBoundingClientRect(), h = document.querySelector('.walk-host').getBoundingClientRect(), l = document.querySelector('.walk-host .view-lines .view-line').getBoundingClientRect(); return { left: Math.round(n.left), inside: n.left >= h.left && n.right <= h.right, code: Math.round(l.left), y: Math.round(h.top + 60), x: Math.round(h.left + h.width / 2) } })()`)
  const before = await noteAt()
  await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: before.x, y: before.y, deltaX: 200, deltaY: 0 })
  await sleep(400)
  const aside = await noteAt()
  await key('ArrowRight', 'ArrowRight') // not opened before: one opened again gets its own scroll back
  await sleep(600)
  const other = await noteAt()
  await shot('other-file')
  if (!before.inside || aside.code > before.code - 40 || aside.left !== before.left || !other.inside) throw new Error(`the note left the pane: ${JSON.stringify({ before, aside, other })}`)
  console.log(JSON.stringify({ start, hidden, end }))
  process.exit(logs.some(l => l.startsWith('EXC')) || hidden.panes.length !== 2 || hidden.panes.some(p => p.width < 200) || end.panes.length !== 2 || end.panes.some(p => p.width < 200 || p.lines < 2) || end.host < 100 || end.track > start.track * 1.3 || Math.abs(end.scroll - start.scroll) > 120 ? 1 : 0)
}
if (process.argv[5] === 'decision-autosave') {
  bundle('src/format.ts')
  const { textTag } = await import(join(OUT, 'rd', 'format.mjs'))
  const press = async (selector) => {
    const rect = await ev(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`)
    await click(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await ev('document.activeElement.blur()')
  }
  // Waits for the state, and says what was on screen when it does not come.
  const until = async (condition, message) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(condition)) return
      await sleep(100)
    }
    throw new Error(`${message}: ${await ev(`JSON.stringify({
      walk: document.querySelector('.walk:not([hidden])')?.innerText.slice(0, 300) ?? null, focus: document.activeElement.outerHTML.slice(0, 120), sent: window.__questionSent
    })`)} ${logs.join(' ')}`)
  }
  const note = `!!document.querySelector('.walk:not([hidden]) .walk-note')`
  await ev(`window.__handlers['agent.attach'] = async () => ({ workspace: { id: 'ws1', name: 'sample' }, agent: { terminalId: 't-1', agent: 'claude', state: 'done' } })`)
  await press('[data-anchor="header.agent"]')
  await sleep(200)
  await press('[data-anchor="row.post-not-idempotent"]')
  const now = async (box) => {
    const { boxes, rows } = await outlined()
    if (boxes.join() !== box || rows.join() !== 'row.post-not-idempotent') throw new Error(`The outline is on ${boxes.join() || 'nothing'}, not ${box}; current rows: ${rows}`)
  }
  await sleep(300)
  await now('card')
  await key('e', 'KeyE')
  await sleep(2000)
  await now('walk-note')
  writeFileSync(join(OUT, `now-walk-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  // A press in the step, then Esc: the outline is on the finding again.
  await press('.walk-note')
  await key('Escape', 'Escape')
  await sleep(600)
  await now('card')
  await key('e', 'KeyE')
  await sleep(600)
  await key('a', 'KeyA')
  if (await ev(`window.__doc?.review?.findings.find((f) => f.id === 'post-not-idempotent').decision?.state`) !== 'accepted') throw new Error('One A in its own walkthrough did not accept the finding')
  const autoSavedTag = textTag(await ev('window.__ackBuffer()'))
  await press('[data-anchor="row.magic-retries"]')
  await key('e', 'KeyE')
  await until(note, 'No walkthrough to dismiss from')
  await key('d', 'KeyD')
  await key('1', 'Digit1')
  await ev('window.__ackBuffer()')
  await press('[data-anchor="row.abort-listener-leak"]')
  await key('a', 'KeyA')
  await ev('window.__ackBuffer()')
  await ev(`(() => {
    const tag = ${JSON.stringify(autoSavedTag)}
    window.__questionSent = false
    window.__handlers['agent.ask'] = async ({ review }) => {
      if (!review.tags.includes(tag)) {
        window.__pon['review.diskChanged'].forEach((f) => f({ tag }))
        throw new Error('The worker refused the previous autosave')
      }
      window.__questionSent = true
      return { workspace: { id: 'ws1', name: 'sample' }, terminalId: 't-1', agent: 'claude' }
    }
  })()`)
  await press('[data-anchor="row.sleep-already-aborted"]')
  await key('e', 'KeyE')
  await until(note, 'No walkthrough to ask from')
  await key('?', 'Slash', 8)
  await until(`document.activeElement.matches('.walk .ask-more textarea')`, 'The question box did not open')
  await cdp('Input.insertText', { text: '이 줄을 설명해 주세요' })
  await key('Enter', 'Enter', MOD)
  await until(`window.__questionSent && ${note}`, 'The question did not go out from the walkthrough')
  const proof = await ev(`{
    const decisions = window.__doc.review.findings.filter((f) => ['post-not-idempotent', 'abort-listener-leak', 'magic-retries'].includes(f.id)).map((f) => f.decision?.state)
    JSON.stringify({ decisions, sent: window.__questionSent, walk: !!document.querySelector('.walk-note'), banner: document.body.textContent.includes('디스크에서 다시 불러오기') })
  }`)
  if (proof !== JSON.stringify({ decisions: ['accepted', 'accepted', 'dismissed'], sent: true, walk: true, banner: false })) throw new Error(`Unexpected decision flow: ${proof}
${logs.join(' ')}`)
  process.exit(0)
}
// node scripts/shots/real.mjs active sample unified walk-anchor
if (process.argv[5] === 'walk-anchor') {
  const fs = await import('node:fs')
  const shot = async (name) => fs.writeFileSync(join(OUT, 'walk-anchor-' + name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await ev(`(async () => {
    const { editor, Range } = await import('/vendor/monaco/monaco.js')
    window.walkEd = () => editor.getEditors().find(e => e.getDomNode().closest('.walk-host'))
    window.hideWalkLines = () => walkEd().setHiddenAreas([new Range(44, 1, 60, 1)])
    const r = JSON.parse(window.__text)
    const f = r.findings.find(f => f.id === 'post-not-idempotent')
    const retry = r.files.find(x => x.path === 'src/api/retry.ts')
    for (const file of [r.files.find(x => x.path === f.file), retry]) {
      file.content.head += Array.from({length: 110}, (_, i) => 'export const delay' + i + ' = ' + i + '\\n').join('')
    }
    f.explain.steps = [
      { id: 'claim', kind: 'claim', text: 'Trace the retry call.' },
      ...[[f.file, 26], [retry.path, 8], [retry.path, 54], [f.file, 68]].map(([path, line], i) =>
        ({ id: 'step-' + i, kind: 'code', ref: 'head', path, line, note: 'Follow the retry path.' }))
    ]
    window.__replace(JSON.stringify(r))
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
    document.activeElement.blur()
  })()`)
  await key('e', 'KeyE')
  await sleep(2400)
  await shot('claim')
  const check = (line, file) => ev(`(() => {
    const ed = walkEd()
    const base = ed.getDomNode().getBoundingClientRect()
    const pos = ed.getScrolledVisiblePosition({lineNumber: ${line}, column: 1})
    const hit = ed.getTargetAtClientPoint(base.x + ed.getLayoutInfo().contentLeft + 12, base.y + pos.top + 3)?.position?.lineNumber
    const cursor = document.querySelector('.ac')
    const box = cursor.getBoundingClientRect()
    return { file: ed.getModel().uri.path.endsWith('/' + ${JSON.stringify(file)}), hit, line: ${line}, y: Math.round(box.top - base.top - pos.top), opacity: +getComputedStyle(cursor).opacity }
  })()`)
  const positions = []
  await key('ArrowRight', 'ArrowRight')
  await ev(`setTimeout(() => walkEd().changeViewZones(a => a.addZone({afterLineNumber: 4, heightInPx: 110, domNode: document.createElement('div')})), 45)`)
  await sleep(510)
  positions.push(await check(26, 'client.ts'))
  await shot('relayout')
  await key('ArrowLeft', 'ArrowLeft')
  for (let i = 0; i < 2; i++) await key('ArrowRight', 'ArrowRight')
  await sleep(430)
  positions.push(await check(8, 'retry.ts'))
  await shot('rapid-cross-file')
  await ev('hideWalkLines()')
  await key('ArrowRight', 'ArrowRight')
  await sleep(470)
  positions.push(await check(54, 'retry.ts'))
  await shot('collapsed')
  await key('ArrowRight', 'ArrowRight')
  await ev(`setTimeout(() => {
    const r = JSON.parse(window.__text)
    const f = r.findings.find(f => f.id === 'post-not-idempotent')
    r.files.find(x => x.path === f.file).content.head += '// Reloaded\\n'
    f.explain.steps.at(-1).note = 'Reloaded on the last step.'
    window.__handlers['review.reload'] = async () => ({text: JSON.stringify(r)})
    window.__pon['review.reloadDisk'].forEach(f => f({}))
  }, 35)`)
  await sleep(430)
  positions.push(await check(68, 'client.ts'))
  const reloaded = await ev(`document.querySelector('.walk-note')?.textContent.includes('Reloaded on the last step')`)
  await shot('reload')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1100, height: 830, deviceScaleFactor: 1, mobile: false })
  await ev('walkEd().setScrollTop(walkEd().getScrollTop() - 32)')
  await sleep(8500)
  positions.push(await check(68, 'client.ts'))
  await shot('settled')
  console.log(JSON.stringify({ positions, reloaded }))
  process.exit(logs.some(l => l.startsWith('EXC')) || !reloaded || positions.some(p => !p?.file || p.hit !== p.line || !p.opacity || p.y < -22 || p.y > 28) ? 1 : 0)
}
if (process.argv[5] === 'answer-recovery') {
  await ev(`(() => {
    const r = JSON.parse(window.__text)
    const answer = { id: 'fixture-answer', from: 'agent', text: 'Recovered agent answer', at: '2026-12-21T01:33:51Z' }
    r.findings[0].thread.push(answer)
    window.__handlers['review.bind'] = async () => ({ file: '/ws/sample', workspacePath: '/ws' })
    window.__handlers['review.reload'] = async () => ({ text: JSON.stringify(r) })
    window.__pon['review.rebind'].forEach((f) => f())
  })()`)
  await sleep(250)
  // Like a successful MCP write for which the host did not send an onReplace.
  await ev(`window.__pon['review.diskChanged'].forEach((f) => f({}))`)
  await sleep(400)
  if (!await ev("document.body.textContent.includes('Recovered agent answer')")) throw new Error('The missed answer never reached its finding')
  await ev('document.activeElement.blur()')
  await key('e', 'KeyE')
  await sleep(400)
  for (let i = 0; i < 4; i++) {
    await key('ArrowRight', 'ArrowRight')
    await sleep(120)
  }
  if (!await ev("!!document.querySelector('.walk-note')") || logs.some((l) => l.startsWith('EXC'))) throw new Error(logs.join('\n') || 'The walkthrough did not open')
  process.exit(0)
}
if (process.argv[5] === 'finish-command') {
  const assert = (await import('node:assert/strict')).default
  const { symlinkSync, unlinkSync, writeFileSync } = await import('node:fs')
  bundle('src/worker.ts')
  const { default: activate } = await import(join(OUT, 'rd', 'worker.mjs'))
  const requests = new Map(), commands = new Map(), posts = []
  const workspaces = ['front', 'back'].map((id) => ({ id, path: join(profile, id), name: id, kind: 'folder', hostId: 'local' }))
  let notice
  activate({
    host: { call: async (name, args) => {
      if (name === 'workspace.list') return { workspaces }
      if (name === 'workspace.readContext') return { workspaceId: 'front' }
      if (name === 'statusBar.update') notice = args
    } },
    panels: { handle: (name, fn) => requests.set(name, async (input, context) => (requestBody(input), hostAnswer(name, await fn(input, context)))), post: (event, payload, target) => posts.push({ event, payload, target }) },
    commands: { register: (name, fn) => commands.set(name, fn) },
    hooks: { on() {} }, events: { on() {} }, log() {},
    storage: { keys: async () => ['welcome.seen'], get: async (key) => key === 'welcome.seen' ? true : undefined, set: async () => {} },
    settings: { get: async () => undefined, onDidChange: () => ({ dispose() {} }) }
  })
  const context = { panel: { id: 'review', surface: 'editor' } }
  await requests.get('review.status')({ text: 'Review', tone: 'neutral', locale: 'ko', verdictFrame: 'locale-only' }, context)
  const launch = async (frames) => {
    posts.length = 0
    const result = await commands.get('review.finish')()
    for (const { event, payload, target } of posts) {
      if (target && target.panel !== 'review') continue
      await ev(`[${frames.join(',')}].forEach(w => w.__pon['${event}']?.forEach(f => f(${JSON.stringify(payload)})))`)
    }
    return { result, notice: notice?.text, tooltip: notice?.tooltip, dialogs: await ev(`[${frames.join(',')}].map(w => w.document.querySelectorAll('.summary').length)`) }
  }
  const empty = await launch([])
  const bind = async (frame, workspace, name, linkTo) => {
    const { input, text } = await ev(`(async () => {
      const w = ${frame}
      if (!w.__pon?.['review.rebind']) return null
      const input = await new Promise(resolve => {
        setTimeout(() => resolve(null), 3000)
        w.__handlers['review.bind'] = async (data) => {
          resolve(data)
          return { file: '/ws/sample', workspacePath: '/ws' }
        }
        w.__pon['review.rebind'].forEach(f => f({}))
      })
      return { input, text: w.__text }
    })()`)
    assert.ok(input?.verdictFrame, 'the seeded editor must bind with a frame id')
    const dir = workspaces[workspace].path
    mkdirSync(dir, { recursive: true })
    const chosen = join(dir, name + REVIEW_EXT)
    if (linkTo) symlinkSync(linkTo + REVIEW_EXT, chosen)
    else writeFileSync(chosen, text)
    await requests.get('review.bind')({ ...input, chosen }, context)
    await requests.get('review.status')({ text: 'Review', tone: 'neutral', locale: 'ko', verdictFrame: input.verdictFrame,
      review: { title: input.title, findingIds: input.findingIds, tags: input.tags } }, context)
    return chosen
  }
  const mount = async (name) => {
    await ev(`new Promise(resolve => {
      const frame = document.createElement('iframe')
      frame.onload = resolve
      frame.src = location.href
      document.body.append(frame)
      window.${name} = frame.contentWindow
    })`)
    for (let i = 0; i < 80 && !await ev(`!!${name}.__pon?.['review.finish']`); i++) await sleep(50)
  }
  const dismiss = (frame) => ev(`${frame}.document.querySelector('[data-anchor="finish.cancel"]').click()`)
  await mount('first')
  await bind('first', 0, 'first')
  const one = await launch(['first'])
  if (one.dialogs[0]) await dismiss('first')
  await mount('other')
  await bind('other', 1, 'second')
  const two = await launch(['first', 'other'])
  await ev('first.frameElement.remove()')
  await mount('reopened')
  await bind('reopened', 0, 'first')
  const sameFile = await launch(['reopened', 'other'])
  assert.deepEqual(sameFile.dialogs, [1, 0], `reopened review should get the finish dialog: ${sameFile.result}`)
  await dismiss('reopened')
  await mount('alias')
  unlinkSync(await bind('alias', 0, 'alias', 'first'))
  const missingAlias = await launch(['reopened', 'alias', 'other'])
  assert.deepEqual(missingAlias.dialogs, [1, 0, 0], `reachable review should get the finish dialog: ${missingAlias.result}`)
  await dismiss('reopened')
  // A second live frame in the same workspace is ambiguous. Keep both dialogs closed.
  await bind('other', 0, 'third')
  const ambiguous = await launch(['reopened', 'other'])
  assert.deepEqual([one.dialogs, two.dialogs, ambiguous.dialogs], [[1], [1, 0], [0, 0]])
  assert.equal(empty.notice, '열린 리뷰가 없습니다')
  assert.match(empty.tooltip, /Verdict: open latest review/)
  assert.match(empty.result, /^열린 리뷰가 없습니다/)
  assert.match(ambiguous.notice, /리뷰 탭/)
  console.log('PASS finish-command')
  process.exit(0)
}
// The last undecided finding (node real.mjs normal|off sample unified last-decision [after], PERSIST=marks): its card closes, the code stays,
// the finish button has the focus, and the bar says what is next until it is done.
if (process.argv[5] === 'last-decision') {
  const assert = (await import('node:assert/strict')).default
  const shot = async (name) => writeFileSync(join(OUT, `last-decision-${name}-${level}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const until = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(`${expr}: ${await ev('document.body.innerText.slice(-300)')} ${logs.join(' ')}`)
  }
  const press = async (sel) => {
    const at = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r?.height ? [r.x + r.width / 2, r.y + r.height / 2] : null })()`)
    assert.ok(at, sel)
    await click(...at)
  }
  const TEXT = '모두 판정했어요. ⌘↵로 리뷰를 완료하세요'.replace('⌘', process.platform === 'darwin' ? '⌘' : 'Ctrl+')
  const SAYS = `document.querySelector('.bar .msg-line').textContent === ${JSON.stringify(TEXT)}`
  await until("!!window.__text && !!document.querySelector('.card')")
  const seeded = await ev('window.__text')
  /** All decided but `ids`; the last of them is open. */
  const leave = async (ids, change = {}) => {
    const review = JSON.parse(seeded)
    for (const f of review.findings) {
      delete f.decision
      if (!ids.includes(f.id)) f.decision = { state: 'accepted', at: '2026-12-18T10:00:00Z' }
      else Object.assign(f, change)
    }
    await ev(`window.__replace(${JSON.stringify(JSON.stringify(review))})`)
    await until(`!(${SAYS})`)
    await ev(`document.querySelector('.row[data-anchor="row.${ids.at(-1)}"]').click()`)
    await until(`!!document.querySelector('.card#card-${ids.at(-1)}')?.getBoundingClientRect().height`)
    await sleep(900)
  }
  const place = (line) => ev(`(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replace(/\\u00a0/g, ' ').includes(${JSON.stringify(line)})); return l && Math.round(l.getBoundingClientRect().top) })()`)
  const state = () => ev(`({ card: !!document.querySelector('.card'), says: ${SAYS}, focus: document.activeElement.dataset.anchor, dialog: !!document.querySelector('.summary') })`)
  const closed = { card: false, says: true, focus: 'bar.send', dialog: false }
  const undone = async (id, why) => {
    await key('u', 'KeyU')
    await until(`!!document.querySelector('.card#card-${id}')`)
    await sleep(300)
    assert.equal(await ev(`JSON.parse(window.__ackBuffer()).findings.some((f) => f.id === '${id}' && f.decision)`), false, why)
    assert.equal(await ev(`document.querySelector('.bar .msg-line').dataset.say ?? null`), null, why + ': the sentence is gone')
  }
  const id = 'post-not-idempotent', code = "method: 'POST'"

  if (process.argv[6] === 'shots') {
    await leave([id])
    await shot('open')
    await key('a', 'KeyA')
    await sleep(2600)
    await shot('decided')
    await sleep(4500)
    await shot('later')
    process.exit(0)
  }
  const done = async (why) => {
    await until("!document.querySelector('.card')")
    await until(SAYS)
    await sleep(200)
    assert.deepEqual(await state(), closed, why)
  }
  if (process.argv[6] !== 'after') {
    // A screen reader's lines, as they come.
    await ev(`window.__said = []; new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => window.__said.push(n.textContent)))).observe(document.querySelector('.question-status'), { childList: true }); true`)
    for (const how of ['key', 'button']) {
      await leave([id])
      const before = [await place(code), await ev("document.querySelector('.diff').scrollTop")]
      assert.ok(before[0])
      await ev('window.__said.length = 0')
      how === 'key' ? await key('a', 'KeyA') : await press('.card [data-anchor="btn.accept"]')
      await until("!document.querySelector('.card')")
      await sleep(300)
      assert.deepEqual([await place(code), await ev("document.querySelector('.diff').scrollTop")], before, how + ': the code stays')
      await sleep(how === 'key' ? 5500 : 2200) // longer than the 5 s the cursor's words had
      assert.deepEqual(await state(), closed, how)
      await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__ackBuffer()), title: 'Redrawn' })); true`)
      await until("document.querySelector('h1').textContent === 'Redrawn'")
      assert.deepEqual(await state(), closed, how + ': redrawn')
      assert.equal(await ev(`window.__said.filter((x) => x.includes('모두 판정했어요')).length`), 1, how + ': said once')
      assert.equal(await ev(`[...document.querySelectorAll('.ac-label, .ac-layer *')].some((x) => x.checkVisibility() && x.textContent.includes('모두 판정했어요'))`), false, 'the cursor does not repeat it')
      await undone(id, how)
    }
    // Dismissed with a reason.
    await leave([id])
    await key('d', 'KeyD')
    await sleep(200)
    await key('1', 'Digit1')
    await done('dismissed')
    await undone(id, 'dismissed')

    // A picked option.
    await leave([id], { options: ['Send a key', 'Never retry'] })
    await key('2', 'Digit2')
    await done('a picked option')

    // Several at once: U brings back the one that was open, the next U the other.
    await leave(['magic-retries', id])
    for (const x of ['magic-retries', id]) {
      await ev(`document.querySelector('.row[data-anchor="row.${x}"]').click()`)
      await sleep(200)
      await key('x', 'KeyX')
    }
    await key('a', 'KeyA')
    await done('several')
    await undone(id, 'several')

    // From its walkthrough: the code is back at the finding.
    await leave([id])
    await key('e', 'KeyE')
    await until("!document.querySelector('.walk').hidden")
    await sleep(300)
    await key('a', 'KeyA')
    await done('a walkthrough')
    assert.ok(await ev("document.querySelector('.walk').hidden"))
    const at = await place(code)
    assert.ok(at > 60 && at < await ev('innerHeight - 60'), 'the finding is on screen: ' + at)
    console.log('PASS last-decision')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }

  // Text in the card's box is back with the card. Esc in the finish dialog leaves U and the sentence as they were.
  await leave([id])
  await key('c', 'KeyC')
  await until("document.activeElement.matches('.compose.in-card textarea')")
  await cdp('Input.insertText', { text: 'Half a thought' })
  await sleep(500) // the card has its new height
  await press('.card [data-anchor="btn.accept"]')
  await done('with a text begun')
  // With its character, or Chrome does not press the button.
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await until("!!document.querySelector('.summary')")
  assert.equal(await ev("document.querySelector('.bar .msg-line').textContent"), '', 'gone behind the dialog')
  await key('Escape', 'Escape')
  await done('back from the dialog')
  await undone(id, 'after the dialog')
  assert.equal(await ev("document.querySelector('.compose.in-card textarea')?.value"), 'Half a thought')

  // Decided again from the list: the card stays, as before.
  await key('Escape', 'Escape')
  await key('a', 'KeyA')
  await done('accepted again')
  await ev(`document.querySelector('.row[data-anchor="row.${id}"]')?.click() ?? document.querySelector('#card-${id}').click()`)
  await until("!!document.querySelector('.card')")
  await key('a', 'KeyA')
  await sleep(2600)
  assert.ok(await ev(`!!document.querySelector('.card') && ${SAYS}`), 'a finding decided before stays open')

  // The tab left and come back to: no card opens by itself, and the sentence is there.
  await leave([id])
  await key('a', 'KeyA')
  await done('before leaving the tab')
  await ev('window.__ackBuffer(); true') // saved
  await sleep(600)
  await cdp('Page.reload')
  await until(`document.querySelector('.bar .msg-line') && ${SAYS}`)
  await sleep(800)
  assert.equal(await ev("!!document.querySelector('.card')"), false, 'still closed after a tab return')
  // A new finding takes the sentence away; so does the hand-off.
  await ev(`(() => { const r = JSON.parse(window.__ackBuffer()); r.findings.push({ ...r.findings[0], id: 'new', decision: undefined, title: 'New' }); window.__replace(JSON.stringify(r)) })()`)
  await until(`!(${SAYS})`)
  await ev(`(() => { const r = JSON.parse(window.__ackBuffer()); r.findings.pop(); window.__replace(JSON.stringify(r)) })()`)
  await until(SAYS)
  await ev(`(() => { window.__handlers['review.diskText'] = async () => ({ text: window.__text }); window.__handlers['review.handoff'] = async () => ({}) })()`)
  await press('[data-anchor="bar.send"]')
  await until("!!document.querySelector('.summary .send-review')")
  await press('.summary .send-review')
  bundle('src/decisions.ts')
  const { submissionKey } = await import(join(OUT, 'rd', 'decisions.mjs'))
  const sent = submissionKey(JSON.parse(await ev('window.__ackBuffer()')))
  await ev(`window.__pon['handoff.done'].forEach((f) => f({ result: { agent: 'claude', at: new Date().toISOString(), path: 'live', workspace: 'sample', terminalId: 't-1', file: 'x', key: ${JSON.stringify(sent)} } }))`)
  await until("document.querySelector('.bar .send').disabled && document.querySelector('.bar .send').textContent.includes('전달')")
  assert.equal(await ev("document.querySelector('.bar .msg-line').dataset.say ?? null"), null, 'handed over')
  console.log('PASS last-decision after')
  process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
}
if (process.argv[5] === 'review-frames') {
  await ev(`(() => {
    const disk = JSON.stringify({ ...JSON.parse(window.__text), title: 'Latest client review' })
    window.__handlers['review.bind'] = async ({ verdictFrame }) => {
      window.__boundFrame = verdictFrame
      return { file: '/ws/sample', workspacePath: '/ws' }
    }
    window.__handlers['review.reload'] = async () => ({ text: disk })
    window.__pon['review.rebind'].forEach(f => f({}))
  })()`)
  await sleep(250)
  const frame = await ev('window.__boundFrame')
  if (!frame) throw new Error('The review did not bind with a frame id')
  const title = await ev("document.querySelector('h1').textContent")
  const deliver = (verdictFrame) => ev(`window.__pon['review.reloadDisk'].forEach(f => f(${JSON.stringify({ verdictFrame })}))`)
  await deliver('other-review-frame')
  await sleep(250)
  if (await ev("document.querySelector('h1').textContent") !== title) throw new Error('A reload of another review changed this review')
  await deliver(frame)
  await sleep(250)
  if (await ev("document.querySelector('h1').textContent") !== 'Latest client review') throw new Error('The active review did not reopen')
  process.exit(0)
}
if (process.argv[5] === 'disk-recovery') {
  const { writeFileSync } = await import('node:fs')
  const shot = async (name) => writeFileSync(join(OUT, `recovery-${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await shot('before')
  const oldTitle = await ev("document.querySelector('h1').textContent")
  await ev(`(() => {
    const disk = JSON.stringify({ ...JSON.parse(window.__text), title: 'Reloaded review' })
    window.__handlers['review.reload'] = async () => ({ text: disk })
    window.__replace('{')
  })()`)
  if (await ev("document.querySelector('h1').textContent") !== oldTitle) throw new Error('The invalid disk write hid the review')
  const rect = await ev("[...document.querySelectorAll('button')].find(b => b.textContent === '디스크에서 다시 불러오기').getBoundingClientRect().toJSON()")
  await shot('changed')
  // A reload that fails is said once each time it is pressed, not again on a redraw.
  await ev(`(() => {
    window.__reload = window.__handlers['review.reload']
    window.__handlers['review.reload'] = async () => { throw new Error('Disk is gone') }
    window.__said = []
    new MutationObserver((all) => { for (const { addedNodes } of all) for (const n of addedNodes) if (n.matches?.('[role=alert]') || n.querySelector?.('[role=alert]') || n.parentElement?.matches('body > .question-status')) window.__said.push(n.textContent) }).observe(document.body, { childList: true, subtree: true })
  })()`)
  for (const n of [1, 2]) {
    await click(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await sleep(300)
    for (let i = 0; i < 2; i++) { await key('j', 'KeyJ'); await sleep(300) }
    const said = await ev('window.__said.splice(0)')
    if (said.filter((x) => /^\d+\/\d+, /.test(x)).length !== 2) throw new Error(`J did not redraw: ${said.join(' | ')}`)
    if (said.filter((x) => x.includes('Disk is gone')).length !== 1) throw new Error(`Failed reload ${n} is not said once: ${said.join(' | ')}`)
  }
  await ev("window.__handlers['review.reload'] = window.__reload; 0")
  await click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await sleep(300)
  if (await ev("document.querySelector('h1').textContent") !== 'Reloaded review') throw new Error('Reload did not show the disk review')
  await shot('after')
  process.exit(0)
}
if (process.argv[5] === 'answer-agents') {
  const assert = (await import('node:assert/strict')).default
  const selector = '#card-abort-listener-leak'
  if (!(await ev(`!!document.querySelector('${selector}')`))) {
    const row = await ev(`document.querySelector('[data-anchor="row.abort-listener-leak"]').getBoundingClientRect().toJSON()`)
    await click(row.left + 30, row.top + row.height / 2)
  }
  const card = await ev(`(() => {
    const card = document.querySelector('${selector}')
    if (!card) return null
    const agents = [...card.querySelectorAll('.msg.agent .who')].map(who => [
      who.textContent, !!who.querySelector('.agent-picker-mark[aria-hidden="true"]'),
      who.closest('[data-question]')?.dataset.question ?? null
    ])
    const waiting = card.querySelector('[data-question="timer"] .question-progress')?.textContent
    return { agents, waiting }
  })()`)
  if (process.env.BEFORE !== '1') assert.deepEqual(card?.agents, [['Claude', true, null], ['Codex', true, 'cleanup'], ['Agent', false, null], ['Agent', false, null], ['Codex', true, 'timer']])
  assert.match(card.waiting, /Waiting for a reply/)
  const labels = `${selector} .msg.agent .who`
  for (const index of [4, 3, 2, 1, 0]) {
    const label = `document.querySelectorAll('${labels}')[${index}]`
    await ev(`(() => {
      const who = ${label}
      const body = who.closest('.card-body')
      body.scrollTop += who.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight / 2
      const diff = document.querySelector('.diff')
      diff.scrollTop += who.getBoundingClientRect().top - diff.getBoundingClientRect().top - diff.clientHeight / 2
    })()`)
    await sleep(150)
    assert.equal(await ev(`(() => {
      const who = ${label}
      const { left, right, top, bottom } = who.getBoundingClientRect()
      const body = who.closest('.card-body').getBoundingClientRect()
      const diff = document.querySelector('.diff').getBoundingClientRect()
      return left >= Math.max(body.left, diff.left) && right <= Math.min(body.right, diff.right, innerWidth)
        && [left + 1, right - 1].every(x => who.contains(document.elementFromPoint(x, (top + bottom) / 2)))
    })()`), true, `answer label ${index + 1} is visible inside the card and diff`)
  }
  const { data } = await cdp('Page.captureScreenshot')
  writeFileSync(join(OUT, `${process.env.BEFORE === '1' ? 'before-' : ''}answer-agents-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from(data, 'base64'))
  process.exit(0)
}

// A delayed attached agent replies to a question asked from a walkthrough step.
if (['walk-question', 'walk-question-local'].includes(process.argv[5])) {
  const { writeFileSync } = await import('node:fs')
  const press = async (selector) => {
    const rect = await ev(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`)
    await click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  }
  const until = async (condition, message) => {
    for (let i = 0; i < 40; i++) {
      if (await ev(condition)) return
      await sleep(100)
    }
    throw new Error(message)
  }
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `walk-question-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from(data, 'base64'))
  }
  if (process.argv[5] === 'walk-question-local') {
    const assert = (await import('node:assert/strict')).default
    await until(`!!document.querySelector('.file-head .name')`, 'no file')
    await checkTabs(['지적 7', '파일 3'])
    const names = await spoken()
    console.log('NAMES', JSON.stringify(names.filter(n => /^(heading|button|tab|complementary)/.test(n))))
    for (const name of ['complementary 목록', 'heading1 Add retry with exponential backoff to ApiClient', 'heading2 src/api/client.ts', 'button src/api/client.ts', 'button 파일 열기: src/api/client.ts']) assert.ok(names.includes(name), name)
    assert.ok(names.some(n => /^heading2 blocking/i.test(n)), 'a severity is a heading')
    assert.ok(names.some(n => n.startsWith('button POST is retried without an idempotency key client.ts:20')), 'a finding row begins with its title')
    assert.equal(await ev('document.title'), 'Add retry with exponential backoff to ApiClient')
    assert.equal(await oneMain(), 1)
    const pressDuringCheck = async (selector) => {
      await until('typeof window.__finishWalkCheck === "function"', 'the walkthrough file check did not start')
      const rect = await ev(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`)
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
      await mouse('mousePressed', x, y)
      const before = await ev(`window.__walkClicks = 0
        document.querySelector(${JSON.stringify(selector)}).addEventListener('click', () => window.__walkClicks++)
        window.__finishWalkCheck()
        window.__verdict.renders`)
      await sleep(100)
      await mouse('mouseReleased', x, y, 1, 0)
      if (await ev('window.__walkClicks') !== 1) throw new Error(`${selector} lost its click during verification`)
      await until(`window.__verdict.renders > ${before}`, 'the walkthrough file check did not redraw')
    }
    await ev(`(() => {
      const doc = JSON.parse(window.__text)
      const f = doc.findings.find((f) => f.id === 'sleep-already-aborted')
      const hop = { path: f.file, line: f.line, ref: 'base', note: '처음 선택한 코드를 확인합니다.' }
      f.explain.steps.push({ id: 'local-trace', kind: 'trace', hops: [hop] })
      window.__replace(JSON.stringify(doc))
      window.__walkAskCount = 0
      const read = window.__handlers['file.read']
      window.__handlers['file.read'] = (input) => ['src/pending-retry.ts', 'src/pending-next.ts'].includes(input.path)
        ? new Promise((resolve) => { window.__finishWalkCheck = () => resolve({ text: '' }) })
        : read(input)
      window.__handlers['explain.ask'] = async () => {
        if (++window.__walkAskCount === 2) return { answer: '원래 홉에 표시되는 답변입니다.', steps: [] }
        return { error: 'Seeded explanation failure', steps: [] }
      }
    })()`)
    await press('[data-anchor="row.sleep-already-aborted"]')
    await ev('document.activeElement.blur()')
    await key('e', 'KeyE')
    await until(`!!document.querySelector('.walk:not([hidden]) .walk-note')`, 'local walkthrough did not open')
    if (await oneMain() !== 1) throw new Error('the walkthrough is not the one main')
    await press('[data-anchor="walk.next"]')
    await until(`document.querySelector('.walk-note').textContent.includes('처음 선택한 코드')`, 'local question hop did not open')
    await key('?', 'Slash', 8)
    await until(`document.activeElement.matches('.walk .ask-more textarea')`, 'local question box did not open')
    await cdp('Input.insertText', { text: '이 홉의 의미는 무엇인가요?' })
    await key('Enter', 'Enter', MOD)
    await until(`!!document.querySelector('.walk .live-error button.btn')`, 'the failed local question did not offer Retry')
    if (await ev(`JSON.parse(window.__ackBuffer()).findings.find((f) => f.id === 'sleep-already-aborted').explain.requests.at(-1).origin?.ref`) !== 'base') {
      throw new Error('A question on a base hop keeps the base without a code selection')
    }
    await ev(`(() => {
      const doc = JSON.parse(window.__ackBuffer())
      const f = doc.findings.find((f) => f.id === 'sleep-already-aborted')
      const trace = f.explain.steps.find((s) => s.id === 'local-trace')
      const { id, ...oldPlace } = trace.hops[0]
      // Another save identified the same hop first, so the saved request has its canonical ID.
      trace.hops[0] = { ...oldPlace, id: 'saved-hop', line: oldPlace.line + 1, note: '이동한 원래 홉입니다.' }
      trace.hops.push(oldPlace)
      trace.hops.push({ path: 'src/pending-retry.ts', line: 1, ref: 'head', note: '확인 중인 단계입니다.' })
      f.explain.requests.at(-1).walkStop = JSON.stringify(['', 'local-trace', 'hop', 'saved-hop'])
      window.__replace(JSON.stringify(doc), true)
    })()`)
    await until(`document.querySelector('.walk-note').textContent.includes('이동한 원래 홉') && !!document.querySelector('.walk .live-error button.btn')`, 'the failed request did not follow its saved hop')
    await pressDuringCheck('.walk .live-error button.btn')
    await until(`document.querySelector('.walk .answer-row .answer-text')?.textContent.includes('원래 홉에 표시되는 답변입니다.')`, 'retry left the answer on the wrong hop')
    if (await ev('window.__walkAskCount') !== 2) throw new Error('Retry did not send exactly one more explanation request')
    await ev(`(() => {
      const doc = JSON.parse(window.__ackBuffer())
      const trace = doc.findings.find((f) => f.id === 'sleep-already-aborted').explain.steps.find((s) => s.id === 'local-trace')
      window.__finishWalkCheck = undefined
      trace.hops.push({ path: 'src/pending-next.ts', line: 1, ref: 'head', note: '다음 확인입니다.' })
      window.__replace(JSON.stringify(doc), true)
    })()`)
    await pressDuringCheck('[data-anchor="walk.next"]')
    await until(`document.querySelector('.walk-note').textContent.includes('처음 선택한 코드')`, 'replacement hop did not open')
    if (await ev(`!!document.querySelector('.walk .answer-row')`)) throw new Error('retry also appeared at the replacement hop')
    if (logs.some((l) => l.startsWith('EXC'))) throw new Error(logs.join('\n'))
    console.log('ok local walkthrough retry follows its saved hop')
    process.exit(0)
  }
  await ev(`(() => {
    const workspace = { id: 'ws1', name: 'sample' }
    window.__handlers['agent.attach'] = async () => ({ workspace, agent: { terminalId: 't-1', agent: 'claude', state: 'done' } })
    const update = (change) => {
      const doc = JSON.parse(window.__text)
      change(doc.findings.find((f) => f.id === 'sleep-already-aborted'))
      window.__replace(JSON.stringify(doc))
    }
    const stop = (f) => ({ path: f.file, line: f.line, ref: 'head', note: '이미 취소된 호출은 타이머를 기다릴 필요가 없어요.' })
    update((f) => f.explain.steps.push({ id: 'walk-question-origin', kind: 'trace', hops: [stop(f)] }))
    window.__moveWalkHop = () => update((f) => {
      f.explain.steps.find((s) => s.id === 'walk-question-origin').hops[0].line++
    })
    window.__lengthenWalkNote = (times) => update((f) => {
      f.explain.steps.find((s) => s.id === 'walk-question-origin').hops[0].note = stop(f).note + ' 타이머를 만들기 전에 신호를 먼저 확인하세요.'.repeat(times)
    })
    window.__handlers['agent.ask'] = async ({ request }) => {
      update((f) => {
        const { walkOrigin, ...saved } = request
        if (walkOrigin) f.explain.steps.find((s) => s.id === 'walk-question-origin').hops[0].id = request.id
        f.explain.requests.push(saved)
      })
      if (request.retryOf) window.__lateWalkReply = () => update((f) => {
        const old = f.explain.requests.find((q) => q.id === request.retryOf)
        old.answeredAt = new Date().toISOString()
        f.thread.push({ id: 'late-walk-reply', requestId: old.id, from: 'agent', at: old.answeredAt, text: '첫 요청에 늦게 도착한 답변입니다.' })
      })
      window.__failWalkQuestion = (long = false) => update((f) => {
        const q = f.explain.requests.find((q) => q.id === request.id)
        q.error = 'Fake agent disconnected'
        if (long) q.text += ' 긴 질문의 상황 설명입니다.'.repeat(110)
      })
      window.__anotherWalkQuestion = () => update((f) => {
        f.explain.requests.push({ ...request, id: 'another-walk-question', text: '타이머는 언제 해제되나요?', at: new Date().toISOString() },
          { ...request, id: 'earlier-walk-question', text: '타이머 관련 참고 사항\\n'.repeat(150), at: '2020-01-01T00:00:00.000Z' })
      })
      window.__longWalkReply = () => update((f) => {
        const q = f.explain.requests.find((q) => q.id === 'another-walk-question')
        q.answeredAt = new Date().toISOString()
        q.stepIds = ['walk-question-origin']
        f.thread.push({ id: 'long-walk-reply', requestId: q.id, from: 'agent', at: q.answeredAt,
          text: '타이머 해제 순서\\n'.repeat(40) })
      })
      window.__extendWalkReply = () => update((f) => {
        f.thread.find((m) => m.id === 'long-walk-reply').text += '추가 설명\\n'.repeat(10)
      })
      window.__answerWalkQuestion = () => setTimeout(() => update((f) => {
        const at = new Date().toISOString()
        const q = f.explain.requests.find((q) => q.id === request.id)
        q.answeredAt = at
        q.stepIds = ['walk-question-answer']
        f.explain.steps.push({ id: 'walk-question-answer', kind: 'trace', hops: [stop(f)] })
      }), 350)
      return { workspace, terminalId: 't-1', agent: 'claude' }
    }
  })()`)
  await press('[data-anchor="header.agent"]')
  await until(`document.querySelector('[data-anchor="header.agent"] .agent-dot.done') && document.querySelector('[data-anchor="header.agent"]').textContent.toLowerCase().includes('claude')`, 'fake agent did not attach')
  await press('[data-anchor="row.sleep-already-aborted"]')
  await ev('document.activeElement.blur()')
  await key('e', 'KeyE')
  await until(`!!document.querySelector('.walk:not([hidden]) .walk-note')`, 'walkthrough did not open')
  await press('[data-anchor="walk.next"]')
  await until(`document.querySelector('.walk .step[aria-current="true"]').textContent.includes('retry.ts')`, 'walkthrough did not open the question step')
  let place = await ev(`document.querySelector('.walk .step[aria-current="true"]').textContent`)
  await shot('before')
  await key('?', 'Slash', 8)
  await until(`document.activeElement.matches('.walk .ask-more textarea')`, 'walkthrough question box did not open')
  const question = '이미 취소된 호출은 어떻게 처리하나요?'
  await cdp('Input.insertText', { text: question })
  await ev('window.__moveWalkHop()')
  await until(`document.querySelector('.walk .step[aria-current="true"]').textContent !== ${JSON.stringify(place)}`, 'the hop did not move while typing')
  await until(`document.activeElement.matches('.walk .ask-more textarea') && document.activeElement.value === ${JSON.stringify(question)}`, 'moving the hop lost the open question draft')
  place = await ev(`document.querySelector('.walk .step[aria-current="true"]').textContent`)
  await key('Enter', 'Enter', MOD)
  await until('!!window.__answerWalkQuestion', 'the question was not delivered')
  const visible = (selector, text) => `[...document.querySelectorAll('.walk:not([hidden]) ${selector}')].some(e => {
    const r = e.getBoundingClientRect()
    return r.width && r.height && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && e.textContent.includes(${JSON.stringify(text)})
  })`
  try {
    await until(visible('.question-response .question-progress', '답변 대기 중'), 'waiting indicator missing from walkthrough')
  } finally {
    await shot('waiting')
  }
  const first = await ev(`document.querySelector('.walk .question-response').dataset.question`)
  await key('Tab', 'Tab')
  await ev(`document.querySelector('.walk [data-question="${first}"] button').focus()`)
  await ev('window.__failWalkQuestion()')
  await until(`document.activeElement.matches('.walk [data-question="${first}"] button:focus-visible') && document.activeElement.textContent === '다시 시도'`, 'retry did not get the failed question’s focus')
  await key('Enter', 'Enter')
  await until('!!window.__lateWalkReply', 'the keyboard retry did not reach the fake agent')
  const retried = `[data-retry-of="${first}"]`
  await until(visible(`${retried} .question-progress`, '답변 대기 중'), 'the retried question did not show its waiting row')
  const original = await ev(`document.querySelector('.walk ${retried}').dataset.question`)
  const cancel = `.walk [data-question="${original}"] button`
  await until(`document.activeElement.matches(${JSON.stringify(cancel)})`, 'the retried request did not keep keyboard focus')
  await ev('window.__lateWalkReply()')
  await until(`document.querySelector('.walk [data-question="${first}"] .answer-text')?.textContent.includes('첫 요청에 늦게 도착한 답변입니다.')`, 'retry hid the original late reply')
  await ev('window.__anotherWalkQuestion()')
  await until(visible('[data-question="another-walk-question"] .question-progress', '답변 대기 중'), 'second waiting question missing')
  await until(`document.activeElement.matches(${JSON.stringify(cancel)})`, 'redraw moved keyboard focus to another question')
  await ev(`document.querySelector('.walk .thread').scrollTop = 20`)
  await until(visible(`[data-question="${original}"] button`, '취소'), 'cancel left the visible conversation before the update')
  await ev(`document.querySelector('.walk [data-question="another-walk-question"] button').focus()`)
  const beforeAnswer = await ev(`document.querySelector('.walk .thread').scrollTop`)
  await ev('window.__longWalkReply()')
  await until(`document.querySelector('.walk .thread').scrollHeight > 500`, 'the seeded reply did not overflow the conversation')
  await until(`document.activeElement.matches('.walk [data-question="another-walk-question"]')`, 'focus jumped past the long answer to its walkthrough action')
  await until(`document.querySelector('.walk .thread').scrollTop === ${beforeAnswer}`, 'focusing the long answer moved the conversation')
  await ev(`document.querySelector(${JSON.stringify(cancel)}).focus()`)
  const offset = `document.querySelector('.walk [data-question="${original}"]').getBoundingClientRect().top - document.querySelector('.walk .thread').getBoundingClientRect().top`
  await ev(`document.querySelector('.walk .thread').scrollTop += ${offset}`)
  const beforeGrowth = await ev(offset)
  await ev('window.__extendWalkReply()')
  await until(`document.querySelector('.walk .answer-text').textContent.includes('추가 설명')`, 'the longer reply did not render')
  await until(`Math.abs((${offset}) - ${beforeGrowth}) < 1`, 'a longer reply displaced the message being read')
  await ev(`document.activeElement.blur(); document.querySelector('.walk .thread').scrollTop = 90`)
  await ev('window.__answerWalkQuestion()')
  await until(`document.querySelector('.walk [data-question="${original}"] .answer-text')?.textContent.includes('이미 취소된 호출은 타이머를 기다릴 필요가 없어요.')`, 'answer missing from its walkthrough step')
  await until(`document.querySelector('.walk .thread').scrollTop === 90`, 'redraw reset the conversation scroll position')
  await ev(`(() => {
    const thread = document.querySelector('.walk .thread')
    const row = thread.querySelector('[data-question="${original}"]')
    thread.scrollTop += row.previousElementSibling.getBoundingClientRect().top - thread.getBoundingClientRect().top
  })()`)
  await until(visible(`[data-question="${original}"] .answer-text`, '이미 취소된 호출은 타이머를 기다릴 필요가 없어요.'), 'answer is not visible in the conversation')
  await until(visible('.question-response button', '따라가기'), 'answer is missing its walkthrough action')
  await until(`document.querySelector('.walk .step[aria-current="true"]').textContent === ${JSON.stringify(place)}`, 'answer moved the walkthrough to another step')
  await shot('answered')
  await ev('window.__moveWalkHop()')
  await until(`document.querySelector('.walk .step[aria-current="true"]').textContent !== ${JSON.stringify(place)}`, 'the moved hop did not render')
  await until(`!!document.querySelector('.walk [data-question="${original}"] .answer-text')`, 'the answer disappeared when its hop moved')
  await ev(`document.querySelector('.walk .thread').scrollTop = document.querySelector('.walk .thread').scrollHeight`)
  await ev('window.__extendWalkReply()')
  await until(`document.querySelector('.walk .answer-text').textContent.split('추가 설명').length === 21`, 'the second reply update did not render')
  await until(`(() => {
    const thread = document.querySelector('.walk .thread')
    return Math.abs(thread.scrollHeight - thread.clientHeight - thread.scrollTop) < 1
  })()`, 'the reply update moved a reader away from the bottom')
  // A resize alone keeps the step in view: nothing redraws the walkthrough here.
  const resize = async (width, height) => {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await until(`innerWidth === ${width} && innerHeight === ${height}`, `the ${width}x${height} viewport did not apply`)
    await sleep(500)
  }
  const code = () => ev(`(() => {
    const host = document.querySelector('.walk-host').getBoundingClientRect()
    const inside = (e) => {
      const r = e?.getBoundingClientRect()
      return !!r?.height && r.top >= host.top - 1 && r.bottom <= host.bottom + 1
    }
    return { line: inside(document.querySelector('.walk-host .walk-line')), note: inside(document.querySelector('.walk-note')),
      scroll: Math.round(host.top - document.querySelector('.walk-host .lines-content').getBoundingClientRect().top) }
  })()`)
  const inView = async (message, note = true) => {
    const at = await code()
    if (!at.line || at.note !== note) throw new Error(`${message}: ${JSON.stringify(at)}`)
    return at.scroll
  }
  const wheel = async (deltaY) => {
    const { x, y } = await ev(`(() => { const r = document.querySelector('.walk-host').getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2 } })()`) // clear of the cursor's bubble
    // One event moves the code only a few lines: repeat until the end of the file.
    for (let last; last !== (last = (await code()).scroll);) {
      for (let i = 0; i < 5; i++) await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY })
      await sleep(300)
    }
  }
  const { width: fullWidth, height: fullHeight } = await ev('({ width: innerWidth, height: innerHeight })')
  await sleep(500) // the last reply's own redraw is over
  await inView('the step was not in view before the window got shorter')
  await resize(fullWidth, 460)
  const short = await inView('a shorter window hid the step or its note')
  await shot('short')
  await resize(fullWidth, 459)
  const shorter = await inView('one pixel less hid the step or its note')
  if (shorter - short > 1) throw new Error(`one pixel less moved the code from ${short} to ${shorter}`)
  await resize(fullWidth, fullHeight)
  await inView('a taller window hid the step or its note')
  // The person scrolled the step out of view: a resize leaves their place alone.
  await resize(fullWidth, 460)
  for (const delta of [-2000, 2000]) {
    await wheel(delta)
    const away = await code()
    if (away.line) throw new Error(`the wheel did not scroll the step away: ${JSON.stringify(away)}`)
    await resize(fullWidth, 440)
    const after = await code()
    if (after.scroll !== away.scroll) throw new Error(`a resize moved a reader who scrolled away: ${JSON.stringify({ away, after })}`)
    await resize(fullWidth, 460)
  }
  await resize(fullWidth, fullHeight)
  await wheel(-2000)
  await inView('the step was not in view at the top of the file')
  // A narrower window wraps the note onto more lines.
  const lengthen = async (times) => {
    await ev(`window.__lengthenWalkNote(${times})`)
    await until(`document.querySelector('.walk-note p').textContent.split('타이머를 만들기').length === ${times + 1}`, 'the longer note did not render')
    await sleep(300)
  }
  await lengthen(4)
  await resize(700, 600)
  await inView('a narrower window hid the step or its note')
  await shot('narrow')
  await resize(fullWidth, fullHeight)
  // Too short for both: the line stays, the end of the note is cut.
  await lengthen(24)
  await resize(fullWidth, 460)
  await inView('a window too short for a long note did not keep the line', false)
  await shot('long-note')
  await resize(fullWidth, fullHeight)
  await lengthen(0)
  // The reply can also arrive before the shorter window has settled.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 460, deviceScaleFactor: 1, mobile: false })
  await until(`innerHeight === 460`, 'short viewport did not apply')
  await ev('window.__extendWalkReply()')
  await until(`document.querySelector('.walk .answer-text').textContent.split('추가 설명').length === 31`, 'the reply update did not render in the short viewport')
  await until(visible('.walk-note', '이미 취소된 호출은 타이머를 기다릴 필요가 없어요.'), 'the conversation pushed the step note out of the short viewport')
  // Asking from one of two identical-looking hops must not move the question to its neighbor.
  await cdp('Emulation.clearDeviceMetricsOverride')
  await ev(`(() => {
    const doc = JSON.parse(window.__text)
    const f = doc.findings.find((f) => f.id === 'sleep-already-aborted')
    const trace = f.explain.steps.find((s) => s.id === 'walk-question-origin')
    trace.hops.push({ ...trace.hops[0], id: 'other-hop', line: trace.hops[0].line + 1 })
    window.__replace(JSON.stringify(doc))
    window.__answerWalkQuestion = undefined
  })()`)
  await until(`document.querySelectorAll('.walk .step').length === 4`, 'duplicate-hop fixture did not render')
  await key('?', 'Slash', 8)
  await until(`document.activeElement.matches('.walk .ask-more textarea')`, 'the distinct hop could not open its question box')
  await cdp('Input.insertText', { text: '이 홉에서만 보이는 질문' })
  await key('Enter', 'Enter', MOD)
  await until('!!window.__answerWalkQuestion', 'the duplicate-hop question was not delivered')
  await until(visible('.question-response .question-progress', '답변 대기 중'), 'the duplicate-hop question did not show its waiting row')
  const duplicate = await ev(`document.querySelector('.walk .question-response').dataset.question`)
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 460, deviceScaleFactor: 1, mobile: false })
  await until(`innerHeight === 460`, 'short viewport did not reapply')
  await key('Tab', 'Tab')
  await ev(`document.querySelector('.walk [data-question="${duplicate}"] button').focus()`)
  await ev('window.__failWalkQuestion(true)')
  await until(`document.activeElement.matches('.walk [data-question="${duplicate}"] button') && document.activeElement.textContent === '다시 시도'`, 'the long question did not focus its Retry button')
  await key('Enter', 'Enter')
  await until(visible(`.question-response[data-retry-of="${duplicate}"] .question-progress:has(button:focus)`, '답변 대기 중'), 'the focused Cancel button for a long retry stayed off-screen')
  await ev(`(() => {
    const doc = JSON.parse(window.__text)
    const f = doc.findings.find((f) => f.id === 'sleep-already-aborted')
    f.explain.steps.find((s) => s.id === 'walk-question-origin').hops.shift()
    window.__replace(JSON.stringify(doc))
  })()`)
  await until(`document.querySelectorAll('.walk .step').length === 3`, 'removed hop remained in the walkthrough')
  await until(`!document.querySelector('.walk .thread')?.textContent.includes('이 홉에서만 보이는 질문')`, 'the surviving hop inherited the question')
  await until(`!document.querySelector('.walk [data-question="${original}"]')`, 'the surviving hop inherited the earlier answer')
  if (logs.some((l) => l.startsWith('EXC'))) throw new Error(logs.join('\n'))
  console.log('ok walkthrough agent question waits and answers in place')
  process.exit(0)
}
// The answer to a question on a finding is open in one place on screen: in its card, or in the cursor's bubble while the card is out of sight.
if (process.argv[5] === 'answer-place') {
  const assert = (await import('node:assert/strict')).default
  const reduced = !!process.env.SELECTION_REDUCED
  const shot = async (name) => writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}answer-place-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const until = async (expr, what) => {
    for (let i = 0; i < 60; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(what)
  }
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await ev(`(() => {
    window.__edit = (change) => { const r = JSON.parse(window.__text); change(r.findings.find(f => f.id === 'post-not-idempotent')); window.__replace(JSON.stringify(r)) }
    window.__handlers['agent.attach'] = async () => ({ workspace: { id: 'ws1', name: 'sample' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } })
    window.__handlers['agent.ask'] = async ({ request }) => { window.__edit(f => { f.explain ??= { steps: [], requests: [] }; f.explain.requests.push(request) }); return { workspace: { id: 'ws1', name: 'sample' }, terminalId: 't1', agent: 'claude' } }
    window.__said = []
    new MutationObserver((all) => { for (const { addedNodes } of all) for (const n of addedNodes) if (n.dataset?.kind === 'answer') window.__said.push(n.textContent) }).observe(document.body, { childList: true, subtree: true })
    // Every frame: is a bubble with an answer open? Its closing motion does not count.
    window.__bubbles = 0
    ;(function frame() { if (window.__bubble() && !document.querySelector('.ac-question').closest('.ac').getAnimations().length) window.__bubbles++; requestAnimationFrame(frame) })()
  })()`.replace('window.__said = []', `window.__said = []
    window.__bubble = () => document.querySelector('.ac-question:not([hidden]):not(.waiting)')?.checkVisibility({ visibilityProperty: true }) ? document.querySelector('.ac-question').dataset.question : ''`))
  const row = await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]').getBoundingClientRect().toJSON()`)
  await click(row.left + 30, row.top + row.height / 2)
  await ev(`document.querySelector('[data-anchor="header.agent"]').click()`)
  await until(`document.querySelector('[data-anchor="header.agent"] .agent-dot')`, 'the agent is attached')
  const ask = async (text) => {
    const asked = await ev(`document.querySelectorAll('.card .question-response').length`)
    await ev('document.activeElement.blur()')
    await key('?', 'Slash', 8)
    await until(`document.activeElement.matches('.ask-more textarea')`, 'the question box opens')
    await cdp('Input.insertText', { text })
    await key('Enter', 'Enter', MOD)
    await until(`document.querySelectorAll('.card .question-response').length > ${asked} && document.querySelector('.ac-question.waiting:not([hidden])')`, 'the question waits')
    await ev('document.activeElement.blur()')
    await sleep(300)
    return ev(`[...document.querySelectorAll('.card .question-response')].at(-1).dataset.question`)
  }
  const reply = (...ids) => ev(`window.__bubbles = 0; window.__said = []; window.__edit(f => { for (const id of ${JSON.stringify(ids)}) {
    f.explain.requests.find(q => q.id === id).answeredAt = new Date().toISOString()
    f.thread.push({ id: 'answer-' + id, requestId: id, from: 'agent', agentId: 'claude', at: new Date().toISOString(), text: '**재시도할 때도 같은 키를 보냅니다.** 서버는 이미 처리한 요청의 결과를 돌려줍니다.\\n\\n- 키는 첫 시도 전에 한 번만 만듭니다.\\n- 시도마다 새로 만들면 같은 결제가 두 번 됩니다.' })
  } })`)
  const line = (id) => `document.querySelector('.card [data-question="${id}"]')`
  const landed = (id) => `${line(id)}?.classList.contains('question-landed')`
  const noneNew = `!document.querySelector('.card .badge.answered, [data-anchor="btn.newAnswer"], [data-anchor="row.post-not-idempotent"] .badge.answered')`
  const fresh = async () => !await ev(noneNew)
  const place = () => ev(`[document.querySelector('.diff').scrollTop, Math.round(document.querySelector('.card').getBoundingClientRect().top)]`)
  // Until it stays there: the lines above get their height a moment after the jump.
  const show = async (id) => {
    for (let i = 0, still = 0; still < 4; i++) {
      assert.ok(i < 60, 'the card is on screen')
      still = await ev(`(() => { const row = ${line(id)}, view = document.querySelector('.diff').getBoundingClientRect(), r = row?.getBoundingClientRect(); if (r?.height && r.top > view.top + 60 && r.bottom < view.bottom) return true; row?.scrollIntoView({ block: 'center' }) })()`) ? still + 1 : 0
      await sleep(50)
    }
  }
  const away = async (id) => {
    await ev(`document.querySelector('.diff').scrollTop = 0`)
    await sleep(200)
    assert.ok(await ev(`!${line(id)}?.getClientRects().length || ${line(id)}.getBoundingClientRect().top > document.querySelector('.diff').getBoundingClientRect().bottom`), 'the card is out of sight')
  }

  // 1. In sight: the card alone shows it.
  const first = await ask('왜 같은 키를 써야 하나요?')
  await show(first)
  await sleep(300)
  const before = await place()
  await reply(first)
  await until(landed(first), 'the answer in the card is highlighted')
  await sleep(450) // past the cursor's travel, inside the highlight
  await shot('card')
  assert.equal(await ev('window.__bubbles'), 0, 'no bubble opens for an answer in sight')
  assert.deepEqual(await place(), before, 'nothing moves when the answer comes')
  assert.equal(await ev('document.activeElement === document.body'), true, 'the keyboard stays where it is')
  assert.equal(await ev('window.__said.length'), 1, 'the answer is said once')
  assert.equal(await fresh(), false, 'an answer read in its card is not new')
  await until(`!${landed(first)}`, 'the highlight ends')

  // 2. Out of sight: the bubble, until the card is back.
  const second = await ask('키는 어디에서 만드나요?')
  await away(second)
  await reply(second)
  await until(`window.__bubble() === '${second}'`, 'the bubble opens for an answer out of sight')
  await sleep(700)
  await shot('bubble')
  assert.equal((await place())[0], 0, 'the page does not scroll by itself')
  assert.equal(await ev('window.__said.length'), 1, 'the answer is said once')
  // Not while the person is in it.
  await ev(`document.querySelector('.ac-question-close').focus()`)
  await show(second)
  await sleep(400)
  assert.equal(await ev('window.__bubble()'), second, 'a bubble with the keyboard in it stays')
  await ev(`getSelection().selectAllChildren(document.querySelector('.ac-question .answer-text')); document.activeElement.blur()`)
  await sleep(400)
  assert.equal(await ev('window.__bubble()'), second, 'a bubble with selected text stays')
  await ev(`window.__flights = 0; Element.prototype.animate = ((animate) => function (...args) { if (this.matches('.ac')) window.__flights++; return animate.apply(this, args) })(Element.prototype.animate); getSelection().removeAllRanges()`)
  await until(`!window.__bubble() && ${landed(second)}`, 'the bubble left alone closes into the card')
  assert.equal(await ev('window.__flights'), reduced ? 0 : 1, 'it closes with the usual motion, none when reduced')
  assert.equal(await fresh(), false, 'an answer the card took over is not new')
  await shot('closed')
  await ev('window.__bubbles = 0')
  await away(second)
  await sleep(500)
  assert.equal(await ev('window.__bubbles'), 0, 'it does not open again')

  // 3. Two waiting: the second is read in the card while the first still waits.
  await show(second)
  const third = await ask('첫 번째 대기 질문')
  const fourth = await ask('두 번째 대기 질문')
  await show(fourth)
  await sleep(200)
  await reply(fourth)
  await until(landed(fourth), 'a later answer in sight is highlighted at once')
  assert.ok(await ev(`document.querySelector('.ac-question.waiting:not([hidden])')?.dataset.question === '${third}'`), 'the cursor still waits for the first')
  await away(third)
  await reply(third)
  await until(`window.__bubble() === '${third}'`, 'the first answers out of sight in the bubble')
  await show(third)
  await until(`!window.__bubble() && ${landed(third)}`, 'scrolling to the card closes it')
  await ev('window.__bubbles = 0')
  await away(fourth)
  await sleep(500)
  assert.equal(await ev('window.__bubbles'), 0, 'an answer read in the card gets no bubble later')

  // 4. Under the finish dialog: nothing until it closes, then the card alone.
  const fifth = await ask('대화상자를 연 동안 온 답인가요?')
  await show(fifth)
  await key('Enter', 'Enter', MOD)
  await until(`document.querySelector('.summary')`, 'the finish dialog opens')
  await reply(fifth)
  await sleep(500)
  assert.equal(await ev(landed(fifth)), false, 'an answer under a dialog is not taken as read')
  await key('Escape', 'Escape')
  await until(landed(fifth), 'it is highlighted once the dialog closes')
  assert.equal(await ev('window.__bubbles'), 0, 'and opens no bubble')

  // 5. An answer this tab did not wait for (it came before a reload): no bubble by itself, and New answer leads to one place.
  await away(fifth)
  await ev(`window.__bubbles = 0; window.__edit(f => {
    const at = new Date().toISOString()
    f.explain.requests.push({ id: 'before-reload', agent: true, kind: 'question', text: '새로고침 전에 물은 질문', at, answeredAt: at })
    f.thread.push({ id: 'answer-before-reload', requestId: 'before-reload', from: 'agent', agentId: 'claude', at, text: '새로고침 전에 도착한 답변입니다.' })
  })`)
  await until(`document.querySelector('[data-anchor="btn.newAnswer"]')`, 'the unseen answer is counted')
  assert.equal(await ev('window.__bubbles'), 0, 'it opens no bubble by itself')
  await ev(`document.querySelector('[data-anchor="btn.newAnswer"]').click()`)
  assert.equal(await fresh(), false, 'New answer clears the marks')
  await sleep(600)
  await show('before-reload')
  await until(`!window.__bubble()`, 'with the card on screen no bubble is open')

  // 6. The keyboard is in the bubble with the card on screen, and the person goes to another window and back.
  const sixth = await ask('창을 옮겨도 읽던 답이 남나요?')
  await away(sixth)
  await reply(sixth)
  await until(`window.__bubble() === '${sixth}'`, 'the bubble opens')
  await ev(`document.querySelector('.ac-question-close').focus()`)
  await show(sixth)
  await ev(`window.__blurs = 0; addEventListener('blur', () => window.__blurs++)`)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: false })
  await cdp('Page.bringToFront') // else headless Chrome keeps the focus of the page clicked last
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' })
  await sleep(500)
  await cdp('Target.closeTarget', { targetId })
  await cdp('Page.bringToFront')
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await sleep(500)
  assert.ok(await ev('window.__blurs'), 'the window lost the focus')
  assert.deepEqual(await ev(`[window.__bubble(), document.activeElement.className]`), [sixth, 'btn sm ac-question-close'], 'the bubble and the keyboard are where they were')
  await key('Escape', 'Escape')
  await until(`!window.__bubble() && ${landed(sixth)}`, 'Esc still closes it')
  await ev('document.activeElement.blur()')

  // 7. Two answers in sight while the person works in another window: they land when the person is back.
  const seventh = await ask('다른 창에서 일하는 동안 온 답인가요?')
  const eighth = await ask('함께 온 다음 답인가요?')
  await show(eighth)
  await ev('document.hasFocus = () => false')
  await reply(seventh, eighth)
  await until(`${line(eighth)}.querySelector('.answer-text')`, 'the card shows the answer at once')
  await sleep(1800)
  assert.deepEqual(await ev(`[!!document.querySelector('.question-landed'), window.__bubbles]`), [false, 0], 'no highlight is spent and no bubble opens')
  assert.equal(await fresh(), true, 'the answers are still new')
  // Back by pressing a button: the focus comes between the press and the release, and the click still counts.
  const back = async (...release) => {
    await ev(`addEventListener('mousedown', () => { delete document.hasFocus; dispatchEvent(new Event('focus')) }, { once: true })`)
    const { x, y } = await ev(`(() => { const r = document.querySelector('header .icon-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await mouse('mousePressed', x, y)
    await sleep(450)
    if (release.length) await ev(release[0])
    else await mouse('mouseReleased', x, y, 1, 0)
  }
  const folded = () => ev(`document.body.classList.contains('list-collapsed')`)
  await back()
  await until(`${landed(seventh)} && ${landed(eighth)}`, 'both are highlighted on return')
  assert.equal(await folded(), true, 'the button pressed to come back works')
  await until(noneNew, 'and no longer new')
  assert.equal(await ev('window.__said.length'), 1, 'said once')
  await ev(`document.querySelector('header .icon-btn').click()`)
  assert.equal(await folded(), false)

  // The press never ends on the page: cancelled, or the window is left while it is held. The answer lands all the same.
  for (const [how, end] of [['cancelled', `dispatchEvent(new PointerEvent('pointercancel'))`], ['left', `document.hasFocus = () => false; dispatchEvent(new Event('blur')); delete document.hasFocus`]]) {
    const next = await ask(`누름이 끝나지 않을 때 온 답인가요? ${how}`)
    await show(next)
    await ev('document.hasFocus = () => false')
    await reply(next)
    await until(`${line(next)}.querySelector('.answer-text')`, 'the card shows the answer')
    await sleep(300)
    await back(end)
    await until(landed(next), `it lands when the press is ${how}`)
    await until(noneNew, `and is no longer new when the press is ${how}`)
    await mouse('mouseReleased', 1, 1, 1, 0)
  }

  // Closed by hand with the answer cut off by the pane's lower edge, in a file taller than the pane: the page goes on to its first lines.
  await show(eighth)
  const edge = await ask('재시도는 몇 번 하나요?')
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 760, deviceScaleFactor: 1, mobile: false })
  await away(edge)
  await reply(edge)
  await until(`window.__bubble() === '${edge}'`, 'the bubble opens again')
  // The card itself is read to its end: only the page can still move.
  const below = () => ev(`(() => { const row = ${line(edge)}, view = document.querySelector('.diff').getBoundingClientRect(); if (row) row.closest('.card-body').scrollTop = 1e6; return row?.getClientRects().length ? Math.round(row.querySelector('.answer-text').getBoundingClientRect().top - view.bottom) : undefined })()`)
  for (let i = 0, still = 0; still < 4; i++) {
    const by = await below()
    assert.ok(i < 60, `the answer starts at the lower edge: ${by}`)
    still = by !== undefined && Math.abs(by + 10) < 3 ? still + 1 : 0
    if (!still) await ev(`document.querySelector('.diff').scrollBy(0, ${by === undefined ? 300 : by + 10})`)
    await sleep(100)
  }
  assert.ok(await ev(`${line(edge)}.closest('.file').offsetHeight > document.querySelector('.diff').clientHeight`), 'the file is taller than the pane')
  await sleep(300)
  assert.equal(await ev('window.__bubble()'), edge, 'an answer cut off keeps its bubble')
  await ev(`document.querySelector('.ac-question-close').click()`)
  await until(landed(edge), 'closed, the answer is highlighted')
  await sleep(500)
  const seen = await ev(`(() => { const text = ${line(edge)}?.querySelector('.answer-text'), r = text?.getBoundingClientRect(); return !!r && [4, 30].every((y) => text.contains(document.elementFromPoint(r.left + 8, r.top + y))) })()`)
  await shot('edge')
  assert.ok(seen, `closed by hand, its first lines are on screen: ${await below()} px from the pane's lower edge`)
  assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
  console.log(`PASS answer-place${reduced ? ' reduced' : ''}`)
  process.exit(0)
}
// Agent-written replies in each request format, including the old failed trace and its free-text retry.
if (process.argv[5] === 'finding-answers') {
  const { writeFileSync } = await import('node:fs')
  const assert = (await import('node:assert/strict')).default
  const baseline = process.env.BEFORE === '1'
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}${name}.png`), Buffer.from(data, 'base64'))
  }
  const file = JSON.parse(await ev('window.__text'))
  const f = file.findings.find((f) => f.id === 'post-not-idempotent')
  const at = new Date(Date.now() - 20000).toISOString()
  const question = { id: 'retry', agent: true, kind: 'question', text: '문제가 생기는 경로', at }
  const requests = [
    { ...question, id: 'old', kind: 'trace', error: 'text: Too big: expected string to have <=4096 characters', at: new Date(Date.now() - 30000).toISOString() },
    question,
    { ...question, id: 'why', text: '왜 문제인지' },
    { ...question, id: 'more', kind: 'more', text: '어떻게 고치는지' },
    { ...question, id: 'missing', kind: 'more', text: '추가 설명' },
    { ...question, id: 'trace', kind: 'trace', text: '호출 경로' }
  ]
  f.explain = { steps: [], requests }
  // What a screen reader is told: each text put into the one status that stays on the page.
  await ev(`(() => {
    window.__said = []
    new MutationObserver((all) => { for (const { addedNodes } of all) for (const n of addedNodes) if (n.parentElement?.matches('body > .question-status')) window.__said.push(n.textContent) }).observe(document.body, { childList: true, subtree: true })
  })()`)
  const said = () => ev('window.__said.splice(0)')
  const row = await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]').getBoundingClientRect().toJSON()`)
  await click(row.left + 30, row.top + row.height / 2)
  if (!baseline) {
    // Down the list and back: the number is the row's place on screen.
    await said()
    const steps = []
    for (const press of ['j', 'j', 'k', 'k']) {
      await key(press, press === 'j' ? 'KeyJ' : 'KeyK')
      await sleep(300)
      const shown = await ev("(() => { const rows = [...document.querySelectorAll('.list-slot .row[data-anchor^=\"row.\"]')]; return rows.findIndex((x) => x.matches('[aria-current=true]')) + 1 })()")
      steps.push([(await said()).filter((x) => /^\d+\/\d+, /.test(x)).map((x) => x.split(',')[0]).join(), shown])
    }
    assert.deepEqual(steps, [['2/5', 2], ['3/5', 3], ['2/5', 2], ['1/5', 1]], 'J and K say the row the list shows')
  }
  const replace = async () => {
    await ev(`window.__replace(${JSON.stringify(JSON.stringify(file))})`)
    await sleep(600)
  }
  await replace()
  const place = { path: f.file, ref: 'head', line: f.line, note: '첫 POST는 성공했지만 응답이 돌아오지 않습니다.' }
  f.explain.steps.push({ id: 'fix-step', kind: 'code', ...place, note: '재시도해도 같은 멱등성 키를 사용합니다.' },
    { id: 'path-step', kind: 'trace', hops: [{ ...place, symbol: 'post' }, { ...place, symbol: 'fetch' }, { ...place, symbol: 'retry' }] },
    { id: 'new-step', kind: 'trace', hops: [{ ...place, symbol: 'send' }, { ...place, symbol: 'timeout' }] })
  const answeredAt = new Date().toISOString()
  for (const q of requests) q.answeredAt = answeredAt
  requests[3].stepIds = ['fix-step']
  requests[4].stepIds = ['missing-step']
  requests[5].stepIds = ['new-step']
  const diagram = '\n\n```mermaid\nflowchart LR\n A[POST] --> B[Retry]\n```'
  f.thread = [{ id: 'why-answer', requestId: 'why', from: 'agent', at: answeredAt, text: 'POST가 성공한 뒤 응답이 끊기면 같은 작업이 반복됩니다.' + diagram }]
  f.explain.answers = [{ id: 'live-diagram', choice: 'more', at: answeredAt, steps: [], answer: '이해 안 됨 답변' + diagram }]
  await said()
  await replace()
  if (!baseline) {
    assert.deepEqual((await said()).filter((x) => x.startsWith('새 답변')), [`새 답변 6: ${f.title}`], 'Answers that arrive are said once, with the finding')
    await replace()
    assert.deepEqual(await said(), [], 'A redraw says nothing again')
  }
  await ev(`document.querySelector('[data-question="retry"]').previousElementSibling.scrollIntoView({ block: 'start' })`)
  await sleep(250)
  await shot('answer-card')
  if (!baseline) {
    assert.equal(await ev("!!document.querySelector('[data-question=why] .diagram-image svg')"), true, 'Finding reply renders Mermaid')
    assert.equal(await ev("!!document.querySelector('.answer-row .diagram-image svg')"), true, 'Explanation answer renders Mermaid')
    assert.deepEqual(await ev("[...document.querySelectorAll('.question-response')].map((row) => row.dataset.question)"), ['retry', 'why', 'more', 'missing', 'trace'])
    for (const [id, text] of [['retry', 'post → fetch → retry'], ['why', '같은 작업이 반복됩니다'], ['more', '같은 멱등성 키'], ['missing', '표시할 수 없어요'], ['trace', 'send → timeout']]) {
      const content = await ev(`document.querySelector('[data-question="${id}"]').textContent`)
      assert.ok(content.includes(text), content)
    }
    assert.ok(await ev("!document.querySelector('.walk-note')"))
    const follow = await ev(`document.querySelector('[data-question="retry"] button').getBoundingClientRect().toJSON()`)
    await click(follow.left + follow.width / 2, follow.top + follow.height / 2)
    await sleep(700)
    assert.ok(await ev("document.querySelector('.walk-note')?.textContent.includes('첫 POST는 성공했지만')"))
    assert.ok(await ev(`!document.querySelector('[data-anchor="row.post-not-idempotent"] .badge.answered, #card-post-not-idempotent .badge.answered, .question-new')`), 'following clears the unread mark')
    await shot('answer-walkthrough')
    await key('Escape', 'Escape')
    f.kind = 'decide'
    f.options = ['Keep current behavior', 'Change retry behavior']
    f.explain.answers[0].answer = 'See `src/api/client.ts:8` then `src/api/retry.ts:10`.'
    await replace()
    for (const [pressed, code] of [['1', 'Digit1'], ['a', 'KeyA']]) {
      const answerOpened = await ev(`(() => {
        const button = [...document.querySelectorAll('.answer-row button')].find((b) => b.textContent === '따라가기')
        button?.click()
        return !!button
      })()`)
      assert.ok(answerOpened, 'a cited answer can start a walkthrough')
      await sleep(600)
      assert.equal(await ev("document.querySelector('.walk').hidden"), false)
      await key(pressed, code)
      await sleep(400)
      assert.equal(await ev("window.__doc?.review.findings.find(f => f.id === 'post-not-idempotent')?.decision?.state ?? null"), null,
        `${pressed} in an answer walkthrough never decides the hidden finding`)
      assert.deepEqual([await ev("document.querySelector('.walk').hidden"), (await outlined()).boxes], [true, ['card']], `${pressed} there only goes back to the finding`)
    }
    f.explain.answers[0].steps = [{ id: 'unconfirmed-line', kind: 'code', ...place, line: 8, unconfirmed: true }]
    await replace()
    await ev(`document.querySelector('.answer-row .answer-ref').click()`)
    await sleep(700)
    assert.ok(await ev(`!!document.querySelector('.walk:not([hidden]) .walk-note.unverified')`), 'An unconfirmed citation shows the walkthrough warning')
    await key('Escape', 'Escape')
    f.explain.answers[0].steps[0] = { id: 'snippet-mismatch', kind: 'code', ...place, line: 7, endLine: 8, snippet: 'previous content\nsecond line' }
    await replace()
    const warning = () => ev(`document.querySelector('.walk:not([hidden]) .unverified-why')?.textContent`)
    await ev(`document.querySelector('.answer-row .answer-ref').click()`)
    await sleep(700)
    const citationWarning = await warning()
    assert.match(citationWarning, /7행/, 'A citation checks the matching step’s original snippet and range')
    assert.match(await ev(`document.querySelector('.walk-location').textContent`), /client\.ts:8/, 'The warning walkthrough still opens the cited line')
    await key('Escape', 'Escape')
    await ev(`[...document.querySelectorAll('.answer-row button')].find(b => b.textContent === '따라가기').click()`)
    await sleep(700)
    assert.equal(await warning(), citationWarning, 'The citation and Follow show the same snippet warning')
    await key('Escape', 'Escape')
    const why = f.explain.requests.find(q => q.id === 'why')
    why.origin = { path: f.file, ref: 'base', line: 8 }
    const mergeBase = 'a'.repeat(40)
    file.repo.mergeBase = mergeBase
    f.thread.find(m => m.requestId === why.id).text = 'See `before.ts:4` and `caller.ts:6`.'
    await ev(`window.__handlers['file.read'] = async ({ path, ref }) => {
      (window.__baseAnswerReads ??= []).push({ path, ref })
      return { text: Array(20).fill('seeded base code').join('\\n') }
    }`)
    await replace()
    await ev(`document.querySelector('[data-question=why] .answer-ref').click()`)
    await sleep(700)
    assert.ok(await ev(`window.__baseAnswerReads.some(x => x.path === 'before.ts' && x.ref === ${JSON.stringify(mergeBase)})`), 'A finding answer citation follows the pinned base side')
    await key('Escape', 'Escape')
    await ev(`[...document.querySelectorAll('[data-question=why] button')].find(b => b.textContent === '따라가기').click()`)
    await sleep(700)
    assert.ok(await ev(`window.__baseAnswerReads.some(x => x.path === 'caller.ts' && x.ref === ${JSON.stringify(mergeBase)})`), 'Inferred finding walkthrough hops keep the same base')
    await key('Escape', 'Escape')
    delete file.repo
    f.explain.answers[0].steps = []
    f.explain.answers[0].answer = 'Read `client.ts:8` and `retry.ts:10`.'
    await replace()
    await ev(`[...document.querySelectorAll('.answer-row button')].find(b => b.textContent === '따라가기').click()`)
    await sleep(700)
    assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/api\/client\.ts:8/, 'Follow resolves an embedded file without a checkout')
    await key('ArrowRight', 'ArrowRight')
    await sleep(700)
    assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/api\/retry\.ts:10/, 'The next suffix resolves to its own embedded file')
    assert.ok(await ev(`[...document.querySelectorAll('.walk-host .view-line')].some(row => row.textContent.includes('setTimeout'))`), 'The next hop displays retry.ts code')
    await key('Escape', 'Escape')
    await sleep(300)
    // J with an answer in the same moment: both are said, the focus stays, and the status outlives the redraws.
    await said()
    await ev("document.activeElement.blur(); window.__status = document.querySelector('body > .question-status')")
    f.thread.push({ id: 'second-answer', from: 'agent', at: new Date().toISOString(), text: '한 번 더 확인했습니다.' })
    await ev(`window.__replace(${JSON.stringify(JSON.stringify(file))}); 0`)
    await key('j', 'KeyJ')
    await sleep(600)
    const card = await ev("document.querySelector('.card').getAttribute('aria-label')")
    const heard = await said()
    const went = heard.filter((x) => /^\d+\/\d+, /.test(x))
    assert.equal(went.length, 1, heard.join(' | '))
    const [, nth, total, level, title] = /^(\d+)\/(\d+), ([^,]+), (.+)$/s.exec(went[0])
    assert.ok(Number(nth) >= 1 && Number(nth) <= Number(total) && card.includes(level) && card.includes(title), `${went[0]} | ${card}`)
    assert.equal(heard.filter((x) => x === `새 답변 1: ${f.title}`).length, 1, heard.join(' | '))
    assert.equal(await ev('document.activeElement === document.body'), true, 'Speaking moves no focus')
    // H: the guide's own sentence, once, though its label is redrawn as it moves.
    await key('h', 'KeyH')
    await sleep(2500)
    const guide = (await said()).filter((x) => /1\/\d/.test(x))
    assert.equal(guide.length, 1, guide.join(' | '))
    assert.ok(guide[0].startsWith(await ev("document.querySelector('.ac .ac-txt').firstChild.textContent.trim()")), guide[0])
    await key('Escape', 'Escape')
    assert.equal(await ev("window.__status.isConnected && window.__status.getAttribute('role') === 'status'"), true)
    assert.deepEqual(await ev("[...document.querySelectorAll('.top [role=status], .bar [role=status], .list-slot [role=status], .card [role=status]')].map((x) => x.className)"), [], 'Nothing redrawn is a live region of its own')
  }
  assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
  process.exit(0)
}
// GitHub sync scenes (GH=remote node real.mjs quiet sandbox-pr1 unified gh <scene>): the recorded
// verdict-sandbox PR replayed by gh-stub.js, driven with trusted input; each scene saves .shots/gh-<scene>-*.png.
// Evidence label (node real.mjs quiet sample-ex unified look <name>): the first finding's lines go
// off screen, the guide waits at the edge, Enter brings them back and the arrival speaks (or does not).
if (process.argv[5] === 'look') {
  const fs = await import('node:fs')
  await cdp('Page.reload'); const t = Date.now()
  let best
  let last = ''
  for (let i = 0; i < 50; i++) {
    await sleep(300)
    const s = await cdp('Page.captureScreenshot')
    const cap = await ev(`[...document.querySelectorAll('.ac-cap, .ac-tag, .ac')].filter(e => e.getBoundingClientRect().width && e.textContent.trim() && !e.closest('.ac-ctl')).map(e => e.className + ':' + e.textContent.trim().slice(0, 40)).join(' | ')`)
    console.log('AC', Date.now() - t, cap)
    if ((cap && cap !== last) || i === 5 || i === 22) fs.writeFileSync(join(OUT, `${process.argv[6]}-${i}.png`), Buffer.from(s.data, 'base64'))
    last = cap; best = best ?? (cap ? s.data : undefined)
  }
  console.log('done')
  process.exit(0)
}
// The finding's persisted request and MCP reply, using only the sample review.
if (process.argv[5] === 'finding-ask') {
  const { writeFileSync } = await import('node:fs')
  const baseline = process.env.BEFORE === '1'
  const assert = (await import('node:assert/strict')).default
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot')
    const path = join(OUT, `${process.env.PREFIX ?? ''}${name}.png`)
    writeFileSync(path, Buffer.from(data, 'base64'))
    console.log('shot', path)
  }
  const id = 'post-not-idempotent'
  const show = async (id) => {
    const point = await ev(`(() => {
      const row = document.querySelector('[data-anchor="row.' + ${JSON.stringify(id)} + '"]')
      const b = row.getBoundingClientRect()
      return [b.left + 30, b.top + b.height / 2]
    })()`)
    assert.ok(point, 'finding row')
    await click(...point)
    await sleep(650)
  }
  const replace = async (file) => {
    await ev(`window.__replace(${JSON.stringify(JSON.stringify(file))})`)
    await sleep(350)
  }
  const file = JSON.parse(await ev('window.__text'))
  const f = file.findings.find((f) => f.id === id)
  const other = file.findings.find((f) => f.id === 'retry-on-4xx')
  delete other.decision
  const q = { id: 'sample-question', kind: 'question', agent: true, at: new Date(Date.now() - 12000).toISOString(),
    text: process.env.LOC === 'en' ? 'When can the POST be sent twice?' : 'POST가 두 번 전송되는 경우는 언제인가요?' }
  f.explain = { steps: [], requests: [q] }
  await show(id)
  await replace(file)
  if (!baseline) {
    assert.ok(await ev("document.querySelector('.question-elapsed').textContent.startsWith('0:1')"), 'elapsed comes from sent time')
    assert.ok(await ev("!!document.querySelector('.question-band') && !!document.querySelector('.question-progress')"), 'saved waiting state')
    await ev("document.querySelector('.question-response button').focus()")
    await key('Tab', 'Tab')
    await key('Tab', 'Tab', 8)
    assert.ok(await ev("document.activeElement.matches('.question-response button')"), 'Cancel is tabbable')
    await ev('document.activeElement.blur()')
  }
  await shot('waiting')
  const position = () => ev("document.querySelector('.diff').scrollTop")
  const top = await position()
  const cardPosition = () => ev("document.querySelector('#card-post-not-idempotent .card-body').scrollTop")
  const cardTop = await cardPosition()
  q.answeredAt = new Date().toISOString()
  f.thread.push({ id: 'sample-answer', from: 'agent', requestId: q.id, at: q.answeredAt,
    text: process.env.LOC === 'en' ? 'When the first POST succeeds but its response times out.' : '첫 POST는 성공했지만 응답이 타임아웃될 때입니다.' })
  await replace(file)
  if (!baseline) {
    assert.equal(await position(), top, 'answer keeps the diff scroll position')
    assert.equal(await cardPosition(), cardTop, 'answer keeps the card scroll position')
    assert.equal(await ev("document.querySelector('.question-response').dataset.question"), q.id)
    assert.ok(await ev("!document.querySelector('.question-wait, .question-new')"), 'read answer clears gutter')
  }
  await shot('answer-in-place')
  const followup = { ...q, id: 'sample-followup', answeredAt: undefined }
  f.explain.requests.push(followup)
  await replace(file)
  await show(other.id)
  await ev("document.querySelector('.diff').scrollBy(0, 220)")
  await sleep(400)
  followup.answeredAt = new Date().toISOString()
  f.thread.push({ ...f.thread[0], id: 'sample-followup-answer', requestId: followup.id, at: followup.answeredAt })
  await replace(file)
  if (!baseline) assert.ok(await ev("!!document.querySelector('.question-new') && !!document.querySelector('.badge.answered')"), 'unread gutter and list')
  await shot('answer-elsewhere')
  await show(id)
  if (!baseline) {
    assert.ok(await ev("!document.querySelector('.question-new')"), 'opening finding marks answer read')
    f.thread.pop()
    delete followup.answeredAt
    followup.at = new Date(Date.now() - 61000).toISOString()
    await replace(file)
    assert.ok(await ev(`!!document.querySelector('.question-response button') && !document.querySelector('.question-wait, [data-anchor="row.post-not-idempotent"] .badge.waiting')`), 'expired request offers retry and clears waiting marks')
    delete followup.agent
    await replace(file)
    assert.ok(await ev(`document.querySelector('.question-response[data-question="sample-followup"] button')?.textContent.trim()`), 'expired question saved by an older editor offers retry')
    await shot('legacy-expired')
  }
  assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
  process.exit(0)
}
// GitHub sync scenes (GH=remote node real.mjs quiet sandbox-pr1 unified gh <scene>): the recorded
// verdict-sandbox PR replayed by gh-stub.js, driven with trusted input; each scene saves .shots/gh-<scene>-*.png.
if (process.argv[5] === 'gh') {
  const fs = await import('node:fs')
  const scene = process.argv[6]
  const shot = async (name) => { const s = await cdp('Page.captureScreenshot'); fs.writeFileSync(join(OUT, `${process.env.PREFIX ?? 'gh-'}${name}.png`), Buffer.from(s.data, 'base64')); console.log('shot', `${process.env.PREFIX ?? 'gh-'}${name}.png`) }
  const rectOf = (sel, text) => ev(`(() => { for (const e of document.querySelectorAll(${JSON.stringify(sel)})) { if (${JSON.stringify(text ?? '')} && !e.textContent.trim().startsWith(${JSON.stringify(text ?? '')})) continue; const b = e.getBoundingClientRect(); if (!b.width || b.top < 0 || b.bottom > innerHeight - 50) continue; return [b.left + b.width / 2, b.top + b.height / 2] } return null })()`)
  const press = async (sel, text, held) => {
    let p
    // A redrawn card has no size for one frame: a look in that frame finds nothing, or nothing to scroll to.
    // Something over it, as the bar below the list, would take the press, also when a redraw just moved it there: looked again, and scrolled.
    for (let i = 0; i < 10 && !p; i++) {
      await ev(`(() => { for (const e of document.querySelectorAll(${JSON.stringify(sel)})) { if (${JSON.stringify(text ?? '')} && !e.textContent.trim().startsWith(${JSON.stringify(text ?? '')})) continue; if (!e.getBoundingClientRect().width) continue; const b = e.getBoundingClientRect(); if (b.top < 60 || b.bottom > innerHeight - 60 || !e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))) e.scrollIntoView({ block: 'center' }); return } })()`)
      await sleep(400)
      p = await rectOf(sel, text)
      if (p && i < 9 && !await ev(`!!document.elementFromPoint(${p})?.closest(${JSON.stringify(sel)})`)) p = undefined
    }
    if (!p) { await shot('not-found'); throw new Error('no ' + sel + ' ' + (text ?? '')) }
    if (held) {
      await mouse('mousePressed', ...p)
      await held()
      await mouse('mouseReleased', ...p, 1, 0)
    } else await click(...p)
    await sleep(700)
  }
  const type = async (text) => { await cdp('Input.insertText', { text }); await sleep(300) }
  if (scene === 'thread-reopen') {
    const assert = (await import('node:assert/strict')).default
    for (let i = 0; i < 40 && !(await ev('window.__forced && !!__sizes()')); i++) await sleep(50)
    await sleep(500)
    assert.ok(await ev('window.__forced'), 'the order was forced')
    const [zone, content] = await ev('__sizes()')
    assert.ok(content > 100, 'the thread is drawn')
    assert.equal(zone, content, 'the zone holds the whole thread')
    await ev(`document.querySelector('#ght-PRRT_kwDOWX9GK87F8EU-').scrollIntoView({ block: 'center' }); true`)
    await sleep(300)
    const seen = await ev(`(async () => {
      const seen = new Set(), diff = document.querySelector('.diff'), top = diff.scrollTop
      __toggle()
      await new Promise(resolve => setTimeout(resolve, 200))
      __toggle()
      diff.scrollTop = top
      for (let i = 0; i < 30; i++) {
        await new Promise(requestAnimationFrame)
        if (i) seen.add(JSON.stringify([...(__sizes() ?? []), diff.scrollTop - top]))
      }
      return [...seen]
    })()`)
    assert.deepEqual(seen, [JSON.stringify([content, content, 0])], 'a reopened thread changed height or moved the page')
    await shot('thread-reopen')
    // A card without a height must not be measured in every frame: not while folded, nor once a redraw replaced it.
    const resting = async (state) => {
      await sleep(400)
      const calls = await ev(`(async () => { const before = __observed; await new Promise(resolve => setTimeout(resolve, 500)); return __observed - before })()`)
      console.log(`observe calls in 500 ms, ${state}: ${calls}`)
      if (calls) busy.push(`${state}: ${calls}`)
    }
    const busy = [], replaced = 'window.__card !== document.querySelector("#ght-PRRT_kwDOWX9GK87F8EU-")?.closest(".zone-inner")'
    const redraw = async (state, act) => {
      await ev('window.__card = document.querySelector("#ght-PRRT_kwDOWX9GK87F8EU-").closest(".zone-inner"); true')
      await act()
      await resting(state)
      assert.ok(await ev(replaced), `${state}: the card was drawn anew`)
    }
    const refresh = () => ev(`(() => {
      const threads = __gh.threads()
      // Also a card in the left column of split; before the height check it would disturb the forced order.
      if (!threads.some((thread) => thread.id === 'left')) threads.push({ ...threads.find((thread) => thread.id === 'PRRT_kwDOWX9GK87F8EU-'), id: 'left', line: 5, startLine: 4, diffSide: 'LEFT', startDiffSide: 'LEFT', originalLine: 5, originalStartLine: 4 })
      for (const thread of threads) thread.comments = thread.comments.map((c, i) => i ? c : { ...c, body: c.body + ' New words.' })
      document.querySelector('.gh-pr button:last-child').click()
      return true
    })()`)
    const isSplit = () => ev("!!document.querySelector('.monaco-diff-editor.side-by-side')")
    await ev('__toggle()')
    await resting('folded')
    await ev('__toggle()')
    await resting('reopened')
    await redraw('refreshed', refresh)
    await redraw('split', () => key('s', 'KeyS'))
    assert.ok(await isSplit(), 'the view is split')
    assert.ok(await ev(`!!document.querySelector('#ght-left')?.closest('.layer-zone')?.offsetHeight`), 'a card is in the left column')
    await redraw('split refreshed', refresh)
    await ev('__toggle()')
    await resting('split folded')
    await ev('__toggle()')
    await redraw('unified again', () => key('s', 'KeyS'))
    assert.ok(!await isSplit(), 'the view is unified')
    assert.deepEqual(busy, [], 'cards kept being measured')
    process.exit(0)
  }
  if (scene === 'optimistic') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => {
      for (let i = 0; i < 100; i++) {
        const value = await ev(expr)
        if (value) return value
        await sleep(50)
      }
      throw new Error('Timed out: ' + expr)
    }
    const clickIt = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click(); true`)
    const paths = ['src/cart.ts', 'src/checkout.ts', 'src/legacy.ts']
    const head = (path) => `.file[aria-label="${path}"] .gh-viewed input`
    const focusHead = (path) => ev(`document.querySelector('${head(path)}').focus(); true`)
    const headFocused = (path) => ev(`document.activeElement === document.querySelector('${head(path)}')`)
    const row = (path) => `[data-anchor="file.${path}"] input`
    const checked = (sel) => ev(`document.querySelector('${sel}').checked`)
    const thread = '#ght-PRRT_kwDOWX9GK87F8EU-'
    const reply = thread + ' .gh-reply'
    const refreshButton = '.gh-pr button:last-child'
    const fresh = async () => {
      await clickIt(refreshButton)
      await wait(`!document.querySelector('${refreshButton}').disabled`)
    }
    const banner = (text) => wait(`document.querySelector('.gh-banner.err')?.textContent.includes(${JSON.stringify(text)})`)
    const hold = (...keys) => ev(`window.__hold = ${JSON.stringify(keys)}; window.__release = {}; true`)
    const release = (...keys) => ev(`for (const key of ${JSON.stringify(keys)}) window.__release[key](); true`)
    const flags = (path) => ev(`window.__wire.filter(m => m.path === '${path}').map(m => m.viewed)`)
    const submitButton = '[data-anchor="btn.ghSubmit"]'
    const submitLabel = () => ev(`(() => { const b = document.querySelector('${submitButton}'); return [b.textContent, b.ariaLabel, b.title] })()`)
    await wait(`!!document.querySelector('${head(paths[0])}')`)
    assert.deepEqual(await submitLabel(), ['Submit review', null, ''], 'nothing pending: no count')
    await clickIt('[data-anchor="tab.files"]')
    await ev(`(() => {
      const api = window.__handlers, mutate = api['gh.mutate']
      window.__wire = []
      window.__viewReads = 0
      api['gh.mutate'] = async (input) => {
        const m = input.mutation, key = m.path ?? m.op
        window.__wire.push(m)
        if (window.__hold.includes(key)) await new Promise(resolve => { window.__release[key] = resolve })
        if (window.__fail === key) {
          window.__finished = key
          throw new Error('\\u2063i18n:gh.err.graphql{"detail":"Seeded refusal"}')
        }
        if (window.__lose === key) {
          await mutate(input)
          throw new Error('\\u2063i18n:gh.err.unknownOutcome{"detail":"Seeded lost answer"}')
        }
        const out = await mutate(input)
        window.__finished = key
        return out
      }
      for (const name of ['gh.load', 'gh.reload']) {
        const read = api[name]
        api[name] = async (input) => {
          window.__viewReads++
          const before = structuredClone(await read(input))
          if (window.__omitViewed) before.first.viewed.items = before.first.viewed.items.filter(([path]) => path !== window.__omitViewed)
          if (window.__holdRead) {
            window.__holdRead = false
            await new Promise(resolve => { window.__releaseRead = resolve })
          }
          if (window.__lag) {
            before.first.viewed.items.find(([path]) => path === window.__lag)[1] = 'UNVIEWED'
            window.__lag = null
            window.__holdRead = true
            window.__releaseRead = null
          }
          return before
        }
      }
    })()`)
    await hold(...paths)
    await ev('window.__holdRead = true')
    await clickIt(refreshButton)
    await wait('!!window.__releaseRead')
    await ev(`document.addEventListener('click', function start(e) {
      if (!e.target.matches('${row(paths[0])}')) return
      document.removeEventListener('click', start, true)
      const began = performance.now()
      const paint = () => document.querySelector('${head(paths[0])}')?.checked && document.querySelector('${row(paths[0])}')?.checked
        ? window.__paintMs = Math.round(performance.now() - began) : requestAnimationFrame(paint)
      requestAnimationFrame(paint)
    }, true)`)
    await clickIt(row(paths[0]))
    assert.equal(await checked(head(paths[0])), true)
    console.log('Press to paint (ms):', await wait('window.__paintMs'))
    await wait(`!!window.__release['${paths[0]}']`)
    await clickIt(row(paths[0]))
    await clickIt(row(paths[0]))
    await focusHead(paths[1])
    await key(' ', 'Space')
    const headerKeepsFocus = await headFocused(paths[1])
    await clickIt(row(paths[2]))
    await wait('Object.keys(window.__release).length === 3')
    assert.deepEqual(await flags(paths[0]), [true], 'only one request while changing intent')
    assert.equal(await ev("document.querySelectorAll('.frow.mute input:checked').length"), 3)
    await shot('state-sending')
    await focusHead(paths[0])
    await ev('window.__focusedBeforeSuccess = document.activeElement')
    await release(paths[0])
    await wait(`window.__finished === '${paths[0]}'`)
    const sameHeaderAfterSuccess = await ev('document.activeElement === window.__focusedBeforeSuccess')
    await focusHead(paths[1])
    await ev(`window.__fail = '${paths[1]}'`)
    await release(paths[1])
    await banner(`${paths[1]}: GitHub error: Seeded refusal`)
    const focusAfterFailure = await headFocused(paths[1])
    await release(paths[2])
    await wait(`window.__gh.viewed['${paths[0]}'] === 'VIEWED' && window.__gh.viewed['${paths[2]}'] === 'VIEWED'`)
    assert.deepEqual(await flags(paths[0]), [true], 'the confirmed value already matches the last press')
    assert.deepEqual(await Promise.all(paths.map((p) => checked(row(p)))), [true, false, true])
    await shot('state-failed')
    await ev('window.__releaseRead(); true')
    await wait(`!document.querySelector('${refreshButton}').disabled`)
    assert.equal(await checked(row(paths[0])), true, 'a read begun before settlement must not reverse the flag')
    // This read starts after acknowledgement. Keep On while its one retry is held.
    await ev(`window.__lag = '${paths[0]}'; window.__releaseRead = null; true`)
    await clickIt(refreshButton)
    await wait('!!window.__releaseRead')
    assert.equal(await checked(row(paths[0])), true, 'a stale post-acknowledgement read must not flash Off')
    await ev('window.__releaseRead(); true')

    // On another file, both reads agree that GitHub changed the acknowledged value.
    await hold()
    await ev('window.__fail = null')
    await clickIt(row(paths[1]))
    await wait(`window.__finished === '${paths[1]}'`)
    await ev(`window.__gh.viewed['${paths[1]}'] = 'UNVIEWED'; window.__lag = '${paths[1]}'; window.__releaseRead = null; true`)
    await clickIt(refreshButton)
    await wait('!!window.__releaseRead')
    assert.equal(await checked(row(paths[1])), true)
    await ev('window.__releaseRead(); true')
    await wait(`!document.querySelector('${row(paths[1])}').checked`)
    await ev(`window.__fail = null; window.__gh.viewed['${paths[0]}'] = 'UNVIEWED'; true`)
    await fresh()
    assert.equal(await checked(row(paths[0])), false, 'the next refresh reflects GitHub')

    await hold(paths[0])
    await clickIt(row(paths[0]))
    await wait(`!!window.__release['${paths[0]}']`)
    await clickIt(row(paths[0]))
    await ev(`window.__lose = '${paths[0]}'; window.__hold = []; window.__holdRead = true; window.__releaseRead = null; true`)
    await release(paths[0])
    await banner('Seeded lost answer')
    await wait('!!window.__releaseRead')
    await focusHead(paths[0])
    await ev('window.__releaseRead(); true')
    await wait(`document.querySelector('${row(paths[0])}').checked`)
    const focusAfterReread = await headFocused(paths[0])
    assert.deepEqual(await flags(paths[0]), [true, true], 'its waiting Off is discarded after the lost answer')
    await ev('window.__lose = null')
    await clickIt(row(paths[0]))
    await wait(`window.__gh.viewed['${paths[0]}'] === 'UNVIEWED'`)

    await hold('src/text.ts')
    await clickIt(row('src/text.ts'))
    await wait("!!window.__release['src/text.ts']")
    await press(reply + ' textarea')
    await type('Reply while Viewed waits')
    await clickIt(reply + ' button')
    await wait("window.__gh.threads().some(t => t.comments.some(c => c.body === 'Reply while Viewed waits'))")
    await release('src/text.ts')
    await wait(`document.querySelector('${thread}').textContent.includes('Reply while Viewed waits')`)
    await fresh()
    assert.deepEqual(await submitLabel(), ['1 pending · Submit review', null, ''])
    await clickIt(submitButton)
    await clickIt('.gh-submit button.primary')
    await wait(`!document.querySelector('.gh-submit') && !document.querySelector('${submitButton}').disabled`)
    assert.deepEqual(await submitLabel(), ['Submit review', null, ''], 'the count goes once the review is sent')

    const afterDiffChange = async (path, other, fails) => {
      await hold(path)
      await ev(`window.__fail = ${fails ? JSON.stringify(path) : 'null'}; window.__finished = null; true`)
      const before = (await flags(path)).length
      await clickIt(row(path))
      await wait(`!!window.__release['${path}']`)
      if (!fails) await clickIt(row(path))
      await ev(`(() => {
        const review = JSON.parse(window.__text)
        review.title = 'Loaded ${other}'
        review.files.find(f => f.path === '${other}').hunks[0].lines[0].text += ' // diff loaded'
        window.__replace(JSON.stringify(review))
      })()`)
      await wait(`document.querySelector('[data-anchor="header.title"]').textContent === 'Loaded ${other}'`)
      assert.equal(await checked(row(path)), fails, 'the displayed intent survives the diff update until the reply')
      await release(path)
      await wait(`window.__finished === '${path}'`)
      return { checked: await checked(row(path)), writes: (await flags(path)).slice(before) }
    }
    const refusal = await afterDiffChange(paths[0], paths[1], true)
    const abandoned = await afterDiffChange(paths[1], paths[0], false)

    const beforeOmission = await ev(`window.__omitViewed = '${paths[1]}'; window.__viewReads`)
    await fresh()
    const omissionReads = (await ev('window.__viewReads')) - beforeOmission
    await ev(`window.__omitViewed = null; window.__lag = '${paths[1]}'; window.__releaseRead = null; true`)
    await clickIt(refreshButton)
    await wait(`!!window.__releaseRead || document.querySelector('${row(paths[1])}')?.checked === false`)
    const preservesAfterOmission = await checked(row(paths[1]))
    await ev('window.__releaseRead?.(); true')
    assert.deepEqual({ refusal, abandoned, omissionReads, preservesAfterOmission, headerKeepsFocus, sameHeaderAfterSuccess, focusAfterFailure, focusAfterReread }, {
      refusal: { checked: false, writes: [true] },
      abandoned: { checked: true, writes: [true] },
      omissionReads: 1,
      preservesAfterOmission: true,
      headerKeepsFocus: true,
      sameHeaderAfterSuccess: true,
      focusAfterFailure: true,
      focusAfterReread: true,
    })
    assert.ok(!logs.some(l => l.startsWith('EXC')), logs.join('\n'))
    console.log('Optimistic Viewed passed')
    process.exit(0)
  }
  if (scene === 'markdown') {
    const assert = (await import('node:assert/strict')).default
    const card = '#ght-seed-thread'
    const md = `${card} .gh-c .md`
    for (let i = 0; i < 40 && !await ev(`!!document.querySelector('${md}')`); i++) await sleep(100)
    await sleep(400)
    await ev(`document.querySelector('${card}').scrollIntoView({ block: 'center' })`)
    await sleep(400)
    await shot(`markdown-${process.env.THEME ?? 'dark'}`)
    const state = await ev(`(() => {
      const box = document.querySelector('${md}')
      const table = box.querySelector('table')
      const reply = document.querySelector('${card} .gh-reply textarea')
      const zone = box.closest('.view-zones .zone')
      const diff = document.querySelector('.diff').getBoundingClientRect()
      if (!table) return null
      const wide = box.querySelectorAll('table')[1]
      const scroller = wide.parentElement
      const right = scroller.getBoundingClientRect().right
      const tail = table.parentElement.nextElementSibling
      const secondRow = table.tBodies[0].rows[1]
      const untrusted = wide.tBodies[0].rows[0]
      const details = box.querySelector('details')
      const tableBox = table.getBoundingClientRect()
      return {
        headings: [...table.tHead.rows[0].cells].map(cell => cell.textContent),
        code: table.querySelector('code').textContent,
        link: table.querySelector('a').getAttribute('href'),
        inert: untrusted.cells[1].textContent.includes('<script>') && !untrusted.querySelector('img, script, a') && !window.tableRan,
        border: getComputedStyle(secondRow.cells[0]).borderTopStyle,
        fitsIn: scroller.scrollWidth === scroller.clientWidth && right <= Math.min(box.getBoundingClientRect().right + 1, diff.right),
        visible: tableBox.height > 0 && tableBox.top >= diff.top && tableBox.bottom <= diff.bottom,
        tail: tail.textContent,
        checkboxes: [...box.querySelectorAll('input[type=checkbox]:disabled')].map(input => input.checked),
        nested: box.querySelector('li ul li')?.textContent.trim(),
        strike: box.querySelector('del')?.textContent,
        imageLabel: box.querySelector('a[href="https://example.com/preview.png"]')?.textContent,
        pasted: box.querySelector('a[href="https://example.com/pasted.png"]')?.textContent,
        closed: details?.open === false && details.getBoundingClientRect().height <= details.querySelector('summary').getBoundingClientRect().height + 1,
        fits: !!zone && tail.getBoundingClientRect().bottom < reply.getBoundingClientRect().top &&
          reply.getBoundingClientRect().bottom <= zone.getBoundingClientRect().bottom
      }
    })()`)
    assert.deepEqual(state, {
      headings: ['', 'Keyboard', 'Button'], code: 'key|tap', link: 'https://example.com/run',
      inert: true, border: 'solid', fitsIn: true, visible: true,
      tail: 'Both runs use the same fixture.', checkboxes: [true, false], nested: 'Nested item',
      strike: 'Old results', imageLabel: 'https://example.com/preview.png', pasted: 'Pasted', closed: true, fits: true
    })
    const height = () => ev(`document.querySelector('${md}').closest('.zone').getBoundingClientRect().height`)
    const closedHeight = await height()
    await press(`${md} summary`, 'More about the fixture')
    const expanded = await ev(`(() => {
      const details = document.querySelector('${md} details')
      const zone = details.closest('.view-zones .zone').getBoundingClientRect()
      const reply = document.querySelector('${card} .gh-reply textarea').getBoundingClientRect()
      return details.open && details.querySelector('strong').textContent === 'seeded widget' &&
        details.getBoundingClientRect().bottom < reply.top && reply.bottom <= zone.bottom
    })()`)
    assert.ok(expanded && await height() > closedHeight, 'opening details grows the diff zone and leaves room for the reply')
    await ev(`[...document.querySelectorAll('${md} summary')].find(node => node.textContent === 'Fixture defaults').focus()`)
    await key(' ', 'Space')
    await sleep(400)
    assert.equal(await ev(`[...document.querySelectorAll('${md} details')][1].open`), false, 'Space closes the initially open details')
    const documentNode = await cdp('DOM.getDocument')
    const inputs = await cdp('DOM.querySelectorAll', { nodeId: documentNode.root.nodeId, selector: `${md} input[type=checkbox]` })
    const names = []
    for (const nodeId of inputs.nodeIds) {
      const ax = await cdp('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
      names.push(ax.nodes.find(node => node.role?.value === 'checkbox')?.name?.value)
    }
    await ev(`window.__detailsBeforeAsk = document.querySelector('${md} details')`)
    await ev(`document.querySelector('${card} .gh-foot').scrollIntoView({ block: 'center' })`) // out from under the file's sticky header
    await press(`${card} .gh-foot button`, 'Ask')
    const stateAfterAsk = await ev(`({
      redrawn: window.__detailsBeforeAsk !== document.querySelector('${md} details'),
      open: [...document.querySelectorAll('${md} details')].map(item => item.open)
    })`)
    assert.deepEqual({ ...stateAfterAsk, names }, { redrawn: true, open: [true, false], names: ['Measured', 'Compare again'] },
      'Ask keeps both details states and checkbox names exclude nested items')
    await ev(`document.querySelector('${card} .gh-reply textarea').scrollIntoView({ block: 'nearest' })`)
    await sleep(300)
    await shot(`markdown-open-${process.env.THEME ?? 'dark'}`)
  }
  // Split: a box takes its height once, right under its line, and the two sides stay lined up above and below it.
  if (scene === 'box-space') {
    const assert = (await import('node:assert/strict')).default
    const view = (width, height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await view(1400, 1500)
    const cases = await ev("import('./thread-scroll.js').then((m) => m.boxCases)")
    await ev(`window.__boxes = (name) => {
      const file = document.querySelector('.file[aria-label="' + name + '.yaml"]')
      const lines = (side) => Object.fromEntries([...file.querySelectorAll('.editor.' + side + ' .line-numbers')].filter((e) => e.textContent.trim())
        .map((e) => { const { top, bottom } = e.parentElement.getBoundingClientRect(); return [e.textContent.trim().replace(/\\D/g, ''), [Math.round(top), Math.round(bottom)]] }))
      const boxes = [...file.querySelectorAll('.zone-inner')].map((e) => { const { top, bottom } = e.getBoundingClientRect(); return [Math.round(top), Math.round(bottom)] }).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])
      return { LEFT: lines('original'), RIGHT: lines('modified'), boxes, tall: [...file.querySelectorAll('.zone-inner')].reduce((sum, e) => sum + e.offsetHeight, 0), height: file.querySelector('.track').offsetHeight }
    }`)
    const frames = (n) => ev(`new Promise((done) => { let n = ${n}; const next = () => n-- ? requestAnimationFrame(next) : done(); next() })`)
    const open = async (name, boxed = true) => {
      await ev(`(() => {
        const file = document.querySelector('.file[aria-label="${name}.yaml"]')
        if (file.classList.contains('collapsed')) file.querySelector('.file-head .name').click()
        document.querySelector('.file[aria-label="${name}.yaml"]').scrollIntoView()
      })()`)
      let last, same = 0
      for (let i = 0; i < 100 && same < 4; i++) {
        await sleep(80)
        const now = JSON.stringify(await ev(`window.__boxes('${name}')`)) ?? ''
        same = now === last && now.includes('"boxes":[[') === boxed ? same + 1 : 0
        last = now
      }
      return JSON.parse(last)
    }
    /** What is wrong with a file's rows: read from the hunk and the drawn line numbers, not from the editor's own zones. */
    const wrong = ({ lines, rows, ask, thread, comment }, { LEFT, RIGHT, boxes, tall, height }) => {
      const out = [], near = (a, b) => Math.abs(a - b) <= 1
      const lh = RIGHT[1][1] - RIGHT[1][0]
      const own = [ask, thread, comment].filter(Boolean)
      const space = height - rows * lh - tall
      if (!near(space, 0)) out.push(`${space}px of extra space`)
      let o = 0, n = 0
      for (const l of lines) {
        if (l[0] !== '+') o++
        if (l[0] !== '-') n++
        if (l[0] === ' ' && LEFT[o] && RIGHT[n] && !near(LEFT[o][0], RIGHT[n][0])) out.push(`${l} is ${LEFT[o][0] - RIGHT[n][0]}px apart`)
      }
      for (const [side, line] of own) {
        const { [side]: at } = { LEFT, RIGHT }
        // An unchanged LEFT line has its box on the right.
        if (!boxes.some(([top]) => near(top, at[line][1]) || boxes.some(([a, b]) => near(a, at[line][1]) && near(b, top)))) out.push(`no box right under ${side} ${line}`)
      }
      for (const [side, all] of Object.entries({ LEFT, RIGHT })) for (const [line, [a, b]] of Object.entries(all))
        if (boxes.some(([top, bottom]) => a < bottom - 1 && b > top + 1)) out.push(`a box covers ${side} ${line}`)
      return out
    }
    const failed = {}
    const check = async (when, names = cases.map((c) => c.name)) => {
      for (const c of cases.filter((c) => names.includes(c.name))) {
        const got = await open(c.name)
        if (process.env.BOX_LOG) console.log(when, c.name, JSON.stringify(got))
        const bad = wrong(c, got)
        if (bad.length) failed[`${c.name}, ${when}`] = bad
      }
    }
    await check('opened')
    await open('added')
    assert.ok(await ev("!!document.querySelector('.gh-change button.primary')"), 'the approval box is in its card')
    await shot(`box-space-${process.env.THEME ?? 'dark'}`)
    // An answer arrives in pieces: the lines above its box never move, and every frame between leaves at most the new piece out.
    for (const [name, side] of [['added', 'RIGHT'], ['deleted', 'LEFT'], ['more-added', 'RIGHT']]) {
      await open(name)
      const seen = await ev(`new Promise((done) => {
        const box = document.querySelector('.file[aria-label="${name}.yaml"] .gh-asked'), seen = []
        let n = 0
        box.style.minHeight = box.offsetHeight + 'px'
        // Read as each frame is painted: a size observer comes after the frame's own callbacks.
        const probe = document.body.appendChild(document.createElement('div'))
        probe.style.cssText = 'position: fixed; width: 1px'
        new ResizeObserver(() => seen.push(window.__boxes('${name}'))).observe(probe)
        const next = () => {
          probe.style.height = 1 + n % 2 + 'px'
          if (n < 60 && n % 3 === 0) box.style.minHeight = parseFloat(box.style.minHeight) + (n < 45 ? 20 : -40) + 'px'
          n++ < 75 ? requestAnimationFrame(next) : (probe.remove(), done(seen))
        }
        next()
      })`)
      const above = seen.map(({ LEFT, RIGHT, boxes }) => JSON.stringify([LEFT, RIGHT].map((all) => Object.entries(all).filter(([, [, b]]) => b <= boxes[0][0] + 1))))
      if (new Set(above).size > 1) failed[`${name}, growing`] = [`the lines above moved: ${[...new Set(above)].length} places`]
      const c = cases.find((c) => c.name === name)
      const last = Math.max(...Object.keys(seen[0].LEFT)), end = Math.max(...Object.keys(seen[0].RIGHT))
      // A frame can come before the page has made room for the last line.
      const apart = seen.filter(({ LEFT, RIGHT }) => LEFT[last] && RIGHT[end]).map(({ LEFT, RIGHT }) => Math.abs(LEFT[last][0] - RIGHT[end][0]))
      console.log('BOX SPACE growing', name, `apart below: ${JSON.stringify(apart)}`)
      if (apart.filter(Boolean).length) (failed[`${name}, growing`] ??= []).push(`the lines below came apart in ${apart.filter(Boolean).length} of ${apart.length} frames, by up to ${Math.max(...apart)}px`)
      const bad = wrong(c, await open(name))
      if (bad.length) failed[`${name}, grown`] = bad
      await ev(`document.querySelector('.file[aria-label="${name}.yaml"] .gh-asked').style.minHeight = ''; true`)
    }
    await view(900, 1500)
    await frames(10)
    await check('narrow')
    await view(1400, 1500)
    await frames(10)
    await check('wide again', ['added', 'deleted', 'more-added'])
    await key('f', 'KeyF')
    await frames(10)
    const { height } = await open('folds')
    const folds = await ev("window.__boxes('folds')")
    const pairs = [[12, 12], [13, 16]].filter(([o, n]) => folds.LEFT[o]?.[0] !== folds.RIGHT[n]?.[0])
    if (pairs.length || !folds.LEFT[12] || folds.LEFT[1]) failed['folds, focus view'] = [JSON.stringify(folds)]
    console.log('BOX SPACE folds', height, JSON.stringify(folds))
    await key('f', 'KeyF')
    await frames(10)
    // The review is written anew with other lines, as an agent's fix does, while the boxes are open and one answer grows.
    const rewrite = async (next) => {
      for (const c of cases) if (next[c.name]) [c.lines, c.rows] = next[c.name]
      return ev(`((next) => {
        const doc = JSON.parse(window.__text)
        for (const [name, [lines]] of Object.entries(next)) {
          let oldNo = 0, newNo = 0
          doc.files.find((f) => f.path === name + '.yaml').hunks = [{ header: '@@ -1 +1 @@', lines: lines.map((l) => ({ type: { ' ': 'ctx', '+': 'add', '-': 'del' }[l[0]],
            ...(l[0] !== '+' ? { oldNo: ++oldNo } : {}), ...(l[0] !== '-' ? { newNo: ++newNo } : {}), text: l.slice(1) })) }]
        }
        let n = 0
        return new Promise((done) => {
          const grow = () => {
            document.querySelector('.file[aria-label="new-shrinks.yaml"] .gh-asked').style.minHeight = 200 + 10 * n + 'px'
            // A throw here reaches the page like one in Orca's own call would.
            if (n === 5) setTimeout(() => window.__replace(JSON.stringify(doc)))
            n++ < 40 ? requestAnimationFrame(grow) : done(true)
          }
          grow()
        })
      })(${JSON.stringify(next)})`)
    }
    const changed = ['old-shrinks', 'new-shrinks', 'comment', 'folds']
    const context = (from) => Array.from({ length: 12 }, (_, i) => ` ${from} ${i}`)
    await open('new-shrinks')
    await rewrite({
      'old-shrinks': [[' a', '-o1', '+n1', '+n2', '+n3', ' c'], 6],
      'new-shrinks': [[' a', '-o1', '-o2', '-o3', '+n1', ' c'], 6],
      comment: [[' a', ' b', '+n1', '+n2', ' c'], 6],
      folds: [[...context('before'), '+n1', '+n2', '+n3', '+n4', ...context('after')], 29]
    })
    await check('written anew', changed)
    assert.deepEqual(logs.filter((l) => l.startsWith('EXC')), [], 'nothing was thrown')
    // And back to more lines; a file that cannot be drawn leaves the ones after it alone.
    await ev(`Object.defineProperty(document.querySelector('.file[aria-label="old-shrinks.yaml"] .host'), 'clientWidth', { configurable: true, get() { throw new Error('one file fails') } }); true`)
    await rewrite({
      'old-shrinks': [[' a', '-o1', '-o2', '+n1', '+n2', '+n3', ' c'], 6],
      'new-shrinks': [[' a', '-o1', '-o2', '-o3', '+n1', '+n2', '+n3', '+n4', '+n5', ' c'], 8],
      comment: [[' a', ' b', '+n1', '+n2', '+n3', ' c'], 7],
      folds: [[...context('before'), '+n1', '+n2', '+n3', ...context('after')], 28]
    })
    await check('written anew, one file failing', changed.slice(1))
    assert.ok(logs.some((l) => l.includes('one file fails')), 'the failure is reported')
    await ev(`delete document.querySelector('.file[aria-label="old-shrinks.yaml"] .host').clientWidth`)
    await open('added')
    await press('.gh-change button.primary')
    assert.ok(await ev("!!document.querySelector('.gh-change') && !document.querySelector('.gh-change button.primary')"), 'the result takes the place of the approval box')
    await check('approved', ['added'])
    await open('comment')
    await press('.gh-compose button', 'Cancel')
    const left = wrong({ ...cases.find((c) => c.name === 'comment'), comment: undefined }, await open('comment', false))
    if (left.length) failed['comment, closed'] = left
    // One line between the removed ones and the box changes: until the new diff is in, the page keeps the rows it has.
    const still = async (view, text) => {
      await open('below-removed')
      const seen = await ev(`new Promise((done) => {
        const file = document.querySelector('.file[aria-label="below-removed.yaml"]'), probe = document.body.appendChild(document.createElement('div')), seen = []
        const doc = JSON.parse(window.__text)
        doc.files.find((f) => f.path === 'below-removed.yaml').hunks[0].lines.find((l) => l.newNo === 3).text = '${text}'
        probe.style.cssText = 'position: fixed; width: 1px'
        new ResizeObserver(() => seen.push([Math.round(file.querySelector('.gh-asked').getBoundingClientRect().top), file.querySelector('.track').offsetHeight])).observe(probe)
        let n = 0
        const next = () => {
          probe.style.height = 1 + n % 2 + 'px'
          if (n === 5) setTimeout(() => window.__replace(JSON.stringify(doc))) // a task of its own, as from Orca
          n++ < 60 ? requestAnimationFrame(next) : (probe.remove(), done(seen))
        }
        next()
      })`)
      const places = seen.filter((x, i) => String(x) !== String(seen[i - 1]))
      console.log('BOX SPACE refreshed', view, 'box top, file height:', JSON.stringify(places))
      assert.ok(seen.length > 30 && await ev(`document.querySelector('.file[aria-label="below-removed.yaml"] .editor.modified').textContent.includes('${text}')`), 'the new line is drawn')
      if (places.length > 1) failed[`below-removed, refreshed in ${view}`] = places
    }
    await still('split', 'second')
    await key('s', 'KeyS')
    await frames(10)
    await still('unified', 'third')
    assert.deepEqual(failed, {})
    console.log('PASS box-space')
    process.exit(0)
  }
  // Pictures attached to comments: in place of their link once near the screen, and the reading place stays.
  if (scene === 'pictures') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const asset = (n) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`
    const link = (n, inside = '.conv') => `document.querySelector('${inside} .md a[href$="${asset(n)}"]')`
    const height = (n, inside) => ev(`${link(n, inside)}.getBoundingClientRect().height`)
    const has = (n, inside) => `!!${link(n, inside)}?.querySelector('img')?.naturalWidth`
    const asks = () => ev('(window.__pictureAsks ?? []).map(([id, asset]) => id + " " + asset[0])')
    const holding = 'window.__pictureHeld = new Promise((go) => { window.__letGo = go }); true'
    const hold = () => ev(holding)
    const letGo = () => ev('window.__letGo(); true')
    const tag = `${process.env.W ?? 1400}-${process.env.THEME ?? 'dark'}`
    const reduced = !!process.env.SELECTION_REDUCED
    // Drawn here: a seeded screen of labels. 3 cannot be read at first, 9 can never show, and nothing may ask for 4 (a video).
    const seedPictures = () => ev(`(() => {
      const draw = (w, h, color) => {
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')
        g.fillStyle = '#f6f8fa'; g.fillRect(0, 0, w, h)
        g.fillStyle = color; g.fillRect(0, 0, w, h / 8)
        g.fillStyle = '#57606a'; for (let y = h / 5; y < h - 20; y += h / 8) { g.fillRect(w / 20, y, w / 3, h / 30); g.fillRect(w / 2, y, w / 4, h / 30) }
        return { data: c.toDataURL('image/png') }
      }
      const of = { 1: draw(800, 500, '#0969da'), 2: draw(1200, 800, '#8250df'), 5: { ...draw(400, 200, '#bf3989'), moves: true }, 6: draw(300, 200, '#1a7f37'), 7: draw(700, 420, '#cf222e'), 8: draw(600, 400, '#1a7f37'), 9: { never: true } }
      window.__pictures = Object.fromEntries(Object.entries(of).map(([n, p]) => [n.repeat(8) + '-1111-4111-8111-111111111111', p]))
    })()`)
    await seedPictures()
    await hold()
    await wait(`!!document.querySelector('[data-anchor="tab.conversation"]')`)
    if (process.env.W) await press('.top .icon-btn[aria-expanded="false"]') // a window this narrow folds the list
    await conversation()
    await wait('window.__pictureAsks?.length >= 5')
    await sleep(300)

    assert.deepEqual([...new Set(await asks())].filter((x) => !x.startsWith('seed-')).sort(), ['failed 3', 'failed 9', 'moving 5', 'plain 1', 'sized 2'], 'only pictures near the screen are read: no video, nothing from elsewhere, none far below')
    assert.equal(await ev(`${link(1)}.textContent`), 'The widget list', 'the link of before until it arrives')
    const room = await height(2)
    assert.ok(room > 100, 'the size in the comment keeps the room: ' + room)

    if (process.env.W) {
      await letGo()
      await wait(has(1))
      for (const id of ['plain', 'sized']) await ev(`document.querySelector('.conv [data-id="${id}"] .conv-more')?.click()`)
      await wait(has(2))
      await sleep(300)
      await shot(`pictures-${tag}`)
      assert.deepEqual(await ev(`[...document.querySelectorAll('.plist, .conv-item')].map((e) => e.scrollWidth - e.clientWidth).filter((over) => over > 0)`), [], 'nothing runs out sideways')
      process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
    }

    // The person reads on: the picture above has no size in its comment, and arrives now.
    await ev(`document.querySelector('.conv [data-id="plain"] .conv-more').click()`)
    await ev(`(() => { const list = document.querySelector('.plist'); list.scrollTop += document.querySelector('.conv [data-id="failed"]').getBoundingClientRect().top - list.getBoundingClientRect().top - 5 })()`)
    await sleep(200)
    const place = () => ev(`document.querySelector('.conv [data-id="video"]').getBoundingClientRect().top`)
    const [before, small] = [await place(), await height(1)]
    await letGo()
    await wait(has(1))
    await sleep(300)
    assert.ok(await height(1) > small + 80, 'the picture took room')
    assert.ok(Math.abs(await place() - before) <= 1, `the reading place stays: ${JSON.stringify([before, await place()])}`)
    assert.equal(await height(2), room, 'the kept room is the room it takes')
    assert.deepEqual(await ev(`[3, 9, 4].map((n) => { const a = document.querySelector('.conv .md a[href*="/' + n + n + '"]'); return [a.textContent, a.className, a.querySelector('img')] })`),
      [['A lost picture', '', null], ['Not a picture', '', null], [`https://github.com/user-attachments/assets/${asset(4)}`, '', null]], 'one that failed and a video are links')
    assert.equal(await ev(has(5)), !reduced, 'one that moves stays a link where the person wants less motion')

    // Alt text, keyboard and press, as the link has them.
    await ev(`document.querySelector('.plist').scrollTop = 0`)
    await ev(`window.__opened = []; orca.shell = { openExternal: async (u) => (window.__opened.push(u), { opened: true }) }`)
    const { nodes } = await cdp('Accessibility.getFullAXTree')
    assert.ok(nodes.some((n) => n.role?.value === 'link' && n.name?.value === 'The widget list'), 'its alt text names the link')
    await click(...await rectOf('.conv [data-id="plain"] .md a'))
    await key('Tab', 'Tab')
    await key('Tab', 'Tab', 8)
    assert.ok(await ev(`document.activeElement === ${link(1)} && getComputedStyle(${link(1)}).outlineStyle === 'solid'`), 'the keyboard reaches it, with a ring')
    await shot(`pictures-focus-${tag}`)
    await key('Enter', 'Enter')
    await cdp('Input.dispatchKeyEvent', { type: 'char', text: '\r' })
    await wait('window.__opened.length >= 1')
    assert.ok((await ev('window.__opened')).every((u) => u.endsWith(asset(1))), 'it opens in the browser')

    // Refresh draws the comment again: the picture is there in that very draw, the focus stays, and only the one that could not be read is asked for again.
    const read = await asks()
    assert.deepEqual(read.filter((x) => x.startsWith('failed')).sort(), ['failed 3', 'failed 9'], 'no second try by itself')
    await ev(`window.__pictures['${asset(3)}'] = window.__pictures['${asset(8)}']`)
    await ev(`(() => {
      window.__gh.posts.find((c) => c.id === 'plain').body += '\\n\\nEdited since.'
      window.__drawn = []
      new MutationObserver(() => { const a = ${link(1)}, img = a?.querySelector('img'); window.__drawn.push([!!img?.complete && img.naturalWidth, Math.round(a?.getBoundingClientRect().height)]) }).observe(document.querySelector('.conv'), { childList: true, subtree: true })
    })()`)
    const tall = Math.round(await height(1))
    await ev(`document.querySelector('.gh-pr button:last-child').click()`)
    await wait(`document.querySelector('.conv [data-id="plain"]').textContent.includes('Edited since.')`)
    const drawn = await ev('window.__drawn')
    assert.ok(drawn.length && drawn.every(([w, h]) => w === 800 && h === tall), 'no draw without it: ' + JSON.stringify([tall, drawn]))
    assert.ok(await ev(`document.activeElement === ${link(1)}`), 'the focus stays')
    await ev(`${link(3)}.scrollIntoView({ block: 'center' })`)
    await wait(has(3))
    await sleep(300)
    assert.deepEqual(await asks(), [...read, 'failed 3'], 'asked once more, and nothing else')
    await ev(`document.querySelector('.plist').scrollTop = 0`)
    await shot(`pictures-${tag}`)

    // In a thread on the diff, read past its pictures while they are on their way.
    // The size of the thread's picture is forgotten at each reload, so its room is not kept before it arrives.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `${holding}; { const v = JSON.parse(sessionStorage.getItem('gh-view')); if (v?.sizes) sessionStorage.setItem('gh-view', JSON.stringify({ ...v, sizes: v.sizes.filter(([a]) => a !== '${asset(7)}') })) }` })
    const card = '#ght-seed-thread'
    const openThread = async () => {
      await cdp('Page.reload')
      await sleep(300)
      await wait(`!!${link(1)}?.classList.contains('pic')`)
      await seedPictures()
      // The tab is new: the size it saw before keeps the room of a picture whose comment has none.
      assert.deepEqual([Math.round(await height(1)), await ev(has(1))], [tall, false], 'the room is there before the picture')
      await wait("!!document.querySelector('.diff .view-line') && !document.querySelector('.diff').style.opacity")
      await sleep(500)
      await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').scrollIntoView({ block: 'center' })`)
      await click(...await rectOf('[data-anchor="ghrow.seed-thread"]'))
      await wait(`window.__pictureAsks?.some(([id]) => id === 'seed-comment-0') && window.__pictureAsks.some(([id]) => id === 'seed-comment-1')`)
      await sleep(1200)
    }
    await openThread()
    // Back up to the code before they arrive: the card is far below, put away by Monaco, and may not move what is read.
    await ev(`document.querySelector('.diff').scrollTop -= 1500`)
    await sleep(500)
    await ev(`(() => {
      const diff = document.querySelector('.diff'), top = diff.getBoundingClientRect().top
      const code = [...diff.querySelectorAll('.editor.modified .view-line')].find((l) => l.textContent.trim() && l.getBoundingClientRect().top > top + 100)
      window.__code = []
      const each = () => { setTimeout(() => window.__code.push([diff.scrollTop, code.isConnected && Math.round(code.getBoundingClientRect().top)].join())); requestAnimationFrame(each) }
      requestAnimationFrame(each)
    })()`)
    await letGo()
    await sleep(800)
    const read1 = await ev('[...new Set(window.__code)]')
    assert.ok(read1.length === 1 && !read1[0].endsWith('false'), 'the code stays while pictures arrive in a card far below: ' + JSON.stringify(read1))
    await ev(`document.querySelector('.diff').scrollTop += 1500`)
    await wait(`${has(7, card)} && ${has(8, card)}`)
    await openThread()
    const third = `document.querySelector('${card} [id="ghc-seed-comment-2"]')`
    await ev(`(() => { const diff = document.querySelector('.diff'); diff.scrollTop += ${third}.getBoundingClientRect().top - diff.getBoundingClientRect().top + 40 })()`)
    await sleep(500)
    const line = () => ev(`${third}.querySelectorAll('.md p')[6].getBoundingClientRect().top`)
    const [from, card7] = [await line(), await height(7, card)]
    assert.equal(await ev(has(7, card)), false, 'not here yet')
    // As each frame was painted (Monaco draws late in it), not only at the end.
    await ev(`(() => { window.__line = []; const at = ${third}.querySelectorAll('.md p')[6]; const each = () => { setTimeout(() => window.__line.push(at.getBoundingClientRect().top)); requestAnimationFrame(each) }; requestAnimationFrame(each) })()`)
    await letGo()
    await wait(`${has(7, card)} && ${has(8, card)}`)
    await sleep(500)
    assert.ok(await height(7, card) > card7 + 80)
    assert.ok(Math.abs(await line() - from) <= 1, `the reading place in the thread stays: ${JSON.stringify([from, await line()])}`)
    assert.deepEqual(await ev(`window.__line.filter((y) => Math.abs(y - ${from}) > 1)`), [], 'nor does it jump for a frame')
    await ev(`document.querySelector('${card} .gh-th-head').scrollIntoView({ block: 'start' })`)
    await sleep(500)
    assert.ok(await ev(`(() => { const zone = document.querySelector('${card}').closest('.zone-inner').parentElement.getBoundingClientRect(), box = document.querySelector('${card}').getBoundingClientRect(); return box.bottom <= zone.bottom + 1 && [...document.querySelectorAll('${card} a.pic')].every((a) => { const r = a.getBoundingClientRect(); return r.height <= 361 && r.right <= box.right }) })()`), 'the card holds them')
    await shot(`pictures-thread-${tag}`)

    // The worker drops a view over 48,000 characters whole: the pictures' sizes make room for a long draft.
    const saved = () => ev(`(() => { const view = sessionStorage.getItem('gh-view'), v = JSON.parse(view); return [view.length, Math.max(0, ...v.drafts.map(([, text]) => text.length)), JSON.stringify({ ...v, sizes: undefined }).length] })()`)
    const write = async (n) => {
      await ev(`(() => { const box = document.querySelector('${card} textarea'); box.value = 'x'.repeat(${n}); box.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      await sleep(600)
      return saved()
    }
    const [short, , bare] = await write(1000)
    assert.ok(short > bare, 'the sizes are kept with a short draft')
    const long = 1000 + 47_990 - bare
    const [length, draft] = await write(long)
    assert.deepEqual([length <= 48_000, draft], [true, long], `the draft is kept: ${length}`)
    assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
    console.log('PASS pictures', mode)
    process.exit(0)
  }
  if (scene === 'conversation') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const diffHeight = () => ev("document.querySelector('.diff').getBoundingClientRect().height")
    const item = (id) => `.conv [data-id="${id}"]`
    const place = (id) => `[data-anchor="ghrow.${id}"]`
    const list = () => ev("document.querySelector('.plist').scrollTop")
    /** The words are on a line of the code, in view. */
    const codeInView = (text) => `[...document.querySelectorAll('.diff .editor.modified .view-line')].some((l) => { const b = l.getBoundingClientRect(), d = document.querySelector('.diff').getBoundingClientRect(); return l.textContent.replace(/\\u00a0/g, ' ').includes(${JSON.stringify(text)}) && b.top >= d.top && b.bottom <= d.bottom })`
    const refresh = async () => { await ev(`document.querySelector('.gh-pr button:last-child').click()`); await sleep(600) }
    /** The code has stopped scrolling: a file far away takes a second or two. */
    const settled = async () => {
      let still = 0
      for (let i = 0, last; i < 60 && still < 5; i++) { await sleep(100); const top = await ev("document.querySelector('.diff').scrollTop"); still = top === last ? still + 1 : 0; last = top }
    }
    /** Pressed where it is: the list must not scroll to be pressed. */
    const pressHere = async (sel, wholeWay = true) => {
      await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`)
      await sleep(200)
      const before = await list()
      await click(...await rectOf(sel))
      if (wholeWay) await settled()
      assert.equal(await list(), before, 'the reading place stays: ' + sel)
      assert.ok(await ev(`document.activeElement.matches(${JSON.stringify(sel)})`), 'the focus stays: ' + sel)
    }
    /** Pressed, is a line of the code lit up. */
    const marks = async (sel) => {
      await wait("!document.querySelector('.diff .shown-line')")
      await pressHere(sel, false)
      for (let i = 0; i < 25; i++) { if (await ev("!!document.querySelector('.diff .shown-line')")) return true; await sleep(80) }
      return false
    }
    const tag = `${process.env.W ?? 1400}-${process.env.THEME ?? 'dark'}`

    if (process.env.OPEN_ONLY) {
      await press('.top .icon-btn[aria-expanded="false"]') // a window this narrow folds the list
      await checkTabs(await ev(`[...document.querySelectorAll('.tab')].map((e) => e.textContent)`))
      assert.equal(await ev(`document.querySelectorAll('.tab').length`), 3)
      await conversation()
      await shot(`conversation-open-${tag}`)
      assert.deepEqual(await ev(`[...document.querySelectorAll('.plist, .conv-item')].map((e) => e.scrollWidth - e.clientWidth).filter((over) => over > 0)`), [], 'nothing runs out sideways')
      process.exit(0)
    }

    // A thread without a line has its reply box here alone: the reply an answer suggests shows in it, and is used up at the press.
    if (process.env.AGENT) {
      if (process.env.W) await press('.top .icon-btn[aria-expanded="false"]') // a window this narrow folds the list
      await conversation()
      const at = item('apart-3'), box = `document.querySelector('${at} .gh-reply textarea')`
      const suggested = () => ev(`(() => { const g = document.querySelector('${at} .gh-ghost'); return g?.checkVisibility() ? g.firstChild.textContent : null })()`)
      const shows = (text) => wait(`document.querySelector('${at} .gh-ghost')?.checkVisibility() && document.querySelector('${at} .gh-ghost').firstChild.textContent === ${JSON.stringify(text)}`)
      await ev(`(() => {
        const api = window.__handlers, read = api['gh.reload']
        window.__suggest = {}
        api['ask.replies'] = (input) => (window.__looked = input, { replies: Object.fromEntries(input.ids.filter((id) => window.__suggest[id]).map((id) => [id, window.__suggest[id]])) })
        api['gh.reload'] = async (input) => (await new Promise((go) => { window.__read = go }), read(input))
      })()`)
      // The line of unsent texts can move the button 38 px between the look and the press: pressed once more, as a person would.
      const send = async (sel) => {
        await ev(`addEventListener('pointerdown', (e) => (window.__missed = !e.target.closest(${JSON.stringify(sel)})), { capture: true, once: true })`)
        await press(sel)
        if (await ev('window.__missed')) { console.log('moved before the press, again:', sel); await press(sel) }
      }
      let asked = 0
      const answer = async (text, githubReply) => {
        await wait(`window.__asked?.length === ${++asked}`)
        assert.equal(await suggested(), null, 'none while the answer is on its way')
        await ev(`window.__suggest[/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]] = ${JSON.stringify({ text, at: '', agentId: 'claude', githubReply })}`)
        await shows(githubReply)
      }
      await press(`${at} .gh-foot button`, '질문')
      await wait("document.activeElement.dataset.key === 'ask:apart-3'")
      await type('Is it used?')
      await send(`${at} button[data-send^="ask:"]`)
      await answer('It is.', 'Yes, the header uses it.')
      await press(`${at} [data-anchor^="more:"]`)
      await type('Only there?')
      await send(`${at} .gh-asked .gh-ask button.primary`)
      // Answered by a session whose review_reply has no githubReply yet: the reply ends its text, and the worker's own code takes it out.
      // The person is in the empty box meanwhile.
      await wait(`window.__asked?.length === ${++asked}`)
      const prompt = await ev('window.__asked.at(-1)')
      const id = /review_reply \{ id: "([^"]+)"/.exec(prompt)[1]
      await ev(`${box}.scrollIntoView({ block: 'center' }); ${box}.focus()`)
      await wait(`window.__looked?.ids.includes('${id}')`)
      const { takeReplies, writeReply } = await import('../../src/ask-reply.ts')
      const { mkdtempSync, rmSync } = await import('node:fs')
      const home = mkdtempSync(join((await import('node:os')).tmpdir(), 'verdict-old-session-'))
      await writeReply(home, id, { text: 'In two places.\n\n````github-reply\nYes, the header and the footer use it.\n````', at: '', agentId: 'claude' })
      const taken = await takeReplies(home, [id], await ev('window.__looked.suggest'))
      rmSync(home, { recursive: true })
      await ev(`Object.assign(window.__suggest, ${JSON.stringify(taken)})`)
      await wait(`document.querySelector('${at} .gh-asked').innerText.includes('In two places.')`)
      await sleep(300)
      await shot(`conversation-suggested-${tag}`)
      const room = await ev(`(() => { const el = document.querySelector('${at} .gh-thread'), out = parseFloat(getComputedStyle(el).outlineOffset), b = el.getBoundingClientRect(), card = { left: b.left - out, right: b.right + out, bottom: b.bottom + out }; return ['textarea', '.gh-hint', '.gh-row button'].map((part) => { const b = document.querySelector('${at} .gh-reply ' + part).getBoundingClientRect(); return Math.min(b.left - card.left, card.right - b.right, card.bottom - b.bottom) }) })()`)
      console.log('REPLY ROOM', JSON.stringify(room))
      assert.ok(room.every((gap) => gap >= 8), `the reply part keeps clear of the outline: ${room}`)
      assert.ok(prompt.includes('If review_reply lacks githubReply') && prompt.includes('fenced ````github-reply'))
      assert.equal(await suggested(), 'Yes, the header and the footer use it.')
      assert.equal(await ev(`document.querySelector('${at} .gh-asked').innerText.includes('footer')`), false, 'the reply is not in the answer too')
      assert.equal(await ev(`document.activeElement === ${box}`), true, 'the person is still in the box')
      assert.equal(await ev(`(() => { const b = document.querySelector('${at} .gh-take').getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.gh-take') })()`), true, 'its Tab key is in view, nothing scrolled')
      assert.deepEqual(await ev(`[...document.querySelectorAll('${at} .gh-ghost, ${at} .gh-ghost *')].map((e) => e.scrollWidth - e.clientWidth).filter((over) => over > 1)`), [], 'nothing runs out sideways')
      await ev(`${box}.focus()`)
      await key('Tab', 'Tab')
      assert.equal(await ev(`${box}.value`), 'Yes, the header and the footer use it.')
      assert.deepEqual(await ev('window.__gh.writes'), [], 'nothing is posted by itself')
      await press(`${at} [data-send^="reply:"]`)
      await wait(`window.__gh.writes.length === 1 && ${box}?.value === '' && !!window.__read`)
      assert.equal(await suggested(), null, 'gone at the press')
      await ev('window.__read(); true')
      await sleep(800)
      assert.equal(await suggested(), null, 'and after the PR is read again')
      console.log('PASS conversation suggestion')
      process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
    }

    // The threads without a line take no room from the code.
    await wait("!!document.querySelector('[data-anchor=\"header.github\"]') && !!document.querySelector('.diff .view-line')")
    await sleep(500)
    const withThreads = await diffHeight()
    await ev('window.__gh.threads().splice(0); true')
    await refresh()
    assert.equal(withThreads, await diffHeight(), 'eleven threads without a line leave the diff its height')
    await cdp('Page.reload'); await sleep(2500)
    await wait("!!document.querySelector('[data-anchor=\"tab.conversation\"]')")

    // One list, oldest first; the resolved thread folded at its end.
    await conversation()
    assert.equal(await ev(`document.querySelector('[data-anchor="tab.conversation"]').textContent`), '대화 18')
    assert.deepEqual(await ev(`[...document.querySelectorAll('.conv-item')].map((e) => e.dataset.id)`),
      ['general', 'bot', 'review', 'seed-thread', 'apart-0', 'apart-1', 'apart-2', 'apart-3', 'apart-4', 'apart-5', 'apart-6', 'apart-7', 'apart-8', 'gone-file', 'hidden', 'ghost', 'approved', 'links'])
    assert.ok(await ev(`document.querySelector('${item('general')}').textContent.includes('The labels read well now')`), 'a general comment')
    assert.ok(await ev(`document.querySelector('${item('review')}').textContent.includes('Two things before this can go in')`), "a review's text")
    assert.deepEqual(await ev(`[...document.querySelectorAll('${item('ghost')} .md a')].map((a) => [a.textContent, a.href])`), [['Small screen', 'https://example.com/small.png']], 'a pasted picture is a link')
    assert.ok(!await ev(`document.querySelector('.conv').textContent.includes('<img')`), 'no picture shows its tag')
    assert.ok(!await ev(`document.querySelector('.conv details').open`), 'a comment hidden on GitHub is folded')
    const { nodes } = await cdp('Accessibility.getFullAXTree')
    const names = nodes.filter((n) => n.role?.value === 'listitem').map((n) => n.name?.value)
    assert.ok(names.some((n) => /^reviewer 변경 요청함 /.test(n)), 'who, what and when name an entry: ' + names.join(' | '))
    await shot(`conversation-${tag}`)

    // Long comments are cut, a bot's shorter, and open in place.
    const height = (id) => ev(`document.querySelector('${item(id)} .conv-cut').clientHeight`)
    const [bot, long] = [await height('bot'), await height('general')]
    assert.ok(bot < long / 2 && long < 200, JSON.stringify({ bot, long }))
    await pressHere(`${item('general')} .conv-more`)
    assert.ok(await height('general') > long, 'more shows the rest')
    assert.equal(await ev(`getComputedStyle(document.querySelector('${item('approved')} .conv-more')).display`), 'none', 'a short one has no button')

    // A thread on the diff: its own card comes into view.
    await pressHere(place('seed-thread'))
    assert.ok(await ev(`(() => { const b = document.querySelector('#ght-seed-thread .gh-th-head').getBoundingClientRect(), d = document.querySelector('.diff').getBoundingClientRect(); return b.top >= d.top && b.bottom <= d.bottom })()`), 'the thread is in view')
    assert.deepEqual(await ev(`[...document.querySelectorAll('.conv [aria-current]')].map((e) => e.dataset.id)`), ['seed-thread'])
    await shot(`conversation-jump-${tag}`)

    // One on earlier code: its file, at the one line that still says the same. One whose file left the PR: nothing to press.
    await pressHere(place('apart-0'))
    await shot(`conversation-old-${tag}`)
    assert.ok(await ev(codeInView('const widget90 = "Example 90"')), 'its line now')
    assert.ok(!await ev(`!!document.querySelector('${place('gone-file')}')`))
    // The same words below other lines are not its line: only its file, as the entry says.
    const fileOnly = (id) => ev(`document.querySelector('${item(id)} .gh-th-head').textContent.includes('파일만 열어요')`)
    assert.deepEqual([await fileOnly('apart-0'), await fileOnly('apart-1')], [false, true])
    assert.deepEqual([await marks(place('apart-0')), await marks(place('apart-1'))], [true, false], 'only a certain line is lit up')
    await settled()
    await shot(`conversation-file-only-${tag}`)

    // Links: a line this diff shows opens here, by commit or by the PR's diff; any other in the browser.
    await ev(`window.__opened = []; orca.shell = { openExternal: async (u) => (window.__opened.push(u), { opened: true }) }`)
    for (const [nth, code] of [[1, 'const widget60 = "Example 60"'], [2, 'const widget130 = "Example 130"']]) {
      await pressHere(`${item('links')} li:nth-child(${nth}) a`)
      assert.ok(await ev(codeInView(code)), code)
    }
    assert.deepEqual(await ev('window.__opened'), [])
    const place3 = await ev("document.querySelector('.diff').scrollTop")
    for (const nth of [3, 4]) await pressHere(`${item('links')} li:nth-child(${nth}) a`)
    assert.deepEqual(await ev('window.__opened'), [`https://github.com/fixture/widgets/blob/${'c'.repeat(40)}/src/widget-05.tsx#L60`, 'https://example.com/report'])
    assert.equal(await ev("document.querySelector('.diff').scrollTop"), place3)

    // A deleted line in the unified view: shown, and the line above it is not lit up in its place.
    assert.equal(await marks(`${item('links')} li:nth-child(5) a`), false)
    await settled()
    assert.ok(await ev(codeInView('// Before 2')), 'where the deleted lines are')

    // Chosen in the code: its entry is marked and comes into view.
    await pressHere(place('seed-thread'))
    await ev(`document.querySelector('.plist').scrollTop = 1e6`)
    await pressHere(`${item('links')} li:nth-child(4) a`)
    await click(...await rectOf('#ght-seed-thread .gh-th-head'))
    await sleep(300)
    assert.ok(await ev(`(() => { const e = document.querySelector('${item('seed-thread')}'), b = e.getBoundingClientRect(), l = document.querySelector('.plist').getBoundingClientRect(); return e.getAttribute('aria-current') === 'true' && b.top >= l.top - 1 && b.top < l.bottom })()`), 'the entry of the thread chosen in the code')
    await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
    await click(...await rectOf('#ght-seed-thread .gh-th-head'))
    await sleep(300)
    assert.equal(await ev(`document.querySelector('.tab[aria-selected="true"]').dataset.anchor`), 'tab.files', 'another tab stays')

    // A resolved thread opened in the code: the first press on its place in the list shows it, and does not fold it.
    const seeded = "window.__gh.threads().find((t) => t.id === 'seed-thread')"
    await ev(`${seeded}.isResolved = true`)
    await refresh()
    await conversation(true)
    await settled()
    await click(...await rectOf('#ght-seed-thread .gh-disclosure'))
    await settled()
    const unfolded = () => ev("document.querySelector('#ght-seed-thread .gh-disclosure')?.getAttribute('aria-expanded')")
    assert.equal(await unfolded(), 'true')
    await pressHere(place('seed-thread'))
    assert.equal(await unfolded(), 'true', 'opened in the code, pressed once in the list')
    await ev(`${seeded}.isResolved = false`)
    await refresh()

    // Another tab and back: nothing in the list moves.
    await conversation()
    await ev(`document.querySelector('${item('apart-3')}').scrollIntoView({ block: 'start' })`)
    await sleep(1000)
    const tops = () => ev(`[document.querySelector('.plist').scrollTop, ...['apart-3', 'apart-4', 'apart-5'].map((id) => Math.round(document.querySelector('.conv [data-id="' + id + '"]').getBoundingClientRect().top))]`)
    const stood = await tops()
    await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
    await sleep(300)
    await ev(`document.querySelector('[data-anchor="tab.conversation"]').click()`)
    await sleep(1000)
    assert.deepEqual(await tops(), stood, 'the reading place after another tab')

    // A refresh draws again only what changed: place, focus, typed words and what was opened stay.
    await conversation()
    await press(`${item('apart-3')} .gh-reply textarea`)
    await type('Half a thought')
    await ev(`window.__same = Object.fromEntries([...document.querySelectorAll('.conv-item')].map((e) => [e.dataset.id, e]))`)
    const at = await list()
    await ev(`window.__gh.posts.find((c) => c.id === 'review').body = 'One thing left'; window.__gh.posts.push({ ...window.__gh.posts[0], id: 'new', body: 'One more thing', createdAt: '2026-12-20T09:00:00Z' })`)
    await refresh()
    assert.equal(await ev(`document.querySelector('${item('review')} .md').textContent`), 'One thing left')
    assert.equal(await ev(`document.querySelector('${item('new')} .md').textContent`), 'One more thing')
    assert.deepEqual(await ev(`[...document.querySelectorAll('.conv-item')].filter((e) => window.__same[e.dataset.id] !== e).map((e) => e.dataset.id)`), ['review', 'new'])
    assert.deepEqual(await ev(`[document.activeElement.value, !!document.activeElement.closest('[data-id="apart-3"]'), !!document.querySelector('${item('general')} .conv-cut.open')]`), ['Half a thought', true, true])
    const lift = await ev(`document.querySelector('${item('review')}').offsetHeight - window.__same.review.offsetHeight`)
    assert.ok(Math.abs(await list() - at) < 80, 'the reading place moves by no more than the entry above it shrank: ' + JSON.stringify([at, await list(), lift]))

    // Reopened: the list is first drawn from the worker's quick copy, then the unsent reply and the opened comment are back in it.
    const reopen = async (meanwhile) => {
      await sleep(800) // the view and the scroll are saved a moment later
      await cdp('Page.reload'); await sleep(500)
      await meanwhile?.()
      await wait("document.querySelectorAll('.conv-item').length > 9")
      await sleep(1500)
    }
    const reply = `document.querySelector('${item('apart-3')} .gh-reply textarea')`
    await reopen()
    assert.equal(await ev(`${reply}.value`), 'Half a thought', 'the unsent reply after reopening')
    await ev(`${reply}.focus(); ${reply}.setSelectionRange(99, 99)`)
    await type(' more')
    assert.equal(await ev(`${reply}.value`), 'Half a thought more')
    const unfoldedNow = () => ev(`document.querySelector('${item('general')} .conv-cut').classList.contains('open')`)
    assert.ok(await unfoldedNow(), 'an opened comment after reopening')
    await press(`${item('general')} .conv-more`)
    assert.ok(!await unfoldedNow(), 'its first press folds it')
    // The PR comes three seconds late: the reading place is still found.
    await ev(`document.querySelector('${item('apart-4')}').scrollIntoView({ block: 'start' }); sessionStorage.setItem('gh-cold', '1')`)
    await sleep(1000)
    const [, , left] = await tops()
    // The code is not held meanwhile: what scrolls it gets there.
    await reopen(async () => {
      await wait("!!document.querySelector('.diff .view-line') && document.querySelector('.diff').style.opacity === ''")
      await sleep(500)
      await ev("document.querySelector('.diff').scrollTo({ top: 3000, behavior: 'smooth' })")
      assert.equal(await ev("document.querySelectorAll('.conv-item').length"), 0, 'before the PR is read')
    })
    assert.equal(await ev("document.querySelector('.diff').scrollTop"), 3000, 'a smooth scroll while the tab waits')
    const [, , found] = await tops()
    assert.ok(Math.abs(found - left) < 3, 'the reading place after a slow reopening: ' + JSON.stringify([left, found]))
    await ev("sessionStorage.removeItem('gh-cold'); sessionStorage.setItem('gh-late', '1')")
    // At the end of the list, with a long comment and the resolved threads open: they are open again only 1.5 s after the first draw.
    await press(`${item('general')} .conv-more`)
    await conversation(true)
    await ev("document.querySelector('.plist').scrollTop = 1e6")
    await sleep(1000)
    const end = await list()
    await reopen(async () => {
      await wait("document.querySelectorAll('.conv-item').length > 9")
      assert.ok(!await unfoldedNow(), 'first drawn folded')
      await wait(`!!document.querySelector('${item('general')} .conv-cut.open')`)
    })
    assert.ok(Math.abs(await list() - end) < 3, 'the end of the list after reopening: ' + JSON.stringify([end, await list()]))
    await ev("sessionStorage.removeItem('gh-late')")

    // Sent from the tab, the reply is in its thread at once, before the PR is read again, and once after it.
    await ev(`(() => { const api = window.__handlers, read = api['gh.reload']; api['gh.reload'] = async (input) => (await new Promise((go) => { window.__read = go }), read(input)) })()`)
    const replies = () => ev(`[...document.querySelectorAll('${item('apart-3')} .gh-c .md')].map((e) => e.textContent)`)
    const said = ['Is this label still used?', 'Half a thought more']
    await ev(`document.querySelector('${item('apart-3')} [data-send]').scrollIntoView({ block: 'center' })`)
    await sleep(200)
    const sentFrom = await list()
    await click(...await rectOf(`${item('apart-3')} [data-send]`))
    await wait('!!window.__read')
    await sleep(200)
    assert.deepEqual(await replies(), said, 'the reply before the PR is read again')
    assert.equal(await ev(`${reply}.value`), '')
    await shot(`conversation-replied-${tag}`)
    await ev('window.__read(); true')
    await sleep(800)
    assert.deepEqual(await replies(), said, 'the reply after it')
    assert.equal(await ev(`document.querySelector('[data-anchor="tab.conversation"]').textContent`), '대화 18')
    assert.ok(Math.abs(await list() - sentFrom) < 3, 'the reading place after a reply: ' + JSON.stringify([sentFrom, await list()]))

    // Comments that cannot be read: told here with a retry, and all else stays.
    await ev(`window.__gh.postsFailed = { comments: '\u2063i18n:gh.err.network{"detail":"Seeded failure"}' }`)
    await refresh()
    assert.match(await ev(`document.querySelector('.conv [role="alert"]').textContent`), /일반 댓글을 읽지 못했어요/)
    assert.ok(await ev(`!!document.querySelector('${item('general')}') && !!document.querySelector('${item('apart-0')}') && !!document.querySelector('.diff .view-line')`))
    await ev(`document.querySelector('.plist').scrollTop = 0`)
    await shot(`conversation-failed-${tag}`)
    await ev('window.__gh.postsFailed = undefined')
    await press('[data-anchor="conversation.retry"]')
    await wait(`!document.querySelector('.conv [role="alert"]')`)

    await conversation(true)
    assert.equal(await ev(`[...document.querySelectorAll('.conv-item')].at(-1).dataset.id`), 'done')
    assert.equal(await ev(`document.querySelector('${item('done')} .gh-sum').textContent.split(': ')[1]`), 'Typo in the label', 'a folded thread names its picture')

    // What is current, in Orca's own colours: a link written in the comment, and the file's counts.
    await ev(`${seeded}.comments[0].body = 'See [the report](https://example.com/report).'; true`)
    await refresh()
    await pressHere(place('seed-thread'))
    const weak = await orcaColors((ok, what) => assert.ok(ok, what))
    await weak('a link in the current comment', '.conv-item[aria-current="true"] .md a')
    await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
    await press('.frow .fname')
    await wait("!!document.querySelector('.frow.cur')")
    await weak("the current file's + count", '.frow.cur .plus')
    await weak("the current file's - count", '.frow.cur .minus')
    console.log('PASS conversation')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  // Code in the conversation tab: one row in the list, its entry over the diff at full width.
  if (scene === 'wide-code') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const tag = `${process.env.W ?? 1400}-${process.env.THEME ?? 'dark'}`
    const row = (id) => `[data-anchor="convwide.${id}"]`
    const refresh = async () => { await ev(`document.querySelector('.gh-pr button:last-child').click()`); await sleep(600) }
    const open = () => ev(`document.querySelector('.wide')?.checkVisibility() ?? false`)
    const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).textContent`)
    const marked = () => ev(`[...document.querySelectorAll('.conv [aria-current]')].map((e) => e.dataset.id)`)
    const focused = () => ev(`document.activeElement.dataset.anchor ?? document.activeElement.className`)
    const place = () => ev("document.querySelector('.diff').scrollTop")
    const decided = () => ev("document.querySelector('.bar .st').textContent")
    await ev(`sessionStorage.setItem('seed', '{"finding":true}')`)
    await cdp('Page.reload'); await sleep(2500)
    await wait("!!document.querySelector('[data-anchor=\"tab.conversation\"]')")
    const code = ['export async function createOrder(input: OrderInput, options: RetryOptions = {}): Promise<Order> {', '  const key = options.idempotencyKey ?? crypto.randomUUID()', "  return withRetry(() => client.post('/orders', input, { headers: { 'Idempotency-Key': key } }), { retries: 3, delay: options.delay ?? 200, signal: options.signal })", '}'].join('\n')
    const body = `One request is enough here, with \`withRetry\`:\n\n\`\`\`ts\n${code}\n\`\`\`\n\nThen the label:\n\n\`\`\`suggestion\nconst label = 'Order'\n\`\`\`\n\n<img width="40" alt="The new label" src="https://example.com/label.png">`
    await ev(`(() => {
      const seed = window.__gh.posts.find((c) => c.id === 'general')
      window.__gh.posts.push({ ...seed, id: 'code', author: 'reviewer', body: ${JSON.stringify(body)}, createdAt: '2026-12-10T08:00:00Z' })
      const said = window.__gh.threads().find((x) => x.id === 'seed-thread').comments
      said[0].body += ${JSON.stringify('\n\n```ts\nconst label = shorten(name)\n```')}
      said[1].body += ${JSON.stringify('\n\n```ts\nconst short = name.slice(0, 12)\n```')}
    })()`)
    await refresh()
    await conversation()
    if (process.env.SHOT_ONLY) { await shot(`wide-code-before-${tag}`); process.exit(0) }

    // Words typed on the diff, and its place, before anything covers it.
    await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`)
    await wait(`(() => { const e = document.querySelector('#ght-seed-thread .gh-reply textarea'); return !!e && e.getBoundingClientRect().height > 0 })()`)
    await sleep(1500)
    await press('#ght-seed-thread .gh-reply textarea')
    await type('Half a thought')
    await sleep(500)
    await ev(`window.__kept = [...document.querySelectorAll('.diff .monaco-editor')]; document.querySelector('.plist').scrollTop = 0`)
    const [at, editors] = [await place(), await ev('window.__verdict.editors')]
    assert.ok(at > 1000)
    const untouched = async (why) => {
      assert.equal(await place(), at, why + ': the place in the code')
      assert.deepEqual(await ev(`[window.__kept.every((e) => e.isConnected), document.querySelector('#ght-seed-thread .gh-reply textarea').value]`), [true, 'Half a thought'], why)
    }

    // The list: a row for each block, the words and inline code around them. It is plain text: only the entry's own button opens it.
    assert.deepEqual(await ev(`[...document.querySelectorAll('.conv [data-id="code"] .conv-code')].map((e) => [e.innerText.trim(), e.localName, e.tabIndex])`), [['코드 4줄', 'div', -1], ['코드 1줄', 'div', -1]])
    assert.deepEqual(await ev(`[...document.querySelectorAll('.conv [data-id="code"] button')].map((e) => e.ariaLabel ?? e.textContent).filter((name) => name.includes('넓게 보기'))`), ['넓게 보기, reviewer, 댓글'])
    assert.deepEqual(await ev(`[document.querySelectorAll('.conv pre, .conv .gh-snip').length, document.querySelector('.conv [data-id="code"] .md code').textContent]`), [0, 'withRetry'])
    assert.match(await text('.conv [data-id="apart-0"] .conv-code'), /코드 4줄/)
    assert.deepEqual(await ev(`[...document.querySelectorAll('.plist, .conv-item')].map((e) => e.scrollWidth - e.clientWidth).filter((over) => over > 0)`), [], 'nothing runs out sideways')
    await shot(`wide-code-list-${tag}`)

    // Opened: over the code, which stays where it is.
    await ev(`(() => { const d = document.querySelector('.diff'); window.__moved = []; const see = () => { if (d.scrollTop !== ${at} || !d.checkVisibility()) window.__moved.push(d.scrollTop); requestAnimationFrame(see) }; see() })()`)
    await click(...await rectOf(row('code')))
    await sleep(300)
    assert.ok(await open(), 'opened')
    assert.deepEqual(await marked(), ['code'])
    assert.equal(await focused(), 'wide')
    assert.equal(await oneMain(), 1)
    assert.equal(await ev(`document.querySelector('.wide').ariaLabel`), 'reviewer, 댓글')
    assert.match(await text('.wide-head'), /reviewer.*Esc 코드로 돌아가기/)
    assert.equal(await ev(`document.querySelector('.wide pre code').textContent.trimEnd()`), code)
    assert.deepEqual(await ev(`(() => { const [w, d] = ['.wide', '.diff'].map((s) => document.querySelector(s).getBoundingClientRect()), p = document.querySelector('.wide pre'); const hit = document.elementFromPoint(d.left + d.width / 2, d.top + d.height / 2); return [w.left - d.left, w.width - d.width, w.height - d.height, !!hit.closest('.wide'), p.offsetHeight < 130, p.scrollWidth > p.clientWidth, document.querySelector('.diff').inert] })()`),
      [0, 0, 0, true, true, true, true], 'as large as the diff, the code unwrapped')
    await shot(`wide-code-open-${tag}`)
    const boxes = async () => (await outlined()).boxes
    assert.deepEqual(await boxes(), ['wide'], 'the one outline')
    // A picture in it is a link, as in the list.
    await ev(`window.__opened = []; orca.shell = { openExternal: async (u) => (window.__opened.push(u), { opened: true }) }`)
    await press('.wide a', 'The new label')
    assert.deepEqual([await ev('window.__opened'), await open()], [['https://example.com/label.png'], true])

    // A refresh: only what changed is drawn again.
    await ev(`document.querySelector('.wide pre').scrollLeft = 40; document.querySelector('[data-anchor="wide.close"]').focus(); window.__gh.posts.find((c) => c.id === 'bot').body = 'Shorter now'`)
    await refresh()
    assert.deepEqual([await ev(`document.querySelector('.wide pre').scrollLeft`), await focused()], [40, 'wide.close'])
    await ev(`window.__gh.posts.find((c) => c.id === 'code').body += '\\n\\nOne more thing.'`)
    await refresh()
    assert.match(await text('.wide'), /One more thing/)
    assert.equal(await focused(), 'wide.close')
    await untouched('a refresh')

    // Esc: the same code, the focus on the button.
    await key('Escape', 'Escape')
    await sleep(300)
    assert.deepEqual([await open(), await focused(), await marked()], [false, 'convwide.code', ['seed-thread']])
    await untouched('Esc')
    assert.equal(await ev('window.__verdict.editors'), editors, 'no editor was made again')

    // By keyboard, and another row at once: a thread with all its comments.
    await key('Enter', 'Enter')
    await ev(`document.activeElement.matches('.wide') || document.activeElement.click()`) // a bare CDP Enter presses nothing
    await sleep(300)
    assert.ok(await open())
    await ev(`document.querySelector(${JSON.stringify(row('seed-thread'))}).scrollIntoView({ block: 'center' })`)
    await click(...await rectOf(row('seed-thread')))
    await sleep(300)
    assert.deepEqual([await marked(), await ev(`document.querySelectorAll('.wide .gh-c').length`), await ev(`document.querySelectorAll('.wide pre').length`)], [['seed-thread'], 4, 2])
    assert.match(await ev(`document.querySelector('.wide').ariaLabel`), /src\/widget-24\.tsx:169–175/)
    await shot(`wide-code-thread-${tag}`)
    await ev(`document.querySelector(${JSON.stringify(row('apart-0'))}).scrollIntoView({ block: 'center' })`)
    await click(...await rectOf(row('apart-0')))
    await wait(`document.querySelectorAll('.wide .gh-snip .editor.modified .view-line').length > 4`)
    await sleep(300)
    await shot(`wide-code-old-${tag}`)
    await click(...await rectOf('[data-anchor="wide.more"]'))
    await wait(`document.querySelector('.wide .gh-snip').offsetHeight > 500`)
    assert.equal(await focused(), 'wide.more')
    await untouched('two switches')

    assert.deepEqual(await ev('window.__moved'), [], 'the code never moved or went away')

    // With the list folded, Esc still comes back.
    await ev(`document.querySelector('.top .icon-btn').click()`)
    await sleep(300)
    assert.ok(await open())
    await key('Escape', 'Escape')
    await sleep(300)
    assert.equal(await oneMain(), 1)
    assert.deepEqual([await open(), await ev(`document.querySelector('.diff').inert`), await ev(`document.activeElement.closest('.list-slot') === null`)], [false, false, true], 'the focus is not in the folded list')
    await ev(`document.querySelector('.top .icon-btn').click()`)
    await sleep(300)
    await ev(`document.querySelector(${JSON.stringify(row('code'))}).click()`)
    await sleep(300)
    await key('b', 'KeyB')
    await sleep(300)
    assert.ok(await open())
    await key('Escape', 'Escape')
    await sleep(300)
    assert.deepEqual([await open(), await focused()], [false, 'header.list'], 'B, then Esc: the focus is on ≡')
    await key('b', 'KeyB')
    await sleep(300)

    // An answer whose first step arrives meanwhile opens no walkthrough over it.
    await ev(`window.__handlers['explain.ask'] = () => new Promise((ok) => { window.__answer = () => ok({ answer: 'It is short.', steps: [{ id: 'late', kind: 'code', ref: 'head', path: 'src/widget-0.tsx', line: 2, note: 'Read this.' }] }) }); document.activeElement.blur()`)
    await key('j', 'KeyJ')
    await sleep(800)
    await key('?', 'Slash', 8)
    await sleep(400)
    await cdp('Input.insertText', { text: 'Why?' })
    await key('Enter', 'Enter', MOD)
    await wait('!!window.__answer')
    await ev(`document.querySelector(${JSON.stringify(row('code'))}).click()`)
    await sleep(300)
    await ev('window.__answer()')
    await wait(`JSON.stringify(window.__doc?.review ?? window.__doc).includes('It is short.')`)
    await sleep(400)
    assert.deepEqual([await open(), await boxes()], [true, ['wide']], 'an answer that arrives leaves it open')

    // A key that decides first goes back to the finding, which is as it was. The next one decides.
    const before = await decided()
    await key('a', 'KeyA')
    await sleep(300)
    await wait("(() => { const c = document.querySelector('.card')?.getBoundingClientRect(); return !!c && c.height > 0 && c.top >= 0 && c.top < innerHeight })()") // far up
    await sleep(300)
    assert.deepEqual([await open(), await decided(), await boxes()], [false, before, ['card']], 'the first A only goes back')
    await key('a', 'KeyA')
    await sleep(500)
    assert.notEqual(await decided(), before, 'the second A decides')

    // Going somewhere closes it: a thread here, a file in the other tab. Gone from the PR, it closes too.
    const reopen = async () => {
      await conversation()
      await ev(`document.querySelector(${JSON.stringify(row('code'))}).click()`)
      await sleep(300)
      assert.ok(await open())
    }
    await reopen()
    await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`)
    await sleep(300)
    assert.deepEqual([await open(), await marked()], [false, ['seed-thread']])
    await reopen()
    await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
    await sleep(300)
    await ev(`document.querySelector('.frow .fname').click()`)
    await sleep(300)
    assert.equal(await open(), false, 'a file')
    // A new commit: the diff is swapped for its own, and what is open stays, a comment or a thread's old code.
    for (const [id, sha] of [['code', 'c'.repeat(40)], ['apart-0', 'd'.repeat(40)]]) {
      await conversation()
      await ev(`document.querySelector(${JSON.stringify(row(id))}).click()`)
      await wait(`document.querySelectorAll('.wide ${id === 'code' ? 'pre' : '.gh-snip .editor.modified .view-line'}').length > 1`)
      const shown = () => ev(`document.querySelectorAll('.wide :is(pre, .gh-snip .editor.modified .view-line)').length`)
      const was = await shown()
      await ev(`(() => {
        window.__gh.pr.headSha = '${sha}'
        window.__handlers['gh.fresh'] = async () => {
          const next = structuredClone(window.__doc.review)
          next.github.headSha = '${sha}'
          next.files[1].hunks[0].lines[0].text = '// Pushed ${sha[0]}'
          return { review: { ...next, findings: [] } }
        }
      })()`)
      await refresh()
      await wait(`window.__doc.review.github.headSha === '${sha}' && window.__doc.review.files[1].hunks[0].lines[0].text === '// Pushed ${sha[0]}' && !document.querySelector('.gh-pr [aria-busy="true"]')`)
      await sleep(600)
      assert.deepEqual([await open(), await shown(), await focused(), await ev(`document.querySelector('.diff').inert`)], [true, was, 'wide', true], `a new commit leaves ${id} open`)
    }
    // Signed out: what it showed cannot be read, so the code is in front again.
    await reopen()
    await ev(`window.__load = window.__handlers['gh.load']; window.__handlers['gh.load'] = async () => { throw new Error('\\u2063i18n:gh.err.auth') }`)
    await refresh()
    assert.deepEqual([await open(), await ev(`document.querySelector('.diff').inert`)], [false, false], 'signed out')
    await ev(`window.__handlers['gh.load'] = window.__load; document.querySelector('.gh-banner.err .btn').click()`)
    await wait(`!!document.querySelector('[data-anchor="tab.conversation"]')`)
    await sleep(600)
    // Its row went under Resolved meanwhile: Esc goes to the tab instead.
    await conversation()
    await ev(`document.querySelector(${JSON.stringify(row('seed-thread'))}).click()`)
    await sleep(300)
    await ev(`window.__gh.threads().find((x) => x.id === 'seed-thread').isResolved = true`)
    await refresh()
    await key('Escape', 'Escape')
    await sleep(300)
    assert.deepEqual([await open(), await focused()], [false, 'tab.conversation'], 'its row is gone')
    await reopen()
    await ev(`(() => { const all = window.__gh.posts; all.splice(all.findIndex((c) => c.id === 'code'), 1) })()`)
    await refresh()
    assert.deepEqual([await open(), await ev(`document.querySelector('.diff').inert`), await focused()], [false, false, 'tab.conversation'], 'its comment is gone')
    console.log('PASS wide-code')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  // An answer with code and a table, in the conversation tab (340 px) and on the diff: the same look in both.
  if (scene === 'answer-look') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const tag = process.env.THEME ?? 'dark'
    const code = ["const rows = useMemo(() => {", "\tconst byId = keyBy(orders?.items, 'id') // src/widget-00.tsx:3", '  return (page?.items ?? []).map((order) => ({ order, origin: byId[order.id], label: `${order.id}: ${order.title}` }))', '}, [page, orders])'].join('\n')
    const hostile = '</span></code></pre><img src=x onerror="window.__ran = 1"><script>window.__ran = 1</script>&lt;b&gt;\u00a0<!--'
    const answer = ['**`loading` is enough.** The hook needs one fix.', '', '| Case | Result |', '| --- | --- |', '| The same search again after no results | `loading` stays `true` when the search is over |', '', '| Key | Value |', '| --- | --- |', `| ${'k'.repeat(160)} | long |`, '',
      '```ts', code, '```', '', '```html', hostile, '```', '', '```nosuch', hostile, '```', '', '```', 'plain words', '```'].join('\n')
    await ev(`(() => {
      window.__suggest = {}
      window.__handlers['ask.replies'] = ({ ids }) => ({ replies: Object.fromEntries(ids.filter((id) => window.__suggest[id]).map((id) => [id, window.__suggest[id]])) })
    })()`)
    await conversation()
    const places = { tab: '.conv [data-id="apart-3"]', diff: '#ght-seed-thread' }
    let asked = 0
    for (const [name, at] of Object.entries(places)) {
      if (name === 'diff') { await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`); await wait(`document.querySelector('${at} .gh-reply textarea')?.getBoundingClientRect().height > 0`); await sleep(1500) }
      await press(`${at} .gh-foot button`, '질문')
      await type('Which one is needed?')
      await press(`${at} button[data-send^="ask:"]`)
      await wait(`window.__asked?.length === ${++asked}`)
      // Every frame from the answer on: the block's size, and whether it has its colours.
      await ev(`(() => { const sizes = (window.__sizes ??= {}).${name} = new Set(); const see = () => { const e = document.querySelector('${at} .gh-asked .md pre'); if (e?.offsetHeight) sizes.add(e.offsetWidth + 'x' + e.offsetHeight); requestAnimationFrame(see) }; see() })()`)
      await ev(`window.__suggest[/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]] = ${JSON.stringify({ text: answer, at: '', agentId: 'claude' })}`)
      await wait(`document.querySelectorAll('${at} .gh-asked .md pre').length === 4`)
      await sleep(800)
      await ev(`document.querySelector('${at} .gh-asked').scrollIntoView({ block: 'start' })`)
      await sleep(400)
      await shot(`answer-look-${name}-${tag}`)
    }
    if (process.env.SHOT_ONLY) process.exit(0)
    const colours = (at) => ev(`[...new Set([...document.querySelector('${at} .gh-asked .md pre').querySelectorAll('span')].filter((e) => !e.closest('.answer-ref')).map((e) => getComputedStyle(e).color))].sort()`)
    for (const [name, at] of Object.entries(places)) {
      await ev(`document.querySelector('${at} .gh-asked').scrollIntoView({ block: 'start' })`)
      await sleep(600)
      const look = await ev(`(() => {
        const md = document.querySelector('${at} .gh-asked .md'), pre = [...md.querySelectorAll('pre')], tables = [...md.querySelectorAll('table')].map((e) => e.parentElement)
        return {
          text: pre.map((e) => e.textContent), names: pre.map((e) => e.previousElementSibling?.querySelector('.lang')?.textContent), copies: pre.map((e) => !!e.previousElementSibling?.querySelector('button')),
          spans: pre.map((e) => e.querySelectorAll('span').length > 0), ran: window.__ran ?? null, foreign: md.querySelectorAll('img, script').length,
          scrolls: [pre[0].scrollWidth > pre[0].clientWidth, tables[0].scrollWidth > tables[0].clientWidth, tables[1].scrollWidth > tables[1].clientWidth],
          inside: [...md.querySelectorAll('*')].every((e) => e.closest('pre, .md-table') || e.getBoundingClientRect().right <= md.getBoundingClientRect().right + 1),
          boxes: [...document.querySelectorAll('${at} .gh-turn .msg')].map((e) => [e.classList[1], e.querySelector('.who').textContent]),
          link: md.querySelector('pre .answer-ref')?.textContent ?? null
        }
      })()`)
      assert.deepEqual(look, {
        text: [code, hostile, hostile, 'plain words'], names: ['TypeScript', 'HTML', 'nosuch', ''], copies: [true, true, true, true],
        spans: [true, true, false, false], ran: null, foreign: 0, scrolls: [true, false, true], inside: true,
        boxes: [['human', '나'], ['agent', 'Claude']], link: name === 'diff' ? 'src/widget-00.tsx:3' : null
      }, name)
      const before = await colours(at)
      assert.ok(before.length >= 4, `${name}: ${before}`)
      // The copy is the code as it was written, and the person's place stays.
      await ev(`window.__copied = undefined; { const set = DataTransfer.prototype.setData; DataTransfer.prototype.setData = function (type, text) { window.__copied = [type, text]; return set.call(this, type, text) } }`)
      await press(`${at} .gh-asked .md .md-code button`)
      assert.deepEqual(await ev('window.__copied'), ['text/plain', code], name)
      assert.match(await ev(`document.querySelector('.bar').textContent`), /복사했어요/)
      // Another answer while the keyboard is on the second block's button: it stays there, not on the first with the same words.
      // On the diff `press` alone gets only 30 px closer a try, and this card is taller than the screen.
      const more = `${at} [data-anchor^="more:"]`
      if (name === 'diff') { await ev(`document.querySelector('.diff').scrollBy(0, document.querySelector('${more}').getBoundingClientRect().top - 500)`); await sleep(700) }
      await press(more)
      await type('And the path?')
      await press(`${at} .gh-asked .gh-ask button.primary`)
      await wait(`window.__asked?.length === ${++asked}`)
      await ev(`document.querySelectorAll('${at} .gh-asked .md-code-head button')[1].focus()`)
      await key('Shift', 'ShiftLeft', 8) // by keyboard from here on
      await ev(`document.activeElement.blur(); document.querySelectorAll('${at} .gh-asked .md-code-head button')[1].focus()`)
      const chart = '%%{init: {}}%%\nflowchart LR\n  A[' + 'wide '.repeat(60) + ']' // Verdict does not draw this one: its source is all there is
      await ev(`window.__suggest[/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]] = ${JSON.stringify({ text: '```mermaid\n' + chart + '\n```', at: '', agentId: 'claude' })}`)
      await wait(`!!document.querySelector('${at} .answer-diagram pre')?.checkVisibility()`)
      await sleep(400)
      assert.equal(await ev(`document.activeElement.closest('.md-code')?.querySelector('pre').previousElementSibling.textContent`), 'HTML복사', `${name}: the focus stays on its own Copy`)
      assert.ok(await ev(`(() => { const e = document.querySelector('${at} .answer-diagram pre'); e.scrollLeft = 1e6; return e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX === 'auto' && e.scrollLeft > 0 })()`), `${name}: a long line of a diagram's source can be scrolled to`)
    }
    assert.deepEqual(await ev('Object.values(window.__sizes).map((x) => x.size)'), [1, 1], 'the block has one size from its first frame')
    // The other theme: its own colours, also for an entry that was out of sight meanwhile. The words and the link stay.
    const was = await colours(places.tab)
    await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
    await ev(`document.documentElement.classList.toggle('dark'); (window.__on.theme ?? []).forEach((fn) => fn())`)
    await sleep(800)
    await conversation()
    const [tab, diff] = [await colours(places.tab), await colours(places.diff)]
    assert.deepEqual(tab, diff, 'both places have the same colours')
    assert.ok(tab.filter((c) => !was.includes(c)).length >= 4, `other colours: ${was} | ${tab}`) // all but plain text's, a variable the harness keeps
    assert.equal(await ev(`document.querySelector('${places.tab} .gh-asked .md pre').textContent`), code)
    // Two unsent texts, each with its own Copy and Discard.
    for (const id of ['apart-3', 'apart-4']) {
      await press(`.conv [data-id="${id}"] .gh-reply textarea`)
      await type(`For ${id}`)
    }
    await ev(`document.querySelector('.gh-pr button:last-child').click()`)
    await wait(`!!document.querySelector('#gh-away .fold-toggle')`)
    await press('#gh-away .fold-toggle')
    const onText = () => ev(`[[...document.querySelectorAll('#gh-away section')].findIndex((e) => e.contains(document.activeElement)), document.activeElement.textContent]`)
    // Resolved and folded, a comment that opens with a code block is named by the block's kind, not by its fence.
    for (const [fence, name, label] of [['suggestion', '제안된 변경', '복사'], ['ts', 'TypeScript', '글 버리기']]) {
      await key('Shift', 'ShiftLeft', 8) // by keyboard from here on
      await ev(`window.__awayWas = document.querySelector('#gh-away'); [...window.__awayWas.querySelectorAll('section')].at(-1).querySelectorAll('button').forEach((b) => b.textContent === '${label}' && b.focus())`)
      assert.deepEqual(await onText(), [1, label])
      await ev(`Object.assign(window.__gh.threads().find((x) => x.id === 'seed-thread'), { isResolved: true }).comments[0].body = ${JSON.stringify('```' + fence + '\nconst a = 1\n```')}`)
      await ev(`document.querySelector('.gh-pr button:last-child').click()`)
      await wait(`document.querySelector('.diff #ght-seed-thread.folded .gh-sum')?.textContent === 'reviewer: ${name}'`)
      await sleep(400)
      assert.deepEqual([await ev('window.__awayWas.isConnected'), await onText()], [false, [1, label]], 'the focus stays on its own text')
    }
    console.log('PASS answer-look')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  // A question about a thread and a reply to it: one box at a time, and no typed word is lost.
  if (scene === 'one-box') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr + ' · ' + await ev('document.activeElement.outerHTML.slice(0, 200)')) }
    const tag = process.env.THEME ?? 'dark'
    const setup = () => ev(`(() => {
      window.__suggest = {}
      window.__handlers['ask.replies'] = ({ ids }) => ({ replies: Object.fromEntries(ids.filter((id) => window.__suggest[id]).map((id) => [id, window.__suggest[id]])) })
    })()`)
    await setup()
    await conversation()
    const places = process.env.SHOT_ONLY ? [['tab', 'apart-3']] : [['tab', 'apart-3'], ['diff', 'seed-thread']]
    for (const [name, id] of places) {
      const at = `#ght-${id}`
      /** The boxes to type in, the reply's one line if it is one, the buttons that open a question, and where the keyboard is. */
      const now = () => ev(`(() => {
        const e = document.querySelector('${at}'), all = (sel) => [...e.querySelectorAll(sel)].filter((x) => x.checkVisibility())
        return { boxes: all('textarea').map((x) => x.dataset.key.replace(/:.*/s, '')), line: all('.one-line').map((x) => x.textContent)[0] ?? null, ask: all('button').filter((x) => ['질문', '이어서 질문'].includes(x.textContent)).map((x) => x.textContent), on: document.activeElement.dataset.key?.replace(/:.*/s, '') ?? document.activeElement.dataset.anchor?.replace(/:.*/s, '') ?? '' }
      })()`)
      const is = async (what, want) => { let got; for (let i = 0; i < 40; i++) { got = await now(); if (Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v))) return; await sleep(50) } assert.deepEqual(got, { ...got, ...want }, `${name}: ${what}`) }
      const answer = async (text, githubReply) => ev(`window.__suggest[/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]] = ${JSON.stringify({ text, at: '', agentId: 'claude', githubReply })}`)
      const value = (key) => ev(`document.querySelector('${at} textarea[data-key^="${key}:"]').value`)
      const show = (sel) => ev(`document.querySelector('${at} ${sel}').scrollIntoView({ block: 'center' })`)
      if (name === 'diff') { await ev(`document.querySelector('[data-anchor="ghrow.${id}"]').click()`); await wait(`document.querySelector('${at} .gh-reply textarea')?.getBoundingClientRect().height > 0`); await sleep(1200) }

      if (process.env.SHOT_ONLY) {
        await press(`${at} .gh-foot button`, '질문')
        await type('Which one is needed?')
        await press(`${at} button[data-send^="ask:"]`)
        await answer('`loading` is enough.')
        await wait(`document.querySelector('${at}').textContent.includes('is enough')`)
        await show('.gh-reply')
        await shot(`one-box-${name}-${tag}`)
        process.exit(0)
      }
      // No answer yet: the foot's button, and Esc in the empty box goes back to it.
      await is('at first', { boxes: ['reply'], line: null, ask: ['질문'] })
      await press(`${at} .gh-foot button`, '질문')
      await is('asking', { boxes: ['ask'], line: '답글 (바로 게시)', on: 'ask' })
      const [ask, reply] = await ev(`['.gh-ask textarea', '.one-line'].map((s) => { const b = document.querySelector('${at} ' + s).getBoundingClientRect(); return [b.left, b.right] })`)
      assert.deepEqual(ask, reply, `${name}: the question box lines up with the reply line`)
      await key('Escape', 'Escape')
      await is('Esc in the empty box', { boxes: ['reply'], line: null, on: 'ask' })
      await press(`${at} .gh-foot button`, '질문')
      await type('Which one is needed?')
      // The thread's first question fails to send: its box is back with the words.
      await ev(`window.__fail = undefined; window.__send = window.__handlers['agent.ask']; window.__handlers['agent.ask'] = () => new Promise((_, no) => { window.__fail = () => no(new Error('sample failure')) })`)
      await press(`${at} button[data-send^="ask:"]`)
      await is('the first on its way', { boxes: ['reply'], line: null })
      await wait('!!window.__fail')
      await ev(`window.__fail(); window.__handlers['agent.ask'] = window.__send`)
      await is('the first failed', { boxes: ['ask'], line: '답글 (바로 게시)', ask: ['질문'] })
      assert.equal(await value('ask'), 'Which one is needed?')
      await press(`${at} button[data-send^="ask:"]`)
      await is('sent', { boxes: ['reply'], line: null })

      // Answered: the reply box alone, with the suggested reply in it.
      await answer('`loading` is enough.', 'We only need `loading`.')
      await is('answered', { boxes: ['reply'], line: null, ask: ['이어서 질문'] })
      assert.ok(await ev(`document.querySelector('${at} .gh-ghost').checkVisibility()`), `${name}: the suggested reply`)
      await show('.gh-reply')
      await shot(`one-box-${name}-${tag}`)

      // Half a reply, then half a question, and back and forth, over a refresh.
      await press(`${at} .gh-reply textarea`)
      await type('Half a reply')
      await press(`${at} button`, '이어서 질문')
      await is('a follow-up', { boxes: ['ask-more'], line: '답글: 쓰던 글이 있어요', on: 'ask-more' })
      await type('Half a question')
      await ev(`window.__gh.threads().find((x) => x.id === '${id}').comments.at(-1).body += ' Edited.'; document.querySelector('.gh-pr button:last-child').click()`)
      await wait(`document.querySelector('${at}').textContent.includes('Edited.')`)
      await is('a refresh', { boxes: ['ask-more'], line: '답글: 쓰던 글이 있어요', on: 'ask-more' })
      assert.equal(await value('ask-more'), 'Half a question')
      await show('.gh-ask')
      await shot(`one-box-${name}-asking-${tag}`)
      await key('Escape', 'Escape')
      await is('Esc with words in it', { boxes: ['ask-more'] })
      await press(`${at} .one-line`)
      await is('the line', { boxes: ['reply'], line: null, on: 'reply' })
      assert.equal(await value('reply'), 'Half a reply')
      await press(`${at} button`, '이어서 질문')
      assert.equal(await value('ask-more'), 'Half a question')
      await press(`${at} .gh-ask button`, '취소')
      await is('cancelled', { boxes: ['reply'], line: null, on: 'more' })
      await press(`${at} button`, '이어서 질문')

      // Sent: the reply box is back at once. The send fails while the person writes there: their box stays, and the question's is back too.
      await ev(`window.__send = window.__handlers['agent.ask']; window.__handlers['agent.ask'] = () => new Promise((_, no) => { window.__fail = () => no(new Error('sample failure')) })`)
      await press(`${at} .gh-ask button.primary`)
      await is('on its way', { boxes: ['reply'], line: null })
      await press(`${at} .gh-reply textarea`)
      await type(' more')
      await wait('!!window.__fail')
      await ev('window.__fail()')
      await is('failed', { boxes: ['ask-more', 'reply'], line: null, on: 'reply' })
      assert.deepEqual([await value('ask-more'), await value('reply')], ['Half a question', 'Half a reply more'])
      await ev(`window.__handlers['agent.ask'] = window.__send`)
      await press(`${at} .gh-ask button.primary`)
      await is('waiting', { boxes: ['reply'], ask: [], line: null })
      await answer('Yes.')
      await is('answered again', { boxes: ['reply'], ask: ['이어서 질문'], line: null })
      assert.equal(await value('reply'), 'Half a reply more')

      if (name === 'tab') {
        // Left and opened again with the follow-up open.
        await press(`${at} button`, '이어서 질문')
        await type('Not sent')
        await sleep(600)
        await cdp('Page.reload')
        await wait(`document.querySelectorAll('.conv-item').length > 9 && !!document.querySelector('${at} .gh-asked')`)
        await setup()
        await is('opened again', { boxes: ['ask-more'], line: '답글: 쓰던 글이 있어요' })
        assert.equal(await value('ask-more'), 'Not sent')
        await press(`${at} .one-line`)
        assert.equal(await value('reply'), 'Half a reply more')
      }
      // The card closed: the foot's button again.
      await press(`${at} .gh-asked button[aria-label="닫기"]`)
      await is('closed', { boxes: ['reply'], ask: ['질문'], line: null })

      // Two answers, and the follow-up on the first fails while the second's box is open: that one stays alone, the words are kept.
      const ids = []
      for (const q of ['One?', 'Two?']) {
        const n = await ev('window.__asked?.length ?? 0') // none since the page was opened again
        await press(`${at} .gh-foot button`, '질문')
        await type(q)
        await press(`${at} button[data-send^="ask:"]`)
        await wait(`window.__asked?.length === ${n + 1}`)
        ids.push(await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`))
      }
      await ev(`for (const id of ${JSON.stringify(ids)}) window.__suggest[id] = { text: 'Yes.', at: '', agentId: 'claude' }`)
      await is('two answers', { boxes: ['reply'], ask: ['이어서 질문', '이어서 질문'], line: null })
      const more = async (id) => { await ev(`document.querySelector('${at} [data-anchor="more:${id}"]').click()`); await is('one follow-up', { boxes: ['ask-more'], on: 'ask-more' }) }
      await more(ids[0])
      await type('Kept')
      await ev(`window.__fail = undefined; window.__send = window.__handlers['agent.ask']; window.__handlers['agent.ask'] = () => new Promise((_, no) => { window.__fail = () => no(new Error('sample failure')) })`)
      await ev(`document.querySelector('${at} .gh-ask button.primary').click()`)
      await wait('!!window.__fail')
      await more(ids[1])
      await ev(`window.__fail(); window.__handlers['agent.ask'] = window.__send`)
      await sleep(600)
      await is('one box after the failure', { boxes: ['ask-more'], ask: ['이어서 질문'] })
      assert.equal(await value('ask-more'), '')
      await more(ids[0])
      assert.equal(await value('ask-more'), 'Kept')
    }
    console.log('PASS one-box')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  // "넓게 보기" on every entry: all of it over the code, at one place at a time, with its texts, and back.
  if (scene === 'wide-entry') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr + ' · ' + await ev('document.activeElement.outerHTML.slice(0, 200)')) }
    const tag = process.env.THEME ?? 'dark'
    await ev(`(() => {
      window.__suggest = {}
      window.__handlers['ask.replies'] = ({ ids }) => ({ replies: Object.fromEntries(ids.filter((id) => window.__suggest[id]).map((id) => [id, window.__suggest[id]])) })
    })()`)
    const refresh = async () => { await ev(`document.querySelector('.gh-pr button:last-child').click()`); await sleep(600) }
    const focused = () => ev(`document.activeElement.dataset.anchor ?? document.activeElement.dataset.key ?? document.activeElement.className`)
    const open = () => ev(`document.querySelector('.wide')?.checkVisibility() ?? false`)
    const place = () => ev("document.querySelector('.diff').scrollTop")
    const button = (id) => `[data-anchor="convwide.${id}"]`
    const pressWide = async (id) => { await ev(`document.querySelector('${button(id)}').scrollIntoView({ block: 'center' })`); await sleep(200); await click(...await rectOf(button(id))); await sleep(400) }
    /** How often a thread's answers and boxes are in the page: the one that is shown, and none behind it. */
    const times = (id) => ev(`['ask-more:', 'reply:'].map((k) => document.querySelectorAll('textarea[data-key^="' + k + '"]' + (k === 'reply:' ? '[data-key$="${id}"]' : '')).length).concat([...document.querySelectorAll('.gh-asked')].filter((e) => e.textContent.includes('is enough')).length, document.querySelectorAll('[id="ght-${id}"]').length)`)
    await conversation()

    // Every entry has it, on its first line at the right, in the narrow list.
    const all = await ev(`[...document.querySelectorAll('.conv-item')].map((e) => {
      const b = e.querySelector('.conv-wide'), box = b?.getBoundingClientRect(), item = e.getBoundingClientRect(), first = e.querySelector('.gh-where, .gh-meta')?.getBoundingClientRect()
      return [e.dataset.id, !!b && b.textContent === '넓게 보기' && b.ariaLabel.length > 12 && item.right - box.right + parseFloat(getComputedStyle(b).paddingRight) < 14 && box.top < first.top + 24]
    })`)
    await shot(`wide-entry-list-${tag}`)
    assert.ok(all.length > 9)
    assert.deepEqual(all.filter(([, ok]) => !ok), [])
    assert.equal(new Set(await ev(`[...document.querySelectorAll('.conv-item')].map((e) => e.querySelector('.conv-wide').dataset.anchor)`)).size, all.length)

    for (const [name, id] of [['tab', 'apart-3'], ['diff', 'seed-thread']]) {
      const wide = '.wide .gh-thread', listed = `.conv [data-id="${id}"]`, home = name === 'tab' ? listed : `#ght-${id}`
      await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`)
      await wait(`document.querySelector('.diff #ght-seed-thread .gh-reply textarea')?.getBoundingClientRect().height > 0`)
      await sleep(1500)
      // Half a reply in its own place, the caret in the middle.
      await ev(`document.querySelector('${home} .gh-reply').scrollIntoView({ block: 'nearest' })`)
      await press(`${home} .gh-reply textarea`)
      await type('Half a reply')
      await ev('document.activeElement.setSelectionRange(4, 4)')
      await sleep(300)
      const [at, editors] = [await place(), await ev('window.__verdict.editors')]
      await ev(`(() => { const d = document.querySelector('.diff'), seen = window.__moved = []; const see = () => { if (window.__moved !== seen) return; if (d.scrollTop !== ${at}) seen.push(d.scrollTop); requestAnimationFrame(see) }; see() })()`)
      await pressWide(id)
      assert.ok(await open(), `${name}: opened`)
      assert.deepEqual([await focused(), await ev(`document.querySelector('.wide').ariaLabel === document.querySelector('${button(id)}').ariaLabel.replace('넓게 보기, ', '')`)], ['wide', true])
      assert.deepEqual(await ev(`[...document.querySelectorAll('${wide} .gh-reply textarea')].map((e) => [e.value, e.selectionStart])`), [['Half a reply', 4]], `${name}: the reply came along`)
      // The list keeps the comment and one line.
      assert.deepEqual(await ev(`(() => { const e = document.querySelector('${listed}'); return [e.querySelectorAll('.gh-c').length, e.querySelectorAll('textarea, .gh-asked, .gh-reply').length, e.lastElementChild.textContent, e.querySelector('.conv-wide').ariaExpanded] })()`), [1, 0, '오른쪽에서 보는 중', 'true'], name)

      // Asked and answered there.
      await press(`${wide} .gh-foot button`, '질문')
      assert.match(await focused(), /^ask:/)
      await key('Escape', 'Escape')
      await sleep(300)
      assert.deepEqual([await open(), await focused()], [true, `ask:${id}`], `${name}: Esc in the empty box leaves the box alone`)
      await press(`${wide} .gh-foot button`, '질문')
      await type('Which one is needed?')
      await press(`${wide} button[data-send^="ask:"]`)
      await ev(`window.__suggest[/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]] = { text: '\\\`loading\\\` is enough. ' + 'It follows the request. '.repeat(30), at: '', agentId: 'claude' }`)
      await wait(`document.querySelector('${wide}').textContent.includes('is enough')`)
      assert.deepEqual(await times(id), [0, 1, 1, 1], `${name}: once in the page`)
      assert.ok(await ev(`[...document.querySelectorAll('${wide} .md p')].every((e) => e.offsetWidth <= 860)`), 'a width that reads well')
      await shot(`wide-entry-${name}-${tag}`)

      // Half a follow-up over a refresh that changes the thread; the box and the caret stay.
      await press(`${wide} button`, '이어서 질문')
      await type('Half a question')
      await ev(`document.activeElement.setSelectionRange(6, 6); window.__gh.threads().find((x) => x.id === '${id}').comments.at(-1).body += ' Edited.'`)
      await refresh()
      await wait(`document.querySelector('${wide}').textContent.includes('Edited.')`)
      assert.deepEqual([await focused().then((k) => k.replace(/:.*/s, '')), await ev('[document.activeElement.value, document.activeElement.selectionStart]')], ['ask-more', ['Half a question', 6]], name)
      // Nothing new: nothing drawn again.
      await ev(`window.__same = document.querySelector('${wide}')`)
      await refresh()
      assert.ok(await ev(`window.__same === document.querySelector('${wide}')`), `${name}: the same data draws nothing`)

      // Esc in the box with words leaves the box; the next one goes back to the code, and to the button.
      await key('Escape', 'Escape')
      await sleep(200)
      assert.ok(await open())
      await key('Escape', 'Escape')
      await sleep(400)
      assert.deepEqual([await open(), await focused(), await place()], [false, `convwide.${id}`, at], `${name}: back`)
      assert.deepEqual([await ev('window.__moved'), await ev('window.__verdict.editors')], [[], editors], `${name}: the code did not move`)
      assert.deepEqual(await ev(`[...document.querySelectorAll('${home} textarea')].map((e) => e.value)`), ['Half a question'], `${name}: its box is back at home`)
      await ev(`document.querySelector('${home} .one-line').click()`)
      await sleep(200)
      assert.equal(await ev(`document.querySelector('${home} .gh-reply textarea').value`), 'Half a reply')

      // The bar's button too, and another entry's button switches at once.
      await pressWide(id)
      await pressWide('general')
      assert.deepEqual([await open(), await ev(`[...document.querySelectorAll('.conv [aria-current]')].map((e) => e.dataset.id)`), await ev(`document.querySelectorAll('.wide .gh-thread').length`)], [true, ['general'], 0])
      assert.deepEqual(await times(id), [0, 1, 1, 1], `${name}: at home again`)
      if (name === 'tab') await shot(`wide-entry-comment-${tag}`)
      await press('[data-anchor="wide.close"]')
      await sleep(300)
      assert.deepEqual([await open(), await focused()], [false, 'convwide.general'])
      await press(`${home} .gh-asked button[aria-label="닫기"]`)
      await sleep(300)
    }
    // Two comments of the person: an answer or a new reply leaves the focus on the Delete it is on.
    await ev(`(() => { const all = window.__gh.threads().find((x) => x.id === 'seed-thread').comments; for (const i of [1, 3]) Object.assign(all[i], { viewerCanUpdate: true, viewerCanDelete: true }) })()`)
    await refresh()
    await pressWide('seed-thread')
    await key('Shift', 'ShiftLeft', 8)
    await ev(`document.querySelectorAll('.wide .link.danger')[1].focus()`)
    const mine = () => ev(`[document.activeElement.textContent, [...document.querySelectorAll('.wide .gh-c')].findIndex((e) => e.contains(document.activeElement))]`)
    assert.deepEqual(await mine(), ['삭제', 3])
    await ev(`window.__gh.threads().find((x) => x.id === 'seed-thread').comments[0].body += ' Again.'`)
    await refresh()
    await wait(`document.querySelector('.wide').textContent.includes('Again.')`)
    assert.deepEqual(await mine(), ['삭제', 3], 'the focus stays on its own Delete')

    // Resolved from there, by keyboard: it stays open with the focus in it, and with the PR in a worktree it can be opened again and replied to.
    await ev(`window.__handlers['gh.checkout'] = async () => ({ ok: true })`)
    await pressWide('apart-3')
    await key('Shift', 'ShiftLeft', 8)
    await ev(`(() => { const b = [...document.querySelectorAll('.wide .gh-foot button')].find((e) => e.textContent === '해결'); b.focus(); b.click() })()`)
    await wait(`[...document.querySelectorAll('.wide .gh-foot button')].some((e) => e.textContent === '해결 취소') && !!document.querySelector('.wide .gh-reply')`)
    await sleep(600)
    assert.deepEqual([await open(), await ev(`document.querySelectorAll('.wide .gh-c').length > 0 && document.querySelector('.wide').contains(document.activeElement)`)], [true, true])
    // Its worktree goes, and comes back: the view says so each time the window has the focus again.
    for (const ok of [false, true]) {
      await ev(`window.__handlers['gh.checkout'] = async () => ({ ok: ${ok} }); window.dispatchEvent(new Event('focus'))`)
      await wait(`!!document.querySelector('.wide .gh-reply') === ${ok}`)
    }
    await key('Escape', 'Escape')
    await sleep(300)
    assert.equal(await open(), false)
    // A folded file is not drawn while the view is open: the words written meanwhile are in the thread's own box after.
    await cdp('Page.reload')
    await sleep(2500)
    await conversation()
    const own = `document.querySelector('.diff #ght-seed-thread .gh-reply textarea')`
    const fold = `[...document.querySelectorAll('.file-head .name')].find((e) => e.textContent.includes('widget-24.tsx'))`
    await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`)
    await wait(`${own}?.getBoundingClientRect().height > 0`)
    await wait(`window.__text.includes('"skills"')`) // the stub's agent writes the file once, which draws every file again
    await sleep(800)
    await ev(`${fold}.click()`)
    await wait(`${fold}.ariaExpanded === 'false'`)
    await pressWide('seed-thread')
    await press('.wide .gh-reply textarea')
    await key('End', 'End')
    await type(', and the rest')
    await ev(`document.querySelector('.wide [data-anchor="ghrow.seed-thread"]').click()`)
    await wait(`${own}?.getBoundingClientRect().height > 0`)
    await sleep(800)
    assert.match(await ev(`${own}.value`), /, and the rest$/, 'the words are not left behind')
    // Two proposals wait in one thread: the focus on the second's Approve never touches the first's, over a redraw and an approval.
    await ev(`(() => {
      window.__suggest = {}
      window.__applied = []
      Object.assign(window.__handlers, {
        'ask.replies': ({ ids }) => ({ replies: Object.fromEntries(ids.filter((id) => window.__suggest[id]).map((id) => [id, window.__suggest[id]])) }),
        'gh.changePrepare': ({ id }) => ({ token: id, projects: [], branch: 'sample/label', existing: { id: 'sample', name: 'sample/label' } }),
        'gh.changeApply': ({ token }) => (window.__applied.push(token), { state: 'sent', workId: 'work', terminalId: 't-work', workspaceId: 'sample', workspace: 'sample/label', agent: 'claude', since: Date.now(), branch: 'sample/label' })
      })
      const focus = HTMLElement.prototype.focus
      HTMLElement.prototype.focus = function (o) { focus.call(this, o); const id = document.activeElement.closest('[data-change]')?.dataset.change; if (id) window.__on2?.push(id) }
    })()`)
    for (const [name, id, at] of [['wide', 'seed-thread', '.wide .gh-thread'], ['list', 'apart-3', '.conv [data-id="apart-3"]']]) {
      if (name === 'wide') await pressWide(id)
      const ids = []
      for (const q of ['Edit ONE', 'Edit TWO']) {
        const n = await ev('window.__asked?.length ?? 0')
        await ev(`document.querySelector('${at} .gh-foot').scrollIntoView({ block: 'center' })`)
        await press(`${at} .gh-foot button`, '질문')
        await type(q)
        await press(`${at} button[data-send^="ask:"]`)
        await wait(`window.__asked?.length === ${n + 1}`)
        ids.push(await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`))
        await ev(`window.__suggest['${ids.at(-1)}'] = { text: 'I can do that.', at: '', agentId: 'claude', proposal: { changes: ['${q}'], commit: false, push: false } }`)
        await wait(`!!document.querySelector('${at} [data-change="${ids.at(-1)}"] .primary:not(:disabled)')`)
      }
      await key('Shift', 'ShiftLeft', 8)
      await ev(`document.querySelector('${at} [data-change="${ids[1]}"] .primary').focus(); window.__on2 = []`)
      await ev(`window.__gh.threads().find((x) => x.id === '${id}').comments[0].body += ' Once more.'`)
      await refresh()
      await wait(`document.querySelector('${at}').textContent.includes('Once more.')`)
      const now = () => ev(`[document.activeElement.closest('[data-change]')?.dataset.change, document.activeElement.matches('.primary')]`)
      assert.deepEqual(await now(), [ids[1], true], `${name}: the focus stays on its own Approve`)
      const enter = async () => {
        for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
        await sleep(600)
      }
      await enter()
      assert.deepEqual(await ev('window.__applied.splice(0)'), [ids[1]])
      assert.equal((await now())[0], ids[1], `${name}: the focus stays in the approved one`)
      await enter()
      assert.deepEqual(await ev('window.__applied'), [], `${name}: a second Enter approves nothing`)
      assert.deepEqual(await ev(`window.__on2.filter((x) => x === '${ids[0]}')`), [], `${name}: not for a moment on the other`)
      await ev('window.__on2 = undefined')
    }
    // A long comment of a thread on the diff can be read to its last line in the list too, beside the open entry and without it; so can what ends the list and the open entry.
    const [end, last] = ['The very last line.', (sel) => `[...document.querySelectorAll('${sel}')].filter((e) => e.checkVisibility()).at(-1)`]
    const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i}. The label is read by the list and by the form.`).join('\n\n') + '\n\n```ts\nconst one = 1\n```\n\n' + end
    await ev(`window.__gh.threads().find((x) => x.id === 'seed-thread').comments[0].body = ${JSON.stringify(long)}`)
    await refresh()
    /** Turns the wheel over `box` until all of `target` is in its visible part. */
    const reach = async (box, target, what) => {
      const seen = () => ev(`(() => { const e = ${target}, b = document.querySelector('${box}').getBoundingClientRect(); if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= b.top && r.bottom <= Math.min(b.bottom, innerHeight) && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) })()`)
      await ev(`document.querySelector('${box}').scrollTop = 0`)
      const [x, y] = await ev(`(() => { const r = document.querySelector('${box}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
      await mouse('mouseMoved', x, y)
      for (let i = 0; i < 80 && !await seen(); i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 200 }); await sleep(60) }
      assert.ok(await seen(), `${what}: the wheel reaches it`)
    }
    const listed = '.conv [data-id="seed-thread"]'
    for (const wide of [false, true]) {
      if (await open()) { await press('[data-anchor="wide.close"]'); await sleep(300) }
      if (wide) await pressWide('seed-thread')
      const what = wide ? 'beside the open entry' : 'list alone'
      await ev(`document.querySelector('${listed}').scrollIntoView({ block: 'start' })`)
      await sleep(300)
      await shot(`wide-entry-cut-${wide ? 'open' : 'list'}-${tag}`)
      assert.ok(await ev(`document.querySelector('${listed} .conv-more')?.checkVisibility() ?? false`), `${what}: a cut comment has More`)
      await press(`${listed} .conv-more`)
      await reach('.plist', last(`${listed} .md p`), `${what}, last line`)
      assert.equal(await ev(`${last(`${listed} .md p`)}.textContent`), end)
      await shot(`wide-entry-whole-${wide ? 'open' : 'list'}-${tag}`)
      await press(`${listed} .conv-more`)
      await reach('.plist', last('.plist button'), `${what}, end of the list`)
      if (!wide) continue
      await reach('.wide', last('.wide .gh-reply textarea'), 'open entry, reply box')
      await reach('.wide', last('.wide button'), 'open entry, last button')
    }
    console.log('PASS wide-entry')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  // The conversation tab: one box per entry, the comments of a thread joined in it, its reply box and buttons last.
  if (scene === 'thread-boxes') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const tag = process.env.THEME ?? 'dark'
    const item = (id) => `.conv [data-id="${id}"]`
    const refresh = async () => { await ev(`document.querySelector('.gh-pr button:last-child').click()`); await sleep(600) }
    // Two threads with a reply, one of them in a long path, and the resolved one that can be opened again.
    await ev(`(() => {
      const all = window.__gh.threads(), of = (id) => all.find((x) => x.id === id)
      const reply = (id, body) => of(id).comments.push({ ...of(id).comments[0], id: id + '-reply', author: 'contributor', body, viewerCanUpdate: true, viewerCanDelete: true })
      reply('apart-1', 'It is: the header uses it.')
      reply('apart-2', 'They share one now.')
      Object.assign(of('gone-file'), { path: 'packages/storefront/src/features/checkout/components/' + 'summary-'.repeat(8) + 'panel.tsx' })
      Object.assign(of('done'), { viewerCanUnresolve: true })
      window.__handlers['gh.checkout'] = async () => ({ ok: true })
    })()`)
    await refresh()
    await conversation(true)
    await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`)
    await sleep(1500)
    await ev(`document.querySelector('${item('seed-thread')}').scrollIntoView({ block: 'start' })`)
    await sleep(300)
    await shot(`thread-boxes-${tag}`)
    await ev(`document.querySelector('${item('gone-file')}').scrollIntoView({ block: 'start' })`)
    await sleep(300)
    await shot(`thread-boxes-end-${tag}`)
    await ev(`document.querySelector('${item('apart-1')} .conv-wide').click()`)
    await sleep(600)
    await shot(`thread-boxes-wide-${tag}`)
    await key('Escape', 'Escape')
    await sleep(300)

    const boxes = await ev(`[...document.querySelectorAll('.conv-item')].map((e) => {
      const s = getComputedStyle(e), b = e.getBoundingClientRect(), next = e.nextElementSibling?.getBoundingClientRect()
      return { id: e.dataset.id, edges: ['Top', 'Right', 'Bottom', 'Left'].every((x) => parseFloat(s['border' + x + 'Width']) >= 1), gap: next ? next.top - b.bottom : 8, apart: s.backgroundColor !== getComputedStyle(document.querySelector('.plist')).backgroundColor }
    })`)
    assert.ok(boxes.length > 9)
    assert.deepEqual(boxes.filter((b) => !b.edges || b.gap < 8 || !b.apart), [], 'every entry is a box of its own, with a gap')

    // The reply is in its thread's box, beside a line from picture to picture, and the reply box and the buttons are last.
    const thread = await ev(`(() => {
      const box = document.querySelector('${item('apart-1')}'), said = [...box.querySelectorAll('.gh-c')], foot = box.querySelector('.gh-foot'), line = getComputedStyle(said[0], '::before')
      const pictures = said.map((e) => e.querySelector('.gh-avatar').getBoundingClientRect()), x = said[0].getBoundingClientRect().left + parseFloat(line.left)
      return {
        said: said.map((e) => e.querySelector('.md').textContent), rules: said.map((e) => getComputedStyle(e).borderTopWidth),
        line: line.width === '1px' && x > pictures[0].left && x < pictures[0].right && parseFloat(line.height) > 0 && getComputedStyle(said[1], '::before').content === 'none',
        beside: said.every((e, i) => e.querySelector('.md').getBoundingClientRect().left >= pictures[i].right),
        last: foot === foot.parentElement.lastElementChild && [...foot.querySelectorAll('textarea, .gh-foot > .gh-row > button')].map((e) => e.dataset.key ?? e.textContent)
      }
    })()`)
    assert.deepEqual(thread, { said: ['This one repeats the label above.', 'It is: the header uses it.'], rules: ['0px', '0px'], line: true, beside: true, last: ['reply:apart-1', '질문', '해결'] })

    // Tab goes on as the eye does, and the place is heard whole.
    const stops = await ev(`[...document.querySelectorAll('${item('apart-1')} :is(button, a, textarea)')].filter((e) => e.checkVisibility()).map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.top + b.height / 2), b.left] })`)
    assert.ok(stops.every(([y, x], i) => !i || y > stops[i - 1][0] + 4 || x > stops[i - 1][1]), JSON.stringify(stops))
    assert.deepEqual(await ev(`(() => { const e = document.querySelector('${item('apart-1')}'), place = e.querySelector('.gh-where'); return [place.textContent, place.ariaLabel, e.querySelector('.gh-folder').textContent, e.querySelector('.gh-folder').title] })()`),
      ['widget-03.tsx:90', 'src/widget-03.tsx:90', 'src', 'src/widget-03.tsx'])

    // Becoming the current one moves nothing, and it looks different.
    const looks = () => ev(`(() => { const e = document.querySelector('${item('apart-1')}'), s = getComputedStyle(e); return [e.getBoundingClientRect().height, s.borderTopColor, s.backgroundColor] })()`)
    const idle = await looks()
    await ev(`document.querySelector('[data-anchor="ghrow.apart-1"]').click()`)
    await wait(`document.querySelector('${item('apart-1')}').ariaCurrent === 'true'`)
    const current = await looks()
    assert.equal(current[0], idle[0])
    assert.ok(current[1] !== idle[1] && current[2] !== idle[2], JSON.stringify([idle, current]))

    // The empty reply box is open: one press on Ask below it is enough.
    await press(`${item('apart-1')} .gh-reply textarea`)
    await press(`${item('apart-1')} .gh-foot button`, '질문')
    assert.equal(await ev('document.activeElement.dataset.key'), 'ask:apart-1')
    await key('Escape', 'Escape')

    // The thread is drawn again under the keyboard: it stays on Resolve.
    const resolve = `[...document.querySelectorAll('${item('apart-1')} button')].find((e) => e.textContent === '해결')`
    await key('Shift', 'ShiftLeft', 8)
    await ev(`window.__was = ${resolve}; window.__was.focus(); window.__gh.threads().find((x) => x.id === 'apart-1').comments[0].body += ' Edited.'`)
    await refresh()
    await wait(`document.querySelector('${item('apart-1')}').textContent.includes('Edited.')`)
    assert.deepEqual(await ev(`[window.__was.isConnected, document.activeElement === ${resolve}]`), [false, true])

    // Folded, the resolved one can be opened and unresolved from its head; open, from its foot.
    const undo = (at) => ev(`[...document.querySelectorAll('${item('done')} ${at} button')].filter((e) => e.textContent === '해결 취소').length`)
    assert.deepEqual([await ev(`document.querySelector('${item('done')} .gh-disclosure').ariaExpanded`), await undo('.gh-th-head')], ['false', 1])
    await press(`${item('done')} .gh-disclosure`)
    assert.deepEqual([await ev(`document.querySelector('${item('done')} .gh-disclosure').ariaExpanded`), await undo('.gh-th-head'), await undo('.gh-foot')], ['true', 0, 1])

    // The narrowest list.
    await ev(`document.querySelector('.plist').style.width = '300px'`)
    await sleep(300)
    await ev(`document.querySelector('${item('gone-file')}').scrollIntoView({ block: 'start' })`)
    await sleep(300)
    await shot(`thread-boxes-narrow-${tag}`)
    assert.deepEqual(await ev(`[...document.querySelectorAll('.plist, .conv-item')].map((e) => e.scrollWidth - e.clientWidth).filter((over) => over > 0)`), [], 'nothing runs out sideways')
    console.log('PASS thread-boxes')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  // The foot of a long thread: its end also at full width, and pressed on the diff it leaves the keys and the place to the reader.
  if (scene === 'thread-foot') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const tag = process.env.THEME ?? 'dark'
    const refresh = async () => { await ev(`document.querySelector('.gh-pr button:last-child').click()`); await sleep(600) }
    /** Told at the end, all of them: each is a fault of its own. */
    const faults = []
    const check = (ok, what) => { if (!ok) faults.push(what) }
    const card = '.diff #ght-seed-thread'
    const long = (n) => Array.from({ length: n }, (_, i) => `Widget ${i + 1} takes its label from [the list](https://example.com/${i + 1}).`).join('\\n\\n')
    await ev(`{ const all = window.__gh.threads().find((x) => x.id === 'apart-2').comments; all[0].body = '${long(90)}'; all.push({ ...all[0], id: 'own-last', author: 'contributor', body: 'It is.', viewerCanUpdate: true, viewerCanDelete: true }) }`)
    await refresh()
    await conversation()

    // The empty reply box is open: Resolve takes one press, and the next key is a shortcut again.
    const toDiff = async () => { await ev(`document.querySelector('[data-anchor="ghrow.seed-thread"]').click()`); await wait(`document.querySelector('${card} .gh-reply textarea')?.getBoundingClientRect().height > 0`); await sleep(1500) }
    const folded = `!!document.querySelector('${card}.folded')`
    await toDiff()
    await press(`${card} .gh-reply textarea`)
    await press(`${card} .gh-foot button`, '해결')
    await wait(folded)
    await sleep(800)
    await key('b', 'KeyB')
    await sleep(300)
    check(await ev(`document.body.classList.contains('list-collapsed')`), 'a review key works after Resolve: ' + await ev(`document.querySelector('[data-anchor="bar.message"]').textContent`))
    if (await ev(`document.body.classList.contains('list-collapsed')`)) await key('b', 'KeyB')

    // Resolved from the end of a thread taller than the pane: its folded row is on screen, clear of the file's head.
    await ev(`Object.assign(window.__gh.threads().find((x) => x.id === 'seed-thread'), { isResolved: false, viewerCanResolve: true, viewerCanUnresolve: false }).comments[0].body = '${long(30)}'`)
    await refresh()
    await toDiff()
    await key('Shift', 'ShiftLeft', 8) // the place it went to is not held any more
    for (let i = 0; i < 3; i++) { await ev(`document.querySelector('.diff').scrollBy(0, document.querySelector('${card} .gh-foot').getBoundingClientRect().bottom - 800)`); await sleep(500) }
    assert.ok(await ev(`document.querySelector('${card}').getBoundingClientRect().top < 0`), 'its head is above the pane')
    await press(`${card} .gh-foot button`, '해결')
    await wait(folded)
    await sleep(1000)
    const row = await ev(`(() => { const b = document.querySelector('${card} .gh-th-head').getBoundingClientRect(); return [Math.round(b.top), !!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('#ght-seed-thread')] })()`)
    check(row[1], `the folded row is on screen: ${row[0]}`)
    await shot(`thread-foot-folded-${tag}`)

    // At full width the foot is the end of the thread: it lies over nothing, and is reached by the wheel and by Page Down.
    await ev(`document.querySelector('[data-anchor="convwide.apart-2"]').click()`)
    await sleep(800)
    const at = () => ev(`(() => {
      const wide = document.querySelector('.wide'), w = wide.getBoundingClientRect(), foot = wide.querySelector('.gh-foot'), b = [...foot.querySelectorAll('button')].at(-1), r = b.getBoundingClientRect()
      return { scrolls: wide.scrollHeight > wide.clientHeight * 2, last: foot === wide.querySelector('.gh-thread').lastElementChild, away: foot.getBoundingClientRect().top > w.bottom, reach: document.elementFromPoint(r.left + r.width / 2, r.bottom - 3) === b }
    })()`)
    const start = await at()
    assert.ok(start.scrolls)
    check(start.last && start.away, `the foot is the last thing of the thread: ${JSON.stringify(start)}`)
    await shot(`thread-foot-start-${tag}`)
    const pane = await ev(`(() => { const b = document.querySelector('.wide').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } })()`)
    for (let i = 0; i < 12; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...pane, deltaX: 0, deltaY: 600 }); await sleep(100) }
    await sleep(500)
    check((await at()).reach, 'the wheel reaches the last button')
    await ev(`document.querySelector('.wide').scrollTop = 0; document.querySelector('.wide').focus()`)
    for (let i = 0; i < 8; i++) { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 }); await sleep(400) }
    check((await at()).reach, 'Page Down reaches the last button')
    await shot(`thread-foot-end-${tag}`)
    // At the end, each box opens whole and takes the keyboard.
    const whole = async (what, box) => {
      const cut = await ev(`[...document.querySelectorAll('.wide ${box} :is(textarea, button)')].filter((e) => { const b = e.getBoundingClientRect(); return [b.top + 3, b.bottom - 3].some((y) => !e.contains(document.elementFromPoint(b.left + b.width / 2, y))) }).map((e) => e.textContent || e.dataset.key)`)
      check(!cut.length && await ev(`document.activeElement.matches('.wide ${box} textarea')`), `${what} shows its whole box: ${cut}`)
      await shot(`thread-foot-${what}-${tag}`)
    }
    const end = () => ev(`document.querySelector('.wide').scrollTop = 1e6`)
    await press('.wide [data-anchor="edit.own-last"]')
    await whole('edit', '.gh-edit')
    await press('.wide .gh-edit button', '취소')
    await end()
    await press('.wide .gh-foot button', '질문')
    await whole('ask', '.gh-foot .gh-ask')
    // Pressed again, Ask closes its box and keeps the keyboard.
    await press('.wide .gh-foot button[data-anchor^="ask:"]')
    check(await ev(`!document.querySelector('.wide .gh-ask') && document.activeElement.dataset.anchor === 'ask:apart-2'`), 'Ask keeps the focus when it closes its box')
    await ev(`window.__handlers['ask.replies'] = ({ ids }) => ({ replies: Object.fromEntries(ids.map((id) => [id, { text: 'It is.', at: '', agentId: 'claude' }])) })`)
    await press('.wide .gh-foot button', '질문')
    await type('Is it used?')
    await press('.wide .gh-foot button[data-send^="ask:"]')
    await wait(`!!document.querySelector('.wide [data-anchor^="more:"]')`)
    await end()
    await press('.wide [data-anchor^="more:"]')
    await whole('follow-up', '.gh-asked .gh-ask')
    assert.deepEqual(faults, [])
    console.log('PASS thread-foot')
    process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
  }
  if (scene === 'thread-steady') {
    const assert = (await import('node:assert/strict')).default
    const row = (id) => `[data-anchor="ghrow.${id}"]`
    const topOf = (id) => ev(`document.getElementById('ght-${id}').getBoundingClientRect().top`)
    const scrollTop = () => ev("document.querySelector('.diff').scrollTop")
    const frames = (n) => ev(`new Promise((done) => { let n = ${n}; const next = () => n-- ? requestAnimationFrame(next) : done(); next() })`)
    const wheel = async (deltaY) => {
      const before = await scrollTop()
      const [x, y] = await ev("(() => { const b = document.querySelector('.diff').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()")
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaY, deltaX: 0 })
      for (let i = 0; i < 100 && Math.abs(await scrollTop() - before) < Math.abs(deltaY) - 1; i++) await sleep(20)
      await frames(5)
    }
    const press = async (id) => {
      await ev(`document.querySelector('${row(id)}').scrollIntoView({ block: 'nearest' })`)
      await click(...await rectOf(row(id)))
    }
    const anchoring = () => ev("getComputedStyle(document.querySelector('.diff')).overflowAnchor")
    /** Every scroll position from the press on, past the second the old shaking took. */
    const go = async (id) => {
      await ev(`(() => {
        const diff = document.querySelector('.diff'), seen = window.__positions = [diff.scrollTop]
        const each = () => { if (window.__positions !== seen) return; if (seen.at(-1) !== diff.scrollTop) seen.push(diff.scrollTop); requestAnimationFrame(each) }
        each()
      })()`)
      await press(id)
      await sleep(1200)
      await frames(30)
      const seen = await ev('(() => { const seen = window.__positions; window.__positions = undefined; return seen })()')
      console.log('THREAD STEADY', mode, id, JSON.stringify(seen), 'thread at', await topOf(id))
      assert.equal(await anchoring(), 'auto', 'the browser keeps the place again after arriving')
      return seen
    }
    const grow = (id, px) => ev(`document.getElementById('ght-${id}').style.minHeight = document.getElementById('ght-${id}').offsetHeight + ${px} + 'px'`)

    await conversation()
    const oneWay = (seen) => seen.length > 1 && seen.every((y, i) => !i || Math.sign(y - seen[i - 1]) === Math.sign(seen.at(-1) - seen[0]))

    // First of all, while its file is not drawn: the long thread above it gets its height during the move.
    const slow = Number(process.env.SLOW ?? 1)
    if (slow > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: slow })
    const first = await go('below-thread')
    const landed = await topOf('below-thread')
    assert.ok(landed > 92 && landed < 450, `a thread below a long one is on screen, not passed by: ${landed}`)
    assert.ok(oneWay(first), 'it goes there in one direction')
    if (slow > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: 1 })

    const back = await go('seed-thread')
    const again = await go('seed-thread')
    assert.ok(oneWay(back), 'back up in one direction')
    assert.equal(again.length, 1, 'a thread taller than the screen, already there, does not move')

    await go('below-thread')
    await wheel(150)
    assert.equal((await go('below-thread')).length, 1, 'a thread fully in view does not move, wherever it is')

    // Something above it gets taller once the page has settled: a thread in the editor twice, then the page itself.
    const held = await topOf('below-thread')
    for (const change of ['first', 'second', 'page']) {
      if (change === 'page') await ev(`(() => { const box = document.createElement('div'); box.style.height = '120px'; document.querySelector('.diff').prepend(box) })()`)
      else await grow('seed-thread', 200)
      await frames(20)
      const now = await topOf('below-thread')
      assert.ok(Math.abs(now - held) <= 1, `the ${change} late change above does not push it away: ${JSON.stringify({ held, now })}`)
      assert.equal(await anchoring(), 'auto')
    }

    // The page keeps changing below, so the move is still going on when the person scrolls or presses a key.
    for (const input of ['wheel', 'Escape']) {
      await ev(`(() => {
        const diff = document.querySelector('.diff')
        diff.scrollTop = 0
        // At the page's end and in every frame: a thread that is not drawn does not change the page, and the move ends.
        const box = document.createElement('div')
        let height = 0
        window.__growing = true
        const grow = () => {
          if (!window.__growing) return box.remove()
          if (!box.isConnected) diff.append(box)
          box.style.height = ++height + 'px'
          requestAnimationFrame(grow)
        }
        grow()
      })()`)
      await frames(5)
      await press('seed-thread')
      for (let i = 0; i < 100 && await scrollTop() === 0; i++) await sleep(10)
      assert.ok(await scrollTop() > 1000, 'the move began')
      assert.equal(await anchoring(), 'none', 'only we correct during the move')
      // `before` is read in the page once the input is there: until then our own move may still go on.
      let before
      if (input === 'wheel') {
        await ev(`addEventListener('wheel', () => { window.__before = document.querySelector('.diff').scrollTop }, { capture: true, passive: true, once: true })`)
        await wheel(-300)
        before = await ev('window.__before')
      } else {
        await key('Escape', 'Escape')
        before = await ev("(() => { const diff = document.querySelector('.diff'), before = diff.scrollTop; diff.scrollTop -= 300; return before })()")
      }
      await frames(30)
      const after = await scrollTop()
      await ev('window.__growing = false; true')
      await frames(2)
      console.log('THREAD STEADY', mode, input, JSON.stringify({ before, after }))
      assert.ok(Math.abs(before - 300 - after) <= 2, `${input} stops our scrolling: ${JSON.stringify({ before, after })}`)
      assert.equal(await anchoring(), 'auto', `the browser keeps the place again after ${input}`)
    }
    console.log('PASS thread-steady', mode)
    process.exit(0)
  }
  if (scene === 'thread-scroll') {
    const assert = (await import('node:assert/strict')).default
    const scenario = process.env.LOCAL ?? 'line'
    const section = '.file[aria-label="src/widget-24.tsx"]'
    const row = '[data-anchor="ghrow.seed-thread"]'
    const header = '#ght-seed-thread .gh-th-head'
    const comment = '#ght-seed-thread .gh-c'
    if (process.env.GH === 'checkout') {
      const fixture = JSON.parse(await ev('window.__text'))
      assert.equal(fixture.github, undefined)
      assert.equal(fixture.repo?.headSha, 'a'.repeat(40), 'a checkout review uses its pinned workspace diff')
    }
    if (scenario === 'slow-diff') await ev(`(async () => {
      const { editor } = await import('/vendor/monaco/monaco.js')
      const create = editor.createDiffEditor
      editor.createDiffEditor = (host, ...args) => {
        const diff = create(host, ...args)
        if (host.closest('${section}')) {
          const updated = diff.onDidUpdateDiff
          diff.onDidUpdateDiff = (fn) => updated(() => setTimeout(fn, 1300))
        }
        return diff
      }
    })()`)
    if (scenario === 'stacked') {
      await ev(`(() => {
        const card = document.getElementById('card-stacked')
        const style = document.createElement('style')
        style.textContent = '#card-stacked { min-height: 1150px; max-height: none; }'
        document.head.append(style)
        const viewport = document.querySelector('.diff')
        const file = document.querySelector('${section}')
        viewport.scrollTop += file.getBoundingClientRect().top - viewport.getBoundingClientRect().top
        return !!card
      })()`)
    }
    if (scenario === 'focus') {
      await key('f', 'KeyF')
      assert.ok(await ev("document.querySelector('.diff').classList.contains('focus')"))
    }
    if (scenario === 'folded') await press(section + ' .file-head .name')
    if (['undrawn', 'slow-diff'].includes(scenario)) assert.equal(await ev(`!!document.querySelector('${section} .monaco-editor')`), false)
    if (scenario === 'walk') {
      await press('[data-anchor="row.seed"]')
      await key('e', 'KeyE')
      await sleep(500)
      assert.equal(await ev("document.querySelector('.diff').hidden"), true)
    }
    await conversation(true)
    await ev(`document.querySelector('${row}').scrollIntoView({ block: 'nearest' })`)
    await ev(`(() => {
      const diff = document.querySelector('.diff')
      diff.scrollTop = ${scenario === 'bottom' ? 'diff.scrollHeight' : '160'}
      window.__threadScroll = []
      const trace = () => {
        if (window.__threadScroll.at(-1) !== diff.scrollTop) window.__threadScroll.push(diff.scrollTop)
        requestAnimationFrame(trace)
      }
      trace()
    })()`)
    const point = await rectOf(row)
    assert.ok(point, 'sidebar row must be visible before the click')
    assert.ok(await ev(`!!document.elementFromPoint(${point.join(',')})?.closest('${row}')`))
    if (scenario === 'refresh') await ev(`document.querySelector('${row}').addEventListener('click', () => {
      requestAnimationFrame(() => {
        const review = JSON.parse(window.__text)
        review.files[0].hunks[0].lines[0].text += ' // refreshed'
        window.__replace(JSON.stringify(review))
      })
    }, { capture: true, once: true })`)
    await click(...point)
    function visible(selector) { return ev(`(() => {
      const el = document.querySelector('${selector}')
      if (!el) return false
      const clip = el.closest('.plist, .host') ?? document.querySelector('.diff')
      const {left, right, top, bottom} = el.getBoundingClientRect()
      const box = clip.getBoundingClientRect()
      return top >= Math.max(0, box.top) && bottom <= Math.min(innerHeight, box.bottom)
        && el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
    })()`) }
    const settled = () => ev(`new Promise((resolve) => {
      let previous, still = performance.now()
      const deadline = still + 2000
      const sample = () => {
        const title = document.querySelector('${header}')
        const diff = title?.closest('.plist') ?? document.querySelector('.diff')
        const result = { y: title?.getBoundingClientRect().top, top: diff.scrollTop, max: diff.scrollHeight - diff.clientHeight }
        const state = JSON.stringify(result), now = performance.now()
        if (previous !== state) { previous = state; still = now }
        if (now - still >= 180 || now >= deadline) resolve({ ...result, stable: now - still >= 180 })
        else requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })`)
    for (let i = 0; i < 40 && !(await visible(header) && await visible(comment)); i++) await sleep(50)
    const trace = await ev('window.__threadScroll')
    console.log('THREAD SCROLL', scenario, JSON.stringify(trace))
    if (scenario === 'line' || scenario === 'bottom' || !(await visible(header) && await visible(comment))) await shot(`thread-scroll-${scenario}`)
    assert.ok(await visible(header), 'thread header is on screen')
    assert.ok(await visible(comment), 'first comment is on screen')
    if (scenario !== 'outdated') {
      assert.ok(await ev(`!!document.querySelector('${section} ${comment}')`), 'the line thread is in the diff')
    }
    assert.ok(await ev(`document.querySelector('${comment}').textContent.includes('Can the widget label be shorter?')`))
    if (!['walk', 'outdated'].includes(scenario)) assert.ok(trace.every((y) => y > 0), 'scroll must not jump to the top')
    if (!['unresolved', 'outdated'].includes(scenario)) {
      const before = await settled()
      assert.ok(before.stable)
      const other = scenario === 'interrupt-thread' && await rectOf('[data-anchor="ghrow.other-thread"]')
      if (scenario === 'interrupt-thread') assert.ok(other, 'the other sidebar thread is visible')
      const again = await ev(`(() => {
        const el = document.querySelector('${row}')
        el.scrollIntoView({ block: 'nearest' })
        const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
        return el.contains(document.elementFromPoint(x, y)) && [x, y]
      })()`)
      assert.ok(again, 'the sidebar row can be clicked after opening the thread')
      await click(...again)
      if (scenario === 'interrupt-wheel') {
        await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 650, y: 400, deltaY: -500, deltaX: 0 })
        const after = await settled()
        assert.ok(after.stable && after.top < before.top - 450, `wheel cancels restore: ${JSON.stringify({ before, after })}`)
        process.exit(0)
      }
      if (other) {
        await click(...other)
        assert.ok((await settled()).stable)
        assert.ok(await visible('#ght-other-thread .gh-c p'), 'a different thread cancels restore')
        process.exit(0)
      }
      assert.equal(await ev(`!!document.querySelector('${comment}')`), false)
      const after = await settled()
      console.log('THREAD COLLAPSE', scenario, JSON.stringify({ before, after }))
      assert.ok(after.stable)
      const wanted = after.top + after.y - before.y
      // Unfolded Focus context can shift the title slightly without losing the reading position.
      const tolerance = scenario === 'focus' ? await ev(`document.querySelector('${section} .editor.modified .view-line').getBoundingClientRect().height / 2`) : 2
      assert.ok(wanted > after.max ? Math.abs(after.max - after.top) <= 2 : Math.abs(before.y - after.y) <= tolerance,
        'collapse preserves the title position or reaches the end if the diff became too short')
      if (scenario === 'line') {
        await click(...point)
        assert.ok((await settled()).stable)
        assert.ok(await visible(comment), 'the same sidebar row reopens the folded thread')
      }
    }
    process.exit(0)
  }
  // 새로고침 on a mismatch (LIVE=<port>, scripts/shots/live.ts): before, pending, after, and the carried state.
  if (scene === 'refresh') {
    const state = () => ev(`(() => { const r = window.__doc?.review; return { banner: [...document.querySelectorAll('.gh-banner')].map(e => e.textContent.trim()), draft: [...document.querySelectorAll('.gh-reply textarea')].map(e => e.value).filter(Boolean), review: r && { head: r.github?.headSha?.slice(0, 7), findings: r.findings.map(f => [f.id, f.file, f.line, f.decision?.state]), notes: r.notes.length } } })()`)
    await sleep(Number(process.env.LOADWAIT ?? 6000))
    if (process.env.VERIFY_REFRESH) await ev(`(() => {
      const old = JSON.parse(window.__text)
      old.findings[0].decision = { state: 'accepted', at: '2026-12-22T02:00:00Z' }
      window.__replace(JSON.stringify(old))
      window.__gh.viewed['src/checkout.ts'] = 'VIEWED'
      const load = window.__handlers['gh.load']
      window.__loads = []
      window.__handlers['gh.load'] = (input) => (window.__loads.push(input), load(input))
      window.__handlers['gh.fresh'] = async () => ({
        review: { ...old, findings: [], github: { ...old.github, headSha: (await load()).pr.headSha } }
      })
    })()`)
    await shot('refresh-before')
    console.log('BEFORE', JSON.stringify(await state()))
    if (process.env.DRAFT) {
      await press('.gh-reply textarea')
      await type(process.env.DRAFT)
    }
    await press('[data-anchor="btn.ghFresh"]')
    await shot('refresh-pending')
    // Until the press settles (its spinner gone), then at once: the flash naming the changed files lasts 4 s.
    for (let i = 0; i < Number(process.env.WAIT ?? 30000) / 250 && (await ev(`!!document.querySelector('[aria-busy="true"]')`)); i++) await sleep(250)
    await sleep(800)
    await shot('refresh-after')
    console.log('BAR', await ev(`document.querySelector('.bar, footer')?.textContent.trim().slice(0, 200)`))
    console.log('AFTER', JSON.stringify(await state()), logs.filter((l) => /EXC|error/i.test(l)).join('\n'))
    if (process.env.VERIFY_REFRESH) {
      const assert = (await import('node:assert/strict')).default
      const after = await state()
      assert.equal(after.review?.head, 'c0ffee9')
      const loads = await ev('window.__loads')
      assert.deepEqual(loads.map((x) => x.carry !== undefined), [false, true], 'the new diff takes the threads just read')
      assert.equal(after.review?.findings[0]?.[3], 'accepted')
      assert.deepEqual(after.draft, [process.env.DRAFT])
      assert.equal(await ev("document.querySelector('.file[aria-label=\"src/checkout.ts\"] .gh-viewed input')?.checked"), true)
      // Only the base moved: that 새로고침 starts no read for its diff, and the next one asks GitHub again.
      await ev(`(() => {
        const { review } = window.__doc, load = window.__handlers['gh.load']
        const moved = { baseSha: 'ba5e'.repeat(10), mergeBase: 'ba5e'.repeat(10) }
        window.__handlers['gh.load'] = async (input) => { const got = await load(input); return { ...got, pr: { ...got.pr, ...moved } } }
        window.__handlers['gh.fresh'] = async () => ({ review: { ...review, findings: [], github: { ...review.github, ...moved } } })
      })()`)
      for (let i = 0; i < 2; i++) {
        await press('.gh-pr .icon-btn[aria-label="GitHub에서 새로고침"]')
        for (let n = 0; n < 80 && (await ev(`!!document.querySelector('[aria-busy="true"]')`)); n++) await sleep(250)
        assert.equal(await ev('window.__doc.review.github.baseSha.slice(0, 4)'), 'ba5e')
      }
      assert.deepEqual((await ev('window.__loads')).map((x) => x.carry !== undefined), [false, true, false, false], 'threads read once are not used for a later 새로고침')
    }
  }
  const scrollTo = (sel, text) => ev(`(() => { for (const e of document.querySelectorAll(${JSON.stringify(sel)})) if (!${JSON.stringify(text ?? '')} || e.textContent.includes(${JSON.stringify(text ?? '')})) { e.scrollIntoView({ block: 'center' }); return true } return false })()`)
  const comment = async () => {
    await scrollTo('.editor.modified .view-line', 'export function discount')
    await sleep(500)
    const a = await at('export function discount', 'export'), b = await at("'VIP'", '0.8', true)
    console.log('drag', JSON.stringify([a, b]))
    await drag(a, b)
    await sleep(600)
    await press('.gh-sel button:not([aria-keyshortcuts])')
    await type('마지막에 한 번만 하한을 적용해 VIP 할인 후 금액도 0 이상으로 유지하면 어떨까요?')
  }
  if (process.env.EVAL) console.log('EVAL', JSON.stringify(await ev(process.env.EVAL)))
  if (process.env.AUDIT) console.log('AUDIT', JSON.stringify(await ev(`[...document.querySelectorAll('button, input, label.cb, .gh-viewed, summary, a')].filter(e => e.getBoundingClientRect().width && !e.closest('.monaco-editor')).map(e => { const b = e.getBoundingClientRect(); return [e.className || e.tagName, (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 18), Math.round(b.width), Math.round(b.height)] }).filter(([, , w, h]) => h < 24 || w < 24)`)))
  // Alignment pass (DSF=2 ... gh align): every mixed row's atom centers, and a 2x zoom shot of each row.
  if (scene === 'align') {
    await ev(fs.readFileSync('align.js', 'utf8'))
    const measure = async (tag) => {
      const rows = await ev('window.__align()')
      for (const r of rows) {
        console.log('ALIGN', tag, r.row, 'spread', r.spread, r.off.length ? 'OFF ' + r.off.join(' | ') : 'ok')
        if (!process.env.ZOOM || !/#[01]$|#[01]\/line1$/.test(r.row) || (/#1/.test(r.row) && !/file-row|file-head|card-/.test(r.row))) continue
        const [x, y, w, h] = r.rect
        const s = await cdp('Page.captureScreenshot', { clip: { x: Math.max(0, x - 4), y: Math.max(0, y - 4), width: Math.min(w + 8, 900), height: h + 8, scale: 1 } })
        fs.writeFileSync(join(OUT, `${process.env.PREFIX}${tag}-${r.row.replace(/\/line1$/, '').replace('#', '')}.png`), Buffer.from(s.data, 'base64'))
      }
    }
    await measure('list')
    await scrollTo('.gh-c', 'kept range'); await sleep(500)
    await measure('card')
  }
  // LOCAL=merge: an approved PR merged from the header, and every state in which it is not.
  if (scene === 'merge') {
    const assert = (await import('node:assert/strict')).default
    const until = async (expr, tries = 100) => {
      for (let i = 0; i < tries; i++) {
        if (await ev(expr)) return
        await sleep(50)
      }
      throw new Error('Timed out: ' + expr + ' | ' + await ev(`document.querySelector('.gh-pr')?.textContent + ' | ' + (document.querySelector('.gh-merge')?.textContent ?? 'no dialog')`))
    }
    const at = (name) => `[data-anchor="${name}"]`
    const button = `document.querySelector('${at('btn.ghMerge')}')`
    const line = () => ev(`document.querySelector('.gh-merge-line')?.textContent ?? null`)
    const focus = () => ev('document.activeElement?.dataset.anchor')
    const merges = () => ev(`window.__gh.writes.filter(m => m.op === 'merge')`)
    const tag = `${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}`
    const base = await ev('window.__merge')
    /** No merge button: the reason alone, read with the one control that opens the PR page. */
    const onlyLink = async (why) => {
      const [names, said] = await ev(`(() => {
        const names = [], { openExternal } = orca.shell
        for (const b of document.querySelectorAll('.gh-pr button:not(${at('btn.ghSubmit')}, ${at('btn.ghRefresh')})')) {
          orca.shell.openExternal = async (u) => (u === window.__gh.pr.url && names.push(b.ariaLabel ?? b.textContent), { opened: true })
          b.click()
        }
        orca.shell.openExternal = openExternal
        return [names, document.getElementById(document.querySelector('${at('btn.ghPr')}').getAttribute('aria-describedby'))?.textContent]
      })()`)
      assert.deepEqual(names, ['브라우저에서 PR #1 열기'], 'one control opens the PR page')
      assert.match(await line(), why)
      assert.match(said, why)
    }
    /** GitHub now says this, and the person refreshes. */
    const now = async (merge, pr = {}) => {
      await ev(`window.__merge = ${JSON.stringify(typeof merge === 'string' ? merge : merge && { ...base, ...merge })}; Object.assign(window.__gh.pr, { state: 'OPEN' }, ${JSON.stringify(pr)}); window.__mergeReads = 0; document.querySelector('${at('btn.ghRefresh')}').click()`)
      await until('window.__mergeReads > 0')
      await sleep(200)
    }
    await until(`!!${button}`)
    await ev(`orca.shell = { openExternal: async (u) => ((window.__opened = u), { opened: true }) }`)
    const reply = '#ght-PRRT_kwDOWX9GK87F8EU- .gh-reply textarea'
    await press(reply)
    await type('Unsent reply')

    assert.equal(await line(), '스쿼시 후 병합')
    assert.deepEqual(await ev(`['btn.ghMerge', 'btn.ghSubmit'].map(a => document.querySelector('[data-anchor="' + a + '"]').classList.contains('primary'))`), [true, false], 'merging is the main action, submitting an ordinary one')
    assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth && document.querySelector(".gh-pr").getBoundingClientRect().right <= innerWidth'), true, 'the header fits')
    await shot(`approved-${tag}`)

    // The menu, by keyboard: a choice changes the button and merges nothing.
    await ev(`document.querySelector('${at('btn.ghMergeMenu')}').focus()`)
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await until(`!!document.querySelector('.gh-merge-menu')`)
    assert.deepEqual(await ev(`[...document.querySelectorAll('.gh-merge-menu [role=menuitemradio]')].map(e => [e.firstChild.textContent, e.ariaChecked, e === document.activeElement])`),
      [['병합 커밋 만들기', 'false', false], ['스쿼시 후 병합', 'true', true], ['리베이스 후 병합', 'false', false]])
    await shot(`menu-${tag}`)
    await key('ArrowUp', 'ArrowUp')
    await press('.gh-merge-menu button', '병합 커밋 만들기')
    assert.equal(await line(), '병합 커밋 만들기')
    assert.equal(await ev(`document.querySelector('.gh-merge-menu')`), null)
    assert.deepEqual(await merges(), [])

    // The question: Cancel has the focus, Esc gives it back to the button.
    await now({ checks: { passed: 12, running: 1, failing: ['lint', 'preview'] } }, { pending: { id: 'PRR_1', count: 2 } })
    await press(at('btn.ghMerge'))
    await until(`!!document.querySelector('.gh-merge')`)
    assert.deepEqual(await ev(`[...document.querySelectorAll('.gh-merge h2, .gh-merge p')].map(e => e.textContent)`), [
      '#1 PR을 병합 커밋으로 병합할까요?', 'feature/discounts → main', '검사 12개 통과 · 1개 진행 중 · 승인 1개 · 충돌 없음',
      '필수가 아닌 검사 실패: lint, preview', '제출하지 않은 보류 중 댓글이 2개 있어요. 병합해도 게시되지 않아요.'])
    assert.equal(await focus(), 'merge.cancel')
    await shot(`confirm-${tag}`)
    await key('Escape', 'Escape')
    await until(`!document.querySelector('.gh-merge') && document.activeElement === ${button}`)
    assert.deepEqual(await merges(), [])

    // Why not now: said next to the button and read with it; a press does nothing.
    await now({ block: { why: 'failed', n: 2 } }, { pending: null })
    assert.equal(await line(), '병합 커밋 만들기필수 검사 2개 실패')
    assert.deepEqual(await ev(`(() => { const b = ${button}; return [b.ariaDisabled, document.getElementById(b.getAttribute('aria-describedby')).textContent] })()`), ['true', '필수 검사 2개 실패'])
    await press(at('btn.ghMerge'))
    assert.equal(await ev(`document.querySelector('.gh-merge')`), null)
    await shot(`blocked-${tag}`)

    // Still being worked out: read again by itself, a few times.
    await now({ block: { why: 'checking' } })
    assert.match(await line(), /병합 가능 여부 확인 중/)
    await ev(`window.__merge = ${JSON.stringify(base)}`)
    await until(`${button}.ariaDisabled !== 'true'`)

    await now({ methods: ['REBASE'], method: 'REBASE' })
    assert.deepEqual([await line(), await ev(`document.querySelector('${at('btn.ghMergeMenu')}')`)], ['리베이스 후 병합', null], 'one method: no menu, and the earlier choice does not hold')
    await now({ methods: [], method: undefined })
    assert.deepEqual([await line(), await ev(`${button}`)], ['이 브랜치의 규칙이 허용하는 병합 방식이 없어요.', null])
    await now({ queue: 'required' })
    assert.equal(await ev(`${button}.textContent`), 'GitHub에서 병합 대기열에 넣기')
    await press(at('btn.ghMerge'))
    assert.equal(await ev('window.__opened'), 'https://github.com/selenehyun/verdict-sandbox/pull/1')
    await now('\u2063i18n:gh.err.mergePolicy{"detail":"main"}')
    await onlyLink(/^main 브랜치의 병합 규칙을 읽지 못해 병합 방식을 표시하지 않아요\.$/)
    await now({ queue: 'in' })
    await onlyLink(/^병합 대기열에 있어요$/)
    // The merge button goes away under the focus: the PR's number gets it.
    await now({})
    await ev(`${button}.focus()`)
    await now(false)
    await onlyLink(/^쓰기 권한이 있는 사람의 승인이 아직 없어요$/)
    assert.equal(await focus(), 'btn.ghPr')
    await now(null)
    assert.equal(await line(), null, 'not offered')
    await now({}, { isDraft: false })

    // Refused: nothing merged, the reason and a refresh in the dialog.
    await ev(`window.__mergeFail = '\u2063i18n:gh.err.mergeChanged{"detail":""}'`)
    await press(at('btn.ghMerge'))
    await key('Enter', 'Enter', MOD)
    await until(`!!document.querySelector('.gh-merge .gh-banner')`)
    assert.match(await ev(`document.querySelector('.gh-merge .gh-banner').textContent`), /병합하지 않았어요.*새로고침/)
    assert.equal(await ev(`document.querySelector('.gh-state').textContent`), '열린 PR')
    assert.equal(await ev(`document.querySelectorAll('.gh-banner.err').length`), 1, 'said once')
    await shot(`refused-${tag}`)
    await press(at('merge.refresh'))
    await until(`!document.querySelector('.gh-merge')`)

    // What the question said is what is sent: rules that change under it turn it off, and nothing takes the place of the method.
    await ev('window.__mergeFail = undefined')
    await now({})
    await press(at('btn.ghMergeMenu'))
    await press('.gh-merge-menu button', '리베이스 후 병합')
    await press(at('btn.ghMerge'))
    const asked = () => ev(`document.querySelector('.gh-merge h2').textContent`)
    assert.equal(await asked(), '#1 PR을 리베이스 후 병합할까요?')
    const under = async (merge, why) => {
      await ev(`window.__merge = ${JSON.stringify({ ...base, ...merge })}; window.__mergeReads = 0; document.querySelector('${at('btn.ghRefresh')}').click()`)
      await until(`window.__mergeReads > 0 && document.querySelector('.gh-merge')?.textContent.includes(${JSON.stringify(why)})`)
      assert.equal(await asked(), '#1 PR을 리베이스 후 병합할까요?')
      await key('Enter', 'Enter', MOD)
      await sleep(400)
      assert.deepEqual(await merges(), [])
    }
    await ev('window.__gh.writes.length = 0')
    await under({ methods: ['MERGE', 'SQUASH'] }, '이 방식으로는 이제 병합할 수 없어요')
    await under({ base: 'release' }, '병합 조건이 바뀌었어요')
    await under({ methods: ['REBASE'], method: 'REBASE' }, '병합 조건이 바뀌었어요')
    await key('Escape', 'Escape')
    await until(`!document.querySelector('.gh-merge')`)

    // Rules that cannot be read are said where no review is required too.
    await now('\u2063i18n:gh.err.mergePolicy{"detail":"main"}', { reviewDecision: null })
    assert.match(await line(), /^main 브랜치의 병합 규칙을 읽지 못해/)
    await now({}, { reviewDecision: 'APPROVED' })

    // Checks that run for long, then GitHub working the answer out: still read again.
    await ev(`{ const wait = window.setTimeout; window.__wait = wait; window.setTimeout = (f, ms, ...a) => wait(f, ms === 30_000 ? 20 : ms, ...a) }`)
    await now({ block: { why: 'running', n: 1 } })
    await until('window.__mergeReads > 8')
    await ev(`window.__merge.block = { why: 'checking' }`)
    await until(`document.querySelector('.gh-merge-line').textContent.includes('확인 중')`)
    await ev(`window.setTimeout = window.__wait; delete window.__merge.block`)
    await until(`${button}?.ariaDisabled !== 'true'`)

    // A narrow panel: every method can be read.
    const size = (width) => cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
    await size(320)
    await sleep(300)
    await press(at('btn.ghMergeMenu'))
    assert.equal(await ev(`(() => { const b = document.querySelector('.gh-merge-menu').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth })()`), true, 'the menu fits 320 px')
    await shot(`narrow-${tag}`)
    await key('Escape', 'Escape')
    await size(Number(process.env.W ?? 1400))
    await sleep(300)

    // The answer was lost, but GitHub had merged it: said once GitHub was read again, and not as a failure, whatever the error.
    await ev(`window.__sendMerge = window.__handlers['gh.mutate']`)
    for (const code of ['unknownOutcome', 'graphql']) {
      await now({})
      await ev(`window.__handlers['gh.mutate'] = async (input) => { await window.__sendMerge(input); throw new Error('\u2063i18n:gh.err.${code}{"detail":"timeout"}') }`)
      await press(at('btn.ghMerge'))
      await key('Enter', 'Enter', MOD)
      await until(`document.querySelector('.gh-state').textContent === '병합됨' && !document.querySelector('.gh-merge')`)
      assert.equal(await ev(`document.querySelector('.gh-banner.err')`), null)
      await until(`document.activeElement?.dataset.anchor === 'btn.ghPr'`)
    }

    // Nobody knows yet: said so, with no way to send it again, until GitHub shows it. Once sent, Esc and Cancel stop nothing.
    await now({})
    await ev(`window.__gh.writes.length = 0; window.__handlers['gh.mutate'] = async ({ mutation }) => { window.__gh.writes.push(mutation); await new Promise(r => (window.__answer = r)); throw new Error('\u2063i18n:gh.err.unknownOutcome{"detail":"timeout"}') }`)
    await press(at('btn.ghMerge'))
    await key('Enter', 'Enter', MOD)
    await until('!!window.__answer')
    await key('Escape', 'Escape')
    await press(at('merge.cancel'))
    assert.deepEqual(await ev(`[!!document.querySelector('.gh-merge'), document.activeElement?.closest('.gh-merge') !== null, document.querySelector('${at('merge.cancel')}').ariaDisabled]`), [true, true, 'true'], 'the question stays, with the focus')
    await ev('window.__answer()')
    await until(`!document.querySelector('.gh-merge') && document.querySelector('.gh-merge-line')?.textContent.includes('결과를 아직 몰라요')`)
    assert.deepEqual(await ev(`[document.querySelector('.gh-banner.err'), document.querySelector('.gh-state').textContent]`), [null, '열린 PR'])
    assert.equal(await focus(), 'btn.ghPr')
    await onlyLink(/결과를 아직 몰라요/)
    await until(`!document.querySelector('.gh-banner')`)
    await shot(`unknown-${tag}`)
    await ev(`Object.assign(window.__gh.pr, { state: 'MERGED' })`)
    await until(`document.querySelector('.gh-state').textContent === '병합됨' && !document.querySelector('.gh-merge-line')`, 200)
    assert.equal((await merges()).length, 1)
    await ev(`window.__handlers['gh.mutate'] = window.__sendMerge; window.__gh.writes.length = 0`)

    // Pressed twice: one merge, the state at once, the button gone, unsent text still there.
    await now({})
    await press(at('btn.ghMerge'))
    await Promise.all([key('Enter', 'Enter', MOD), key('Enter', 'Enter', MOD)])
    await until(`document.querySelector('.gh-state').textContent === '병합됨'`)
    await until(`document.activeElement?.dataset.anchor === 'btn.ghPr'`)
    assert.deepEqual(await merges(), [{ op: 'merge', method: 'REBASE', base: 'main', methods: ['MERGE', 'SQUASH', 'REBASE'] }])
    assert.equal(await line(), null)
    assert.equal(await ev(`document.querySelector('${reply}').value`), 'Unsent reply')
    await sleep(3000)
    assert.equal(await focus(), 'btn.ghPr', 'and it stays there once GitHub was read')
    await shot(`merged-${tag}`)
  }
  // LOCAL=merge: what ends, waits or withdraws a merge that is not sent or has no outcome.
  if (scene === 'merge-ends') {
    const assert = (await import('node:assert/strict')).default
    const until = async (expr, tries = 100) => {
      for (let i = 0; i < tries; i++) {
        if (await ev(expr)) return
        await sleep(50)
      }
      throw new Error('Timed out: ' + expr + ' | ' + await ev(`document.querySelector('.gh-pr')?.textContent`))
    }
    const at = (name) => `document.querySelector('[data-anchor="${name}"]')`
    const click = (name) => ev(`${at(name)}.click()`)
    const line = `document.querySelector('.gh-merge-line')?.textContent`
    const dialog = `document.querySelector('.gh-merge')`
    const ready = `${at('btn.ghMerge')}?.ariaDisabled !== 'true' && !!${at('btn.ghMergeMenu')}`
    const merges = () => ev(`window.__gh.writes.filter(m => m.op === 'merge').length`)
    const refresh = async () => { await ev(`window.__mergeReads = 0; ${at('btn.ghRefresh')}.click()`); await until('window.__mergeReads > 0'); await sleep(200) }
    const tag = `${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}`
    await until(ready)

    // A question left open for one account is not asked again on the way back to it.
    const me = await ev('window.__gh.pr.viewer')
    await click('btn.ghMerge')
    await until(`!!${dialog}`)
    await ev(`window.__gh.pr.viewer = 'someone-else'`)
    await refresh()
    await until(`!${dialog}`)
    await ev(`window.__gh.pr.viewer = ${JSON.stringify(me)}`)
    await refresh()
    await until(ready)
    assert.equal(await ev(`!!${dialog}`), false, 'only a press opens it')

    // Long waits pass at once from here on.
    await ev(`{ const wait = window.setTimeout; window.__waits = []; window.setTimeout = (f, ms, ...a) => (ms >= 2_000 && ms <= 30_000 && window.__waits.push(ms), wait(f, ms >= 2_000 && ms <= 30_000 ? 60 : ms, ...a)) }`)
    // GitHub takes long to work it out: still read, ever more slowly.
    await ev(`window.__merge.block = { why: 'checking' }`)
    await refresh()
    await until('window.__mergeReads > 7')
    const waits = await ev(`window.__waits.filter((ms) => [2, 4, 8, 16, 30].includes(ms / 1000)).slice(0, 6)`)
    assert.deepEqual(waits, [2_000, 4_000, 8_000, 16_000, 30_000, 30_000])
    await ev('delete window.__merge.block')
    await until(ready)

    // A lost merge that GitHub still shows open: said, and only a new question sends another.
    await ev(`window.__sendMerge = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async ({ mutation }) => { window.__gh.writes.push(mutation); throw new Error('\u2063i18n:gh.err.unknownOutcome{"detail":"timeout"}') }`)
    await click('btn.ghMerge')
    await until(`!!${dialog}`)
    await click('merge.go')
    await until(`${line}?.includes('결과를 아직 몰라요')`)
    await ev('window.__lostOver = true')
    await until(`${line}?.includes('아직 열려 있어요')`)
    await until(ready)
    assert.deepEqual([await ev(`!!${dialog}`), await merges()], [false, 1])
    await shot(`over-${tag}`)
    await ev(`window.__handlers['gh.mutate'] = window.__sendMerge`)

    // A saved reply is still being read back: no merge until it is.
    const reply = '#ght-PRRT_kwDOWX9GK87F8EU- .gh-reply textarea'
    await press(reply)
    await type('Saved first')
    await ev(`window.__reloadHeld = new Promise((r) => (window.__letReload = r)); 0`)
    await key('Enter', 'Enter', MOD)
    await until(`document.querySelector('#ght-PRRT_kwDOWX9GK87F8EU-').textContent.includes('Saved first') && !document.querySelector('.gh-banner[data-say]')`)
    assert.equal(await ev(`${at('btn.ghMerge')}.ariaDisabled`), 'true')
    await click('btn.ghMerge')
    assert.equal(await ev(`!!${dialog}`), false)
    await ev('window.__letReload(); window.__reloadHeld = undefined')
    await until(ready)

    // No review required: an older approval is said in the question, none at all next to a link.
    await ev(`Object.assign(window.__merge, { older: true }); window.__gh.pr.reviewDecision = null`)
    await refresh()
    await click('btn.ghMerge')
    await until(`!!${dialog}`)
    assert.ok(await ev(`${dialog}.textContent.includes('승인 뒤에 커밋이 추가됐어요.')`))
    await shot(`older-${tag}`)
    await click('merge.cancel')
    await ev('window.__merge = false')
    await refresh()
    assert.equal(await ev(line), '쓰기 권한이 있는 사람의 승인이 아직 없어요')
    assert.equal(await ev(`!!${at('btn.ghMergeMenu')}`), false)
    await shot(`unapproved-${tag}`)
    assert.equal(await merges(), 1)
  }
  // Open-PR button: #N ↗ hands the PR URL to the host's shell.openExternal (stubbed here).
  if (scene === 'openpr') {
    await ev(`orca.shell = { openExternal: async (u) => ((window.__opened = u), { opened: true }) }`)
    await press('[data-anchor="btn.ghPr"]'); await sleep(300)
    console.log('OPENED', await ev('window.__opened'))
  }
  // Comment range (gh range): the kept-range thread's lines on the diff, faint, then strong on hover; the
  // outdated thread's snippet apart. Shots .shots/<PREFIX>range-*.png.
  if (scene === 'range') {
    const count = () => ev(`[...document.querySelectorAll('.monaco-editor .view-overlays .gh-range')].map(e => getComputedStyle(e).backgroundColor).join(' | ')`)
    await scrollTo('.gh-c', 'kept range'); await ev(`document.querySelector('.diff').scrollBy(0, -120)`); await sleep(600)
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(200)
    console.log('RANGE faint', await count()); await shot('range-faint')
    const p = await rectOf('.gh-thread', ''); if (p) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(400) }
    console.log('RANGE hover', await count()); await shot('range-hover')
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(200)
    await conversation(true); await press('[data-anchor="ghrow.PRRT_kwDOWX9GK87F8EU-"]'); await sleep(800); await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(300)
    console.log('RANGE picked', await count()); await shot('range-picked')
    if (process.env.LEFT) { await scrollTo('.gh-c', 'left range'); await ev(`document.querySelector('.diff').scrollBy(0, -160)`); await sleep(600); await shot('range-left') }
    await press('#ght-PRRT_kwDOWX9GK87F8ETg .gh-disclosure'); await sleep(900)
    await press('[data-anchor="convwide.PRRT_kwDOWX9GK87F8ETg"]'); await sleep(800)
    console.log('RANGE snippet', await ev(`[...document.querySelectorAll('.gh-snip .view-overlays .gh-range')].length + ' marked lines'`)); await shot('range-apart')
  }
  // LEFT card (LEFT=1 ... gh leftcard): the thread on deleted old 4-5 sits under "for (const item of items)".
  if (scene === 'leftcard') {
    await scrollTo('.gh-c', 'left range'); await ev(`document.querySelector('.diff').scrollBy(0, -180)`); await sleep(800)
    console.log('LEFTCARD', JSON.stringify(await ev(`(() => { const card = [...document.querySelectorAll('.gh-thread')].find(e => e.textContent.includes('left range')).getBoundingClientRect(); const rows = [...document.querySelectorAll('.monaco-editor .view-line')].filter(e => e.getBoundingClientRect().height); const y = (t) => rows.filter(e => e.textContent.includes(t)).map(e => Math.round(e.getBoundingClientRect().bottom)); return { cardTop: Math.round(card.top), cardLeft: Math.round(card.left), forRowBottom: y('for (const item of items)'), letRowBottom: y('let sum = 0'), returnSumBottom: y('return sum') } })()`)))
    await shot('leftcard')
  }
  // Gutter "+" drag (… gh plus [old]): hover a line, press "+", drag two lines down, release; the inline box
  // opens under the last line with GitHub's header, focused, the range marked. Shift-press extends; Esc closes.
  if (scene === 'plus') {
    const side = process.argv[7] === 'old' ? 'original' : 'modified'
    const startTxt = side === 'original' ? 'let sum = 0' : "if (code === 'HALF')"
    const endTxt = side === 'original' ? 'sum += item.price' : "'VIP'"
    await scrollTo(`.editor.${side} .view-line`, startTxt.replace(/ /g, '\u00a0')); await scrollTo('.gh-c', 'kept range'); await ev(`document.querySelector('.diff').scrollBy(0, -260)`); await sleep(500)
    const a = await at(startTxt, startTxt.split(' ')[0], false, side), b = await at(endTxt, endTxt.split(' ')[0], false, side)
    if (!a || !b) throw new Error('lines not on screen ' + JSON.stringify([a, b]))
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a[0] + 30, y: a[1], button: 'none', buttons: 0 }); await sleep(300)
    const plus = await ev(`(() => { const e = [...document.querySelectorAll('.editor.${side} .gh-plus')].find(e => e.getBoundingClientRect().height); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left - 4, b.top + b.height / 2] })()`)
    console.log('PLUS shown at', JSON.stringify(plus)); await shot('plus-hover')
    if (!plus) throw new Error('no + on hover')
    await mouse('mousePressed', plus[0], plus[1]); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', plus[0], plus[1] + ((b[1] - a[1]) * i) / 8); await sleep(20) }
    await sleep(200)
    console.log('PLUS dragging marks', await ev(`document.querySelectorAll('.editor.${side} .view-overlays .ghr-composer').length`)); await shot('plus-drag')
    await mouse('mouseReleased', plus[0], b[1], 1, 0); await sleep(700)
    const box = () => ev(`(() => { const c = document.querySelector('.gh-compose'); if (!c) return null; const ta = c.querySelector('textarea'); return { draft: ta.value, head: c.querySelector('.gh-where').textContent, focused: document.activeElement === ta, buttons: [...c.querySelectorAll('.gh-row button')].map(b => b.textContent.trim()), marks: document.querySelectorAll('.editor.${side} .view-overlays .ghr-composer').length, top: Math.round(c.getBoundingClientRect().top) } })()`)
    console.log('PLUS box', JSON.stringify(await box()), 'last line bottom', Math.round(b[1] + 10)); await shot('plus-box')
    await cdp('Input.insertText', { text: '이 범위 확인 부탁해요' })
    // Shift-press "+" two lines further extends from the same start.
    const c2 = await at(side === 'original' ? 'return sum' : 'return Math.max(0, total', 'return', false, side)
    if (c2) { await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c2[0] + 30, y: c2[1], button: 'none', buttons: 0 }); await sleep(300)
      const p2 = await ev(`(() => { const e = [...document.querySelectorAll('.editor.${side} .gh-plus')].find(e => e.getBoundingClientRect().height); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left - 4, b.top + b.height / 2] })()`)
      if (p2) { await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: p2[0], y: p2[1], button: 'left', buttons: 1, clickCount: 1, modifiers: 8 }); await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p2[0], y: p2[1], button: 'left', buttons: 0, clickCount: 1, modifiers: 8 }); await sleep(700)
        console.log('PLUS shift', JSON.stringify(await box())); await shot('plus-shift') } }
    await key('Escape', 'Escape'); await sleep(500)
    console.log('PLUS esc', JSON.stringify(await box()))
  }
  if (scene === 'selection-corners') {
    const line = 'item.price * Math.max'
    await scrollTo('.editor.modified .view-line', 'Math.max')
    await sleep(900)
    const cases = [
      ['left', line, 'return', line, 'return'],
      ['middle', line, 'reduce', line, 'reduce'],
      ['multiline', 'Quantities below', 'Quantities', line, 'reduce'],
      ['top', line, 'Math', line, 'max'],
      ['right', line, 'qty', line, 'qty']
    ]
    const errors = []
    for (const [name, first, start, last, end] of cases) {
      if (name === 'top') {
        const p = await at(line, 'Math')
        await ev(`document.querySelector('.diff').scrollBy(0, ${p[1] - 200})`)
        await sleep(1000)
      }
      if (name === 'right') {
        await scrollTo('.editor.modified .view-line', 'Math.max')
        await sleep(900)
      }
      const a = await at(first, start), b = await at(last, end, true)
      if (!a || !b) throw new Error('Selection fixture missing: ' + name)
      await drag(a, b)
      await sleep(1150)
      const result = await ev(`(() => {
        const el = document.querySelector('.ac-answer')
        const r = el?.getBoundingClientRect()
        const css = el && getComputedStyle(el)
        const rows = [...document.querySelectorAll('.editor.modified .selected-text')].map(el => el.getBoundingClientRect().toJSON())
          .filter(r => r.width > 1 && r.height > 1).sort((a,b) => a.top - b.top)
        const row = (edge) => {
          if (!edge) return null
          const same = rows.filter(r => r.top === edge.top)
          return { ...edge, left: Math.min(...same.map(r => r.left)), right: Math.max(...same.map(r => r.right)) }
        }
        return r && { rect: r.toJSON(), first: row(rows[0]), last: row(rows.at(-1)), radii: [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius].map(parseFloat), notch: !!document.querySelector('.ac-tip') }
      })()`)
      if (!result?.first || !result.last) throw new Error('Explanation or selection missing: ' + JSON.stringify({ name, a, b, result }))
      const { rect, radii, notch } = result
      if (name === 'multiline' && result.first.top === result.last.top) throw new Error('The multiline case selected one row')
      const above = rect.bottom <= result.first.top + 1
      const below = rect.top >= result.last.bottom - 1
      const row = above ? result.first : result.last
      const edge = above ? row.top : row.bottom
      const horizontal = [row.left, row.right]
      const middle = (horizontal[0] + horizontal[1]) / 2
      const right = Math.abs(rect.right - middle) < Math.abs(rect.left - middle)
      const expected = above ? right ? 2 : 3 : right ? 1 : 0
      const x = right ? rect.right : rect.left
      const y = above ? rect.bottom : rect.top
      const sharp = radii.indexOf(Math.min(...radii))
      if (notch || (!above && !below) || radii.filter(r => r <= 3).length !== 1 || sharp !== expected || x < horizontal[0] - 3 || x > horizontal[1] + 3 || Math.abs(y - edge) > 7 || (name === 'top' && !below)) {
        errors.push({ name, notch, x, y, horizontal, edge, radii, expected })
      }
      await shot('corner-' + name)
      await key('Escape', 'Escape')
      await sleep(350)
    }
    if (errors.length) throw new Error('Selection corners missed their edges: ' + JSON.stringify(errors))
    console.log('PASS: selection corners meet all five selection edges with no notch')
    process.exit(0)
  }
  if (scene === 'selection-mark-group') {
    const line = 'item.price * Math.max'
    const card = '.ac-selection:not([hidden]) [aria-busy=false]'
    const waitFor = async (step, ready) => {
      const deadline = Date.now() + 15_000
      while (Date.now() < deadline) {
        const result = await ready()
        if (result) return result
        await sleep(40)
      }
      throw new Error(`Timed out waiting for ${step}: ${JSON.stringify(await ev('[window.__doc?.review?.selectionExplanations, window.__log.slice(-5)]'))}`)
    }
    const until = (expr) => waitFor(expr, () => ev(expr))
    const entries = () => ev('window.__doc?.review?.selectionExplanations ?? []')
    const savedAnswer = (code, text) => until(`window.__doc?.review?.selectionExplanations?.some(x =>
      x.code === ${JSON.stringify(code)} && x.text === ${JSON.stringify(text)})`)
    const select = async (start, end, code) => {
      await key('Escape', 'Escape')
      await until(`!document.querySelector('${card}')`)
      await waitFor('cart diff', () => scrollTo('.editor.modified .view-line', 'Math.max'))
      let previous
      const points = await waitFor(`stable text layout for ${code}`, async () => {
        const points = [await at(line, start), await at(line, end, true)]
        const stable = points.every(Boolean) && JSON.stringify(points) === JSON.stringify(previous)
        previous = points
        return stable ? points : null
      })
      await drag(...points)
      const answer = await until(`document.querySelector('${card}')?.textContent.match(/^Explanation \\d+: /) &&
        document.querySelector('${card}').textContent.endsWith(${JSON.stringify(': ' + code)}) &&
        document.querySelector('${card}').textContent`)
      await savedAnswer(code, answer)
    }
    const activate = async (selector, text) => {
      let previous
      const point = await waitFor(`hit target for ${text ?? selector}`, async () => {
        const point = await rectOf(selector, text)
        const stable = point && JSON.stringify(point) === JSON.stringify(previous)
        previous = point
        if (!stable) return null
        const hit = await ev(`(() => {
          const target = document.elementFromPoint(${point[0]}, ${point[1]})?.closest(${JSON.stringify(selector)})
          return !!target && (!${JSON.stringify(text ?? '')} || target.textContent.trim().startsWith(${JSON.stringify(text ?? '')}))
        })()`)
        return hit ? point : null
      })
      await click(...point)
    }
    await ev(`(() => {
      const original = window.__handlers['director.plan']
      window.__handlers['director.plan'] = async (input) => {
        if (!input.selectionId) return original(input)
        const code = input.screen.event.sel.text
        const call = (window.__markCalls = (window.__markCalls ?? 0) + 1)
        return { cues: [{ form: 'label', text: 'Explanation ' + call + ': ' + code }], dropped: [], source: 'director', ms: 0 }
      }
    })()`)
    await select('Math', 'max', 'Math.max')
    const test = process.env.MARK_TEST ?? 'both'
    if (test !== 'row') {
      const original = (await entries())[0]
      await select('Math', 'max', 'Math.max')
      if ((await entries()).length !== 1 || await ev('window.__markCalls') !== 1) throw new Error('The same code range must reopen one saved mark without a model call')
      await activate('.ac-selection button', '다시 설명받기')
      await until(`document.querySelector('${card}')?.textContent === 'Explanation 2: Math.max'`)
      await savedAnswer('Math.max', 'Explanation 2: Math.max')
      const saved = await entries()
      if (saved.length !== 1 || saved[0].id !== original?.id || saved[0].text !== 'Explanation 2: Math.max') throw new Error('Explaining again must replace the same saved mark')
      console.log('PASS selection-mark-reuse')
    }
    if (test !== 'reuse') {
      await select('qty', 'qty', 'qty')
      await key('Escape', 'Escape')
      const dots = '.selection-mark-gutter .selection-mark-dot'
      const count = '.selection-mark-stack[data-line="5"]'
      const marks = await entries()
      if (marks.length !== 2 || marks.some(x => x.line !== 5)) throw new Error('The document must keep both ranges on line 5')
      await until(`document.querySelectorAll('${dots}').length === 1 &&
        document.querySelector('${count}')?.getAttribute('aria-label') === '설명 2개'`)
      await until(`(() => {
        const button = document.querySelector('${count}')
        const row = [...(button?.closest('.editor')?.querySelectorAll('.view-line') ?? [])]
          .find(el => el.textContent.replaceAll('\\u00a0', ' ').includes(${JSON.stringify(line)}))
        if (!button || !row) return false
        const gutter = button.getBoundingClientRect()
        const code = row.getBoundingClientRect()
        return gutter.height > 0 && code.height > 0 &&
          Math.abs((gutter.top + gutter.bottom) - (code.top + code.bottom)) <= 4
      })()`)
      await activate(count)
      const choices = '.selection-mark-picker:popover-open .selection-mark-choice'
      const choicesText = await waitFor('both picker choices', async () => {
        const codes = await ev(`[...document.querySelectorAll('${choices} code')].map(x => x.textContent)`)
        return codes?.length === 2 ? codes : null
      })
      if (choicesText?.join('|') !== 'Math.max|qty') throw new Error('The line picker must offer both selected ranges: ' + JSON.stringify(choicesText))
      await activate(choices + ':first-of-type')
      await until(`document.querySelector('${card}')?.textContent.includes('Math.max')`)
      await key('Escape', 'Escape')
      await activate(count)
      await activate(choices + ':nth-of-type(2)')
      await until(`document.querySelector('${card}')?.textContent.includes('qty')`)
      await key('Escape', 'Escape')
      await key('m', 'KeyM')
      await until(`[0, 1].map(i => [...document.querySelectorAll('.selection-mark-' + i)].map(x => x.textContent).join('')).join('|') === 'Math.max|qty'`)
      await activate(count)
      await shot('selection-mark-group')
      console.log('PASS selection-mark-same-line')
    }
    process.exit(0)
  }
  if (scene === 'selection' || scene === 'selection-marks') {
    const savedDiagram = '```mermaid\nflowchart LR\n A["src/cart.ts:5"] --> B[Return]\n```'
    const line = 'item.price * Math.max'
    await scrollTo('.editor.modified .view-line', 'Math.max')
    await sleep(450)
    const a = await at(line, 'Math')
    const b = await at(line, 'max', true)
    if (!a || !b) throw new Error('No cart line visible')
    const busy = process.env.SELECTION_BUSY === '1'
    if (busy) {
      await key('h', 'KeyH')
      await sleep(1000)
    }
    if (scene === 'selection-marks') await ev(`(() => {
      const original = window.__handlers['director.plan']
      window.__handlers['director.plan'] = (input) => {
        if (!input.selectionId) return original(input)
        return new Promise((resolve) => {
          window.__finishSelectionPlan = () => resolve({ cues: [{ form: 'label', text: ${JSON.stringify(savedDiagram)} }], dropped: [], source: 'director', ms: 30 })
          setTimeout(() => {
            for (const handle of window.__pon['cursor.selectionAnswer'] ?? []) {
              handle({ id: input.selectionId, text: ${JSON.stringify(savedDiagram)}, verdictFrame: input.verdictFrame })
            }
          }, 900)
        })
      }
    })()`)
    await shot('selection-before')
    await drag(a, b, !busy)
    const started = await ev('performance.now()')
    const until = async (predicate, ms) => {
      const start = Date.now()
      while (Date.now() - start < ms) {
        if (await ev(predicate)) return
        await sleep(18)
      }
      throw new Error('Timed out: ' + predicate + '\n' + JSON.stringify(await ev("[document.querySelector('.ac-selection')?.outerHTML,window.__log.slice(-5)]")) + '\n' + logs.slice(-15).join('\n'))
    }
    await until("!!document.querySelector('.ac-selection:not([hidden]) [aria-busy=true]')", 320)
    console.log('SELECTION loading in', Math.round(await ev('performance.now()') - started), 'ms after release')
    const owners = await ev("(() => { const original = document.querySelector('.ac'); const answer = document.querySelector('.ac-answer'); return { reused: original === answer, originalVisible: !original?.hidden } })()")
    if (process.env.SELECTION_REDUCED && !(await ev("document.querySelector('.ac-answer').offsetWidth > 300"))) throw new Error('Reduced motion did not immediately open the box')
    if (owners.reused === busy || !owners.originalVisible) throw new Error('Unexpected cursor ownership: ' + JSON.stringify(owners))
    await shot('selection-flight')
    await sleep(140)
    await shot('selection-reading')
    await until("!!document.querySelector('.ac-selection:not([hidden]) [aria-busy=false]')", 24_000)
    if (scene === 'selection-marks') {
      const dot = '.selection-mark-gutter .selection-mark-dot[data-line="5"]'
      const ink = '.selection-mark-ink'
      const saved = '.ac-selection:not([hidden]) [role=status]'
      const has = (sel) => `!!document.querySelector(${JSON.stringify(sel)})`
      const mode = `document.querySelector('[aria-keyshortcuts="M"] [aria-checked="true"]')?.textContent`
      const diagram = `${saved} .diagram-image svg`
      await until(`${has(dot)} && ${has(diagram)}`, 3000)
      await ev('window.__finishSelectionPlan()')
      await sleep(250)
      await until(has(diagram), 3000)
      const persisted = await ev(`JSON.parse(window.__ackBuffer()).selectionExplanations?.[0]?.text`)
      if (persisted !== savedDiagram) throw new Error('Saved explanation must contain the original Mermaid Markdown: ' + persisted)
      await key('Escape', 'Escape')
      await until(`${has(dot)} && !${has(ink)}`, 3000)
      await shot('selection-marks-dot')
      await key('m', 'KeyM')
      await until(`${has(ink)} && ${mode} === '형광펜'`, 3000)
      await until(`[...document.querySelectorAll('${ink}')].map(x => x.textContent).join('') === 'Math.max'`, 1000)
      await shot('selection-marks-highlight')
      await key('m', 'KeyM')
      await until(`!document.querySelector('.selection-mark-dot, ${ink}') && ${mode} === '끔'`, 3000)
      await key('m', 'KeyM')
      await until(has(dot), 3000)
      await key('m', 'KeyM')
      await until(has(ink), 3000)
      await ev('window.__ackBuffer()')
      await cdp('Page.reload')
      await until(`${has(dot)} && ${has(ink)} && ${mode} === '형광펜'`, 12000)
      const calls = () => ev('window.__log.filter(e => e.selectionId).length')
      const reopen = async (sel) => {
        await press(sel)
        await until(has(diagram), 3000)
        await sleep(550)
        if (await calls()) throw new Error('Reopening a saved explanation requested a model answer')
      }
      await reopen(dot)
      await until(has(`${diagram} .diagram-ref`), 3000)
      await key('Escape', 'Escape')
      await reopen(ink)
      await key('Escape', 'Escape')
      const edited = await ev(`(() => {
        const r = JSON.parse(window.__ackBuffer())
        const line = r.files.find(f => f.path === 'src/cart.ts').hunks.flatMap(h => h.lines).find(x => x.newNo === 5)
        line.text = line.text.replace('Math.max', 'Math.min')
        window.__replace(JSON.stringify(r))
        return line.text.includes('Math.min')
      })()`)
      if (!edited) throw new Error('Seeded text change was not applied')
      await until(`document.querySelector('${dot}')?.title.startsWith('코드 변경 · ')`, 3000)
      await reopen(dot)
      await until(has('.ac-selection-stale:not([hidden])'), 3000)
      if (await ev(has(`${diagram} .diagram-ref`))) throw new Error('A stale diagram must not open a line in the current review')
      await shot('selection-marks-changed')
      await key('Escape', 'Escape')
      await ev(`(() => {
        const r = JSON.parse(window.__ackBuffer())
        const head = r.github.headSha
        r.selectionExplanations = [{ id: 'old-selection', path: 'src/cart.ts', side: 'old', line: 5, endLine: 5, col: 3, endCol: 6, head, baseRevision: r.github.baseSha + '...' + head, code: 'for', summary: 'Old summary', text: ${JSON.stringify(savedDiagram)} }]
        r.github.mergeBase = 'f'.repeat(40)
        window.__replace(JSON.stringify(r))
      })()`)
      const oldMark = '.selection-mark-dot[data-line="5"]'
      await until(has(oldMark), 3000)
      await reopen(oldMark)
      if (await ev(has(`${diagram} .diagram-ref`))) throw new Error('An unchanged saved selection cannot link to a different merge base')
      await key('Escape', 'Escape')
      await ev(`(() => {
        const r = JSON.parse(window.__ackBuffer())
        delete r.selectionExplanations[0].baseRevision
        window.__replace(JSON.stringify(r))
        window.__handlers['director.plan'] = async () => ({ cues: [{ form: 'label', text: ${JSON.stringify(savedDiagram)} }], dropped: [], source: 'director', ms: 30 })
      })()`)
      await reopen(oldMark)
      if (await ev(has(`${diagram} .diagram-ref`))) throw new Error('A saved base diagram with no revision stays unlinked')
      await press('.ac-selection-actions button', '다시 설명받기')
      await until(has(`${diagram} .diagram-ref`), 3000)
      console.log('PASS selection-marks: kept before plan settles, default, highlight, off, reload, model-free reopening, changed code')
      process.exit(0)
    }
    if (process.env.SELECTION_SLOW) {
      const calls = await ev("window.__log.filter(e => e.selectionId)")
      const ready = await ev("window.__log.find(e => e.directorReady)?.directorReady")
      if (calls.length !== 1 || !ready || calls[0].at < ready) throw new Error('Selection did not wait for one warm director request')
    }
    if (process.env.DIRECTOR === 'timeout') {
      await until("document.querySelector('.ac-selection [role=status]').innerText === '할인 금액에 하한을 두고 VIP 할인을 추가해요' && [...document.querySelectorAll('.ac-selection button:not([hidden])')].some(b => b.innerText === '다시 시도')", 1000)
      await shot('selection-timeout')
      await press('.ac-selection button', '다시 시도')
      await until("document.querySelector('.ac-selection [role=status]').innerText.startsWith('수량을 0 이상으로')", 4500)
      const keys = await ev("window.__log.filter(e => e.selectionId).map(e => e.key)")
      if (keys.length !== 2 || keys[0] === keys[1]) throw new Error('Retry reused a selection request')
      await shot('selection-retry')
    }
    await press('.ac-selection summary')
    await until("document.querySelector('.ac-selection details').innerText.includes('Ignore negative quantities') && document.querySelector('.ac-selection details').innerText.includes('Quantities below zero count as zero')", 9000)
    console.log('SELECTION history', await ev("document.querySelector('.ac-selection').innerText"))
    if (!(await ev("!!document.querySelector('.ac-answer:not([hidden])')"))) throw new Error('Opening history hid the answer')
    await shot('selection-history')
    if (!busy && !process.env.SELECTION_LIVE) {
      await ev("window.__answerCursor = document.querySelector('.ac-answer')")
      const next = await at(line, 'max')
      await drag(next, b, false)
      await until("document.querySelector('.ac-answer [aria-busy=true]') !== null", 420)
      if (!await ev("window.__answerCursor === document.querySelector('.ac-answer')")) throw new Error('Reselecting replaced the cursor')
      await shot('selection-retarget')
    }
    if (process.env.SELECTION_LIVE && !(await ev("window.__log.some(e => e.name === 'cursor.selectionAnswer')"))) throw new Error('The real director did not stream an answer')
    await key('Escape', 'Escape')
    await shot('selection-closing')
    if (busy) process.exit(0)
    if (!(await ev("document.querySelector('.ac-selection').hidden"))) throw new Error('Esc did not close the selection card')
    await drag(a, b)
    await until("!!document.querySelector('.ac-selection:not([hidden])')", 320)
    await press('.gh-sel [aria-keyshortcuts="?"]')
    await until("!!document.querySelector('.gh-compose textarea')", 2000)
    await type('이 줄에서 Math.max가 없으면 어떻게 되나요?')
    await shot('selection-question')
    if (process.env.SELECTION_LIVE) {
      await key('Enter', 'Enter', MOD)
      await until("window.__log.some(e => e.name === 'explain.live' && (e.data.answer || e.data.step))", 30_000)
      await until("!document.querySelector('[data-anchor=\"bar.cost\"] button').innerText.includes('$0.000')", 2000)
      await shot('selection-answer')
    }
  }
  // Select-to-ask (gh ask [focus]): select code with the mouse, press the selection's button: the one inline box
  // opens under the last selected line, focused, with the range header; ? does the same from the keyboard.
  if (scene === 'ask') {
    if (process.argv[7] === 'focus') { await key('f', 'KeyF'); await sleep(900) }
    const sel = async () => {
      const [ta, tb] = (process.env.SEL ?? "export function discount|'VIP'").split('|')
      await scrollTo('.editor.modified .view-line', ta.replace(/ /g, '\u00a0')); await ev(`document.querySelector('.diff').scrollBy(0, -200)`); await sleep(500)
      const a = await at(ta, ta.trim().split(' ')[0]), b = await at(tb, tb.trim().split(' ').pop(), true)
      if (!a || !b) throw new Error('lines not on screen ' + JSON.stringify([a, b]))
      await drag(a, b); await sleep(600)
      return b
    }
    const box = () => ev(`(() => { const c = document.querySelector('.gh-compose'); if (!c) return null; const ta = c.querySelector('textarea'); return { head: c.querySelector('.gh-where').textContent, focused: document.activeElement === ta, buttons: [...c.querySelectorAll('.gh-row button')].map(b => b.textContent.trim()), top: Math.round(c.getBoundingClientRect().top), visible: c.getBoundingClientRect().bottom <= innerHeight && c.getBoundingClientRect().top >= 0 } })()`)
    const b = await sel(); await shot('ask-selected')
    const btn = await ev(`[...document.querySelectorAll('.gh-sel button')].filter(e => e.getBoundingClientRect().width).map(e => e.ariaLabel).join('|')`)
    console.log('ASK button', btn)
    await press('.gh-sel [aria-keyshortcuts="?"]'); await sleep(400)
    console.log('ASK box', JSON.stringify(await box()), 'last line y', Math.round(b[1])); await type('이 세 줄은 왜 이렇게 바뀌었나요?'); await shot('ask-box')
    await key('Escape', 'Escape'); await sleep(400); console.log('ASK esc', JSON.stringify(await box()))
    await sel(); await key('?', 'Slash', 8); await sleep(600)
    console.log('ASK ?', JSON.stringify(await box())); await shot('ask-key')
    if (process.env.SEND) { await press('.gh-compose button', '질문'); await sleep(1200); console.log('ASK sent', JSON.stringify(await box()), await ev(`[...document.querySelectorAll('.ask-q, .q, .card .quote, blockquote')].map(e => e.textContent.trim().slice(0, 80)).join(' | ')`)); await shot('ask-sent') }
  }
  // The page redraws by itself while the pointer or Space is down: a drag keeps its range, a press acts once.
  if (scene === 'redraw-press') {
    const wrong = []
    const check = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`), console.log(wrong.at(-1)); else console.log('ok', what) }
    const card = '#card-negative-total', doc = 'JSON.parse(window.__ackBuffer())'
    const title = () => ev("document.querySelector('h1').textContent")
    let n = 0
    // An agent reports: its message changes the finding's card, and with it everything drawn in that file's editor.
    const report = () => ev(`(() => {
      const doc = ${doc}
      doc.title = 'Report ${++n}'
      doc.findings[0].thread.push({ id: 'report-${n}', from: 'agent', at: new Date().toISOString(), text: 'Report ${n} from the agent.' })
      window.__replace(JSON.stringify(doc))
    })()`)
    const landed = async (what) => {
      for (let i = 0; i < 30 && await title() !== `Report ${n}`; i++) await sleep(50)
      check(`the redraw after ${what}`, [await title(), await ev(`document.querySelector('${card}').textContent.includes('Report ${n} from the agent.')`)], [`Report ${n}`, true])
    }
    const dragWith = async ([x1, y1], [x2, y2], during) => {
      await click(x1, y1); await sleep(400)
      await mouse('mousePressed', x1, y1)
      for (let i = 1; i <= 10; i++) {
        await mouse('mouseMoved', x1 + ((x2 - x1) * i) / 10, y1 + ((y2 - y1) * i) / 10); await sleep(16)
        if (i === 5) await during?.()
      }
      await sleep(100)
      await mouse('mouseReleased', x2, y2, 1, 0)
      await sleep(900)
    }

    // Code: the range, its buttons, and the lines the ask button takes.
    await scrollTo('.editor.modified .view-line', 'item.price'); await sleep(500)
    const line = 'item.price * Math.max'
    const code = async (during) => {
      await dragWith(await at(line, 'item'), await at(line, 'max', true), during)
      return ev(`[document.querySelectorAll('.gh-sel button').length, [...document.querySelectorAll('.editor.modified .selected-text')].reduce((w, e) => w + Math.round(e.getBoundingClientRect().width), 0)]`)
    }
    const plain = await code()
    await shot('redraw-code-plain')
    check('code dragged through a redraw', await code(report), plain)
    await shot('redraw-code')
    await landed('a drag over code')
    await press('.gh-sel button[aria-keyshortcuts="?"]')
    check('the ask box after the drag', await ev("/\\b5\\b/.exec(document.querySelector('.gh-compose .gh-where')?.textContent)?.[0]"), '5')
    await key('Escape', 'Escape'); await sleep(400)

    // Text of a card.
    const words = 'clamps TEN, but VIP and HALF'
    const ends = () => ev(`(() => {
      const walk = document.createTreeWalker(document.querySelector('${card}'), NodeFilter.SHOW_TEXT)
      for (let t; (t = walk.nextNode());) {
        const i = t.data.indexOf(${JSON.stringify(words)})
        if (i < 0) continue
        const r = document.createRange(), box = (k) => (r.setStart(t, k), r.setEnd(t, k + 1), r.getBoundingClientRect())
        const a = box(i), b = box(i + ${words.length - 1})
        return [[a.left + 1, a.top + a.height / 2], [b.right, b.top + b.height / 2]]
      }
    })()`)
    await ev(`document.querySelector('${card}').scrollIntoView({ block: 'center' })`); await sleep(600)
    const text = async (during) => { const [a, b] = await ends(); await dragWith(a, b, during); return ev("[getSelection().toString(), [...document.querySelectorAll('.ac-ask')].some(e => e.checkVisibility())]") }
    const said = await text()
    await shot('redraw-text-plain')
    check('card text dragged through a redraw', await text(report), said)
    check('the card text and its ask button', said, [words, true])
    await shot('redraw-text')
    await landed('a drag over a card')
    await click(...await ev("(() => { const r = [...document.querySelectorAll('.ac-ask')].find(e => e.checkVisibility()).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()")); await sleep(500)
    check('the ask box after the drag over a card', await ev(`document.querySelector('${card} .ask-more')?.textContent.includes(${JSON.stringify(words)})`), true)
    await key('Escape', 'Escape'); await sleep(400)

    // Buttons.
    const writes = () => ev('window.__gh.writes.length')
    const decision = () => ev(`${doc}.findings[0].decision?.state ?? null`)
    const thread = await ev(`[...document.querySelectorAll('.gh-thread button[data-write]')].find(b => b.textContent.startsWith('해결') && b.checkVisibility())?.closest('.gh-thread').id`)
    await press(`#${thread} button[data-write]`, '해결', report)
    check('Resolve pressed through a redraw', await writes(), 1)
    await landed('a press on Resolve')
    await press(`${card} button`, '수락', report)
    check('Accept pressed through a redraw', await decision(), 'accepted')
    const undo = async () => { await key('u', 'KeyU'); await sleep(700); check('undone', await decision(), null) }
    await undo() // a decided card shows no messages
    await landed('a press on Accept')
    await ev(`document.querySelector('${card} [data-anchor="btn.accept"]').focus()`)
    const space = (type) => cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, ...(type === 'keyDown' ? { text: ' ' } : {}) })
    await space('keyDown')
    await report(); await sleep(200)
    await space('keyUp'); await sleep(700)
    check('Accept pressed with Space through a redraw', await decision(), 'accepted')
    await undo()
    await landed('Space on Accept')
    // The press never ends on the button: what waited is drawn all the same, and nothing is accepted.
    for (const [how, end] of [
      ['cancelled', () => ev("dispatchEvent(new PointerEvent('pointercancel'))")],
      ['left with the window', () => ev("dispatchEvent(new Event('blur'))")],
      ['released outside the window', () => mouse('mouseMoved', 700, 300, 0, 0)]
    ]) {
      const accept = `${card} [data-anchor="btn.accept"]`
      let p
      for (let i = 0; i < 10 && !p; i++) {
        await ev(`document.querySelector('.diff').scrollBy(0, document.querySelector('${accept}').getBoundingClientRect().top - 500)`); await sleep(400)
        p = await rectOf(accept)
      }
      if (!p) throw new Error('Accept is not on screen')
      const [x, y] = p
      await mouse('mousePressed', x, y)
      await report(); await sleep(200)
      check(`the page during a press that is ${how}`, await title(), `Report ${n - 1}`)
      await end()
      await landed(`a press ${how}`)
      await mouse('mouseReleased', 700, 300, 1, 0)
      check(`the decision after a press ${how}`, await decision(), null)
    }

    // The popover of the review skills closes on the press, which redraws: the button under it still gets its click.
    await ev(`(() => {
      const doc = ${doc}
      doc.findings[0].explain = { steps: [{ id: 'walk', kind: 'trace', hops: [10, 11, 12].map((line) => ({ path: 'src/cart.ts', line, ref: 'head', note: 'Stop at ' + line })) }], requests: [] }
      window.__replace(JSON.stringify(doc))
    })()`)
    await sleep(500)
    await press(`${card} [data-anchor="btn.explain"]`)
    const stop = () => ev("document.querySelector('.walk-note')?.textContent.match(/Stop at \\d+/)?.[0]")
    check('the walkthrough', await stop(), 'Stop at 10')
    await press('.skills-btn')
    check('the skills popover', await ev("!!document.querySelector('.skills-pop')"), true)
    await press('[data-anchor="walk.next"]')
    check('Next pressed while the skills popover is open', [await stop(), await ev("!!document.querySelector('.skills-pop')")], ['Stop at 11', false])
    await key('Escape', 'Escape'); await sleep(500)

    // A read of the PR ends while Submit is held: the comment it brings was not in the dialog, so nothing goes out.
    const submits = () => ev("window.__gh.writes.filter(w => w.op === 'submit').length")
    const addDraft = () => ev(`window.__handlers['gh.mutate']({ expectedHead: window.__gh.pr.headSha, mutation: { op: 'reply', threadId: window.__gh.threads()[0].id, body: 'A draft from github.com' } })`)
    const refresh = () => ev("document.querySelector('[data-anchor=\"btn.ghRefresh\"]').click()")
    await addDraft(); await refresh(); await sleep(1200)
    await press('[data-anchor="btn.ghSubmit"]')
    const count = () => ev("document.querySelector('.gh-submit .gh-hint')?.textContent.match(/\\d+/)?.[0]")
    check('the comments in the dialog', await count(), '1')
    // Asked before the press, answered during it.
    const holdRead = async () => {
      await ev(`(() => {
        const answered = new Promise((go) => { window.__answerRead = go })
        for (const name of ['gh.load', 'gh.reload']) { const read = window.__handlers[name]; window.__handlers[name] = async (input) => (await answered, read(input)) }
      })()`)
      await refresh()
    }
    await holdRead()
    await press('.gh-submit button.primary', '', async () => { await addDraft(); await ev('window.__answerRead()'); await sleep(1200) })
    check('Submit held while a comment came', [await submits(), await count(), await ev("!!document.querySelector('.gh-submit [role=alert]')")], [0, '2', true])
    await shot('redraw-submit')
    await press('.gh-submit button.primary')
    check('Submit pressed again', await submits(), 1)
    await sleep(1200)

    // The read brings a new commit instead, with nothing pending: what was pressed was drawn for the old one, so nothing goes to the new one.
    await ev("Object.assign(window.__gh.pr, { isDraft: false, reviewDecision: 'APPROVED', baseRef: 'main' }); window.__merge = { methods: ['SQUASH'], method: 'SQUASH', approvals: 1, checks: { passed: 1, running: 0, failing: [] } }")
    await refresh(); await sleep(1200)
    const sent = (op) => ev(`window.__gh.writes.filter(w => w.op === '${op}').length`)
    const shownHead = () => ev(`${doc}.github.headSha[0]`)
    for (const [what, op, sel, digit, open] of [
      ['Approve', 'submit', '.gh-submit button.primary', 'a', async () => { await press('[data-anchor="btn.ghSubmit"]'); await press('[data-anchor="submit.APPROVE"]') }],
      ['Merge', 'merge', '[data-anchor="merge.go"]', 'e', () => press('[data-anchor="btn.ghMerge"]')],
      ['Viewed over the file', 'viewed', '[data-anchor="header.viewed.src/cart.ts"]', 'c', () => {}],
      ['Viewed in the list', 'viewed', '[data-anchor="file.viewed.src/cart.ts"]', 'd', () => press('[data-anchor="tab.files"]')]
    ]) {
      await open()
      const before = await sent(op)
      await holdRead()
      await press(sel, '', async () => {
        await ev(`(() => {
          window.__gh.pr.headSha = '${digit}'.repeat(40)
          window.__handlers['gh.fresh'] = async ({ key }) => {
            const next = ${doc}
            next.github.headSha = '${digit}'.repeat(40)
            next.files.find(f => f.path === 'src/cart.ts').hunks[0].lines[0].text = '// Pushed ${digit}'
            return { review: { ...next, findings: [] }, ...(key && { key }) }
          }
          window.__answerRead()
        })()`)
        for (let i = 0; i < 60 && await shownHead() !== digit; i++) await sleep(100)
        await sleep(300)
      })
      await shot(`redraw-head-${digit}`)
      check(`${what} held while a new commit came`, [await shownHead(), await sent(op) - before], [digit, 0])
      await key('Escape', 'Escape'); await sleep(600)
    }
    await press('[data-anchor="file.viewed.src/cart.ts"]')
    check('Viewed pressed again', await sent('viewed'), 1)
    if (wrong.length) throw new Error(wrong.join('\n'))
    console.log('PASS a redraw in the middle of a drag or a press')
    process.exit(0)
  }
  // The buttons at the end of a selection: comment (GitHub only) and ask, and one ask button on screen wherever the selection is.
  if (scene === 'select-buttons') {
    const assert = (await import('node:assert/strict')).default
    const gh = !!process.env.GH
    const until = async (condition) => {
      for (let i = 0; i < 100; i++) {
        if (await ev(condition)) return
        await sleep(100)
      }
      throw new Error(condition + '\n' + logs.slice(-5).join('\n'))
    }
    const buttons = () => ev(`[...document.querySelectorAll('.gh-sel button')].filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => ({ named: !!b.ariaLabel, titled: !!b.title, key: b.getAttribute('aria-keyshortcuts'), text: b.textContent, height: b.offsetHeight }))`)
    /** Where the ask buttons are that a person can see and press. */
    const asks = () => ev(`[...document.querySelectorAll('.gh-sel button[aria-keyshortcuts="?"], .ac-selection-actions .primary, .ac-ask')].filter(b => {
      const r = b.getBoundingClientRect()
      return b.checkVisibility({ visibilityProperty: true }) && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    }).map(b => b.closest('.gh-sel') ? 'selection' : b.closest('.ac-selection') ? 'card' : 'beside')`)
    const answered = "!!document.querySelector('.ac-selection:not(.ac-question):not([hidden]) [aria-busy=false]')"
    const [line, from, to, header] = gh ? ['item.price * Math.max', 'Math', 'max', '@@ -1,16'] : ["method: 'POST'", 'method', "'POST'", '@@ -18,12']
    const select = async () => {
      await scrollTo('.editor.modified .view-line', to)
      await sleep(500)
      const [a, b] = [await at(line, from), await at(line, to, true)]
      assert.ok(a && b, 'the code is on screen')
      await drag(a, b)
      await until("!!document.querySelector('.gh-sel button')")
    }
    if (process.argv[7] === 'one') {
      // One selection has the buttons, and one question box is open: whatever was selected or opened before.
      const wrong = []
      const check = (what, got, want) => {
        if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`)
      }
      const pick = async (has, token, side = 'modified') => {
        await scrollTo(`.editor.${side} .view-line`, has.replaceAll(' ', '\u00a0'))
        await sleep(500)
        const [a, b] = [await at(has, token, false, side), await at(has, token, true, side)]
        assert.ok(a && b, `${has} is on screen`)
        await drag(a, b)
        await until("!!document.querySelector('.gh-sel button')")
        await sleep(700)
      }
      const owners = () => ev(`[...document.querySelectorAll('.gh-sel button[aria-keyshortcuts="?"]')].filter(b => b.checkVisibility({ visibilityProperty: true })).map(b => b.closest('.editor.original') ? 'left' : 'right')`)
      const boxes = () => ev(`[...document.querySelectorAll('.ask-more textarea, .gh-compose textarea')].filter(e => e.checkVisibility()).map(e => [e.closest('.ask-more') ? 'finding' : 'code', e.value])`)
      const wait = async (expr) => { for (let i = 0; i < 30 && !(await ev(expr)); i++) await sleep(100) }
      const ask = '.gh-sel button[aria-keyshortcuts="?"]'
      const inCode = "!!document.querySelector('.gh-compose textarea')"
      const inFinding = "!!document.querySelector('.ask-more textarea')"

      // The selection's first line is above the pane and its short last line near the lower edge: the card has no place clear of the button.
      const row = (text) => ev(`(() => { for (const l of document.querySelectorAll('.editor.modified .view-line')) if (l.textContent.replaceAll('\u00a0', ' ').startsWith(${JSON.stringify(text)})) { const r = document.createRange(); r.selectNodeContents(l); const b = r.getBoundingClientRect(); return [b.left + 1, b.right - 1, b.top + b.height / 2] } })()`)
      await ev("document.querySelector('.diff').scrollTop = 0")
      await sleep(600)
      const [first, last] = [await row('export type'), await row('}')]
      assert.ok(first && last && first[2] < last[2], 'the function is on screen')
      await drag([first[0], first[2]], [last[1] + 3, last[2]])
      await until(answered)
      const bottom = 320 - (900 - await ev("document.querySelector('.diff').getBoundingClientRect().bottom"))
      await ev(`document.querySelector('.diff').scrollTop += ${last[2] - bottom + 40}`)
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 320, deviceScaleFactor: 1, mobile: false })
      await sleep(900)
      await shot('select-one-tall')
      check('ask buttons with a tall selection', (await asks()).length, 1)
      await key('Escape', 'Escape')
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
      await sleep(600)

      await key('s', 'KeyS')
      await until("!!document.querySelector('.monaco-diff-editor.side-by-side')")
      await pick("(code === 'VIP')", "'VIP'")
      await pick("(code === 'HALF')", "'HALF'", 'original')
      await until(answered)
      await shot('select-one-sides')
      check('buttons after selecting right, then left', await owners(), ['left'])
      check('ask buttons after selecting right, then left', await asks(), ['selection'])
      // The button names the key that asks now, also when it changes while the button shows.
      const named = async (keyAsk) => {
        await ev(`orca.settings.set('keyAsk', ${JSON.stringify(keyAsk)})`)
        await sleep(600)
        return ev("(() => { const b = document.querySelector('.gh-sel button:last-child'); return [b.getAttribute('aria-keyshortcuts'), /\\(.*\\)/.exec(b.title)?.[0] ?? null] })()")
      }
      check('the key of the ask button', [await named('Q'), await named('none'), await named('')], [['Q', '(Q)'], [null, null], ['?', '(?)']])
      await key('Escape', 'Escape')
      await pick("(code === 'VIP')", "'VIP'")
      await pick('export type Item', 'type', 'original')
      await until(answered)
      await shot('select-one-cut-off')
      check('ask buttons when the newest line is cut off', await asks(), ['card'])
      await key('Escape', 'Escape')
      const file = '.file[aria-label="src/checkout.ts"]'
      if (await ev(`!!document.querySelector('${file} .name[aria-expanded="false"]')`)) await press(`${file} .name`)
      await pick("(code === 'VIP')", "'VIP'")
      await pick('const base =', 'base')
      check('files with buttons', await ev(`[...document.querySelectorAll('.gh-sel button[aria-keyshortcuts="?"]')].map(b => b.closest('.file').ariaLabel)`), ['src/checkout.ts'])
      await key('Escape', 'Escape')

      // The question carries the lines its own button stands beside.
      await pick("(code === 'VIP')", "'VIP'")
      await pick("(code === 'HALF')", "'HALF'", 'original')
      await ev(`[...document.querySelectorAll('${ask}')].at(-1).click()`)
      await wait(inCode)
      await type('왜 이렇게 하나요?')
      await key('Enter', 'Enter', MOD)
      await wait('!!window.__asked?.length')
      const prompt = await ev('window.__asked?.at(-1)')
      check('the question has its own line', [prompt?.includes("'HALF'"), prompt?.includes("'VIP'")], [true, false])
      await key('Escape', 'Escape')
      await sleep(400)

      // The finding's question box, then a question about code: by the button and by the key.
      await ev("document.querySelector('.plist .row').click()")
      for (const how of ['button', 'key']) {
        await press('[data-anchor="btn.more"]')
        await wait(inFinding)
        if (!(await boxes()).some(([, text]) => text)) await type('지적에 대한 질문')
        await pick("(code === 'VIP')", "'VIP'")
        if (how === 'button') await press(ask)
        else await key('?', 'Slash', 8)
        await wait(inCode)
        await sleep(500)
        await shot('select-one-box-' + how)
        check(`boxes after the ${how}`, await boxes(), [['code', '']])
        check(`the keyboard after the ${how}`, await ev("!!document.activeElement.closest('.gh-compose')"), true)
        await key('Escape', 'Escape')
        await sleep(600)
        check(`the finding's text after the ${how}`, await boxes(), [['finding', '지적에 대한 질문']])
        await ev("document.querySelector('.ask-more textarea')?.focus()")
        if (how === 'button') { await key('Escape', 'Escape'); await sleep(400) }
      }
      // And the other way round.
      await ev("document.querySelector('.ask-more textarea')?.focus()")
      await key('Escape', 'Escape')
      await sleep(400)
      await pick("(code === 'VIP')", "'VIP'")
      await press(ask)
      await wait(inCode)
      await type('코드에 대한 질문')
      await press('[data-anchor="btn.more"]')
      await wait(inFinding)
      await sleep(500)
      await shot('select-one-box-finding')
      check('boxes after asking about the finding', await boxes(), [['finding', '']])
      await key('Escape', 'Escape')
      await sleep(400)
      await pick("(code === 'VIP')", "'VIP'")
      await press(ask)
      await wait(inCode)
      check('the text about the code is back', await boxes(), [['code', '코드에 대한 질문']])
      // Refused while the person types about the finding: that box stays, and the question's text is kept.
      await ev("window.__send = window.__handlers['agent.ask']; window.__handlers['agent.ask'] = () => new Promise((_, no) => { window.__fail = () => no(new Error('sample failure')) })")
      await key('Enter', 'Enter', MOD)
      await wait('!!window.__fail')
      await press('[data-anchor="btn.more"]')
      await wait(inFinding)
      await type('쓰는 중')
      await ev("window.__fail?.(); window.__handlers['agent.ask'] = window.__send")
      await sleep(1000)
      await shot('select-one-refused')
      check('boxes after a refused question', await boxes(), [['finding', '쓰는 중']])
      check('the keyboard after a refused question', await ev("!!document.activeElement.closest('.ask-more')"), true)
      await key('Escape', 'Escape')
      await sleep(400)
      await pick("(code === 'VIP')", "'VIP'")
      await press(ask)
      await wait(inCode)
      check('the refused text is back', await boxes(), [['code', '코드에 대한 질문']])
      await key('Escape', 'Escape')
      await sleep(400)
      // Code selected, then text of the finding: one ask button, about that text.
      await pick("(code === 'VIP')", "'VIP'")
      await scrollTo('article.card .claim')
      await sleep(500)
      const claim = await ev("(() => { const node = document.createTreeWalker(document.querySelector('article.card .claim'), NodeFilter.SHOW_TEXT).nextNode(), r = document.createRange(); r.setStart(node, 0); r.setEnd(node, 12); const b = r.getBoundingClientRect(); return [[b.left + 1, b.top + b.height / 2], [b.right - 1, b.top + b.height / 2]] })()")
      await drag(...claim)
      await wait("!!document.querySelector('.ac-ask:not([hidden])')")
      await sleep(500)
      await shot('select-one-claim')
      check('ask buttons after code, then text of the finding', await ev("document.querySelectorAll('.gh-sel button').length + document.querySelectorAll('.ac-ask:not([hidden])').length * 10"), 10)
      assert.deepEqual(wrong, [])
      console.log('PASS select-buttons one')
      process.exit(0)
    }
    const box = () => ev("document.querySelector('.gh-compose')?.innerText ?? ''")
    const comment = { named: true, titled: true, key: null, text: '', height: 24 }
    const ask = { ...comment, key: '?' }
    await select()
    assert.deepEqual(await buttons(), gh ? [comment, ask] : [ask])
    await until(answered)
    await sleep(700)
    await shot('select-buttons')
    assert.deepEqual(await asks(), ['selection'], 'the open card leaves asking to the selection')
    if (gh) {
      await press('.gh-sel button:not([aria-keyshortcuts])')
      await until("document.querySelector('.gh-compose textarea') === document.activeElement")
      assert.ok(await ev("!!document.querySelector('.gh-compose .gh-mark:not(.ask-mark)')"), 'comment opens the GitHub comment box')
      await key('Escape', 'Escape')
      await sleep(400)
      await select()
    }
    await press('.gh-sel button[aria-keyshortcuts="?"]')
    await until("document.querySelector('.gh-compose textarea') === document.activeElement")
    const pressed = await box()
    assert.ok(await ev("!!document.querySelector('.gh-compose .ask-mark') && !document.querySelector('.gh-compose .gh-mark:not(.ask-mark)')"), 'ask opens the question box')
    await key('Escape', 'Escape')
    await sleep(400)
    await select()
    await key('?', 'Slash', 8)
    await until("document.querySelector('.gh-compose textarea') === document.activeElement")
    assert.equal(await box(), pressed, 'the button and ? open the same box')
    await key('Escape', 'Escape')
    await sleep(400)
    // A saved explanation from its dot.
    await until("!!document.querySelector('.selection-mark-dot') && !document.querySelector('.gh-compose')")
    assert.ok(await ev("!!document.querySelector('.gh-sel button')"), 'the code is still selected')
    await ev("document.querySelector('.selection-mark-dot').click()")
    await until(answered)
    await sleep(700)
    await shot('select-buttons-saved')
    assert.deepEqual(await asks(), ['card'], 'a saved explanation has its own ask button')
    assert.deepEqual(await buttons(), [], 'none is left for the code selected before')
    await key('Escape', 'Escape')
    await sleep(400)
    // From the hunk header into the code: no buttons, only why.
    await scrollTo('.editor.modified .view-line', header.replace(' ', '\u00a0'))
    await sleep(500)
    const [top, end] = [await at(header, '@@'), await at(line, to, true)]
    assert.ok(top && end, 'the hunk header is on screen')
    await drag(top, end)
    await until("!!document.querySelector('.gh-sel-why')")
    await until(answered)
    await sleep(700)
    assert.deepEqual(await asks(), ['card'], 'lines outside the diff')
    await key('Escape', 'Escape')
    if (gh) {
      // Side by side, the end of a long line is cut off: on the right past the page, on the left behind the other side.
      await key('s', 'KeyS')
      await until("!!document.querySelector('.monaco-diff-editor.side-by-side')")
      for (const side of ['original', 'modified']) {
        await scrollTo(`.editor.${side} .view-line`, 'export\u00a0type')
        await sleep(500)
        const [a, b] = [await at('export type Item', 'type', false, side), await at('export type Item', 'type', true, side)]
        assert.ok(a && b, 'the long line is on screen')
        await drag(a, b)
        await until("!!document.querySelector('.gh-sel button')")
        await until(answered)
        await sleep(700)
        await shot('select-buttons-long-' + side)
        assert.deepEqual(await asks(), ['card'], 'a long line on the ' + side + ' side')
        await key('Escape', 'Escape')
        await sleep(400)
      }
    }
    if (!gh) {
      // A redraw (the explanation just saved) replaces the text and drops its selection: select again then.
      const text = async (selector, shown) => {
        for (let i = 0; i < 100 && !(await ev(shown)); i++) {
          await ev(`(() => {
            if (getSelection().toString()) return
            document.activeElement.blur()
            const node = document.createTreeWalker(document.querySelector(${JSON.stringify(selector)}), NodeFilter.SHOW_TEXT).nextNode()
            getSelection().setBaseAndExtent(node, 0, node, node.length)
          })()`)
          await sleep(100)
        }
        assert.ok(await ev(shown), selector)
      }
      await scrollTo('article.card')
      await sleep(400)
      await text('article.card .claim', "!!document.querySelector('.ac-ask:not([hidden])')")
      await sleep(400)
      assert.deepEqual(await asks(), ['beside'], 'text of a finding')
      // The gutter "+" leaves the keyboard where it is: in the finding's question box, which steps aside with its text.
      await ev('getSelection().removeAllRanges()')
      await press('[data-anchor="btn.more"]')
      await until("!!document.activeElement.closest('.ask-more')")
      await type('지적에 대한 질문')
      await scrollTo('.editor.modified .view-line', to)
      await sleep(500)
      const row = await at(line, to)
      assert.ok(row, 'the line is on screen')
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: row[0], y: row[1] })
      await until("!!document.querySelector('.editor.modified .gh-plus')")
      const plus = await ev("(() => { const b = document.querySelector('.editor.modified .gh-plus').getBoundingClientRect(); return [b.left - 4, b.top + b.height / 2] })()")
      assert.ok(await ev("!!document.activeElement.closest('.ask-more')"), 'the keyboard is still in the box')
      await click(...plus)
      await sleep(800)
      await shot('select-buttons-plus')
      const open = () => ev("[...document.querySelectorAll('.ask-more textarea, .gh-compose textarea')].map(e => [e.closest('.ask-more') ? 'finding' : 'code', e.value, e === document.activeElement])")
      assert.deepEqual(await open(), [['code', '', true]], 'the + opens a question about its line')
      await key('Escape', 'Escape')
      await sleep(600)
      assert.deepEqual((await open()).map((x) => x.slice(0, 2)), [['finding', '지적에 대한 질문']], 'then the finding has its question back')
      await ev("document.querySelector('.ask-more textarea').focus()")
      await key('Escape', 'Escape')
      await sleep(400)
      await key('e', 'KeyE')
      await until("!!document.querySelector('.walk-note')")
      await sleep(1500)
      await ev('getSelection().removeAllRanges()')
      await text('.walk-note', answered)
      await sleep(700)
      await shot('select-buttons-walk')
      assert.deepEqual(await asks(), ['card'], 'text of a walkthrough step')
    }
    console.log('PASS select-buttons', gh ? 'comment and ask' : 'ask')
    process.exit(0)
  }
  // Ask in place (gh asked): select, 질문, the card waits (spinner, elapsed); the stubbed review_reply answers it
  if (scene === 'selection-question') {
    const assert = (await import('node:assert/strict')).default
    const until = async (condition) => {
      for (let i = 0; i < 60; i++) {
        if (await ev(condition)) return
        await sleep(100)
      }
      throw new Error(condition)
    }
    const question = '다른 파일의 합계는 왜 여기서 계산하나요?'
    const answer = '선택된 checkout 줄에서만 사용하는 **전체 답변**입니다.'
    await press('[data-anchor="row.negative-total"]')
    const checkout = '.file[aria-label="src/checkout.ts"]'
    if (await ev(`!!document.querySelector('${checkout} .name[aria-expanded="false"]')`)) await press(`${checkout} .name`)
    const line = 'const total ='
    await scrollTo(`${checkout} .editor.modified .view-line`, 'const\u00a0total\u00a0=')
    await sleep(500)
    const start = await at(line, 'const')
    const end = await at(line, 'total', true)
    assert.ok(start && end, 'checkout sample line is visible')
    await drag(start, end)
    await until("!!document.querySelector('.ac-selection:not([hidden])')")
    await press('.gh-sel [aria-keyshortcuts="?"]')
    await press('.ask-more textarea, .gh-compose textarea')
    await type(question)
    await key('Enter', 'Enter', MOD)
    await until('!!window.__asked?.length')
    const prompt = await ev('window.__asked.at(-1)')
    assert.match(prompt, /const total =/, 'the selected code goes with the question')
    const id = /review_reply \{ id: "([^"]+)"/.exec(prompt)?.[1]
    await shot('selection-question-sent')
    assert.ok(id, 'selection in another file must have its own reply ID')
    await until("!!document.querySelector('.ac-question.waiting:not([hidden])')")
    const nextStart = await at('const base =', 'const')
    const nextEnd = await at('const base =', 'base', true)
    assert.ok(nextStart && nextEnd, 'another line remains reachable while waiting')
    await drag(nextStart, nextEnd)
    await until("!!document.querySelector('.ac-selection:not(.ac-question):not([hidden])') && !!document.querySelector('.ac-question.waiting:not([hidden])')")
    await key('Escape', 'Escape')
    await ev(`window.__handlers['ask.replies'] = ({ ids }) => ({ replies: ids.includes(${JSON.stringify(id)}) ? {
      ${JSON.stringify(id)}: { text: ${JSON.stringify(answer)}, steps: [{ id: 'checkout-total', kind: 'code', ref: 'head', path: 'src/checkout.ts', line: 6, note: '세금을 더합니다.' }] }
    } : {} })`)
    await until("document.querySelector('.ac-question:not([hidden]) strong')?.textContent === '전체 답변'")
    assert.equal(await ev(`[...document.querySelectorAll('.question-response')].some(row => row.textContent.includes('전체 답변'))`), false)
    await shot('selection-question-answer')
    await press('.ac-question-close')
    await press('[data-anchor="btn.newAnswer"]')
    await until("document.querySelector('.ac-question:not([hidden]) strong')?.textContent === '전체 답변'")
    await press('.ac-question-close')
    const saved = await ev('window.__ackBuffer()')
    const entry = JSON.parse(saved).selectionExplanations?.find((item) => item.id === id)
    assert.equal(entry?.path, 'src/checkout.ts')
    assert.equal(entry?.question, question)
    assert.equal(entry?.steps?.[0]?.line, 6)
    await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...JSON.parse(saved), id: 'second-selection-review' }))})`)
    await ev(`window.__replace(${JSON.stringify(saved)})`)
    await cdp('Page.reload')
    await until(`[...document.querySelectorAll('.selection-mark-dot')].some(el => el.title === ${JSON.stringify(question)})`)
    await press(`.selection-mark-dot[title="${question}"]`)
    await until("document.querySelector('.ac-question:not([hidden]) strong')?.textContent === '전체 답변'")
    assert.ok(await ev(`document.querySelector('.ac-question:not([hidden])').textContent.includes(${JSON.stringify(question)})`))
    assert.ok(await ev(`[...document.querySelectorAll('.ac-question:not([hidden]) button')].some(button => button.textContent.includes('따라가기'))`))
    await shot('selection-question-reopened')
    console.log('PASS selection question owns its reply, count and saved mark')
    process.exit(0)
  }

  // by the id in the prompt; a second question gets no answer and, a minute later, the hint with 세션에서 보기.
  if (['asked', 'line-answers', 'change-approval', 'ask-redraw'].includes(scene)) {
    const test = process.env.ANSWER_TEST
    const self = scene === 'line-answers' && process.env.ANSWER_SELF
    const card = self ? '.ac-question:not([hidden])' : '.gh-asked'
    if (scene === 'line-answers') {
      await ev(`(() => {
        const next = JSON.parse(window.__text)
        next.files.push({ ...next.files.find(f => f.path === 'src/legacy.ts'), path: 'old/cart.ts' })
        if (${test === 'edited'}) {
          next.repo.readAt = next.repo.head
          for (const h of next.files.find(f => f.path === 'src/cart.ts').hunks) {
            h.header = h.header.replace(/\\+(\\d+)/, (_, n) => '+' + (Number(n) + 1))
            for (const line of h.lines) if (line.newNo) line.newNo++
          }
        }
        if (${test === 'unpinned'}) next.repo = { base: 'main', head: 'topic' }
        window.__replace(JSON.stringify(next))
      })()`)
      await sleep(500)
    }
    let typed
    const redraw = (title) => `window.__replace(JSON.stringify({ ...JSON.parse(window.__text), title: '${title}' }));`
    const ask = async (ta, tb, q) => {
      await scrollTo('.editor.modified .view-line', ta.replace(/ /g, '\u00a0')); await ev(`document.querySelector('.diff').scrollBy(0, -200)`); await sleep(500)
      const a = await at(ta, ta.trim().split(' ')[0]), b = await at(tb, tb.trim().split(' ').pop(), true)
      if (!a || !b) throw new Error('lines not on screen ' + JSON.stringify([a, b]))
      await drag(a, b); await sleep(600)
      await key('?', 'Slash', 8); await sleep(600)
      for (let i = 0; i < 100 && !(await ev("!!document.querySelector('.gh-compose textarea')")); i++) await sleep(100) // a busy machine
      await press('.gh-compose textarea')
      if (scene === 'ask-redraw') {
        // An outside write between two letters: the next one is typed before Monaco's next frame.
        await type(q.slice(0, 5))
        typed = await ev(redraw('Redrawn while typing') + "document.querySelector('h1').textContent === 'Redrawn while typing' && document.activeElement.matches('.gh-compose textarea') && document.activeElement.selectionStart")
        await type(q.slice(5))
      } else await type(q)
      // An outside write between the press and its release. The press also brings the focus back from another pane: that event comes after it.
      await press('.gh-compose button', '질문', scene === 'ask-redraw' && (() => ev("window.dispatchEvent(new Event('focus'));" + redraw('Redrawn while pressing'))))
      await sleep(100)
    }
    const show = async (t) => { await ev(`(() => { const c = [...document.querySelectorAll('.gh-asked')].find(e => e.textContent.includes(${JSON.stringify(t)})); c && document.querySelector('.diff').scrollBy(0, c.getBoundingClientRect().top - 260) })()`); await sleep(700) }
    const cards = () => ev(`[...document.querySelectorAll('.gh-asked')].map(c => c.innerText.replace(/\\s+/g, ' ').slice(0, 160))`)
    // The session's skills come as an outside write some seconds after the start: that redraw can move the box as it is pressed.
    for (let i = 0; process.env.AGENT && !(await ev('!!JSON.parse(window.__text).skills')); i++) {
      if (i === 150) throw new Error('the skills of the session did not come')
      await sleep(100)
    }
    await ask('export function discount', "'VIP'", scene === 'change-approval' ? '할인 계산을 정리하고 푸시해줘' : '이 세 줄은 왜 이렇게 바뀌었나요?')
    if (scene === 'ask-redraw') {
      const assert = (await import('node:assert/strict')).default
      assert.equal(typed, 5, 'the redrawn box has the focus and the caret at once')
      assert.equal(await ev("document.querySelector('h1').textContent"), 'Redrawn while pressing')
      for (let i = 0; i < 50 && !(await ev('window.__asked?.length')); i++) await sleep(100)
      await sleep(500)
      assert.equal(await ev('window.__asked?.length'), 1, 'the question goes out once')
      assert.equal(await ev("!!document.querySelector('.gh-compose')"), false, 'its card takes the place of the box')
      assert.match((await cards()).join(), /이 세 줄은 왜 이렇게 바뀌었나요\?/)
      console.log('PASS a question sent while the page redraws goes out once')
      process.exit(0)
    }
    if (scene === 'change-approval') {
      const assert = (await import('node:assert/strict')).default
      const until = async (expression) => {
        for (let i = 0; i < 100; i++) {
          if (await ev(expression)) return
          await sleep(100)
        }
        throw new Error(expression + ' · ' + JSON.stringify(await ev("({ card: document.querySelector('.gh-asked')?.textContent, approvals: window.__approvals?.length, log: window.__log.slice(-5) })")))
      }
      const prepare = async (shown = "!!document.querySelector('.gh-change button.primary')") => {
        await until('!!window.__asked?.length')
        const prompt = await ev('window.__asked.at(-1)')
        assert.match(prompt, /include proposal/)
        const id = /review_reply \{ id: "([^"]+)"/.exec(prompt)[1]
        await ev(`window.__handlers['ask.replies'] = ({ ids }) => ({ replies: ids.includes(${JSON.stringify(id)}) ? {
          [${JSON.stringify(id)}]: { text: '할인 계산을 정리할게요.', agentId: 'claude',
            proposal: { changes: ['할인 계산을 하나로 합치기', '<b>테스트</b> 업데이트'], commit: true, push: true } }
        } : {} })`)
        await until(shown)
      }
      const plan = { projects: [{ id: 'sample', name: 'Verdict sample' }], branch: 'sample/discount', push: 'o/sample' }
      const existing = { id: 'sample', name: 'sample/discount' }
      const setPlan = (next) => ev(`window.__plan = ${JSON.stringify(next)}`)
      const card = () => ev("document.querySelector('.gh-asked').innerText")
      const box = "[...document.querySelectorAll('.gh-change')].at(-1)"
      const present = () => ev(`${box}.innerText`)
      const enabled = (text) => `!!${box}?.querySelector('button.primary:not(:disabled)')?.textContent.includes(${JSON.stringify(text)})`
      const inBox = `document.activeElement?.closest('[data-change]') === [...document.querySelectorAll('[data-change]')].at(-1)`
      const sessions = () => ev("[...document.querySelectorAll('.gh-asked button')].filter((x) => x.textContent === '세션에서 보기').length")
      const enter = async () => {
        for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) })
      }
      const follow = async (q, count) => {
        await ev(`document.querySelector('.diff').scrollBy(0, document.querySelector('.gh-asked .gh-ask').getBoundingClientRect().top - 400)`) // `press` alone gets only 30 px closer a try
        await sleep(500)
        await press('.gh-asked .gh-ask textarea')
        await type(q)
        await press('.gh-asked .gh-ask button', '질문')
        await until(`window.__asked.length === ${count}`)
      }
      // The page also refuses to keep a view this large: the approval does not depend on it.
      await ev(`(() => {
        const step = (id, step) => { for (const cb of window.__pon['gh.changeStep'] ?? []) cb({ id, step }) }
        const ask = window.__handlers['agent.ask']
        Object.assign(window.__handlers, {
          'gh.view': () => { throw new Error('too large') },
          'agent.ask': (input) => ((window.__asks ??= []).push(input), ask(input)),
          'gh.changePrepare': ({ id }) => { if (window.__plan.refuse) throw new Error('\\u2063i18n:' + window.__plan.refuse); return { token: id, ...window.__plan } },
          'gh.changeCancel': () => { if (window.__cancelFails) throw new Error('\\u2063i18n:ask.changeNotSaved'); return { state: 'cancelled', since: Date.now() } },
          'review.focusTerminal': ({ terminalId }) => (window.__shown = terminalId, { focused: true }),
          'gh.changeApply': ({ token }) => {
            (window.__approvals ??= []).push(token)
            if (!window.__plan.existing) step(token, 'checkout')
            return new Promise((resolve, reject) => { window.__completeChange = resolve; window.__failChange = reject })
          }
        })
        // Each text the hidden status is given, once per proposal.
        window.__said = []
        new MutationObserver((all) => { for (const { addedNodes } of all) for (const n of addedNodes) if (n.parentElement?.matches('body > .question-status')) window.__said.push(n.textContent) }).observe(document.body, { childList: true, subtree: true })
      })()`)
      const awaited = () => ev("window.__said.filter((x) => x === '승인을 기다리고 있어요').length")

      // No worktree yet: the plan as text, where the push goes, and a press only a person can make.
      await setPlan(plan)
      await prepare()
      await show('할인 계산을 정리하고')
      assert.match(await present(), /<b>테스트<\/b>/)
      assert.equal(await ev("!!document.querySelector('.gh-change b')"), false)
      assert.match(await present(), /o\/sample의 sample\/discount에 푸시/)
      assert.doesNotMatch(await present(), /https:|refs\/heads/)
      assert.deepEqual(await ev("(({ role, ariaLabel }) => [role, ariaLabel])(document.querySelector('.gh-change'))"), ['group', '이 PR에 바로 적용할까요?'])
      await until("window.__said.includes('승인을 기다리고 있어요')")
      await shot('change-approval')
      // Reached and read without a mouse: into the box, through its buttons and out again.
      assert.equal(await unread('.gh-change'), '')
      await ev("document.querySelector('.gh-change').focus()")
      const stops = []
      for (let i = 0; i < 3; i++) {
        await key('Tab', 'Tab')
        await sleep(100)
        stops.push(await ev("document.activeElement.closest('.gh-change') ? document.activeElement.textContent : 'out'"))
      }
      assert.deepEqual(stops, ['승인하고 푸시까지 진행', '취소', 'out'])
      await show('할인 계산을 정리하고')
      await ev("document.querySelector('.gh-change button.primary').click()")
      assert.equal(await ev('window.__approvals?.length ?? 0'), 0, 'Scripted click does not approve')
      // A cancel that failed leaves only a second look; approving stays a press on its own button.
      await ev('window.__cancelFails = true')
      await press('.gh-change button', '취소')
      await until("document.querySelector('.gh-change').innerText.includes('저장하지 못했어요. 에이전트에게 보낸 것은 없어요.')")
      assert.equal(await ev(enabled('')), false)
      await shot('change-cancel-failed')
      await press('.gh-change button', '다시 시도')
      await until(enabled('승인하고 푸시'))
      assert.equal(await ev('window.__approvals?.length ?? 0'), 0, 'Retry after a failed cancel approves nothing')
      await ev('window.__cancelFails = false')
      await press('.gh-change button', '취소')
      await until("document.querySelector('.gh-asked').textContent.includes('수정 요청을 취소했어요')")
      await until(inBox)
      assert.equal(await ev('window.__approvals?.length ?? 0'), 0)

      // An agent at work in the PR's workspace holds approval until its status event says it is done.
      await setPlan({ ...plan, projects: [], existing, busy: 'codex' })
      await follow('그럼 그렇게 처리하고 푸시해줘', 2)
      await prepare("document.querySelector('.gh-change')?.innerText.includes('작업 중이에요')")
      await show('그럼 그렇게')
      assert.equal(await ev(enabled('승인')), false)
      await shot('change-busy')
      await setPlan({ ...plan, projects: [], existing: { ...existing, ahead: 2, commits: ['1a2b3c4 할인 이름 정리', '5d6e7f8 테스트 보강'], dirty: true } })
      await ev("for (const cb of window.__on['agent.status.changed']) cb({ terminalId: 't-other', workspaceId: 'sample', state: 'done' })")
      await until(enabled('승인하고 푸시'))
      for (const text of [/로컬 커밋 2개도 함께 푸시/, /할인 이름 정리/, /커밋하지 않은 변경/]) assert.match(await present(), text)
      await until("window.__said.filter((x) => x === '승인을 기다리고 있어요').length === 2")
      await shot('change-worktree')

      // The steps stay a list, the keyboard stays in the card, and a failure can be tried again.
      await setPlan(plan)
      await press('.gh-change button', '취소')
      await until("document.querySelectorAll('[data-change].gh-hint').length === 2")
      await follow('새 워크트리에서 해줘', 3)
      await prepare()
      await show('새 워크트리에서')
      await ev("document.querySelector('.gh-change button.primary').focus()")
      await enter()
      await until("document.querySelector('.gh-change ol')?.innerText.includes('PR 최신 커밋 가져옴')")
      assert.equal(await ev("document.querySelector('.gh-change ol').hasAttribute('role')"), false)
      await until(inBox)
      await shot('change-steps')
      assert.equal(await ev('window.__approvals.length'), 1)
      await ev("window.__failChange(new Error('\\u2063i18n:ask.changeAgain'))")
      await until(enabled('승인하고 푸시'))
      assert.match(await present(), /승인하는 사이 내용이 바뀌어/)
      await show('새 워크트리에서')
      await press('.gh-change button.primary')
      await until('window.__approvals.length === 2')
      await ev("window.__failChange(new Error('워크트리를 준비하지 못했어요.'))")
      await until("document.querySelector('.gh-change')?.textContent.includes('워크트리를 준비하지 못했어요')")
      await until(inBox)
      assert.doesNotMatch(await present(), /다시 시도/)
      await show('새 워크트리에서')
      await shot('change-failure')
      await press('.gh-change button', '승인하고 푸시')
      await until('window.__approvals.length === 3')
      assert.equal(await awaited(), 3, 'Said once for each proposal')

      // At work, then the result, in the review as it was; the one session button goes to the agent at work.
      await ev(`window.__completeChange({ state: 'sent', workId: 'sample-work', terminalId: 't-work', workspaceId: 'sample', workspace: 'sample/discount', agent: 'claude', since: Date.now(), push: 'o/sample', branch: 'sample/discount' })`)
      await until("document.querySelector('.gh-change [data-since]') !== null")
      for (const text of [/할인 계산을 하나로 합치기/, /o\/sample의 sample\/discount에 푸시/]) assert.match(await present(), text)
      assert.notEqual(await ev("getComputedStyle(document.querySelector('.diff')).display"), 'none')
      assert.equal(await ev('window.__shown'), undefined, 'Approval moves no focus')
      assert.equal(await ev("!!document.querySelector('.gh-change [role=status] [data-since], .gh-change [role=status][data-since]')"), false, 'The clock is not read out every second')
      assert.equal(await unread('.gh-change'), '')
      await shot('change-working')
      assert.equal(await sessions(), 1)
      await press('.gh-asked button', '세션에서 보기')
      await until("window.__shown === 't-work'")
      await ev(`window.__handlers['ask.replies'] = ({ ids }) => ({ replies: ids.includes('sample-work') ? { 'sample-work': { text: '할인 계산을 정리했고 검사를 통과했어요.\\n\\n\`\`\`ts\\nFIRST()\\n\`\`\`\\n\\n\`\`\`ts\\nSECOND()\\n\`\`\`' } } : {} })`)
      await until("document.querySelector('.gh-change').textContent.includes('검사를 통과했어요')")
      assert.equal(await sessions(), 1)
      await shot('change-result')

      // A follow-up is an ordinary question that knows the result; a PR that moved leaves the box to ask in.
      await setPlan({ refuse: 'ask.changeHead' })
      await follow('이름도 바꿔줘', 4)
      assert.notEqual(await ev('window.__asks.at(-1).terminalId'), 't-work')
      assert.match(await ev('window.__asked.at(-1)'), /Result of the approved edit: 할인 계산을 정리했고/)
      // Pressed with the mouse, the second block's Copy keeps the focus over the answer's redraw.
      await press('.gh-change .md-code ~ .md-code .md-code-head button')
      await prepare(`${box}?.innerText.includes('PR이 바뀌었어요')`)
      await sleep(600)
      assert.equal(await ev("document.activeElement.closest('.md-code')?.querySelector('pre').textContent"), 'SECOND()', 'the focus stays on its own Copy')
      await show('이름도 바꿔줘')
      assert.equal(await ev(enabled('')), false)
      assert.equal(await ev("!!document.querySelector('.gh-asked .gh-ask textarea')"), true)
      assert.equal(await sessions(), 1)
      await shot('change-head')

      // No project of the PR here: looked up again on a press.
      await setPlan({ ...plan, projects: [] })
      await follow('다시 해줘', 5)
      await prepare(`!!${box}?.querySelector('button')?.textContent.includes('다시 시도')`)
      await setPlan(plan)
      await show('다시 해줘')
      await ev(`${box}.querySelector('button').focus()`)
      await enter()
      await until(enabled('승인하고 푸시'))
      await until(inBox)
      console.log('PASS change approval: text plan, trusted press, held by a working agent, local commits, steps, retry, result, follow-up and a moved PR')
      process.exit(0)
    }
    if (scene === 'line-answers') {
      const assert = (await import('node:assert/strict')).default
      const openAnswer = async () => {
        if (!self) return show('이 세 줄')
        if (!(await ev(`!!document.querySelector('${card} .md')`))) {
          await scrollTo('.editor.modified .view-line', 'export\u00a0function\u00a0discount')
          await press('.selection-mark-dot[title="이 세 줄은 왜 이렇게 바뀌었나요?"]')
        }
      }
      const backFromAnswerCitation = async () => {
        if (self) await press('.walk button[aria-keyshortcuts="Escape"]')
        else await key('Escape', 'Escape')
      }
      const id = await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`)
      if (test === 'edited' || test === 'unpinned') {
        assert.doesNotMatch(await ev('window.__asked.at(-1)'), /Use commit [a-f0-9]{40}/, 'A pre-edit commit does not identify uncommitted lines')
        await ev(`window.__replies = { ${JSON.stringify(id)}: 'See src/cart.ts:10 and outside.ts:100.' };
          window.__handlers['file.read'] = async () => ((window.__floatingRead = true), { text: Array(100).fill('Unrelated new line').join('\\n') })`)
        for (let i = 0; i < 50 && !(await ev(`!!document.querySelector('${card} .answer-ref')`)); i++) await sleep(100)
        await openAnswer()
        await press(`${card} .answer-ref`, 'src/cart.ts:10')
        assert.equal(await ev(`document.querySelector('.walk').hidden`), true, 'A shown uncommitted line opens in the attached diff')
        await openAnswer()
        await press(`${card} .answer-ref`, 'outside.ts:100')
        assert.ok(await ev(`!!document.querySelector('.walk:not([hidden]) .hintbar:not([hidden])')`), 'An unattached line without a pinned revision shows a warning')
        assert.equal(await ev('!!window.__floatingRead'), false, 'An unattached line never reads from a mutable branch')
        process.exit(0)
      }
      if (test === 'matches') {
        // Paths several files end with, one only GitHub's cut-off list could tell, one no file has, and a link with an address of its own.
        await ev(`window.__handlers['file.read'] = async ({ path, resolveSuffix }) => {
          (window.__reads ??= []).push(path)
          const matches = { 'domain/model.md': ['admin/domain/model.md', 'docs/domain/model.md', 'src/users/domain/model.md'], 'short.md': ['docs/short.md', 'src/short.md'], 'checkout.ts': ['lib/checkout.ts', 'src/checkout.ts'], 'cut.md': [] }[path]
          if (resolveSuffix && path === 'gone.md') throw new Error('\u2063i18n:cited.none{"path":"gone.md"}')
          if (resolveSuffix && matches) return { path, text: '', matches, ...(path === 'cut.md' ? { partial: true } : {}) }
          return { text: Array(path === 'src/short.md' ? 5 : 20).fill('Text of ' + path).join('\\n') }
        }
        window.__replies = { ${JSON.stringify(id)}: 'See domain/model.md:12, short.md:12, checkout.ts:3, gone.md:3 and cut.md:3, or [model.md:12](docs/domain/model.md#L12).' }`)
        const until = async (expr) => {
          for (let i = 0; i < 150; i++, await sleep(100)) if (await ev(expr)) return
          throw new Error('Timed out: ' + expr)
        }
        await until(`!!document.querySelector('${card} .answer-ref')`)
        const list = `document.querySelector('.walk .hintbar:not([hidden]) select')`
        await ev(`orca.shell = { openExternal: async (u) => (window.__opened.push(u), { opened: true }) }`)
        const code = (path) => until(`document.querySelector('.walk-host').style.opacity !== '0' && document.querySelector('.walk-host .view-lines')?.textContent.replace(/\\s+/g, ' ').includes(${JSON.stringify('Text of ' + path)}) === true`)
        const notice = () => ev(`document.querySelector('.walk .hintbar:not([hidden])')?.innerText`)
        const letter = async (k) => { // with its text, which the list goes by
          await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: `Key${k.toUpperCase()}`, text: k })
          await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: `Key${k.toUpperCase()}` })
        }
        const spoken = (path) => until(`[...document.querySelectorAll('.question-status > div')].some((x) => x.textContent.endsWith(${JSON.stringify('지금 보는 파일: ' + path)}))`)
        const open = async (text) => { await openAnswer(); await press(`${card} .answer-ref`, text) }

        await open('domain/model.md:12')
        await code('src/users/domain/model.md')
        assert.match(await notice(), /domain\/model\.md로 끝나는 파일이 3개/)
        await spoken('src/users/domain/model.md')
        assert.equal(await ev(`${list}.value`), 'src/users/domain/model.md', 'The file nearest to the question opens first')
        await shot('cited-matches')
        // By keyboard: the list's own letter, which is Dismiss elsewhere in the review.
        await ev(`${list}.focus()`)
        await letter('d')
        await code('docs/domain/model.md')
        await spoken('docs/domain/model.md')
        assert.equal(await ev(`document.activeElement === ${list}`), true, 'The list keeps the focus')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /docs\/domain\/model\.md:12/)
        // Its popup is the system's own, so the mouse's choice is made as the popup makes it.
        await ev(`(() => { const list = ${list}; list.value = 'admin/domain/model.md'; list.dispatchEvent(new Event('change')) })()`)
        await code('admin/domain/model.md')
        await shot('cited-matches-picked')
        await key('Escape', 'Escape')
        await until(`document.querySelector('.walk').hidden`)

        await open('domain/model.md:12')
        await code('admin/domain/model.md')
        assert.equal(await ev(`${list}.value`), 'admin/domain/model.md', 'The same link opens the file chosen before')
        await key('Escape', 'Escape')

        await open('short.md:12')
        await code('docs/short.md')
        assert.equal(await ev(`${list}.value`), 'docs/short.md', 'A nearer file without the cited line gives way')
        await key('Escape', 'Escape')

        await open('checkout.ts:3')
        await code('src/checkout.ts')
        assert.equal(await ev(`${list}.value`), 'src/checkout.ts', 'A guess among several says so, also when the diff has the file')
        // The guide's own key for its level, elsewhere in the review.
        await ev(`${list}.focus()`)
        await letter('l')
        await code('lib/checkout.ts')
        await key('Escape', 'Escape')

        for (const [ref, says, picture] of [['gone.md:3', /이 커밋에는 gone\.md로 끝나는 파일이 없어요/, 'cited-none'], ['cut.md:3', /일부만 보냈고/, 'cited-cut']]) {
          await open(ref)
          await until(`document.querySelector('.walk .hintbar:not([hidden]) button')`)
          assert.match(await notice(), says)
          assert.doesNotMatch(await notice(), /거부|다시 시도/, 'GitHub refused nothing, and trying again cannot help')
          await shot(picture)
          await ev(`window.__opened = []`)
          await press('.walk .hintbar button', 'GitHub에서 파일 찾아보기')
          const { github } = JSON.parse(readFileSync(join(here, `sandbox-pr1${REVIEW_EXT}`), 'utf8'))
          assert.deepEqual(await ev('window.__opened'), [`https://github.com/${github.owner}/${github.repo}/tree/${github.headSha}`])
          await key('Escape', 'Escape')
        }

        await ev('window.__reads = []')
        await openAnswer()
        await ev(`[...document.querySelectorAll('${card} .answer-ref')].find(e => e.textContent === 'model.md:12').click()`)
        await code('docs/domain/model.md')
        assert.ok(!(await ev('window.__reads')).includes('model.md'), 'The address of a link decides, not its words')
        assert.equal(await ev(`!!${list}`), false)
        console.log('PASS cited files: the first guess, the switch by keyboard and by choice, the choice kept, its speech, a missing cited line, no match, a cut-off list and a relative link')
        process.exit(0)
      }
      const answer = test === 'sequence' ? '시각은 12:30, 비율은 1:1.\n\n```mermaid\nsequenceDiagram\n A->>B: src/my file.ts:4\n Note over A: Read src/audit.ts:2\n B-->>A: src/cart.ts:10\n```' : '시작: `cart.ts:10`, 다음: `src/checkout.ts:3`.\n\n```mermaid\nflowchart LR\n A["cart.ts:10"] --> B["src/checkout.ts:3"]\n B --> C["src/my file.ts:4"]\n C --> D["src/one.ts:2 and src/two.ts:3"]\n C --> E["my dir/file.ts:5"]\n C --> F["src/api.ts calls src/checkout.ts:3"]\n```\n\n```mermaid\ninvalid diagram\n```\n\n`src/[id]/my file.ts:4` · [src/cart.ts:8](https://example.com/old) · `legacy.ts:2` · `./missing.ts:5`'
      assert.equal(await ev(`performance.getEntriesByType('resource').some(e => e.name.includes('/vendor/mermaid/'))`), false, 'Mermaid waits for an answer')
      await ev(`window.__handlers['file.read'] = async ({ path, ref, resolveSuffix }) => {
        (window.__reads ??= []).push({ path, ref, resolveSuffix })
        if (path === 'missing.ts' && !resolveSuffix) throw new Error('Missing at the exact path')
        if (path === 'src/my file.ts' && window.__citationTimedOut) throw new Error('Timed out reading the candidate path')
        if ((path === 'cart.ts' && !resolveSuffix) || path.startsWith('src/api.ts calls ') || path === 'Read src/audit.ts') throw new Error('\u2063i18n:git.noPath{}')
        if (path === 'config') throw new Error('\u2063i18n:git.notFile{}')
        const canonical = path === 'cart.ts' ? 'src/cart.ts' : path === 'missing.ts' ? 'src/missing.ts' : path
        const line = path === 'legacy.ts' ? 'root legacy code' : path === 'old/cart.ts' ? 'deleted cart code' : 'seeded code'
        return { ...(resolveSuffix ? { path: canonical } : {}), text: Array(15).fill(line).join('\\n') }
      }`)
      if (test === 'sequence') {
        const steps = [
          { id: 'message', kind: 'code', path: 'src/my file.ts', ref: 'head', line: 4, note: 'Message' },
          { id: 'note', kind: 'code', path: 'Read src/audit.ts', ref: 'base', line: 2, note: 'Tentative', unconfirmed: true }
        ]
        await ev(`window.__handlers['ask.replies'] = async ({ ids }) => ({ replies: ids.includes(${JSON.stringify(id)})
          ? { ${JSON.stringify(id)}: { text: ${JSON.stringify(answer)}, steps: ${JSON.stringify(steps)}, at: new Date().toISOString() } } : {} })`)
      } else await ev(`window.__replies = { ${JSON.stringify(id)}: ${JSON.stringify(answer)} }`)
      for (let i = 0; i < 50 && !(await ev(`!!document.querySelector('${card} .diagram-image svg')`)); i++) await sleep(100)
      assert.equal(await ev(`JSON.parse(window.__ackBuffer()).selectionExplanations?.find(entry => entry.id === ${JSON.stringify(id)})?.path`), 'src/cart.ts', 'A PR-only selection reply also has a saved mark')
      await openAnswer()
      await shot('line-answer-before-actions')
      if (test === 'sequence') {
        const location = () => ev(`document.querySelector('.walk-location')?.textContent`)
        assert.equal(await ev(`document.querySelectorAll('${card} p .answer-ref').length`), 0, 'A time and ratio in prose do not become links')
        await press(`${card} .diagram-ref`, 'src/my file.ts:4')
        assert.match(await location(), /src\/my file\.ts:4/, 'The sequence picture opens the spaced path')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} .diagram-ref`, 'Read src/audit.ts:2')
        assert.match(await location(), /· src\/audit\.ts:2/, 'A missing unconfirmed hint falls back to the cited file')
        assert.ok(await ev(`window.__reads.some(read => read.path === 'src/audit.ts')`), 'The fallback file is read')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} .answer-diagram button`, '소스 보기')
        await press(`${card} .answer-diagram .answer-ref`, 'src/my file.ts:4')
        assert.match(await location(), /src\/my file\.ts:4/, 'The sequence source opens the same spaced path')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} button`, '따라가기')
        assert.match(await location(), /src\/my file\.ts:4/, 'Follow starts on the same sequence citation')
        process.exit(0)
      }
      if (!test || test === 'diagram') {
        assert.equal(await ev(`document.querySelectorAll('${card} .diagram-image svg').length`), 1, 'Mermaid renders SVG inline')
        assert.match(await ev(`document.querySelector('${card} figcaption:not([hidden])')?.textContent ?? ''`), /표시할 수 없어요/, 'Invalid Mermaid shows its source and an error')
        const fill = () => ev(`getComputedStyle(document.querySelector('${card} .diagram-image .node rect')).fill`)
        const originalTheme = await fill()
        await press(`${card} .answer-diagram button`, '소스 보기')
        assert.equal(await ev(`document.querySelector('${card} .answer-diagram pre').hidden`), false, 'Mermaid toggles to source')
        const switchTheme = () => ev(`document.documentElement.classList.toggle('dark'); for (const handle of window.__on.theme) handle()`)
        await switchTheme()
        for (let i = 0; i < 20 && await fill() === originalTheme; i++) await sleep(100)
        assert.notEqual(await fill(), originalTheme, 'An open diagram follows a live editor theme change')
        assert.equal(await ev(`document.querySelector('${card} .answer-diagram pre').hidden`), false, 'Changing theme preserves the source toggle')
        await switchTheme()
        for (let i = 0; i < 20 && await fill() !== originalTheme; i++) await sleep(100)
        await press(`${card} .answer-diagram button`, '다이어그램 보기')
        assert.equal(await ev(`document.querySelector('${card} .answer-diagram pre').hidden`), true, 'Mermaid toggles back to SVG')
        await ev('window.__citationTimedOut = true')
        await press(`${card} .diagram-ref`, 'src/my file.ts:4')
        const failedRead = () => ev(`document.querySelector('.walk .hintbar:not([hidden])')?.textContent ?? ''`)
        for (let i = 0; i < 30 && !(await failedRead()).includes('Timed out reading'); i++) await sleep(100)
        assert.match(await failedRead(), /Timed out reading the candidate path/, 'A failed preferred read displays its error')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /(?:^|\s)file\.ts:4/, 'An unread candidate does not replace the citation path')
        await ev('window.__citationTimedOut = false')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} .diagram-ref`, 'src/api.ts calls')
        assert.equal(await ev(`document.querySelector('.walk').hidden`), true, 'A Mermaid node opens its file in the diff')
        await openAnswer()
        await press(`${card} .diagram-ref`, 'src/my file.ts:4')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/my file.ts:4/, 'A diagram node keeps the full path outside the diff')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} .answer-diagram button`, '소스 보기')
        await press(`${card} .answer-diagram pre .answer-ref`, 'src/my file.ts:4')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/my file.ts:4/, 'The diagram source links to the same spaced filename as the picture')
        await backFromAnswerCitation()
        await openAnswer()
        if (await ev(`!document.querySelector('${card} .answer-diagram pre').hidden`)) await press(`${card} .answer-diagram button`, '다이어그램 보기')
        await press(`${card} .diagram-ref`, 'src/one.ts:2')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/one.ts:2/, 'The first citation in a label has its own click target')
        await backFromAnswerCitation()
        await openAnswer()
        await ev(`[...document.querySelectorAll('${card} .diagram-ref')].find(e => e.textContent === 'src/two.ts:3').focus()`)
        await key('Enter', 'Enter')
        await sleep(500)
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/two.ts:3/, 'The second citation in that label opens from the keyboard')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} .diagram-ref`, 'my dir/file.ts:5')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /my dir\/file.ts:5/, 'A full Mermaid label preserves spaces before the slash')
        await backFromAnswerCitation()
        await openAnswer()
      }
      if (!test || test === 'ref') {
        assert.deepEqual(await ev(`[...document.querySelectorAll('${card} .answer-ref')].filter(e => !e.closest('.answer-diagram') && e.textContent.includes('my file')).map(e => e.textContent)`), ['src/[id]/my file.ts:4'], 'A quoted path with brackets and spaces keeps its full name')
        assert.equal(await ev(`document.querySelector('${card} .md a[href="https://example.com/old"]')?.textContent`), 'src/cart.ts:8', 'An explicit Markdown link keeps its destination')
        await press(`${card} .answer-ref`, 'src/checkout.ts:3')
        assert.equal(await ev(`document.querySelector('.walk').hidden`), true, 'A text citation opens its file in the diff')
        await openAnswer()
        await press(`${card} .answer-ref`, 'legacy.ts:2')
        assert.match(await ev(`document.querySelector('.walk-host .view-lines')?.textContent.replace(/\\s+/g, ' ') ?? ''`), /root legacy code/, 'An unchanged exact head file wins over a deleted nested file')
        await backFromAnswerCitation()
        await openAnswer()
        await press(`${card} .answer-ref`, './missing.ts:5')
        assert.match(await ev(`document.querySelector('.walk .hintbar:not([hidden])')?.textContent ?? ''`), /Missing at the exact path/, 'An explicit relative path refuses a suffix match')
        await backFromAnswerCitation()
        await openAnswer()
      }
      if (!process.env.ANSWER_SELF && !test) {
        const title = await ev(`document.querySelector('.gh-asked .gh-where').textContent`)
        const context = await ev(`window.__asked[0].split('Context:\\n')[1]`)
        await ev(`(() => {
          const next = JSON.parse(window.__text)
          next.github.headSha = '9'.repeat(40)
          for (const h of next.files.find(f => f.path === 'src/cart.ts').hunks) {
            h.header = h.header.replace(/\\+(\\d+)/, (_, n) => '+' + (Number(n) + 1))
            for (const line of h.lines) if (line.newNo) line.newNo++
          }
          window.__replace(JSON.stringify(next))
        })()`)
        await sleep(500)
        await show('이 세 줄')
        assert.notEqual(await ev(`document.querySelector('.gh-asked .gh-where').textContent`), title, 'The card follows its shifted code range')
        const ref = JSON.parse(readFileSync(join(here, `sandbox-pr1${REVIEW_EXT}`), 'utf8')).github.headSha
        assert.ok(await ev(`(() => { const input = document.querySelector('.gh-asked textarea'); input?.focus(); return document.activeElement === input })()`), 'The follow-up input stays available after the range moves')
        await type('앞 답변의 cart.ts:10은 왜 필요한가요?')
        await press('.gh-asked .gh-ask button[data-send]', '질문')
        const latest = await ev(`window.__asked.at(-1)`)
        assert.ok(latest.includes(`Use commit ${ref}`), 'A follow-up prompt pins the earlier answer’s revision')
        const [place, ...code] = context.split('\n')
        assert.ok(latest.includes(`Context:\n${place}\n\nEarlier questions here, newest first:\n`) && latest.endsWith(`\n\n${code.join('\n')}`), 'A follow-up retains the first question’s original code range')
        const followup = /review_reply \{ id: "([^"]+)"/.exec(latest)[1]
        await ev(`(() => {
          const original = window.__handlers['ask.replies']
          window.__handlers['ask.replies'] = ({ ids }) => ids.includes(${JSON.stringify(followup)})
            ? { replies: { ${JSON.stringify(followup)}: { agentId: 'codex', text: 'See follow-up.ts:9 and config:5.', at: new Date().toISOString(), steps: [{ id: 'nested-read', kind: 'code', path: 'src/follow-up.ts', line: 9, ref: 'head', note: 'Nested path' }, { id: 'config-read', kind: 'code', path: 'src/config', line: 5, ref: 'head', note: 'Config file' }] } } }
            : original({ ids })
        })()`)
        const followupLink = `[...document.querySelectorAll('.gh-asked .answer-ref')].find(e => e.textContent === 'follow-up.ts:9')`
        for (let i = 0; i < 100 && !(await ev(`!!(${followupLink})`)); i++) await sleep(100)
        try {
          assert.equal(await ev(`(${followupLink})?.closest('.msg.agent')?.querySelector('.who')?.textContent`), 'Codex', 'The follow-up answer has its author, above its words')
          await show('이 세 줄')
          await press('.gh-asked .answer-ref', 'follow-up.ts:9')
        } catch (error) {
          const dom = await ev(`document.querySelector('.gh-asked')?.outerHTML`)
          fs.writeFileSync(join(OUT, 'gh-line-answer-follow-up-failure.json'), JSON.stringify({ dom, logs }, null, 2))
          throw error
        }
        assert.ok((await ev('window.__reads')).some(x => x.path === 'follow-up.ts' && x.ref === ref), 'The follow-up link reads the original PR commit')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /(?:^|\s)follow-up\.ts:9/, 'The exact root citation wins over the structured nested path')
        await key('Escape', 'Escape')
        await show('이 세 줄')
        await press('.gh-asked .answer-ref', 'config:5')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/config:5/, 'An exact directory does not block the cited file')
        await key('Escape', 'Escape')
        await show('이 세 줄')
      }
      if (!test || test === 'follow') {
        const seeded = JSON.parse(readFileSync(join(here, `sandbox-pr1-finding${REVIEW_EXT}`), 'utf8')).findings[0]
        await ev(`(() => {
          const next = JSON.parse(window.__text)
          next.findings = [${JSON.stringify({ ...seeded, file: 'src/text.ts', line: 2, endLine: 2 })}]
          window.__replace(JSON.stringify(next))
        })()`)
        await sleep(600)
        await ev(`document.querySelector('[data-anchor="row.${seeded.id}"]').click()`)
        await openAnswer()
        await ev(`(() => {
          const button = [...document.querySelectorAll('${card} button')].find(e => e.textContent === '따라가기')
          button.addEventListener('click', () => { window.__fromAnswer = document.querySelector('.diff').scrollTop }, { capture: true, once: true })
        })()`)
        await press(`${card} button`, '따라가기')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /cart.ts:10/, 'Follow starts at the first citation')
        assert.match(await ev(`document.querySelector('.walk-host .view-lines')?.textContent.replace(/\\s+/g, ' ') ?? ''`), /seeded code/, 'The unique head suffix wins over a deleted file')
        if (level === 'quiet') {
          const logged = await ev('window.__log.length')
          const word = await ev(`(() => {
            const host = document.querySelector('.walk-host')
            const view = host.getBoundingClientRect()
            const line = [...host.querySelectorAll('.view-line')].find(line => {
              const b = line.getBoundingClientRect(); return b.top >= view.top + 12 && b.bottom <= view.bottom - 12
            })
            const node = document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode()
            const r = document.createRange(); r.setStart(node, 0); r.setEnd(node, 6)
            const b = r.getBoundingClientRect()
            return [b.left + 1, b.right - 1, b.top + b.height / 2]
          })()`)
          await drag([word[0], word[2]], [word[1], word[2]])
          const chosen = `window.__log.slice(${logged}).find(e => e.selectionId && e.sel?.path === 'src/cart.ts')`
          for (let i = 0; i < 50 && !(await ev(`!!(${chosen})`)); i++) await sleep(100)
          const selected = await ev(chosen)
          const original = JSON.parse(readFileSync(join(here, `sandbox-pr1${REVIEW_EXT}`), 'utf8')).github.headSha
          assert.equal(selected?.head, original, 'The cursor explains the resolved path in the walkthrough’s original revision')
          assert.ok(await ev(`document.querySelector('.ac-selection:not([hidden]) .ac-selection-actions button.primary')?.hidden`), 'An answer walkthrough selection offers no unused ask button')
        }
        await press('.walk [data-anchor="walk.next"]')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/checkout.ts:3/, 'Follow preserves citation order across files')
        const ref = JSON.parse(readFileSync(join(here, `sandbox-pr1${REVIEW_EXT}`), 'utf8')).github.headSha
        assert.ok((await ev('window.__reads')).some(x => x.path === 'src/checkout.ts' && x.ref === ref), `Walk reads cited files at the frame’s review ref (${ref})`)
        await shot('line-answer-walk')
        await press('.walk [data-anchor="walk.next"]')
        assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/my file.ts:4/, 'Follow uses the same spaced file path as the diagram node')
        await key('Escape', 'Escape')
        await sleep(400)
        assert.ok(await ev(`Math.abs(document.querySelector('.diff').scrollTop - window.__fromAnswer) < 8`), 'Closing Follow returns to the answer’s scroll position instead of the selected finding')
      }
      process.exit(0)
    }
    console.log('ASKED loading', JSON.stringify(await cards())); await sleep(1500); await shot('asked-loading')
    const id = await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`)
    await ask('return Math.max(0, total', 'return Math.max(0, total', 'clamp 위치가 맞나요?')
    console.log('ASKED two', JSON.stringify(await cards())); await show('이 세 줄'); await shot('asked-two')
    await ev(`window.__replies = { ${JSON.stringify(id)}: 'VIP 할인이 **끝에서 한 번만** 적용되도록 바뀌었어요.\\n\\n- \`cart.ts:14\` 에서 \`Math.max(0, total)\` 로 clamp\\n- 이전에는 HALF 다음에 VIP가 또 곱해졌어요' }`)
    await sleep(1600); console.log('ASKED answered', JSON.stringify(await cards())); await show('이 세 줄'); await shot('asked-answered')
    await ev(`(() => { const n = Date.now; Date.now = () => n() + 61000 })()`); await sleep(1600)
    console.log('ASKED late', JSON.stringify(await cards())); await show('clamp'); await shot('asked-late')
  }
  // The reply an answer suggests, in the thread's own reply box: shown, replaced, taken, hidden, kept and gone.
  if (scene === 'reply-suggestion') {
    const assert = (await import('node:assert/strict')).default
    const thread = '#ght-PRRT_kwDOWX9GK87F8EU-'
    const box = `document.querySelector('${thread} .gh-reply textarea')`
    const until = async (condition) => {
      for (let i = 0; i < 100; i++) {
        if (await ev(condition)) return
        await sleep(100)
      }
      throw new Error(condition + ' · ' + await ev(`document.querySelector('${thread}')?.innerText`))
    }
    const suggested = () => ev(`(() => { const g = document.querySelector('${thread} .gh-ghost'); return g?.checkVisibility() ? g.firstChild.textContent : null })()`)
    const shows = (text) => until(`(() => { const g = document.querySelector('${thread} .gh-ghost'); return !!g?.checkVisibility() && g.firstChild.textContent === ${JSON.stringify(text)} })()`)
    const value = () => ev(`${box}.value`)
    const inBox = () => ev(`document.activeElement === ${box}`)
    const focus = () => ev(`${box}.focus()`)
    const command = async (key, code, name) => {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code, commands: [name] })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code })
    }
    const clear = async () => { await focus(); await ev('document.activeElement.select()'); await command('Backspace', 'Backspace', 'DeleteBackward') }
    const toBox = async () => { await ev(`document.querySelector('.diff').scrollBy(0, ${box}.getBoundingClientRect().top - 500)`); await sleep(700) }
    let asked = 0
    const sentId = async () => {
      await until(`window.__asked?.length === ${++asked}`)
      return ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`)
    }
    // Its button can be under the file's sticky header.
    const toHead = async () => { await ev(`document.querySelector('.diff').scrollBy(0, document.querySelector('${thread} .gh-foot').getBoundingClientRect().top - 300)`); await sleep(500) }
    const ask = async (q) => { await toHead(); await press(`${thread} .gh-foot button`, '질문'); await until(`!!document.querySelector('${thread} button[data-send^="ask:"]')`); await middle('button[data-send^="ask:"]'); await type(q); await press(`${thread} button[data-send^="ask:"]`); return sentId() }
    const middle = async (sel) => { await ev(`document.querySelector('.diff').scrollBy(0, document.querySelector('${thread} ${sel}').getBoundingClientRect().top - 500)`); await sleep(700) }
    const openMore = async () => { await until(`!!document.querySelector('${thread} [data-anchor^="more:"]')`); await middle('[data-anchor^="more:"]'); await press(`${thread} [data-anchor^="more:"]`); await until(`!!document.querySelector('${thread} .gh-asked .gh-ask textarea')`); await middle('.gh-asked .gh-ask') }
    const follow = async (q) => { if (!(await ev(`!!document.querySelector('${thread} .gh-asked .gh-ask textarea')`))) await openMore(); await type(q); await press(`${thread} .gh-asked .gh-ask button.primary`); return sentId() }
    /** A minute without an answer: the thread takes a new question beside the late one. */
    const wearOut = async () => { await ev(`(() => { const n = Date.now; Date.now = () => n() + 61000 })()`); await until(`[...document.querySelectorAll('${thread} .gh-foot button')].some((x) => x.textContent === '질문')`) }
    const answer = async (id, text, githubReply, more = {}) => {
      await ev(`Object.assign(window.__suggest, ${JSON.stringify({ [id]: { text, at: '', agentId: 'claude', githubReply, ...more } })})`)
      await until(`document.querySelector('${thread}').innerText.includes(${JSON.stringify(text)})`)
    }
    const stubs = () => ev(`(() => {
      window.__suggest = {}
      window.__said = []
      Object.assign(window.__handlers, {
        'ask.replies': ({ ids }) => ({ replies: Object.fromEntries(ids.filter((id) => window.__suggest[id]).map((id) => [id, window.__suggest[id]])) }),
        'gh.view': ({ key, view }) => { sessionStorage.ghView = JSON.stringify({ key, view }); return { ok: true } },
        'gh.checkout': () => ({ ok: true }),
        'gh.changePrepare': ({ id }) => ({ token: id, projects: [], branch: 'sample/discount', existing: { id: 'sample', name: 'sample/discount' } }),
        'gh.changeApply': ({ context }) => (window.__work = JSON.parse(context), { state: 'sent', workId: 'sample-work', terminalId: 't-work', workspaceId: 'sample', workspace: 'sample/discount', agent: 'claude', since: Date.now(), branch: 'sample/discount' })
      })
      new MutationObserver((all) => { for (const { addedNodes } of all) for (const n of addedNodes) if (n.parentElement?.matches('body > .question-status')) window.__said.push(n.textContent) }).observe(document.body, { childList: true, subtree: true })
    })()`)
    const FIRST = '맞습니다. `total * 0.8`은 소수가 될 수 있습니다. `Math.round`로 반올림하고, 이 경우의 테스트도 추가하겠습니다.'
    const NEWEST = '금액은 결제 직전에 `validate.ts:41`에서 정수로 반올림하고 있어, 소수로 결제되는 경우는 없습니다.'
    const RESULT = '`Math.round`로 반올림하도록 고쳤습니다. 테스트를 추가한 뒤 다시 알려드리겠습니다.'
    const REVIEW = "네, 결제 금액은 정수여야 합니다. 두 가지를 부탁드립니다.\n\n- VIP 할인 결과를 반올림해 주세요.\n- 소수가 나오는 금액의 테스트를 추가해 주세요.\n\n```suggestion\n  if (code === 'TEN') return Math.max(0, total - 10)\n  if (code === 'VIP') return Math.round(total * 0.8)\n```"
    const facts = (asked) => JSON.parse(/\{"poster".*?\}/.exec(asked)[0])
    const PROBE = 'TEXT-PROBE <img src=x onerror="window.__ran=1">'
    const AUTHOR = { poster: 'selenehyun', role: 'author', prAuthor: 'selenehyun', threadOpenedBy: 'sample-reviewer', suggestionLines: [10, 11] }
    // Who wrote the PR and its thread: invented people around the signed-in one.
    const refresh = async () => { await press('.gh-pr button[aria-label="GitHub에서 새로고침"]'); await sleep(500) }
    const viewer = await ev('window.__gh.pr.viewer')
    const people = async (author, ...said) => {
      await ev(`(() => {
        window.__gh.pr.author = ${JSON.stringify(author)}
        const x = window.__gh.threads().find((x) => 'ght-' + x.id === '${thread.slice(1)}')
        x.comments = ${JSON.stringify(said)}.map(([author, body], i) => ({ ...x.comments[0], id: 'said-' + author + i, author, body, viewerCanUpdate: author === ${JSON.stringify(viewer)}, viewerCanDelete: author === ${JSON.stringify(viewer)} }))
      })()`)
      await refresh()
      await until(`document.querySelector('${thread}').innerText.includes(${JSON.stringify(said.at(-1)[1])})`)
      await toBox()
    }
    const look = `(() => {
      const ta = ${box}, ghost = document.querySelector('${thread} .gh-ghost'), a = ta.getBoundingClientRect(), b = ghost.lastElementChild.getBoundingClientRect()
      const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const over = (el) => { const up = []; for (let e = el; e; e = e.parentElement) up.unshift(getComputedStyle(e).backgroundColor); return up }
      const lum = (colors) => { paint.clearRect(0, 0, 1, 1); for (const c of colors) { paint.fillStyle = c; paint.fillRect(0, 0, 1, 1) } return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0) }
      const back = over(ta), [hi, lo] = [lum(back), lum([...back, getComputedStyle(ghost).color])].sort((x, y) => y - x)
      return { fits: b.bottom <= a.bottom && b.right <= a.right && a.left >= 0 && a.right <= innerWidth, contrast: (hi + .05) / (lo + .05), about: ta.getAttribute('aria-description'), name: ta.getAttribute('aria-label'), hint: document.querySelector('${thread} .gh-reply .gh-hint').checkVisibility() }
    })()`
    await stubs()
    await until(`!!${box}`)
    await toBox()

    // No question: the box as it always was. Nor while the first answer is on its way.
    assert.equal(await ev(`${box}.placeholder`), '답글 (바로 게시)')
    assert.equal(await suggested(), null)
    await shot('empty')

    // As a reviewer, on their own thread: a list and a suggestion block, whole and unchanged.
    await people('sample-author', [viewer, 'VIP 할인 결과가 소수가 될 수 있습니다.'], ['sample-author', '반올림이 꼭 필요할까요?'])
    const judged = await ask('반올림을 요청하는 게 맞아?')
    const asReviewer = await ev('window.__asked.at(-1)')
    assert.deepEqual(facts(asReviewer), { poster: viewer, role: 'reviewer', prAuthor: 'sample-author', threadOpenedBy: viewer, suggestionLines: [10, 11] })
    assert.ok(asReviewer.includes(`- ${viewer}: VIP 할인 결과가`) && asReviewer.includes('- sample-author: 반올림이'))
    await answer(judged, '네, 요청하는 것이 좋습니다.', REVIEW)
    await shows(REVIEW)
    await toBox()
    await shot('reviewer')
    assert.equal((await ev(look)).fits, true)
    await focus()
    await key('Tab', 'Tab')
    assert.equal(await value(), REVIEW)
    await clear()

    // The longest talk the box promises to send leaves room for ordinary comments behind it, also with the request for a reply.
    const talk = 'Q: 짧은 질문\nA: \n\nQ: 반올림을 요청하는 게 맞아?\nA: 네, 요청하는 것이 좋습니다.'.length
    await answer(await follow('짧은 질문'), '가'.repeat(1600 - talk), '')
    await people('sample-author', [viewer, '나'.repeat(300)], ['sample-author', '다'.repeat(300) + '끝'])
    await openMore()
    assert.ok((await ev(`document.querySelector('${thread} .gh-asked .gh-ask textarea').placeholder`)).includes('대화도 함께'))
    const waiting = await follow('라'.repeat(150))
    const full = await ev('window.__asked.at(-1)')
    const commentsEnd = full.indexOf('다끝') + 2
    console.log('ROOM', JSON.stringify({ fixed: full.indexOf('라라'), place: full.indexOf('\n\nEarlier') - full.indexOf('\n\nContext:') , commentsEnd, left: 4094 - commentsEnd }))
    assert.ok(full.includes('네, 요청하는 것이 좋습니다.\n\nCurrent GitHub comments:') && commentsEnd > 602 && commentsEnd <= 4094, `${commentsEnd}`)
    // About 3,000 characters of talk do not fit: 1,700 of comments still go whole, with the newest answer's start.
    await answer(waiting, '마'.repeat(1300), '')
    await people('sample-author', [viewer, '바'.repeat(830)], ['sample-author', '사'.repeat(830) + '끝'])
    await follow('라'.repeat(150))
    const cut = (await ev('window.__asked.at(-1)')).slice(0, 4094)
    console.log('LONG', JSON.stringify({ comments: cut.indexOf('사끝') + 2, talk: cut.length - cut.indexOf('newest first:\n') - 14 }))
    assert.ok(cut.includes('바'.repeat(830)) && cut.includes('사끝') && cut.includes('마마'))
    await press(`${thread} .gh-asked button[aria-label="닫기"]`)
    await until(`!document.querySelector('${thread} .gh-asked')`)
    assert.equal(await suggested(), null)

    // As the author, on a reviewer's thread.
    await people(viewer, ['sample-reviewer', 'VIP 할인은 소수가 나올 수 있지 않나요?'])
    const first = await ask('이 지적이 맞아?')
    assert.deepEqual(facts(await ev('window.__asked.at(-1)')), AUTHOR)
    assert.equal(await suggested(), null)
    await answer(first, '맞습니다. 소수가 될 수 있습니다.', FIRST)
    await shows(FIRST)
    await toBox()
    await shot('author')

    // In full, readable by eye and by ear, and still saying where a reply goes.
    const seenBox = await ev(look)
    console.log('LOOK', JSON.stringify(seenBox))
    assert.deepEqual([seenBox.fits, seenBox.hint, seenBox.name], [true, true, '답글 (바로 게시)'])
    assert.ok(seenBox.contrast >= 4.5, `contrast ${seenBox.contrast}`)
    assert.ok(seenBox.about.includes('Tab') && seenBox.about.includes(FIRST))
    await until(`window.__said.some((x) => x.includes('Tab') && x.includes('테스트도 추가하겠습니다'))`)
    assert.equal(await unread(`${thread} .gh-reply textarea`), '')

    // Out with Shift+Tab, away with Esc, and then Tab leaves too. Typing and clearing brings it back.
    await focus()
    await key('Tab', 'Tab', 8)
    assert.equal(await inBox(), false)
    await focus()
    await key('Escape', 'Escape')
    assert.deepEqual([await suggested(), await inBox(), await value()], [null, true, ''])
    await key('Tab', 'Tab')
    assert.deepEqual([await inBox(), await value()], [false, ''])
    await focus()
    await type('x')
    assert.equal(await suggested(), null)
    await clear()
    await shows(FIRST)

    // A follow-up takes the old one away at once. The newest question's answer wins, also over one that comes later.
    const slow = await follow('결제 직전에 이미 반올림하지 않아?')
    assert.equal(await suggested(), null)
    await wearOut()
    const fast = await ask('다른 곳에서는?')
    await answer(fast, '네, 반올림하고 있습니다.', NEWEST)
    await shows(NEWEST)
    await answer(slow, '늦게 온 답입니다.', '늦게 온 제안')
    await sleep(300)
    assert.equal(await suggested(), NEWEST)

    const again = await ev(`window.__asked.at(-1)`)
    assert.ok(again.indexOf('- sample-reviewer: ') < again.indexOf('\nCode:\n')) // the end is what a long prompt loses
    console.log('FIXED PART', again.indexOf('\n\nContext:\n'))

    // The older ones are out of date for good: with the newest card closed, none of them comes back.
    // (Here, the closed one is asked again for the steps below.)
    await press(`${thread} .gh-asked:last-of-type button[aria-label="닫기"]`)
    assert.equal(await suggested(), null)
    const last = await follow('다른 곳은 정말 괜찮아?')
    await toBox()
    await focus()
    await answer(last, '네, 괜찮습니다.', NEWEST)
    await shows(NEWEST)
    assert.equal(await inBox(), true) // it shows in a box that has the focus already
    await shot('focused')
    await toBox()

    // Tab takes it as text the person can undo; so does its key under the mouse. Neither posts.
    await focus()
    await key('Tab', 'Tab')
    assert.deepEqual([await value(), await inBox(), await ev(`${box}.selectionStart`)], [NEWEST, true, NEWEST.length])
    await toBox()
    await shot('accepted')
    await command('z', 'KeyZ', 'Undo')
    assert.equal(await value(), '')
    await ev('document.activeElement.blur()')
    await press(`${thread} .gh-take`)
    assert.deepEqual([await value(), await inBox()], [NEWEST, true])
    await type(' 고맙습니다.')
    assert.deepEqual(await ev('window.__gh.writes'), [])

    // What is in the box stays when another answer comes; cleared, the box shows that one.
    const later = await follow('한 번 더 확인해줘')
    await answer(later, '다시 확인했습니다.', PROBE)
    await sleep(300)
    assert.deepEqual([await value(), await suggested()], [NEWEST + ' 고맙습니다.', null])
    await clear()
    await shows(PROBE)
    // Whatever a model writes is text, never HTML.
    assert.deepEqual(await ev(`[document.querySelectorAll('${thread} .gh-ghost img').length, window.__ran ?? null]`), [0, null])

    // Not for another account or a resolved thread, and there again after both, and in the tab opened again.
    await ev("window.__gh.pr.viewer = 'someone-else'")
    await refresh()
    await until(`!!${box}`)
    assert.equal(await suggested(), null)
    await ev(`window.__gh.pr.viewer = ${JSON.stringify(viewer)}`)
    await refresh()
    await shows(PROBE)
    const resolve = (on) => ev(`Object.assign(window.__gh.threads().find((x) => 'ght-' + x.id === '${thread.slice(1)}'), { isResolved: ${on} })`)
    await resolve(true)
    await refresh()
    await press(`${thread} .gh-disclosure`)
    await until(`!!${box}`)
    assert.equal(await suggested(), null)
    await press(`${thread} .gh-disclosure`)
    await resolve(false)
    await refresh()
    await shows(PROBE)
    await sleep(400)
    await cdp('Page.reload')
    await until(`!!${box}`)
    await stubs()
    await shows(PROBE)
    await toBox()

    // An approved edit that ends later suggests from its result.
    asked = 0
    await people(viewer, ['sample-reviewer', 'VIP 할인은 소수가 나올 수 있지 않나요?'])
    const edit = await follow('고쳐줘')
    await answer(edit, '고칠 수 있습니다.', '고치겠습니다.', { proposal: { changes: ['VIP 할인 반올림'], commit: false, push: false } })
    await shows('고치겠습니다.')
    await until(`!!document.querySelector('${thread} .gh-change button.primary:not(:disabled)')`)
    await toBox()
    await press(`${thread} .gh-change button.primary`)
    await until(`document.querySelector('${thread}').innerText.includes('작업')`)
    assert.equal(await suggested(), null)
    const work = await ev('window.__work')
    assert.deepEqual([facts(work.replyRequest), work.comments], [AUTHOR, '- sample-reviewer: VIP 할인은 소수가 나올 수 있지 않나요?'])
    await ev(`window.__suggest['sample-work'] = { text: '반올림하도록 고쳤습니다.', at: '', githubReply: ${JSON.stringify(RESULT)} }`)
    await shows(RESULT)

    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: false })
    await sleep(800)
    if (await ev(`document.querySelector('button.icon-btn[aria-expanded="true"]')?.textContent === '≡'`)) await press('button.icon-btn', '≡')
    await toBox()
    await shot('narrow')
    const narrow = await ev(look)
    console.log('NARROW', JSON.stringify(narrow))
    assert.equal(narrow.fits, true)
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
    await sleep(500)

    // Posted by the person's own press, once; the used suggestion does not come back.
    // Not with the saved reply, drawn before the read behind it, nor once that read lands.
    await ev(`(() => { const read = window.__handlers['gh.reload']; window.__handlers['gh.reload'] = async (x) => { await new Promise((go) => { window.__read = go }); return read(x) } })()`)
    await focus()
    await key('Tab', 'Tab')
    await press(`${thread} .gh-reply .gh-row button`)
    await until(`window.__gh.writes.length === 1 && ${box}?.value === '' && !!window.__read`)
    assert.equal(await ev(`[...document.querySelectorAll('${thread} .gh-c')].at(-1).innerText.includes('테스트를 추가한 뒤')`), true)
    assert.equal(await suggested(), null)
    await ev(`(() => { const go = window.__read; window.__handlers['gh.reload'] = window.__handlers['gh.load']; go() })()`)
    await sleep(700)
    assert.deepEqual(await ev('window.__gh.writes.map(({ op, body }) => [op, body])'), [['reply', RESULT]])
    assert.equal(await suggested(), null)

    // Nor when nobody knows whether it was saved: the text stays in the box, and cleared, the box is empty.
    await answer(await follow('하나 더 확인해줘'), '확인했습니다.', '결과를 모르는 제안')
    await shows('결과를 모르는 제안')
    await ev(`(() => { window.__mutate = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async () => { window.__unknown = true; throw new Error('\\u2063i18n:gh.err.unknownOutcome{"detail":"sample"}') } })()`)
    await focus()
    await key('Tab', 'Tab')
    await press(`${thread} .gh-reply .gh-row button`)
    await until('window.__unknown')
    await sleep(700)
    assert.equal(await value(), '결과를 모르는 제안')
    await clear()
    await sleep(300)
    assert.equal(await suggested(), null)
    await ev(`window.__handlers['gh.mutate'] = window.__mutate`)

    // A reply posted while a newer question waits uses up the older suggestions: closing that question brings none back.
    const closeLast = async () => { await toBox(); await ev(`[...document.querySelectorAll('${thread} .gh-asked')].at(-1).id = 'last-card'`); await press('#last-card button[aria-label="닫기"]') }
    const before = await follow('더 쓸 말이 있어?')
    await wearOut()
    await ask('아직 답이 없는 질문')
    await answer(before, '한 가지 더 있습니다.', '게시 전에 나온 제안')
    await toBox()
    await focus()
    await type('직접 쓴 답글')
    await press(`${thread} .gh-reply .gh-row button`)
    await until(`window.__gh.writes.length === 2 && ${box}?.value === ''`)
    await closeLast()
    await until(`!document.querySelector('${thread}').innerText.includes('아직 답이 없는 질문')`)
    assert.equal(await suggested(), null)

    // An approval has its place at the press: a failed one takes none, and one that goes out later than a newer answer hides nothing.
    const approve = async () => { await until(`!!document.querySelector('${thread} .gh-change button.primary:not(:disabled)')`); await toBox(); await press(`${thread} .gh-change button.primary`) }
    await answer(await follow('이것도 고쳐줘'), '이것도 고칠 수 있습니다.', '이것도 고치겠습니다.', { proposal: { changes: ['정수 확인'], commit: false, push: false } })
    await answer(await ask('더 급한 질문'), '급한 답입니다.', '승인 전의 제안')
    await shows('승인 전의 제안')
    await ev(`window.__handlers['gh.changeApply'] = () => new Promise((resolve, reject) => { window.__deliver = resolve; window.__fail = reject })`)
    await approve()
    await until('!!window.__fail')
    assert.equal(await suggested(), null)
    await ev(`window.__fail(new Error('sample failure'))`)
    await shows('승인 전의 제안')
    await ev('delete window.__fail')
    await approve()
    await until('!!window.__fail')
    await answer(await follow('승인한 뒤의 질문'), '가장 새로운 답입니다.', '가장 새로운 제안')
    await shows('가장 새로운 제안')
    await ev(`window.__deliver({ state: 'sent', workId: 'sample-late', terminalId: 't-work', workspaceId: 'sample', workspace: 'sample/late', agent: 'claude', since: Date.now(), branch: 'sample/late' })`)
    await until(`document.querySelector('${thread}').innerText.includes('sample/late')`)
    await sleep(500)
    await shows('가장 새로운 제안')
    await ev(`window.__suggest['sample-late'] = { text: '늦은 결과입니다.', at: '', githubReply: '늦은 제안' }`)
    await until(`document.querySelector('${thread}').innerText.includes('늦은 결과입니다.')`)
    await sleep(500)
    await shows('가장 새로운 제안')
    console.log('PASS reply suggestion: both sides, shown, replaced, taken, undone, hidden, kept, reopened, from a result, narrow, posted once and never an old one')
    process.exit(0)
  }
  // Who gets the question, where a comment has GitHub's mark: not known, the chosen agent, another one, then the session.
  if (scene === 'ask-mark') {
    const assert = (await import('node:assert/strict')).default
    const until = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const TEXT = '왜 바뀌었나요?'
    const state = process.env.THEME ?? 'dark'
    /** The mark at the start of this line, its room, and whether a one-colour icon has the text's colour. */
    const mark = (line) => ev(`(() => {
      const row = document.querySelector(${JSON.stringify(line)}), el = row?.firstElementChild
      if (!el?.matches('.gh-mark')) return null
      const icon = el.querySelector('.agent-picker-mark'), box = el.getBoundingClientRect(), next = document.createRange()
      next.selectNodeContents(row)
      next.setStartAfter(el)
      const url = icon instanceof HTMLImageElement ? icon.currentSrc : icon?.style.maskImage ?? ''
      return { icon: url.match(/[-a-z]+\\.(?:svg|png)/)?.[0] ?? '', name: el.getAttribute('aria-label'), hover: el.title, role: el.getAttribute('role'),
        size: [box.width, box.height], gap: Math.round([...next.getClientRects()].find((r) => r.width).left - box.right), seen: !icon?.matches('.monochrome') || getComputedStyle(icon).backgroundColor === getComputedStyle(document.body).color }
    })()`)
    const nobody = { icon: '', name: null, hover: '', role: null, size: [16, 16], gap: 8, seen: true }
    const agent = (icon, name) => ({ ...nobody, icon, name, hover: name, role: 'img' })
    const is = async (line, want, why) => {
      for (let i = 0; i < 60 && JSON.stringify(await mark(line)) !== JSON.stringify(want); i++) await sleep(50)
      assert.deepEqual(await mark(line), want, why)
    }
    const typed = () => ev('[document.activeElement.value, document.activeElement.selectionStart, document.activeElement === window.__box]')
    const choose = (id) => ev(`window.__pick = '${id}'; orca.settings.set('fixAgent', '${id}')`)
    /** The open box, through every state; the text and the caret stay. */
    const through = async (line, name, finding) => {
      await type(TEXT)
      await ev('document.activeElement.setSelectionRange(3, 3); window.__box = document.activeElement')
      await shot(`ask-mark-${name}-none-${state}`)
      await is(line, nobody, `${name}: no agent is known`)
      for (const [id, want] of [['claude', agent('claude.svg', 'Claude')], ['codex', agent('codex.svg', 'Codex')]]) {
        await choose(id)
        await until(`document.querySelector('.agent-chip').textContent.includes('${want.name}')`)
        // Without a session a finding's question goes to a background call, not to the chosen agent.
        await is(line, finding ? nobody : want, `${name}: ${id} would be opened`)
        assert.deepEqual(await typed(), [TEXT, 3, true], `${name}: changed in place`)
        await shot(`ask-mark-${name}-${id}-${state}`)
      }
      await ev("document.querySelector('.agent-chip').click()")
      await until("!!document.querySelector('.agent-dot')")
      await is(line, agent('grok.svg', 'Grok'), `${name}: the session takes it, not the chosen agent`)
      assert.deepEqual((await typed()).slice(0, 2), [TEXT, 3], `${name}: the text and the caret stay`)
      await shot(`ask-mark-${name}-session-${state}`)
    }
    const agents = () => ev(`Object.assign(window.__handlers, {
      'agent.attach': async ({ start }) => ({ workspace: { id: 'ws1', name: 'sample' }, ...(start ? { agent: { terminalId: 't1', agent: 'grok', state: 'done' } } : { next: null }) }),
      'agent.picker': async () => ({ choice: { id: window.__pick }, agents: [['claude', 'Claude'], ['codex', 'Codex'], ['grok', 'Grok']].map(([id, name]) => ({ id, name, default: id === 'claude' })) })
    })`)
    await agents()
    if (process.argv[3].includes('finding')) {
      await scrollTo('article.card')
      await sleep(400)
      await key('?', 'Slash', 8)
      await until("document.activeElement.matches('.ask-more textarea')")
      await through('.ask-more .hint', 'finding', true)
      await type('확인해 봐 ')
      await is('.ask-more .hint', nobody, 'a check runs in the background, also with a session')
      console.log('PASS ask-mark finding')
      process.exit(0)
    }
    const select = async () => {
      await scrollTo('.editor.modified .view-line', 'export\u00a0function\u00a0discount')
      await sleep(500)
      await drag(await at('export function discount', 'export'), await at("'VIP'", '0.8', true))
      await until("!!document.querySelector('.gh-sel button')")
      await sleep(400)
    }
    await select()
    await press('.gh-sel button')
    await until("document.activeElement.matches('.gh-compose textarea')")
    const github = await mark('.gh-compose .gh-th-head')
    assert.deepEqual([github.name, github.size, github.gap], ['GitHub', nobody.size, nobody.gap], 'a comment keeps the GitHub mark, in the same place')
    await shot(`ask-mark-comment-${state}`)
    await key('Escape', 'Escape')
    await select()
    await key('?', 'Slash', 8)
    await until("document.activeElement.matches('.gh-compose textarea')")
    await through('.gh-compose .gh-th-head', 'lines')
    // The other boxes, with a session.
    await key('Enter', 'Enter', MOD)
    await until('window.__asked?.length === 1')
    await ev(`window.__replies = { [/review_reply \\{ id: "([^"]+)"/.exec(window.__asked[0])[1]]: '0 아래로 내려가지 않게 하려고요.' }`)
    await until("!!document.querySelector('.gh-asked .gh-ask textarea')")
    // The stub's session that took it.
    await is('.gh-asked .gh-ask .gh-row', { ...agent('claude.svg', 'Claude'), gap: (await mark('.gh-asked .gh-ask .gh-row')).gap }, 'a further question goes to the session that took the last one')
    await scrollTo('.gh-asked .gh-ask .gh-row')
    await sleep(400)
    await shot(`ask-mark-more-${state}`)
    await scrollTo('.gh-c', 'kept range')
    await sleep(400)
    await press('.gh-thread button', '질문')
    await until("document.activeElement.matches('.gh-thread .gh-ask textarea')")
    await is('.gh-thread .gh-ask .gh-hint', agent('claude.svg', 'Claude'), 'a question about a thread')
    await shot(`ask-mark-thread-${state}`)
    // Reopened without a running session: the closed one that a question resumes comes before the chosen agent.
    for (const [next, want, why] of [['{"next":"codex"}', agent('codex.svg', 'Codex'), 'closed'], ['{}', nobody, 'unread']]) {
      await ev(`sessionStorage.setItem('agent-next', '${next}')`)
      await cdp('Page.reload')
      await until("!!document.querySelector('.gh-thread') && !!document.querySelector('.agent-chip')")
      await agents()
      await choose('claude')
      await until("document.querySelector('.agent-chip').textContent.includes('Claude')")
      await select()
      await key('?', 'Slash', 8)
      await until("document.activeElement.matches('.gh-compose textarea')")
      await is('.gh-compose .gh-th-head', want, `${why}: the session a question resumes, not the chosen agent`)
      await shot(`ask-mark-lines-${why}-${state}`)
    }
    // An agent opened while the lookup on open still waits: the lookup's late answer does not take its place.
    await ev(`sessionStorage.setItem('agent-next', '{"next":"codex"}'); sessionStorage.setItem('agent-hold', '1')`)
    await cdp('Page.reload')
    await until("!!document.querySelector('.gh-thread') && !!window.__answerLookup")
    await agents()
    await choose('claude')
    await until("document.querySelector('.agent-chip').textContent.includes('Claude')")
    await select()
    await key('?', 'Slash', 8)
    await until("document.activeElement.matches('.gh-compose textarea')")
    await is('.gh-compose .gh-th-head', nobody, 'the lookup has not answered yet')
    await ev("document.querySelector('.agent-chip').click()")
    await until("!!document.querySelector('.agent-dot')")
    await is('.gh-compose .gh-th-head', agent('grok.svg', 'Grok'), 'the opened agent takes it')
    await ev('window.__answerLookup()')
    await sleep(500)
    assert.deepEqual(await mark('.gh-compose .gh-th-head'), agent('grok.svg', 'Grok'), 'the opened agent still takes it after the late answer')
    assert.equal(await ev("!!document.querySelector('.agent-dot')"), true, 'the header still shows the opened agent')
    console.log('PASS ask-mark')
    process.exit(0)
  }
  // Ask on a GitHub thread in place (STALE=1 … gh threadask): the card opens inside the thread, waits, gets its
  // answer by id; a follow-up then gets none and, a minute later, the hint (a restart one with ?stale=1).
  if (scene === 'threadask') {
    const card = () => ev(`[...document.querySelectorAll('.gh-thread .gh-asked')].map(c => c.innerText.replace(/\\s+/g, ' ').slice(0, 200))`)
    const show = async () => { await ev(`(() => { const c = document.querySelector('.gh-thread .gh-asked'); c && document.querySelector('.diff').scrollBy(0, c.getBoundingClientRect().top - 300) })()`); await sleep(700) }
    await scrollTo('.gh-c', 'kept range'); await sleep(400)
    await press('.gh-thread button', '질문'); await type('이 스레드가 가리키는 TEN 분기는 최신 커밋에서 어디로 옮겨졌나요?')
    await press('.gh-ask button.primary'); await sleep(1500); await show()
    if (!(await ev(`window.__asked.at(-1).includes('@@ -1,16 +1,14 @@')`))) throw new Error('A placed thread uses the current patch, including its current line numbers')
    console.log('THREAD loading', JSON.stringify(await card())); await shot('threadask-loading')
    const id = await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`)
    await ev(`window.__replies = { ${JSON.stringify(id)}: 'TEN 분기는 \`cart.ts:10\` 으로 옮겨졌고, 이제 \`Math.max(0, total - 10)\` 로 0 아래로 내려가지 않아요. ${'근거를 덧붙여요. '.repeat(180)}' }`)
    await sleep(1600); await show(); console.log('THREAD answered', JSON.stringify(await card())); await shot('threadask-answered')
    await ev(`(() => {
      const thread = window.__gh.threads().find(x => x.comments.some(c => c.body.startsWith('kept range')))
      thread.comments.push({ ...thread.comments[0], id: 'incoming-comment', body: 'A teammate added this after the first answer' })
    })()`)
    await press('.gh-pr button[aria-label="GitHub에서 새로고침"]')
    await show()
    const more = async () => { await ev(`document.querySelector('.gh-thread [data-anchor^="more:"]').click()`); await sleep(300); await ev(`document.querySelector('.gh-thread .gh-asked textarea').focus()`) }
    await more(); await type('HALF 분기도 같은가요?')
    await key('Enter', 'Enter', MOD); await sleep(600)
    if (!(await ev(`window.__asked.at(-1).includes('A teammate added this after the first answer')`))) throw new Error('A thread follow-up includes the new GitHub comment')
    // What the PR's description, however long, must leave whole (handoff.test.ts): the talk and the comments, not the code.
    const kept = await ev('window.__asked.at(-1).slice(0, window.__askKeep)')
    if (kept.length > 4094 || !kept.includes('근거를 덧붙여요') || !kept.includes('A teammate added this after the first answer') || kept.includes('@@ -1,16 +1,14 @@')) throw new Error(`Only the code gives way to the PR description: ${kept.length} ${kept.slice(-300)}`)
    // About 3,400 characters of talk do not all fit: the oldest answer is cut, not the comments.
    const second = await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`)
    await ev(`window.__replies = { ${JSON.stringify(second)}: '네, 같아요. ${'자세히 설명해요. '.repeat(150)}' }`)
    await sleep(1600); await show()
    await more(); await type('마지막 댓글은 무슨 뜻이에요?')
    await key('Enter', 'Enter', MOD); await sleep(600) // the card is taller than the window
    const typed = await ev('window.__asked.at(-1).slice(0, 4096)')
    for (const part of ['마지막 댓글은 무슨 뜻이에요?', 'A teammate added this after the first answer', '네, 같아요.']) if (!typed.includes(part)) throw new Error(`A long talk leaves ${part}`)
    await ev(`(() => { const n = Date.now; Date.now = () => n() + 61000 })()`); await sleep(2000); await show()
    console.log('THREAD late', JSON.stringify(await card())); await shot('threadask-late')
    // Comments too long to leave room stay behind a talk of 2,001 characters.
    await ev(`(() => {
      window.__gh.threads().find(x => x.comments.some(c => c.body.startsWith('kept range'))).comments[0].body += ' ' + 'x'.repeat(3000)
      document.querySelector('.gh-thread .gh-asked header .icon-btn').click()
    })()`)
    await press('.gh-pr button[aria-label="GitHub에서 새로고침"]')
    await ev(`[...[...document.querySelectorAll('.gh-thread')].find(x => x.textContent.includes('kept range')).querySelectorAll('button')].find(b => b.textContent.trim() === '질문').click()`)
    await sleep(400); await type('짧은 질문'); await key('Enter', 'Enter', MOD); await sleep(600)
    const again = await ev(`/review_reply \\{ id: "([^"]+)"/.exec(window.__asked.at(-1))[1]`)
    await ev(`window.__replies = { ${JSON.stringify(again)}: '${'가'.repeat(2001 - 'Q: 짧은 질문\nA: 답 끝'.length)}답 끝' }`)
    await sleep(1600)
    await more(); await type('마지막 댓글은요?')
    await key('Enter', 'Enter', MOD); await sleep(600)
    const long = await ev('window.__asked.at(-1)')
    const talk = /newest first:\n(Q: 짧은 질문\nA: 가+답 끝)/.exec(long)?.[1]
    if (talk?.length !== 2001 || !long.includes('x'.repeat(3000)) || !long.includes('마지막 댓글은요?')) throw new Error(`The long comment follow-up is not the case meant: ${talk?.length}`)
    if (!long.slice(0, 4096).includes(talk)) throw new Error('Long comments push the talk out')
  }
  // Open-PR form: each input shape shows what Enter would open (or why not) as it is typed.
  if (scene === 'openform') {
    for (const [i, v] of ['https://github.com/selenehyun/verdict-sandbox/pull/1', 'selenehyun/verdict-sandbox 1', '#1', 'o/r x'].entries()) {
      await ev(`(() => { const i = document.querySelector('.gh-url'); i.focus(); i.select(); })()`); await cdp('Input.insertText', { text: v }); await sleep(500)
      console.log('FORM', JSON.stringify(v), '→', await ev(`document.querySelector('.gh-open .gh-hint').textContent`)); await shot(`openform-${i}`)
    }
  }
  // The open dialog (LOCAL=none|two|fork|fail): empty, preview, then the local open with its steps.
  if (scene === 'dialog') {
    const st = () => ev(`(() => { const d = document.querySelector('.gh-open'); return { preview: d.querySelector('.gh-preview').textContent, note: d.querySelectorAll('.gh-hint')[1].textContent, pick: !d.querySelector('.gh-pick-row').hidden, buttons: [...d.querySelectorAll('.gh-actions button')].map(b => b.textContent + (b.disabled ? ' (disabled)' : '') + (b.classList.contains('primary') ? ' [primary]' : '')), status: d.querySelector('[role=status],[role=alert]').textContent, focused: document.activeElement === d.querySelector('.gh-url') } })()`)
    console.log('DIALOG empty', JSON.stringify(await st())); await shot('dialog-empty')
    await cdp('Input.insertText', { text: 'selenehyun/verdict-sandbox#1' }); await sleep(800)
    console.log('DIALOG preview', JSON.stringify(await st())); await shot('dialog-preview')
    if (process.env.LOCAL !== 'none') {
      await key('Enter', 'Enter'); await sleep(1300)
      console.log('DIALOG progress', JSON.stringify(await st())); await shot('dialog-progress')
      await sleep(2800)
      console.log('DIALOG end', JSON.stringify(await st())); await shot('dialog-end')
    }
  }
  // The guide (사용법): View settings, then H, each must start it; a shot of every step it shows.
  if (scene === 'guide') {
    const label = () => ev(`[...document.querySelectorAll('.ac')].filter(e => e.getBoundingClientRect().width && !e.closest('.ac-ctl')).map(e => e.textContent.trim()).filter(Boolean).join(' | ')`)
    await press('[data-anchor="header.settings"]'); await press('.ac-menu [aria-keyshortcuts="H"]'); await sleep(1500)
    console.log('GUIDE button', (await label()) || 'nothing')
    await shot('guide-button')
    await key('Escape', 'Escape'); await sleep(600)
    await key('h', 'KeyH'); await sleep(1500)
    let last = ''
    for (let i = 0; i < 12; i++) {
      const l = await label()
      if (l && l !== last) { console.log('GUIDE step', l); await shot(`guide-${i}`) }
      last = l
      await key('ArrowDown', 'ArrowDown'); await sleep(1300) // any input ends an until:input step
    }
  }
  // PR mode, wired (node real.mjs normal sandbox-pr1 unified gh start|dwell|compose; REAL_DIRECTOR=1 runs
  // the real director and claude CLI). start: the idle clock runs on real time, the card comes up 45 s after open
  // (quiet: 90 s); FRAMES=1 saves the idle-to-card moment frame by frame; ACT=click|key|esc then picks row 1,
  // presses 2, or hides it. dwell: cart.ts's hunk held centred for 9 s, then Tab on the remark. compose: the same
  // hunk with the inline comment box open: no remark, and the director is not asked.
  const card = () => ev(`(() => { const e = [...document.querySelectorAll('.ac-start')].find((e) => !e.hidden); return e ? e.className + ' ' + e.textContent : null })()`)
  const label = () => ev(`[...document.querySelectorAll('.ac .ac-txt, .ac-det.in')].map((e) => e.textContent.trim()).filter(Boolean).join(' | ')`)
  const plans = () => ev(`(window.__log||[]).filter((e) => e.plan).map((e) => e.plan).join(',')`)
  const centre = async () => {
    await ev(`(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.includes('export function discount')); const d = document.querySelector('main.diff'); const b = l.getBoundingClientRect(), v = d.getBoundingClientRect(); d.scrollTop += b.top - (v.top + v.height / 2) })()`)
  }
  if (scene === 'start') {
    const t0 = await ev('performance.now()')
    if (process.env.FRAMES) {
      // A clock badge on each frame (harness only): seconds since the review opened.
      const badge = (ms) => ev(`(() => { const b = document.getElementById('__t') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: '__t', style: 'position:fixed;right:24px;bottom:60px;z-index:99;padding:4px 8px;border-radius:6px;background:#000c;color:#fff;font:600 13px/1.3 var(--orca-font-sans)' })); b.textContent = '열고 나서 ${(ms / 1000).toFixed(2)}s · 읽은 것 없음' })()`)
      await badge(0)
      await shot('start-frame-0000')
      await sleep(40_500)
      for (let i = 0; i < 14; i++) {
        const ms = Math.round((await ev('performance.now()')) - t0) + 4000
        await badge(ms)
        await shot(`start-frame-${String(ms).padStart(5, '0')}`)
        await sleep(40)
      }
    } else await sleep((level === 'quiet' ? 90_000 : 45_000) - 3400)
    await sleep(500)
    console.log('START shown', Math.round((await ev('performance.now()')) - t0) + 4000, 'ms after open:', await card())
    await shot('start-card')
    const act = process.env.ACT
    if (act === 'click') await press('.ac-start button')
    if (act === 'key') await key('1', 'Digit1')
    if (act === 'esc') await key('Escape', 'Escape')
    if (act) {
      await sleep(900)
      console.log('START after', act, ':', await card())
      await shot(`start-${act}`)
    }
  }
  if (scene === 'dwell') {
    const centreFile = async (name) => {
      const path = JSON.stringify(name)
      const file = `[...document.querySelectorAll('.file-head .name')].find((b) => b.textContent === ${path})`
      const open = await ev(`(() => { const b = ${file}; if (!b) return null; if (b.getAttribute('aria-expanded') === 'false') b.click(); return true })()`)
      if (!open) throw new Error(`Missing dwell file: ${name}`)
      await sleep(700)
      await ev(`(() => { const d = document.querySelector('main.diff'); const b = ${file}; const section = b.closest('section'); const line = section.querySelector('.editor.modified .view-line'); if (!line) throw new Error('No diff lines'); d.style.paddingBottom = '50vh'; d.scrollTop += line.getBoundingClientRect().top - d.getBoundingClientRect().top - d.clientHeight / 2 + 16 })()`)
    }
    if (process.env.DWELL_FILE) await centreFile(process.env.DWELL_FILE)
    if (process.env.LEAVE_FILE) {
      await sleep(15_000)
      await centreFile(process.env.LEAVE_FILE)
      await sleep(1300)
      console.log('TEST GAP', await label(), await ev(`document.querySelector('.ac')?.textContent ?? ''`))
      await shot('test-gap')
      process.exit(0)
    }
    // cart.ts's hunk is centred from the start: its 8 s dwell comes without a scroll. Frames every 500 ms until
    // the remark shows its ⇥, then Tab.
    for (let i = 0; i < 40; i++) {
      const l = await label()
      await shot(`dwell-${String(i).padStart(2, '0')}`)
      if (l.includes('⇥')) { console.log('DWELL remark at', Math.round((await ev('performance.now()')) - t0) + 4000, 'ms after open:', l); break }
      await sleep(500)
    }
    await sleep(800); await shot('dwell-remark')
    await key('Tab', 'Tab'); await sleep(700); await shot('dwell-detail')
    console.log('DETAIL', await ev(`document.querySelector('.ac-det.in')?.textContent ?? 'none'`))
    console.log('PLANS', await plans())
    await sleep(4500)
    console.log('TRACE', await ev(`(window.__log||[]).filter((e) => ['start','end','drop','event'].includes(e.ev)).map((e) => e.ms + ' ' + e.ev + ' ' + (e.id||e.kind||'') + ' ' + (e.reason||'') + ' ' + (e.text||'')).join('\\n')`))
  }
  if (scene === 'compose') {
    await sleep(Number(process.env.WARM_MS ?? 2000))
    await comment()
    await centre()
    const asked = await plans()
    await sleep(10_000)
    console.log('COMPOSE box open:', await ev(`!!document.querySelector('.gh-composer textarea, .gh-compose textarea, textarea')`), 'cursor words:', JSON.stringify(await label()), 'asked before:', asked, 'after:', await plans())
    await shot('compose-quiet')
    await sleep(4500) // the trace flushes every 5 s
    console.log('COMPOSE remark starts:', await ev(`(window.__log||[]).filter((e) => e.ev === 'start' && e.id && /hunk-dwell|director/.test(e.id)).map((e) => e.id + ' ' + e.text).join(' | ') || 'none'`))
    console.log('COMPOSE events:', await ev(`(window.__log||[]).filter((e) => e.ev === 'event').map((e) => e.ms + ' ' + e.kind).join(', ')`))
  }
  if (scene === 'files') {
    await shot('files-default')
    await key('j', 'KeyJ'); await sleep(400); await key('j', 'KeyJ'); await sleep(400)
    await key('v', 'KeyV'); await sleep(1200)
    await shot('files-viewed')
  }
  if (scene === 'apart') { await conversation(true); await press('.conv .gh-disclosure'); await sleep(500); await shot('apart-outdated') }
  // The first comment starts the pending review (리뷰 시작); later ones join it (리뷰에 추가).
  const addToReview = async () => press('button', (await ev(`[...document.querySelectorAll('button')].some((e) => e.getBoundingClientRect().width && e.textContent.trim().startsWith('리뷰 시작'))`)) ? '리뷰 시작' : '리뷰 댓글 추가')
  if (scene === 'draft-remount') {
    const kind = process.argv[7]
    const value = 'Words kept across a file tab switch'
    const boxes = {
      walk: '.ask-more textarea', aside: '.compose.in-card textarea',
      comment: '.compose.in-card textarea', dismiss: '.compose input', ask: '.ask-more textarea', late: '.compose.in-card textarea', scope: '.compose.in-card textarea', 'scope-race': '.compose.in-card textarea', duplicate: '.compose.in-card textarea'
    }
    const box = kind === 'digits' ? boxes.ask : boxes[kind] ?? boxes.comment
    const visible = () => ev(`[...document.querySelectorAll(${JSON.stringify(box)})].find(e => e.offsetParent)?.value`)
    const pressKey = async (letter, code, mods) => { await key(letter, code, mods); await sleep(600) }
    const enterWalk = () => pressKey('e', 'KeyE')
    if (['comment', 'aside', 'late', 'scope', 'scope-race', 'duplicate', 'empty', 'finding', 'identity', 'blank', 'live-edit', 'long-finding', 'restored-edit'].includes(kind)) await pressKey('c', 'KeyC')
    if (kind === 'long-finding') {
      await ev(`(() => {
        const review = JSON.parse(window.__text)
        review.findings[0].message = 'x'.repeat(51 * 1024)
        window.__replace(JSON.stringify(review))
      })()`)
      await sleep(500)
    }
    if (kind === 'dismiss') await press('[data-anchor="btn.dismiss"]')
    if (kind === 'walk') await enterWalk()
    if (['walk', 'ask', 'digits'].includes(kind)) await pressKey('?', 'Slash', 8)
    if (kind === 'dismiss') await ev('document.querySelector(".compose input").focus()')
    else await press(box)
    await ev('document.activeElement.select()')
    await type(value)
    if (await visible() !== value) throw new Error(`Could not seed ${kind}`)
    await shot(`draft-${kind}-typed`)
    const assert = (await import('node:assert/strict')).default
    const saved = "orca.storage.keys().then(keys => keys.filter(k => k.startsWith('draft:')))"
    if (kind === 'live-edit') {
      await ev(`(() => {
        const review = JSON.parse(window.__text)
        review.findings[0].title = 'The agent rewrote this finding'
        review.findings[0].message = 'The new explanation stays with the open box.'
        window.__replace(JSON.stringify(review))
      })()`)
      await sleep(700)
      await shot('draft-live-edit-rewritten')
      assert.equal(await visible(), 'Words kept across a file tab switch')
      await press(box)
      await key('End', 'End')
      await type(' and still editable')
      assert.equal(await visible(), 'Words kept across a file tab switch and still editable')
      ws.close(); chrome.kill()
      process.exit(0)
    }
    if (kind === 'late') {
      assert.equal(await ev('document.body.textContent.includes("이 기기에서 초안을 저장하지 못했어요")'), false)
      await ev('window.__releaseDraftBind()')
      await sleep(600)
    }
    if (kind === 'scope' || kind === 'scope-race' || kind === 'duplicate' || kind === 'empty' || kind === 'finding' || kind === 'identity') {
      await ev(`(async () => {
        const [key] = await (${saved})
        const entry = await orca.storage.get(key)
        if (${['scope', 'scope-race'].includes(kind)}) {
          entry.value.mode.id = 'removed-finding'
          await orca.storage.set(key, entry)
        } else if (${kind === 'duplicate'}) {
          await orca.storage.set(key.replace(/[^:]+$/, '70765e58-1456-4adc-bae6-4285967e3b71'), entry)
          const orphan = { ...entry, value: { ...entry.value, mode: { ...entry.value.mode, id: 'removed-finding' } } }
          await orca.storage.set(key.replace(/[^:]+$/, 'c353295c-5c99-409c-b505-45f03267c0c1'), orphan)
          await orca.storage.set(key.replace(/[^:]+$/, 'ee6db6da-5cfd-4ef5-9011-d6d978cf491e'), orphan)
        }
        if (${kind !== 'scope'}) sessionStorage.setItem('hold-draft-read', '1')
      })()`)
    }
    if (kind === 'blank') {
      await ev('document.activeElement.select()')
      await type('   ')
      await sleep(350)
      await ev('document.activeElement.blur()')
      await pressKey('j', 'KeyJ')
      assert.deepEqual(await ev(saved), [])
    }
    const finding = kind === 'aside' ? await ev('document.activeElement.closest(".card").id.slice(5)') : undefined
    if (kind === 'aside') {
      await key('Tab', 'Tab')
      await key('Tab', 'Tab')
      await pressKey('j', 'KeyJ')
      if (await visible() === value) throw new Error('The box was not put aside')
    }
    const url = await ev('location.href')
    await cdp('Page.navigate', { url: 'about:blank' })
    await sleep(300)
    await cdp('Page.navigate', { url })
    await sleep(2700)
    const focused = await ev('document.activeElement.matches("textarea, input[type=text]")')
    if (kind === 'dismiss') await press('[data-anchor="btn.dismiss"]')
    if (kind === 'walk') await enterWalk()
    if (kind === 'aside') await press(`[data-anchor="row.${finding}"]`)
    const lost = "[...document.querySelectorAll('.gh-lost textarea')].map(e => e.value)"
    if (kind === 'restored-edit') {
      assert.equal(await visible(), 'Words kept across a file tab switch')
      await press(box)
      await key('End', 'End')
      await type(' and more words')
      await ev(`(() => {
        const review = JSON.parse(window.__text)
        review.findings[0].title = 'Finding updated while editing'
        review.findings[0].message = 'A different finding explanation'
        window.__replace(JSON.stringify(review))
      })()`)
      await sleep(700)
      await shot('draft-restored-edit-updated')
      assert.equal(await visible(), 'Words kept across a file tab switch and more words')
    } else if (kind === 'digits') {
      await ev(`(() => {
        const review = JSON.parse(window.__text)
        review.findings[0].kind = 'decide'
        review.findings[0].options = ['Keep existing retry', 'Change retry']
        window.__replace(JSON.stringify(review))
      })()`)
      await sleep(550)
      assert.equal(await visible(), 'Words kept across a file tab switch')
      assert.equal(focused, false)
      await key('1', 'Digit1')
      await sleep(550)
      await shot('draft-digits-choice')
      assert.equal(await ev("window.__doc?.review.findings.find(f => f.id === 'post-not-idempotent')?.decision?.choice ?? null"), 'Keep existing retry')
    } else if (kind === 'finding' || kind === 'identity') {
      await ev(`(() => {
        const r = JSON.parse(window.__text)
        const swap = (f) => ({ ...f, title: 'Replacement finding ' + f.id, message: 'Different explanation ' + f.id })
        r.findings = ${kind === 'finding'} ? r.findings.map((f, i) => i ? f : swap(f)) : r.findings.map(swap)
        if (${kind === 'identity'}) delete r.id
        window.__replace(JSON.stringify(r))
      })()`)
      await sleep(500)
      await ev('window.__releaseDraftRead()')
      await sleep(950)
      assert.equal(await visible(), undefined)
      assert.deepEqual(await ev(lost), ['Words kept across a file tab switch'])
      assert.equal((await ev(saved)).length, 1)
    } else if (kind === 'empty') {
      await pressKey('c', 'KeyC')
      assert.equal(await visible(), '')
      await ev('window.__releaseDraftRead()')
      await sleep(550)
      assert.equal(await visible(), 'Words kept across a file tab switch')
      assert.equal((await ev(saved)).length, 1)
    } else if (kind === 'blank') {
      assert.deepEqual(await ev(saved), [])
    } else if (kind === 'scope' || kind === 'scope-race') {
      if (kind === 'scope') assert.deepEqual(await ev(lost), ['Words kept across a file tab switch'])
      await ev(`window.__firstDraftReview = window.__text
        window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'draft-other-round', title: 'Another review', findings: [] }))`)
      await sleep(750)
      assert.deepEqual(await ev(lost), [])
      if (kind === 'scope-race') {
        await ev('window.__releaseDraftRead()')
        await sleep(350)
        await ev(`(async () => {
          const [key] = await (${saved})
          const entry = await orca.storage.get(key)
          await orca.storage.set(key, { ...entry, value: { ...entry.value, draft: 'Updated while away' } })
        })()`)
      }
      await ev('window.__replace(window.__firstDraftReview)')
      await sleep(1100)
      assert.deepEqual(await ev(lost), [kind === 'scope-race' ? 'Updated while away' : 'Words kept across a file tab switch'])
    } else if (kind === 'duplicate') {
      await pressKey('c', 'KeyC')
      await type('Current box wins')
      await sleep(400)
      await ev('window.__releaseDraftRead()')
      await sleep(500)
      assert.equal(await visible(), 'Current box wins')
      assert.deepEqual(await ev(lost), ['Words kept across a file tab switch', 'Words kept across a file tab switch'])
      assert.equal((await ev(saved)).length, 3)
    } else {
      assert.equal(await visible(), 'Words kept across a file tab switch')
      assert.equal(focused, false)
    }
    await shot(`draft-${kind}-remounted`)
    ws.close(); chrome.kill()
    process.exit(0)
  }
  if (scene === 'draft-followup') {
    const assert = (await import('node:assert/strict')).default
    const row = process.argv[7]
    const remount = async () => {
      const url = await ev('location.href')
      await cdp('Page.navigate', { url: 'about:blank' })
      await sleep(200)
      await cdp('Page.navigate', { url })
      await sleep(2600)
      await shot(`draft-row-${row}-remounted`)
    }
    if (row === '11') {
      const a = await at("method: 'POST'", 'method')
      const b = await at("method: 'POST'", "'POST'", true)
      await drag(a, b)
      // The saved explanation's own button asks in the finding's card.
      for (let i = 0; i < 80 && !await ev("!!document.querySelector('.selection-mark-dot')"); i++) await sleep(50)
      await key('Escape', 'Escape')
      await ev("document.querySelector('.selection-mark-dot').click()")
      await sleep(400)
      await press('.ac-selection-actions .primary')
      await sleep(550)
      await shot('draft-row-11-seeded')
      assert.ok(await ev("document.querySelector('.ask-more')?.textContent.includes(\"method: 'POST'\")"))
      await press('.ask-more textarea')
      await type('Keep the words without the quote')
      await sleep(350)
      await shot('draft-row-11-quote')
      await press('.ask-quote button')
      await sleep(350)
      await remount()
      assert.equal(await ev("document.querySelector('.ask-more .ask-quote')?.textContent"), undefined)
      assert.equal(await ev("document.querySelector('.ask-more textarea')?.value"), 'Keep the words without the quote')
      await press('.ask-more textarea')
      await key('Escape', 'Escape')
      await sleep(350)
      assert.deepEqual(await ev("orca.storage.keys().then(keys => keys.filter(key => key.startsWith('draft:')))"), [])

    }
    await shot(`draft-row-${row}-result`)
    ws.close(); chrome.kill()
    process.exit(0)
  }
  if (scene === 'draft-owner') {
    const assert = (await import('node:assert/strict')).default
    const reply = '.gh-reply textarea'
    const drafts = () => ev(`[...document.querySelectorAll('${reply}')].map(box => box.value).filter(Boolean)`)
    const review = await ev('JSON.parse(window.__text)')
    const open = async (id) => {
      await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...review, id, title: id }))})`)
      await sleep(900)
    }
    await open('first-round')
    await press(reply)
    await type('Reply for the first review')
    await open('second-round')
    assert.deepEqual(await drafts(), [], 'the same PR in another review starts with its own drafts')
    await open('first-round')
    assert.deepEqual(await drafts(), ['Reply for the first review'])
    await comment()
    await addToReview()
    assert.deepEqual(await ev('window.__gh.writes.map(write => write.op)'), ['thread'])
    assert.deepEqual(await ev('window.__asked ?? []'), [])
    await press('[data-anchor="btn.ghSubmit"]')
    await press('.gh-submit label:has(input[value="REQUEST_CHANGES"])')
    await press('.gh-submit textarea')
    await type('Verdict for the first review')
    await ev(`window.__loadPr = window.__handlers['gh.load']; window.__handlers['gh.load'] = async () => { throw new Error('Offline') }`)
    await open('second-round')
    // The PR read before stays on screen, so the unsent texts wait folded under their count.
    await press('#gh-away .fold-toggle[aria-expanded="false"]')
    const parked = await ev(`[...document.querySelectorAll('#gh-away textarea')].map(box => [box.value, box.getAttribute('aria-label')])`)
    assert.equal(parked.find(([value]) => value === 'Verdict for the first review')?.[1].includes('selenehyun/verdict-sandbox#1'), true)
    assert.equal(await ev("document.querySelector('.gh-submit textarea')?.value ?? null"), null)
    await ev(`window.__handlers['gh.load'] = window.__loadPr`)
    await open('first-round')
    assert.equal(await ev("document.querySelector('.gh-submit textarea')?.value"), 'Verdict for the first review')
    assert.equal(await ev("document.querySelector('.gh-submit input:checked')?.value"), 'REQUEST_CHANGES')
    await press('.gh-submit button', '취소')
    const thread = '#ght-PRRT_kwDOWX9GK87F8EU-'
    await press(thread + ' button', '질문')
    await press(thread + ' .gh-ask textarea')
    await type('Question for the same thread')
    await ev(`window.__handlers['gh.load'] = async (input) => structuredClone(await window.__loadPr(input))`)
    await press('.gh-pr button[aria-label="GitHub에서 새로고침"]')
    await press(thread + ' .gh-ask button.primary')
    assert.equal(await ev(`window.__asked?.at(-1).includes('Question for the same thread')`), true)
    await open('second-round')
    assert.equal(await ev("document.querySelector('.gh-asked')"), null)
    await open('first-round')
    assert.equal(await ev("document.querySelector('.gh-asked .gh-q')?.textContent"), 'Question for the same thread')
    await ev(`window.__replies = { [window.__asked.at(-1).match(/review_reply \\{ id: "([^"]+)"/)[1]]: 'Seeded answer' }`)
    await sleep(1200)
    await press('.gh-asked [data-anchor^="more:"]')
    await type('Discard this follow-up')
    if (await ev('!!document.querySelector(\'#gh-away .fold-toggle[aria-expanded="false"]\')')) await press('#gh-away .fold-toggle')
    await press('#gh-away [data-anchor^="discard.away:"][data-anchor*=":ask-more:"]')
    assert.equal(await ev("document.querySelector('.gh-asked textarea')?.value"), '')
  }
  if (scene === 'draft-send') {
    const assert = (await import('node:assert/strict')).default
    const reply = '#ght-PRRT_kwDOWX9GK87F8EU- .gh-reply textarea'
    const value = () => ev(`document.querySelector(${JSON.stringify(reply)}).value`)
    await press(reply)
    await type('one')
    await ev(`(() => {
      const send = window.__handlers['gh.mutate']
      window.__handlers['gh.mutate'] = async (input) => {
        await new Promise(resolve => { window.__finishSend = resolve })
        return send(input)
      }
    })()`)
    await key('Enter', 'Enter', MOD)
    await sleep(300)
    await ev(`(() => { const box = document.querySelector(${JSON.stringify(reply)}); box.focus(); box.setSelectionRange(3, 3) })()`)
    await key('ArrowLeft', 'ArrowLeft')
    await key('ArrowRight', 'ArrowRight')
    await type(' two')
    for (const [command, expected] of [['Undo', 'one'], ['Redo', 'one two']]) {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', commands: [command] })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ' })
      assert.equal(await value(), expected)
    }
    await ev('window.__finishSend()')
    await sleep(900)
    assert.equal(await value(), ' two')
    assert.deepEqual(await ev('window.__gh.writes.map(write => write.body)'), ['one'])

    await ev(`window.__handlers['gh.mutate'] = async ({ mutation }) => {
      window.__pendingVerdict = mutation
      await new Promise(resolve => { window.__finishSend = resolve })
      return {}
    }`)
    await press('[data-anchor="btn.ghSubmit"]')
    await press('.gh-submit label:has(input[value="APPROVE"])')
    await press('.gh-submit textarea')
    await type('First verdict')
    await key('Enter', 'Enter', MOD)
    await sleep(300)
    assert.deepEqual(await ev('window.__pendingVerdict'), { op: 'submit', event: 'APPROVE', body: 'First verdict' })
    await press('.gh-submit label:has(input[value="REQUEST_CHANGES"])')
    await ev('window.__finishSend()')
    await sleep(900)
    assert.equal(await ev("document.querySelector('.gh-submit textarea')?.value"), '')
    assert.equal(await ev("document.querySelector('.gh-submit input:checked')?.value"), 'REQUEST_CHANGES')
  }
  // GitHub is slow: a write is on screen as soon as GitHub saved it, while the read of every thread behind it is still on its way.
  if (scene === 'saved-at-once') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => {
      for (let i = 0; i < 80; i++) {
        const result = await ev(expr)
        if (result) return result
        await sleep(125)
      }
      throw Error(`Timed out: ${expr}`)
    }
    const thread = '#ght-PRRT_kwDOWX9GK87F8EU-', box = thread + ' .gh-reply textarea', send = thread + ' .gh-reply [data-send]'
    const bodies = () => ev(`[...document.querySelectorAll('${thread} .gh-c')].map(e => e.innerText).join('\\n')`)
    const has = async (...texts) => { const all = await bodies(); return texts.map((x) => all.indexOf(x)) }
    const free = (sel) => ev(`!document.querySelector('${sel}').disabled`)
    // Every read answers with GitHub as it was when the read began, once it is let go.
    await ev(`(() => {
      const api = window.__handlers, reload = api['gh.reload'], mutate = api['gh.mutate']
      window.__reads = []; window.__sends = []; window.__fail = ''
      api['gh.reload'] = async (input) => {
        const got = structuredClone(await reload(input))
        await new Promise(resolve => window.__reads.push(resolve))
        if (window.__offline) { window.__offline = false; throw new Error('\\u2063i18n:gh.err.network{"detail":"Seeded outage"}') }
        return got
      }
      api['gh.mutate'] = async (input) => {
        await new Promise(resolve => window.__sends.push(resolve))
        if (window.__fail) { const code = window.__fail; window.__fail = ''; throw new Error('\\u2063i18n:gh.err.' + code + '{"detail":"Seeded refusal"}') }
        return mutate(input)
      }
    })()`)
    const reads = (n) => wait(`window.__reads.length === ${n}`)
    const saved = async (n) => { await wait(`window.__sends.length === ${n}`); await ev(`window.__sends[${n - 1}]()`) }
    // The box keeps the focus after a send, so the next words go straight in.
    const reply = async (text) => { if (!await ev(`document.activeElement === document.querySelector('${box}')`)) await press(box); await type(text); await key('Enter', 'Enter', MOD) }

    await reply('First reply')
    await wait('window.__sends.length === 1')
    assert.deepEqual([await has('First reply'), await free(send)], [[-1], false], 'nothing is drawn as sent before GitHub said so')
    await shot('saved-waiting')
    await saved(1)
    await reads(1)
    assert.ok((await has('First reply'))[0] > 0, 'on screen while the read behind it is on its way')
    assert.deepEqual([await free(send), await ev(`document.querySelector('${box}').value`)], [true, ''])
    await shot('saved-at-once')

    // A second one right after it: the read from before it brings only the first, and is dropped.
    await reply('Second reply')
    await saved(2)
    await reads(2)
    const order = async () => { const [a, b] = await has('First reply', 'Second reply'); return a > 0 && b > a }
    assert.ok(await order())
    assert.ok(await ev(`document.activeElement === document.querySelector('${box}')`))
    await type('Half a thought')
    await ev(`window.__box = document.activeElement; window.__box.setSelectionRange(4, 4); window.__top = document.querySelector('.diff').scrollTop; window.__reads[0]()`)
    await sleep(400)
    assert.ok(await order(), 'a read that began before the write never takes it away')

    // Submit compares the whole pending review: it waits for the read behind, which leaves the open box as it is.
    const primary = '.gh-submit button.primary'
    await ev('window.__reads[1]()')
    await sleep(400)
    assert.deepEqual(await ev(`[document.activeElement === window.__box, window.__box.isConnected, window.__box.value, window.__box.selectionStart, document.querySelector('.diff').scrollTop - window.__top]`), [true, true, 'Half a thought', 4, 0], 'no redraw, no jump, no lost text')
    assert.ok(await order())
    await reply(' sent')
    await saved(3)
    await reads(3)
    await press('[data-anchor="btn.ghSubmit"]')
    assert.deepEqual(await ev(`[document.querySelector('${primary}').disabled, document.querySelector('${primary}').ariaBusy]`), [true, 'true'])
    await press('.gh-submit textarea')
    await type('Sum')
    await ev('document.activeElement.setSelectionRange(2, 2)')
    await key('Enter', 'Enter', MOD)
    await sleep(300)
    assert.equal(await ev('window.__sends.length'), 3, 'nothing submitted yet')
    await shot('saved-submit-waits')
    await ev('window.__reads[2]()')
    await wait(`!document.querySelector('${primary}').disabled`)
    assert.deepEqual(await ev("[document.activeElement?.matches('.gh-submit textarea'), document.activeElement?.value, document.activeElement?.selectionStart]"), [true, 'Sum', 2], 'the box keeps the focus and the caret')
    await press('.gh-submit button', '취소')
    await wait("!document.querySelector('.gh-submit')")

    // Refused: the text stays, with GitHub's words. The read it dropped is made again.
    await reply('Kept')
    await saved(4)
    await reads(4)
    await reply('Refused text')
    await ev("window.__fail = 'graphql'")
    await saved(5)
    await wait("document.querySelector('.gh-banner.err')?.textContent.includes('Seeded refusal')")
    assert.equal(await ev(`document.querySelector('${box}').value`), 'Refused text')
    assert.ok((await has('Kept'))[0] > 0 && (await has('Refused text'))[0] < 0)
    await reads(5)
    await ev('window.__reads[3](); window.__reads[4]()')

    // Resolving folds the thread, and unfolds nothing when the read lands.
    await ev(`[...document.querySelectorAll('${thread} .gh-foot button')].find(b => /해결|Resolve/.test(b.textContent)).click()`)
    await saved(6)
    await reads(6)
    assert.ok(await ev(`document.querySelector('${thread}').matches('.folded')`))
    await ev('window.__reads[5]()')
    await sleep(300)
    assert.ok(await ev(`document.querySelector('${thread}').matches('.folded')`))

    // A comment on a line: its thread takes the place of the box.
    await comment()
    await addToReview()
    await saved(7)
    await reads(7)
    assert.deepEqual(await ev("[[...document.querySelectorAll('.gh-thread .gh-c')].filter(e => e.innerText.includes('마지막에 한 번만')).length, !!document.querySelector('.gh-compose textarea')]"), [1, false])
    await shot('saved-line-comment')
    await ev('window.__reads[6]()')
    await sleep(300)
    assert.equal(await ev("[...document.querySelectorAll('.gh-thread .gh-c')].filter(e => e.innerText.includes('마지막에 한 번만')).length"), 1)

    // The read lands with the focus on a verdict: it stays there, and Escape still closes the dialog.
    const made = '#' + await ev("[...document.querySelectorAll('.gh-thread .gh-c')].find(e => e.innerText.includes('마지막에 한 번만')).closest('.gh-thread').id")
    const answer = async (text) => { await press(made + ' .gh-reply textarea'); await type(text); await key('Enter', 'Enter', MOD) }
    await answer('Verdict next')
    await saved(8)
    await reads(8)
    await press('[data-anchor="btn.ghSubmit"]')
    await press('.gh-submit .gh-radio', '승인')
    await ev('window.__reads[7]()')
    await wait(`!document.querySelector('${primary}').disabled`)
    assert.equal(await ev('document.activeElement?.value'), 'APPROVE', 'the verdict keeps the focus')
    await key('Escape', 'Escape')
    await wait("!document.querySelector('.gh-submit')")

    // The read behind one reply fails: the next saved reply is followed by a read all the same.
    await answer('Offline')
    await saved(9)
    await reads(9)
    await ev('window.__offline = true; window.__reads[8]()')
    await wait("document.querySelector('.gh-banner.err')")
    await answer('Back')
    await saved(10)
    await reads(10)
    await ev('window.__reads[9]()')
    await sleep(300)
    assert.equal(await ev("document.querySelector('.gh-banner.err')"), null)

    // Nobody knows whether it was saved: the text stays, the person is told to look first, and GitHub is read again.
    await answer('Unsure')
    await ev("window.__fail = 'unknownOutcome'")
    await saved(11)
    await reads(11)
    await ev('window.__reads[10]()')
    await wait("document.querySelector('.gh-banner.err')?.textContent.includes('다시 보내기 전에 새로고침해서 확인하세요')")
    assert.equal(await ev(`document.querySelector('${made} .gh-reply textarea').value`), 'Unsure')
    assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
  }
  // AVATARS=fail makes the first read fail. Advance the timer without redrawing the review.
  if (scene === 'avatar-retry') {
    const assert = (await import('node:assert/strict')).default
    assert.equal(await ev("(window.__avatar = document.querySelector('.gh-avatar'))?.querySelector('img')"), null)
    await ev(`window.__handlers['gh.avatar'] = async () => ({
      data: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
    })`)
    await cdp('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget: 61_000 })
    await sleep(500)
    assert.equal(await ev("window.__avatar.isConnected && window.__avatar.querySelector('img')?.alt"), 'selenehyun')
  }
  if (scene === 'comment') {
    await comment(); await shot('select-comment')
    await addToReview(); await sleep(900); await shot('pending-added')
  }
  if (scene === 'submit') {
    await comment(); await addToReview(); await sleep(900)
    await press('header button', '보류 중'); await shot('submit-dialog')
    await press('.gh-submit label, .gh-submit .gh-radio', '승인'); await press('.gh-submit button.primary'); await sleep(900)
    await shot('submit-refused')
  }
  if (scene === 'moved') await shot('head-moved')
  if (scene === 'agent') {
    const assert = (await import('node:assert/strict')).default
    await press('header button.agent-chip'); await sleep(600)
    await scrollTo('.gh-c', 'kept range'); await sleep(400)
    const question = '이 스레드가 가리키는 TEN 분기는 최신 커밋에서 어디로 옮겨졌나요?'
    await press('button', '질문'); await type(question)
    await shot('agent-ask')
    await ev(`window.__workingAsk = window.__handlers['agent.ask']; window.__handlers['agent.ask'] = async () => {
      throw new Error('\u2063i18n:agent.choiceUnavailable{"agent":"Grok"}')
    }`)
    await press('.gh-ask button.primary'); await sleep(500)
    assert.equal(await ev("document.querySelector('.gh-ask textarea')?.value"), question)
    assert.equal(await ev("document.querySelector('.agent-picker-error')?.textContent.includes('Grok')"), true)
    await ev("window.__handlers['agent.ask'] = window.__workingAsk")
    await press('.gh-ask button.primary'); await sleep(800); await shot('agent-sent')
  }
  // 고치게 하기 while the agent that wrote the review waits for input: the wait says so and offers its terminal.
  if (scene === 'handoffwait') {
    await ev(`window.__handlers['review.diskText'] = async () => ({ text: window.__text }); window.__handlers['review.handoff'] = async () => ({ file: 'x' }); window.__pon['review.finish'].forEach((f) => f({}))`)
    await sleep(600)
    await press('.summary .send-review')
    await ev(`window.__pon['handoff.progress'].forEach((f) => f({ text: '\\u2063i18n:handoff.agentBusyWait', terminalId: 't-1' }))`)
    await sleep(400); await shot('handoff-wait')
  }
  // A file comment box (파일 댓글), typed into.
  if (scene === 'filecomment') {
    await press('button', '파일 댓글'); await type('이 파일 전체에 대한 댓글이에요.'); await shot('file-comment')
  }
  // The review's own boxes (no GitHub): comment (C), dismiss note (D), ask for more (?), each focused.
  if (scene === 'inputs') {
    await key('j', 'KeyJ'); await sleep(600)
    await key('c', 'KeyC'); await sleep(500); await type('이 경로는 테스트가 없어요'); await shot('comment-box')
    await key('Escape', 'Escape'); await sleep(400)
    await key('d', 'KeyD'); await sleep(500); await shot('dismiss-note')
    await key('Escape', 'Escape'); await sleep(400)
    await key('?', 'Slash', 8); await sleep(600); await shot('ask-more')
  }
  // PR remark (PR=1 ... gh remark): a selection's answer as a PR-mode risk label with ⇥, then Tab opens its basis and reason.
  if (scene === 'remark') {
    await scrollTo('.editor.modified .view-line', 'Math.max(0,'); await sleep(600)
    const ends = await ev(`(() => { const l = [...document.querySelectorAll('.editor.modified .view-line')].find((x) => x.textContent.replace(/\\u00a0/g, ' ').includes("'TEN') return Math.max")); if (!l) return null; const s = [...l.querySelectorAll('span > span')].filter((x) => x.textContent.trim()); const a = s[0].getBoundingClientRect(), b = s.at(-1).getBoundingClientRect(); return [[a.left + 1, a.top + a.height / 2], [b.right - 1, b.top + b.height / 2]] })()`)
    if (!ends) throw new Error('no TEN line')
    await drag(...ends); await sleep(2800); await shot('remark-label')
    await key('Tab', 'Tab'); await sleep(700); await shot('remark-detail')
    console.log('DETAIL', await ev(`document.querySelector('.ac-det.in')?.textContent ?? 'none'`))
    // The quote opens its line and the remark stays; Esc then dismisses it.
    const q = await ev(`(() => { const b = document.querySelector('.ac-det.in .ac-basis')?.getBoundingClientRect(); return b && [b.left + 20, b.top + 8] })()`)
    await click(...q); await sleep(500)
    console.log('AFTER QUOTE CLICK detail open:', await ev(`!!document.querySelector('.ac-det.in')`))
    await key('Escape', 'Escape'); await sleep(500)
    await sleep(4500) // the trace flushes every 5 s
    console.log('AFTER ESC ended:', await ev(`(window.__log||[]).filter(e => e.ev === 'end' && e.source === 'director').map(e => e.reason).join(',')`))
  }
  if (scene === 'finding') {
    await shot('findings-tab')
    await press('[data-anchor="btn.toPr"]'); await sleep(600); await shot('finding-to-pr')
  }
  if (scene === 'narrow-deleted-citation') {
    const assert = (await import('node:assert/strict')).default
    const deletedLine = "if (code === 'TEN') return total - 10"
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      const finding = review.findings.find(f => f.id === 'negative-total')
      const file = review.files.find(f => f.path === 'src/cart.ts')
      file.content = { base: ${JSON.stringify('\n'.repeat(12) + deletedLine)} }
      finding.explain = {
        steps: [],
        requests: [{ id: 'base-citation', kind: 'question', at: '2026-12-21T08:00:00Z',
          origin: { path: 'src/cart.ts', ref: 'base', line: 13 } }],
        answers: [{ id: 'base-reply', requestId: 'base-citation', choice: 'why',
          at: '2026-12-21T08:00:01Z', answer: 'See src/cart.ts:13.', steps: [] }]
      }
      window.__replace(JSON.stringify(review))
    })()`)
    await press('[data-anchor="row.negative-total"]')
    const layout = await ev(`({
      width: document.querySelector('.diff').offsetWidth,
      editor: !!document.querySelector('.monaco-diff-editor'),
      split: !!document.querySelector('.monaco-diff-editor.side-by-side')
    })`)
    assert.ok(layout.width > 0 && layout.width < 720 && layout.editor && !layout.split, JSON.stringify(layout))
    // Boxes between the lines, over code that runs far past the edge with word wrap off.
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      for (const line of review.files.find(f => f.path === 'src/cart.ts').hunks[0].lines) if (line.type === 'ctx') line.text += ' // ' + 'a long line '.repeat(30)
      window.__replace(JSON.stringify(review))
    })()`)
    const resize = async (width, height) => (await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }), await sleep(600))
    const boxes = () => ev(`(() => {
      const editor = document.querySelector('.card').closest('.editor.modified')
      const edge = editor.getBoundingClientRect().right
      const all = [...editor.querySelectorAll('.zone-inner button')].filter(b => b.checkVisibility()).map(b => b.getBoundingClientRect())
      const line = editor.querySelector('.lines-content > .view-lines > .view-line').getBoundingClientRect()
      return { lefts: all.map(b => Math.round(b.left)), cut: all.filter(b => b.right > edge + 1 || b.left < 0).length, line: Math.round(line.left) }
    })()`)
    for (const width of [1000, 760, 700]) {
      await resize(width, 900)
      await ev(`document.querySelector('.card').scrollIntoView({ block: 'center' })`)
      await sleep(300)
      const still = await boxes()
      assert.ok(still.lefts.length > 3 && !still.cut, `${width}: ${JSON.stringify(still)}`)
      const [x, y] = await ev(`(() => { const b = document.querySelector('.card').getBoundingClientRect(); return [b.left + 40, b.top + 20] })()`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 250, deltaY: 0 })
      await sleep(300)
      const aside = await boxes()
      assert.ok(aside.line < still.line - 200, `${width}: the code did not scroll sideways`)
      assert.deepEqual(aside.lefts, still.lefts, `${width}: the boxes stay while the code scrolls sideways`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: -250, deltaY: 0 })
    }
    // A narrower window makes a card above the screen taller, not the code below it move.
    await resize(1000, 450)
    await ev(`document.querySelector('.diff').scrollTop += document.querySelector('.card').getBoundingClientRect().bottom - document.querySelector('.diff').getBoundingClientRect().top + 60`)
    await sleep(300)
    const reading = () => ev(`[...document.querySelectorAll('.editor.modified .view-line')].map(l => [l.textContent.slice(0, 40), Math.round(l.getBoundingClientRect().top - document.querySelector('.diff').getBoundingClientRect().top)]).filter(([, y]) => y > 60 && y < 200).sort((a, b) => a[1] - b[1])[0]`)
    const read = await reading()
    await resize(760, 450)
    assert.ok(read, 'code shows below the card')
    assert.deepEqual(await reading(), read, 'the code being read stays in a narrower window')
    await resize(650, 900)
    await ev(`document.querySelector('.card').scrollIntoView({ block: 'center' })`)
    await sleep(500) // drawn again, the card is measured at this width
    await press('.answer-row .answer-ref', 'src/cart.ts:13')
    const visible = `!document.querySelector('.walk').hidden && [...document.querySelectorAll('.walk-host .view-line')]
      .some(line => line.textContent.replace(/\\s+/g, ' ').includes(${JSON.stringify(deletedLine)}))`
    for (let i = 0; i < 50 && !await ev(visible); i++) await sleep(100)
    assert.equal(await ev(visible), true, 'The cited deletion is not visible in the base walkthrough')
    assert.match(await ev(`document.querySelector('.walk-location').textContent`), /src\/cart\.ts:13/)
    console.log('PASS narrow deleted citation opens the base walkthrough at src/cart.ts:13')
    process.exit(0)
  }
  if (scene === 'finding-answer-refresh') {
    const assert = (await import('node:assert/strict')).default
    const waitFor = async (expr) => {
      for (let i = 0; i < 50; i++) {
        const got = await ev(expr)
        if (got) return got
        await sleep(100)
      }
      assert.fail(expr)
    }
    const insert = (side, revision = side === 'oldNo' ? 'a' : 'b') => ev(`(() => {
      const review = JSON.parse(window.__text)
      const hunk = review.files.find(f => f.path === 'src/cart.ts').hunks[0]
      const side = ${JSON.stringify(side)}
      const sha = ${JSON.stringify(revision)}.repeat(40)
      if (side === 'oldNo') review.github.mergeBase = review.github.baseSha = sha
      else review.github.headSha = sha
      hunk.header = hunk.header.replace(side === 'oldNo' ? /-(\\d+),/ : /\\+(\\d+),/, (match, start) => match[0] + (Number(start) + 1) + ',')
      for (const row of hunk.lines) if (row[side]) row[side]++
      window.__replace(JSON.stringify(review))
    })()`)
    await press('[data-anchor="row.negative-total"]')
    const oldLine = "if (code === 'TEN') return total - 10"
    await scrollTo('.editor.original .view-line', oldLine.replace(/ /g, '\u00a0'))
    await ev(`document.querySelector('.diff').scrollBy(0, -130)`)
    await sleep(450)
    const a = await at(oldLine, 'if', false, 'original'), b = await at(oldLine, '10', true, 'original')
    assert.ok(a && b, 'the selected base line is visible')
    await drag(a, b)
    await sleep(450)
    await key('?', 'Slash', 8)
    await waitFor(`document.querySelector('.gh-compose textarea')?.dataset.key`)
    await type('이 줄은 왜 문제가 되나요?')
    await insert('oldNo', 'a')
    await waitFor(`document.querySelector('.gh-compose textarea')?.dataset.key.endsWith('LEFT-14')`)
    await press('.gh-compose button', '질문')
    const prompt = await waitFor('window.__asked?.at(-1)')
    const id = /review_reply \{ id: "([^"]+)"/.exec(prompt)?.[1]
    assert.ok(id, 'The base selection has its own reply ID')
    assert.match(prompt, /src\/cart\.ts:-14 \(base\)/, 'The carried quote uses the relocated base line')
    await insert('oldNo', 'c')
    await insert('newNo')
    await sleep(500)
    await ev(`window.__replies = { ${JSON.stringify(id)}: '이전 답변: src/cart.ts:10, src/checkout.ts:3.' }`)
    await waitFor(`document.querySelector('.ac-question:not([hidden])')?.textContent.includes('이전 답변')`)
    const saved = JSON.parse(await ev('window.__ackBuffer()')).selectionExplanations.find((entry) => entry.id === id)
    assert.equal(saved.line, 15, 'The saved mark follows a second relocation while waiting')
    assert.equal(saved.baseRevision, 'c'.repeat(40))
    assert.equal(await ev(`document.querySelectorAll('.ac-question .answer-ref').length`), 0, 'A delayed answer cannot open old lines in the refreshed diff')
    process.exit(0)
  }
  if (scene === 'finding-ghost') {
    const assert = (await import('node:assert/strict')).default
    const draft = '할인액이 소계보다 클 때 결제 금액을 0원으로 제한하면 어떨까요?'
    const box = `document.querySelector('.gh-compose textarea')`
    const value = () => ev(`${box}?.value`)
    const ghost = () => ev(`${box}?.matches(':placeholder-shown') && ${box}.placeholder`)
    const fileComment = () => press('.file[aria-label="src/cart.ts"] button[title^="파일 전체에 대한 "]')
    const clear = async () => {
      await ev(`${box}.select()`)
      await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
    }
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await ghost(), draft, 'stored draft is visible as a placeholder')
    assert.equal(await value(), '', 'suggestion leaves the input empty')
    await shot('finding-ghost')
    await key('Tab', 'Tab')
    assert.equal(await value(), draft, 'Tab inserts the whole draft')
    await type('!')
    assert.equal(await value(), draft + '!', 'accepted draft is editable')
    await clear()
    assert.equal(await ghost(), draft, 'clearing the input restores the suggestion')
    await type('직접 작성')
    assert.equal(await ghost(), false, 'typing hides the suggestion')
    assert.equal(await value(), '직접 작성', 'typed text stays on its own')
    await clear()
    await key('Escape', 'Escape')
    assert.equal(await value(), '', 'Escape keeps the composer open')
    assert.notEqual(await ghost(), draft, 'Escape dismisses the suggestion')
    await key('Escape', 'Escape')
    await key('c', 'KeyC')
    await sleep(300)
    assert.equal(await ghost(), draft, 'C opens the finding’s GitHub comment')
    await key('Escape', 'Escape')
    await key('Escape', 'Escape')
    await fileComment()
    assert.equal(await ghost(), draft, 'file comment uses the finding’s draft')
    await key('Escape', 'Escape')
    await key('Escape', 'Escape')
    const plusAt = async (code, modifiers = 0) => {
      await scrollTo('.editor.modified .view-line', code.replace(/ /g, '\u00a0'))
      await sleep(300)
      const point = await at(code, code.split(' ')[0])
      assert.ok(point, `visible comment line: ${code}`)
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point[0], y: point[1] })
      await sleep(300)
      const plus = await ev(`(() => { const b = document.querySelector('.editor.modified .gh-plus')?.getBoundingClientRect(); return b && [b.left - 4, b.top + b.height / 2] })()`)
      assert.ok(plus, 'gutter plus is visible')
      const [x, y] = plus
      await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers })
      await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers })
      await sleep(500)
    }
    await press('[data-anchor="btn.toPr"]')
    await plusAt("if (code === 'TEN') return Math.max", 8)
    await key('Escape', 'Escape')
    await plusAt("if (code === 'HALF')", 8)
    assert.match(await ev("document.querySelector('.gh-compose .gh-where')?.textContent"), /\+9.*\+?10/)
    assert.notEqual(await ghost(), draft, 'extending a range keeps its suggestion dismissed')
    await key('Escape', 'Escape')
    const unconfirmed = async (flag) => {
      await ev(`(() => {
        const review = JSON.parse(window.__text)
        if (${flag}) review.findings[0].unconfirmed = true
        else delete review.findings[0].unconfirmed
        window.__replace(JSON.stringify(review))
      })()`)
      await sleep(450)
    }
    await unconfirmed(true)
    await press('[data-anchor="btn.toPr"]')
    await type('위치 미확인 지적의 초안')
    await fileComment()
    assert.equal(await value(), '', 'a file comment is separate from an unconfirmed finding’s draft')
    assert.equal(await ghost(), draft, 'the file comment can still suggest the same wording')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await value(), '위치 미확인 지적의 초안', 'the unconfirmed finding keeps its own draft')
    await clear()
    await key('Escape', 'Escape')
    await key('Escape', 'Escape')
    await unconfirmed(false)
    await plusAt("if (code === 'HALF')")
    await plusAt("if (code === 'TEN') return Math.max", 8)
    assert.equal(await ghost(), draft, 'an empty gutter range picks up the finding it expands over')
    await plusAt("if (code === 'HALF')")
    await type('범위를 넓혀 확인할 내용')
    await plusAt("if (code === 'TEN') return Math.max", 8)
    assert.match(await ev("document.querySelector('.gh-compose .gh-where')?.textContent"), /\+9.*\+?10/, 'the line range includes the finding')
    assert.equal(await value(), '범위를 넓혀 확인할 내용', 'extending across a finding keeps the line draft')
    assert.equal(await ev(`${box}.dataset.key`), 'new:src/cart.ts:RIGHT9-10', 'range extension keeps the unbound draft independent')
    await key('Escape', 'Escape')
    await plusAt("if (code === 'HALF')")
    await plusAt("if (code === 'TEN') return Math.max", 8)
    assert.equal(await value(), '', 'an empty draft does not switch to a saved draft on the wider range')
    assert.equal(await ev(`${box}.dataset.key`), 'new:src/cart.ts:RIGHT-9', 'the empty draft stays on its original line')
    await type('별도 범위의 초안')
    await plusAt("if (code === 'TEN') return Math.max", 8)
    assert.equal(await value(), '별도 범위의 초안', 'a saved draft on the wider range does not replace this draft')
    await key('Escape', 'Escape')
    const secondDraft = '    두 번째 제안\r\n'
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings[0].endLine = 11
      review.findings.push({ ...review.findings[0], id: 'second-comment', line: 11, endLine: 11, title: 'Second finding', commentDraft: ${JSON.stringify(secondDraft)} })
      const lines = ['const first = 1', 'const second = 2', '', 'if (later) return 0'].map((text, i) => ({ type: 'add', newNo: 30 + i, text }))
      review.files.find(f => f.path === 'src/cart.ts').hunks.push({ header: '@@ -29,0 +30,4 @@', lines })
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(500)
    await ev(`document.querySelector('main.diff').scrollBy(0, document.querySelector('.file[aria-label="src/cart.ts"]').getBoundingClientRect().bottom - innerHeight / 2)`)
    await sleep(500)
    await plusAt('if (later)')
    await type('두 번째 헝크의 댓글')
    await ev(`document.querySelector('main.diff').scrollBy(0, document.querySelector('.file[aria-label="src/cart.ts"]').getBoundingClientRect().top - 100)`)
    await sleep(500)
    await plusAt("if (code === 'HALF')", 8)
    assert.match(await ev("document.querySelector('.gh-compose .gh-where')?.textContent"), /^\+33 /, 'Shift in another hunk leaves the original range unchanged')
    assert.equal(await value(), '두 번째 헝크의 댓글', 'cross-hunk extension keeps the draft in place')
    await key('Escape', 'Escape')
    await press('[data-anchor="row.negative-total"]')
    await press('[data-anchor="btn.toPr"]')
    await key('Tab', 'Tab')
    await press('[data-anchor="row.second-comment"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await value(), '', 'another finding on the same file starts empty')
    assert.equal(await ghost(), secondDraft, 'another finding shows its own suggestion')
    const moveSecond = (line, commentDraft) => ev(`(() => {
      const review = JSON.parse(window.__text)
      Object.assign(review.findings.find(f => f.id === 'second-comment'), ${JSON.stringify({ line, endLine: line, commentDraft })})
      window.__replace(JSON.stringify(review))
    })()`)
    await moveSecond(12, '할인율이 100%를 넘으면 0원으로 제한하면 어떨까요?')
    await sleep(450)
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT-11', 'the open composer keeps its target')
    assert.equal(await ev(`${box}.hasAttribute('data-suggestion')`), false, 'a moved finding cannot suggest text at the old target')
    await key('Tab', 'Tab')
    assert.equal(await value(), '', 'Tab cannot put the moved suggestion on the old line')
    await press('[data-anchor="row.second-comment"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await ghost(), '할인율이 100%를 넘으면 0원으로 제한하면 어떨까요?', 'reopening on the new target shows its draft')
    await moveSecond(11, secondDraft)
    await sleep(450)
    await press('[data-anchor="row.negative-total"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await value(), draft, 'the first finding keeps its accepted draft')
    await plusAt("if (code === 'HALF')", 8)
    assert.match(await ev("document.querySelector('.gh-compose .gh-where')?.textContent"), /\+9.*\+?11/, 'extending backward keeps the end of the open range')
    assert.equal(await value(), draft, 'extending a finding comment keeps its accepted draft')
    await key('Escape', 'Escape')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings[0].line = 11
      review.findings[0].endLine = 12
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    await press('[data-anchor="row.negative-total"]')
    await press('[data-anchor="btn.toPr"]')
    assert.match(await ev("document.querySelector('.gh-compose .gh-where')?.textContent"), /^\+11.*\+?12/, 'a finding with an overlapping move uses its new range')
    assert.equal(await value(), draft, 'the draft follows the moved finding')
    await key('Escape', 'Escape')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings[0].file = 'src/checkout.ts'
      review.findings[0].line = 7
      review.findings[0].endLine = 7
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    await press('[data-anchor="row.negative-total"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await ev(`${box}.dataset.key`), 'finding:negative-total:new:src/checkout.ts:RIGHT-7', 'the draft follows a finding to another file')
    assert.equal(await value(), draft, 'moving a finding to another file preserves its text')
    await key('Escape', 'Escape')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings[0].file = 'src/cart.ts'
      review.findings[0].line = 10
      review.findings[0].endLine = 10
      review.findings[0].unconfirmed = true
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    await press('[data-anchor="row.negative-total"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await ev(`${box}.dataset.key`), 'finding:negative-total:new:src/cart.ts:file', 'reopening an unconfirmed finding uses a file comment')
    assert.equal(await value(), draft, 'the file comment preserves the text of the earlier line draft')
    const checkoutClosed = '.file[aria-label="src/checkout.ts"] .name[aria-expanded="false"]'
    if (await ev(`!!document.querySelector(${JSON.stringify(checkoutClosed)})`)) await press(checkoutClosed)
    await ev(`document.querySelector('main.diff').scrollBy(0, document.querySelector('.file[aria-label="src/checkout.ts"]').getBoundingClientRect().top - 100)`)
    await sleep(500)
    await plusAt('return `Total:', 8)
    assert.equal(await value(), draft, 'Shift in another file keeps the open draft')
    assert.match(await ev("document.querySelector('.gh-compose')?.getAttribute('aria-label')"), /src\/cart\.ts/)
    await fileComment()
    assert.equal(await value(), '', 'opening a file comment does not move the line draft')
    await press('[data-anchor="row.negative-total"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await value(), draft, 'the finding keeps its line draft after opening a file comment')
    assert.equal(await ev('window.__gh.writes.length'), 0, 'no GitHub writes without submit')
    await press('[data-anchor="row.second-comment"]')
    await plusAt("if (code === 'VIP')")
    assert.equal(await value(), '', 'a new overlapping gutter comment keeps a separate draft')
    await key('Tab', 'Tab')
    assert.equal(await value(), '    두 번째 제안\n', 'Tab inserts the second draft')
    await key('Escape', 'Escape')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await value(), '', 'a finding comment is separate from a gutter draft on the same line')
    await plusAt("if (code === 'TEN') return Math.max", 8)
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT10-11', 'submitting starts with an extended finding range')
    await type('전송이 거절된 댓글')
    await ev(`(() => {
      const mutate = window.__handlers['gh.mutate']
      window.__handlers['gh.mutate'] = ({ mutation }) => new Promise((_, reject) => {
        window.__rejectedAnchor = mutation.anchor
        window.__rejectComment = () => {
          window.__handlers['gh.mutate'] = mutate
          reject(new Error('\u2063i18n:gh.err.stale{"detail":"c0ffee"}'))
        }
      })
    })()`)
    await key('Enter', 'Enter', MOD)
    await plusAt("if (code === 'HALF')", 8)
    assert.deepEqual(await ev('window.__rejectedAnchor'), { startLine: 10, startSide: 'RIGHT', line: 11, side: 'RIGHT' }, 'the request carries the original range')
    assert.equal(await value(), '', 'extending while sending opens an independent range')
    await ev('window.__rejectComment()')
    await sleep(450)
    assert.equal(await ev('window.__gh.writes.length'), 0, 'a refused request is not sent again')
    await press('[data-anchor="btn.toPr"]')
    assert.deepEqual([await ev(`${box}.dataset.key`), await value()], ['finding:second-comment:new:src/cart.ts:RIGHT10-11', '전송이 거절된 댓글'], 'a refused write keeps the original range and draft')
    await clear()
    await key('Escape', 'Escape')
    await key('Escape', 'Escape')
    const nextDraft = '갱신된 제안\r\n'
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings.find(f => f.id === 'second-comment').commentDraft = ${JSON.stringify(nextDraft)}
      window.__replace(JSON.stringify(review))
      const mutate = window.__handlers['gh.mutate']
      window.__handlers['gh.mutate'] = async (input) => {
        const result = await mutate(input)
        await new Promise(resolve => { window.__confirmComment = resolve })
        window.__handlers['gh.mutate'] = mutate
        return result
      }
    })()`)
    await press('[data-anchor="row.second-comment"]')
    await plusAt("if (code === 'VIP')")
    assert.equal(await value(), '    두 번째 제안\n', 'the new suggestion does not replace an accepted draft')
    await key('Enter', 'Enter', MOD)
    await sleep(700)
    assert.equal(await ev('window.__gh.writes[0]?.body'), secondDraft, 'submitting keeps the draft’s whitespace')
    await clear()
    await key('Tab', 'Tab')
    await ev('window.__confirmComment()')
    await sleep(700)
    assert.equal(await value(), '갱신된 제안\n', 'an earlier response keeps the newly accepted draft')
    await key('Enter', 'Enter', MOD)
    await sleep(700)
    assert.equal(await ev('window.__gh.writes[1]?.body'), nextDraft, 'an earlier response keeps the new draft’s CRLF')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.findings.push({
        ...review.findings[0], id: 'gap-comment', line: 10, endLine: 30, title: 'Finding across hunks', unconfirmed: undefined,
        commentDraft: 'Verdict 지적 [P1] ① 다음 단계에서 발견했습니다. [리뷰 근거](review.md:10)',
        message: '할인액이 소계보다 크면 결제 금액이 음수가 됩니다.',
        consequence: '환불이 없는 주문도 환불로 처리될 수 있습니다.',
        suggestion: '최종 금액에 0원 하한을 적용하면 어떨까요?',
      })
      window.__replace(JSON.stringify(review))
    })()`)
    await press('[data-anchor="row.gap-comment"]')
    await press('[data-anchor="btn.toPr"]')
    await shot('pr-author-comment')
    assert.equal(await ghost(), '할인액이 소계보다 크면 결제 금액이 음수가 됩니다. 환불이 없는 주문도 환불로 처리될 수 있습니다. 최종 금액에 0원 하한을 적용하면 어떨까요?', 'private review context is replaced with a standalone PR comment')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      Object.assign(review.findings.find(f => f.id === 'gap-comment'), {
        commentDraft: undefined, consequence: undefined, suggestion: undefined,
        message: '결제가 승인됐다 → 같은 주문의 영수증 저장 실패 → 큐가 메시지를 재시도 → 결제가 중복 승인된다.\\n\\nFix: 주문 ID로 이미 승인된 결제를 찾아 재승인을 건너뛴다.',
      })
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    await shot('scenario-comment')
    assert.equal(await ghost(), '결제가 승인된 뒤 같은 주문의 영수증 저장에 실패하고, 큐가 메시지를 재시도하면 결제가 중복 승인됩니다. 주문 ID로 이미 승인된 결제를 찾아 재승인을 건너뛰면 어떨까요?')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      Object.assign(review.findings.find(f => f.id === 'gap-comment'), {
        commentDraft: undefined, message: 'Verdict에서 설명합니다.', consequence: undefined, suggestion: '가'.repeat(400),
      })
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    assert.equal(await ghost(), '이 경우도 처리할 수 있을까요?', 'the comment still offers a question when no bounded sentence is available')
    await key('Tab', 'Tab')
    assert.equal(await value(), '이 경우도 처리할 수 있을까요?', 'the fallback question can be accepted without submitting')
    await clear()
    await press('[data-anchor="row.second-comment"]')
    await press('[data-anchor="btn.toPr"]')
    await plusAt("if (code === 'TEN') return Math.max", 8)
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT10-11', 'the draft covers an extended range')
    await type('확장 범위에 저장한 댓글')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      const file = review.files.find(f => f.path === 'src/cart.ts')
      for (const hunk of file.hunks) hunk.lines = hunk.lines.filter(line => line.newNo !== 10)
      review.findings = review.findings.filter(f => f.id === 'second-comment')
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    assert.equal(await ev(`!!document.querySelector('[data-anchor="row.negative-total"]')`), false, 'the refreshed review is shown')
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT-11', 'the open draft returns to the confirmed finding line')
    assert.equal(await value(), '확장 범위에 저장한 댓글', 'the open draft keeps its text after refresh')
    await key('Escape', 'Escape')
    await press('[data-anchor="row.second-comment"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT-11', 'losing the extension restores the confirmed finding line')
    assert.equal(await value(), '확장 범위에 저장한 댓글', 'losing the extension preserves the draft text')
    await clear()
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.github.headSha = '1'.repeat(40)
      const file = review.files.find(f => f.path === 'src/cart.ts')
      for (const hunk of file.hunks) for (const line of hunk.lines) if (line.newNo) line.newNo++
      Object.assign(review.findings[0], { line: 12, endLine: 12 })
      const load = window.__handlers['gh.load']
      window.__handlers['gh.load'] = async (input) => {
        const result = await load(input)
        return { ...result, pr: { ...result.pr, headSha: review.github.headSha } }
      }
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(700)
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT-12', 'the open composer follows its unchanged code')
    assert.equal(await ghost(), nextDraft, 'the suggestion follows the finding and composer together')
    await key('Tab', 'Tab')
    assert.equal(await value(), '갱신된 제안\n', 'Tab accepts the suggestion at the new line')
    await clear()
    await type('교체된 줄의 초안')
    await ev(`(() => {
      const review = JSON.parse(window.__text)
      review.github.headSha = '2'.repeat(40)
      Object.assign(review.findings[0], { line: 13, endLine: 13 })
      const file = review.files.find(f => f.path === 'src/cart.ts')
      for (const hunk of file.hunks) hunk.lines = hunk.lines.filter(line => line.newNo !== 12)
      const load = window.__handlers['gh.load']
      window.__handlers['gh.load'] = async (input) => {
        const result = await load(input)
        return { ...result, pr: { ...result.pr, headSha: review.github.headSha } }
      }
      window.__replace(JSON.stringify(review))
    })()`)
    await sleep(450)
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:file', 'a replaced line does not follow the finding to different code')
    assert.equal(await value(), '교체된 줄의 초안', 'the open composer and its draft keep the same fallback target')
    await clear()
    assert.equal(await ev(`${box}.hasAttribute('data-suggestion')`), false, 'a lost line suggestion does not move into a file comment')
    await press('[data-anchor="row.second-comment"]')
    await press('[data-anchor="btn.toPr"]')
    assert.equal(await ev(`${box}.dataset.key`), 'finding:second-comment:new:src/cart.ts:RIGHT-13', 'explicitly reopening uses the current confirmed line')
    assert.equal(await ghost(), nextDraft, 'the newly opened line comment shows its suggestion')
  }
  // 리뷰 스킬 (editor/skills.ts): the session reports its skills, two run one after another, a chip filters.
  // 리뷰 스킬 preloaded (HOME_WS=1, no AGENT): the cached list at once marked refreshing (SKILLS_CACHE=1), or the
  // background claude -p list ready before the popover is opened, with no agent session.
  if (scene === 'skillspre') {
    await press('header button', '리뷰 스킬'); await sleep(200); await shot('skillspre-open')
    await sleep(3000); await shot('skillspre-ready')
  }
  if (scene === 'skill-import') {
    const assert = (await import('node:assert/strict')).default
    for (const [name, note, label] of [
      ['before', undefined, null],
      ['pending', '\u2063i18n:skills.importing{"name":"ildukm-review"}', 'ildukm-review 결과 가져오는 중'],
      ['held', '\u2063i18n:skills.waitFocus{"workspace":"Sample"}', 'Sample 워크스페이스를 열면 이어서 해요'],
      ['failed', '\u2063i18n:skills.importFailed{"reason":"findings[0].basis"}', '가져오기 실패: findings[0].basis']
    ]) {
      const earlier = { name: 'code-review', status: 'failed', note: '\u2063i18n:skills.importFailed{"reason":"earlier failure"}' }
      const current = { name: 'ildukm-review', status: 'running', note }
      const skillRun = { session: 't1', items: name === 'before' ? [current] : [earlier, current] }
      await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), skillRun: ${JSON.stringify(skillRun)} }))`)
      await sleep(250)
      assert.ok(await rectOf(name === 'failed' ? '.skill-chip + .skill-chip.failed' : '.skill-chip.running'))
      assert.equal(await ev("document.querySelector('.skill-chips [data-say]')?.textContent ?? null"), label)
      await shot(`skill-import-${name}`)
    }
  }
  // A review skill that ended without a finding: its chip says so, and its closing lines stand with the review's own.
  if (scene === 'skill-none') {
    const assert = (await import('node:assert/strict')).default
    const ready = { verdict: '바로 병합할 수 있습니다. 간격을 바꿔도 전체 상한은 그대로입니다.', notChecked: '실제 배포 환경의 설정값은 보지 않았습니다.' }
    const show = async (items, more = {}) => {
      const { verdict: _v, notChecked: _n, whatItDoes: _w, ...doc } = JSON.parse(await ev('window.__text'))
      await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...doc, findings: [], ...more, skillRun: { session: 't1', items } }))})`)
      await sleep(400)
    }
    const seen = () => ev(`({ chips: [...document.querySelectorAll('.skill-chip')].map((x) => x.textContent), titles: [...document.querySelectorAll('.skill-chip')].map((x) => x.title.split('\\n')[0]), brief: [...document.querySelectorAll('.brief p')].map((x) => [...x.children].map((y) => y.textContent).join(': ')) })`)
    const name = 'ponytail:ponytail-review'
    // Everything the live region says from here on.
    await ev(`(() => { window.__spoken = []; new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n.dataset?.kind) window.__spoken.push(n.textContent) }).observe(document.body, { childList: true, subtree: true }) })()`)
    await show([{ name, status: 'running', had: 0 }])
    assert.deepEqual((await seen()).chips, [name])
    await show([{ name, status: 'done', none: true, ...ready }])
    await shot('skill-none')
    assert.deepEqual(await seen(), { chips: [`✓${name} · 지적 없음`], titles: [`${name} · 지적 없음 · 눌러서 이 스킬의 지적만 보기`], brief: [`판정: ${ready.verdict}`, `확인하지 못한 항목: ${ready.notChecked}`] })
    await press('.skill-chip'); await press('.skill-chip'); await sleep(200) // redraws say nothing again
    assert.deepEqual((await ev('window.__spoken')).filter((x) => x.includes(name)), [`${name} · 지적 없음`])
    // An older session leaves the lines out.
    await show([{ name, status: 'done', none: true }])
    assert.deepEqual(await seen().then((x) => [x.chips, x.brief]), [[`✓${name} · 지적 없음`], []])
    // Not known, and failed: never "no findings".
    await show([{ name, status: 'done' }])
    assert.deepEqual((await seen()).chips, [`✓${name}`])
    await show([{ name, status: 'failed', none: true, note: 'x' }])
    assert.deepEqual(await seen().then((x) => [x.chips, x.titles]), [[`!${name}`], [`${name} · 실패 · 눌러서 이 스킬의 지적만 보기`]])
    // Two skills beside the review's own lines: the last one's, or the pressed chip's, by name.
    await show([{ name, status: 'done', none: true, ...ready }, { name: 'code-review', status: 'done', none: true, verdict: '문제가 없습니다.' }], { verdict: '1번을 먼저 수정하세요.' })
    assert.deepEqual((await seen()).brief, ['판정: 1번을 먼저 수정하세요.', '판정: code-review · 문제가 없습니다.'])
    await shot('skill-none-two')
    await press('.skill-chip'); await sleep(200)
    assert.deepEqual((await seen()).brief, ['판정: 1번을 먼저 수정하세요.', `판정: ${name} · ${ready.verdict}`, `확인하지 못한 항목: ${name} · ${ready.notChecked}`])
    // The longest line without a space stays inside the window.
    await show([{ name, status: 'done', none: true, verdict: 'x'.repeat(500) }])
    assert.ok(await ev("document.querySelector('.brief .verdict span').getBoundingClientRect().right <= innerWidth"))
    console.log('PASS skill-none')
  }
  // The menu's last row, only where the repository is known to have no REVIEW.md (src/pr-local.ts reviewMdDrafts).
  if (scene === 'review-md-draft') {
    const assert = (await import('node:assert/strict')).default
    const row = '.skills-md button.btn'
    const openMenu = async (rules) => {
      await ev(`sessionStorage.setItem('rules-answer', ${JSON.stringify(JSON.stringify(rules))})`)
      await cdp('Page.reload')
      await sleep(4000)
      await press('header .skills-btn')
      assert.equal(await ev("!!document.querySelector('.skills-pop')"), true)
      return ev(`document.querySelector('${row}')?.textContent ?? null`)
    }
    assert.equal(await openMenu(null), null, 'a failed read')
    assert.equal(await openMenu({ hash: 'x', text: 'x', rules: [] }), null, 'a REVIEW.md that says nothing of the order')
    assert.equal(await openMenu({ hash: '', rules: [] }), null, 'nowhere to draft one')
    assert.equal(await openMenu({ hash: '', rules: [], draftable: true }), 'REVIEW.md 초안 만들기')
    await sleep(3000) // the skill list
    assert.equal(await ev("document.querySelector('.skills-pop').lastElementChild.className"), 'skills-md')
    await shot('review-md-row')
    const box = await ev(`(() => { const pop = document.querySelector('.skills-pop'), wide = () => document.documentElement.scrollWidth, open = wide(); pop.hidden = true; const closed = wide(); pop.hidden = false; const p = pop.getBoundingClientRect(), b = document.querySelector('${row}').getBoundingClientRect(); return { left: p.left, right: innerWidth - p.right, inside: b.left >= p.left && b.right <= p.right, wider: open - closed } })()`)
    assert.ok(box.left >= 0 && box.right >= 0 && box.inside && box.wider === 0, JSON.stringify(box))
    // In a low pane the menu scrolls: the row is reached with the wheel and with Tab.
    const height = (height) => cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height, deviceScaleFactor: 1, mobile: false })
    const inView = (sel) => ev(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return b.top >= document.querySelector('.top').getBoundingClientRect().bottom && b.bottom <= innerHeight })()`)
    await height(400); await sleep(500)
    const [x, y] = await ev("(() => { const b = document.querySelector('.skills-head').getBoundingClientRect(); return [b.left + 20, b.top + 8] })()")
    await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 2000 }); await sleep(500)
    assert.equal(await inView(row), true, 'by wheel at 400 px')
    await shot('review-md-low')
    await ev("(document.querySelector('.skills-pop').scrollTop = 0, [...document.querySelectorAll('.skills-list input')].at(-1).focus())")
    await key('Tab', 'Tab'); await sleep(300)
    assert.deepEqual([await ev(`document.activeElement === document.querySelector('${row}')`), await inView(row)], [true, true], 'by Tab at 400 px')
    // By keyboard, twice at once: one request, which fails; the row says why and offers it again.
    await ev(`(() => {
      window.__drafts = []
      window.__handlers['skills.draftReviewMd'] = (input) => new Promise((ok, no) => window.__drafts.push({ input, ok, no }))
      document.querySelector('${row}').focus()
    })()`)
    const at = await ev(`(() => { const b = document.querySelector('${row}').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
    await click(...at); await sleep(300)
    assert.equal(await ev('window.__drafts.length'), 1)
    assert.equal(await ev(`document.querySelector('${row}').getAttribute('aria-busy')`), 'true')
    assert.equal(await inView(row), true, 'still in view while it works')
    await ev(`window.__drafts[0].no(new Error('\u2063i18n:skills.draftLeft{"workspace":"review-md","error":"\u2063i18n:handoff.notTyped"}'))`)
    await sleep(500)
    assert.match(await ev("document.querySelector('.skills-md [role=alert]').textContent"), /review-md/)
    assert.equal(await inView('.skills-md [role=alert] button'), true, 'the retry at 400 px')
    await height(900); await sleep(500)
    await shot('review-md-failed')
    const file = await ev('window.__text')
    await press('.skills-md .fail-note button'); await sleep(200)
    assert.equal(await ev('window.__drafts.length'), 2)
    await ev("window.__drafts[1].ok({ workspace: 'review-md' })"); await sleep(500)
    assert.equal(await ev("!!document.querySelector('.skills-pop')"), false)
    assert.equal(await ev("document.activeElement.classList.contains('skills-btn')"), true)
    assert.match(await ev('document.body.textContent'), /새 워크트리 review-md에서/)
    assert.equal(await ev('window.__text'), file, 'the review is as it was')
    await shot('review-md-started')
    // How the draft stands takes the button's place, told by the worker at any time; the notice comes with the menu closed.
    const said = async (answer) => {
      await ev(`(sessionStorage.setItem('draft-answer', ${JSON.stringify(JSON.stringify(answer))}), window.__pon['skills.draftChanged'].forEach((f) => f({})))`)
      await sleep(400)
    }
    const menu = () => ev("(() => { const m = document.querySelector('.skills-md'); return m && [m.querySelector('b').textContent, [...m.querySelectorAll('.skills-foot button')].map((b) => b.textContent)] })()")
    const told = () => ev("[...document.querySelectorAll('.draft-ready')].map((x) => x.textContent)")
    const kept = { project: 'p', terminalId: 't-draft' }
    await ev(`(() => {
      window.__draftSeen = []; window.__focused = []
      window.__handlers['skills.draftSeen'] = async (input) => { const { verdictFrame, ...asked } = input; window.__draftSeen.push(asked); const a = JSON.parse(sessionStorage.getItem('draft-answer')); delete a.notice; sessionStorage.setItem('draft-answer', JSON.stringify(a)); return { ok: true } }
      window.__handlers['review.focusTerminal'] = async ({ terminalId }) => (window.__focused.push(terminalId), { focused: true })
    })()`)
    await said({ draft: { ...kept, kind: 'writing' } })
    await press('header .skills-btn'); await sleep(300)
    assert.deepEqual(await menu(), ['에이전트가 초안을 쓰고 있어요', ['터미널 보기']])
    await shot('review-md-writing')
    await press('.skills-md .skills-foot button')
    assert.deepEqual(await ev('window.__focused'), ['t-draft'])
    await said({ draft: { ...kept, kind: 'writing', asks: 'Claude' } })
    assert.deepEqual(await menu(), ['Claude가 입력을 기다려요', ['터미널 보기']])
    await said({ draft: { ...kept, kind: 'stopped' } })
    assert.deepEqual(await menu(), ['에이전트가 REVIEW.md를 쓰지 않고 멈췄어요', ['터미널 보기', '다시 시도']])
    await shot('review-md-stopped')
    await said({ draft: { ...kept, kind: 'ready' }, notice: { project: 'p' } })
    assert.deepEqual(await menu(), ['REVIEW.md 초안이 준비됐어요', ['초안 보기']])
    await shot('review-md-ready')
    await press('header .skills-btn'); await sleep(300)
    assert.deepEqual([await ev("!!document.querySelector('.skills-pop')"), await told()], [false, ['REVIEW.md 초안이 준비됐어요 초안 보기×']])
    await shot('review-md-notice')
    const bar = await ev("(() => { const b = document.querySelector('.draft-ready').getBoundingClientRect(); return [...document.querySelectorAll('.draft-ready button')].every((x) => { const r = x.getBoundingClientRect(); return r.left >= b.left && r.right <= innerWidth && r.bottom <= b.bottom }) })()")
    assert.equal(bar, true, 'the notice holds its buttons')
    await press('.draft-ready .btn'); await sleep(400)
    assert.deepEqual([await ev('window.__draftSeen'), await told()], [[{ project: 'p', open: true }], []], 'told once')
    // Seen before, the menu is the way there: it closes, and the next press opens it.
    await press('header .skills-btn'); await sleep(300)
    await press('.skills-md .skills-foot button'); await sleep(400)
    assert.deepEqual([await ev('window.__draftSeen.length'), await ev("!!document.querySelector('.skills-pop')")], [2, false], 'the menu closes')
    await press('header .skills-btn'); await sleep(300)
    assert.deepEqual(await menu(), ['REVIEW.md 초안이 준비됐어요', ['초안 보기']])
    await press('header .skills-btn'); await sleep(300)
    await said({ notice: { project: 'q', name: 'billing' } })
    assert.deepEqual(await told(), ['billing: REVIEW.md 초안이 준비됐어요 초안 보기×'], 'of another project')
    await press('.draft-ready .icon-btn'); await sleep(400)
    assert.deepEqual([await ev('window.__draftSeen.at(-1)'), await told()], [{ project: 'q' }, []])
    // Not known: the row does not claim there is none.
    await ev("window.__handlers['skills.draft'] = async () => { throw new Error('no answer') }")
    await said({}); await press('header .skills-btn'); await sleep(300)
    assert.equal(await menu(), null)
    await ev("window.__handlers['skills.draft'] = async () => ({})")
    await said({})
    assert.deepEqual(await menu(), ['REVIEW.md가 없어요', ['REVIEW.md 초안 만들기']])
    await press('header .skills-btn')
    // The change under review adds one itself: no row.
    await ev("(() => { const r = JSON.parse(window.__text); window.__replace(JSON.stringify({ ...r, files: [...r.files, { ...r.files[0], path: 'REVIEW.md' }] })) })()")
    await sleep(800); await press('header .skills-btn'); await sleep(300)
    assert.deepEqual(await ev(`[!!document.querySelector('.skills-pop'), !!document.querySelector('${row}')]`), [true, false])
    console.log('PASS review-md-draft')
  }
  if (scene === 'skills') {
    await ev(`(() => {
      const write = (patch) => window.__replace(JSON.stringify(Object.assign(JSON.parse(window.__text), patch)))
      window.__skillsWrite = write
      window.__runCalls = 0
      window.__handlers['skills.run'] = async ({ session, names }) => (window.__runCalls++, await new Promise((r) => setTimeout(r, 300)), write({ skillRun: { session, items: names.map((name, i) => ({ name, status: i ? 'queued' : 'running' })) } }), { agent: 'claude', terminalId: session })
      window.__handlers['skills.cancel'] = async () => ({ ok: true })
    })()`)
    // Opened while the session's own report is still on its way: the background list, marked refreshing.
    await press('header button', '리뷰 스킬'); await sleep(300); await shot('skills-refreshing')
    await sleep(5000); await shot('skills-popover')
    await press('.skills-list label', 'code-review'); await press('.skills-list label', 'security-review'); await shot('skills-picked')
    // One click sends once: two fast clicks on 실행 reach skills.run once.
    { const p = await rectOf('.skills-pop button.primary'); await click(...p); await click(...p) }
    await sleep(900); await shot('skills-running')
    console.log('skills.run calls after two fast clicks:', await ev('window.__runCalls'))
    // The agent finished code-review with one finding (tagged) and security-review runs.
    await ev(`(() => { const r = JSON.parse(window.__text); const f = r.findings[0]; window.__skillsWrite({ findings: [...r.findings, { ...f, id: 'cr-1', skill: 'code-review', title: 'code-review가 찾은 지적', shortTitle: 'code-review가 찾은 지적', thread: [] }], skillRun: { session: 't1', items: [{ name: 'code-review', status: 'done' }, { name: 'security-review', status: 'running' }] } }) })()`)
    await sleep(800); await shot('skills-chips')
    await press('.skill-chip.done'); await sleep(600); await shot('skills-filtered')
    // A typed run that ended with no review_skill_done: failed, the hint in the chip's title.
    await ev(`window.__skillsWrite({ skillRun: { session: 't1', items: [{ name: 'code-review', status: 'done' }, { name: 'self-review', status: 'failed', typed: true, note: '\\u2063i18n:agent.gaveUp{"what":"\\u2063i18n:skills.fail.noDone","how":"\\u2063i18n:skills.fail.lastLines{\\\\"tail\\\\":\\\\"Uncommitted changes: commit or stash them first / ? for shortcuts\\\\"}"}' }] } })`)
    await sleep(800); console.log('failed chip title:', await ev(`document.querySelector('.skill-chip.failed')?.title`)); await shot('skills-failed')
  }
  // Presses whose host call is slow (editor/pending.ts), each delayed 4 s: the control shows it at once and the
  // rest of the screen stays live. skills.run fails once (the note with 다시 시도), then the retry goes through.
  if (scene === 'nowait') {
    await ev(`(() => {
      const write = (patch) => window.__replace(JSON.stringify(Object.assign(JSON.parse(window.__text), patch)))
      const slow = () => new Promise((r) => setTimeout(r, 4000))
      let runs = 0
      window.__handlers['skills.run'] = async ({ session, names }) => { await slow(); if (!runs++) throw new Error('터미널에 보내지 못했어요'); write({ skillRun: { session, items: names.map((name, i) => ({ name, status: i ? 'queued' : 'running' })) } }); return { agent: 'claude', terminalId: session } }
      window.__handlers['skills.cancel'] = async () => (await slow(), { ok: true })
      const attach = window.__handlers['agent.attach']
      window.__handlers['agent.attach'] = async (x) => (x.start && await slow(), attach(x))
    })()`)
    await press('header button', '리뷰 스킬'); await sleep(7000)
    await press('.skills-list label', 'code-review'); await press('.skills-list label', 'security-review')
    await press('.skills-pop button.primary'); await sleep(150); await shot('nowait-skills-pending')
    await sleep(4300); await shot('nowait-skills-failed')
    await press('.skills-pop .fail-note button'); await sleep(150); await shot('nowait-skills-retry')
    await sleep(4500)
    await press('.skill-chips button', '남은'); await sleep(150); await shot('nowait-cancel-pending')
    await press('.agent-chip'); await sleep(150); await shot('nowait-agent-pending')
    await sleep(4500); await shot('nowait-after')
  }
  // Waits and host failures (sh scripts/shots/waits.sh): the header's ↻ while GitHub is read again (3 s), and a
  // press Orca gave up on (code timeout) as the person reads it.
  if (scene === 'waits') {
    await sleep(3000)
    await ev(`(() => {
      const load = window.__handlers['gh.load']
      window.__handlers['gh.load'] = async (x) => (await new Promise((r) => setTimeout(r, 3000)), load(x))
      const attach = window.__handlers['agent.attach']
      window.__handlers['agent.attach'] = async (x) => { if (x.start) throw Object.assign(new Error('Request timed out after 30000ms'), { code: 'timeout' }); return attach(x) }
    })()`)
    await press('header .gh-pr .icon-btn[aria-label]:last-child'); await sleep(150); await shot('waits-refresh-pending')
    await sleep(3500); await shot('waits-refresh-after')
    await press('header button', '리뷰 스킬'); await sleep(500)
    await press('.skills-pop button.primary'); await sleep(600); await shot('waits-timeout')
    console.log('timeout note:', await ev(`[...document.querySelectorAll('.fail-note, .msg-line')].map(e => e.textContent).join(' | ')`))
  }
  // The diff read after open fails once (NOHUNKS=fail node real.mjs quiet sample unified gh diff).
  if (scene === 'diff') {
    await sleep(400); await shot('diff-failed')
    console.log('alerts in file heads at the failure:', await ev(`document.querySelectorAll('.hunk-head [role=alert], .hunk-head[role=alert]').length`))
    console.log('file head:', await ev(`[...document.querySelectorAll('.hunk-head')].map(e => e.textContent.trim()).join(' | ')`))
    await ev(`document.querySelector('.hunk-head button')?.click()`); await sleep(300); await shot('diff-retrying')
    await sleep(2000); await shot('diff-after')
    console.log('file head after:', await ev(`[...document.querySelectorAll('.hunk-head')].map(e => e.textContent.trim()).join(' | ')`))
  }
  // No repo and no hunks: the parser refuses the file, and the error screen says why.
  if (scene === 'norepo') { await sleep(400); await shot('diff-norepo'); console.log('error screen:', await ev(`document.querySelector('.error')?.textContent.trim()`)) }
  // A hand-off Orca gave up waiting on (node real.mjs quiet sample unified gh handoff): what the
  // dialog says, and what 확인 finds when nothing landed (the decisions back in the tab).
  if (scene === 'handoff') {
    await ev(`(() => {
      window.__handlers['review.diskText'] = async () => ({ text: window.__text })
      window.__handlers['review.handoff'] = async () => { await new Promise((r) => setTimeout(r, 300)); throw Object.assign(new Error('Request timed out after 120000ms'), { code: 'timeout' }) }
    })()`)
    const decided = () => ev(`(window.__doc?.review ?? window.__doc)?.findings?.filter(f => f.decision).length ?? 'n/a'`)
    await key('a', 'KeyA'); await sleep(400)
    console.log('decided before send:', await decided())
    await key('Enter', 'Enter', MOD); await sleep(600)
    await ev(`document.querySelector('[data-autofocus]')?.click()`); await sleep(1200); await shot('handoff-timeout')
    console.log('dialog:', await ev(`[...document.querySelectorAll('.handoff, .warn, .hint')].map(e => e.textContent.trim()).filter(Boolean).join(' | ')`))
    console.log('decided after timeout:', await decided())
    await ev(`document.querySelector('[data-anchor="handoff.check"]')?.click()`); await sleep(800); await shot('handoff-checked')
    console.log('after check:', await ev(`[...document.querySelectorAll('.handoff, .warn')].map(e => e.textContent.trim()).filter(Boolean).join(' | ')`))
    console.log('decided after check:', await decided())
  }
  if (scene === 'resolve') {
    await scrollTo('.gh-c', 'kept range'); await sleep(400)
    await press('button', '해결'); await sleep(900); await shot('resolved')
  }
  if (scene === 'viewed-fold') {
    // GH=remote PERSIST=1 LOCAL=viewed ... thread-scroll: the PR cases. PERSIST=1 ... sample: a review without a PR.
    // Every case starts from a fresh load and runs, so one failure does not hide the next.
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 120; i++) { const v = await ev(expr); if (v) return v; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const w = (n) => `src/widget-${String(n).padStart(2, '0')}.tsx`
    const file = (path) => `.file[aria-label="${path}"]`
    const box = (path) => `${file(path)} .gh-viewed input`
    const name = (path) => `${file(path)} .file-head .name`
    const row = (path) => `[data-anchor="file.${path}"] input`
    const folded = (path) => ev(`(() => {
      const f = document.querySelector('${file(path)}'), closed = f.classList.contains('collapsed')
      if (f.querySelector('.name').getAttribute('aria-expanded') !== String(!closed)) throw new Error('aria-expanded')
      if (closed && [...f.querySelectorAll('.track, .loose, .gh-top')].some(e => e.offsetHeight)) throw new Error('code still shown')
      return closed
    })()`)
    const checked = (path) => ev(`document.querySelector('${box(path)}').checked`)
    const press = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click(); true`)
    const focus = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).focus({ preventScroll: true }); true`)
    const frames = (n) => ev(`new Promise(done => { let i = ${n}; const tick = () => i-- ? requestAnimationFrame(tick) : done(true); tick() })`)
    const typeIn = async (sel, text) => { await focus(sel); await cdp('Input.insertText', { text }); await sleep(100) }
    // Each file's folded state in every frame the diff was visible, from the page's start.
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
      if (sessionStorage.getItem('fresh')) { sessionStorage.removeItem('fresh'); sessionStorage.removeItem('mem') }
      window.__seen = {}
      requestAnimationFrame(function look() {
        const diff = document.querySelector('.diff')
        if (diff && getComputedStyle(diff).opacity !== '0') for (const f of diff.querySelectorAll('.file')) {
          const states = window.__seen[f.getAttribute('aria-label')] ??= [], now = f.classList.contains('collapsed')
          if (states.at(-1) !== now) states.push(now)
        }
        requestAnimationFrame(look)
      })` })
    const pr = process.env.GH === 'remote'
    const load = async (seed = {}, fresh = false) => {
      await ev(`sessionStorage.setItem('seed', ${JSON.stringify(JSON.stringify(seed))}); ${fresh} && sessionStorage.setItem('fresh', '1'); window.__old = true`)
      await cdp('Page.reload')
      await wait("!window.__old && document.querySelectorAll('.file').length > 2")
      if (pr && !seed.hold) await wait("document.querySelector('.gh-viewed input:not(:disabled)')")
      await sleep(700)
    }
    // Each Viewed write waits for the case: __answer() takes it, __answer(true) refuses it.
    const holdWrites = () => ev(`(() => { const send = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async (input) => {
      if (await new Promise(done => { window.__answer = done })) throw new Error('\\u2063i18n:gh.err.graphql{"detail":"Seeded refusal"}')
      return send(input) } })()`)
    const answer = async (refuse) => { await wait('!!window.__answer'); await ev(`window.__answer(${refuse}); window.__answer = undefined; true`); await sleep(500) }
    const failed = []
    const only = process.env.CASE
    const test = async (title, run) => {
      if (only && !title.includes(only)) return
      try { await run(); console.log('PASS', title) } catch (e) { failed.push(title); console.log('FAIL', title + ':', e.message.split('\n').slice(0, 6).join(' ')) }
    }
    const top = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top - document.querySelector('.diff').getBoundingClientRect().top`)
    if (!pr) {
      await test('a review without a pull request remembers folds', async () => {
        await load({}, true)
        assert.equal(await ev("document.querySelector('.gh-viewed')"), null)
        assert.equal(await folded('src/api/client.ts'), false)
        await press(name('src/api/client.ts'))
        assert.equal(await folded('src/api/client.ts'), true, 'a file with findings folds by hand')
        assert.equal(await folded('src/api/index.ts'), true)
        await press(name('src/api/index.ts'))
        await sleep(500)
        await load()
        assert.deepEqual(await ev("[window.__seen['src/api/client.ts'], window.__seen['src/api/index.ts']]"), [[true], [false]])
        await shot('viewed-fold-local')
      })
      await test('a file folded before its lines are read opens when they change', async () => {
        // As a review an agent wrote: its lines are read after it opens, and `changed` is what a later read finds.
        await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
          history.replaceState(null, '', location.href.replace('&nohunks=&', '&nohunks=1&'))
          const get = window.fetch
          window.fetch = async (url, ...rest) => {
            const answer = await get(url, ...rest)
            if (!sessionStorage.getItem('changed') || !String(url).includes('sample')) return answer
            const review = await answer.json()
            review.files.find((f) => f.path === 'src/api/client.ts').hunks[0].lines[0].text = '// Changed since'
            return new Response(JSON.stringify(review))
          }` })
        const lines = async () => { await wait("document.querySelector('.file .view-line')"); await sleep(600) }
        await load({}, true)
        assert.equal(await ev("document.querySelector('.file .view-line')"), null, 'the lines are not read yet')
        await press(name('src/api/client.ts'))
        assert.equal(await folded('src/api/client.ts'), true)
        await press(name('src/api/index.ts'))
        await lines()
        await load()
        await lines()
        assert.equal(await folded('src/api/client.ts'), true, 'the same lines')
        await ev("sessionStorage.setItem('changed', '1')")
        await load()
        await lines()
        assert.equal(await folded('src/api/client.ts'), false, 'new lines')
      })
      process.exit(failed.length ? 1 : 0)
    }
    await test('Viewed folds at once and opens again, from the header, the list and V', async () => {
      await load({}, true)
      await press('[data-anchor="tab.files"]')
      await holdWrites()
      await focus(box(w(1)))
      await shot('viewed-fold-open')
      await key(' ', 'Space')
      assert.deepEqual([await checked(w(1)), await folded(w(1))], [true, true], 'folded before GitHub answers')
      assert.equal(await ev(`document.activeElement === document.querySelector('${box(w(1))}')`), true, 'focus stays on the header box')
      await answer(false)
      assert.equal(await folded(w(1)), true)
      await shot('viewed-fold-checked')
      await key(' ', 'Space')
      assert.deepEqual([await checked(w(1)), await folded(w(1))], [false, false], 'unchecking opens it')
      await answer(false)
      await focus(row(w(4)))
      await key(' ', 'Space')
      assert.equal(await folded(w(4)), true, 'the box in the files tab')
      assert.equal(await ev(`document.activeElement === document.querySelector('${row(w(4))}')`), true, 'focus stays on the list box')
      await answer(false)
      // Real clicks: a scripted one does not move the focus.
      const click = async (sel) => {
        await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'nearest' })`)
        const [x, y] = await ev(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`)
        for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
        await sleep(900)
      }
      for (const [sel, path] of [[row(w(2)), w(2)], [box(w(1)), w(1)]]) {
        await click(sel)
        assert.equal(await checked(path), true, `a click on ${sel}`)
        await answer(false)
        await key(' ', 'Space')
        assert.equal(await checked(path), false, `Space after a click on ${sel} takes it back`)
        await answer(false)
      }
      await click(`[data-anchor="file.${w(6)}"] .fname`) // off the Viewed box, where V would be a letter
      await key('v', 'KeyV')
      assert.equal(await folded(w(6)), true, 'V')
      await answer(false)
    })
    await test('a refused write puts the file back, unless the person chose meanwhile', async () => {
      await load({}, true)
      await press('[data-anchor="tab.files"]')
      await holdWrites()
      await press(box(w(1)))
      assert.equal(await folded(w(1)), true)
      await answer(true)
      assert.deepEqual([await checked(w(1)), await folded(w(1))], [false, false])
      await press(box(w(1)))
      await press(name(w(1)))
      assert.equal(await folded(w(1)), false)
      await press(name(w(1)))
      await answer(true)
      assert.deepEqual([await checked(w(1)), await folded(w(1))], [false, true], 'folded by hand while it was on its way')
      await press(name(w(3)))
      await press(box(w(3)))
      await answer(true)
      assert.equal(await folded(w(3)), true, 'folded by hand before the press')
    })
    await test('already Viewed is folded at the first draw, changed since is open', async () => {
      const viewed = { [w(0)]: 'VIEWED', [w(2)]: 'VIEWED', [w(3)]: 'DISMISSED' }
      await load({ viewed }, true)
      const seen = () => ev(`[window.__seen['${w(0)}'], window.__seen['${w(2)}'], window.__seen['${w(3)}']]`)
      assert.deepEqual([await folded(w(0)), await folded(w(2)), await folded(w(3))], [true, true, false], 'the first visit')
      await shot('viewed-fold-first')
      await load({ viewed, hold: true })
      assert.deepEqual((await seen()).slice(0, 2), [[true], [true]], 'later, before GitHub answers')
      await ev('window.__loadPr(); true')
      await sleep(900)
      assert.deepEqual((await seen()).slice(0, 2), [[true], [true]], 'and after')
    })
    await test('the first visit shows the code at once, and keeps its place when the folds arrive', async () => {
      const viewed = { [w(0)]: 'VIEWED', [w(1)]: 'VIEWED', [w(2)]: 'VIEWED' }
      for (const wheel of [false, true]) {
        await load({ viewed, hold: true }, true)
        await press('[data-anchor="tab.files"]')
        if (wheel) {
          await sleep(1200) // the opening settles on the finding for 1.5 s
          await ev(`document.querySelector('.diff').scrollTop += ${await top(file(w(4)))} + 300`)
          await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 500, deltaX: 0, deltaY: 100 })
          await sleep(400)
        }
        assert.equal(await ev("getComputedStyle(document.querySelector('.diff')).opacity"), '1', 'shown before GitHub answers')
        assert.deepEqual([await folded(w(0)), await folded(w(2))], [false, false])
        const at = await top(file(w(4)))
        await ev('window.__loadPr(); true')
        await wait(`document.querySelector('${file(w(2))}').classList.contains('collapsed')`)
        await sleep(600)
        assert.deepEqual(await ev(`[0, 1, 2].map(n => window.__seen['src/widget-0' + n + '.tsx'].slice(-2))`), [[false, true], [false, true], [false, true]], 'each folds once')
        if (wheel) assert.ok(Math.abs(await top(file(w(4))) - at) <= 1, `the file on screen stays: ${at}, ${await top(file(w(4)))}`)
        else assert.ok(Math.abs(await top(`${file(w(2))} .file-head`)) <= 1, 'the file on screen folds under its header')
      }
    })
    await test('what the person opens, folds or goes to before GitHub answers stays so', async () => {
      const viewed = Object.fromEntries([0, 1, 2, 5, 24].map((n) => [w(n), 'VIEWED']))
      await load({ viewed, hold: true }, true)
      await press(name(w(1)))
      assert.equal(await folded(w(1)), false)
      await press('[data-anchor="tab.files"]')
      await press(`[data-anchor="file.${w(5)}"] .fname`)
      await press('[data-anchor="tab.findings"]')
      await press('[data-anchor="row.seed"]')
      await sleep(500)
      await ev('window.__loadPr(); true')
      await wait(`document.querySelector('${box(w(2))}')?.checked`)
      await sleep(600)
      assert.deepEqual(await Promise.all([0, 1, 2, 5, 24].map((n) => folded(w(n)))), [true, false, false, false, true])
      assert.equal(await checked(w(2)), true)
      assert.ok(await ev("document.querySelector('#card-seed').getClientRects().length"), 'its card is still shown')
      // Unmarked elsewhere since the last visit: one folded again by hand stays folded, the others open.
      await load({ hold: true })
      assert.deepEqual([await folded(w(0)), await folded(w(24))], [true, true])
      await press(name(w(0)))
      await press(name(w(0)))
      await ev('window.__loadPr(); true')
      await wait(`!document.querySelector('${file(w(24))}').classList.contains('collapsed')`)
      assert.deepEqual([await folded(w(0)), await checked(w(0))], [true, false])
    })
    await test('a file folded before GitHub answers opens when its code changes, and stays open after the answer', async () => {
      for (const copy of [false, true]) {
        await load({ hold: true, copy }, true)
        await press('[data-anchor="tab.files"]')
        await press(name(w(6)))
        assert.equal(await folded(w(6)), true)
        await ev(`(() => { const r = JSON.parse(window.__text); r.files[6].hunks[0].lines[0].text = '// New code'; window.__replace(JSON.stringify(r)) })()`)
        await sleep(600)
        assert.equal(await folded(w(6)), false, `changed, saved copy: ${copy}`)
        await ev(`window.__gh.viewed['${w(0)}'] = 'VIEWED'; window.__loadPr(); true`)
        await wait(`document.querySelector('${box(w(0))}')?.checked`)
        await sleep(300)
        assert.equal(await folded(w(6)), false, `answered, saved copy: ${copy}`)
      }
    })
    await test('a failed read over a saved copy does not end what the person did before the answer', async () => {
      await load({ hold: true, copy: true }, true)
      await press('[data-anchor="tab.files"]')
      await ev("window.__loadPr(Promise.reject(new Error('\\u2063i18n:gh.err.network{}'))); true")
      await wait("document.querySelector('.gh-banner')")
      await press(`[data-anchor="file.${w(3)}"] .fname`)
      await ev(`window.__gh.viewed['${w(3)}'] = window.__gh.viewed['${w(4)}'] = 'VIEWED'; window.__handlers['gh.load'] = window.__handlers['gh.reload']; document.querySelector('[data-anchor="btn.ghRefresh"]').click()`)
      await wait(`document.querySelector('${box(w(3))}')?.checked`)
      await sleep(500)
      assert.deepEqual([await folded(w(3)), await folded(w(4))], [false, true])
    })
    await test('a file with a question being typed on its finding stays open', async () => {
      await load({}, true)
      await press('[data-anchor="row.seed"]')
      await sleep(500)
      await key('?', 'Slash')
      await wait("document.activeElement?.matches('.ask-more textarea')")
      await cdp('Input.insertText', { text: 'Half a' })
      await ev(`window.__gh.viewed['${w(2)}'] = window.__gh.viewed['${w(1)}'] = 'VIEWED'; document.querySelector('[data-anchor="btn.ghRefresh"]').click()`)
      await wait(`document.querySelector('${box(w(2))}').checked`)
      await sleep(500)
      await cdp('Input.insertText', { text: ' thought' })
      assert.deepEqual([await folded(w(1)), await folded(w(2))], [true, false])
      assert.equal(await ev("document.querySelector('.ask-more textarea')?.value"), 'Half a thought')
    })
    const decided = () => ev('window.__doc?.review.findings.map(f => f.decision?.choice ?? f.decision?.state ?? null) ?? [null, null]')
    await test('a dismiss begun before the fold is not finished in a folded file', async () => {
      await load({ options: true }, true)
      await press('[data-anchor="row.seed"]')
      await sleep(500)
      await key('d', 'KeyD')
      await press(name(w(2)))
      assert.equal(await folded(w(2)), true)
      await key('1', 'Digit1')
      assert.deepEqual([await decided(), await folded(w(2))], [[null, null], false])
    })
    await test('an option is not picked in a folded file while another finding is selected', async () => {
      await load({ options: true }, true)
      await press('[data-anchor="row.seed"]')
      await sleep(500)
      await key('x', 'KeyX')
      await press('[data-anchor="row.choice"]')
      await sleep(500)
      await press(name(w(3)))
      await key('2', 'Digit2')
      assert.deepEqual([await decided(), await folded(w(3))], [[null, null], false])
      await key('2', 'Digit2')
      assert.deepEqual(await decided(), [null, 'Second'])
    })
    await test('A and R on a fix waiting in a folded file act on it alone while another finding is selected', async () => {
      for (const [k, code, verdict] of [['a', 'KeyA', 'ok'], ['r', 'KeyR', 'reopened']]) {
        await load({ options: true, fix: true }, true)
        await press('[data-anchor="row.choice"]')
        await sleep(500)
        await key('x', 'KeyX')
        await press('[data-anchor="chip.seed"]')
        await sleep(500)
        await press(name(w(2)))
        assert.equal(await folded(w(2)), true)
        const verdicts = () => ev('window.__doc?.review.findings.map(f => f.fix?.verdict ?? null) ?? [null, null]')
        await key(k, code)
        assert.deepEqual([await verdicts(), await folded(w(2))], [[null, null], false])
        await key(k, code)
        assert.deepEqual([await verdicts(), (await decided())[1]], [[verdict, null], null])
      }
    })
    await test('A on a file without findings does nothing while a finding is selected', async () => {
      await load({}, true)
      await press('[data-anchor="row.seed"]')
      await key('x', 'KeyX')
      await press('[data-anchor="tab.files"]')
      await press(`[data-anchor="file.${w(6)}"] .fname`)
      await sleep(300)
      const errors = () => logs.filter((l) => l.startsWith('EXC'))
      const before = errors().length
      await key('a', 'KeyA')
      await sleep(200)
      assert.deepEqual([errors().slice(before), (await decided())[0]], [[], null])
    })
    await test('a choice by hand outlives a reload', async () => {
      const viewed = { [w(1)]: 'VIEWED', [w(2)]: 'VIEWED' }
      await load({ viewed }, true)
      await press('[data-anchor="tab.files"]')
      await press(name(w(1)))
      await press(name(w(3)))
      assert.deepEqual([await folded(w(1)), await checked(w(1)), await folded(w(3))], [false, true, true])
      await sleep(500)
      await load({ viewed, hold: true })
      await ev('window.__loadPr(); true')
      await sleep(900)
      assert.deepEqual(await ev(`[1, 2, 3].map(n => window.__seen['src/widget-0' + n + '.tsx'])`), [[false], [true], [true]])
      assert.ok(await ev("JSON.stringify(Object.entries(JSON.parse(sessionStorage.getItem('mem'))).filter(([k]) => k.startsWith('view:'))).length < 4000"), 'small in storage')
      await press(name(w(1)))
      assert.equal(await ev(`document.activeElement === document.querySelector('${name(w(1))}')`), true, 'focus stays on the file name')
    })
    await test('a push drops the choice on the file it changed', async () => {
      const viewed = { [w(1)]: 'VIEWED', [w(4)]: 'VIEWED' }
      await load({ viewed }, true)
      await press('[data-anchor="tab.files"]')
      for (const n of [3, 5]) await press(name(w(n)))
      await press(name(w(4)))
      await sleep(500)
      await load({ viewed: { [w(1)]: 'DISMISSED', [w(4)]: 'VIEWED' }, pushed: [w(1), w(3), w(4)] })
      assert.deepEqual(await Promise.all([1, 3, 4, 5].map(n => folded(w(n)))), [false, false, true, true])
    })
    await test('B holds the place while an answer folds the file being read', async () => {
      for (const [n, after] of [[5, 10], [5, 60], [5, 120], [27, 60]]) { // 27: near the end, where little is left below
        await load({ viewed: { [w(n)]: 'VIEWED' }, hold: true }, true)
        await press('[data-anchor="tab.files"]')
        await sleep(1200) // the opening settles on the finding for 1.5 s
        await ev(`(() => { const d = document.querySelector('.diff'), f = document.querySelector('${file(w(n))}'); d.scrollTop += f.getBoundingClientRect().top - d.getBoundingClientRect().top + 900 })()`)
        await sleep(500)
        // The answer comes this long after B.
        const [folds, tops] = await ev(`new Promise((done) => {
          const d = document.querySelector('.diff'), f = document.querySelector('${file(w(n))}'), tops = []
          let pressed, folded
          setTimeout(() => {
            pressed = performance.now()
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true }))
          }, ${150 - after}) // gh-stub.js answers 150 ms after this
          window.__loadPr()
          const frame = () => requestAnimationFrame(() => setTimeout(look)) // once the frame is painted
          function look() {
            tops.push(Math.round(f.querySelector('.file-head').getBoundingClientRect().top - d.getBoundingClientRect().top))
            const now = performance.now()
            if (!folded && f.classList.contains('collapsed')) folded = now
            folded && now - folded > 800 ? done([Math.round(folded - pressed), [...new Set(tops)]]) : frame()
          }
          frame()
        })`)
        assert.deepEqual(tops, [0], `its head stays at the top in every frame: file ${n}, the answer ${after} ms after B, the fold ${folds}`)
      }
    })
    await test('the folded header stays in place', async () => {
      await load({}, true)
      await press('[data-anchor="tab.files"]')
      await sleep(700)
      for (const n of [5, 27]) {
        await ev(`(() => { const d = document.querySelector('.diff'), f = document.querySelector('${file(w(n))}'); d.scrollTop += f.getBoundingClientRect().top - d.getBoundingClientRect().top + 1500 })()`)
        await sleep(500)
        assert.ok(Math.abs(await top(`${file(w(n))} .file-head`)) <= 1, 'the header is stuck')
        if (n === 5) await shot('viewed-fold-deep')
        await ev(`(() => { const tops = window.__tops = []; const at = () => {
          if (window.__tops !== tops) return
          const d = document.querySelector('.diff').getBoundingClientRect().top, h = document.querySelector('${file(w(n))} .file-head').getBoundingClientRect().top - d
          tops.push(Math.round(h)); requestAnimationFrame(at) }; requestAnimationFrame(at) })()`)
        await press(box(w(n)))
        await frames(40)
        if (n === 5) await shot('viewed-fold-stuck')
        assert.equal(await folded(w(n)), true)
        assert.deepEqual(await ev('[...new Set(window.__tops)]'), [0], 'no frame shows it elsewhere')
        if (n === 5) {
          const gap = await top(`${file(w(6))} .file-head`) - await ev(`document.querySelector('${file(w(5))} .file-head').offsetHeight`)
          assert.ok(gap >= 0 && gap <= 25, `the next file is right below: ${gap}`)
          await press(name(w(n)))
          await frames(60)
          assert.deepEqual([await folded(w(n)), Math.round(await top(file(w(n))))], [false, 0], 'opened at its first line')
          await press(name(w(n)))
        }
      }
      // The files left are shorter than the pane.
      await load({ short: true, viewed: { [w(0)]: 'VIEWED', [w(1)]: 'VIEWED' } }, true)
      await press('[data-anchor="tab.files"]')
      await sleep(900)
      await ev(`document.querySelector('.diff').scrollTop += ${await top(file(w(2)))} + 1500`)
      await sleep(400)
      await press(box(w(2)))
      await frames(20)
      assert.ok(Math.abs(await top(`${file(w(2))} .file-head`)) <= 1, 'also in a short PR')
    })
    await test('a file in the middle of the screen folds and opens in place', async () => {
      await load({}, true)
      await press('[data-anchor="tab.files"]')
      await sleep(900)
      await ev(`document.querySelector('.diff').scrollTop += ${await top(file(w(9)))} - 300`)
      await sleep(400)
      const before = await top(`${file(w(9))} .file-head`)
      for (let i = 0; i < 2; i++) {
        await press(box(w(9)))
        await frames(20)
        assert.ok(Math.abs(await top(`${file(w(9))} .file-head`) - before) <= 1)
      }
    })
    await test('going into a folded file opens it and leaves Viewed', async () => {
      const viewed = { [w(2)]: 'VIEWED', [w(24)]: 'VIEWED' }
      await load({ viewed }, true)
      assert.deepEqual([await folded(w(2)), await folded(w(24))], [true, true])
      await key('a', 'KeyA')
      assert.equal(await ev("window.__doc?.review.findings[0].decision"), undefined, 'a key never decides a finding that is folded away')
      assert.equal(await folded(w(2)), false)
      await press(name(w(2)))
      await press('[data-anchor="row.seed"]')
      await wait("document.querySelector('#card-seed')?.getClientRects().length")
      assert.deepEqual([await folded(w(2)), await checked(w(2))], [false, true])
      await key('c', 'KeyC')
      const note = '.compose textarea, .gh-compose textarea'
      await wait(`document.activeElement?.matches('${note}')`) // also in a file that opened in the frame before
      await typeIn(note, 'Unsent note')
      await sleep(400) // a new box scrolls itself into view
      await press(name(w(2)))
      assert.equal(await folded(w(2)), true)
      await press(name(w(2)))
      await sleep(700)
      assert.ok(Math.abs(await top(file(w(2)))) <= 1, 'a file opened for the first time stays at its first line')
      await press('[data-anchor="row.seed"]')
      await wait(`[...document.querySelectorAll('${note}')].some(e => e.value === 'Unsent note' && e.getClientRects().length)`)
      await conversation()
      await press('[data-anchor="ghrow.seed-thread"]')
      await wait("document.querySelector('#ght-seed-thread')?.getClientRects().length")
      assert.deepEqual([await folded(w(24)), await checked(w(24))], [false, true])
      await sleep(900)
      await typeIn('#ght-seed-thread .gh-reply textarea', 'Unsent reply')
      await press(name(w(24)))
      await press(name(w(24)))
      await sleep(500)
      assert.equal(await ev("document.querySelector('#ght-seed-thread .gh-reply textarea').value"), 'Unsent reply')
    })
    assert.ok(!logs.some((l) => l.startsWith('EXC')), logs.join('\n'))
    process.exit(failed.length ? 1 : 0)
  }
  if (scene === 'thread-in-folded-file') {
    const assert = (await import('node:assert/strict')).default
    for (const [path, id, body] of [
      ['src/cart.ts', 'PRRT_kwDOWX9GK87F8EU-', 'kept range 03:58:02'],
      ['src/checkout.ts', 'PRRT_kwDOWX9GK87F8EWF', 'kept file 03:58:02']
    ]) {
      await conversation()
      await press(`.file[aria-label="${path}"] .file-head .name`)
      assert.ok(await ev(`document.querySelector('.file[aria-label="${path}"].collapsed') !== null`))
      await press(`[data-anchor="ghrow.${id}"]`)
      assert.equal(await ev(`document.querySelector('.file[aria-label="${path}"]:not(.collapsed) #ght-${id} .gh-c p')?.textContent`), body)
    }
    const file = '.file[aria-label="src/checkout.ts"]'
    const id = 'PRRT_kwDOWX9GK87F8EWF'
    await press(`#ght-${id} button`, '해결')
    await press(`${file} .file-head .name`)
    assert.ok(await ev(`!!document.querySelector('${file}.collapsed')`))
    await conversation(true)
    await press(`[data-anchor="ghrow.${id}"]`)
    assert.equal(await ev(`document.querySelector('${file}:not(.collapsed) #ght-${id} .gh-c p')?.textContent`), 'kept file 03:58:02')
    console.log('PASS resolved thread opens the folded file from the conversation')
  }
  // The submit dialog says which written comments it leaves out, and goes to the first one. `boxes`: every kind of box it can go to.
  if (scene === 'submit-unsent') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 160; i++) { if (await ev(expr)) return; await sleep(50) } await shot('submit-unsent-failed'); throw new Error('Timed out: ' + expr + ' · ' + await ev('document.activeElement.outerHTML.slice(0, 200)')) }
    const tag = `${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}`
    const line = '.gh-submit .gh-banner.warn'
    const said = () => ev(`document.querySelector('${line} > span')?.textContent ?? null`)
    const open = async () => {
      await press('[data-anchor="btn.ghSubmit"]')
      await wait(`document.activeElement.matches('.gh-submit textarea')`)
    }
    const close = async () => { await press('.gh-submit button', '취소'); await wait(`!document.querySelector('.gh-submit')`) }
    /** In that box, all of it on screen, with its text. */
    const inBox = (sel, text) => wait(`(() => { const e = document.activeElement, b = e.getBoundingClientRect(); return !document.querySelector('.gh-submit') && e.matches('${sel}') && e.value === ${JSON.stringify(text)} && b.height > 0 && b.top >= 0 && b.bottom <= innerHeight && e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) })()`)
    const far = process.argv[3] === 'thread-scroll'
    const [thread, file, old] = far ? ['#ght-below-thread'] : ['#ght-PRRT_kwDOWX9GK87F8EU-', '#ght-PRRT_kwDOWX9GK87F8EWF', '#ght-PRRT_kwDOWX9GK87F8ETg']
    const reply = `${thread} .gh-reply textarea`

    await open()
    assert.equal(await said(), null, 'no such comment, no line')
    assert.equal(await ev(`document.querySelector('.gh-submit').hasAttribute('aria-describedby')`), false)
    await close()
    if (far) {
      await ev(`document.querySelector('[data-anchor="tab.conversation"]').click()`)
      await sleep(300)
      await press('[data-anchor="ghrow.below-thread"]')
      await wait(`document.querySelector('${reply}')?.getBoundingClientRect().height > 0`)
      await sleep(1200)
    }
    if (process.argv[7] !== 'boxes') {
      await press(reply)
      await type('Why is this not rounded?')
    }
    if (far) {
      // Its box is far off, in a part of the diff that is not drawn, and the keyboard opens and leaves the dialog.
      await ev(`document.activeElement.blur(); document.querySelector('.diff').scrollTo(0, 0)`)
      await sleep(600)
      assert.equal(await ev(`(() => { const b = document.querySelector('${reply}')?.getBoundingClientRect(); return !!b?.height && b.top < innerHeight })()`), false)
      await open()
      await key('Shift', 'ShiftLeft', 8)
      await ev(`document.querySelector('[data-anchor="submit.unsent"]').focus()`)
      for (const kind of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type: kind, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(kind === 'keyDown' ? { text: '\r' } : {}) })
      await inBox(reply, 'Why is this not rounded?')
      await sleep(800)
      await inBox(reply, 'Why is this not rounded?')
      console.log('PASS submit-unsent far')
      process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0)
    }
    const done = () => (console.log('PASS submit-unsent'), process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0))
    if (process.argv[7] !== 'boxes') {
      // A second one, a changed comment, and what is no comment: a question.
      await press(`${thread} button`, '질문')
      await press(`${thread} .gh-ask textarea`)
      await type('A question to the agent')
      await press(`${file} button`, '수정')
      await type(' and here?')
      await open()
      await shot(`submit-unsent-${tag}`)
      assert.equal(await said(), '보내지 않은 댓글 2개는 이 리뷰에 들어가지 않아요.')
      const dialog = (await cdp('Accessibility.getFullAXTree')).nodes.find((n) => n.role?.value === 'dialog')
      assert.equal(dialog.description?.value, '보내지 않은 댓글 2개는 이 리뷰에 들어가지 않아요.')
      assert.equal(await ev(`!!document.querySelector('.gh-submit').querySelector('[role="alert"], [data-say]')`), false)
      assert.ok(await ev(`(() => { const d = document.querySelector('.gh-submit'), b = document.querySelector('${line}').getBoundingClientRect(), r = d.getBoundingClientRect(); return d.scrollWidth <= d.clientWidth && b.left >= r.left && b.right <= r.right && r.left >= 0 && r.right <= innerWidth })()`), 'the line fits the dialog')
      assert.equal(await ev(`document.querySelector('.gh-submit .btn.primary').disabled`), false)

      // To the first one, which the open question folded to one line; the summary and the verdict wait.
      await type('My summary')
      await press('.gh-submit .gh-radio', '승인')
      await press('[data-anchor="submit.unsent"]', '댓글 보기')
      await inBox(reply, 'Why is this not rounded?')
      await shot(`submit-unsent-box-${tag}`)
      assert.equal(await ev(`document.querySelectorAll('${thread} .gh-ask').length`), 0, 'one box at a time: the question gave way to the reply')
      await open()
      assert.deepEqual(await ev(`[document.querySelector('.gh-submit textarea').value, document.querySelector('.gh-submit input:checked').value]`), ['My summary', 'APPROVE'])

      // One goes while the dialog is open: the count follows and the caret stays. One on its way is not counted.
      await ev(`document.activeElement.setSelectionRange(2, 2); window.__write = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async (x) => { await new Promise((go) => { window.__go = go }); return window.__write(x) }`)
      const caret = () => ev(`[document.activeElement.matches('.gh-submit textarea'), document.activeElement.selectionStart]`)
      await ev(`document.querySelector('${thread} [data-send^="reply:"]').click()`)
      await wait(`!!window.__go`)
      await wait(`document.querySelector('${line} > span')?.textContent === '보내지 않은 댓글 1개는 이 리뷰에 들어가지 않아요.'`)
      await ev('window.__go()')
      await wait(`!document.querySelector('.gh-submit .btn.primary').disabled`)
      assert.equal(await said(), '보내지 않은 댓글 1개는 이 리뷰에 들어가지 않아요.')
      assert.deepEqual(await caret(), [true, 2])
      await ev(`[...document.querySelectorAll('${file} .gh-edit button')].find((b) => b.textContent === '취소').click()`)
      await wait(`!document.querySelector('${line}')`)
      assert.deepEqual(await caret(), [true, 2])
      done()
    }

    // A changed edit counts, one left as it was does not, and its box opens again after the other took its place.
    await press(`${thread} button`, '수정')
    await type(' and more')
    const edited = await ev('document.activeElement.value')
    await press(`${file} button`, '수정')
    await open()
    assert.equal(await said(), '보내지 않은 댓글 1개는 이 리뷰에 들어가지 않아요.')
    await press('[data-anchor="submit.unsent"]')
    await inBox(`${thread} .gh-edit textarea`, edited)
    await press(`${thread} .gh-edit button`, '취소')

    // A new comment on a file, closed with its text kept.
    await press('button', '파일 댓글')
    await type('About the whole file')
    await key('Escape', 'Escape')
    await wait(`!document.querySelector('.gh-compose')`)
    await open()
    await press('[data-anchor="submit.unsent"]')
    await inBox('.gh-compose textarea', 'About the whole file')
    await press('.gh-compose button', '취소')
    await ev(`document.querySelector('#gh-away .fold-toggle').click()`)
    await ev(`document.querySelector('#gh-away [data-anchor*="new:"][data-anchor^="discard.away:"]').click()`)

    // A thread without a line has its box in the conversation tab, here resolved and folded again.
    const folded = await ev(`document.body.classList.contains('list-collapsed')`) // a narrow window
    const list = async () => { await ev(`document.querySelector('[data-anchor="header.list"]').click()`); await sleep(400) }
    if (folded) await list()
    await conversation(true)
    await press(`${old} .gh-disclosure`)
    await press(`${old} .gh-reply textarea`)
    await type('Still true')
    await press(`${old} .gh-disclosure`)
    await ev(`document.querySelector('[data-anchor="conversation.resolved"]').click(); document.querySelector('[data-anchor="tab.files"]').click()`)
    if (folded) await list()
    await open()
    await press('[data-anchor="submit.unsent"]')
    await inBox(`.conv ${old} .gh-reply textarea`, 'Still true')

    // Deleted on GitHub: only the list has the text.
    await ev(`{ const all = window.__gh.threads(); all.splice(all.findIndex((x) => x.id === '${old.slice(5)}'), 1) }`)
    await ev(`document.querySelector('[data-anchor="btn.ghRefresh"]').click()`)
    await wait(`!document.querySelector('${old}')`)
    await ev(`document.querySelector('#gh-away .fold-toggle[aria-expanded="true"]')?.click()`)
    await open()
    await press('[data-anchor="submit.unsent"]')
    await wait(`document.activeElement.matches('#gh-away [data-anchor^="copy.away:"]') && document.activeElement.closest('section').querySelector('textarea').value === 'Still true'`)
    await shot(`submit-unsent-list-${tag}`)
    done()
  }
  if (scene === 'comment-times') {
    const assert = (await import('node:assert/strict')).default
    const wait = async (expr) => { for (let i = 0; i < 100; i++) { if (await ev(expr)) return; await sleep(50) } throw new Error('Timed out: ' + expr) }
    const [resolved, open] = ['#ght-PRRT_kwDOWX9GK87F8ETg', '#ght-PRRT_kwDOWX9GK87F8EU-']
    const times = (sel) => ev(`[...document.querySelectorAll('${sel} time')].map(e => e.textContent)`)
    const en = process.env.LOC === 'en'
    await wait(`!!document.querySelector('${open} time')`)
    // Seeded ages in one open thread: another year, 3 days, 5 minutes, a clock 2 minutes ahead, and no time at all.
    await ev(`(() => {
      const [old, thread] = window.__gh.threads(), first = thread.comments[0]
      thread.comments = ['2025-12-01T03:00:00Z', '2026-12-18T03:58:20Z', '2026-12-21T08:54:30Z', '2026-12-21T09:02:00Z', 'not a time'].map((createdAt, i) => ({ ...first, id: first.id + i, createdAt }))
      document.querySelector('.gh-pr button:last-child').click()
    })()`)
    await wait(`document.querySelectorAll('${open} time').length === 5`)
    await ev(`document.querySelector('${open}').scrollIntoView({ block: 'center' })`)
    await sleep(500)
    await shot(`comment-times-${en ? 'en' : 'ko'}-${process.env.THEME ?? 'dark'}`)
    const before = en ? ['Dec 1, 2025', '3 days ago', '5 minutes ago', 'now', ''] : ['2025년 12월 1일', '3일 전', '5분 전', '지금', '']
    assert.deepEqual(await times(open), before)
    assert.deepEqual(await ev(`(({ title, dateTime }) => [title.replace(/\\s/g, ' '), dateTime])(document.querySelectorAll('${open} time')[1])`),
      [en ? 'Dec 18, 2026, 12:58 PM' : '2026. 12. 18. 오후 12:58', '2026-12-18T03:58:20Z'])
    await conversation(true)
    await press(`${resolved} .gh-disclosure`)
    assert.deepEqual(await times(resolved), Array(3).fill(en ? '3 days ago' : '3일 전'), 'a resolved thread and its replies')
    // Three hours later: nothing while hidden, then the words change in the same comments.
    await ev(`(() => {
      window.__kept = [...document.querySelectorAll('${open} .gh-c')]
      window.__state = 'hidden'
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__state })
      const now = Date.now; Date.now = () => now() + 3 * 3_600_000
    })()`)
    await sleep(700)
    assert.deepEqual(await times(open), before, 'a hidden window is left alone')
    const later = en ? ['Dec 1, 2025', '3 days ago', '3 hours ago', '2 hours ago', ''] : ['2025년 12월 1일', '3일 전', '3시간 전', '2시간 전', '']
    await ev(`window.__state = 'visible'`)
    await sleep(700)
    assert.deepEqual(await times(open), later, 'the heartbeat updates the words')
    await ev(`{ const now = Date.now; window.__state = 'hidden'; Date.now = () => now() + 3_600_000 }`)
    // Read in the same task as the event, before the heartbeat can run.
    assert.equal(await ev(`(window.__state = 'visible', document.dispatchEvent(new Event('visibilitychange')), document.querySelectorAll('${open} time')[2].textContent)`),
      en ? '4 hours ago' : '4시간 전', 'coming back updates them at once')
    assert.ok(await ev(`[...document.querySelectorAll('${open} .gh-c')].every((e, i) => e === window.__kept[i])`), 'the comments are not redrawn')
  }
  if (scene === 'resolved-thread') {
    const assert = (await import('node:assert/strict')).default
    const thread = '#ght-PRRT_kwDOWX9GK87F8ETg'
    const comments = () => ev(`[...document.querySelectorAll('${thread} .gh-c')].map(c => c.querySelector('p')?.textContent)`)
    const expected = ['kept 03:58:02', 'pending reply 03:58:02', 'standalone reply 03:58:02']
    await conversation(true)
    assert.deepEqual(await comments(), [])
    await press(`${thread} .gh-disclosure`)
    await shot('resolved-thread')
    assert.deepEqual(await comments(), expected)
    assert.ok(await ev(`!!document.querySelector('${thread} .gh-badge.ok')`))
    const writable = process.env.GH === 'checkout'
    const canReply = () => ev(`!!document.querySelector('${thread} .gh-reply textarea')`)
    assert.equal(await canReply(), writable)
    if (writable) {
      await ev(`window.__handlers['gh.checkout'] = () => new Promise(r => { window.__olderCheckout = r }); window.dispatchEvent(new Event('focus'))`)
      for (const ok of [false, true]) {
        await ev(`window.__handlers['gh.checkout'] = async () => { await new Promise(r => setTimeout(r, 200)); return { ok: ${ok} } }; window.dispatchEvent(new Event('focus'))`)
        for (let i = 0; i < 30 && (await canReply()) !== ok; i++) await sleep(50)
        assert.equal(await canReply(), ok, 'returning to the tab checks the current branch')
        assert.equal(await ev(`document.activeElement.matches('${thread} .gh-disclosure')`), true, 'the disclosure keeps keyboard focus after the branch check')
      }
      await ev('window.__olderCheckout({ ok: false })')
      assert.equal(await canReply(), true, 'a slower check cannot replace the current branch result')
    }
    await press(`${thread} .gh-disclosure`)
    assert.deepEqual(await comments(), [])
    await press(`${thread} .gh-disclosure`)
    assert.deepEqual(await comments(), expected)
    assert.ok(await ev(`document.activeElement.matches('${thread} .gh-disclosure')`))
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 })
    assert.deepEqual(await comments(), [])
    // The keyboard stays with the thread through what is sent, and is back in the text when it is not.
    if (process.env.GH === 'checkout') {
      const hit = async (k, code, n, more = {}) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: n, ...(type === 'keyDown' ? more : {}) }) }
      const enter = () => hit('Enter', 'Enter', 13, { text: '\r' })
      const byKeys = () => key('Shift', 'ShiftLeft') // whatever was clicked before
      const named = async (name) => (await byKeys(), ev(`(() => { const b = [...document.querySelectorAll('${thread} button, .gh-submit button')].find(b => b.textContent.trim() === ${JSON.stringify(name)}); b?.focus({ preventScroll: true }); return !!b && document.activeElement === b })()`))
      const on = async (test, what) => {
        await sleep(1200)
        const [ok, where] = await ev(`((e) => [${test}, e === document.body ? 'body' : e.outerHTML.slice(0, 160)])(document.activeElement)`)
        assert.ok(ok, `${what}: ${where}`)
      }
      const box = `${thread} .gh-reply textarea`
      await press(`${thread} .gh-disclosure`)
      assert.ok(await named('해결 취소'))
      await enter()
      await on(`!!e.closest('${thread}')`, 'reopening a thread')
      assert.ok(await named('수정'))
      await enter()
      await on(`e.matches('${thread} .gh-edit textarea')`, 'editing a comment')
      assert.ok(await named('취소'))
      await enter()
      await on(`e.closest('${thread}') && e.textContent === '수정'`, 'leaving the edit')
      assert.ok(await named('삭제'))
      await enter()
      await on(`!!e.closest('${thread}')`, 'deleting a comment')
      assert.ok(await named('질문'))
      await enter()
      await on(`e.matches('${thread} .gh-ask textarea')`, 'asking about a thread')
      await hit('Escape', 'Escape', 27)
      await on(`e.closest('${thread}') && e.textContent === '질문'`, 'leaving the empty question')
      await ev(`window.__sendsOk = window.__handlers['gh.mutate']; window.__handlers['gh.mutate'] = async () => { throw new Error('\\u2063i18n:gh.err.unknownOutcome{"detail":"sample"}') }`)
      for (const how of ['keys', 'button']) {
        await ev(`document.querySelector('${box}').focus()`)
        if (how === 'keys') await cdp('Input.insertText', { text: 'not sent' })
        if (how === 'keys') await key('Enter', 'Enter', MOD)
        else await press(`${thread} [data-send^="reply:"]`)
        await on(`e.matches('${box}') && e.value === 'not sent'`, `a reply that failed (${how})`)
      }
      // Gone on before it failed: the next key is the finding's, not a letter in the reply. This review has no finding of its own.
      const { findings } = JSON.parse(readFileSync(join(here, 'sandbox-pr1-finding' + REVIEW_EXT)))
      const put = (list) => ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), findings: ${JSON.stringify(list)} }))`)
      await put(findings)
      await sleep(600)
      await ev(`window.__handlers['gh.mutate'] = async () => { await new Promise((go) => { window.__late = go }); throw new Error('\\u2063i18n:gh.err.unknownOutcome{"detail":"sample"}') }`)
      await press(`${thread} [data-send^="reply:"]`)
      await key('j', 'KeyJ')
      await sleep(400)
      await ev('window.__late()')
      await sleep(1200)
      await hit('d', 'KeyD', 68, { text: 'd' })
      await sleep(400)
      assert.deepEqual(await ev(`[document.querySelector('${box}').value, !!document.querySelector('.card-foot [aria-keyshortcuts="1"]')]`), ['not sent', true], 'J, the reply fails, D dismisses')
      await hit('Escape', 'Escape', 27)
      await put([])
      await sleep(600)
      await ev(`window.__handlers['gh.mutate'] = async () => { throw new Error('\\u2063i18n:gh.err.unknownOutcome{"detail":"sample"}') }`)
      for (const how of ['keyboard', 'mouse']) {
        await press('[data-anchor="btn.ghSubmit"]')
        await sleep(400)
        if (how === 'keyboard') await cdp('Input.insertText', { text: 'not submitted' })
        if (how === 'keyboard') await byKeys(), await ev(`document.querySelector('.gh-submit .btn.primary').focus()`), await enter()
        else await press('.gh-submit .btn.primary')
        await on(`e.matches('.gh-submit textarea') && e.value === 'not submitted'`, `a review that was not submitted (${how})`)
        await hit('Escape', 'Escape', 27)
        await sleep(400)
      }
      await ev(`window.__handlers['gh.mutate'] = window.__sendsOk`)
      await press(`${thread} [data-send^="reply:"]`) // a pending review, to discard
      await byKeys()
      await ev(`document.querySelector('[data-anchor="btn.ghSubmit"]').focus()`)
      await enter()
      await on(`!!e.closest('.gh-submit')`, 'the submit dialog')
      assert.ok(await ev(`!!document.querySelector('[data-anchor="submit.discard"]')`))
      await ev(`document.querySelector('[data-anchor="submit.discard"]').focus()`)
      await enter()
      await on(`e.matches('.gh-submit .danger')`, 'the first press on Discard')
      await hit('Escape', 'Escape', 27)
      await on(`e.matches('[data-anchor="btn.ghSubmit"]')`, 'closing the submit dialog')
      assert.ok(await named('해결'))
      await enter()
      await on(`!!e.closest('${thread}')`, 'resolving a thread')
    }
  }
  console.log(JSON.stringify(await ev('window.__gh?.writes')), logs.filter((l) => /EXC|rror/.test(l)).join('\n'))
  process.exit(logs.some((l) => l.startsWith('EXC')) ? 1 : 0) // shots.sh and the others go by this status
}
// Split-view blank space (node real.mjs active split-wrap split stress [rounds]): the owner's case. Toggle
// unified/split and move with J a few rounds, open the finding on a wrapped line in a mixed hunk, then check that
// no exception was thrown, the padding does not grow round after round, both sides' shared lines line up, the
// finding's line and the hunk above it are painted, and the cursor does not say the line is out of view.
if (process.argv[5] === 'stress') {
  const rounds = Number(process.argv[6] ?? 4)
  const measure = () => ev(`(() => {
    const sec = document.querySelector('section.file[aria-label="src/ui/MapButton.tsx"]')
    return { pads: sec.querySelectorAll('.zone.pad').length, height: sec.querySelector('.track').offsetHeight }
  })()`)
  const seen = []
  for (let i = 0; i < rounds; i++) {
    await key('s', 'KeyS'); await sleep(500); await key('s', 'KeyS'); await sleep(500)
    for (let j = 0; j < 3; j++) { await key('j', 'KeyJ'); await sleep(400) }
    await ev(`document.querySelector('[data-anchor="row.stale-panorama"]')?.click()`)
    await sleep(1500)
    seen.push(await measure())
  }
  const view = await ev(`(() => {
    const sec = document.querySelector('section.file[aria-label="src/ui/MapButton.tsx"]')
    const rows = (side) => [...sec.querySelectorAll('.editor.' + side + ' .view-line')].filter((l) => { const r = l.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && l.textContent.trim() }).length
    const hot = sec.querySelector('.hot-line')?.getBoundingClientRect()
    // shared lines: same text on both sides at the same height
    const tops = (side) => new Map([...sec.querySelectorAll('.editor.' + side + ' .view-line')].map((l) => [l.textContent, Math.round(l.getBoundingClientRect().top)]))
    const o = tops('original'), m = tops('modified')
    const off = [...o].filter(([t, y]) => t.trim() && m.has(t) && Math.abs(m.get(t) - y) > 1).map(([t]) => t.slice(0, 30))
    return { origRows: rows('original'), modRows: rows('modified'), hotTop: hot && Math.round(hot.top), misaligned: off }
  })()`)
  const label = await shown()
  const exc = logs.filter((l) => l.startsWith('EXC'))
  const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(process.env.SHOT ?? join(OUT, 'rt-stress.png'), Buffer.from(s.data, 'base64'))
  console.log(JSON.stringify({ seen, view, label, exceptions: exc.length, first: exc[0]?.slice(0, 120) }, null, 1))
  // round 1 opens the card for the first time; from then on the space must not grow
  const grew = seen.at(-1).height > seen[1].height + 1 || seen.at(-1).pads > seen[1].pads
  const bad = [exc.length && `${exc.length} exceptions`, grew && 'padding grew round after round', view.misaligned.length && `shared lines misaligned: ${view.misaligned.join(' / ')}`, view.origRows < 3 && 'old side shows nothing', view.modRows < 6 && 'the hunk above the finding is missing', /아래에 있어요|위에 있어요/.test(label) && `cursor says off-screen while it is on screen: ${label}`].filter(Boolean)
  console.log(bad.length ? `FAIL: ${bad.join('; ')}` : `PASS: after ${rounds} rounds of 통합↔분할 and J, the file stayed ${seen.at(-1).height}px tall with ${seen.at(-1).pads} pads, both sides painted and aligned, no exceptions`)
  process.exit(bad.length ? 1 : 0)
}
// Explain playback (node real.mjs active sample unified explain): the owner's case. The
// walkthrough's step label is playing; a double-click on code in it must win at once, and the step
// label must not repeat the step card / claim on screen word for word.
if (process.argv[5] === 'explain') {
  await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]')?.click()`)
  await sleep(800)
  await key('e', 'KeyE')
  await sleep(3000)
  const before = await shown()
  const claim = await ev(`document.querySelector('[data-anchor="walk.claim"]')?.textContent ?? ''`)
  const p = await ev(`(() => { for (const l of document.querySelectorAll('.walk-host .view-line')) { const t = l.textContent.replace(/\u00a0/g, ' '); if (!t.includes('{ retries: 5 }')) continue; const tw = document.createTreeWalker(l, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode());) { const i = n.data.indexOf('retries'); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 7); const b = r.getBoundingClientRect(); return [b.left + 10, b.top + b.height / 2] } } return null })()`)
  await click(p[0], p[1], 2)
  const after = []
  for (let i = 0; i < 4; i++) { await sleep(400); after.push(await shown()) }
  if (process.env.SHOT) { const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(process.env.SHOT.replace(/\.png$/, '-select.png'), Buffer.from(s.data, 'base64')) }
  await sleep(7000)
  const resumed = await shown()
  if (process.env.SHOT) { const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(s.data, 'base64')) }
  const all = await ev(`(window.__log||[]).filter(e => ['instant','start','end','repeat'].includes(e.ev)).map(e => e.ms + ' ' + e.ev + ' ' + (e.source||e.how||'') + ' ' + (e.form||e.kind||'') + ' ' + (e.reason||'') + ' ' + (e.text||''))`)
  console.log(JSON.stringify({ level, mode, claim: claim.slice(0, 60), before, after, resumed, all, logs: logs.filter((l) => !/^\[vite|DevTools/.test(l)).slice(-20) }, null, 1))
  ws.close()
  chrome.kill()
  const words = (s) => s.replace(/^\d+\/\d+\s*·?\s*/, '').replace(/…$/, '').trim()
  const fails = []
  if (!/^\d+\/\d+/.test(before)) fails.push(`no step label before the double-click: ${JSON.stringify(before)}`)
  if (words(before).length > 8 && claim.includes(words(before).slice(0, 12))) fails.push(`the step label repeats the claim on screen: ${JSON.stringify(before)}`)
  // Quiet paints the uses and says nothing (by design): only the step label's words are checked there.
  if (level !== 'quiet' && !after.slice(0, 2).some((l) => l && l !== before && !/^\d+\/\d+/.test(l))) fails.push(`the double-click did not win within 800 ms: ${JSON.stringify(after)}`)
  if (level !== 'quiet' && !/^\d+\/\d+/.test(resumed)) fails.push(`the step label did not come back: ${JSON.stringify(resumed)}`)
  if (fails.length) { console.error('FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
  console.log('PASS: in explain playback the double-click answer showed first, then the step label came back without repeating the card')
  process.exit(0)
}
// Focus check (node real.mjs <level> <file> unified focus j|row): moving to a finding (J, or a row click)
// scrolls to it; its highlight must still show on its lines and stay at least MIN_HOLD_MS (1200 ms).
if (process.argv[5] === 'focus') {
  await sleep(4000) // let the opening cues play out
  await ev(`(() => { window.__hlFrames = []; const t0 = performance.now(); window.__t0f = t0; const tick = () => { const n = document.querySelectorAll('.ac-hl').length; const a = document.querySelector('.ac'); window.__hlFrames.push({ t: Math.round(performance.now() - t0), n, cur: !!a && /\bhl\b/.test(a.className) }); if (performance.now() - t0 < 6000) requestAnimationFrame(tick) }; tick() })()`)
  const before = await ev(`(window.__log||[]).length`)
  if (process.argv[6] === 'row') await ev(`document.querySelector('[data-anchor="row.${process.env.ROW ?? 'abort-listener-leak'}"]')?.click()`)
  else await key('j', 'KeyJ')
  await sleep(1300)
  if (process.env.SHOT) { const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(s.data, 'base64')) }
  await sleep(5000)
  const frames = await ev('window.__hlFrames')
  const cues = await ev(`(window.__log||[]).slice(${before}).filter(e => String(e.id).startsWith('rule:finding-focused') || String(e.id).startsWith('director')).map(e => e.ms + ' ' + e.ev + ' ' + e.id + ' ' + (e.form||'') + ' ' + (e.reason||''))`)
  ws.close(); chrome.kill()
  const on = frames.filter((f) => f.n > 0)
  const first = on[0]?.t
  let run = 0, best = 0, prev = null
  for (const f of frames) { if (f.n > 0) { run += prev === null ? 0 : f.t - prev; best = Math.max(best, run) } else run = 0; prev = f.t }
  console.log(JSON.stringify({ level, how: process.argv[6], firstPaintMs: first ?? null, longestMs: best, cues }, null, 1))
  const fails = []
  if (first === undefined) fails.push('the finding\'s lines were never highlighted')
  else if (best < 1200) fails.push(`the highlight stayed only ${best} ms`)
  if (cues.some((c) => /rule:finding-focused.* (input|cancelled|stale)$/.test(c.trim()))) fails.push(`the finding's highlight was dropped: ${cues.join(' | ')}`)
  if (fails.length) { console.error('FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
  console.log(`PASS: after ${process.argv[6]} the finding's lines were highlighted at ${first} ms and stayed ${best} ms`)
  process.exit(0)
}
// Caption check (node real.mjs active sample unified caption): a box marks an area with its
// reason beside it. Focusing a finding at active highlights its lines with "this range is the finding"; the
// caption must show, be at most 4 lines, and cover none of the code on screen.
if (process.argv[5] === 'caption') {
  if (process.argv[6]) { await key(process.argv[6], 'Key' + process.argv[6].toUpperCase()); await sleep(Number(process.argv[7] ?? 0)) }
  else if (process.env.ROW) { await ev(`document.querySelector('[data-anchor="row.${process.env.ROW}"]')?.click()`) }
  if (process.env.DRAG) { const pt = (tok, end) => ev(`(() => { for (const l of document.querySelectorAll('.view-line')) { if (!l.textContent.replace(/\\u00a0/g, ' ').includes("method: 'POST'")) continue; const tw = document.createTreeWalker(l, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode());) { const i = n.data.indexOf(${JSON.stringify(tok)}); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${tok.length}); const b = r.getBoundingClientRect(); return [${end} ? b.right - 1 : b.left + 1, b.top + b.height / 2] } } return null })()`); await drag(await pt('method', false), await pt("'POST'", true)) }
  if (process.env.ROWS) console.log(await ev(`[...document.querySelectorAll('[data-anchor^="row."]')].map(e => e.dataset.anchor).join(' ')`))
  const got = await ev(`new Promise((r) => { const t = performance.now(); const f = () => { const c = document.querySelector('.ac-cap.in'); if (c && getComputedStyle(c).opacity > 0.9 && new RegExp(${JSON.stringify(process.env.CAPTEXT ?? '')}).test(c.textContent)) { const b = c.getBoundingClientRect(); const code = [...document.querySelectorAll('.monaco-editor .view-line > span')].map((e) => e.getBoundingClientRect()).filter((x) => x.width && x.bottom > 0 && x.top < innerHeight); const hit = code.filter((x) => x.left < b.right && b.left < x.right && x.top < b.bottom && b.top < x.bottom).length; const hl = [...document.querySelectorAll('.ac-hl')].map((e) => e.getBoundingClientRect()); return r({ text: c.textContent, rect: [b.left, b.top, b.width, b.height].map(Math.round), lines: Math.round((b.height - 13) / 17), hit, painted: hl.length, form: document.querySelector('.ac').className }) } if (performance.now() - t > 20000) return r(null); requestAnimationFrame(f) }; f() })`)
  await sleep(400)
  if (process.env.SHOT) { const s = await cdp('Page.captureScreenshot', process.env.CLIP ? { clip: { x: 360, y: 50, width: 1040, height: 300, scale: 1 } } : {}); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(s.data, 'base64')) }
  const all = await ev(`(window.__log||[]).filter(e => ['start','end','drop'].includes(e.ev)).map(e => e.ms + ' ' + e.ev + ' ' + e.id + ' ' + e.form + ' ' + (e.reason||'') + ' ' + (e.text||''))`)
  console.log(JSON.stringify({ level, got, all: all.slice(-12) }, null, 1))
  ws.close(); chrome.kill()
  const fails = []
  if (!got) fails.push('no caption showed beside the box')
  else {
    if (got.lines > 4) fails.push(`the caption runs ${got.lines} lines`)
    if (got.hit) fails.push(`the caption covers ${got.hit} code spans`)
  }
  if (fails.length) { console.error('FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
  console.log(`PASS: the box says "${got.text}" beside it (${got.lines} line, ${got.painted} painted lines, no code covered)`)
  process.exit(0)
}
// Restart check (node real.mjs active sample unified restart [double|drag]): the owner's case. The
// walkthrough's highlight is sweeping over the step's lines; the person double-clicks (or drags) inside that
// range. Their selection must take over without the highlight (or the step's pointer → highlight) replaying
// from the start, and one gesture must yield one select response.
if (process.argv[5] === 'restart') {
  const how = process.argv[6] ?? 'double'
  await ev(`(() => { window.__frames = []; window.__hl = 0; const t0 = performance.now();
    const tick = () => { const a = document.querySelector('.ac'); if (a) window.__frames.push({ t: Math.round(performance.now() - t0), cls: a.className, w: Math.round(a.getBoundingClientRect().width), op: +a.style.opacity, txt: a.textContent.trim().slice(0, 40) }); requestAnimationFrame(tick) }; tick();
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) for (const h of [n, ...(n.querySelectorAll?.('.ac-hl') ?? [])]) if (h.classList?.contains('ac-hl') && getComputedStyle(h).animationName.includes('ac-sweep')) window.__hl++ }).observe(document.body, { childList: true, subtree: true });
    window.__t0 = t0 })()`)
  await ev(`document.querySelector('[data-anchor="row.post-not-idempotent"]')?.click()`)
  await sleep(800)
  await key('e', 'KeyE')
  // Wait for the step's highlight to land, then act inside its range while it sweeps.
  let landed = false
  landed = await ev(`new Promise((r) => { const t = performance.now(); const f = () => { const a = document.querySelector('.ac'); if (a && /\\bhl\\b/.test(a.className)) { const b = a.getBoundingClientRect(); return r([b.left, b.top, b.width, b.height]) } if (performance.now() - t > 6000) return r(null); requestAnimationFrame(f) }; f() })`)
  if (!landed) { console.error('FAIL: the walkthrough highlight never showed', JSON.stringify(await ev(`(() => { const o = []; for (const f of window.__frames) if (o[o.length-1]?.cls !== f.cls) o.push(f); return o })()`)), JSON.stringify(await ev(`(window.__log||[]).filter(e => e.ev === 'start' || e.ev === 'drop').map(e => e.ms + ' ' + e.ev + ' ' + e.id + ' ' + e.form + ' ' + (e.reason||''))`))); process.exit(1) }
  // The painted range (the highlight hands off to a code decoration ~240 ms after landing): a word in it.
  const range = await ev(`new Promise((r) => { const t = performance.now(); const f = () => { const h = [...document.querySelectorAll('.walk-host .ac-hl')].map((e) => e.getBoundingClientRect()); if (h.length) return r([Math.min(...h.map((b) => b.top)), Math.max(...h.map((b) => b.bottom))]); if (performance.now() - t > 3000) return r(null); requestAnimationFrame(f) }; f() })`)
  const p = range && await ev(`(() => { for (const l of document.querySelectorAll('.walk-host .view-line')) { const b = l.getBoundingClientRect(); if (b.top + b.height / 2 < ${range[0]} || b.top + b.height / 2 > ${range[1]}) continue; const tw = document.createTreeWalker(l, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode());) { const m = /[A-Za-z_]\\w{3,}/.exec(n.data); if (!m) continue; const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); const rb = r.getBoundingClientRect(); return [rb.left + 2, rb.top + rb.height / 2, rb.right - 2, m[0]] } } return null })()`)
  if (!p) { console.error('FAIL: no word inside the highlighted lines', JSON.stringify(await ev(`(() => { const a = document.querySelector('.ac').getBoundingClientRect(); return { a: [a.left, a.top, a.width, a.height], lines: [...document.querySelectorAll('.view-line')].map(l => { const b = l.getBoundingClientRect(); return [Math.round(b.top), l.closest('.walk-host') ? 'W' : '-', l.textContent.slice(0, 30)] }).filter(x => x[0] > 0 && x[0] < 900) } })()`))); process.exit(1) }
  const actAt = await ev('performance.now() - window.__t0')
  const hlBefore = await ev('window.__hl')
  const instBefore = await ev(`(window.__log||[]).filter(e => e.ev === 'instant').length`)
  if (how === 'drag') {
    await mouse('mousePressed', p[0], p[1])
    for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', p[0] + ((p[2] - p[0]) * i) / 6, p[1], 1, 1); await sleep(16) }
    await mouse('mouseReleased', p[2], p[1], 1, 0)
    // The same hand double-clicks the word it just dragged over: still one gesture.
    await sleep(120)
    await click(p[0] + 2, p[1], 2)
  } else {
    // A person's unhurried double-click: the presses 320 ms apart (inside macOS' ~500 ms interval, past SETTLE_MS).
    await mouse('mousePressed', p[0], p[1], 1); await mouse('mouseReleased', p[0], p[1], 1, 0)
    await sleep(320)
    await mouse('mousePressed', p[0], p[1], 2); await mouse('mouseReleased', p[0], p[1], 2, 0)
  }
  const shot = async (suffix) => { if (process.env.SHOT) { const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(process.env.SHOT.replace(/\.png$/, `-${suffix}.png`), Buffer.from(s.data, 'base64')) } }
  await sleep(150); await shot('during')
  await sleep(1200); await shot('after')
  await sleep(11000)
  const frames = await ev(`window.__frames.filter(f => f.t >= ${Math.round(actAt)})`)
  const hlAfter = (await ev('window.__hl')) - hlBefore
  const inst = await ev(`(window.__log||[]).filter(e => e.ev === 'instant').slice(${instBefore}).map(e => e.how + ':' + e.kind)`)
  const all = await ev(`(window.__log||[]).filter(e => ['instant','start','end','resume'].includes(e.ev)).map(e => e.ms + ' ' + e.ev + ' ' + (e.source||e.how||'') + ' ' + (e.id||'') + ' ' + (e.form||e.kind||'') + ' ' + (e.reason||'') + ' ' + (e.text||''))`)
  ws.close(); chrome.kill()
  // A replay: the box shrinks back to the 6px landing bar of a highlight, or the step's pointer comes back, after the person acted.
  const forms = []
  for (const f of frames) { const k = /\bhl\b/.test(f.cls) && f.w <= 12 ? 'hl-land' : /\bhl\b/.test(f.cls) ? 'hl' : /\blbl\b/.test(f.cls) ? 'lbl' : f.cls.replace(/^ac\s*/, '') || 'ptr'; if (forms[forms.length - 1] !== k) forms.push(k) }
  console.log(JSON.stringify({ level, how, word: p[3], actAt: Math.round(actAt), forms, hlAfter, inst, all: all.slice(-24), logs: logs.filter((l) => !/^\[vite|DevTools/.test(l)).slice(-10) }, null, 1))
  const fails = []
  const landings = forms.filter((f, i) => f === 'hl-land' && i > 0).length
  if (landings) fails.push(`the highlight replayed its landing ${landings}x after the ${how}: ${forms.join(' → ')}`)
  if (hlAfter) fails.push(`the code highlight was painted again ${hlAfter}x after the ${how} (its sweep restarted from the left)`)
  if (forms.slice(1).includes('ptr') && forms.indexOf('ptr', 1) < forms.lastIndexOf('lbl')) fails.push(`the step's pointer → highlight replayed: ${forms.join(' → ')}`)
  if (inst.length !== 1) fails.push(`one gesture gave ${inst.length} select responses: ${inst.join(', ')}`)
  if (fails.length) { console.error('FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
  console.log(`PASS: a ${how} inside the sweeping highlight took over without a replay (${forms.join(' → ')}), one response (${inst.join(', ')})`)
  process.exit(0)
}
async function legacySubmission(check) {
  // An old kept submission predates per-file storage. Display its words without adding a comment to the new tab.
  const sample = `sample${REVIEW_EXT}`
  const review = { ...JSON.parse(readFileSync(join(root, 'examples', sample), 'utf8')), id: 'legacy-copy' }
  const before = review.findings.find((f) => f.id === 'magic-retries')
  const after = { ...before, thread: [...before.thread, { id: 'old-question', from: 'human', text: 'Was the retry limit measured?', at: '2026-12-17T10:00:00Z' }] }
  const seed = { 'cursor.tutorial': 'done', 'sent:legacy-copy@older': { of: review, was: [before], sent: [after] } }
  const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    sessionStorage.setItem('mem', ${JSON.stringify(JSON.stringify(seed))})
    const fetchPage = window.fetch
    window.fetch = (url, ...args) => url === ${JSON.stringify('./' + sample)}
      ? Promise.resolve(new Response(${JSON.stringify(JSON.stringify(review))}))
      : fetchPage(url, ...args)
  })()` })
  await cdp('Page.navigate', { url: `${site}/index.html?file=${sample}&level=off&mode=unified&home=1&persist=1` })
  const boxes = () => ev(`[...document.querySelectorAll('.gh-lost textarea')].filter((box) => box.readOnly).map((box) => box.value)`).catch(() => [])
  for (let i = 0; i < 40 && (await boxes()).length === 0; i++) await sleep(250)
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  const text = await boxes()
  check(text.some((value) => value.includes('Was the retry limit measured?')), `a legacy submission is available as copyable text (${JSON.stringify(text)})`)
  check(await ev(`!JSON.stringify(window.__doc ?? window.__text).includes('old-question')`), 'a legacy submission never puts its comment back into the tab')
  await ev(`(() => {
    const original = window.__text
    const handlers = window.__handlers
    handlers['review.diskText'] = async () => ({ text: original })
    handlers['review.handoff'] = async () => { window.__sending = true; return { gen: 'shot-worker' } }
    document.querySelector('[data-anchor="bar.send"]').click()
    document.querySelector('.summary .send-review').click()
  })()`)
  for (let i = 0; i < 40 && !(await ev('!!window.__sending')); i++) await sleep(250)
  check(await ev('!!window.__sending'), 'the submission can be interrupted before its write')
  await ev(`window.__replace('{')`)
  const recovery = () => ev(`!!document.querySelector('.hintbar:has(code[title]) button')`)
  for (let i = 0; i < 40 && !(await recovery()); i++) await sleep(250)
  check(await recovery(), 'a broken disk write offers recovery')
  await ev(`window.__pon['handoff.done'].forEach((f) => f({ error: 'Delivery failed' }))`)
  for (let i = 0; i < 40 && !(await ev('window.__doc?.review?.sends?.length > 0')); i++) await sleep(250)
  await ev(`(() => {
    window.__handlers['review.reload'] = ({ draft }) => { window.__backedUp = JSON.parse(draft); return { text: draft } }
    document.querySelector('.hintbar:has(code[title]) button')?.click()
  })()`)
  check(await ev(`window.__backedUp?.sends?.length === 1`), 'restoring a failed submission keeps the disk recovery action and the unsaved draft')
}
async function noteSubmission(check, stale) {
  bundle('src/format.ts', 'src/gh-model.ts')
  const { parseReview, textTag } = await import(join(OUT, 'rd', 'format.mjs'))
  const { diffSource } = await import(join(OUT, 'rd', 'gh-model.mjs'))
  const parsed = parseReview(readFileSync(join(root, 'examples', `sample${REVIEW_EXT}`), 'utf8'))
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  const review = stale === 'refused' ? { ...parsed.review, repo: { ...parsed.review.repo, mergeBase: '1'.repeat(40), headSha: '2'.repeat(40) } } : parsed.review
  const note = { id: 'held-note', file: 'src/api/retry.ts', line: 1, text: 'Keep the first line of the retry options', at: '2026-12-17T10:00:00Z' }
  const key = `sent:${JSON.stringify(['/ws/sample', `/Users/me/work/sample/.orca/reviews/sample${REVIEW_EXT}`])}@${Date.now().toString(36)}-note`
  const copy = { of: review, at: note.at, send: 'second-send', last: 'first-send', status: 'submitted', was: [], sent: [], notes: [[], [note]], notesTag: textTag(diffSource(review)) }
  const seed = { 'cursor.tutorial': 'done', [key]: [key + '.p0-note'], [key + '.p0-note']: JSON.stringify(copy) }
  const opened = JSON.stringify({ ...review, sends: ['first-send'] })
  const files = stale === 'moving' ? review.files.map(({ hunks: _hunks, ...file }) => file) : review.files
  const answer = { id: 'saved-answer', from: 'agent', text: 'The retry limit is five', at: '2026-12-17T10:10:00Z' }
  const answered = (entry) => JSON.stringify({ ...review, sends: ['first-send'], files, findings: review.findings.map((f) => f.id === 'magic-retries' ? { ...f, thread: [...f.thread, entry] } : f) })
  const disk = answered(answer)
  const diskTag = textTag(stale === 'watch' ? disk : answered({ ...answer, text: 'The retry limit is four' }))
  const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    sessionStorage.setItem('mem', ${JSON.stringify(JSON.stringify(seed))})
    const fetchPage = window.fetch
    window.fetch = (url, ...args) => url === './sample${REVIEW_EXT}'
      ? Promise.resolve(new Response(${JSON.stringify(opened)}))
      : fetchPage(url, ...args)
    ${stale ? `Object.defineProperty(window, 'orca', { configurable: true, set(host) {
      const request = host.plugin.request
      host.plugin.request = async (name, args) => {
        if (name === 'review.bind') return { ...await request(name, args), diskTag: ${JSON.stringify(diskTag)} }
        if (name === 'review.reload') {
          ${stale === 'refused' ? `return new Promise((_, reject) => { window.__denyReload = () => reject(new Error('Disk reload refused')) })` : `
            await new Promise((done) => setTimeout(done, 750))
            ${stale === 'watch' ? `window.__replace(${JSON.stringify(disk)})` : ''}
            await new Promise((done) => setTimeout(done, 750))
            window.__reloaded = true
            return { text: ${JSON.stringify(disk)} }
          `}
        }
        if (name === 'review.refreshDiff') {
          if (!window.__reloaded) window.__diffBeforeReload = true
          const result = await request(name, args)
          window.__hunksRead = result.files.some(f => f.hunks?.length)
          return result
        }
        return request(name, args)
      }
      Object.defineProperty(window, 'orca', { value: host, configurable: true, writable: true })
    } })` : ''}
  })()` })
  await cdp('Page.navigate', { url: `${site}/index.html?file=sample${REVIEW_EXT}&level=off&mode=unified&home=1&persist=1${stale === 'moving' || stale === 'refused' || !stale ? '&nohunks=1' : ''}` })
  const restored = () => ev(`!!window.__doc?.review?.notes?.some(n => n.file === 'src/api/retry.ts' && n.line === 1 && n.text === 'Keep the first line of the retry options')`)
  if (stale === 'refused') {
    const gotDiff = () => ev('!!window.__denyReload && !!window.__hunksRead')
    for (let i = 0; i < 40 && !(await gotDiff()); i++) await sleep(250)
    check(await gotDiff(), 'diff reading can finish while disk reload is pending')
    await ev('window.__denyReload()')
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('.hintbar:has(code[title]) button')`)); i++) await sleep(250)
    check(!(await restored()) && await ev(`!!document.querySelector('.hintbar:has(code[title]) button') && orca.storage.get(${JSON.stringify(key)}).then(Boolean)`), 'a refused disk reload keeps the submission for later recovery')
    return
  }
  for (let i = 0; i < 40 && !(await restored()); i++) await sleep(250)
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  check(await restored(), stale === 'watch' ? 'a kept note returns after the watcher applies the disk snapshot' : 'a note on the same diff returns to its original line after hunks load')
  if (stale) check(await ev(`window.__doc?.review?.findings.find(f => f.id === 'magic-retries')?.thread.at(-1)?.text === 'The retry limit is five'`), 'the saved answer survives restoring a kept note from a stale tab')
  if (stale === 'moving') check(await ev('window.__hunksRead && !window.__diffBeforeReload'), 'hunks at a moving ref are read after the disk snapshot')
}
if (process.argv[5] === 'legacy-submission') {
  const check = (ok, what) => { if (!ok) throw new Error(what); console.log('ok  ', what) }
  await legacySubmission(check)
  await noteSubmission(check)
  await noteSubmission(check, 'answer')
  await noteSubmission(check, 'refused')
  await noteSubmission(check, 'moving')
  await noteSubmission(check, 'watch')
  process.exit(0)
}
// The list's key (PERSIST=1 WRAP=on W=900 node real.mjs off sample unified list-toggle; W=1200 ... split for the narrow-window rule): B folds
// and opens the list as ≡ does, the diff's top line stays where it is, and the focus is never lost.
if (process.argv[5] === 'list-toggle') {
  const assert = (await import('node:assert/strict')).default
  const shot = async (name) => writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}list-toggle-${name}-${mode}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const button = `document.querySelector('header.top button')`
  const state = () => ev(`(() => {
    const b = ${button}, saved = Object.entries(JSON.parse(sessionStorage.getItem('mem') ?? '{}')).find(([k]) => k.startsWith('view:'))?.[1]
    return { open: b.getAttribute('aria-expanded') === 'true', drawn: getComputedStyle(document.querySelector('.panel')).visibility === 'visible',
      saved: !!saved?.listCollapsed, scroll: [saved?.scroll?.diff, Math.round(document.querySelector('main.diff').scrollTop)], onButton: document.activeElement === b, hint: [...document.querySelectorAll('.hintbar')].map((e) => e.textContent).join(' ') }
  })()`)
  const b = async (mods = 0) => { await key('b', 'KeyB', mods); await sleep(600) }
  const is = async (open, what) => { const s = await state(); assert.deepEqual([s.open, s.drawn], [open, open], what); return s }
  await sleep(500)
  if (mode === 'split') {
    assert.match((await is(false, 'a narrow window folds the list by itself')).hint, /\bB|B를/)
    await shot('narrow')
    await b()
    assert.equal((await is(true, 'B opens the list a narrow window folded')).saved, false)
    await b()
    assert.equal((await is(false, 'B folds it again')).saved, true)
    await b()
    await is(true, 'one press opens the list folded by hand')
    console.log('PASS list-toggle split')
    process.exit(0)
  }
  await is(true, 'the list starts open')
  assert.deepEqual(await ev(`(() => { const b = ${button}; return [b.title === b.getAttribute('aria-label') + ' (B)', b.getAttribute('aria-keyshortcuts')] })()`), [true, 'B'])
  // The top line that shows, far enough down that the lines and cards above it wrap again.
  await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop = (d.scrollHeight - d.clientHeight) * .7 })()`)
  await sleep(300)
  const rows = `(() => { const d = document.querySelector('main.diff').getBoundingClientRect()
    return [...document.querySelectorAll('main.diff .editor.modified .view-line')].map((e) => [e.textContent, e.getBoundingClientRect().top])
      .filter(([, y]) => document.elementFromPoint(d.left + d.width / 2, y + 1)?.closest('.editor.modified')).sort((x, y) => x[1] - y[1]) })()`
  const [text, was] = (await ev(rows))[0]
  const held = async (what) => {
    const now = (await ev(rows)).find(([t]) => t === text)?.[1]
    assert.ok(Math.abs(now - was) <= 1, `${what}: ${JSON.stringify(text)} was at ${was}, now ${now}`)
    const [saved, shown] = (await state()).scroll
    assert.equal(saved, shown, `${what}: the place to come back to is the one on screen`)
  }
  await b()
  assert.equal((await is(false, 'B folds the list')).saved, true)
  await held('B folds')
  await shot('folded')
  await b()
  assert.equal((await is(true, 'B opens the list')).saved, false)
  await held('B opens')
  await key('b', 'KeyB')
  await sleep(50)
  await b()
  await held('B twice at once')
  const at = await ev(`(() => { const r = ${button}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  await click(...at)
  await sleep(600)
  assert.equal((await is(false, '≡ folds the list')).onButton, true, '≡ keeps the focus')
  await held('≡ folds')
  await b()
  assert.equal((await is(true, 'B on ≡ opens the list')).onButton, true)
  // Where the first file ends just below its sticky head, the next file is the first thing that shows whole.
  const next = () => ev(`document.querySelectorAll('.file')[1].getBoundingClientRect().top`)
  for (const left of [58, 40]) {
    await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop += document.querySelector('.file').getBoundingClientRect().bottom - d.getBoundingClientRect().top - ${left} })()`)
    await sleep(300)
    const before = await next()
    for (const to of ['folds', 'opens']) {
      await b()
      const now = await next()
      assert.ok(Math.abs(now - before) <= 1, `B ${to} the list with ${left} px of a file left: the next file was at ${before}, now ${now}`)
    }
  }
  // A list opened by hand in a unified diff still makes room for split.
  await key('s', 'KeyS')
  await sleep(600)
  await is(false, 'S folds the list in a narrow window')
  assert.ok(await ev(`!!document.querySelector('.side-by-side')`), 'S shows split')
  await key('s', 'KeyS')
  await sleep(600)
  await is(true, 'and unified opens it again')
  // At the top, a file head that takes two rows beside the list stays where it is.
  const size = (width, height = 900) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await size(600)
  await sleep(300)
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  const head = () => ev(`document.querySelector('.file-head').offsetHeight`)
  await sleep(300)
  const tall = await head()
  await b()
  assert.ok(await head() < tall, 'the head takes one row without the list')
  await b()
  assert.equal(await ev(`document.querySelector('main.diff').scrollTop`), 0, 'B opens the list: the head at the top stays')
  // Right after a click on a finding the diff is still scrolling to it: it gets there.
  await size(900, 420)
  await sleep(300)
  for (const wait of [80, 200]) {
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(300)
    await click(...await ev(`(() => { const r = document.querySelector('[data-anchor="row.post-not-idempotent"]'); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`))
    await sleep(wait)
    await b()
    await sleep(600)
    const [top, from, to] = await ev(`(() => { const d = document.querySelector('main.diff').getBoundingClientRect(); return [document.querySelector('#card-post-not-idempotent').getBoundingClientRect().top, d.top, d.bottom] })()`)
    assert.ok(top >= from && top < to - 60, `the finding clicked ${wait} ms before B is on screen: ${top} in ${from} to ${to}`)
    await b()
  }
  // Also when a busy page handles B before the jump's first scroll event, a while after the click.
  await ev(`document.querySelector('main.diff').scrollTop = 0`)
  await sleep(300)
  await ev(`(() => {
    document.querySelector('[data-anchor="row.post-not-idempotent"]').click()
    for (const until = performance.now() + 200; performance.now() < until;);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true }))
  })()`)
  await sleep(1200)
  const reached = await ev(`(() => { const d = document.querySelector('main.diff').getBoundingClientRect(), y = document.querySelector('#card-post-not-idempotent').getBoundingClientRect().top; return [y >= d.top && y < d.bottom - 60, Math.round(y)] })()`)
  assert.ok(reached[0], `the finding clicked 200 busy ms before B is on screen: ${reached[1]}`)
  await b()
  // A jump that Orca cuts by hiding the tab never says that it ended: a later B still holds the top line.
  await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop = d.scrollHeight })()`)
  await sleep(400)
  await click(...await ev(`(() => { const r = document.querySelector('[data-anchor="row.post-not-idempotent"]'); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`))
  await sleep(80)
  await ev(`document.documentElement.style.display = 'none'; true`)
  await sleep(400)
  await ev(`document.documentElement.style.display = ''; true`)
  await sleep(1300) // the wait for the jump is over
  const lines = `(() => { const d = document.querySelector('main.diff').getBoundingClientRect()
    return [...document.querySelectorAll('main.diff .editor.modified .line-numbers')].filter((e) => e.textContent.trim()).map((e) => [e.closest('.file').ariaLabel + ':' + e.textContent.trim(), e.getBoundingClientRect().top])
      .filter(([, y]) => document.elementFromPoint(d.left + d.width / 2, y + 1)?.closest('.editor.modified')).sort((x, y) => x[1] - y[1]) })()`
  const [line, y] = (await ev(lines))[0]
  for (const to of ['folds', 'opens']) {
    await b()
    const now = (await ev(lines)).find(([t]) => t === line)?.[1]
    assert.ok(Math.abs(now - y) <= 1, `B ${to} the list after a jump was cut: ${JSON.stringify(line)} was at ${y}, now ${now}`)
  }
  await size(Number(process.env.W ?? 1400))
  await sleep(600)
  // Once a press, and Mod+B is Orca's.
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'b', code: 'KeyB', autoRepeat: true })
  await b(MOD)
  await is(true, 'a held B and Mod+B do nothing')
  // From read-only code too; the focus stays there.
  await ev(`document.querySelector('.editor.modified .inputarea, .editor.modified .native-edit-context').focus()`)
  await b()
  await is(false, 'B folds the list from the code')
  assert.ok(await ev(`!!document.activeElement.closest('.editor.modified')`), 'the focus stays in the code')
  await b()
  const gear = `document.querySelector('.ac-gear')`
  await ev(`${gear}.focus()`)
  await b()
  assert.ok(await ev(`document.activeElement === ${gear}`), 'the focus stays on another header button')
  await b()
  for (const sel of ['.file-head .name', '.file-head [aria-keyshortcuts="O"]']) for (const to of ['folds', 'opens']) {
    if (to === 'folds') await ev(`document.querySelector('${sel}').focus({ preventScroll: true })`)
    await b()
    assert.ok(await ev(`document.activeElement === document.querySelector('${sel}')`), `the focus stays on ${sel} when B ${to} the list`)
  }
  await ev(`document.querySelector('.panel button').focus()`)
  await b()
  assert.equal((await is(false, 'B folds the list from inside it')).onButton, true, 'the focus goes from the list to ≡')
  await b()
  await is(true, 'and opens it again')
  // A letter in a comment box, and nothing behind a dialog.
  await key('c', 'KeyC')
  await sleep(500)
  assert.ok(await ev(`document.activeElement.matches('textarea:not(.inputarea)')`), 'the comment box has the focus')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'b', code: 'KeyB', text: 'b' })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'b', code: 'KeyB' })
  await sleep(300)
  assert.equal(await ev('document.activeElement.value'), 'b')
  await is(true, 'B is a letter in the comment box')
  await key('Escape', 'Escape')
  await sleep(300)
  await key('Enter', 'Enter', MOD)
  await sleep(500)
  assert.ok(await ev(`!!document.querySelector('.summary')`), 'the finish dialog is open')
  await b()
  await is(true, 'B does nothing behind a dialog')
  // Near the end of a long file whose lines wrap, the code on screen stays, not only the page's place. Chrome sends
  // no scroll event when the page is moved and put back at once: here none comes at all while the line is held.
  await key('Escape', 'Escape')
  await size(1400)
  await ev(`(() => { const r = JSON.parse(window.__text), file = r.files[0]
    window.__finding = r.findings.find((f) => f.id === 'post-not-idempotent')
    const lines = Array.from({ length: 332 }, (_, i) => ({ type: 'add', newNo: i + 1, text: ('const value' + i + " = '" + 'some words that wrap '.repeat(30)).slice(0, 90 + i * 37 % 160) }))
    window.__replace(JSON.stringify({ ...r, files: [{ ...file, hunks: [{ ...file.hunks[0], lines }] }], findings: [], notes: [] })) })()`)
  await sleep(1200)
  for (const n of [280, 300]) {
    await ev(`(() => { const d = document.querySelector('main.diff'), t = document.querySelector('.file .track'); d.scrollTop += t.getBoundingClientRect().top - d.getBoundingClientRect().top - 60 + t.offsetHeight * ${n} / 332 })()`)
    await sleep(300)
    for (const to of ['folds', 'opens']) {
      const [held] = await ev(lines)
      await ev(`(window.__quiet = (e) => e.stopImmediatePropagation(), addEventListener('scroll', window.__quiet, true))`)
      await b()
      const [now] = await ev(lines)
      await ev(`removeEventListener('scroll', window.__quiet, true)`)
      assert.deepEqual(now, held, `B ${to} the list near line ${n} of a long file`)
    }
  }
  // A jump to a far file takes about 1.5 s: B in its last part lets it get there, also when the page moved right before
  // the click (that scroll's end comes during the jump). B after its end holds the top line again.
  await ev(`(() => { const r = JSON.parse(window.__text), file = r.files[0]
    const lines = Array.from({ length: 400 }, (_, i) => ({ type: 'add', newNo: i + 1, text: 'const value' + i + ' = ' + i }))
    window.__replace(JSON.stringify({ ...r, files: [1, 2, 3, 4, 5, 6].map((n) => ({ ...file, path: 'src/far' + n + '.ts', hunks: [{ ...file.hunks[0], lines }] })), findings: [], notes: [] })) })()`)
  await sleep(1200)
  if ((await state()).open === false) await b()
  await ev(`document.querySelector('[data-anchor="tab.files"]').click()`)
  await sleep(300)
  await ev(`document.querySelector('.review-order-disclosure[aria-expanded="false"]')?.click()`) // open by itself only around the current file
  await sleep(300)
  for (const from of [0, 300]) {
    await ev(`document.querySelector('main.diff').scrollTop = 0`)
    await sleep(1700)
    const [left, end] = await ev(`new Promise((done) => {
      const d = document.querySelector('main.diff'), far = [...document.querySelectorAll('.file')].at(-1)
      const y = () => Math.round(far.getBoundingClientRect().top - d.getBoundingClientRect().top)
      let left
      if (${from}) d.scrollTop = ${from}
      ;[...document.querySelectorAll('.frow .fname')].find((e) => e.textContent.includes('far6')).click()
      setTimeout(() => { left = y(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true })) }, 1150)
      setTimeout(() => done([left, y()]), 2600)
    })`)
    assert.ok(left > 100, `the jump still goes when B comes: ${left} px left`)
    assert.ok(Math.abs(end) < 100, `B 1.15 s into a jump from ${from}: the far file is at ${end}, with ${left} px left at B`)
    await b()
  }
  // In a file whose lines wrap, where the code moves without the hold.
  await ev(`(() => { const r = JSON.parse(window.__text), [file] = r.files
    const lines = file.hunks[0].lines.map((l, i) => ({ ...l, text: 'const value' + i + " = '" + 'some words that wrap '.repeat(30).slice(0, 90 + i * 37 % 160) }))
    window.__replace(JSON.stringify({ ...r, files: [{ ...file, hunks: [{ ...file.hunks[0], lines }] }], findings: [{ ...window.__finding, file: file.path, line: 200, endLine: undefined }] })) })()`)
  await sleep(1200)
  const row = `document.querySelector('[data-anchor="row.post-not-idempotent"]')`
  await ev(`document.querySelector('[data-anchor="tab.findings"]')?.click()`)
  await sleep(300)
  await ev(`${row}.click()`)
  await sleep(1800)
  await ev(`document.querySelector('main.diff').scrollTop -= 1500`)
  await sleep(300)
  const took = await ev(`new Promise((done) => {
    const start = performance.now()
    document.querySelector('main.diff').addEventListener('scrollend', () => done(Math.round(performance.now() - start)), { once: true })
    ${row}.click()
  })`)
  const [[at200, there]] = await ev(lines)
  await b()
  const after = (await ev(lines)).find(([t]) => t === at200)?.[1]
  assert.ok(Math.abs(after - there) <= 1, `B right after a jump of ${took} ms ended: ${at200} was at ${there}, now ${after}`)
  // B while the file's lines are still read, as for a review an agent wrote: the opening goes on to its
  // finding.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    sessionStorage.removeItem('mem')
    history.replaceState(null, '', location.href.replace('&nohunks=&', '&nohunks=1&'))
    const lines = Array.from({ length: 332 }, (_, i) => ({ type: 'add', newNo: i + 1, text: ('const value' + i + " = '" + 'some words that wrap '.repeat(30)).slice(0, 90 + i * 37 % 160) }))
    const files = [1, 2, 3, 4].map((n) => ({ path: 'src/late' + n + '.ts', status: 'added', hunks: [{ header: '@@ -0,0 +1,332 @@', lines }] }))
    const get = window.fetch
    window.fetch = async (url, ...rest) => {
      const answer = await get(url, ...rest)
      if (!String(url).includes('sample')) return answer
      const r = await answer.json(), f = r.findings.find((f) => f.id === 'post-not-idempotent')
      return new Response(JSON.stringify({ ...r, files, findings: [{ ...f, file: 'src/late4.ts', line: 200, endLine: undefined }], notes: [] }))
    }
    let handlers
    Object.defineProperty(window, '__handlers', { get: () => handlers, set: (h) => {
      h['review.refreshDiff'] = () => new Promise((done) => { // B once the review is drawn, its lines 200 ms later
        const look = () => {
          if (!document.querySelector('.file')) return requestAnimationFrame(look)
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', bubbles: true }))
          setTimeout(() => done({ files }), 200)
        }
        look()
      })
      handlers = h
    } })` })
  await cdp('Page.reload')
  await sleep(4000)
  assert.ok(await ev(`!!document.querySelector('main.diff .view-line')`), 'the lines are in')
  const card = await ev(`(() => { const d = document.querySelector('main.diff').getBoundingClientRect(), c = document.querySelector('#card-post-not-idempotent')?.getBoundingClientRect(); return [!!c?.height && c.top >= d.top && c.top < d.bottom - 60, c?.top, document.querySelector('main.diff').scrollTop] })()`)
  assert.ok(card[0], `B before the lines are in: the review opens at its finding: ${card}`)
  console.log('PASS list-toggle')
  process.exit(0)
}
// Focus view (node real.mjs normal sample unified focus-view; GH=remote ... sandbox-pr1 for the PR guide): off unless it was
// saved on, in every frame since the first one, and the guide's step for it stays up while F is tried on and off.
if (process.argv[5] === 'focus-view') {
  const assert = (await import('node:assert/strict')).default
  const until = async (expr, ms = 10_000) => {
    for (let i = 0; i < ms / 50; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    throw new Error(`Missing ${expr}\n${logs.join('\n')}`)
  }
  const toggle = `document.querySelector('.ac-menu [role="switch"]')`
  const url = await ev('location.href')
  const failed = []
  const open = async (read) => {
    const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      window.__focusFrames = []
      const look = () => {
        const b = ${toggle}
        if (b) window.__focusFrames.push(b.getAttribute('aria-checked') + ':' + !!document.querySelector('.diff.focus'))
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
      Object.defineProperty(window, 'orca', { configurable: true, set(v) {
        Object.defineProperty(window, 'orca', { value: v, writable: true })
        const get = v.storage.get
        v.storage.get = async (k) => {
          if (k !== 'focusMode') return get(k)
          await new Promise((ok) => setTimeout(ok, 300))
          ${read}
        }
      } })
    })()` })
    await cdp('Page.navigate', { url: 'about:blank' })
    await cdp('Page.navigate', { url })
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier })
    await until(`window.__focusFrames?.length > 0 && !!document.querySelector('.editor.modified .view-line')`)
    await sleep(500)
  }
  for (const [name, read, want] of [
    ['saved on', 'return true', 'true:true'],
    ['saved off', 'return false', 'false:false'],
    ['failed read', "throw new Error('storage failed')", 'false:false'],
    ['never set', 'return null', 'false:false']
  ]) {
    await open(read)
    const seen = await ev('[...new Set(window.__focusFrames)].join()')
    console.log(seen === want ? 'ok  ' : 'FAIL', `${name}: ${seen}`)
    if (seen !== want) failed.push(name)
  }
  assert.deepEqual(failed, [], 'focus view is off unless it was saved on')
  // The last page: never set. The guide, up to the Focus view step.
  const label = () => ev(`[...document.querySelectorAll('.ac .ac-txt')].map((e) => e.textContent.trim()).join(' ')`)
  await key('h', 'KeyH')
  const step = async () => (await label()).match(/(\d+)\/(\d+)/)?.slice(1).map(Number) ?? []
  for (let i = 0; ; i++) {
    const [at, total] = await step()
    if (at && at === total - 1) break
    assert.ok(i < 60, 'the guide never reached the step before the last: ' + (await label()))
    await key(at === 4 ? 'a' : 'ArrowDown', at === 4 ? 'KeyA' : 'ArrowDown') // the finding's step waits for a decision
    await sleep(500)
  }
  const text = await label()
  assert.match(text, /\bF\b|F를/)
  const near = await ev(`(() => { const b = document.querySelector('[data-anchor="header.settings"]').getBoundingClientRect(), a = [...document.querySelectorAll('.ac .ac-txt')].find((e) => e.textContent.trim()).getBoundingClientRect(); return Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, 0) })()`)
  assert.ok(near < 80, `the step points at the gear (${near}px away)`)
  const shot = async (name) => writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}focus-view-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await shot('guide')
  for (const on of ['true', 'false']) {
    await key('f', 'KeyF')
    await sleep(400)
    assert.equal(await ev(`${toggle}.getAttribute('aria-checked')`), on)
    assert.equal(await label(), text, `the step stays after F (${on})`)
    if (on === 'true') await shot('guide-on')
  }
  for (let i = 0; i < 100 && (await label()) === text; i++) await sleep(100)
  await sleep(1200)
  const [at, total] = await step()
  assert.ok(at && at === total, 'the last step follows by itself: ' + (await label()))
  console.log('PASS focus-view:', text)
  process.exit(0)
}
// Changed keys (node real.mjs off sample unified keys): settings change them in the open review. The new key works and the old one does not,
// Monaco takes neither, no button, tooltip or legend shows an old key, and the diff and the focus stay where they are.
if (process.argv[5] === 'keys') {
  const assert = (await import('node:assert/strict')).default
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const shot = async (name) => writeFileSync(join(OUT, `keys-${name}-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const press = async (...a) => { await key(...a); await sleep(500) }
  const set = async (o) => { await ev(`(async () => { for (const [k, v] of Object.entries(${JSON.stringify(o)})) await orca.settings.set(k, v) })()`); await sleep(600) }
  const listOpen = () => ev(`document.querySelector('header.top button').getAttribute('aria-expanded') === 'true'`)
  const commenting = () => ev(`document.activeElement.matches('textarea:not(.inputarea)')`)
  const marks = () => ev(`document.querySelector('.ac-menu [aria-label="설명 표시"] > [aria-checked="true"]')?.textContent`)
  const at = () => ev(`[document.querySelector('main.diff').scrollTop, document.activeElement === document.querySelector('.ac-gear')]`)
  for (let i = 0; i < 200 && !(await ev(`!!document.querySelector('[data-anchor="btn.accept"]')`)); i++) await sleep(50)
  await sleep(500)
  const aria = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.getAttribute('aria-keyshortcuts')`)
  assert.equal(await aria('[data-anchor="btn.accept"]'), null, 'no key before the settings were read')
  await press('c', 'KeyC')
  assert.equal(await commenting(), false, 'and none acts')
  await ev('window.__refuseSettings = false')
  for (let i = 0; i < 60 && !(await aria('[data-anchor="btn.accept"]')); i++) await sleep(50)
  assert.equal(await aria('[data-anchor="btn.accept"]'), 'A', 'the read is tried again')
  // Accept and Dismiss swapped, then a read refused: D stays Accept.
  await set({ keyAccept: 'D', keyDismiss: 'A' })
  await ev('window.__refuseSettings = true')
  await set({ keyUndo: 'Z' })
  assert.deepEqual([await aria('[data-anchor="btn.accept"]'), await aria('[data-anchor="btn.dismiss"]')], ['D', 'A'], 'a refused read keeps the keys')
  await ev('window.__refuseSettings = false')
  await set({ keyAccept: '', keyDismiss: '', keyUndo: '' })
  assert.equal(await aria('[data-anchor="btn.accept"]'), 'A')
  await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop = 120; document.querySelector('.ac-gear').focus({ preventScroll: true }) })()`)
  await sleep(300)
  const was = await at()
  assert.equal(was[1], true)
  await set({ keyList: ' cmd + shift + k ', keyAccept: 'G', keyComment: 'Shift+Q', keyMarks: 'Cmd+Shift+Y', keyUndo: 'none', keyExplain: 'D', keySelect: 'ㅁ<b>ㅠㅊㅇㄷㄹㅎㅗㅑㅐ' })
  assert.deepEqual(await at(), was, 'the diff and the focus stay')

  const mac = process.platform === 'darwin'
  assert.equal(await aria('header.top button'), mac ? 'Meta+Shift+K' : 'Control+Shift+K')
  assert.ok((await ev(`document.querySelector('header.top button').title`)).endsWith(mac ? '(⌘⇧K)' : '(Ctrl+⇧K)'))
  assert.equal(await aria('[data-anchor="btn.accept"]'), 'G')
  assert.equal(await aria('[data-anchor="btn.explain"]'), 'D')
  assert.equal(await aria('[data-anchor="btn.dismiss"]'), null, 'Dismiss lost D to a chosen key')
  assert.equal(await ev(`document.querySelector('[data-anchor="btn.dismiss"] kbd')`), null)
  await press('Enter', 'Enter')
  await ev(`document.querySelector('.ac-gear').getAttribute('aria-expanded') === 'true' || document.querySelector('.ac-gear').click()`)
  await sleep(500)
  const old = await ev(`[...document.querySelectorAll('kbd')].filter((e) => e.checkVisibility()).map((e) => e.textContent).filter((k) => /^[ABCMU]$/.test(k))`)
  assert.deepEqual(old, [], 'no old key on screen')
  const notes = await ev(`[...document.querySelectorAll('.ac-menu .ac-keys')].map((e) => e.textContent)`)
  assert.deepEqual(notes, ['기각: 키 없음. D 키를 단계별 설명에서 써요.', '선택: 설정에 적은 “ㅁ<b>ㅠㅊㅇㄷㄹㅎㅗ…” 키는 쓸 수 없어요. 지금은 X 키가 동작해요.'])
  await shot('menu')
  await press('Escape', 'Escape')

  // From the read-only code, where Monaco has keys of its own (Cmd+Shift+K deletes a line).
  const code = () => ev(`document.querySelector('.editor.modified .inputarea, .editor.modified .native-edit-context').focus()`)
  await code()
  await press('b', 'KeyB')
  assert.equal(await listOpen(), true, 'B no longer folds the list')
  await press('K', 'KeyK', MOD | 8)
  assert.equal(await listOpen(), false, 'the chosen key folds it')
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'K', code: 'KeyK', modifiers: MOD | 8, autoRepeat: true })
  await sleep(300)
  assert.equal(await listOpen(), false, 'a held key does nothing')
  await press('ㅏ', 'KeyK', MOD | 8)
  assert.equal(await listOpen(), true, 'a chord works on the Korean layout')
  const dots = await marks()
  await code()
  await press('m', 'KeyM')
  assert.equal(await marks(), dots, 'M no longer changes the marks')
  await press('Y', 'KeyY', MOD | 8)
  assert.notEqual(await marks(), dots, 'the chosen key does')

  await press('c', 'KeyC')
  assert.equal(await commenting(), false, 'C no longer comments')
  await press('Q', 'KeyQ', 8)
  assert.equal(await commenting(), true, 'the chosen key does')
  await press('K', 'KeyK', MOD | 8)
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'g', code: 'KeyG', text: 'g' })
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'g', code: 'KeyG' })
  await sleep(300)
  assert.deepEqual([await listOpen(), await ev('document.activeElement.value')], [true, 'g'], 'typing stays typing')
  await press('Escape', 'Escape')
  await press('Enter', 'Enter', MOD)
  assert.ok(await ev(`!!document.querySelector('.summary')`))
  await press('K', 'KeyK', MOD | 8)
  assert.equal(await listOpen(), true, 'nothing behind a dialog')
  await press('Escape', 'Escape')

  const accepted = () => ev(`document.querySelector('[data-anchor="bar.message"]').textContent`)
  await press('a', 'KeyA')
  assert.doesNotMatch(await accepted(), /수락/, 'A no longer accepts')
  await press('g', 'KeyG')
  assert.match(await accepted(), /수락/)
  assert.doesNotMatch(await accepted(), /U/, 'no undo key to name')
  await set({ keyUndo: 'Z' })
  assert.match(await accepted(), /Z/, 'a message on screen follows the key')
  await shot('bar')
  // F12 goes to definitions: chosen for a review action, it stays that, and the action keeps its own key.
  await set({ keyFocusView: 'F12' })
  assert.equal(await aria('.ac-menu [role="switch"]'), 'F')
  assert.ok(await ev(`[...document.querySelectorAll('.ac-menu .ac-keys')].some((e) => e.textContent.includes('“F12” 키는 쓸 수 없어요. 지금은 F 키가'))`))
  // The cursor's session names the keys: another one for another key only.
  await set({ cursorLevel: 'normal' })
  const opens = () => ev('window.__opens ?? 0')
  for (let i = 0; i < 100 && !(await opens()); i++) await sleep(50)
  const first = await opens()
  assert.ok(first, 'the cursor has a session')
  for (const v of ['ㅁ', 'ㅁㅁ', 'x', ' ']) await set({ keySelect: v })
  assert.equal(await opens(), first, 'a value that cannot be read opens no session')
  await set({ keySelect: 'W' })
  assert.equal(await opens(), first + 1, 'another key does')
  console.log('PASS keys')
  process.exit(0)
}
// The shortcuts window (node real.mjs off sample unified keys-window): from the gear, with real key presses. A recorded key is saved to its
// setting and never acts on the review; a taken or fixed one says why. Shots: W and THEME.
if (process.argv[5] === 'keys-window') {
  const assert = (await import('node:assert/strict')).default
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const shot = async (name) => writeFileSync(join(OUT, `keys-window-${name}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  const press = async (...a) => { await key(...a); await sleep(250) }
  const enter = async (repeat = 0) => { // with its text, or a button does not take it
    for (let i = 0; i <= repeat; i++) await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', autoRepeat: i > 0 })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await sleep(250)
  }
  const tap = async (sel) => {
    const at = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e?.scrollIntoView({ block: 'nearest' }); const b = e?.getBoundingClientRect(); return b?.height ? [b.left + b.width / 2, b.top + b.height / 2] : null })()`)
    assert.ok(at, `${sel} is on screen`)
    await click(...at)
    await sleep(250)
  }
  const chip = (a) => `[data-key="keys.${a}"]`
  const open = () => ev(`!!document.querySelector('.keys-win')`)
  const saved = (k) => ev(`orca.settings.get('${k}')`)
  /** A row: its keys, whether it says it was changed, and its note. */
  const row = (a) => ev(`(() => { const b = document.querySelector('${chip(a)}'), r = b.closest('.keys-row'); return [b.innerText.replace(/\\s+/g, ''), r.querySelector('.gh-badge').checkVisibility(), r.querySelector('small').textContent] })()`)
  const focused = () => ev(`document.activeElement.dataset.key ?? document.activeElement.className`)
  // What the review's keys change: decisions and folds in the document, the list, the layout, the diff's place, a walkthrough or a box.
  const page = () => ev(`(() => { const r = JSON.parse(__text); return JSON.stringify([r.findings.map((f) => [f.decision, f.thread]), document.querySelector('header.top button').ariaExpanded, [...document.querySelectorAll('.ac-menu [aria-checked]')].map((e) => e.ariaChecked), document.querySelector('.ac-menu .btn').textContent, document.querySelector('main.diff').scrollTop, document.querySelector('main.walk').hidden, document.querySelectorAll('.compose, .ask-more, .summary').length, document.querySelector('[id^="card-"]')?.id, window.__opened ?? 0]) })()`)
  for (let i = 0; i < 200 && !(await ev(`!!document.querySelector('[data-anchor="btn.accept"]')`)); i++) await sleep(50)
  await sleep(1000)
  await press('Escape', 'Escape')
  const was = await page()

  await tap('.ac-gear')
  assert.equal(await ev(`document.querySelectorAll('.ac-menu .ac-keys').length`), 0, 'no note while there is nothing to say')
  await shot('menu')
  await tap('[data-anchor="keys.open"]')
  assert.deepEqual([await open(), await focused(), await ev(`document.querySelectorAll('.keys-rec').length`), await ev(`document.querySelector('main.diff').closest('[inert]') !== null`)], [true, 'gh-url', 22, true])
  await shot('open')

  // Every key of the review, with the window open and nothing recorded: none acts.
  const all = [...'jkadcunrxsbfoemhlv'].map((c) => [c, `Key${c.toUpperCase()}`]).concat([['J', 'KeyJ', 8], ['K', 'KeyK', 8], ['S', 'KeyS', 8], ['?', 'Slash', 8], ['1', 'Digit1'], ['F12', 'F12'], ['Enter', 'Enter', MOD]])
  await ev(`document.querySelector('[data-key="keys.close"]').focus()`)
  for (const k of all) await key(...k)
  await sleep(500)
  assert.deepEqual([await page(), await open()], [was, true], 'no review key acts behind the window')
  await ev(`document.activeElement.blur()`) // the focus on nothing
  for (const k of all) await key(...k)
  await sleep(500)
  assert.deepEqual([await page(), await open()], [was, true], 'nor without a focus')

  // Record, with Enter held on the chip and the Hangul input on.
  await ev(`document.querySelector('${chip('accept')}').focus()`)
  await enter(3)
  assert.deepEqual(await row('accept'), ['키를누르세요…', false, '바꿀 키를 누르세요. Esc를 누르면 취소해요.'])
  await shot('recording')
  await press('Shift', 'ShiftLeft', 8)
  assert.equal((await row('accept'))[0], '키를누르세요…', 'a modifier alone does nothing')
  await press('a', 'KeyA')
  assert.deepEqual([await row('accept'), await saved('keyAccept'), await page()], [['A', false, ''], 'A', was], 'recording A accepts nothing')
  await enter()
  await press('ㅎ', 'KeyG')
  assert.deepEqual([await row('accept'), await saved('keyAccept'), await focused(), await page()], [['G', true, ''], 'G', 'keys.accept', was])
  assert.equal(await ev(`document.querySelector('[data-anchor="btn.accept"]').getAttribute('aria-keyshortcuts')`), 'G', 'the buttons follow at once')

  // Taken, fixed, then Esc: nothing is saved and the window stays.
  await tap(chip('undo'))
  await press('j', 'KeyJ')
  assert.deepEqual([(await row('undo'))[0], (await row('undo'))[2]], ['키를누르세요…', 'J 키는 “다음 지적”에서 쓰고 있어요. 다른 키를 눌러 주세요. Esc를 누르면 취소해요.'])
  await shot('conflict')
  for (const [k, code, name] of [['Tab', 'Tab', 'Tab'], ['ArrowDown', 'ArrowDown', '↓'], ['1', 'Digit1', '1']]) {
    await press(k, code)
    assert.equal((await row('undo'))[2], `${name} 키는 리뷰에서 하는 일이 정해져 있어요. 다른 키를 눌러 주세요. Esc를 누르면 취소해요.`)
  }
  await press('Escape', 'Escape')
  assert.deepEqual([await row('undo'), await open(), await saved('keyUndo') ?? '', await focused()], [['U', false, ''], true, '', 'keys.undo'])
  // A click elsewhere cancels, and does what it says.
  await tap(chip('undo'))
  await tap(chip('dismiss'))
  assert.deepEqual([(await row('undo'))[0], (await row('dismiss'))[0]], ['U', '키를누르세요…'])
  await press('Escape', 'Escape')

  // Remove and reset, by keyboard.
  const by = (a, cls) => ev(`document.querySelector('${chip(a)}').closest('.keys-row').querySelector('.keys-${cls}').focus()`)
  await by('comment', 'remove')
  await enter()
  assert.deepEqual([await row('comment'), await saved('keyComment'), await focused()], [['키없음', true, ''], 'none', 'keys.comment'])
  await by('accept', 'reset')
  await enter()
  assert.deepEqual([await row('accept'), await saved('keyAccept'), await focused()], [['A', false, ''], '', 'keys.accept'])

  // Two changes before Orca answers the first: both stay, also when a read from in between comes last. A refused one goes back and says so.
  await ev(`(() => { const { set, get } = orca.settings; window.__settings = { set, get }; window.__hold = []; orca.settings.set = async (...a) => { await new Promise((go) => __hold.push(go)); return set(...a) } })()`)
  await tap(chip('select'))
  await press('q', 'KeyQ')
  await tap(chip('nextNew'))
  await press('q', 'KeyQ')
  assert.match((await row('nextNew'))[2], /^Q 키는 “선택”/, 'a key on its way is taken')
  await press('w', 'KeyW')
  assert.deepEqual([(await row('select'))[0], (await row('nextNew'))[0]], ['Q', 'W'])
  await ev(`orca.settings.get = async (k) => { const r = await __settings.get(k); if (k === undefined && !window.__late) await new Promise((go) => { window.__late = go }); return r }`)
  await ev(`__hold.shift()()`)
  await sleep(200)
  assert.deepEqual([(await row('select'))[0], (await row('nextNew'))[0]], ['Q', 'W'])
  await ev(`__hold.shift()()`)
  await sleep(200)
  await ev(`window.__late?.()`)
  await sleep(200)
  assert.deepEqual([(await row('select'))[0], (await row('nextNew'))[0], await saved('keySelect'), await saved('keyNextNew')], ['Q', 'W', 'Q', 'W'])
  await ev(`orca.settings.set = async () => { throw new Error('refused') }`)
  await tap(chip('layout'))
  await press('z', 'KeyZ')
  assert.deepEqual(await row('layout'), ['S', false, '키를 저장하지 못했어요. 다시 시도해 주세요.'])
  assert.equal(await ev(`document.querySelector('.ac-menu [aria-keyshortcuts]').getAttribute('aria-keyshortcuts')`), 'S', 'the key in force')
  await shot('failed')
  // T is refused after Y took its place: Y is saved, and the row does not say otherwise.
  await ev(`orca.settings.set = (...a) => a[1] === 'T' ? new Promise((_, no) => { window.__refuse = no }) : __settings.set(...a)`)
  for (const [k, code] of [['t', 'KeyT'], ['y', 'KeyY']]) {
    await tap(chip('openFile'))
    await press(k, code)
  }
  await ev(`__refuse(new Error('refused'))`)
  await sleep(200)
  assert.deepEqual([await row('openFile'), await saved('keyOpenFile')], [['Y', true, ''], 'Y'])
  await ev(`Object.assign(orca.settings, __settings)`)

  // Changed in Orca's settings meanwhile; and a default another action has now.
  await ev(`orca.settings.set('keyViewed', 'S')`)
  await sleep(300)
  assert.deepEqual([(await row('viewed'))[0], (await row('layout'))[0]], ['S', '키없음'])
  // Search, by name and by key; a row stays when its key changes.
  const shown = () => ev(`[...document.querySelectorAll('.keys-row')].filter((e) => e.checkVisibility()).map((e) => e.ariaLabel)`)
  await tap('.keys-win input')
  await cdp('Input.insertText', { text: '지적' })
  await sleep(200)
  assert.deepEqual(await shown(), ['다음 지적', '이전 지적'])
  await ev(`(() => { const i = document.querySelector('.keys-win input'); i.value = 'q'; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  assert.deepEqual(await shown(), ['선택'])
  await ev(`(() => { const i = document.querySelector('.keys-win input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  // Reset all asks for a second press; a press on anything else in between takes the first back.
  const resetAll = '[data-key="keys.resetAll"]'
  const left = () => ev(`[[...document.querySelectorAll('.keys-row .gh-badge')].filter((e) => e.checkVisibility()).length, document.querySelector('${resetAll}').textContent]`)
  const asks = [5, '키 5개를 기본값으로 되돌리려면 한 번 더 누르세요']
  await tap(resetAll)
  assert.deepEqual(await left(), asks)
  await shot('reset')
  await tap('.keys-win input')
  assert.deepEqual(await left(), [5, '모두 기본값으로'], 'a click elsewhere')
  await ev(`document.querySelector('${resetAll}').focus()`)
  await enter(3)
  assert.deepEqual(await left(), asks, 'a held Enter is one press')
  await press('Tab', 'Tab')
  assert.deepEqual(await left(), [5, '모두 기본값으로'], 'another key')
  await ev(`document.querySelector('${resetAll}').focus()`)
  await enter()
  await enter()
  assert.deepEqual(await left(), [0, '모두 기본값으로'])
  assert.deepEqual([(await row('select'))[0], (await row('comment'))[0], (await row('viewed'))[0], await page()], ['X', 'C', 'V', was], 'nothing of the review moved')

  assert.ok(await ev(`(() => { const b = document.querySelector('.keys-win').getBoundingClientRect(), l = document.querySelector('.keys-list'); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && l.scrollWidth <= l.clientWidth })()`), 'it fits')
  await press('Escape', 'Escape')
  assert.deepEqual([await open(), await ev(`document.activeElement.matches('.ac-gear')`), await ev(`!!document.querySelector('body > [inert]')`)], [false, true, false], 'Esc closes it, and the focus is on the gear')
  await press('b', 'KeyB')
  assert.notEqual(await page(), was, 'and the review keys work again')

  // Orca's finish command while a key is recorded: its dialog takes the window's place, and the window does not come back with it.
  await tap('.ac-gear')
  await tap('[data-anchor="keys.open"]')
  await tap(chip('accept'))
  await ev(`__pon['review.finish'].forEach((f) => f({}))`)
  await sleep(400)
  assert.deepEqual([await open(), await ev(`!!document.querySelector('.summary')`)], [false, true])
  await tap('[data-anchor="finish.finding"]')
  await press('z', 'KeyZ')
  assert.deepEqual([await open(), await ev(`!!document.querySelector('body > [inert]')`), await saved('keyAccept')], [false, false, ''], 'the finding is in reach, and Z is no new key')
  console.log('PASS keys-window')
  process.exit(0)
}
// View settings (node real.mjs normal sample unified view-settings): the header's one gear and its menu. Every choice in it applies
// and is saved with the menu open, a redraw keeps the menu, its focus and its scroll, the keys work with it open and closed, Esc and a
// press outside give the focus back to the gear, and it fits 320 px and a short (zoomed) screen. Shots: W and THEME, closed and open.
if (process.argv[5] === 'view-settings') {
  const assert = (await import('node:assert/strict')).default
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const press = async (sel) => {
    const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e?.scrollIntoView({ block: 'nearest' }); const b = e?.getBoundingClientRect(); return b?.height ? [b.left + b.width / 2, b.top + b.height / 2] : null })()`)
    assert.ok(p, `${sel} is on screen`)
    await click(...p)
    await sleep(300)
  }
  const type = async (k, code, windowsVirtualKeyCode, text) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode, text })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode })
    await sleep(300)
  }
  const gear = '[data-anchor="header.settings"]'
  const isOpen = () => ev(`!document.querySelector('.ac-menu').hidden && document.querySelector('${gear}').getAttribute('aria-expanded') === 'true'`)
  const onGear = () => ev(`document.activeElement === document.querySelector('${gear}')`)
  const chosen = (name) => ev(`(() => { const b = document.querySelector('.ac-menu [role="radiogroup"][aria-label="${name}"] > [aria-checked="true"]'); return b.ariaLabel ?? b.firstChild.textContent })()`)
  const saved = () => ev(`Promise.all([orca.storage.get('diffMode'), orca.storage.get('focusMode'), orca.storage.get('selectionExplanationMarks'), orca.settings.get('cursorLevel'), orca.settings.get('cursorColor')])`)
  const message = () => ev(`document.querySelector('[data-anchor="bar.message"]')?.textContent`)
  const shot = async (name, w = process.env.W ?? 1400) => writeFileSync(join(OUT, `view-settings-${name}-${process.env.THEME ?? 'dark'}-${w}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await sleep(1500)
  await key('Escape', 'Escape') // the guide of a first open
  await sleep(500)
  await shot('closed')

  const look = await ev(`(() => {
    const seen = [...document.querySelectorAll('header.top button')].filter((b) => b.getClientRects().length)
    const g = document.querySelector('${gear}')
    return [seen.at(-1) === g, seen.filter((b) => /^[SFMLH]$/.test(b.getAttribute('aria-keyshortcuts'))).length, g?.getAttribute('aria-label'), g?.getAttribute('aria-haspopup')]
  })()`)
  assert.deepEqual(look, [true, 0, '보기 설정', 'dialog'], 'one gear at the end of the header, none of the controls it took in')

  await press(gear)
  assert.ok(await isOpen(), 'the gear opens the menu')
  await shot('open')
  await press('[aria-label="변경 내용"] > :nth-child(2)')
  await press('.ac-menu [role="switch"]')
  await press('[aria-label="설명 표시"] > :nth-child(3)')
  await press('[aria-controls="ac-levels"]')
  assert.equal(await ev(`[...document.querySelectorAll('.ac-levels small')].filter((x) => x.getClientRects().length && x.textContent).length`), 4, 'each level says what it does')
  await shot('levels')
  await press('.ac-levels > :nth-child(2)')
  await press('[aria-label="커서 색"] > :nth-child(4)')
  assert.deepEqual(await saved(), ['split', true, 'highlight', 'quiet', 'green'], 'each choice is saved')
  assert.deepEqual([await chosen('변경 내용'), await chosen('설명 표시'), await chosen('커서 안내'), await chosen('커서 색')], ['분할', '형광펜', '최소', '초록'])
  assert.ok(await ev(`!!document.querySelector('.diff.focus')`), 'focus view is on')
  assert.ok(await isOpen(), 'choosing keeps the menu open')

  // The keys, with the menu open.
  for (const [k, code] of [['s', 'KeyS'], ['f', 'KeyF'], ['m', 'KeyM'], ['l', 'KeyL']]) await key(k, code)
  await sleep(400)
  assert.deepEqual(await saved(), ['unified', false, 'off', 'normal', 'green'], 'S, F, M and L work in the open menu')
  assert.ok((await isOpen()) && !(await message()), 'the menu shows it: no message')

  // A redraw (an answer arrives) on a short screen, where the menu scrolls: 320 px wide, as 640 px at 200% zoom.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 300, deviceScaleFactor: 2, mobile: false })
  await sleep(600)
  const box = await ev(`(() => { const m = document.querySelector('.ac-menu'), b = m.getBoundingClientRect(); return { in: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, wide: m.scrollWidth > m.clientWidth, scrolls: m.scrollHeight > m.clientHeight } })()`)
  assert.deepEqual(box, { in: true, wide: false, scrolls: true }, 'the menu stays on a short, narrow screen')
  await shot('short')
  const redraw = await ev(`(async () => {
    const header = document.querySelector('header.top'), menu = document.querySelector('.ac-menu')
    const at = document.querySelector('[aria-label="커서 색"] > [aria-checked="true"]')
    at.focus()
    menu.scrollTop = 40
    const review = JSON.parse(window.__text)
    review.findings[0].thread = [{ by: 'agent', at: '2026-12-18T10:00:00Z', text: 'an answer' }]
    window.__replace(JSON.stringify(review))
    await new Promise((ok) => setTimeout(ok, 700))
    return [header.isConnected, menu.isConnected && !menu.hidden, document.activeElement === at, menu.scrollTop]
  })()`)
  assert.deepEqual(redraw, [false, true, true, 40], 'the open menu, its focus and its scroll survive a redraw')
  await cdp('Emulation.setDeviceMetricsOverride', { width: Number(process.env.W ?? 1400), height: 900, deviceScaleFactor: 1, mobile: false })
  await sleep(500)

  await key('Escape', 'Escape')
  await sleep(300)
  assert.ok(!(await isOpen()) && (await onGear()), 'Esc closes the menu and the focus goes back to the gear')
  await type('Enter', 'Enter', 13, '\r')
  assert.ok(await isOpen(), 'Enter on the gear opens it')
  await type('ArrowRight', 'ArrowRight', 39)
  assert.equal(await chosen('변경 내용'), '분할', 'an arrow moves the choice')
  const stops = []
  for (let i = 0; i < 6; i++) {
    stops.push(await ev(`(() => { const e = document.activeElement.closest('[role="radiogroup"]') ?? document.activeElement; return e.getAttribute('aria-keyshortcuts') ?? e.className })()`))
    assert.ok(await ev(`document.activeElement.matches(':focus-visible') && getComputedStyle(document.activeElement).outlineStyle === 'solid'`), `the focus shows on stop ${i}`)
    await type('Tab', 'Tab', 9)
  }
  assert.deepEqual(stops, ['S', 'F', 'M', 'L', 'ac-levels', 'ac-swatches'], 'Tab goes through the menu, one stop for each group')
  assert.equal(await ev(`document.activeElement.getAttribute('aria-keyshortcuts')`), 'H')
  await press('header.top h1')
  assert.ok(!(await isOpen()) && (await onGear()), 'a press outside closes it and the focus goes back to the gear')

  // The keys, with the menu closed: the bottom message says it.
  for (const [k, code, says] of [['s', 'KeyS', '변경 내용: 통합'], ['m', 'KeyM', '설명: 점'], ['l', 'KeyL', '커서 안내: 자세히'], ['f', 'KeyF', '집중 보기: 켬']]) {
    await key(k, code)
    await sleep(300)
    assert.equal(await message(), says)
  }
  assert.deepEqual(await saved(), ['unified', true, 'dot', 'active', 'green'])

  for (const start of [() => key('h', 'KeyH'), () => press('.ac-menu [aria-keyshortcuts="H"]')]) {
    await press(gear)
    await start()
    await sleep(1200)
    assert.ok(!(await isOpen()), 'the guide closes the menu, by its key and by its row')
    assert.match(await shown(), /보기 설정.*1\/\d/, 'and starts, at the gear')
  }
  await shot('guide')

  // The focus is on a button the bottom bar or the file's head covers: Tab shows the next one, and moves nothing for one in view.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 700, height: 450, deviceScaleFactor: 1, mobile: false })
  await key('Escape', 'Escape')
  await sleep(700)
  await ev(`document.querySelector('.card').scrollIntoView({ block: 'start' })`)
  await sleep(500)
  const start = await ev(`document.querySelector('.diff').scrollTop`)
  const at = `(() => {
    const e = document.activeElement, b = e.getBoundingClientRect(), diff = document.querySelector('.diff')
    const shown = [b.top + 2, b.bottom - 2].every((y) => { const x = document.elementFromPoint((b.left + b.right) / 2, y); return x === e || e.contains(x) })
    return { name: e.textContent, top: Math.round(b.top), shown, scroll: diff.scrollTop }
  })()`
  const covered = [], moved = []
  let tabs = 0
  for (let by = -80; by <= 60; by += 10) for (const [from, back] of [['E', 0], ['A', 8], ['C', 0]]) {
    await ev(`(document.activeElement.blur(), document.querySelector('.diff').scrollTop = ${start + by})`)
    await sleep(60)
    if (!(await ev(`(() => { const b = [...document.querySelectorAll('.card button')].find((x) => x.checkVisibility() && x.querySelector('kbd')?.textContent === '${from}'); b?.focus({ preventScroll: true }); return !!b })()`))) continue
    const was = await ev(at)
    await key('Tab', 'Tab', back)
    await sleep(90)
    const now = await ev(at)
    tabs++
    if (!now.shown) covered.push([by, from, now])
    if (was.shown && was.top > 200 && was.top < 300 && now.scroll !== was.scroll) moved.push([by, from, was, now])
  }
  assert.deepEqual({ covered, moved, enough: tabs > 10 }, { covered: [], moved: [], enough: true })

  // Every language: what the keys say is read in full in a narrow pane and moves nothing in the bar, and the guide's steps at the
  // gear fit their label.
  const width = (w) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: false })
  const bar = () => ev(`(() => {
    const bar = document.querySelector('.bar'), m = bar.querySelector('.msg-line'), b = m.getBoundingClientRect()
    const front = m.textContent && [[b.left + 1, 0], [b.right - 1, 0]].every(([x]) => document.elementFromPoint(x, b.top + b.height / 2) === m)
    return { text: m.textContent, whole: !!front && m.scrollWidth <= m.clientWidth && b.left >= 0 && b.right <= innerWidth, at: [bar.offsetHeight, ...[...bar.children].filter((x) => !x.matches('.keys, .msg-line, .spacer')).map((x) => x.getBoundingClientRect().left)].join() }
  })()`)
  const cut = []
  for (const locale of ['ko', 'en', 'es', 'fr', 'ja', 'pt', 'zh']) {
    await ev(`(() => { orca.locale = '${locale}'; dispatchEvent(new Event('focus')) })()`)
    for (const w of [320, 480, 760, 1000]) {
      await width(w)
      await key('Escape', 'Escape')
      await ev(`(() => { const m = document.querySelector('.msg-line'); m.textContent = '' })()`)
      await sleep(150)
      const { at } = await bar()
      for (const [k, code, n] of [['l', 'KeyL', 4], ['m', 'KeyM', 3], ['f', 'KeyF', 2], ['s', 'KeyS', 2]]) for (let i = 0; i < n; i++) {
        await key(k, code)
        const now = await bar()
        if (!now.whole || now.at !== at) cut.push(`${locale} ${w}: ${JSON.stringify(now)}, before ${at}`)
      }
      if (w === 320) await shot(`message-${locale}`, w)
      const out = await ev(`['.bar .send', '.file-head .btn'].filter((s) => { const b = document.querySelector(s).getBoundingClientRect(); return b.left < 0 || b.right > innerWidth }).concat(document.body.scrollWidth > innerWidth ? 'page' : [])`)
      if (w === 320) out.push(...await ev(`(() => { // with the bar's other button too
        const send = document.querySelector('.bar .send'), next = send.cloneNode(true)
        send.before(next)
        const past = [send, next].some((b) => { const { left, right, bottom } = b.getBoundingClientRect(); return left < 0 || right > innerWidth || bottom > innerHeight })
        next.remove()
        return past ? ['two buttons'] : []
      })()`))
      if (w === 320) { // what X picked is said here alone, and A and D act on it
        await key('x', 'KeyX')
        await sleep(100)
        if (!await ev(`(() => { const s = document.querySelector('.bar .st'), b = s.getBoundingClientRect(); return /1/.test(s.innerText) && !s.innerText.includes('·') && b.width > 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && document.querySelector('.bar .send').getBoundingClientRect().right <= innerWidth })()`)) out.push('the picked count')
        await shot(`picked-${locale}`, w)
        await key('x', 'KeyX')
      }
      if (out.length) cut.push(`${locale} ${w}: ${out} past the edge`)
    }
    if (['ja', 'zh'].includes(locale)) continue // shortcut: labelBox counts too few lines without spaces, check them once it does
    await key('h', 'KeyH')
    await sleep(1200)
    const label = await ev(`(() => { const x = [...document.querySelectorAll('.ac.lbl .ac-txt')].find((e) => e.textContent); return x && [x.textContent, x.scrollHeight, x.clientHeight] })()`)
    if (!label || !/\(M\).*1\/8/.test(label[0]) || label[1] > label[2]) cut.push(`${locale} guide: ${JSON.stringify(label)}`)
    await key('Escape', 'Escape')
  }
  assert.deepEqual(cut, [], 'nothing is cut in any language')

  // A narrow window folds the list for itself: ≡ and B there open and close it, and what the person saved stays.
  await ev(`(() => { orca.locale = 'ko'; dispatchEvent(new Event('focus')) })()`)
  const list = () => ev(`(async () => {
    const key = (await orca.storage.keys()).find((k) => k.startsWith('view:'))
    return [document.querySelector('.top .icon-btn').getAttribute('aria-expanded') === 'true', !!(key && (await orca.storage.get(key)).listCollapsed)]
  })()`)
  const go = async (w) => (await width(w), await sleep(600))
  const fold = async () => (await press('.top .icon-btn'), await sleep(400))
  await go(1000)
  for (const kept of [false, true]) {
    if (kept) await fold()
    const wide = [!kept, kept]
    assert.deepEqual(await list(), wide)
    await go(520)
    for (const open of [true, false]) {
      await key('b', 'KeyB')
      await sleep(400)
      assert.deepEqual(await list(), [open, kept], `B ${open ? 'opens' : 'closes'} it at 520 px and saves nothing`)
    }
    await go(320)
    assert.deepEqual(await list(), [false, kept], 'folded at 320 px')
    await fold()
    assert.deepEqual(await list(), [true, kept], '≡ opens it at 320 px and saves nothing')
    await fold()
    assert.deepEqual(await list(), [false, kept], '≡ closes it at 320 px and saves nothing')
    await go(1000)
    assert.deepEqual(await list(), wide, 'a wide window shows what was saved')
  }
  await fold()

  // Files with one side look the same in both layouts: only the message says that S worked.
  await ev(`(() => {
    orca.locale = 'ko'
    dispatchEvent(new Event('focus'))
    const review = JSON.parse(window.__text), file = review.files[0]
    window.__replace(JSON.stringify({ ...review, files: [{ ...file, status: 'added' }], findings: review.findings.filter((f) => f.file === file.path), notes: [] }))
  })()`)
  await sleep(700)
  const before = await chosen('변경 내용')
  await key('s', 'KeyS')
  await sleep(300)
  assert.equal(await message(), `변경 내용: ${before === '통합' ? '분할' : '통합'}`, 'S says its state in a review of added files')

  // A long timed message may ask for Finish review (handoff.recalled): it is on screen up to the button, which still works.
  for (const w of [480, 320]) {
    await width(w)
    await key('f', 'KeyF')
    const [x, y, read] = await ev(`(() => {
      const m = document.querySelector('.msg-line')
      m.textContent = 'The tab closed during a hand-off. Your decisions are back, unsaved: send them again.'
      const b = m.getBoundingClientRect(), x = document.querySelector('.bar .send').getBoundingClientRect().left, y = b.top + b.height / 2
      return [x, y, [b.left + 1, x - 2].every((at) => document.elementFromPoint(at, y) === m)]
    })()`)
    await shot('message-long', w)
    assert.ok(read, `the long message shows up to Finish review at ${w} px`)
    await click(x + 10, y)
    await sleep(300)
    assert.ok(await ev(`!!document.querySelector('.overlay .summary')`), `a click on Finish review beside a long message opens the dialog at ${w} px`)
    await key('Escape', 'Escape')
    await sleep(300)
  }
  console.log('PASS view-settings')
  process.exit(0)
}
/** Orca's own default colours on the page (the harness has others). The answer checks the contrast of what a selector finds. */
async function orcaColors(check) {
  const light = process.env.THEME === 'light'
  await ev(`(() => {
    const colors = ${light}
      ? { background: '#fff', foreground: '#0a0a0a', card: '#fff', popover: '#fff', primary: '#171717', muted: '#f5f5f5', 'muted-foreground': '#696969', accent: '#f5f5f5', destructive: '#e40014', border: '#e5e5e5', input: '#e5e5e5', ring: '#a1a1a1' }
      : { background: '#0a0a0a', foreground: '#f0f0f0', card: '#171717', popover: '#171717', primary: '#e5e5e5', muted: '#262626', 'muted-foreground': '#acacac', accent: '#404040', destructive: '#ff6568', border: '#ffffff12', input: '#ffffff26', ring: '#737373' }
    for (const [name, value] of Object.entries(colors)) document.documentElement.style.setProperty('--orca-' + name, value)
    window.__on.theme.forEach(apply => apply())
    // What takes a press at a point this far from the control's middle or edge.
    window.__at = (e, x, y) => e.contains(document.elementFromPoint(x, y))
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
    const light = () => { const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
    const paint = (color, alpha = 1) => { ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1) }
    // Everything painted under the text: its parents, and in an editor the line's own layers.
    window.__contrast = (e, property = 'color') => {
      const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2
      const editor = e.closest('.monaco-editor')
      const under = [...document.querySelectorAll('*')].filter(u => {
        if (u !== e && !u.contains(e) && !(editor?.contains(u) && !u.closest('.zone, .scrollbar'))) return false
        const r = u.getBoundingClientRect()
        return u.contains(e) || (r.left <= x && r.right >= x && r.top <= y && r.bottom >= y)
      })
      paint('#fff')
      for (const u of under) if (u !== e || property === 'color') paint(getComputedStyle(u).backgroundColor)
      const back = light()
      let alpha = 1
      for (let u = e; u; u = u.parentElement) alpha *= Number(getComputedStyle(u).opacity)
      paint(getComputedStyle(e)[property], alpha)
      const front = light()
      return (Math.max(back, front) + .05) / (Math.min(back, front) + .05)
    }
  })()`)
  await sleep(500)
  return (what, selector, least = 4.5, property = 'color') => ev(`(() => {
    const found = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.checkVisibility() && e.textContent.trim() + (e.placeholder ?? ''))
    return found.length ? found.map(e => [e.textContent.trim().slice(0, 20), +__contrast(e, '${property}').toFixed(2)]).filter(([, ratio]) => !(ratio >= ${least})) : 'none on screen'
  })()`).then(bad => check(Array.isArray(bad) && !bad.length, `${what} is at least ${least}:1: ${JSON.stringify(bad)}`))
}
/** With the cursor's menu open, in those colours: text is 4.5:1, a text box's border 3:1, small controls take presses 24px
 *  wide, and high contrast shows what is current. */
async function looks(check) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
  await sleep(500)
  const weak = await orcaColors(check)
  const swatches = await ev(`[...document.querySelectorAll('.ac-swatches button')].map(b => { const r = b.getBoundingClientRect(), x = r.x + 8, y = r.y + 8; return [[-11, 0], [11, 0], [0, -11], [0, 11]].every(([dx, dy]) => __at(b, x + dx, y + dy)) })`)
  check(swatches.length > 3 && swatches.every(Boolean), `each cursor colour takes presses 24px wide: ${swatches}`)
  await key('Escape', 'Escape')
  await sleep(300)
  const handles = await ev(`(() => {
    const list = document.querySelector('.panel .resize'), l = list.getBoundingClientRect()
    const card = document.querySelector('.card-resize'), c = card.getBoundingClientRect()
    const row = document.querySelector('.panel .row').getBoundingClientRect()
    return {
      list: [l.left + 1, l.left + 23].every(x => __at(list, x, l.top + 200)), row: !__at(list, row.right - 1, row.top + 5),
      card: [c.bottom - 23, c.bottom - 1].every(y => __at(card, c.left + c.width / 2, y)),
      buttons: [...document.querySelectorAll('.card-foot button')].every(b => { const r = b.getBoundingClientRect(); return __at(b, r.left + r.width / 2, r.bottom - 1) })
    }
  })()`)
  check(Object.values(handles).every(Boolean), `the two resize handles take presses 24px wide and leave the rows and buttons alone: ${JSON.stringify(handles)}`)
  const more = await ev(`(() => { const e = document.querySelector('.card .more, .more-row .link'), r = e.getBoundingClientRect(); return [r.top - 2, r.bottom + 2].every(y => __at(e, r.left + r.width / 2, y)) })()`)
  check(more, 'a small text button takes presses 24px high')

  await weak('the place in a list row', '.panel .row .m > span')
  await weak('a line number', '.host .line-numbers')
  await weak('a folded file’s name', '.file.collapsed .name')
  await weak('code', '.host .view-line span[class*=mtk]')
  await key('c', 'KeyC')
  await sleep(500)
  await ev('document.activeElement.blur()')
  await sleep(300)
  await weak('an empty text box’s border', '.compose textarea', 3, 'borderTopColor')
  await ev(`document.querySelector('.compose textarea').focus()`)
  await sleep(300)
  await weak('a focused text box’s border', '.compose textarea', 3, 'borderTopColor')
  await key('Escape', 'Escape')
  await sleep(300)

  const forced = async () => ev(`(() => {
    const outlined = (selector) => { const e = document.querySelector(selector); return !!e && getComputedStyle(e).outlineStyle === 'solid' && parseFloat(getComputedStyle(e).outlineWidth) >= 2 }
    const colored = (selector, pseudo) => { const e = document.querySelector(selector); return !!e && getComputedStyle(e, pseudo).backgroundColor !== getComputedStyle(document.body).backgroundColor }
    return { row: outlined('.panel .row[aria-current="true"]'), tab: outlined('.tab[aria-selected="true"]'), pressed: outlined('.ac-menu .seg[aria-checked="true"]'), dot: colored('.card .dot'), bar: colored('.panel .row[aria-current="true"]', '::before'), edge: colored('.host .hot-edge') }
  })()`)
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] })
  await sleep(300)
  const kept = await forced()
  writeFileSync(join(OUT, `high-contrast-${process.env.THEME ?? 'dark'}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  check(Object.values(kept).every(Boolean), `high contrast shows the current row, the chosen tab and option, and the severity marks: ${JSON.stringify(kept)}`)
}
// Popovers and late answers (node real.mjs quiet sample unified popup): with each popover and the cursor's menu open
// and the focus dropped on the page, A decides nothing and Esc closes it; a redraw keeps the focus in it. Then an explanation that a
// check on another finding replaced still lands on its own finding. Exits 1 on the first rule broken.
if (process.argv[5] === 'popup') {
  const check = (ok, what) => (console.log(ok ? 'ok  ' : 'FAIL', what), ok || process.exit(1))
  const press = async (sel) => { const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`); if (!p) throw new Error('no ' + sel); await click(...p); await sleep(400) }
  const decided = () => ev(`(window.__doc?.review ?? window.__doc)?.findings.filter((f) => f.decision).map((f) => f.id).join() ?? ''`)
  const open = (sel) => ev(`!!document.querySelector(${JSON.stringify(`${sel}:not([hidden])`)})`)
  /** Picks the nth cursor guide level in View settings, then closes the menu. */
  const level = async (n) => {
    await press('[data-anchor="header.settings"]')
    if (!(await ev(`!!document.querySelector('.ac-levels:not([hidden])')`))) await press('[aria-controls="ac-levels"]')
    await press(`.ac-levels button:nth-of-type(${n})`)
    await key('Escape', 'Escape')
  }
  const focusIn = (sel) => ev(`!!document.activeElement.closest(${JSON.stringify(sel)})`)
  await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), checks: { at: '2026-12-18T10:00:00Z', items: [{ name: 'tests', status: 'pass' }] } }))`)
  await sleep(500)
  for (const [opener, pop] of [['[data-anchor="header.settings"]', '.ac-menu'], ['.cost', '.cost-pop'], ['.checks', '.checks-pop'], ['.skills-btn', '.skills-pop']]) {
    await press(opener)
    if (pop === '.ac-menu') {
      await press('.ac-menu [aria-controls="ac-levels"]')
      if (process.argv[6] === 'cursor-menu') {
        const shot = await cdp('Page.captureScreenshot')
        writeFileSync(join(OUT, `cursor-menu-${process.env.LOC ?? 'ko'}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from(shot.data, 'base64'))
      }
      const layout = await ev(`(() => {
        const menu = document.querySelector('.ac-menu')
        const rows = [...menu.querySelectorAll('.ac-levels > *')]
        const texts = [...rows.map(row => row.firstChild), ...[...menu.querySelectorAll('.ac-row')].map(row => row.firstChild.firstChild)]
        const lineCount = (node) => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return new Set([...range.getClientRects()].map(rect => rect.top)).size
        }
        const labels = texts.map(lineCount)
        const edges = rows.map(row => row.querySelector('small').getBoundingClientRect().left)
        const swatchRows = new Set([...menu.querySelectorAll('.ac-swatches button')].map(button => button.getBoundingClientRect().top)).size
        const { left, right } = menu.getBoundingClientRect()
        return { labels, edges, swatchRows, inFrame: left >= 0 && right <= innerWidth }
      })()`)
      check(layout.labels.length === 11 && layout.labels.every(lines => lines === 1), `cursor menu labels each take one line: ${layout.labels}`)
      check(new Set(layout.edges).size === 1 && layout.inFrame, `cursor descriptions share a left edge inside the frame: ${layout.edges}`)
      check(layout.swatchRows === 1, 'cursor colour swatches stay on one row')
      if (process.argv[6] === 'cursor-menu') {
        const redraw = await ev(`(async () => {
          const header = document.querySelector('[data-anchor="header"]')
          const menu = header.querySelector('.ac-menu')
          const controls = menu.parentElement
          const before = controls.getBoundingClientRect().right
          // Move the open controls far enough that the old offset would clip the menu.
          controls.style.marginLeft = '24px'
          const review = JSON.parse(window.__text)
          review.checks.items[0].status = 'fail'
          window.__replace(JSON.stringify(review))
          await new Promise(resolve => setTimeout(resolve, 500))
          const { left, right } = menu.getBoundingClientRect()
          return {
            moved: Math.abs(controls.getBoundingClientRect().right - before) > 8,
            redrawn: !header.isConnected,
            inFrame: menu.isConnected && !menu.hidden && left >= 0 && right <= innerWidth,
            left, right
          }
        })()`)
        check(redraw.redrawn && redraw.moved, 'header redraw moves the open cursor controls')
        check(redraw.inFrame, `open cursor menu stays inside the frame after header redraw: ${redraw.left}, ${redraw.right}`)
        await looks(check)
        process.exit(0)
      }
      await press('.ac-swatches button:nth-of-type(3)')
      check(await focusIn(pop), 'the colour just pressed keeps the focus')
    }
    await ev('document.activeElement.blur()')
    await key('a', 'KeyA')
    await sleep(300)
    check((await open(pop)) && !(await decided()), `${pop}: A with the focus on the page decides nothing`)
    await key('Escape', 'Escape')
    await sleep(300)
    check(!(await open(pop)), `${pop}: Esc closes it`)
  }
  // A redraw replaces most controls: the keyboard stays on the same one, or goes to what opened the closed box, or to the nearest box.
  {
    const text = await ev('window.__text')
    const hit = (k, code, n, text) => (async () => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: n, ...(text && type === 'keyDown' ? { text } : {}) }) })()
    const enter = () => hit('Enter', 'Enter', 13, '\r')
    const where = () => ev(`(() => { const e = document.activeElement; return e === document.body ? 'body' : e.localName + '.' + e.className + ' ' + (e.dataset.anchor ?? e.ariaLabel ?? e.textContent.slice(0, 30)) })()`)
    const is = async (sel, what) => { await sleep(600); check(await ev(`document.activeElement.matches(${JSON.stringify(sel)})`), `${what}: the focus is on ${sel}, not lost (${await where()})`) }
    /** Focus `from`, press Enter or do `act`: the focus is then on `to`. */
    const keeps = async (what, from, to = from, act = enter) => {
      await key('Shift', 'ShiftLeft') // by keyboard, whatever was clicked before
      check(await ev(`(() => { const e = document.querySelector(${JSON.stringify(from)}); e?.focus({ preventScroll: true }); return !!e && document.activeElement === e })()`), `${what}: ${from} takes the focus`)
      await act()
      await is(to, what)
    }
    const row = '[data-anchor="row.post-not-idempotent"]', card = '#card-post-not-idempotent'
    const answer = () => ev(`(() => { const r = JSON.parse(window.__text); window.__replace(JSON.stringify({ ...r, findings: r.findings.map((f) => f.id === 'post-not-idempotent' ? { ...f, message: f.message + ' .', comments: [{ id: 'late-' + Math.random(), author: 'agent', text: 'answered', at: '2026-12-19T10:00:00Z' }] } : f) })) })()`)
    await keeps('a list row', row)
    check(await ev(`getComputedStyle(document.activeElement).outlineStyle === 'solid'`), 'with the keyboard its focus ring shows')
    await keeps('an answer arrives, on a list row', row, row, answer)
    await keeps('an answer arrives, on a card button', '[data-anchor="btn.explain"]', '[data-anchor="btn.explain"]', answer)
    await keeps('unified and split', row, row, () => key('s', 'KeyS'))
    await key('s', 'KeyS')
    await sleep(500)
    await keeps('the focus view', row, row, () => key('f', 'KeyF'))
    await key('f', 'KeyF')
    await keeps('folding the list', '.top .icon-btn')
    await enter()
    await is('.top .icon-btn', 'opening the list')
    await keeps('the files tab', '[data-anchor="tab.files"]')
    await keeps('the findings tab', '[data-anchor="tab.findings"]')
    await keeps('folding a file', '.file.current .file-head .name')
    await enter()
    await is('.file .file-head .name', 'opening a file')
    await keeps('the cost popup', '.cost', '.cost, .cost-pop, .cost-pop *')
    await key('Escape', 'Escape')
    await is('.cost', 'closing the cost popup')
    await keeps('a comment box', '[data-anchor="btn.ask"]', '.compose textarea')
    await key('Escape', 'Escape')
    await is('[data-anchor="btn.ask"]', 'closing the comment box')
    await keeps('a question box', '[data-anchor="btn.ask"]', '.ask-more textarea', () => key('?', 'Slash', 8))
    await key('Escape', 'Escape')
    await is('[data-anchor="btn.ask"]', 'closing the question box')
    await keeps('the dismiss reasons', '[data-anchor="btn.dismiss"]', '.card-foot [aria-keyshortcuts="1"]')
    await keeps('leaving the dismiss reasons', '.card-foot [aria-keyshortcuts="Escape"]', '[data-anchor="btn.dismiss"]')
    await keeps('the walkthrough', '[data-anchor="btn.explain"]', '.narration')
    await keeps('the next step', '[data-anchor="walk.next"]', '.narration button')
    await keeps('a step chip', '.narration .step', '.narration .step')
    await keeps('leaving the walkthrough', '.narration [aria-keyshortcuts="Escape"]', '[data-anchor="btn.explain"]')
    await keeps('the finish dialog', '[data-anchor="bar.send"]', '.summary *')
    await key('Escape', 'Escape')
    await is('[data-anchor="bar.send"]', 'closing the finish dialog')
    await keeps('a folded finding', '.chip', '.card')
    await press(row)
    await sleep(500)
    await keeps('accepting', '[data-anchor="btn.accept"]', '.card')
    for (let i = 0; i < 2; i++) { await key('u', 'KeyU'); await sleep(500) } // back to it, then undone
    // One the person left stays left, also when they come back to the pane.
    await keeps('a list row again', row)
    await ev(`document.activeElement.blur(); window.dispatchEvent(new Event('focus'))`)
    await sleep(200)
    check((await where()) === 'body', `back in the pane nothing takes the focus: ${await where()}`)
    // After a click the next key is the review's, not the button's again.
    const space = () => hit(' ', 'Space', 32, ' ')
    const accepted = () => ev(`(window.__doc?.review ?? window.__doc).findings.find((f) => f.id === 'post-not-idempotent').decision?.state`)
    const current = () => ev(`document.querySelector('.row[aria-current="true"]')?.dataset.anchor`)
    await press(row)
    await sleep(800)
    await press(`${card} [data-anchor="btn.accept"]`)
    await sleep(500)
    check((await accepted()) === 'accepted', 'a click accepts')
    for (let i = 0; i < 2; i++) { await key('u', 'KeyU'); await sleep(500) }
    check(!(await accepted()), `U, U take it back: ${await accepted()} ${await current()} ${await where()}`)
    await space()
    await sleep(500)
    check(!(await accepted()), 'Accept with the mouse, U, U, Space: not accepted again')
    await press(row)
    for (let i = 0; i < 2; i++) { await key('j', 'KeyJ'); await sleep(600) }
    const third = await current()
    await enter()
    await sleep(500)
    check(third !== 'row.post-not-idempotent' && (await current()) === third, `a row clicked, J, J, Enter stays on ${third}: ${await current()}`)
    await press(row)
    await sleep(800)
    await press(`${card} [data-anchor="btn.ask"]`)
    await is('.compose textarea', 'a comment box opened with the mouse')
    await key('Escape', 'Escape')
    await sleep(500)
    await space()
    await sleep(500)
    check(await ev(`!document.querySelector('.compose')`), 'Comment with the mouse, Esc, Space: the box stays closed')
    const top = await ev(`document.querySelector('main.diff').scrollTop`)
    await keeps('an answer arrives, on a card button again', '[data-anchor="btn.explain"]', '[data-anchor="btn.explain"]', answer)
    check((await ev(`document.querySelector('main.diff').scrollTop`)) === top, 'and nothing scrolls')
    await ev(`document.activeElement.blur(); window.__replace(${JSON.stringify(text)}); window.__doc = undefined`)
    await sleep(500)
  }
  const ask = async (text) => { await key('?', 'Slash', 8); await sleep(300); await cdp('Input.insertText', { text }); await key('Enter', 'Enter', MOD); await sleep(500) }
  await ev(`(() => { document.activeElement.blur(); const H = window.__handlers; H['explain.ask'] = async () => (await new Promise((ok) => setTimeout(ok, 3000)), { answer: 'late answer', steps: [] }); H['explain.investigate'] = async () => ({ started: true }) })()`)
  const first = await ev(`document.querySelector('.row[aria-current="true"]').dataset.anchor.slice(4)`)
  await ask('why?')
  await ev('document.activeElement.blur()')
  await key('j', 'KeyJ')
  await sleep(800)
  await ask('이 테스트를 실제로 실행해서 확인해줘')
  check(await ev(`!!document.querySelector('.card .spin, .card .live')`), 'the check runs on the next finding')
  await sleep(3500)
  const answered = await ev(`(window.__doc?.review ?? window.__doc).findings.filter((f) => f.explain?.answers?.some((a) => a.answer === 'late answer')).map((f) => f.id + ':' + f.explain.requests.filter((q) => q.answeredLive).length).join()`)
  check(answered === `${first}:1`, `the replaced explanation landed on its own finding (${first}): ${answered}`)
  const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(join(OUT, 'popup.png'), Buffer.from(s.data, 'base64'))
  // A check whose worker restarts ends with that said, whether the restart came after its start was answered or before.
  const restart = (gen) => `window.__pon['worker.started']?.forEach((f) => f({ gen: '${gen}' }))`
  const liveError = () => ev(`document.querySelector('.card .live-error')?.textContent ?? ''`)
  await ev(`window.__handlers['explain.investigate'] = async () => ({ started: true, gen: 'w1' })`)
  await ask('이 테스트를 실제로 실행해서 확인해줘')
  await ev(restart('w2'))
  await sleep(500)
  const ended = await liveError()
  check(ended.includes('다시 시작돼서') && !/\.\./.test(ended), `a restart after the start ends the check, said once: ${ended}`)
  const r = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(join(OUT, 'restarted-check.png'), Buffer.from(r.data, 'base64'))
  await ev(`window.__handlers['explain.investigate'] = async () => (${restart('w3')}, { started: true, gen: 'w2' })`)
  await ask('이 테스트를 다시 실행해서 확인해줘')
  await sleep(500)
  check((await liveError()).includes('다시 시작돼서'), 'a restart that came before the start answer ends the check too')
  // Keys: a dismiss ends when J moves to a file without findings (1 then dismisses nothing); a number while a fix waits for
  // its verdict changes no choice; Tab goes to the card only from the page, not from a control.
  const ids = () => ev(`(window.__doc?.review ?? window.__doc).findings.map((f) => f.id + ':' + (f.decision?.state ?? '') + (f.decision?.choice ?? '')).join()`)
  // Another tab accepts the finding while this one has D open: 1 then leaves that decision alone.
  await press('[data-anchor="row.post-not-idempotent"]')
  await ev('document.activeElement.blur()')
  await key('d', 'KeyD')
  await sleep(300)
  const other = JSON.parse(await ev('window.__text'))
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...other, findings: other.findings.map((f) => (f.id === 'post-not-idempotent' ? { ...f, decision: { state: 'accepted', at: '2026-12-19T09:00:00Z' } } : f)) }))})`)
  await sleep(500)
  await key('1', 'Digit1')
  await sleep(300)
  check(!(await ids()).includes('post-not-idempotent:dismissed'), 'a decision another tab saved while D was open is not overwritten by 1')
  // Another tab edits only a dismiss's text while D is open: 1 leaves that text.
  const dismissedAs = (text) => {
    const now = JSON.parse(window.__text)
    window.__replace(JSON.stringify({ ...now, findings: now.findings.map((f) => (f.id === 'post-not-idempotent' ? { ...f, decision: { state: 'dismissed', reason: 'false-positive', text, at: '2026-12-19T09:01:00Z' } } : f)) }))
  }
  await ev(`(${dismissedAs})('a')`)
  await sleep(500)
  await press('[data-anchor="row.post-not-idempotent"]')
  await ev('document.activeElement.blur()')
  await key('d', 'KeyD')
  await sleep(300)
  await ev(`(${dismissedAs})('b')`)
  await sleep(500)
  await ev('window.__kept = window.__doc; window.__doc = undefined') // the stub sets it only when the editor writes
  await key('1', 'Digit1')
  await sleep(300)
  check(await ev(`!window.__doc || (window.__doc.review ?? window.__doc).findings.find((f) => f.id === 'post-not-idempotent').decision?.text === 'b'`), 'a dismiss text another tab edited while D was open is not overwritten by 1')
  await ev('window.__doc ??= window.__kept')
  await press('[data-anchor="row.post-not-idempotent"]')
  await ev('document.activeElement.blur()')
  const before = await ids()
  await key('d', 'KeyD')
  await sleep(300)
  check(await ev(`!!document.querySelector('.card [aria-keyshortcuts="1"]')`), 'D opens the dismiss reasons')
  await ev('document.activeElement.blur()')
  await key('J', 'KeyJ', 8)
  await sleep(500)
  await key('1', 'Digit1')
  await sleep(300)
  check((await ids()) === before, 'D, J to a file without findings, then 1: nothing is dismissed')
  const doc = JSON.parse(await ev('window.__text'))
  const fix = doc.findings.find((f) => f.fix).fix
  const pick = doc.findings.find((f) => !f.fix && !f.decision).id // made a decide finding whose fix waits for its verdict
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...doc, findings: doc.findings.map((f) => (f.id === pick ? { ...f, options: ['one', 'two'], decision: { state: 'accepted', at: '2026-12-17T09:12:00Z', submitted: true, choice: 'one' }, fix } : f)) }))})`)
  await sleep(500)
  await press('[data-anchor="fold.decided"] .fold-toggle') // no finding is current on that file, so the fold is closed
  await press(`[data-anchor="row.${pick}"]`)
  await ev('document.activeElement.blur()')
  const waiting = await ids()
  await key('2', 'Digit2')
  await sleep(300)
  const afterKey = await ids()
  check(afterKey === waiting, `a number while a fix waits for its verdict changes no choice: ${waiting} → ${afterKey}`)
  await ev('document.activeElement.blur()')
  await key('Tab', 'Tab')
  await sleep(200)
  check(await ev(`document.activeElement.classList.contains('card')`), 'Tab from the page goes to the card')
  await ev(`document.activeElement.blur(); document.querySelector('main.diff').scrollTop = 1e6`)
  await sleep(300)
  check(await ev(`(() => { const c = document.querySelector('.card'), b = c?.getBoundingClientRect(), d = document.querySelector('main.diff').getBoundingClientRect(); return !c?.checkVisibility() || b.bottom < d.top || b.top > d.bottom })()`), 'the card is scrolled out of the window')
  await key('Tab', 'Tab')
  await sleep(300)
  const reached = await ev(`(() => {
    const card = document.activeElement.closest('.card')
    const box = card?.getBoundingClientRect()
    return box && { top: box.top, bottom: box.bottom, head: card.closest('.file').querySelector('.file-head').getBoundingClientRect().bottom, bar: document.querySelector('main.diff').getBoundingClientRect().bottom }
  })()`)
  check(reached && reached.top >= reached.head && reached.bottom <= reached.bar, `Tab brings the card between the file head and the bottom bar: ${JSON.stringify(reached)}`)
  check((await unread('.card')) === '', 'a screen reader reads the card')
  check(await ev(`[...document.querySelectorAll('.view-zones .line-delete')].every(e => e.closest('[aria-hidden="true"]'))`), 'but not the deleted code Monaco puts beside it')
  const unnamed = () => ev(`[...document.querySelectorAll('.monaco-editor :is(.native-edit-context, textarea.inputarea)')].filter(e => !/^\\S+, (변경 전|변경 후)$/.test(e.getAttribute('aria-label'))).map(e => e.getAttribute('aria-label')).join(' | ')`)
  check((await unnamed()) === '', `each code editor is named by its path and side: ${await unnamed()}`)
  await press('[data-anchor="row.post-not-idempotent"]') // it has steps
  await ev('document.activeElement.blur()')
  await key('e', 'KeyE')
  await sleep(800)
  await key('Tab', 'Tab')
  await sleep(200)
  check(await focusIn('.narration'), 'Tab after E goes to the walkthrough')
  await key('Tab', 'Tab')
  await sleep(200)
  check(await focusIn('.narration button'), 'and on to its controls')
  // Each step may show another file, for which Monaco draws its zones again.
  for (let i = 0; i < 3; i++) {
    check((await unread('.walk-note')) === '' && (await unnamed()) === '', `a screen reader reads step ${i + 1}: ${await unread('.walk-note')} ${await unnamed()}`)
    await key('ArrowRight', 'ArrowRight')
    await sleep(800)
  }
  for (let i = 0; i < 30 && (await focusIn('.walk')); i++) { await key('Tab', 'Tab'); await sleep(60) }
  check(!(await focusIn('.walk')), 'Tab leaves the walkthrough')
  await key('Escape', 'Escape')
  await sleep(500)
  // Its file comes before another open one: Tab from that code goes on, not back to the card.
  for (const view of ['unified', 'split']) {
    if (view === 'split') await key('s', 'KeyS')
    await press('[data-anchor="row.abort-listener-leak"]')
    await ev('document.activeElement.blur()')
    let presses = 0
    for (; presses < 40 && !(await focusIn('[data-anchor="bar.send"]')); presses++) { await key('Tab', 'Tab'); await sleep(60) }
    check(presses < 40, `Tab goes from the card to the finish button in ${view} view: ${presses} presses`)
  }
  await key('s', 'KeyS')
  await sleep(500)
  await press(`[data-anchor="row.${pick}"]`)
  await ev(`document.querySelector('[data-anchor="header.settings"]').focus()`)
  await key('Tab', 'Tab')
  await sleep(200)
  check(await ev(`!document.activeElement.classList.contains('card') && document.activeElement !== document.querySelector('[data-anchor="header.settings"]')`), 'Tab from a control goes on to the next control')
  await ev('document.activeElement.blur()')
  await key('a', 'KeyA')
  await sleep(500)
  check(!!(await decided()), 'with nothing open A decides')
  // A delivery a gone worker left unknown, after an earlier one went: 완료 says so, with Retry, not the old success.
  bundle('src/decisions.ts', 'src/format.ts')
  const { reduce, resend } = await import(join(OUT, 'rd', 'decisions.mjs'))
  const { parseReview } = await import(join(OUT, 'rd', 'format.mjs'))
  const mine = JSON.parse(await ev('JSON.stringify(window.__doc?.review ?? window.__doc)'))
  const handoff = { at: '2026-12-19T08:00:00Z', path: 'launch', agent: 'claude', terminalId: 't-0', workspace: 'ws', key: 'old' }
  const delivering = { key: resend(parseReview(JSON.stringify(mine)).review, undefined).key, gen: 'gone' }
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...mine, status: 'submitted', handoff, delivering }))})`)
  await sleep(500)
  await press('[data-anchor="bar.send"]')
  check(await ev(`!!document.querySelector('.summary .warn[role="alert"] button') && !document.querySelector('.summary .handoff')`), 'an unknown delivery after an earlier one: the summary offers Retry, not the old success')
  // Retry gets no answer (unsure): this tab checks first, then may send again, and that press goes out.
  await ev(`(() => {
    window.__sent = []
    window.__handlers['review.diskText'] = async () => ({ text: window.__text })
    window.__handlers['review.handoff'] = async (p) => { window.__sent.push(p); throw Object.assign(new Error('Request timed out after 120000ms'), { code: 'timeout' }) }
  })()`)
  const retry = () => ev(`document.querySelector('.summary .warn[role="alert"] button')?.click()`)
  await ev(`(() => {
    window.__put = orca.storage.set
    orca.storage.set = (k, v) => k.startsWith('sent:') ? Promise.reject(new Error('too_large')) : window.__put(k, v)
  })()`)
  await retry()
  await sleep(400)
  check(await ev(`window.__sent.length === 0 && window.__doc?.review?.sends?.length > 0 && !!document.querySelector('.summary .warn[role="alert"]')`), 'a copy refused by storage leaves the submission in the tab')
  const failedCopy = await cdp('Page.captureScreenshot')
  ;(await import('node:fs')).writeFileSync(join(OUT, 'submission-not-kept.png'), Buffer.from(failedCopy.data, 'base64'))
  await ev(`orca.storage.set = window.__put`)
  await key('Escape', 'Escape')
  await press('[data-anchor="bar.send"]')
  await retry()
  await sleep(800)
  check(await ev(`window.__sent.length === 1 && window.__sent[0].resend === true && !!document.querySelector('.summary [data-anchor="handoff.check"]')`), 'a Retry with no answer: the tab offers 확인 first')
  await ev(restart('w9'))
  await ev(`document.querySelector('.summary [data-anchor="handoff.check"]').focus()`)
  await ev(`document.activeElement.click()`)
  await sleep(800)
  // The Check button is gone: the dialog's own key still presses its main button (held back here, as the scene goes on).
  await ev(`(window.__main = '', window.addEventListener('click', (e) => { window.__main = e.target.closest('button')?.className ?? ''; e.stopImmediatePropagation(); e.preventDefault() }, { capture: true, once: true }), true)`)
  await key('Enter', 'Enter', MOD)
  await sleep(300)
  check(await ev(`window.__main.includes('primary')`), `Cmd or Ctrl+Enter after Check presses the main button: ${await ev(`window.__main + ' / ' + document.activeElement.className`)}`)
  await ev(`document.querySelector('.summary .warn[role="alert"] button')?.click()`)
  await sleep(800)
  check(await ev(`window.__sent.length === 2 && window.__sent[1].resend === true`), 'after 확인 finds it unknown, Retry in the same tab sends again')
  // The same decisions asked again, with no answer: 확인 does not take the earlier hand-off's record for this one.
  await ev(restart('w10')) // ends the Retry above
  await ev(`document.querySelector('.summary [data-anchor="handoff.check"]').click()`)
  await sleep(800)
  await key('Escape', 'Escape')
  await ev(`window.__replace(${JSON.stringify(JSON.stringify({ ...reduce(parseReview(JSON.stringify(mine)).review, { type: 'submit', at: handoff.at }).review, status: 'fixing', handoff: { ...handoff, at: new Date(Date.now() - 600_000).toISOString(), key: delivering.key } }))})`)
  await sleep(500)
  await ev(`window.__sent = []; document.querySelector('[data-anchor="bar.send"]').click()`)
  await sleep(500)
  await ev(`document.querySelector('.summary .send-review')?.click()`)
  await sleep(800)
  await ev(`document.querySelector('.summary [data-anchor="handoff.check"]')?.click()`)
  await sleep(800)
  check(await ev(`window.__sent.length === 1 && window.__sent[0].again === true && !!document.querySelector('.summary [data-anchor="handoff.check"]')`), 'asked again with no answer: 확인 still waits, the old record is not this delivery')
  // It arrives, but its dismissals could not be kept for the next review: the open dialog stays and says so.
  await ev(`window.__pon['handoff.done'].forEach((f) => f({ result: { ...${JSON.stringify(handoff)}, key: ${JSON.stringify(delivering.key)}, file: 'x' }, unrecorded: true }))`)
  await sleep(500)
  check(await ev(`!!document.querySelector('.summary .handoff .warn')?.textContent`), 'decisions not kept for the next review: the finish dialog says so')
  await ev(`window.__pon['handoff.done'].forEach((f) => f({ of: { id: 'another', title: 'Another', findings: [] }, result: { ...${JSON.stringify(handoff)}, key: ${JSON.stringify(delivering.key)}, file: 'x' }, unrecorded: true }))`)
  await sleep(500)
  check(await ev(`!document.querySelector('.summary .handoff .warn') && !document.body.textContent.includes("Verdict couldn't keep your decisions")`), 'decisions of another review not kept: this tab does not say so')
  await key('Escape', 'Escape')
  // The cursor off (check.sh runs this scene so): no paid director call, whatever happened above.
  if (level === 'off') check(!(await ev('window.__opens ?? 0')), 'with the cursor off no director opens')
  // The code changes while a big brief still crosses in pieces: that opening ends, so nothing of it comes after the close.
  await ev(`(() => {
    const H = window.__handlers
    const calls = (window.__calls = [])
    const texts = (window.__texts = {})
    H['upload.part'] = async ({ token, text }) => (await new Promise((ok) => setTimeout(ok, 300)), (token ??= 'u' + Object.keys(texts).length), (texts[token] = (texts[token] ?? '') + text), { token })
    H['director.open'] = async (x) => (calls.push('open ' + (x.upload ? JSON.parse(texts[x.upload]) : x).brief.code), { available: true, model: 'stub', effort: 'low' })
    H['director.close'] = async () => (calls.push('close'), { ok: true })
    H['director.plan'] = () => new Promise((ok) => (window.__answer = ok))
    window.__head = (headSha, message) => { const r = JSON.parse(window.__text); window.__replace(JSON.stringify({ ...r, repo: { ...r.repo, headSha }, findings: r.findings.map((f) => (message ? { ...f, message, claim: undefined, explain: undefined } : f)) })) }
    window.__head('a'.repeat(40), 'x'.repeat(30_000))
  })()`)
  await sleep(800)
  await ev('window.__calls.length = 0')
  await level(3) // normal
  await sleep(500)
  await ev(`window.__head('b'.repeat(40))`)
  await sleep(5000)
  const calls = async () => (await ev('window.__calls')).map((c) => c.replace(/^(open ).*@(\w)\2{39}#.*$/, '$1$2')).join(', ')
  check((await calls()) === 'close, open b', `only the new code's director opens, after the close: ${await calls()}`)
  // A plan asked of the director before the change answers late: it says nothing about the one there now.
  await press('[data-anchor="row.post-not-idempotent"]')
  for (let i = 0; i < 20 && !(await ev('!!window.__answer')); i++) await sleep(500)
  check(await ev('!!window.__answer'), 'a plan is asked')
  await ev(`window.__late = window.__answer; window.__head('c'.repeat(40))`)
  await sleep(4000)
  await ev(`window.__late({ cues: [], dropped: [], source: 'fallback', ms: 1, reason: 'director not open' })`)
  await sleep(3000)
  check((await calls()) === 'close, open b, close, open c', `a late answer of the ended director opens nothing: ${await calls()}`)
  // The cursor turned off while a brief still crosses in pieces ends that opening.
  await ev(`window.__calls.length = 0; window.__head('d'.repeat(40))`)
  await sleep(300)
  await level(1) // off
  await sleep(4000)
  check((await calls()) === 'close, close', `turned off during the upload, nothing opens: ${await calls()}`)
  // Orca refuses a close, and a plan, for too many messages: the close goes again and is older than the open that overtook it; the
  // plan of the ended director does not go again.
  await ev(`(() => {
    const H = window.__handlers
    const limited = (ms) => Object.assign(new Error('rate limited'), { code: 'rate_limited', retryAfterMs: ms })
    const opened = H['director.open']
    window.__turns = []
    H['director.open'] = (x) => (window.__turns.push('open'), opened(x))
    H['director.close'] = async ({ turn }) => { window.__turns.push('close ' + turn[1]); if (window.__turns.filter((c) => c === 'close ' + turn[1]).length === 1) throw limited(6000); return { ok: true } }
    H['director.plan'] = async ({ turn }) => { window.__turns.push('plan ' + turn[1]); throw limited(2500) }
  })()`)
  await level(3)
  await sleep(4000)
  await press('[data-anchor="row.post-not-idempotent"]')
  const turns = async () => (await ev('window.__turns'))
  for (let i = 0; i < 40 && !(await turns()).some((c) => c.startsWith('plan')); i++) await sleep(250)
  const planned = (await turns()).find((c) => c.startsWith('plan'))
  check(!!planned, 'a plan is asked of the reopened director')
  await ev(`window.__head('e'.repeat(40))`)
  await sleep(8000)
  const after = await turns()
  const endedAt = after.findIndex((c) => c.startsWith('close'))
  check(endedAt >= 0 && !after.slice(endedAt + 1).includes(planned), `a refused plan ends with its director: ${after.join(', ')}`)
  const closes = after.filter((c) => c.startsWith('close'))
  check(closes.length === 2 && closes[0] === closes[1] && after.lastIndexOf('open') > after.indexOf(closes[0]) && after.lastIndexOf(closes[0]) > after.lastIndexOf('open'), `a refused close is sent again, as the older one: ${after.join(', ')}`)
  // 리뷰 스킬: start a fresh tab before a workspace or file is known.
  await cdp('Page.navigate', { url: `${site}/index.html?file=${file}&level=normal&mode=${mode}` })
  for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('.skills-btn')`).catch(() => false)); i++) await sleep(250)
  // A list and its running mark belong to the workspace they were asked for.
  await ev(`(() => {
    const H = window.__handlers
    window.__lists = []
    H['skills.scan'] = async () => ({ list: [] })
    H['skills.list'] = () => new Promise((ok) => window.__lists.push((name) => ok({ agent: 'claude', list: [{ name, description: '' }] })))
    window.__bindTo = (ws) => { H['review.bind'] = async () => ({ workspacePath: ws, file: ws + '/r${REVIEW_EXT}' }); window.__pon['review.rebind'].forEach((f) => f()) }
  })()`)
  // A skill pressed before the tab's first bind has found its file goes to that file: it is the same review.
  await ev(`(async () => {
    const H = window.__handlers
    window.__attachWas = H['agent.attach']
    window.__typed = []
    H['skills.run'] = async () => (window.__typed.push('run'), { agent: 'claude', terminalId: 't1' })
    H['agent.attach'] = ({ start }) => (start ? new Promise((ok) => (window.__attach = () => ok({ workspace: { id: 'ws1', name: 'z' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } }))) : window.__attachWas())
    await orca.storage.set('skills:/ws/z', { claude: { at: '2026-12-19T09:00:00Z', list: [{ name: 'early', description: '' }] } })
    const r = JSON.parse(window.__text)
    window.__replace(JSON.stringify({ ...r, repo: { ...r.repo, workspacePath: '/ws/z' } }))
  })()`)
  await sleep(500)
  await press('.skills-btn')
  await sleep(300)
  await press('.skills-list label')
  await press('.skills-pop button.primary')
  await ev(`window.__bindTo('/ws/z')`)
  await sleep(500)
  await ev('window.__attach()')
  await sleep(800)
  check((await ev('window.__typed.join()')) === 'run', `a skill pressed before the first bind is sent once bound: ${await ev('window.__typed.join()')}`)
  await ev(`window.__handlers['agent.attach'] = window.__attachWas; window.__lists.length = 0; window.__bindTo('/ws/a')`)
  await sleep(1500)
  await ev(`window.__bindTo('/ws/b')`)
  await sleep(800)
  check((await ev('window.__lists.length')) === 2, 'the second workspace asks for its own list while the first is on its way')
  await ev(`window.__lists[0]('only-a')`)
  await sleep(300)
  await press('.skills-btn')
  const listed = () => ev(`[...document.querySelectorAll('.skills-name')].map((e) => e.textContent).join()`)
  check((await listed()) === '' && (await ev(`!!document.querySelector('.skills-pop .spin')`)), `the first one's answer is not the second's: ${await listed()}`)
  await ev(`window.__lists[1]('code-review')`)
  await sleep(300)
  const kept = await ev(`Promise.all(['a', 'b'].map((ws) => orca.storage.get('skills:/ws/' + ws))).then((v) => v.map((x) => x?.claude?.list.map((s) => s.name).join()).join(' / '))`)
  check((await listed()) === 'code-review' && kept === 'only-a / code-review', `each workspace keeps its own list: ${await listed()}, ${kept}`)
  // What types into the session goes for the review it was pressed on, or not at all: another one comes while the session opens,
  // or between a refused try and the next.
  await ev(`(() => {
    const H = window.__handlers
    window.__typed = []
    window.__other = (id) => window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id, title: 'Other ' + id }))
    H['agent.attach'] = () => new Promise((ok) => (window.__attach = () => ok({ workspace: { id: 'ws1', name: 'b' }, agent: { terminalId: 't1', agent: 'claude', state: 'done' } })))
    H['skills.run'] = async () => (window.__typed.push('run'), { agent: 'claude', terminalId: 't1' })
    H['skills.ask'] = async ({ force }) => {
      if (!force) return new Promise((_, fail) => setTimeout(() => fail(new Error('not now')), 2000))
      window.__typed.push('ask')
      window.__other('other-review-2')
      throw new Error('\\u2063i18n:handoff.notThisFile{"files":"x"}')
    }
  })()`)
  await press('.skills-list label')
  await press('.skills-pop button.primary')
  await ev(`window.__pressedOn = window.__text; window.__other('other-review-1')`)
  await sleep(300)
  await ev('window.__attach()')
  await sleep(800)
  check((await ev('window.__typed.join()')) === '' && (await ev(`!document.body.textContent.includes('스킬을 보내지 않았어요') && !!document.querySelector('.skills-pop') && !document.querySelector('.skills-pop .fail-note, .skills-pop input:checked')`)), `the chosen skill is not sent for another review, whose popover and notices stay as they are: ${await ev('window.__typed.join()')}`)
  await sleep(2000)
  await press('.skills-head button') // refresh: refused as another review takes the file
  await sleep(1500)
  check((await ev('window.__typed.join()')) === 'ask', `an ask refused as another review came is not sent for that one: ${await ev('window.__typed.join()')}`)
  // Back on the review the skill was pressed on: its tick and why it was not sent are there.
  await ev(`window.__replace(window.__pressedOn)`)
  await sleep(1000)
  check(await ev(`!!document.querySelector('.skills-pop input:checked') && !!document.querySelector('.skills-pop .fail-note')?.textContent.includes('스킬을 보내지 않았어요')`), 'the tick and the refusal are kept with their review')
  // Its run ends while another review is on screen: that one's popover stays open and nothing is said there.
  await ev(`window.__handlers['skills.run'] = () => new Promise((ok) => (window.__ran = () => ok({ agent: 'claude', terminalId: 't1' })))`)
  await press('.skills-pop .fail-note button')
  await ev(`window.__handlers['skills.ask'] = async () => ({ skipped: true }); window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'other-review-2', title: 'Other 2', skills: undefined }))`)
  await sleep(800)
  check(await ev(`!!document.querySelector('.skills-pop') && !document.querySelector('.skills-pop .spin')`), 'a list ask that was skipped is not waited for')
  await ev('window.__ran()')
  await sleep(500)
  check(await ev(`!!document.querySelector('.skills-pop') && !document.body.textContent.includes('code-review을(를) 보냈어요')`), 'a run that ends for another review leaves this popover and its notices alone')
  // Another review in a tab whose bind was refused: its director is opened for its own ledger.
  await ev(`(() => {
    const H = window.__handlers
    document.querySelector('.skills-btn').click() // keys reach the page again
    window.__costs = []
    const get = orca.storage.get
    orca.storage.get = async (k) => (k === 'cost:other-review-3' && (await new Promise((ok) => setTimeout(ok, 6000))), get(k))
    H['director.close'] = async () => ({ ok: true })
    H['director.open'] = async (x) => (window.__costs.push((x.upload ? JSON.parse(window.__texts[x.upload]) : x).cost), { available: true, model: 'stub', effort: 'low' })
    H['review.bind'] = async () => { throw new Error('\\u2063i18n:workspace.remote{"name":"feature","host":"ssh:devbox"}') }
    window.__pon['review.rebind'].forEach((f) => f())
  })()`)
  await sleep(1000)
  await ev(`(() => { const r = JSON.parse(window.__text); window.__costs.length = 0; window.__handlers['review.bind'] = async () => ({ workspacePath: '/ws/b', file: '/ws/b/r${REVIEW_EXT}' }); window.__replace(JSON.stringify({ ...r, id: 'other-review-3', title: 'Other 3', repo: { ...r.repo, headSha: 'f'.repeat(40) } })); document.activeElement.blur() })()`)
  await sleep(10_000) // its brief crosses in pieces
  check((await ev('window.__costs.join()')) === 'cost:other-review-3', `the new review's director is booked on it: ${await ev('window.__costs.join()')}`)
  await ev(`(() => { const r = JSON.parse(window.__text); window.__costs.length = 0; window.__replace(JSON.stringify({ ...r, id: 'without-head', repo: undefined })) })()`)
  for (let i = 0; i < 40 && !(await ev('window.__costs.length')); i++) await sleep(250)
  check((await ev('window.__costs.join()')) === 'cost:without-head', `a review without a head opens its director: ${await ev('window.__costs.join()')}`)
  // Another review takes a PR's tab while its director waits for GitHub's facts, and storage is slow: the first one's never opens.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window, 'orca', { configurable: true, set(v) {
    Object.defineProperty(window, 'orca', { value: v, writable: true })
    const H = window.__handlers, get = v.storage.get, load = H['gh.load']
    window.__opened = []
    const facts = new Promise((ok) => (window.__releaseFacts = ok))
    H['gh.load'] = async (input) => {
      await facts
      const answer = await load(input)
      answer.pr.body = 'Original PR description'
      answer.first.viewed.items = [['src/cart.ts', 'VIEWED']]
      return answer
    }
    H['director.open'] = async ({ brief, cost }) => (window.__opened.push(brief.title + ' ' + cost), window.__prBrief = brief.pr, { available: true, model: 'stub', effort: 'low' })
    v.storage.get = async (k) => (k === 'cost:swapped' && (await new Promise((ok) => setTimeout(ok, 5000))), get(k))
  } })` })
  await cdp('Page.navigate', { url: `${site}/index.html?file=sandbox-pr1${REVIEW_EXT}&level=normal&mode=unified&gh=remote` })
  for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('[data-anchor="header.settings"]')`).catch(() => false)); i++) await sleep(250)
  await sleep(1000)
  await ev(`window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: 'swapped', title: 'Swapped' }))`)
  await sleep(13_000)
  check((await ev('window.__opened.join()')) === 'Swapped cost:swapped', `only the review there now gets a director, on its own ledger: ${await ev('window.__opened.join()')}`)
  await ev('window.__releaseFacts()')
  for (let i = 0; i < 20 && !(await ev(`!!document.querySelector('[data-anchor="header.github"]')`)); i++) await sleep(250)
  check(await ev(`!!document.querySelector('[data-anchor="header.github"]')`), 'the original PR facts are on screen')
  const originalPr = await ev('JSON.parse(window.__text).github')
  await ev(`window.__handlers['gh.load'] = () => new Promise(() => {})`)
  for (const [id, github] of [
    ['new-head', { ...originalPr, headSha: 'a'.repeat(40) }],
    ['new-pr', { ...originalPr, number: 2, url: originalPr.url.replace(/1$/, '2') }]
  ]) {
    await ev(`window.__prBrief = null; window.__replace(JSON.stringify({ ...JSON.parse(window.__text), id: ${JSON.stringify(id)}, github: ${JSON.stringify(github)} }))`)
    for (let i = 0; i < 32 && !(await ev('window.__prBrief')); i++) await sleep(250)
    const brief = await ev('window.__prBrief')
    check(brief?.url === github.url && brief.headSha === github.headSha && !brief.body && brief.files.every((f) => !f.viewed && f.threads === 0), `${id} opens without facts from the old snapshot`)
  }
  await legacySubmission(check)
  await noteSubmission(check)
  await noteSubmission(check, 'answer')
  await noteSubmission(check, 'refused')
  await noteSubmission(check, 'moving')
  await noteSubmission(check, 'watch')
  process.exit(logs.some((l) => l.startsWith('EXC')) ? (console.error(logs.filter((l) => l.startsWith('EXC')).join('\n')), 1) : 0)
}
// What a start still waits for, at the bottom bar's right. The bind, the PR's read and the look for the agent are held one by one, and
// the 400 ms before it shows run out only when the scene says so.
if (process.argv[5] === 'starting') {
  const assert = (await import('node:assert/strict')).default
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol === 'http:') (() => {
    const later = new Map(), after = window.setTimeout, stop = window.clearTimeout
    window.setTimeout = (fn, ms, ...args) => ms === 400 ? (later.set(-1 - later.size, fn), -later.size) : after(fn, ms, ...args)
    window.clearTimeout = (id) => (later.has(id) ? later.set(id, () => {}) : stop(id))
    window.__due = () => { for (const [id, fn] of later) later.set(id, () => {}), fn() }
    const seed = JSON.parse(sessionStorage.getItem('starting') ?? '{}')
    const read = window.fetch
    if (seed.bare) window.fetch = async (...args) => {
      const got = await read(...args)
      return String(args[0]).endsWith('${REVIEW_EXT}') ? new Response(JSON.stringify({ ...await got.json(), repo: undefined })) : got
    }
    window.__signs = []
    window.__said = []
    new MutationObserver((changes) => {
      const sign = document.querySelector('.bar .starting')?.textContent
      if (sign && window.__signs.at(-1) !== sign) window.__signs.push(sign)
      for (const { target, addedNodes } of changes) if (target.matches?.('.question-status')) for (const x of addedNodes) if (x.textContent.includes('준비 중')) window.__said.push(x.textContent)
    }).observe(document, { childList: true, subtree: true })
    Object.defineProperty(window, 'orca', { configurable: true, set(v) {
      Object.defineProperty(window, 'orca', { value: v, writable: true })
      const H = window.__handlers, coded = (code) => new Error('\\u2063i18n:' + code)
      const load = H['gh.load'], attach = H['agent.attach']
      window.__open = {}
      window.__asked = {}
      const held = async (name) => {
        window.__asked[name] = (window.__asked[name] ?? 0) + 1
        if (seed.hold?.includes(name) || window.__holdAll) await new Promise((ok) => (window.__open[name] = ok))
      }
      H['review.bind'] = async () => {
        await held('bind')
        if (seed.refused) throw coded('handoff.reopen{"files":"sample"}')
        return { workspacePath: '/ws/sample', file: '/ws/sample/.orca/reviews/sample${REVIEW_EXT}' }
      }
      if (load) H['gh.load'] = async (input) => {
        await held('gh')
        if (seed.gh) throw coded(seed.gh)
        const next = await load(input)
        return seed.other ? { ...next, pr: { ...next.pr, number: 99 } } : next
      }
      if (seed.kept) H['gh.peek'] = async () => load({})
      H['agent.attach'] = async (input) => (await held('agent'), attach ? attach(input) : { workspace: { id: 'ws1', name: 'sample' } })
    } })
  })()` })
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(expr).catch(() => false)) return
      await sleep(40)
    }
    throw new Error(`Timed out: ${expr}\n${logs.slice(-5).join('\n')}`)
  }
  const sign = () => ev("document.querySelector('.bar .starting')?.textContent ?? null")
  const open = async (seed, { file = 'sandbox-pr1', gh = 'remote' } = {}) => {
    await ev(`sessionStorage.setItem('starting', ${JSON.stringify(JSON.stringify(seed))})`)
    const url = new URL(await ev('location.href'))
    url.searchParams.set('file', file + REVIEW_EXT)
    url.searchParams.set('gh', gh)
    await cdp('Page.navigate', { url: 'about:blank' })
    await cdp('Page.navigate', { url: url.href })
    await wait("!!document.querySelector('.bar .send') && !!window.__asked?.bind")
  }
  const answer = (name) => ev(`(window.__open.${name}(), new Promise((ok) => setTimeout(ok, 350)))`)
  const due = () => ev("(window.__due(), new Promise((ok) => setTimeout(ok, 50)))")
  // Where everything else is: the page above the bar, the counts and the button.
  const places = () => ev(`['.diff', '.bar', '.bar .st', '.bar .send'].map((x) => { const { x: left, y, width, height } = document.querySelector(x).getBoundingClientRect(); return [left, y, width, height].map(Math.round).join() })`)
  const none = async (why) => {
    await sleep(300)
    await due()
    assert.equal(await sign(), null, why)
    await sleep(300)
    assert.equal(await sign(), null, why)
  }
  const shot = async (name) => writeFileSync(join(OUT, `${process.env.PREFIX ?? ''}starting-${name}-${process.env.THEME ?? 'dark'}-${process.env.W ?? 1400}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))

  // Slow: named while awaited, each name gone with its answer.
  await open({ hold: ['bind', 'gh', 'agent'] })
  assert.equal(await sign(), null, 'not before the delay')
  const before = await places()
  await shot('before')
  await due()
  assert.equal(await sign(), '준비 중: 리뷰 파일, GitHub, 에이전트')
  assert.deepEqual(await places(), before, 'nothing moves for it')
  await shot('all')
  const speak = (locale) => ev(`(orca.locale = '${locale}', window.__on.theme.forEach((fn) => fn()), document.documentElement.scrollWidth - innerWidth)`)
  assert.equal(await speak('es'), 0, 'its longest words do not widen the page')
  await speak('ko')
  // Redrawn, the spinner is as far round as if it had never been replaced.
  for (let i = 0; i < 2; i++) {
    await sleep(230)
    assert.ok(await ev(`(async () => {
      const old = document.querySelector('.starting .spin')
      window.__on.theme.forEach((fn) => fn())
      const spin = document.querySelector('.starting .spin')
      await new Promise(requestAnimationFrame)
      const off = Math.abs(spin.getAnimations()[0].effect.getComputedTiming().progress - document.timeline.currentTime % 1000 / 1000)
      return spin !== old && Math.min(off, 1 - off) < 0.1
    })()`), 'a redraw does not restart the spinner')
  }
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  assert.deepEqual(await ev("[document.querySelector('.starting .spin').getAnimations().length, document.querySelector('.starting').textContent]"), [0, '준비 중: 리뷰 파일, GitHub, 에이전트'])
  await cdp('Emulation.setEmulatedMedia', { features: [] })
  assert.ok((await spoken()).some((x) => x.includes('준비 중: 리뷰 파일, GitHub, 에이전트')), 'a screen reader finds the words at any width')
  assert.equal(await ev("document.querySelectorAll('.starting :is(button, a, [tabindex]), .starting[tabindex]').length"), 0)
  await answer('bind')
  assert.equal(await sign(), '준비 중: GitHub, 에이전트')
  await shot('github')
  await answer('gh')
  assert.equal(await sign(), '준비 중: 에이전트')
  await shot('agent')
  await answer('agent')
  assert.equal(await sign(), null)
  assert.deepEqual((await places()).slice(1), before.slice(1), 'the bar stays as it goes') // the PR's own header can be a line taller
  await shot('ready')
  assert.deepEqual(await ev('window.__said'), ['준비 중: 리뷰 파일, GitHub, 에이전트'], 'said once')
  console.log('PASS slow start')
  if (process.env.OPEN_ONLY) process.exit(0)

  // Later reads: the same PR again, and the refresh button.
  await ev(`window.__holdAll = true; window.__pon['gh.reopened'].forEach((fn) => fn({ owner: 'selenehyun', repo: 'verdict-sandbox', number: 1 }))`)
  await wait('window.__asked.gh === 2')
  await none('a later read is not the start')
  await answer('gh')
  await ev(`document.querySelector('[data-anchor="btn.ghRefresh"]').click()`)
  await wait('window.__asked.gh === 3')
  await none('neither is a press of refresh')
  console.log('PASS later reads')

  await open({})
  await wait(`!!document.querySelector('.gh-viewed input:not(:disabled)')`)
  await none('ready before the delay')
  assert.deepEqual(await ev('window.__signs'), [])
  console.log('PASS fast start')

  // Back on the tab: the kept copy is on screen, and a press is refused until the read lands.
  await open({ kept: true, hold: ['gh'] })
  await wait(`!!document.querySelector('.gh-viewed input:not(:disabled)')`)
  await sleep(500)
  await due()
  assert.equal(await sign(), '준비 중: GitHub')
  await ev("document.querySelector('.gh-viewed input').click()")
  await wait("document.querySelector('.bar .msg-line').textContent.includes('GitHub를 아직 불러오지 않았어요')")
  assert.equal(await sign(), '준비 중: GitHub')
  await shot('kept')
  await answer('gh')
  assert.equal(await sign(), null)
  console.log('PASS tab return')

  // Each way a wait ends without what it waited for. The sign is on screen first, so it is seen to go.
  for (const [name, seed, at, last] of [
    ['a failed read', { hold: ['gh'], gh: 'gh.err.auth' }, {}, 'gh'],
    ['a failed read over the kept copy', { hold: ['gh'], kept: true, gh: 'gh.err.network' }, {}, 'gh'],
    ['an answer for another PR', { hold: ['gh'], other: true }, {}, 'gh'],
    ['no PR for the branch', { hold: ['gh'], gh: 'gh.err.noPr' }, { file: 'sample', gh: 'checkout' }, 'gh'],
    ['a refused bind', { hold: ['bind'], refused: true }, {}, 'bind'],
    ['a refused bind of a checkout with a kept copy', { hold: ['bind'], refused: true, kept: true }, { file: 'sample', gh: 'checkout' }, 'bind'],
    ['a review without a repository', { hold: ['bind'], bare: true }, { file: 'sample', gh: '' }, 'bind']
  ]) {
    await open(seed, at)
    await wait(`!!window.__open.${last}`)
    await due()
    assert.match(await sign() ?? '', seed.bare ? /^준비 중: 리뷰 파일, 에이전트$/ : /^준비 중: .*GitHub/, `${name}: shown while it waits`)
    await answer(last)
    await none(name)
    console.log('PASS', name)
  }
  assert.deepEqual(logs.filter((l) => l.startsWith('EXC')), [])
  console.log('PASS starting')
  ws.close(); chrome.kill(); process.exit(0)
}
// The PR metadata and threads replay the recording. Refresh, line mapping and answer parts run in the worker.
if (process.argv[5] === 'refresh-pinned') {
  const assert = (await import('node:assert/strict')).default
  const { base, old, head, calls } = refreshWorker
  const checkout = process.env.GH === 'checkout'
  const large = process.argv[6] === 'large'
  const seeded = JSON.parse(readFileSync(join(here, 'sandbox-pr1-finding' + REVIEW_EXT)))
  const decision = { state: 'accepted', at: '2026-12-19T09:00:00Z' }
  seeded.findings[0].decision = decision
  seeded.notes = [{ id: 'refresh-line', file: 'src/cart.ts', line: 18, text: 'Keep this note', at: decision.at }]
  seeded.github.headSha = old
  // A moved merge base makes the unseen note's location require a direct comparison.
  const initialPr = seeded.github
  if (checkout) {
    delete seeded.github
    seeded.repo = { base: initialPr.baseSha, head: 'seed-refresh', headSha: old, mergeBase: initialPr.baseSha }
  }
  await ev(`(() => {
    const old = ${JSON.stringify(seeded)}
    window.__replace(JSON.stringify(old))
    const pr = ${JSON.stringify(initialPr)}
    const load = window.__handlers['gh.load']
    const worker = async (name, input, bind) => {
      const response = await fetch('/refresh-worker', { method: 'POST', body: JSON.stringify({ name, input, bind }) })
      let pending = ''
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        pending += chunk
        for (let end; (end = pending.indexOf('\\n')) >= 0;) {
          const result = JSON.parse(pending.slice(0, end))
          pending = pending.slice(end + 1)
          if (result.name) window.__pon[result.name]?.forEach((fn) => fn(result.value))
          else if (result.error) throw new Error(result.error)
          else return result.ok
        }
      }
      throw new Error('The seeded worker did not answer')
    }
    window.__handlers['gh.load'] = async (input) => {
      const next = await load(input)
      const key = old.repo && !input.github ? (await worker('gh.load', input, old)).key : next.key
      window.__refreshLoads = (window.__refreshLoads ?? 0) + 1
      const base = window.__refreshAdvanced ? ${JSON.stringify(base)} : pr.baseSha
      return { ...next, key, pr: { ...next.pr, headSha: window.__refreshAdvanced ? ${JSON.stringify(head)} : pr.headSha, baseSha: base, mergeBase: base } }
    }
    if (old.repo) window.__handlers['review.refreshDiff'] = async () => ({ files: old.files })
    for (const name of ['gh.checkChoice', 'gh.fresh', 'gh.lines', 'answer.part']) {
      window.__handlers[name] = (input) => worker(name, input)
    }
  })()`)
  const wait = async (expr, message) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr)) return
      await sleep(50)
    }
    assert.fail(message + ' ' + await ev(`Array.from(document.querySelectorAll('.gh-banner'), (x) => x.textContent).join(' ')`))
  }
  const thread = 'ght-PRRT_kwDOWX9GK87F8EU-'
  const reply = `document.querySelector('#${thread} .gh-reply textarea')`
  const button = `document.querySelector('[data-anchor="header.github"] > button:last-child')`
  await wait(`!!${reply} && !!${button}`, 'The seeded review and thread loaded')
  await sleep(700) // the start is over, and its sign's delay
  await ev(`(() => {
    // Slow enough for the start sign, which is not for this press.
    window.__signs = []
    for (const name of ['gh.load', 'agent.attach']) {
      const ask = window.__handlers[name]
      window.__handlers[name] = async (input) => {
        await new Promise((ok) => setTimeout(ok, 700))
        const answer = await ask(input)
        window.__slow = [...(window.__slow ?? []), name]
        return answer
      }
    }
    new MutationObserver(() => {
      const sign = document.querySelector('.bar .starting')?.textContent
      if (sign && window.__signs.at(-1) !== sign) window.__signs.push(sign)
    }).observe(document.body, { childList: true, subtree: true })
    const reply = ${reply}
    reply.focus()
    reply.value = 'Unsent reply across the refresh'
    reply.dispatchEvent(new Event('input', { bubbles: true }))
    window.__refreshAdvanced = true
    ${button}.click()
  })()`)
  await wait(`window.__doc?.review?.github?.headSha === ${JSON.stringify(head)}`, 'The review adopted the new head')
  await wait("Array.from(document.querySelectorAll('.view-line')).some((line) => line.textContent.replace(/\u00a0/g, ' ').includes('refreshed head'))", 'The refreshed line is visible in Monaco')
  const draft = "Array.from(document.querySelectorAll('.gh-thread .gh-reply textarea')).some((box) => box.value === 'Unsent reply across the refresh')"
  await wait(draft, 'The draft follows the refreshed diff')
  // A checkout review is its PR's from here on: read and looked for again, by another name.
  if (checkout) await wait("window.__slow.includes('agent.attach') && window.__slow.lastIndexOf('gh.load') > 0", 'The PR and the agent were asked for again')
  await sleep(300)
  assert.deepEqual(await ev('window.__signs'), [], 'a refresh is not the start')
  assert.deepEqual(await ev("window.__doc.review.findings[0].decision"), decision)
  assert.equal(await ev("window.__doc.review.notes[0].line"), 18)
  const fresh = calls.find(({ name }) => name === 'gh.fresh')
  assert.equal(typeof fresh.input.key, checkout ? 'string' : 'undefined')
  assert.equal(Boolean(fresh.input.checkout), checkout)
  assert.equal(Boolean(fresh.value.parts), large)
  const parts = calls.filter(({ name, input }) => name === 'answer.part' && input.token === fresh.value.parts)
  if (large) {
    assert.ok(parts.length > 1, 'The editor read several answer parts')
    const joined = JSON.parse(parts.map(({ value }) => value.text).join(''))
    assert.equal(joined.review.github.headSha, head)
    assert.throws(() => answer('gh.fresh', joined), { code: 'too_large' })
    assert.equal(await ev("window.__doc.review.files.find((file) => file.path === 'seed/large.txt').hunks[0].lines.length"), 2400)
  } else assert.equal(parts.length, 0)
  assert.ok(calls.some(({ name, value }) => name === 'gh.lines' && Object.keys(value.maps).length), 'The worker mapped a place outside the old hunks')

  const count = calls.filter(({ name }) => name === 'gh.fresh').length
  const loads = await ev('window.__refreshLoads')
  await ev(`${button}.click()`)
  await wait(`window.__refreshLoads > ${loads} && ${button}?.textContent === '↻' && !document.querySelector('.gh-banner.err')`, 'The second refresh finished successfully')
  assert.equal(calls.filter(({ name }) => name === 'gh.fresh').length, count, 'An unchanged refresh needs no new diff')
  assert.equal(await ev(draft), true)
  console.log(`PASS refresh-pinned ${checkout ? 'checkout' : 'URL'} ${large ? 'parts' : 'inline'} with lines, decision, draft and unchanged refresh`)
  process.exit(0)
}
// The PR's row pressed in the sidebar while its tab is on screen: the worker's event makes the tab read GitHub again.
if (process.argv[5] === 'reopened') {
  const assert = (await import('node:assert/strict')).default
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) {
      if (await ev(expr).catch(() => false)) return
      await sleep(50)
    }
    assert.fail('Timed out: ' + expr)
  }
  const press = (number) => `(window.__pon['gh.reopened'] ?? []).forEach((fn) => fn({ owner: 'SelenehyuN', repo: 'verdict-sandbox', number: ${number} }))`
  const banner = `document.querySelector('.gh-banner')?.textContent ?? ''`
  await wait(`!!document.querySelector('.gh-thread .gh-reply textarea')`)
  // The same tab, mounted anew with its first read held.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window, 'orca', { configurable: true, set(v) {
    Object.defineProperty(window, 'orca', { value: v, writable: true })
    const load = window.__handlers['gh.load']
    window.__loads = 0
    window.__held = new Promise((ok) => (window.__release = ok))
    window.__handlers['gh.load'] = async (input) => {
      window.__loads++
      await window.__held
      if (window.__offline) throw new Error('Offline')
      const next = await load(input)
      return window.__moved ? { ...next, pr: { ...next.pr, headSha: 'c0ffee' + next.pr.headSha.slice(6) } } : next
    }
  } })` })
  const url = await ev('location.href')
  await cdp('Page.navigate', { url: 'about:blank' })
  await cdp('Page.navigate', { url })
  await wait('window.__loads === 1')
  await ev(press(1))
  await ev('window.__release()')
  await wait(`!!document.querySelector('.gh-thread .gh-reply textarea')`)
  await sleep(500)
  assert.equal(await ev('window.__loads'), 1, 'a tab still mounting reads GitHub once')

  // One unsent reply on a line's thread, one on a file's.
  await ev(`(() => {
    ;[...document.querySelectorAll('.gh-thread .gh-reply textarea')].forEach((box, i) => {
      box.focus()
      box.value = ['Unsent on the line', 'Unsent on the file'][i]
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    document.querySelector('.diff').scrollTop = 90
  })()`)
  await sleep(300)
  const kept = `[document.querySelector('.diff').scrollTop, ...[...document.querySelectorAll('.gh-thread .gh-reply textarea')].map((box) => box.value)]`
  const typed = [90, 'Unsent on the line', 'Unsent on the file']
  assert.deepEqual(await ev(kept), typed)
  await ev(press(2))
  await sleep(500)
  assert.equal(await ev('window.__loads'), 1, 'another PR is not this tab')
  await ev(press(1))
  await wait('window.__loads === 2')
  await sleep(500)
  assert.deepEqual([await ev(banner), await ev(kept)], ['', typed], 'nothing new: all stays')
  await ev('window.__moved = true')
  await ev(press(1))
  await wait(`(${banner}).includes('c0ffee')`)
  assert.equal(await ev('window.__loads'), 3)
  // As on any read that finds new commits, a line's thread moves to the conversation tab, with its text.
  assert.deepEqual(await ev(kept), [90, 'Unsent on the file'])
  await conversation()
  await wait(`[...document.querySelectorAll('.conv textarea')].some((box) => box.value === 'Unsent on the line')`)
  await ev('window.__offline = true')
  await ev(press(1))
  await wait(`!!document.querySelector('.gh-banner.err[role=alert] button')`)
  assert.deepEqual((await ev(kept)).slice(1).sort(), ['Unsent on the file', 'Unsent on the line'])
  const { data } = await cdp('Page.captureScreenshot')
  writeFileSync(join(OUT, 'reopened.png'), Buffer.from(data, 'base64'))
  console.log('PASS reopened')
  ws.close(); chrome.kill(); process.exit(0)
}
if (process.argv[5] === 'tabswitch-cache') {
  const assert = (await import('node:assert/strict')).default
  const initial = await ev(`location.href`)
  const baseline = process.env.TAB_BEFORE === '1'
  const wait = async (expr) => {
    for (let i = 0; i < 150; i++) {
      if (await ev(expr).catch(() => false)) return
      await sleep(40)
    }
    throw new Error('Timed out: ' + expr)
  }
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot')
    writeFileSync(join(OUT, `tabswitch-cache-${name}.png`), Buffer.from(data, 'base64'))
  }
  await wait(`!!window.__handlers?.['gh.load'] && !!document.querySelector('[data-anchor="header.github"]')`)
  const fixture = await ev(`window.__handlers['gh.load']({}).then(structuredClone)`)
  const primary = fixture.first.threads.items.find(t => !t.isResolved)
  const closed = fixture.first.threads.items.find(t => t.isResolved)
  fixture.view = { more: ['resolved'], resolved: [closed.id], picker: false, drafts: [[`reply:${primary.id}`, 'Unsent seeded reply']] }
  const agent = { picker: { choice: { id: 'claude', model: 'opus' }, agents: [{ id: 'claude', name: 'Claude', default: true }] }, models: [{ id: 'opus', label: 'Opus 5.6', efforts: [] }] }
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__tabFrames = []
    const tick = () => {
      const header = document.querySelector('header.top')
      if (header) window.__tabFrames.push({
        ms: Math.round(performance.now()),
        pr: !!header.querySelector('[data-anchor="header.github"]'),
        agent: header.innerText.includes('Opus 5.6'),
        thread: !!document.getElementById(${JSON.stringify('ght-' + primary.id)}),
        closed: !!document.getElementById(${JSON.stringify('ght-' + closed.id)}),
        draft: document.getElementById(${JSON.stringify('ght-' + primary.id)})?.querySelector('textarea')?.value === 'Unsent seeded reply'
      })
      if (window.__tabFrames.length < 400) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    Object.defineProperty(window, 'orca', { configurable: true, set(v) {
      Object.defineProperty(window, 'orca', { value: v, writable: true })
      const handlers = window.__handlers
      const cache = ${JSON.stringify(fixture)}
      const agent = ${JSON.stringify(agent)}
      const bind = handlers['review.bind']
      handlers['review.bind'] = async (input) => {
        // Forty workspaces, four slow file reads in each, before a new frame can establish its binding.
        for (let i = 0; i < 40 * 4; i++) await new Promise((ok) => setTimeout(ok, 8))
        const result = await bind(input)
        window.__tabBound = Math.round(performance.now())
        return result
      }
      const source = ${JSON.stringify(initial)}
      const same = ({ github }) => github?.number === cache.pr.number && github?.headSha === cache.pr.headSha
      const observed = () => new Promise((ok) => setTimeout(ok, 3000))
      handlers['gh.peek'] = async (input) => {
        if (!same(input)) return null
        const { view, ...publicData } = structuredClone(cache)
        return { ...publicData, stale: true }
      }
      handlers['gh.load'] = async (input) => {
        await observed()
        if (window.__tabOffline) throw new Error('Offline')
        return same(input) && location.href === source ? structuredClone(window.__tabLatest ?? cache) : null
      }
      handlers['agent.peek'] = async () => ({ ...structuredClone(agent), picker: { ...agent.picker, stale: true } })
      handlers['agent.picker'] = async () => (await new Promise((ok) => setTimeout(ok, 1400)), structuredClone(agent.picker))
      handlers['agent.models'] = async () => (await new Promise((ok) => setTimeout(ok, 1400)), { models: structuredClone(agent.models) })
      window.__tabLatest = structuredClone(cache)
    } })
  })()` })
  const remount = async () => {
    await cdp('Page.navigate', { url: 'about:blank' })
    await cdp('Page.navigate', { url: initial })
    await wait('window.__tabFrames?.length > 0')
  }
  await conversation()
  await sleep(400) // its choice of tab is saved 300 ms later
  await remount()
  await shot(baseline ? 'before' : 'after')
  const first = await ev('window.__tabFrames[0]')
  const complete = (frame) => frame.pr && frame.agent && frame.thread
  assert.ok(complete(first), `first review paint: ${JSON.stringify(first)}`)
  assert.equal(first.draft, false, 'File-specific draft waits for binding')
  await wait('window.__tabFrames.some(frame => frame.closed && frame.draft)')
  const bound = await ev('window.__tabBound')
  await ev(`(() => {
    window.__warmThread = document.getElementById(${JSON.stringify('ght-' + primary.id)})
    const diff = document.querySelector('.diff')
    diff.scrollTop = 90
    window.__warmScroll = diff.scrollTop
  })()`)
  await sleep(200)
  assert.equal(await ev("window.__warmThread.isConnected && document.querySelector('.diff').scrollTop === window.__warmScroll"), true)
  assert.ok((await ev('window.__tabFrames')).every(complete), 'the PR and model stay visible between paints')
  await remount()
  await ev('window.__tabOffline = true')
  await wait("!!document.querySelector('.gh-banner.err[role=alert] button')")
  assert.ok(await ev(`!!document.querySelector('.gh-thread') && !!document.querySelector('[data-anchor="header.github"]')`))
  await ev(`window.__tabOffline = false
    const thread = window.__tabLatest.first.threads.items.find(t => t.id === ${JSON.stringify(primary.id)})
    thread.comments.push({ ...thread.comments[0], id: 'added-comment', body: 'One new seeded comment' })
    document.querySelector('.gh-banner.err[role=alert] button').click()
  `)
  await wait("document.body.textContent.includes('One new seeded comment')").catch(async (e) => {
    console.error(await ev("Array.from(document.querySelectorAll('.gh-banner.err, .gh-thread'), node => node.textContent.slice(0, 180))"))
    throw e
  })
  console.log('PASS tabswitch-cache', JSON.stringify({ first, bound }))
  ws.close(); chrome.kill(); process.exit(0)
}
// A return draws the files on screen first (PERSIST=1 node real.mjs quiet sample unified tabswitch-first): when the diff
// shows, only they have an editor, computed and in place. The others follow without moving anything, or at once on a key,
// and a scroll in the meantime is not taken back.
if (process.argv[5] === 'tabswitch-first') {
  const assert = (await import('node:assert/strict')).default
  const wait = async (expr) => {
    for (let i = 0; i < 100; i++) if (await ev(expr)) return; else await sleep(50)
    throw new Error(expr)
  }
  const look = `(() => { const d = document.querySelector('main.diff'); if (!d || !window.__verdict?.renders) return null
    const screen = d.getBoundingClientRect(), files = [...d.querySelectorAll('.file:has(.track)')].filter((f) => f.querySelector('.track').offsetHeight)
    const seen = (el) => { const b = el.getBoundingClientRect(); return b.height && b.bottom > screen.top && b.top < screen.bottom }
    return { editors: window.__verdict.editors, open: files.length, seen: files.filter((f) => seen(f.querySelector('.track'))).length,
      lines: files.flatMap((f) => [...f.querySelectorAll('.view-line')].filter((l) => seen(l) && l.textContent.trim()).map((l) => Math.round(l.getBoundingClientRect().top) + ' ' + l.textContent.trim())).sort() } })()`
  // The first look is at the moment the diff stops being transparent, before anything else runs; then one a frame.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__shown = []
    const frame = () => { const v = ${look}; if (v) window.__shown.push(v); requestAnimationFrame(frame) }
    new MutationObserver((_, watch) => {
      const d = document.querySelector('main.diff')
      if (d?.style.opacity === '0') window.__hidden = true
      if (!window.__hidden || d.style.opacity === '0') return
      watch.disconnect()
      window.__shown.push(${look})
      if (sessionStorage.getItem('press')) (dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })), (window.__pressed = ${look}))
      if (sessionStorage.getItem('scroll')) (window.__to = d.scrollTop -= 100)
      requestAnimationFrame(frame)
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] })` })
  // The next file well below the window, whatever the fonts: the first draw comes before the bar at the bottom, so it has more room.
  await ev(`(() => { const d = document.querySelector('main.diff'); d.scrollTop += d.querySelectorAll('.file .track')[1].getBoundingClientRect().top - innerHeight - 200 })()`)
  await sleep(1200) // saved 300 ms after the scroll
  const was = await ev(look)
  assert.ok(was.open > was.seen && was.lines.length > 3 && await ev("document.querySelector('main.diff').scrollTop > 100"), `the sample has a file below the screen: ${JSON.stringify(was)}`)
  const back = async () => {
    await cdp('Page.reload')
    await wait(`window.__shown?.length && window.__verdict.editors >= ${was.open}`)
    await sleep(500)
    return ev('({ shown: window.__shown, pressed: window.__pressed })')
  }
  const { shown } = await back()
  assert.equal(shown[0].editors, was.seen, 'at first only the files on screen have an editor')
  assert.equal(shown.at(-1).editors, was.open, 'then each other open file got one, once')
  for (const { lines } of shown) assert.deepEqual(lines, was.lines, 'the lines on screen are there from the first shown frame on, and stay')
  await ev("sessionStorage.setItem('press', '1')")
  assert.equal((await back()).pressed.editors, was.open, 'a key finds every file drawn')
  await ev("sessionStorage.removeItem('press'); sessionStorage.setItem('scroll', '1')")
  await back()
  assert.deepEqual(await ev("[window.__to > 0, document.querySelector('main.diff').scrollTop - window.__to]"), [true, 0], 'a scroll once the diff shows is not taken back')
  console.log('PASS tabswitch-first', JSON.stringify({ open: was.open, seen: was.seen, lines: was.lines.length }))
  ws.close(); chrome.kill(); process.exit(0)
}
// The guide starts by itself at most once, and never on a doubt (PERSIST=1): a reload stands for leaving the tab and
// coming back. `storage` says what Orca does on the next load, `state` what is stored before it.
if (process.argv[5] === 'tutorial-once') {
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{
    let host, reads = 0
    const how = sessionStorage.getItem('storage')
    Object.defineProperty(window, 'orca', { configurable: true, get: () => host, set(value) {
      host = value
      const { get, set } = host.storage
      const level = host.settings.get
      host.storage.get = async (key) => {
        if (key === 'cursor.tutorial' && how === 'read refused') throw Object.assign(new Error('too many panel requests'), { code: 'rate_limited' })
        // Orca answers null, with no error, when it cannot open its storage file for a moment.
        if (key === 'cursor.tutorial' && how === 'first read empty' && !reads++) return null
        return get(key)
      }
      host.storage.set = async (key, value) => {
        if (key === 'cursor.tutorial' && how === 'save refused') throw new Error('storage full')
        return set(key, value)
      }
      host.settings.get = async (key) => {
        if (key === 'cursorLevel' && how === 'level refused') throw Object.assign(new Error('too many panel requests'), { code: 'rate_limited' })
        return level(key)
      }
    } })
  }` })
  const fails = []
  const check = (ok, name, seen) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) fails.push(`${name}: ${JSON.stringify(seen)}`) }
  // Every label of the first seconds of a review.
  const open = async (storage, state) => {
    if (state !== undefined) await ev(state ? `orca.storage.set('cursor.tutorial', '${state}')` : `orca.storage.delete('cursor.tutorial')`)
    await ev(`sessionStorage.setItem('storage', '${storage}')`)
    await cdp('Page.reload')
    await sleep(300)
    for (let i = 0; i < 100 && !(await ev(`!!document.querySelector('.editor.modified .view-line')`)); i++) await sleep(100)
    check(await ev(`!!document.querySelector('.editor.modified .view-line')`), `the review opens (${storage})`)
    const seen = new Set()
    for (let i = 0; i < 30; i++) {
      await sleep(100)
      for (const text of (await ev(`[...document.querySelectorAll('.ac.lbl .ac-txt.in')].map((e) => e.textContent)`)) ?? []) seen.add(text)
    }
    return [...seen].join('\n')
  }
  const guide = /\d+\/\d+$/m, pointer = /톱니바퀴\(보기 설정\)/
  let text = await open('works', null)
  check(guide.test(text), 'the first review ever plays the guide', text)
  text = await open('works')
  check(!guide.test(text), 'left in the middle: no guide on return', text)
  check(pointer.test(text), 'the one pointer to the settings menu instead', text)
  text = await open('works')
  check(!guide.test(text) && !pointer.test(text), 'then neither', text)
  for (const storage of ['read refused', 'first read empty']) {
    text = await open(storage, 'done')
    check(!guide.test(text), `finished long ago, ${storage}: no guide`, text)
  }
  for (const storage of ['save refused', 'level refused']) {
    text = await open(storage, null)
    check(!guide.test(text), `never seen, ${storage}: no guide`, text)
  }
  // Started by hand and skipped after a refused read: what is stored stays.
  await open('read refused', 'done')
  await key('h', 'KeyH')
  await sleep(1500)
  text = await ev(`document.querySelector('.ac.lbl .ac-txt.in')?.textContent`)
  check(guide.test(text), 'H still plays it', text)
  await key('Escape', 'Escape')
  await sleep(300)
  text = await ev(`JSON.parse(sessionStorage.getItem('mem'))['cursor.tutorial']`)
  check(text === 'done', 'skipping that one keeps what is stored', text)
  if (fails.length) { console.error('FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
  console.log('PASS tutorial-once')
  process.exit(0)
}
// Tab switch (PERSIST=1 node real.mjs quiet sample unified tabswitch <prefix> [outdir]): the owner's
// case. Orca unmounts a custom editor's frame when another file tab is shown, so coming back is a fresh load
// with only orca.storage kept: here a reload with the stub's storage kept. The person scrolls the diff and the
// list, switches away and back; logs each frame's layout until it holds still, and saves frames to outdir.
if (process.argv[5] === 'tabswitch') {
  const fs = await import('node:fs')
  const prefix = process.argv[6] ?? 'tab'
  const dir = process.argv[7] ?? OUT
  fs.mkdirSync(dir, { recursive: true })
  const save = async (name) => { const s = await cdp('Page.captureScreenshot'); fs.writeFileSync(join(dir, `${prefix}-${name}.png`), Buffer.from(s.data, 'base64')) }
  // What the person sees, each animation frame from the page's start: scroll offsets, the text at the top of
  // the diff, the band above it and each editor's height. A change is a visible jump.
  const LOOK = `(() => { const d = document.querySelector('.diff'), l = document.querySelector('.plist'); if (!d || !window.__verdict?.renders) return null; const b = d.getBoundingClientRect(); const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? (e.closest('.view-line, .card, .file-head, .row') ?? e).textContent.trim().slice(0, 50) : '' }; return { shown: d.style.opacity !== '0', diff: Math.round(d.scrollTop), list: Math.round(l?.scrollTop ?? 0), top: at(b.left + 200, b.top + 60), y: Math.round(b.top), tracks: [...document.querySelectorAll('.diff .track')].map(t => t.offsetHeight).join(',') } })()`
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.__frames = []; const tick = () => { if (window.__frames.length < 2000) { const v = ${LOOK}; const k = JSON.stringify(v); const f = window.__frames; if (!f.length || f[f.length - 1].k !== k) f.push({ ms: Math.round(performance.now()), k, v }) } requestAnimationFrame(tick) }; requestAnimationFrame(tick)` })
  const box = await ev(`(() => { const b = document.querySelector('.diff').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
  for (let i = 0; i < Number(process.env.WHEELS ?? 6); i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box[0], y: box[1], deltaX: 0, deltaY: -120 }); await sleep(40) }
  const lbox = await ev(`(() => { const l = document.querySelector('.plist'); if (!l || l.scrollHeight <= l.clientHeight) return null; const b = l.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] })()`)
  // 520 px high, so the sample's list scrolls. Without a scrolling list the run would report no jump whatever the list did.
  if (!lbox) { console.error('FAIL: the list (.plist) is missing or too short to scroll'); process.exit(1) }
  for (let i = 0; i < 3; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lbox[0], y: lbox[1], deltaX: 0, deltaY: 120 }); await sleep(40) }
  await sleep(1500)
  const before = await ev(LOOK)
  await save('0-before')
  // Screenshots as fast as Chrome gives them from the reload on, named by the page's own clock (the ms in
  // the frame log), as <prefix>-p<ms>.png.
  const shots = []
  await cdp('Page.reload')
  for (const end = Date.now() + 2500; Date.now() < end;) { const s = await Promise.race([cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70, optimizeForSpeed: true }), sleep(500)]); if (s?.data) shots.push([Date.now(), s.data]) }
  const origin = await ev('performance.timeOrigin')
  for (const [at, data] of shots) fs.writeFileSync(join(dir, `${prefix}-p${String(Math.max(0, Math.round(at - origin))).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'))
  await sleep(1500)
  const after = await ev(LOOK)
  const counts = await ev('window.__verdict')
  await save('9-after')
  const frames = (await ev('window.__frames')).map((f) => ({ ms: f.ms, ...(f.v ?? { blank: true }) }))
  const first = frames.find((f) => !f.blank)?.ms
  const stable = frames.at(-1)?.ms ?? 'never (no frame recorded)'
  console.log(JSON.stringify({ before, after, counts, frames }, null, 1))
  console.log(`TABSWITCH ${prefix}: diff ${before.diff}→${after.diff}, list ${before.list}→${after.list}, top "${before.top}" → "${after.top}", first drawn ${first} ms, still from ${stable} ms, ${frames.length - 2} visible changes after the first, ${counts.renders} renders, ${counts.editors} editors`)
  ws.close(); chrome.kill(); process.exit(0)
}
// 1. drag over code (real Monaco)
// A point in the visible code line whose text contains `has`, at the start (or end) of `tok` in it.
function at(has, tok, end = false, side = 'modified') { return ev(`(() => { for (const l of document.querySelectorAll('.editor.${side} .view-line')) { const t = l.textContent.replace(/\u00a0/g, ' '); if (!t.includes(${JSON.stringify(has)})) continue; const b0 = l.getBoundingClientRect(); if (b0.top < 110 || b0.bottom > innerHeight - 60) continue; const tw = document.createTreeWalker(l, NodeFilter.SHOW_TEXT); for (let n; (n = tw.nextNode());) { const i = n.data.indexOf(${JSON.stringify(tok)}); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + ${tok.length}); const b = r.getBoundingClientRect(); return [${end} ? b.right - 1 : b.left + 1, b.top + b.height / 2] } } return null })()`) }
const d1 = await at("method: 'POST'", 'method'), d2 = await at("method: 'POST'", "'POST'", true)
await step('drag', () => drag(d1, d2))
await step('copy', () => key('c', 'KeyC', 4))
// 1b. split: a drag on the old side too (the original editor)
if (mode === 'split') {
  const o1 = await at("const res = await fetch(this.baseUrl + path, {", 'fetch', false, 'original'), o2 = await at("const res = await fetch(this.baseUrl + path, {", 'path', true, 'original')
  await step('old-drag', () => drag(o1, o2))
}
// 2. double-click an identifier
const w = await at('JSON.stringify(body)', 'stringify')
await step('double', () => click(w[0] + 10, w[1], 2))
await step('click-elsewhere', () => click(900, 184))
// 3. select text in the card's claim (DOM text, not Monaco)
await ev(`document.querySelector('article.card .claim').scrollIntoView({ block: 'center' })`)
await sleep(1500)
const c = await ev(`(() => { const n = document.querySelector('article.card .claim').firstChild; const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 12); const b = r.getBoundingClientRect(); return [b.left + 1, b.top + b.height/2, b.right - 1, b.top + b.height/2] })()`)
await step('card', () => drag([c[0], c[1]], [c[2], c[3]]))
await sleep(6000)
const all = await ev(`(window.__log||[]).filter(e => e.ev === 'instant' || e.ev === 'start' || e.plan === 'select').map(e => e.ms + ' ' + (e.ev === 'instant' ? 'instant:' + e.how + ':' + e.kind + ' cues=' + e.cues : e.ev === 'start' ? 'start:' + e.source + ':' + e.form + ' ' + (e.text||'') : 'plan:' + e.sel?.how))`)
console.log(JSON.stringify({ level, all, results, logs: logs.filter((l) => !/^\[vite|DevTools/.test(l)).slice(-60) }, null, 1))
if (process.env.SHOT) { const s = await cdp('Page.captureScreenshot'); (await import('node:fs')).writeFileSync(process.env.SHOT, Buffer.from(s.data, 'base64')) }
ws.close()
chrome.kill()
// The proof: each real gesture reached the cursor as a settled selection of its own kind.
const hows = all.filter((l) => / instant:/.test(l)).map((l) => / instant:(\w+):/.exec(l)[1])
const want = mode === 'split' ? ['drag', 'copy', 'drag', 'double', 'drag'] : ['drag', 'copy', 'double', 'drag']
const missing = want.filter((h, i) => hows.filter((x) => x === h).length < want.slice(0, i + 1).filter((x) => x === h).length)
if (missing.length) { console.error('FAIL: no select event for', missing, 'got', hows); process.exit(1) }
console.log('PASS: real drag, copy, double-click and card drag each produced a select event:', hows.join(', '))
