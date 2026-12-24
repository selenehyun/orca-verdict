// Harness only: with TRACE=<folder>, real.mjs writes what a person and the worker meet before and after every step of its scene
// and at its end, for compare.mjs. A step is a trusted input, a click, focus or page hook run by script, or a capture.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const FIRST = { 'Input.dispatchKeyEvent': ['keyDown', 'rawKeyDown', 'char'], 'Input.dispatchMouseEvent': ['mousePressed', 'mouseWheel'], 'Input.insertText': [undefined] }
const INPUT = { 'Input.dispatchKeyEvent': ['keyUp', 'char'], 'Input.dispatchMouseEvent': ['mouseReleased', 'mouseWheel'], 'Input.insertText': [undefined] }
const SCRIPTED = /\.(?:click|focus|blur|select|requestSubmit|scrollIntoView|scrollTo|dispatchEvent)\(|__(?!trace)\w+\(|settings\.set\(/

// Runs in the page before its own scripts: `__trace` collects what is said and sent, and knows when the page is at rest.
function page() {
  if (location.protocol === 'about:') return
  const said = []
  // Kept over a reload: the editor saves as its page goes.
  const send = (text) => sessionStorage.setItem('trace.sent', JSON.stringify([...JSON.parse(sessionStorage.getItem('trace.sent') ?? '[]'), text]))
  const taken = () => { const all = JSON.parse(sessionStorage.getItem('trace.sent') ?? '[]'); sessionStorage.removeItem('trace.sent'); return all }
  // Counters and "2 minutes ago" depend on the clock, so it moves only with the steps.
  const RealDate = Date
  let now = RealDate.parse('2026-12-21T09:00:00Z') + Number(sessionStorage.getItem('trace.clock') ?? 0)
  globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(now) } static now() { return now } }
  // The time a record takes does not count for a timer of a second or more: a message goes after the same step each time.
  const { setTimeout: start, clearTimeout: stop } = globalThis, long = new Map()
  let recording = false
  const run = (t) => { t.from = performance.now(); t.id = start(() => (long.delete(t.key), t.fn()), t.left) }
  globalThis.setTimeout = (fn, ms, ...args) => {
    if (!(ms >= 1000) || typeof fn !== 'function') return start(fn, ms, ...args)
    const t = { key: start(() => {}, 0), left: ms, fn: () => fn(...args) }
    long.set(t.key, t)
    if (!recording) run(t)
    return t.key
  }
  globalThis.clearTimeout = (key) => { stop(long.get(key)?.id); long.delete(key); stop(key) }
  // The 30 s heartbeat never comes: how many fall in a scene depends on the machine.
  const every = globalThis.setInterval
  globalThis.setInterval = (fn, ms, ...args) => every(ms >= 30_000 ? () => {} : fn, ms, ...args)
  const record = (on) => {
    if (recording === on) return
    recording = on
    for (const t of long.values()) on ? (stop(t.id), t.left -= performance.now() - t.from) : run(t)
  }
  let last = performance.now()
  const touch = () => { last = performance.now() }
  const LIVE = '[role=status],[role=alert],[role=log],[aria-live]'
  const mute = (el) => !el || el.getAttribute('aria-live') === 'off' || !el.checkVisibility()
  const say = (text) => { if (text?.trim()) said.push(text.trim().replace(/\s+/g, ' ')) }
  new MutationObserver((list) => {
    touch()
    for (const { target, addedNodes, type } of list) {
      if (type === 'attributes') continue
      const region = (target.nodeType === 1 ? target : target.parentElement)?.closest(LIVE)
      if (region) { if (!mute(region)) type === 'characterData' ? say(target.data) : addedNodes.forEach((node) => say(node.textContent)) }
      else for (const node of addedNodes) if (node.nodeType === 1) for (const el of [node, ...node.querySelectorAll('[role=alert]')]) if (el.matches('[role=alert]') && !mute(el)) say(el.textContent)
    }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  for (const type of ['scroll', 'focusin', 'focusout']) addEventListener(type, touch, true)
  addEventListener('DOMContentLoaded', () => {
    const style = new CSSStyleSheet()
    style.replaceSync('* { caret-color: transparent !important } /* the ruler shows only where the caret is */ .monaco-editor :is(.cursors-layer, .decorationsOverviewRuler) { visibility: hidden !important }')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
  })
  const body = (value) => (JSON.stringify(value) ?? '').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '<id>').replace(/("(?:\w*[mM]s|at)":)[\d.]+/g, '$1<time>').replace(/\b1[78]\d{11}(\.\d+)?\b/g, '<time>')
    // Ids from newSend (the page's clock in base 36 starts with mx), and hashes of texts that hold one (textTag).
    .replace(/\bmx[0-9a-z]{6}-[0-9a-z]{4,6}\b/g, '<id>').replace(/("tags":)\[[^\]]*\]/g, '$1<tags>')
  let orca
  Object.defineProperty(globalThis, 'orca', { configurable: true, get: () => orca, set(value) {
    const { plugin, storage, settings, document: doc } = value
    const { request } = plugin, { set, delete: remove } = storage, { set: choose } = settings, { session } = doc
    plugin.request = (name, input, ...rest) => (send(name + ' ' + body(input)), request(name, input, ...rest))
    // The real key beside its masked name: each draft has a key of its own, with an id in it.
    storage.set = (key, data) => (send({ name: 'storage ' + body(key), key, value: body(data) }), set(key, data))
    storage.delete = (key) => (send({ name: 'storage ' + body(key), key, value: 'deleted' }), remove(key))
    settings.set = (key, data) => (send('settings ' + body(key) + ' ' + body(data)), choose(key, data))
    doc.session = async (codec) => {
      const live = await session(codec), { change } = live
      live.change = (next) => (send('document ' + body(codec.encode(next))), change.call(live, next))
      return live
    }
    // Noted at the call: some scenes put in a shell of their own later. The harness has none by itself.
    let shell = value.shell ?? { openExternal: async () => ({ opened: true }) }
    Object.defineProperty(value, 'shell', { configurable: true, set(own) { shell = own }, get: () => new Proxy(shell, { get(of, key) {
      const open = of[key]
      return key === 'openExternal' ? (url) => (send('open ' + body(url)), open.call(of, url)) : open
    } }) })
    orca = value
  } })
  const moving = () => document.getAnimations().filter((a) => a.playState === 'running')
  // Also the cursor's slow breath, too long to wait for.
  const endless = (a) => a.effect?.getComputedTiming().endTime > 2000
  let drawn
  const look = () => { document.querySelector('.modified .view-line > span') ? drawn = performance.now() : requestAnimationFrame(look) }
  requestAnimationFrame(look)
  let held = []
  globalThis.__trace = {
    // At rest: nothing changed for longer than the short timers: 300 ms until the view state is saved, 400 ms until a slow start is said.
    // At the end the page's timers go on, and what a scene did not wait for gets the time to come. Below 1 s: a wait counts its seconds.
    async rest(step, end) {
      if (!end) record(true)
      const until = performance.now() + (end ? 4000 : 2500), quiet = end ? 900 : 600
      while (performance.now() < until && (performance.now() - last < quiet || moving().some((a) => !endless(a)))) await new Promise((r) => setTimeout(r, 25))
      const restless = performance.now() >= until || undefined
      record(true)
      if (step) now += 1000
      sessionStorage.setItem('trace.clock', now - RealDate.parse('2026-12-21T09:00:00Z'))
      // A spinner stands still on its first frame for the picture, also one that started part way (a negative delay).
      held = moving().filter(endless).map((a) => [a, a.currentTime])
      for (const [a] of held) { a.pause(); a.currentTime = a.effect.getComputedTiming().delay }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const at = document.activeElement
      const name = (el) => el.localName + (el.id ? '#' + el.id : '') + (el.dataset.anchor ? `[${el.dataset.anchor}]` : '') + ' ' + (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 60)
      const focus = !at || at === document.body ? 'nothing' : name(at) + (at.closest('.monaco-editor') ? ' in ' + (at.closest('.file')?.getAttribute('aria-label') ?? 'an editor') : '') + ('selectionStart' in at && at.selectionStart !== null ? ` caret ${at.selectionStart}-${at.selectionEnd}` : '')
      // Not in the accessibility tree Chrome gives.
      const current = [...document.querySelectorAll('[aria-current]:not([aria-current=false])')].filter((el) => el.checkVisibility()).map((el) => name(el) + ' = ' + el.getAttribute('aria-current'))
      return { focus, current, drawn, restless, said: said.splice(0), sent: taken(), scroll: [...document.querySelectorAll('.diff, .plist')].map((el) => Math.round(el.scrollTop)).join(' ') }
    },
    go() { for (const [a, at] of held) { a.currentTime = at; a.play() } held = []; record(false) }
  }
}

const STATES = ['disabled', 'expanded', 'checked', 'pressed', 'selected', 'level', 'modal', 'invalid', 'required', 'readonly', 'multiselectable', 'orientation', 'live', 'hasPopup', 'focusable', 'keyshortcuts', 'busy', 'valuemin', 'valuemax', 'valuetext']
// `false` is said too: a closed fold is not a plain button.
const TWO_WAY = ['expanded', 'checked', 'pressed', 'selected']
/** The accessibility tree as indented lines: role, name, value, description and states. */
export function outline(nodes) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const lines = []
  const walk = (node, depth) => {
    if (!node) return
    const role = node.role?.value, name = node.name?.value ?? ''
    const plain = ['none', 'generic', 'InlineTextBox', 'LineBreak'].includes(role)
    if (node.ignored || (plain && !name)) return node.childIds?.forEach((id) => walk(byId.get(id), depth))
    if (role === 'InlineTextBox') return
    // One text in one or in three text nodes reads the same.
    const before = lines.at(-1)
    if (role === 'StaticText' && before?.text && before.depth === depth && before.parent === node.parentId) return void (before.text += name)
    const states = (node.properties ?? []).filter((p) => (STATES.includes(p.name) || (p.name === 'url' && role === 'link')) && (TWO_WAY.includes(p.name) || ![false, 'false', ''].includes(p.value.value))).map((p) => `${p.name}=${p.value.value}`.replace(/^(url=http:\/\/127\.0\.0\.1):\d+/, '$1'))
    lines.push({ depth, parent: node.parentId, ...(role === 'StaticText' ? { text: name } : { line: [role, JSON.stringify(name), node.value && 'value ' + JSON.stringify(node.value.value), node.description?.value && 'description ' + JSON.stringify(node.description.value), ...states].filter(Boolean).join(' ') }) })
    node.childIds?.forEach((id) => walk(byId.get(id), depth + 1))
  }
  walk(nodes.find((node) => !node.parentId), 0)
  return lines.map(({ depth, text, line }) => '  '.repeat(depth) + (line ?? 'text ' + JSON.stringify(text)))
}

