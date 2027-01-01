// The one cursor element. Every form is the same box (position, size,
// four corner radii, fill) driven by two springs, so any form morphs into any other. One frame loop,
// stopped as soon as everything is at rest. Never takes pointer events; fades aside when the
// person's pointer comes near.
import type { Form } from '../../src/cursor/cue'
import { distanceTo, EDGE, isSettled, LABEL_H, LABEL_LINE_H, LABEL_MAX_W, SHAPE_KEYS, springOf, stepSpring, type Rect, type Shape, type SpringState } from '../../src/cursor/geometry'
import { t } from '../../src/i18n'
import { Component, createElement, createRef } from '../../vendor/react/react.js'
import { createPortal } from '../../vendor/react/react-dom.js'
import { drawSlot } from '../review-root'
import { RemarkDetail } from './cards'

export type ShowOptions = {
  target?: Rect
  glide?: boolean
  text?: string
  /** Small trailing text in a label, e.g. `2/5`. */
  aside?: string
  arrow?: 'up' | 'down'
  /** The name tag above the cursor (pointer and idle, first few appearances). */
  tag?: boolean
  /** A label that waits on work in progress: a pulsing dot before the words. */
  busy?: boolean
  /** Highlight: the full width the flat bar sweeps out to (DOM text), or a hand-off for code lines. */
  sweepTo?: number
  handoff?: () => void
}

/** The cursor has words or a mark on screen: what the page itself says of code keeps quiet. */
export const SPEAKS = '.ac:is(.lbl, .go, .spot, .hl, .ac-answer):not([hidden]), .ac-cap.in, .ac-det.in, .ac-selection:not([hidden])'

const NEAR_PX = 48
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

/** The nearest element from `at` up to `end` that can still scroll the way the wheel turns. Without an `end`, one that keeps its wheel (overscroll-behavior) ends the search. */
function scroller(at: Element | null, { deltaX: x, deltaY: y }: WheelEvent, end?: Element) {
  const more = (by: number, from: number, size: number, all: number) => (by < 0 ? from > 0 : by > 0 && from + size < all - 1)
  const across = Math.abs(x) > Math.abs(y)
  for (; at && at !== end; at = at.parentElement) {
    const css = getComputedStyle(at)
    if (!['auto', 'scroll'].includes(across ? css.overflowX : css.overflowY)) continue
    if (across ? more(x, at.scrollLeft, at.clientWidth, at.scrollWidth) : more(y, at.scrollTop, at.clientHeight, at.scrollHeight)) return at
    if (!end && (across ? css.overscrollBehaviorX : css.overscrollBehaviorY) !== 'auto') return
  }
}

const wheeled = new WeakMap<Element, number>()
/** A turn that reaches the end of the overlay's text stops there; the next turns the code. */
function passWheel(e: WheelEvent, overlay: Element) {
  if (e.ctrlKey) return // zoom
  const inside = scroller(e.target as Element, e, overlay)
  if (inside || e.timeStamp - (wheeled.get(overlay) ?? -Infinity) < 150) {
    wheeled.set(overlay, e.timeStamp)
    if (!inside) e.preventDefault()
    return
  }
  e.preventDefault()
  const under = document.elementsFromPoint(e.clientX, e.clientY).find((x) => !x.closest('.ac, .feature-guide, .workspace-toast-stack'))
  // Monaco takes the event itself; the page's own scrolling follows only the person's.
  if (under?.dispatchEvent(new WheelEvent('wheel', e))) scroller(under, e)?.scrollBy(e.deltaX, e.deltaY)
}

/** React delegates wheel events passively, so listen on the overlay itself. */
export function forwardOverlayWheel(el: HTMLElement | null) {
  if (!el) return
  const wheel = (e: WheelEvent) => passWheel(e, el)
  el.addEventListener('wheel', wheel, { passive: false })
  return () => el.removeEventListener('wheel', wheel)
}

export class CursorBox extends Component {
  readonly box = createRef<HTMLDivElement>()
  readonly words = createRef<HTMLSpanElement>()
  readonly size = createRef<HTMLDivElement>()
  readonly tag = createRef<HTMLDivElement>()
  readonly caption = createRef<HTMLDivElement>()
  readonly detail = createRef<HTMLDivElement>()

  render() {
    return [
      createElement('div', { key: 'box', ref: this.box, className: 'ac', hidden: true, 'aria-hidden': true }, createElement('span', { ref: this.words })),
      createElement('div', { key: 'tag', ref: this.tag, className: 'ac-tag', hidden: true }),
      createElement('div', { key: 'caption', ref: this.caption, className: 'ac-cap' }),
      createElement('div', { key: 'detail', ref: this.detail, className: 'ac-det' }),
      createElement('div', { key: 'size', ref: this.size, className: 'ac-size', 'aria-hidden': true })
    ]
  }
}

