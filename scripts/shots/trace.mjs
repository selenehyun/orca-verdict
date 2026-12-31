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
  let said = []
  // What the page sent before the scene began (`cdp.begins`): how far it had come depends on the machine.
  if (sessionStorage.getItem('trace.first')) for (const key of ['trace.first', 'trace.sent']) sessionStorage.removeItem(key)
  // Kept over a reload: the editor saves as its page goes.
  const send = (text) => sessionStorage.setItem('trace.sent', JSON.stringify([...JSON.parse(sessionStorage.getItem('trace.sent') ?? '[]'), text]))
  const taken = () => { const all = JSON.parse(sessionStorage.getItem('trace.sent') ?? '[]'); sessionStorage.removeItem('trace.sent'); return all }
  // Counters and "2 minutes ago" depend on the clock, so it moves only with the steps.
  const RealDate = Date
  let now = RealDate.parse('2026-12-21T09:00:00Z') + Number(sessionStorage.getItem('trace.clock') ?? 0)
  globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(now) } static now() { return now } }
  // The page's own clock, for its timers, frames and `performance.now`. It stands still and moves only by what the scene waits, or in a
  // record until the page is at rest: then from one timer or frame to the next, so they come at the same page time on every machine.
  const { setTimeout: start, clearTimeout: stop, requestAnimationFrame: paint, fetch: load } = globalThis, real = performance.now.bind(performance)
  const timers = new Map(), frames = new Map()
  let clock = 0, painted = 0, asked = 0, last = 0, stirred = real(), own = false, loads = 0, keys = 1e9, reads = 0
  const scrolled = new Set(), ended = new Set(), top = globalThis.parent === globalThis.self
  // Real frames since the page began a scroll or Chrome told of one: its first word comes some frames after the call.
  let still = 3
  const { set, ...rest } = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')
  Object.defineProperty(Element.prototype, 'scrollTop', { ...rest, set(v) { still = 0; gliding.delete(this); leaves(this); set.call(this, v); leaves(this) } })
  // Chrome glides by the real clock, and a slow machine shows fewer places on the way: a file that only passes was read in some
  // plays. So a glide moves in the frames of the page's clock, as long and as fast as Chrome 158's: measured from 4 to 60,000 px,
  // it takes a sixtieth of a second for each root of a pixel, 1.5 s at most, and goes by cubic-bezier(.4, 0, 0, 1).
  const gliding = new Map()
  const glideMoves = new Set(), glideEnds = new Set(), glidePlace = new WeakMap()
  const glideCopy = (el) => {
    const place = glidePlace.get(el)
    return place && el.scrollLeft === place[0] && el.scrollTop === place[1]
  }
  // Moved by something else, even for a moment: Chrome's next word is not an echo of the glide.
  const leaves = (el) => { if (!glideCopy(el)) glidePlace.delete(el), glideMoves.delete(el) }
  const tellGlides = () => {
    for (const el of glideMoves) el.dispatchEvent(new Event('scroll'))
    glideMoves.clear()
    for (const el of glideEnds) if (!gliding.has(el)) el.dispatchEvent(new Event('scrollend'))
    glideEnds.clear()
  }
  const boxes = (el) => { const all = []; for (; el; el = el.parentElement) all.push(el); return all }
  const glide = (of, jump) => {
    const from = of.map((el) => [el, el.scrollLeft, el.scrollTop])
    jump()
    for (const [el, x, y] of from) {
      const left = el.scrollLeft, end = el.scrollTop, begun = clock, ms = Math.min(Math.sqrt(Math.max(Math.abs(left - x), Math.abs(end - y))), 90) / 0.06
      if (!ms) continue
      const to = (part, initial = false) => {
        const before = [el.scrollLeft, el.scrollTop]
        still = 1
        el.scrollLeft = x + (left - x) * part
        set.call(el, y + (end - y) * part)
        const at = [el.scrollLeft, el.scrollTop]
        glidePlace.set(el, at)
        if (!initial && (at[0] !== before[0] || at[1] !== before[1])) {
          last = clock
          glideMoves.add(el)
        }
      }
      const step = () => {
        if (gliding.get(el) !== step) return
        const part = Math.min(1, (clock - begun) / ms)
        // Tell its end one virtual frame after its last position.
        requestAnimationFrame(part < 1 ? step : () => { if (gliding.get(el) === step) gliding.delete(el), glideEnds.add(el) })
        let low = 0, high = 1
        for (let i = 0; i < 30; i++) { const s = (low + high) / 2; 1.2 * s * (1 - s) ** 2 + s ** 3 < part ? low = s : high = s }
        to(part < 1 ? 3 * low ** 2 - 2 * low ** 3 : 1)
      }
      gliding.set(el, step)
      to(0, true)
      requestAnimationFrame(step)
    }
  }
  for (const [of, name] of [[Element, 'scrollTo'], [Element, 'scrollBy'], [Element, 'scrollIntoView'], [HTMLElement, 'focus']]) {
    const call = of.prototype[name]
    of.prototype[name] = function (...a) {
      still = 0
      const of = name === 'scrollIntoView' ? boxes(this) : name === 'focus' ? [] : [this]
      for (const el of of) gliding.delete(el), leaves(el)
      if (top && of.length && a[0]?.behavior === 'smooth') return glide(of, () => call.call(this, { ...a[0], behavior: 'instant' }))
      const done = call.apply(this, a)
      for (const el of of) leaves(el)
      return done
    }
  }
  const hear = () => { for (const [type, of] of [['scroll', scrolled], ['scrollend', ended]]) for (const el of [...of]) of.delete(el), el.dispatchEvent(new Event(type, { bubbles: el === document })) }
  const add = (fn, ms, every) => {
    // Of about a second or more: the time a record takes does not count for it, so a message goes after the same step each time.
    timers.set(++keys, { key: keys, fn, from: clock, at: clock + ms, long: ms >= 990, every })
    return keys
  }
  const drop = (key) => { timers.delete(key) || stop(key) }
  // Whole and never 0: one that is set for what is left of a wait, a rounding error, would come again and again while the clock stands.
  const least = (ms, min) => Math.max(min, Math.ceil(ms) || 0)
  // A frame inside the page (a scene's own) keeps the real clock and Chrome's own scroll events: nobody moves that one.
  if (top) {
    // A scene that keeps the page busy reads the time until enough of it is gone.
    performance.now = () => (++reads > 10_000 ? ++clock : clock)
    Object.defineProperty(document.timeline, 'currentTime', { get: () => clock })
    Object.assign(globalThis, {
      setTimeout: (fn, ms, ...args) => typeof fn === 'function' ? add(() => fn(...args), least(ms, 1)) : start(fn, ms),
      // The 30 s heartbeat never comes: how many fall in a scene depends on the machine.
      setInterval: (fn, ms, ...args) => add(ms >= 30_000 ? () => {} : () => fn(...args), least(ms, 4), least(ms, 4)),
      requestIdleCallback: (fn) => add(() => fn({ didTimeout: false, timeRemaining: () => 10 }), 1),
      requestAnimationFrame: (fn) => { frames.size || (asked = clock); frames.set(++keys, fn); return keys },
      clearTimeout: drop, clearInterval: drop, cancelIdleCallback: drop, cancelAnimationFrame: (key) => void frames.delete(key)
    })
  }
  // An answer takes real time, also its body.
  globalThis.fetch = async (...args) => {
    loads++
    try {
      const answer = await load(...args)
      loads++
      answer.clone().arrayBuffer().catch(() => {}).finally(() => loads--)
      return answer
    } finally { loads-- }
  }
  // Answers on their way from a worker of the page: only of what was given to it, as a scene can hold a request back. Monaco's names the
  // request it answers, one of ours answers the last text. One of ours also tells when its own script has run, which can take seconds.
  const answers = new Set(), given = new WeakMap(), monacos = new WeakSet()
  const ask = (worker, key) => { told(worker, key); if (given.has(worker)) given.get(worker).set(key, key === 'text' ? queued() : counted()) }
  const told = (worker, key) => { leave(given.get(worker)?.get(key)); given.get(worker)?.delete(key) }
  // Of several answers of our workers and pictures, the machine says which is ready first, and the page can tell how many it has. So it gets
  // them in the order it asked for them, each in a task of its own. One that is not there after 30 s, while the clock stood, is `late`: the
  // others go on without it.
  const line = [], turns = new MessageChannel()
  const counted = () => { const it = { since: real() }; answers.add(it); return it }
  // A module that the page imports only when it needs it too (compare.mjs puts `module` around the import), unless the scene holds it back.
  let holds = !!sessionStorage.getItem('trace.held')
  const missing = () => [...answers].filter((it) => !(it.module && holds))
  const queued = () => { const it = counted(); line.push(it); return it }
  const skip = (it) => { if (line.includes(it)) line.splice(line.indexOf(it), 1), turns.port2.postMessage(0) }
  const leave = (it) => { answers.delete(it); skip(it) }
  const ready = (it, give) => { it.give = give; if (it.late) line.unshift(it); turns.port2.postMessage(0) }
  turns.port1.onmessage = () => { const [it] = line; if (it?.give) run(it.give), leave(it) }
  const over = (worker) => { for (const key of [...given.get(worker)?.keys() ?? []]) told(worker, key) }
  if (top) {
    const STARTED = 'trace started', { postMessage, terminate } = Worker.prototype, { createObjectURL } = URL, blobs = new Map()
    URL.createObjectURL = (blob) => { const url = createObjectURL.call(URL, blob); if (blob.type === 'text/javascript') blobs.set(url, blob); return url }
    // Not a class of its own: scenes change what the real one's prototype does.
    globalThis.Worker = new Proxy(Worker, { construct(of, [url, options], as) {
      const monaco = options?.type === 'module'
      // Its own text with a last line of ours: a scene's CSP refuses importScripts.
      const script = blobs.get(String(url)), from = script ? createObjectURL.call(URL, new Blob([script, `\n;postMessage('${STARTED}')`])) : url
      const worker = Reflect.construct(of, [from, options], as)
      given.set(worker, new Map())
      if (monaco) monacos.add(worker)
      if (script) ask(worker, STARTED)
      worker.addEventListener('message', (e) => {
        if (script && e.data === STARTED) return told(worker, STARTED), URL.revokeObjectURL(from), e.stopImmediatePropagation()
        const it = !monaco && given.get(worker).get('text')
        if (!it) return told(worker, monaco && e.data?.type === 1 && e.data.seq)
        e.stopImmediatePropagation()
        ready(it, () => { given.get(worker).delete('text'); worker.dispatchEvent(new MessageEvent('message', { data: e.data })) })
      })
      worker.addEventListener('error', () => over(worker))
      return worker
    } })
    Worker.prototype.postMessage = function (data, ...rest) {
      if (!monacos.has(this)) ask(this, 'text')
      else if (data?.type === 0) ask(this, data.req)
      return postMessage.call(this, data, ...rest)
    }
    Worker.prototype.terminate = function () { over(this); return terminate.call(this) }
    // A picture that a script opens, from what the page has: that always comes. One from an address may never.
    const { prototype: picture } = HTMLImageElement, { decode } = picture, opening = new WeakMap(), here = (img) => /^(?:data|blob):/.test(img.src)
    const src = Object.getOwnPropertyDescriptor(picture, 'src'), complete = Object.getOwnPropertyDescriptor(picture, 'complete')
    const opened = (e) => {
      const img = e.currentTarget, it = opening.get(img)
      if (!e.isTrusted || !it) return
      e.stopImmediatePropagation()
      ready(it, () => { opening.delete(img); img.dispatchEvent(new Event(e.type)) })
    }
    Object.defineProperty(picture, 'src', { ...src, set(url) {
      leave(opening.get(this))
      opening.delete(this)
      src.set.call(this, url)
      if (!here(this) || this.loading === 'lazy') return
      opening.set(this, queued())
      for (const type of ['load', 'error']) this.addEventListener(type, opened, true)
    } })
    Object.defineProperty(picture, 'complete', { ...complete, get() { return !opening.has(this) && complete.get.call(this) } })
    picture.decode = function () {
      const work = decode.call(this)
      if (!here(this)) return work
      const it = queued()
      return new Promise((ok, no) => work.then(() => ready(it, ok), (e) => ready(it, () => no(e))))
    }
  }
  // Chrome finds what is under the pointer in the frame after it drew a change: the page's clock waits for both.
  const touch = () => { last = clock; if (own) still = Math.min(still, 1); else stirred = real() }
  const run = (fn) => { try { fn(clock) } catch (e) { reportError(e) } }
  // Behind another tab Chrome draws nothing.
  let behind = false
  const frame = () => new Promise((r) => {
    const late = start(() => { behind = true; r() }, behind ? 20 : 1000)
    paint(() => { stop(late); behind = false; r() })
  })
  const channel = new MessageChannel(), FRAME = 1000 / 60
  // React draws and starts its effects in messages to itself: the page's clock stands until they are there.
  let messages = 0
  if (top) globalThis.MessageChannel = class extends MessageChannel {
    constructor() {
      super()
      for (const port of [this.port1, this.port2]) {
        const post = port.postMessage
        port.postMessage = (...args) => { post.apply(port, args); messages++ }
        port.addEventListener('message', () => messages--)
      }
    }
  }
  const task = () => new Promise((r) => { channel.port1.onmessage = r; channel.port2.postMessage(0) })
  // A picture in the page, from what the page has.
  const drawing = () => [...document.querySelectorAll('img:is([src^="data:"], [src^="blob:"]):not([loading=lazy])')].some((img) => !img.complete)
  /** Runs what is due until limit(), in order, and lets the page draw once in each frame's time. What the clock does not move is waited
   *  for where it was asked: a load, an answer from a worker or from the scene (`outside`), a scroll that glides, and with `wait` that
   *  many real ms for what else comes from outside the page. */
  async function pump(limit, { all = true, settle, wait = 0 } = {}) {
    const began = real()
    const waiting = () => {
      for (const it of missing()) if (!it.late && !it.give && real() - Math.max(began, it.since) >= 30_000) it.late = true, skip(it)
      // Chrome's own answer to the scene must come within 60 s.
      return real() - began < 5000 && (loads > 0 || drawing()) || real() - began < 50_000 && missing().some((it) => !it.late)
    }
    let messageDeadline
    for (let drew = false, fresh = false, busy = false, shown = -Infinity, heard = -1; ;) {
      if (messages > 0) {
        messageDeadline ??= real() + 5000
        while (messages > 0 && real() < messageDeadline) await frame()
        if (!messages) messageDeadline = undefined
      } else messageDeadline = undefined
      const next = [...timers.values()].reduce((a, b) => ((all || !b.long) && b.at < (a?.at ?? Infinity) ? b : a), undefined)
      const paints = frames.size ? Math.max(painted + FRAME, asked + 1) : Infinity, draws = paints < (next?.at ?? Infinity)
      const due = Math.max(clock, draws ? paints : next?.at ?? Infinity), until = limit()
      // Repeated frame additions need not round like a scene's wait to the same boundary.
      const at = Math.abs(due - until) < 1e-6 ? Math.max(clock, until) : due
      if (busy || !fresh && (at >= shown + FRAME || at > limit())) {
        await frame()
        if (!drew) await frame() // a scroll that a timer started shows a frame later
        own = false
        still++
        breathe()
        // The end of a motion can put something else under the pointer, whose own motion then starts some frames later.
        if (settle?.() && real() - began < 5000) still = Math.min(still, 1)
        shown = clock
        // The frames after a scroll come to an end by themselves: a long record on a slow machine waits for them too.
        busy = still < 3 || waiting() || real() - began < 5000 && (document.readyState !== 'complete' || real() - stirred < 60)
        fresh = !busy
        // Of a scroll that hearing the last one made, in the next frame, as in Chrome: else two that answer each other would never end.
        if (fresh && scrolled.size && heard === clock) requestAnimationFrame(() => {})
        else if (fresh && scrolled.size) {
          heard = clock
          fresh = false
          hear()
          await task()
          busy = still < 3
        }
        continue
      }
      if (at > limit()) {
        if (real() - began >= wait) return
        fresh = false
        continue
      }
      clock = at
      own = true
      fresh = false
      drew = draws
      if (draws) { painted = heard = at; hear(); for (const [key, fn] of [...frames]) if (frames.delete(key)) run(fn); tellGlides() }
      else { next.every ? next.at = clock + next.every : timers.delete(next.key); run(next.fn) }
      await task()
      reads = 0
      busy = still < 3 || waiting()
    }
  }
  // One moves the clock at a time, and none while a record is taken.
  let turn = Promise.resolve(), free
  const mine = async () => { const before = turn; let done; turn = new Promise((r) => (done = r)); await before; reads = 0; return done }
  const LIVE = '[role=status],[role=alert],[role=log],[aria-live]'
  const mute = (el) => !el || el.getAttribute('aria-live') === 'off' || !el.checkVisibility()
  // A text that another takes the place of within two frames is not heard: whether it comes at all is up to when Chrome finds what is under the pointer.
  // Half a frame of room: two frames are more or less than two by a rounding error, which depends on the time they begin.
  const say = (text, node) => {
    if (!text?.trim()) return
    said = said.filter((s) => clock - s.at > 1.5 * FRAME || (s.node.isConnected && s.node !== node))
    said.push({ text: text.trim().replace(/\s+/g, ' '), node, at: clock })
  }
  new MutationObserver((list) => {
    touch()
    for (const { target, addedNodes, type } of list) {
      if (type === 'attributes') continue
      const region = (target.nodeType === 1 ? target : target.parentElement)?.closest(LIVE)
      if (region) { if (!mute(region)) type === 'characterData' ? say(target.data, target) : addedNodes.forEach((node) => say(node.textContent, node)) }
      else for (const node of addedNodes) if (node.nodeType === 1) for (const el of [node, ...node.querySelectorAll('[role=alert]')]) if (el.matches('[role=alert]') && !mute(el)) say(el.textContent, el)
    }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
  for (const type of ['focusin', 'focusout']) addEventListener(type, touch, true)
  // Whether Chrome draws between two scrolls, and so tells of one or of two, depends on the machine: the page hears once in a frame of its clock.
  if (top) addEventListener('scroll', (e) => {
    if (!e.isTrusted) return
    e.stopImmediatePropagation()
    // The virtual frame already announced this position, even if Chrome reports it after the glide ends.
    if (glideCopy(e.target)) return
    glidePlace.delete(e.target)
    touch()
    stirred = real()
    still = 0
    scrolled.add(e.target)
  }, true)
  // The end of a scroll that the page has not heard of yet comes after it.
  addEventListener('scrollend', (e) => {
    if (e.isTrusted && (gliding.has(e.target) || glideCopy(e.target))) return e.stopImmediatePropagation()
    if (!e.isTrusted || !scrolled.has(e.target)) return
    e.stopImmediatePropagation()
    ended.add(e.target)
  }, true)
  // The person's own scroll stops a glide.
  addEventListener('wheel', (e) => { if (e.isTrusted) for (const el of boxes(e.target)) gliding.delete(el) }, { capture: true, passive: true })
  addEventListener('DOMContentLoaded', () => {
    const style = new CSSStyleSheet()
    style.replaceSync('* { caret-color: transparent !important; caret-animation: manual !important } /* the ruler shows only where the caret is */ .monaco-editor :is(.cursors-layer, .decorationsOverviewRuler) { visibility: hidden !important } /* Chrome checks the spelling when it likes */ ::spelling-error { text-decoration: none !important }')
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, style]
  })
  const body = (value) => (JSON.stringify(value) ?? '').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '<id>').replace(/("(?:\w*[mM]s|at)":)[\d.]+/g, '$1<time>').replace(/\b1[78]\d{11}(\.\d+)?\b/g, '<time>')
    // Ids from newSend (the page's clock in base 36 starts with mx), and hashes of texts that hold one (textTag).
    .replace(/\bmx[0-9a-z]{6}-[0-9a-z]{4,6}\b/g, '<id>').replace(/("tags":)\[[^\]]*\]/g, '$1<tags>').replace(/("tag":"[0-9a-z]+\.)[0-9a-z]+"/g, '$1<hash>"')
    // Folders made for one play.
    .replace(/\b(verdict-(?:play|refresh))-[A-Za-z0-9]{6}(?=\/)/g, '$1-<id>')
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
  const endless = (a) => a.effect?.getComputedTiming().endTime > 2000
  // The cursor's slow breath, too long to wait for: it stands on its first frame until it is over by the page's clock.
  const slow = new Map()
  // A spinner turns by the page's clock too: a slow machine would turn it further than the page thinks.
  const turning = new Map()
  // Within `cdp.together` Chrome's own time for motions stands still from before they begin, and each that begins goes by the page's clock: so it is
  // as far in every play. Paused here instead, a slow machine still drew it further on.
  const driven = new Map()
  let drives = false
  const breathe = () => {
    if (drives) for (const a of moving()) if (!endless(a) && !driven.has(a)) driven.set(a, clock)
    for (const [a, from] of driven) {
      if (a.playState !== 'running') driven.delete(a)
      else if (clock - from < a.effect.getComputedTiming().endTime) a.currentTime = clock - from
      else { driven.delete(a); a.finish(); still = Math.min(still, 1) }
    }
    for (const a of moving()) if (a.effect?.getComputedTiming().endTime === Infinity) { a.pause(); turning.set(a, clock - (a.currentTime ?? 0)) }
    for (const [a, from] of turning) if (a.playState === 'paused') a.currentTime = clock - from; else turning.delete(a)
    for (const a of moving()) if (endless(a) && a.effect.getComputedTiming().endTime < Infinity) { a.pause(); a.currentTime = a.effect.getComputedTiming().delay; slow.set(a, clock) }
    for (const [a, from] of slow) if (a.playState === 'idle' || clock - from >= a.effect.getComputedTiming().endTime) { slow.delete(a); if (a.playState !== 'idle') a.finish() }
  }
  // With the page's time too: a timer the first diff waits for takes no real time.
  let drawn
  const look = () => { document.querySelector('.modified .view-line > span') ? drawn = real() + clock : paint(look) }
  paint(look)
  let held = []
  globalThis.__trace = {
    // At rest: nothing changed for longer than the short timers: 300 ms until the view state is saved, 400 ms until a slow start is said.
    // At the end the long timers go on too, and what a scene did not wait for gets the time to come. Below 1 s: a wait counts its seconds.
    // `stands`: what shows now, in the middle of a motion. The clock stays where it is.
    async rest(step, end, stands) {
      free = await mine()
      if (step || stands) stirred = real(), last = clock // from the step on, also when nothing changed for long before it
      const from = clock, most = from + (end ? 4000 : 3300), limit = () => stands ? from : Math.min(most, last + (end ? 900 : 600))
      await pump(limit, { all: end, settle: stands ? undefined : () => moving().filter((a) => !endless(a) && (a.finish(), true)).length > 0 })
      clock = Math.max(clock, limit())
      // Also when an answer is still out: the pump waits 5 s for a load, 30 s for a worker or the scene.
      const restless = clock >= most || loads > 0 || missing().length > 0 || undefined
      if (!end) for (const t of timers.values()) if (t.long) t.at += clock - Math.max(from, t.from)
      if (step && !stands) now += 1000
      sessionStorage.setItem('trace.clock', now - RealDate.parse('2026-12-21T09:00:00Z'))
      // A spinner stands still on its first frame for the picture, also one that started part way (a negative delay).
      held = [...[...turning.keys()].filter((a) => a.playState === 'paused'), ...moving().filter(endless)].map((a) => [a, a.currentTime])
      for (const [a] of held) { a.pause(); a.currentTime = a.effect.getComputedTiming().delay }
      await frame()
      await frame()
      const at = document.activeElement
      const name = (el) => el.localName + (el.id ? '#' + el.id : '') + (el.dataset.anchor ? `[${el.dataset.anchor}]` : '') + ' ' + (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 60)
      const focus = !at || at === document.body ? 'nothing' : name(at) + (at.closest('.monaco-editor') ? ' in ' + (at.closest('.file')?.getAttribute('aria-label') ?? 'an editor') : '') + ('selectionStart' in at && at.selectionStart !== null ? ` caret ${at.selectionStart}-${at.selectionEnd}` : '')
      // Not in the accessibility tree Chrome gives.
      const current = [...document.querySelectorAll('[aria-current]:not([aria-current=false])')].filter((el) => el.checkVisibility()).map((el) => name(el) + ' = ' + el.getAttribute('aria-current'))
      return { focus, current, drawn, restless, said: said.splice(0).map((s) => s.text), sent: taken(), scroll: [...document.querySelectorAll('.diff, .plist')].map((el) => Math.round(el.scrollTop)).join(' ') }
    },
    go() { for (const [a, at] of held) { if (turning.has(a)) a.currentTime = clock - turning.get(a); else a.currentTime = at, a.play() } held = []; free?.() },
    /** Motions that begin go by the page's clock, until this is switched off. */
    drive(on) {
      drives = on
      driven.clear()
    },
    /** The next press is the second of a double click, so it comes at the time of the first: Monaco takes two within 400 ms for one. */
    again() { now -= 1000 },
    /** An answer that the scene makes outside the page takes real time: the page's clock stands until it is there. */
    async outside(answer) {
      const it = counted()
      try { return await answer } finally { answers.delete(it) }
    },
    async module(loaded) {
      const it = Object.assign(counted(), { module: true })
      try { return await loaded } finally { answers.delete(it) }
    },
    /** The scene holds back what Chrome asks for, or lets it go. Kept over a reload, as Chrome does. */
    hold(on) { holds = on; on ? sessionStorage.setItem('trace.held', '1') : sessionStorage.removeItem('trace.held') },
    /** The scene waits. */
    async pass(ms) {
      const done = await mine(), until = clock + ms
      await pump(() => until, { wait: ms })
      clock = Math.max(clock, until)
      breathe()
      done()
    },
    /** What a scene's own script waits for in the page comes only when its clock moves. */
    async during(job) {
      if (typeof job?.then !== 'function') return job
      let over = false
      Promise.resolve(job).catch(() => {}).finally(() => (over = true))
      await new Promise((r) => start(r, 0))
      while (!over) {
        const done = await mine(), until = clock + 50
        await pump(() => (over ? -1 : until))
        if (!over) clock = Math.max(clock, until)
        done()
      }
      return job
    }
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

/** The servers that this play started: what each is for, and its host:port. */
const servers = []

/** Adds one record to the folder. A record with a part missing would be like any other such record, so the scene fails instead. */
async function save(folder, steps, send, step, after = true, end = false, tab = 1, stands = false) {
  const call = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
  const state = await call(`globalThis.__trace?.rest(${after}, ${end}, ${stands})`)
  const { data } = await send('Page.captureScreenshot') ?? {}
  const tree = outline((await send('Accessibility.getFullAXTree'))?.nodes ?? [])
  await call('globalThis.__trace?.go()')
  if (!state || !data || !tree.length) throw new Error(`Not recorded, ${!state ? 'the state' : !data ? 'the picture' : 'the tree'}: ${step}`)
  writeFileSync(join(folder, steps.length + '.png'), Buffer.from(data, 'base64'))
  // Each play has them at other ports, so their addresses go by what they are for. Only a whole one, where an address can begin and end (in JSON, so
  // also at an escape such as \n): the same digits in the path or the user name of another address are compared.
  if (state.sent) state.sent = JSON.parse(servers.reduce((text, [name, host]) => text.replace(new RegExp(String.raw`(?<=//|\s|\\[nrt]|["']|^)${host.replaceAll('.', '\\.')}(?=[/?#\s"'\\]|$)`, 'g'), `<${name}>`), JSON.stringify(state.sent)))
  steps.push({ step, tab, ...state, tree })
  // Written each time: a scene ends with process.exit.
  writeFileSync(join(folder, 'steps.json'), JSON.stringify(steps))
}

/** A scene's wait: the page's clock moves by it, and the real one too, for what is outside the page. */
export const passing = (send, sleep) => (ms) => Promise.all([sleep(ms), send('Runtime.evaluate', { expression: `globalThis.__trace?.pass(${ms})`, awaitPromise: true })])

/** An id made anew in each play: with it in a step's name, no step of one play is found in another. */
const NEW_ID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g

/** `send` with a record before and after each step, for real.mjs to use as its own. */
export const tracePage = (send) => send('Page.addScriptToEvaluateOnNewDocument', { source: `(${page})()` })

const during = (params) => (params.awaitPromise ? { ...params, expression: `(globalThis.__trace?.during ?? ((x) => x))((0, eval)(${JSON.stringify(params.expression)}))` } : params)

export async function traced(folder, send, currentTab = () => undefined, server) {
  mkdirSync(folder, { recursive: true })
  servers.splice(0, Infinity, ...(server ? [['site', server]] : []))
  const steps = []
  const tabs = new Map([[null, 1]]), before = new Map()
  await tracePage(send)
  let together = false
  const cdp = async (method, params = {}) => {
    const session = currentTab() ?? null
    if (!tabs.has(session)) tabs.set(session, tabs.size + 1)
    const tab = tabs.get(session), inTab = (name, args) => send(name, args, session)
    const record = (step, after = true) => save(folder, steps, inTab, step, after, false, tab, together)
    const scripted = method === 'Runtime.evaluate' && SCRIPTED.test(params.expression)
    const step = scripted ? 'script ' + params.expression.trim().replace(/\s+/g, ' ')
      // Folders made for one play (mkdtemp): macOS has them further back than the name is long, Linux has not.
      .replace(/-[A-Za-z0-9]{6}(?=\/)/g, '-<id>').replace(NEW_ID, '<id>').slice(0, 80) : method === 'Page.reload' ? 'reload' : params.key ? 'key ' + params.key : params.type ?? 'text ' + params.text
    if (method === 'Page.captureScreenshot') await record('capture')
    // What the scene waited for since the last step.
    // A reload too: how far the page before it came depends on the machine, and what that page sends as it goes on that.
    // Keys that a scene presses at once share it: else the second would come after all that the first one does.
    else if (!params.autoRepeat && (scripted || (method === 'Page.reload' && steps.length) || FIRST[method]?.includes(params.type))) {
      if (!before.has(tab)) before.set(tab, record('the wait before ' + step, false).finally(() => before.delete(tab)))
      await before.get(tab)
    }
    if (/^Fetch\.(?:en|dis)able$/.test(method)) await inTab('Runtime.evaluate', { expression: `globalThis.__trace?.hold(${method === 'Fetch.enable'})` })
    if (!together && params.type === 'mousePressed' && params.clickCount > 1) await inTab('Runtime.evaluate', { expression: 'globalThis.__trace?.again()' })
    const result = await inTab(method, during(params))
    if (scripted || INPUT[method]?.includes(params.type)) await record(step)
    return result
  }
  /** What job() does has to come in the middle of a motion, and a record brings each motion to its end. So those within it show the page
   *  as it stands: the clock and each motion move only by what the job waits. */
  cdp.together = async (step, job) => {
    const session = currentTab() ?? null, drive = async (on) => {
      await send('Animation.setPlaybackRate', { playbackRate: on ? 0 : 1 }, session)
      await send('Runtime.evaluate', { expression: `globalThis.__trace?.drive(${on})` }, session)
    }
    await save(folder, steps, (method, args) => send(method, args, session), 'the wait before ' + step, false, false, tabs.get(session) ?? 1)
    await drive(true)
    together = true
    const done = await Promise.resolve(job()).finally(() => (together = false))
    await drive(false)
    await save(folder, steps, (method, args) => send(method, args, session), step, true, false, tabs.get(session) ?? 1)
    return done
  }
  /** The scene begins with the reload that comes next: what the page sent until then is not compared. */
  cdp.begins = () => send('Runtime.evaluate', { expression: "sessionStorage.setItem('trace.first', '1')" }, currentTab() ?? null)
  /** A server that the scene started. `name`: what it is for, the same in each play. */
  cdp.server = (name, host) => void servers.push([name, host])
  return cdp
}

/** Longer than the 30 s that a record waits for an answer, the time for the page to come to rest and for the picture. */
const LAST_MS = 90_000

const LAST = 'the end'
/** Whether the scene was recorded to its end. */
export const ended = (steps) => steps.at(-1)?.step === LAST

/** The last record, taken before Chrome goes. A scene ends in process.exit, which waits for nothing: another process does it. */
export function traceEnd(folder, ws, chrome) {
  let done = false
  const end = () => {
    if (done) return
    done = true
    try {
      execFileSync(process.execPath, [import.meta.filename, folder, ws.url, JSON.stringify(servers)], { stdio: ['ignore', 'inherit', 'inherit'], timeout: LAST_MS })
      // An older Node knows no import.meta.main: that process ends well and has done nothing.
      if (!ended(JSON.parse(readFileSync(join(folder, 'steps.json'), 'utf8')))) throw new Error('no last record')
    } catch {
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
  const [folder, url, started] = process.argv.slice(2)
  servers.push(...JSON.parse(started))
  const ws = new WebSocket(url)
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
  const waits = new Map()
  ws.onmessage = ({ data }) => { const d = JSON.parse(data); waits.get(d.id)?.(d.result) }
  const send = (method, params = {}) => new Promise((r) => { const id = waits.size + 1; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
  let steps = []
  try { steps = JSON.parse(readFileSync(join(folder, 'steps.json'), 'utf8')) } catch {} // a scene of no step
  await save(folder, steps, send, LAST, true, true)
  ws.close()
}