/** Adds one record to the folder. A record with a part missing would be like any other such record, so the scene fails instead. */
async function save(folder, steps, send, step, after = true, end = false) {
  const call = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
  const state = await call(`globalThis.__trace?.rest(${after}, ${end})`)
  const { data } = await send('Page.captureScreenshot') ?? {}
  const tree = outline((await send('Accessibility.getFullAXTree'))?.nodes ?? [])
  await call('globalThis.__trace?.go()')
  if (!state || !data || !tree.length) throw new Error(`Not recorded, ${!state ? 'the state' : !data ? 'the picture' : 'the tree'}: ${step}`)
  writeFileSync(join(folder, steps.length + '.png'), Buffer.from(data, 'base64'))
  steps.push({ step, ...state, tree })
  // Written each time: a scene ends with process.exit.
  writeFileSync(join(folder, 'steps.json'), JSON.stringify(steps))
}

/** `send` with a record before and after each step, for real.mjs to use as its own. */
export async function traced(folder, send) {
  mkdirSync(folder, { recursive: true })
  const steps = []
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${page})()` })
  return async (method, params = {}) => {
    const scripted = method === 'Runtime.evaluate' && SCRIPTED.test(params.expression)
    const step = scripted ? 'script ' + params.expression.trim().replace(/\s+/g, ' ').slice(0, 80) : params.key ? 'key ' + params.key : params.type ?? 'text ' + params.text
    if (method === 'Page.captureScreenshot') await save(folder, steps, send, 'capture')
    // What the scene waited for since the last step.
    else if (!params.autoRepeat && (scripted || FIRST[method]?.includes(params.type))) await save(folder, steps, send, 'the wait before ' + step, false)
    const result = await send(method, params)
    if (scripted || INPUT[method]?.includes(params.type)) await save(folder, steps, send, step)
    return result
  }
}

/** The last record, taken before Chrome goes. A scene ends in process.exit, which waits for nothing: another process does it. */
export function traceEnd(folder, port, ws, chrome) {
  let done = false
  const end = () => {
    if (done) return
    done = true
    try { execFileSync(process.execPath, [import.meta.filename, folder, port], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 30_000 }) } catch {
      console.error('Error: the end of the scene was not recorded')
      process.on('exit', () => { process.exitCode = 1 })
      process.exitCode = 1
    }
  }
  for (const [of, name] of [[ws, 'close'], [chrome, 'kill']]) {
    const go = of[name].bind(of)
    of[name] = (...args) => (end(), go(...args))
  }
}

if (import.meta.main) {
  const [folder, port] = process.argv.slice(2)
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
  const waits = new Map()
  ws.onmessage = ({ data }) => { const d = JSON.parse(data); waits.get(d.id)?.(d.result) }
  const send = (method, params = {}) => new Promise((r) => { const id = waits.size + 1; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  let steps = []
  try { steps = JSON.parse(readFileSync(join(folder, 'steps.json'), 'utf8')) } catch {} // a scene of no step
  await save(folder, steps, send, 'the end', true, true)
  ws.close()
}