const words = (text: string, aside?: string) => aside ? [text, createElement('small', { key: 'aside' }, aside)] : text

export class CursorRenderer {
  readonly el: HTMLDivElement
  private readonly txt: HTMLSpanElement
  private readonly sizeEl: HTMLDivElement
  private readonly tagEl: HTMLDivElement
  private readonly capEl: HTMLDivElement
  private readonly detEl: HTMLDivElement
  private target?: Rect
  private capAt: { x: number; y: number } | null = null
  /** A PR remark's detail, opened with Tab under its label: the quoted basis (click = its line) and one reason. */
  private detAt: { x: number; y: number } | null = null
  private reveal: (() => void) | null = null
  /** What had the keyboard before the detail's quote took it. */
  private from: HTMLElement | null = null
  private s = Object.fromEntries(SHAPE_KEYS.map((k) => [k, { v: 0, vel: 0, t: 0 }])) as Record<(typeof SHAPE_KEYS)[number], SpringState>
  private frame = 0
  private last = 0
  /** Where the person's pointer was last seen, for the fade near it (worked out on each draw, so it never carries over to the next cue). */
  private pointer: { x: number; y: number } | null = null
  private form: Form | null = null
  private timers: number[] = []
  private pendingShape: Shape | undefined
  private shown = false
  private gliding = false
  private selectionTarget: Shape | null = null
  private selectionFlight = false
  private answerWidth = 0

