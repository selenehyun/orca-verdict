// Harness only: with TRACE=<folder>, real.mjs writes what a person and the worker meet after every step of its scene, for
// compare.mjs. A step is a trusted input, a click or focus made by script, or a capture.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const INPUT = { 'Input.dispatchKeyEvent': ['keyUp', 'char'], 'Input.dispatchMouseEvent': ['mouseReleased', 'mouseWheel'], 'Input.insertText': [undefined] }
const SCRIPTED = /\.(?:click|focus|blur|select|requestSubmit|scrollIntoView|scrollTo|dispatchEvent)\(|__(?:replace|release|finish)\w*\(/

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
  addEventListener('scroll', touch, true)
  addEventListener('DOMContentLoaded', () => {
    const style = new CSSStyleSheet()
    style.replaceSync('* { caret-color: transparent !important } .monaco-editor .cursors-layer { visibility: hidden !important }')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
  })
  const body = (value) => (JSON.stringify(value) ?? '').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '<id>').replace(/("(?:\w*[mM]s|at)":)[\d.]+/g, '$1<time>').replace(/\b1[78]\d{11}(\.\d+)?\b/g, '<time>')
    // Ids from newSend (the page's clock in base 36 starts with mx), and hashes of texts that hold one (textTag).
    .replace(/\bmx[0-9a-z]{6}-[0-9a-z]{4,6}\b/g, '<id>').replace(/("tags":)\[[^\]]*\]/g, '$1<tags>')
  let orca
  Object.defineProperty(globalThis, 'orca', { configurable: true, get: () => orca, set(value) {
    const { plugin, storage, document: doc } = value
    const { request } = plugin, { set } = storage, { session } = doc
    plugin.request = (name, input, ...rest) => (send(name + ' ' + body(input)), request(name, input, ...rest))
    storage.set = (key, data) => (send('storage ' + body(key) + ' ' + body(data)), set(key, data))
    doc.session = async (codec) => {
      const live = await session(codec), { change } = live
      live.change = (next) => (send('document ' + body(codec.encode(next))), change.call(live, next))
      return live
    }
    orca = value
  } })
  const moving = () => document.getAnimations().filter((a) => a.playState === 'running')
  const endless = (a) => a.effect?.getComputedTiming().endTime === Infinity
  let drawn
  const look = () => { document.querySelector('.modified .view-line > span') ? drawn = performance.now() : requestAnimationFrame(look) }
  requestAnimationFrame(look)
  let held = []
  globalThis.__trace = {
    // At rest: nothing changed for longer than the 300 ms after which the editor saves its view state.
    async rest() {
      record(true)
      const until = performance.now() + 2500
      while (performance.now() < until && (performance.now() - last < 350 || moving().some((a) => !endless(a)))) await new Promise((r) => setTimeout(r, 25))
      now += 1000
      sessionStorage.setItem('trace.clock', now - RealDate.parse('2026-12-21T09:00:00Z'))
      // A spinner stands still on its first frame for the picture, also one that started part way (a negative delay).
      held = moving().filter(endless)
      for (const a of held) { a.pause(); a.currentTime = a.effect.getComputedTiming().delay }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const at = document.activeElement
      const name = (el) => el.localName + (el.id ? '#' + el.id : '') + (el.dataset.anchor ? `[${el.dataset.anchor}]` : '') + ' ' + (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 60)
      const focus = !at || at === document.body ? 'nothing' : name(at) + (at.closest('.monaco-editor') ? ' in ' + (at.closest('.file')?.getAttribute('aria-label') ?? 'an editor') : '') + ('selectionStart' in at && at.selectionStart !== null ? ` caret ${at.selectionStart}-${at.selectionEnd}` : '')
      return { focus, drawn, said: said.splice(0), sent: taken(), scroll: [...document.querySelectorAll('.diff, .plist')].map((el) => Math.round(el.scrollTop)).join(' ') }
    },
    go() { for (const a of held) a.play(); held = []; record(false) }
  }
}

const STATES = ['disabled', 'expanded', 'checked', 'pressed', 'selected', 'level', 'modal', 'invalid', 'required', 'readonly', 'multiselectable', 'orientation', 'live', 'hasPopup']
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
    const states = (node.properties ?? []).filter((p) => STATES.includes(p.name) && p.value.value !== false && p.value.value !== 'false').map((p) => `${p.name}=${p.value.value}`)
    lines.push({ depth, parent: node.parentId, ...(role === 'StaticText' ? { text: name } : { line: [role, JSON.stringify(name), node.value && 'value ' + JSON.stringify(node.value.value), node.description?.value && 'description ' + JSON.stringify(node.description.value), ...states].filter(Boolean).join(' ') }) })
    node.childIds?.forEach((id) => walk(byId.get(id), depth + 1))
  }
  walk(nodes.find((node) => !node.parentId), 0)
  return lines.map(({ depth, text, line }) => '  '.repeat(depth) + (line ?? 'text ' + JSON.stringify(text)))
}

/** `send` with a record after each step, for real.mjs to use as its own. */
export async function traced(folder, send) {
  mkdirSync(folder, { recursive: true })
  const steps = []
  const save = async (step) => {
    const call = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
    const state = await call('globalThis.__trace?.rest()')
    if (!state) return
    const { data } = await send('Page.captureScreenshot') ?? {}
    const { nodes = [] } = await send('Accessibility.getFullAXTree') ?? {}
    await call('__trace.go()')
    if (data) writeFileSync(join(folder, steps.length + '.png'), Buffer.from(data, 'base64'))
    steps.push({ step, ...state, tree: outline(nodes) })
    // Written each time: a scene ends with process.exit.
    writeFileSync(join(folder, 'steps.json'), JSON.stringify(steps))
  }
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${page})()` })
  return async (method, params = {}) => {
    if (method === 'Page.captureScreenshot') await save('capture')
    const result = await send(method, params)
    if (INPUT[method]?.includes(params.type)) await save(params.key ? 'key ' + params.key : params.type ?? 'text ' + params.text)
    else if (method === 'Runtime.evaluate' && SCRIPTED.test(params.expression)) await save('script ' + params.expression.trim().replace(/\s+/g, ' ').slice(0, 80))
    return result
  }
}