  constructor(private readonly settled?: () => void, private readonly overlaysChanged?: () => void) {
    const ref = createRef<CursorBox>()
    // Keep the layers next to the page in DOM order, in a slot of the review's root.
    drawSlot(document.createElement('div'), createPortal(createElement(CursorBox, { ref }), document.body))
    const nodes = ref.current!
    this.el = nodes.box.current!
    this.txt = nodes.words.current!
    this.sizeEl = nodes.size.current!
    this.tagEl = nodes.tag.current!
    this.capEl = nodes.caption.current!
    this.detEl = nodes.detail.current!
    forwardOverlayWheel(this.el)
    // The only per-move work: one distance check against the spring values (no layout read).
    document.addEventListener('mousemove', (e) => this.pointerAt(e.clientX, e.clientY), { passive: true })
    // Gone from the frame: no pointer to step aside for.
    document.documentElement.addEventListener('mouseleave', () => this.pointerAt(null))
    // A press in the open detail is not "the person moved on": taken on the window, before the cursor's
    // signals (document, capture) would end the remark. On the quote it opens that line.
    addEventListener(
      'pointerdown',
      (e) => {
        if (!this.detAt || !this.detEl.contains(e.target as Node)) return
        e.stopPropagation()
        if (!this.detEl.contains(document.activeElement)) this.from = document.activeElement as HTMLElement | null
        if ((e.target as HTMLElement).closest('.ac-basis')) this.reveal?.()
      },
      true
    )
    // Its keys, for the same reason: any key ends the remark, and its button is hidden before the click.
    addEventListener(
      'keydown',
      (e) => {
        if (!this.detAt || (e.key !== 'Enter' && e.key !== ' ') || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || !(e.target as HTMLElement).closest?.('.ac-basis')) return
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) this.reveal?.()
      },
      true
    )
  }

  get reduced() {
    return reduced.matches
  }
  get visible() {
    return this.shown
  }

  /** The words, shape or dim left by a cue can still be on screen while it leaves. */
  get cueVisible() {
    return !this.el.hidden && (this.form !== 'idle' || this.s.w.v > this.s.w.t + 1)
  }

  /** Morphs to a form. `shape` comes from geometry.shapeFor. */
  show(form: Form, shape: Shape, o: ShowOptions = {}) {
    this.clearTimers()
    this.gliding = !!o.glide && !this.reduced
    this.target = form === 'pointer' || form === 'label' ? o.target : undefined
    const wasLabel = (this.form === 'label' || this.form === 'scroll-hint') && this.txt.className.includes('ac-txt')
    const apply = () => {
      if (form !== 'idle' && form !== 'pointer') this.answerWidth = 0
      const appearing = !this.shown
      const prev = this.form
      this.shown = true
      this.form = form
      this.el.hidden = false
      if (this.el.matches('.lbl, .go, .ac-answer')) this.overlaysChanged?.()
      this.el.className = `ac${form === 'ring' || form === 'spotlight' ? ' spot' : form === 'highlight' ? ' hl' : form === 'idle' ? ' idle' : form === 'scroll-hint' && o.text ? ' go' : form === 'label' ? ' lbl' : ''}`
      // Appearing from nothing: start at the target (no flight across the screen), grow from a dot.
      if (appearing) this.set({ ...shape, w: Math.min(shape.w, 10), h: Math.min(shape.h, 10), op: 0 }, true)
      this.set(shape)
      this.content(form, o, prev)
      this.tagEl.hidden = !o.tag
      if (o.tag) {
        const tag = t('cursor.tag')
        if (this.tagEl.textContent !== tag) drawSlot(this.tagEl, tag)
        this.fadeIn(this.tagEl)
      } else this.tagEl.classList.remove('in')
      if (form === 'highlight') {
        if (o.handoff) {
          // Code lines: the bar lands at the start of the range, then the decoration takes over.
          this.later(this.reduced ? 0 : 240, () => {
            o.handoff!()
            this.set({ op: 0 })
          })
        } else if (o.sweepTo) {
          const w = o.sweepTo
          this.later(this.reduced ? 0 : 140, () => this.set({ w }))
        }
      }
    }
    // Words go first (90 ms), then the shape changes: text never rides a moving shape.
    if (wasLabel && form !== 'label' && form !== 'scroll-hint' && !this.reduced && !this.gliding) {
      this.txt.classList.remove('in')
      this.pendingShape = shape
      this.later(90, () => {
        this.pendingShape = undefined
        apply()
      })
    } else apply()
  }

  /** The interactive card takes the same shape and springs as a passive cursor label. */
  selection(shape: Shape, dot: Shape, target: Rect, from?: Rect) {
    const fresh = !this.selectionTarget
    this.selectionTarget = shape
    this.target = target
    this.answerWidth = shape.w
    if (fresh) {
      this.clearTimers()
      this.caption(null)
      this.detail(null)
      this.tagEl.hidden = true
      this.txt.className = ''
      if (this.txt.firstChild) drawSlot(this.txt, null)
      this.el.className = 'ac ac-answer'
      this.el.removeAttribute('aria-hidden')
      if ((!this.shown || from) && !this.reduced) this.set({ ...dot, ...(from ? { x: from.x, y: from.y } : {}) }, true)
      this.shown = true
      this.el.hidden = false
      this.selectionFlight = !this.reduced
      if (this.selectionFlight) this.later(95, () => {
        this.selectionFlight = false
        if (this.selectionTarget) this.set(this.selectionTarget)
      })
    }
    this.set(this.selectionFlight && !this.reduced ? dot : shape)
  }

  releaseSelection(dot: Shape, fork: boolean) {
    if (!this.selectionTarget) return
    this.clearTimers()
    this.selectionTarget = null
    this.selectionFlight = false
    this.el.className = 'ac'
    this.el.setAttribute('aria-hidden', 'true')
    this.form = null
    if (fork) this.shown = false
    this.set({ ...dot, op: fork ? 0 : 1 })
  }

  /** Content follows the shape scrolling with the page: no spring lag, the cursor stays on its target. */
  shift(dx: number, dy: number, target?: Rect) {
    if (!this.shown) return
    if (this.target && target) this.target = target
    if (!dx && !dy) return this.draw()
    // During a step flight the scroll changes the destination, not the cursor's current position.
    if (this.gliding) return this.set({ x: this.s.x.t + dx, y: this.s.y.t + dy })
    if (this.pendingShape) {
      this.pendingShape.x += dx
      this.pendingShape.y += dy
    }
    this.s.x.v += dx
    this.s.x.t += dx
    this.s.y.v += dy
    this.s.y.t += dy
    if (this.capAt) this.caption(this.capEl.textContent, { ...this.capAt, x: this.capAt.x + dx, y: this.capAt.y + dy })
    if (this.detAt) this.placeDetail(this.detAt.x + dx, this.detAt.y + dy)
    this.kick(true)
  }

  /** Shows (or with null hides) a box's caption at a spot that leaves the box and the code clear. */
  caption(text: string | null, at?: { x: number; y: number; w?: number; h?: number }) {
    if (!text || !at) {
      if (this.capAt) this.overlaysChanged?.()
      this.capAt = null
      this.capEl.classList.remove('in')
      return
    }
    const fresh = this.capEl.textContent !== text || !this.capEl.classList.contains('in')
    if (this.capEl.textContent !== text) drawSlot(this.capEl, text)
    this.capAt = { x: at.x, y: at.y }
    this.capEl.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`
    if (at.w) this.capEl.style.width = `${at.w}px`
    if (at.h) this.capEl.style.height = `${at.h}px`
    this.overlaysChanged?.()
    if (fresh) {
      this.capEl.classList.remove('in')
      this.fadeIn(this.capEl)
    }
  }

  /** Shows (or with null hides) a PR remark's detail under its label (`at`: the label's box), above it when the view ends first. */
  detail(d: { head: string; basis: string; reason: string; keys: string; reveal: () => void } | null, at?: Rect) {
    if (!d || !at) {
      if (this.detAt) this.overlaysChanged?.()
      this.detAt = null
      this.detEl.classList.remove('in')
      return
    }
    this.reveal = d.reveal
    drawSlot(this.detEl, createElement(RemarkDetail, d))
    const { width: w, height: h } = this.detEl.getBoundingClientRect()
    const below = at.y + at.h + 6
    this.placeDetail(Math.max(8, Math.min(at.x, innerWidth - w - 8)), below + h > innerHeight - 8 ? Math.max(8, at.y - h - 6) : below)
    this.detEl.classList.remove('in')
    this.fadeIn(this.detEl)
  }
  /** From the detail's quote, gives the keyboard back to where it was; false when it is not there. */
  leaveBasis() {
    const at = document.activeElement as HTMLElement | null
    if (!this.detEl.contains(at)) return false
    at!.blur()
    if (this.from?.isConnected) this.from.focus({ preventScroll: true })
    return true
  }
  /** Tab: moves the keyboard to the open detail's quote. From the quote it goes back to where it was, and false: the key goes on from there.
   *  A remark drawn without words has no detail: false too. */
  focusBasis() {
    if (this.leaveBasis() || !this.detAt) return false
    this.from = document.activeElement as HTMLElement | null
    this.detEl.querySelector('button')?.focus({ preventScroll: true })
    return true
  }
  private placeDetail(x: number, y: number) {
    this.detAt = { x, y }
    this.detEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    this.overlaysChanged?.()
  }

  hide() {
    this.clearTimers()
    if (!this.shown) return
    this.shown = false
    this.form = null
    this.target = undefined
    this.txt.classList.remove('in')
    this.tagEl.classList.remove('in')
    this.caption(null)
    this.detail(null)
    this.set({ op: 0 })
  }


  /** The current box in screen pixels (for hit tests in tests and the near check). */
  box(): Rect {
    return { x: this.s.x.v, y: this.s.y.v, w: this.s.w.v, h: this.s.h.v }
  }

  /** The box a label (or a caption) needs for its words. The browser breaks the lines: where they may break differs by language. */
  labelSize(text: string, aside?: string, busy = false): { w: number; h: number } {
    this.sizeEl.style.maxWidth = `${Math.min(LABEL_MAX_W, innerWidth - EDGE * 2)}px`
    drawSlot(this.sizeEl, createElement('span', { className: busy ? 'ac-txt busy' : 'ac-txt' }, words(text, aside)))
    const lines = Math.round((this.sizeEl.firstElementChild as HTMLElement).offsetHeight / LABEL_LINE_H)
    const w = Math.ceil(this.sizeEl.getBoundingClientRect().width)
    drawSlot(this.sizeEl, null)
    return { w, h: lines <= 1 ? LABEL_H : lines * LABEL_LINE_H + 12 }
  }

  private content(form: Form, o: ShowOptions, prev: Form | null) {
    if ((form === 'label' || form === 'scroll-hint') && o.text) {
      // The same words box updating (a guide's distance while scrolling): no fade, or it would blink.
      const keep = prev === form && this.txt.classList.contains('ac-txt') && this.txt.classList.contains('in')
      this.txt.className = keep ? 'ac-txt in' : 'ac-txt'
      this.txt.classList.toggle('busy', !!o.busy)
      drawSlot(this.txt, words(o.text, o.aside))
      if (!keep) this.fadeIn(this.txt)
    } else if (form === 'scroll-hint') {
      this.txt.className = 'ac-arrow'
      drawSlot(this.txt, o.arrow === 'up' ? '↑' : '↓')
      this.fadeIn(this.txt)
    } else {
      this.txt.className = ''
      if (this.txt.firstChild) drawSlot(this.txt, null)
    }
  }

  private set(t: Partial<Shape>, snap = this.reduced) {
    for (const [k, v] of Object.entries(t) as [keyof Shape, number][]) {
      const s = this.s[k]
      if (!s) continue // extra fields from shapeFor (flip)
      s.t = v
      if (snap) {
        s.v = v
        s.vel = 0
      }
    }
    this.kick(snap)
  }

  /** Where it is going, at once. */
  land() {
    if (this.shown) this.set(Object.fromEntries(SHAPE_KEYS.map((k) => [k, this.s[k].t])), true)
  }

  /** Redraws when the fade changes: a loop at rest would keep the old opacity. */
  private pointerAt(x: number | null, y = 0) {
    const was = this.near()
    this.pointer = x === null ? null : { x, y }
    if (this.shown && this.near() !== was) this.kick(true)
  }
  /** 0.25 while the pointer is near; attached forms and the guide (it is clicked) never step aside. */
  private near() {
    if (this.selectionTarget) return 1
    const attached = this.form === 'ring' || this.form === 'spotlight' || this.form === 'highlight' || this.form === 'scroll-hint'
    return this.pointer && !attached && distanceTo(this.pointer.x, this.pointer.y, this.box()) < NEAR_PX ? 0.25 : 1
  }

  private kick(drawNow = false) {
    if (drawNow) this.draw()
    if (this.frame) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    const dt = (now - this.last) / 1000
    this.last = now
    // A press in the card: it glides on after the release, or the click would miss what the pointer went down on.
    if (this.el.matches(':active')) return void (this.frame = requestAnimationFrame(this.tick))
    let moving = false
    const { v: x } = this.s.x
    const { v: y } = this.s.y
    for (const k of SHAPE_KEYS) {
      const s = this.s[k]
      if (isSettled(s)) {
        s.v = s.t
        s.vel = 0
        continue
      }
      stepSpring(s, springOf(k), dt)
      moving = true
    }
    if (this.gliding) {
      const dx = this.s.x.v - x
      const dy = this.s.y.v - y
      const distance = Math.hypot(dx, dy)
      // A long reveal should not turn one spring tick into a jump: 32 px a frame at 60 Hz, and as fast when frames are slower.
      const most = 32 * Math.max(1, dt * 60)
      if (distance > most) {
        const scale = most / distance
        this.s.x.v = x + dx * scale
        this.s.y.v = y + dy * scale
        this.s.x.vel *= scale
        this.s.y.vel *= scale
      }
    }
    this.draw()
    // Stop the loop once everything rests; the next show/shift/near change starts it again.
    this.frame = moving ? requestAnimationFrame(this.tick) : 0
    if (!moving && !this.shown) this.el.hidden = true
    if (!moving) this.settled?.()
  }

  private draw() {
    const v = (k: (typeof SHAPE_KEYS)[number]) => this.s[k].v
    const st = this.el.style
    const { x, y, w, h } = this.box()
    const cx = x + w / 2
    const cy = y + h / 2
    const t = this.target
    // Aim at the near edge of a span, rather than the midpoint of a whole code line.
    let dx = t ? Math.max(t.x, Math.min(cx, t.x + t.w)) - cx : 0
    let dy = t ? Math.max(t.y, Math.min(cy, t.y + t.h)) - cy : 0
    if (t && !dx && !dy) {
      dx = t.x + t.w / 2 - cx
      dy = t.y + t.h / 2 - cy
    }
    const drop = this.selectionTarget || this.answerWidth ? w < 42 : this.form === 'pointer'
    const angle = drop && (dx || dy) ? Math.atan2(dy, dx) * 180 / Math.PI + 135 : 0
    st.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`
    st.width = `${Math.max(0, v('w'))}px`
    st.height = `${Math.max(0, v('h'))}px`
    st.borderRadius = `${Math.max(0, v('r1'))}px ${Math.max(0, v('r2'))}px ${Math.max(0, v('r3'))}px ${Math.max(0, v('r4'))}px`
    if (!this.selectionTarget && v('w') <= 18) this.answerWidth = 0
    const open = this.answerWidth ? Math.max(0, Math.min(1, (v('w') - 18) / (this.answerWidth - 18))) : 0
    st.background = this.answerWidth
      ? `color-mix(in srgb, var(--orca-popover) ${88 * open}%, rgb(var(--agent)))`
      : `rgba(var(--agent), ${Math.max(0, Math.min(1, v('fill')))})`
    if (this.selectionTarget) st.setProperty('--answer-open', String(open))
    st.opacity = String(Math.max(0, Math.min(1, v('op'))) * this.near())
    if (this.el.matches('.lbl, .go, .ac-answer')) this.overlaysChanged?.()
    this.tagEl.style.transform = `translate(${v('x')}px, ${v('y') - 14}px)`
  }

  /** Starts a CSS fade from the current state (a forced style read, so it also works without frames). */
  private fadeIn(el: HTMLElement) {
    void el.offsetWidth
    el.classList.add('in')
  }

  private later(ms: number, fn: () => void) {
    if (ms <= 0) return fn()
    this.timers.push(window.setTimeout(fn, ms))
  }
  private clearTimers() {
    this.pendingShape = undefined
    for (const t of this.timers) clearTimeout(t)
    this.timers = []
  }
}

// The agent cursor's CSS. Its colour (purple by default, the cursorColor setting; src/cursor/geometry.ts)
// is used for nothing else on the screen, so the cursor never reads as a severity or the person's own
// pointer. --agent is the fill, --agent-ink the words on it, --agent-line rings and the name tag.
export const cursorCss = String.raw`
:root { --agent: 167, 139, 250; --agent-ink: 27, 20, 51; --agent-deep: 109, 40, 217; --agent-line: var(--agent-deep); }
html.dark { --agent-line: var(--agent); }
.ac, .ac-tag, .ac-cap, .ac-det { position: fixed; left: 0; top: 0; pointer-events: none; }
.ac { z-index: 30; will-change: transform, width, height, border-radius; box-sizing: border-box; border: 1.5px solid rgba(255,255,255,.92); box-shadow: 0 2px 8px rgba(0,0,0,.35); overflow: hidden; display: flex; align-items: center; color: rgb(var(--agent-ink)); font: 600 13px/1 var(--orca-font-sans); white-space: nowrap; }
.ac[hidden], .ac-tag[hidden] { display: none; }
.ac.spot { border: 2px solid rgb(var(--agent-line)); box-shadow: 0 0 0 1px rgba(255,255,255,.35), 0 2px 8px rgba(0,0,0,.25); }
.ac.hl { border-color: transparent; box-shadow: none; }
.ac.go { pointer-events: auto; cursor: pointer; }
html.dark .ac.hl { mix-blend-mode: screen; }
/* .ac-size: a label's box without its place and colours, for the size of its words (labelSize). */
.ac-size { position: fixed; left: 0; top: 0; visibility: hidden; pointer-events: none; box-sizing: border-box; width: max-content; border: 1.5px solid; font: 600 13px/1 var(--orca-font-sans); }
:is(.ac, .ac-size) .ac-txt { padding: 0 12px 0 13px; opacity: 0; transition: opacity 90ms linear; }
.ac .ac-txt.in { opacity: 1; transition-delay: 110ms; }
/* A label wraps like a short note (labelSize): up to 4 lines (6 in a narrow pane), then an ellipsis. A guide's pill stays one line. */
.ac.lbl { white-space: normal; }
:is(.ac.lbl, .ac-size) .ac-txt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; line-height: 17px; word-break: keep-all; overflow-wrap: anywhere; }
.ac.go .ac-txt, .ac:not(.lbl) .ac-txt { overflow: hidden; text-overflow: ellipsis; }
:is(.ac, .ac-size) .ac-txt.busy::before { content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: currentColor; vertical-align: 1px; animation: ac-wait 1s ease-in-out infinite; }
/* A box's caption (labelSize, as many lines as a label): the label's look, beside the box. */
.ac-cap { z-index: 30; box-sizing: border-box; max-width: 320px; padding: 5px 12px 5px 13px; border-radius: 12px; border: 1.5px solid rgba(255,255,255,.92); box-shadow: 0 2px 8px rgba(0,0,0,.35); background: rgb(var(--agent)); color: rgb(var(--agent-ink)); font: 600 13px/17px var(--orca-font-sans); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; word-break: keep-all; overflow-wrap: anywhere; opacity: 0; transition: opacity 120ms linear; }
.ac-cap.in { opacity: 1; transition-delay: 120ms; }
@media (max-width: 343px) { :is(.ac.lbl, .ac-size) .ac-txt, .ac-cap { -webkit-line-clamp: 6; } } /* too narrow for a whole label (LABEL_MAX_W): more rows in place of the width */
/* A PR remark's detail (Tab): the basis quoted from the diff in mono (click = that line), one reason, the keys. Clickable, so it takes pointer events. */
.ac-det { z-index: 30; box-sizing: border-box; max-width: 440px; padding: 8px 12px; border-radius: 10px; border: 1.5px solid rgb(var(--agent-line)); background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: 0 4px 16px rgba(0,0,0,.35); font: 500 12px/1.5 var(--orca-font-sans); display: grid; gap: 4px; opacity: 0; visibility: hidden; transition: opacity 120ms linear, visibility 0s 120ms; }
.ac-det.in { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity 120ms linear; }
.ac-det-head, .ac-det-keys { font-size: 11px; color: var(--orca-muted-foreground); }
.ac-det .ac-basis { all: unset; cursor: pointer; white-space: pre-wrap; overflow-wrap: anywhere; font: 500 12px/1.45 var(--orca-font-mono, monospace); color: rgb(var(--agent)); border-radius: 4px; }
html:not(.dark) .ac-det .ac-basis { color: rgb(var(--agent-deep)); }
.ac-det .ac-basis:hover, .ac-det .ac-basis:focus-visible { background: rgba(var(--agent), .14); }
.ac-det-why { word-break: keep-all; overflow-wrap: anywhere; }
@keyframes ac-wait { 0%, 100% { opacity: .25; transform: scale(.7); } 50% { opacity: 1; transform: scale(1); } }
:is(.ac, .ac-size) .ac-txt small { font-weight: 500; opacity: .72; margin-left: 6px; }
.ac .ac-arrow { width: 100%; text-align: center; font-size: 18px; opacity: 0; }
.ac .ac-arrow.in { opacity: 1; animation: ac-nudge 1.1s cubic-bezier(.4,0,.2,1) 3 forwards; }
@keyframes ac-nudge { 0%, 100% { transform: translateY(-4px); } 50% { transform: translateY(5px); } }
/* A few cycles, then still: a loop that never ends keeps pulling the eye off the code. */
.ac.idle { animation: ac-breathe 2.4s ease-in-out 3; }
@keyframes ac-breathe { 0%, 100% { filter: none; } 25% { filter: brightness(.85); } 75% { filter: brightness(1.15); } }
/* The dim is its own layer, not the cursor: it stays on the target while the cursor turns from ring into label. */
.ac-tag { z-index: 31; font: 600 10px/1 var(--orca-font-sans); letter-spacing: .02em; color: rgb(var(--agent-line)); opacity: 0; transition: opacity 150ms; }
.ac-tag.in { opacity: 1; }
/* The highlighter on code is a Monaco decoration (it scrolls, folds and wraps with the lines): it sweeps in, holds, fades (anchors.paint swaps the classes). */
.monaco-editor .ac-hl { background: rgba(var(--agent), .30); }
.monaco-editor .ac-hl.in { animation: ac-sweep 420ms cubic-bezier(.2,.8,.2,1) both; }
.monaco-editor .ac-hl.out { animation: ac-fade 300ms ease forwards; }
@keyframes ac-sweep { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes ac-fade { to { opacity: 0; } }
/* A selected identifier's other uses in the diff (painted at every level but off), and the ask offer beside a selection. */
.monaco-editor .ac-use { background: rgba(var(--agent), .22); box-shadow: inset 0 -1.5px 0 rgba(var(--agent), .85); border-radius: 2px; }
.ac-ask { position: fixed; left: 0; top: 0; z-index: 32; display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(var(--agent), .7); background: var(--orca-popover); color: var(--orca-popover-foreground); font: 500 12px/1.4 var(--orca-font-sans); box-shadow: 0 2px 8px rgba(0,0,0,.25); cursor: pointer; white-space: nowrap; }
.ac-ask[hidden] { display: none; }
.ac-ask:hover, .ac-ask:focus-visible { background: rgba(var(--agent), .18); }
.ac-ask kbd { font: 500 11px/1 var(--orca-font-mono, monospace); opacity: .75; }
.ac.ac-answer { z-index: 31; align-items: flex-start; overflow: clip; pointer-events: auto; white-space: normal; }
.ac-selection { box-sizing: border-box; flex: none; width: min(320px, calc(100vw - 19px)); max-height: min(337px, 55vh); overflow: auto; padding: 10px 12px; opacity: var(--answer-open, 1); color: var(--orca-popover-foreground); font: 500 13px/1.45 var(--orca-font-sans); overflow-wrap: anywhere; }
.ac-selection:not(.ac-question) [role=status]::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-right: 6px; border-radius: 2px 5px 5px; background: rgb(var(--agent-line)); }
.ac-selection [aria-busy=true]::before { animation: ac-wait 1s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .ac-selection [aria-busy=true]::before { animation: none; } }
.ac-selection-actions { display: flex; gap: 6px; margin: 6px 0; }
.ac-selection p { margin: 5px 0 0; }
.ac-selection:not(.ac-question):lang(ko) > [role=status] { word-break: keep-all; }
.ac-selection [hidden], .ac-selection[hidden] { display: none; }
.ac-question { width: min(420px, calc(100vw - 19px)); font-weight: 400; }
.ac-question.waiting { width: 46px; height: 28px; padding: 0; display: grid; place-items: center; }
.ac-question.waiting[hidden] { display: none; }
.ac-question-close { position: sticky; top: 0; float: inline-end; margin: 0 0 4px 8px; }
.ac-question .answer-text { overflow-wrap: anywhere; }
.ac-question-dots { display: flex; gap: 4px; }
.ac-question-dots i { width: 5px; height: 5px; border-radius: 50%; background: rgb(var(--agent-line)); animation: ac-wait 1s ease-in-out infinite; }
.ac-question-dots i:nth-child(2) { animation-delay: .15s; }
.ac-question-dots i:nth-child(3) { animation-delay: .3s; }
@media (prefers-reduced-motion: reduce) { .ac-question-dots i { animation: none; } }
/* Header: the gear and its view settings menu, fixed so that it fits a narrow, zoomed or wrapped header. */
.ac-ctl { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; }
.btn.ac-gear { width: var(--ctl-h); padding: 0; }
.ac-menu { position: fixed; z-index: 40; box-sizing: border-box; width: min(340px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow: auto; padding: 5px; border: 1px solid var(--floating-border); border-radius: var(--btn-radius); background: var(--orca-popover); color: var(--orca-popover-foreground); font-size: 12.5px; box-shadow: var(--pop-shadow); }
.ac-menu [hidden], .ac-menu[hidden] { display: none; }
.ac-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; box-sizing: border-box; width: 100%; min-height: 32px; padding: 4px 8px; border-radius: 6px; text-align: left; }
.ac-row > span { flex: 1 1 auto; min-width: 0; }
.ac-row > .segmented { margin-left: auto; isolation: isolate; }
/* While the mark slides it is a box of its own, under the words of both (slideMark). No pseudo-element: the header takes the menu out and in again, and
   that ends what moves in one. */
.ac-menu .seg { transition: color .15s; }
.ac-menu .seg.marking { position: relative; background: none; }
.ac-menu .seg > .mark { position: absolute; inset: 0; z-index: -1; transform-origin: 0 0; border-radius: inherit; background: var(--orca-accent); }
.ac-row span kbd { margin-left: 6px; }
.ac-row small { display: block; }
button.ac-row { flex-wrap: nowrap; }
.ac-menu :is(button.ac-row, .ac-levels button):is(:hover, :focus-visible) { background: var(--ctl-hover); }
.ac-guides .ac-row { padding-inline-start: 16px; }
.ac-guides .ac-row:disabled { opacity: .65; background: none; cursor: default; }
.ac-menu small { color: var(--orca-muted-foreground); font-size: 11px; overflow-wrap: anywhere; }
.ac-menu:lang(ko) small { word-break: keep-all; }
.ac-menu .ac-keys { display: block; padding: 4px 8px; }
.ac-menu hr { border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
.ac-row [aria-expanded="true"] > svg { rotate: 180deg; }
/* Orca's Switch, black and white, faint while off: the owner's choice. */
[role="switch"] > i { display: inline-flex; align-items: center; box-sizing: border-box; flex: none; width: 36px; height: 20px; padding: 2px; border: 1px solid transparent; border-radius: 99px; background: color-mix(in oklab, var(--orca-muted-foreground) 30%, transparent); transition: background-color .15s; }
[role="switch"] > i::after { content: ''; width: 14px; height: 14px; border-radius: 50%; background: var(--orca-background); box-shadow: var(--thumb-shadow); translate: 0; transition: translate .15s; }
[role="switch"][aria-checked="true"] > i { background: var(--orca-foreground); }
[role="switch"][aria-checked="true"] > i::after { translate: 16px; }
@media (forced-colors: active) {
  [role="switch"] > i { border-color: CanvasText; background: Canvas; }
  [role="switch"] > i::after, [role="switch"][aria-checked="true"] > i { background: CanvasText; }
  [role="switch"][aria-checked="true"] > i::after { background: Canvas; }
}
.ac-levels { display: grid; grid-template-columns: max-content max-content minmax(0, 1fr); column-gap: 8px; }
.ac-levels button { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: baseline; padding: 6px 8px; border-radius: 6px; text-align: left; }
.ac-levels span { white-space: nowrap; }
.ac-levels :is(button, .mark)::before { content: '●'; color: rgb(var(--agent-line)); font-size: 9px; font-style: normal; }
.ac-levels button[aria-checked="false"]::before { visibility: hidden; }
.ac-levels .marking::before { display: none; }
.ac-levels .mark { grid-area: 1 / 1; }
.ac-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
.ac-swatches button { position: relative; flex: none; width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,.25); }
.ac-swatches button::before { content: ''; position: absolute; inset: -4px; }
.ac-swatches button[aria-checked="true"] { box-shadow: 0 0 0 2px var(--orca-popover), 0 0 0 3.5px var(--orca-foreground); }
.ac-swatches button:focus-visible { outline-offset: 4px; }
/* PR mode's start card (editor/cursor/index.ts): the agent's outline on a popover, top-right of the code. */
.ac-start { position: fixed; z-index: 32; width: max-content; max-width: min(360px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px 14px 10px; border-radius: 10px; border: 1.5px solid rgb(var(--agent-line)); background: var(--orca-popover); color: var(--orca-popover-foreground); box-shadow: 0 8px 24px rgba(0,0,0,.28); font: 13px/1.4 var(--orca-font-sans); opacity: 0; transform: translateY(-6px); transition: opacity 180ms ease, transform 220ms cubic-bezier(.2,.8,.2,1); }
.ac-start.in { opacity: 1; transform: none; }
.ac-start[hidden] { display: none; }
.ac-start h3 { margin: 0 0 6px; font-size: 14px; font-weight: 600; }
.ac-start ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 1px; }
.ac-start button { display: flex; align-items: baseline; gap: 8px; width: 100%; padding: 5px 6px; margin: 0 -6px; box-sizing: content-box; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ac-start button:hover, .ac-start button:focus-visible { background: rgba(var(--agent), .16); outline: 2px solid transparent; }
.ac-start kbd { flex: none; min-width: 16px; padding: 1px 0; border-radius: 4px; background: rgba(var(--agent), .22); color: inherit; font: 600 11px/14px var(--orca-font-mono, monospace); text-align: center; }
.ac-start b { flex: none; max-width: 60%; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
.ac-start span { flex: 1; min-width: 0; color: var(--orca-muted-foreground); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
.ac-start p { margin: 8px 0 0; color: var(--orca-muted-foreground); font-size: 11px; }
.ac-notice { font-size: 11px; color: var(--orca-muted-foreground); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .ac .ac-txt.busy::before { animation: none; }
  .ac.idle, .ac .ac-arrow.in { animation: none; }
  .ac-start { transform: none; transition: opacity 120ms; }
  .monaco-editor .ac-hl.in { animation: none; }
}
`
