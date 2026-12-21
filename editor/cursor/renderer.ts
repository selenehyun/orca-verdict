// The one cursor element and its separate dim layer. Every form is the same box (position, size,
// four corner radii, fill) driven by two springs, so any form morphs into any other. One frame loop,
// stopped as soon as everything is at rest. Never takes pointer events; fades aside when the
// person's pointer comes near.
import type { Form } from '../../src/cursor/cue'
import { distanceTo, isSettled, SHAPE_KEYS, springOf, stepSpring, type Rect, type Shape, type SpringState } from '../../src/cursor/geometry'
import { t } from '../../src/i18n'

export type ShowOptions = {
  target?: Rect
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

const NEAR_PX = 48
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

export class CursorRenderer {
  readonly el = document.createElement('div')
  private target?: Rect
  private tip = document.createElement('div')
  private txt = document.createElement('span')
  private dimEl = document.createElement('div')
  private tagEl = document.createElement('div')
  /** A box's caption: why this area. Its own bubble beside the box (the box keeps its outline). */
  private capEl = document.createElement('div')
  private capAt: { x: number; y: number } | null = null
  /** A PR remark's detail, opened with Tab under its label: the quoted basis (click = its line) and one reason. */
  private detEl = document.createElement('div')
  private detAt: { x: number; y: number } | null = null
  private reveal: (() => void) | null = null
  private s = Object.fromEntries(SHAPE_KEYS.map((k) => [k, { v: 0, vel: 0, t: 0 }])) as Record<(typeof SHAPE_KEYS)[number], SpringState>
  private frame = 0
  private last = 0
  /** Where the person's pointer was last seen, for the fade near it (worked out on each draw, so it never carries over to the next cue). */
  private pointer: { x: number; y: number } | null = null
  private form: Form | null = null
  private timers: number[] = []
  private pendingShape: Shape | undefined
  private shown = false
  private selectionTarget: Shape | null = null
  private selectionFlight = false
  private answerWidth = 0

  constructor() {
    this.el.className = 'ac'
    this.el.setAttribute('aria-hidden', 'true')
    this.el.hidden = true
    this.el.append(this.txt)
    this.tip.className = 'ac-tip'
    this.tip.hidden = true
    this.tip.setAttribute('aria-hidden', 'true')
    this.dimEl.className = 'ac-dim'
    this.tagEl.className = 'ac-tag'
    this.tagEl.textContent = t('cursor.tag')
    this.tagEl.hidden = true
    this.capEl.className = 'ac-cap'
    this.detEl.className = 'ac-det'
    document.body.append(this.dimEl, this.el, this.tagEl, this.capEl, this.detEl, this.tip)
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
        if ((e.target as HTMLElement).closest('.ac-basis')) this.reveal?.()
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

  /** Morphs to a form. `shape` comes from geometry.shapeFor. */
  show(form: Form, shape: Shape, o: ShowOptions = {}) {
    this.clearTimers()
    this.target = form === 'pointer' || form === 'label' ? o.target : undefined
    const wasLabel = (this.form === 'label' || this.form === 'scroll-hint') && this.txt.className.includes('ac-txt')
    const apply = () => {
      if (form !== 'idle' && form !== 'pointer') this.answerWidth = 0
      const appearing = !this.shown
      const prev = this.form
      this.shown = true
      this.form = form
      this.el.hidden = false
      this.el.className = `ac${form === 'ring' || form === 'spotlight' ? ' spot' : form === 'highlight' ? ' hl' : form === 'idle' ? ' idle' : form === 'scroll-hint' && o.text ? ' go' : form === 'label' ? ' lbl' : ''}`
      // Appearing from nothing: start at the target (no flight across the screen), grow from a dot.
      if (appearing) this.set({ ...shape, w: Math.min(shape.w, 10), h: Math.min(shape.h, 10), op: 0 }, true)
      this.set(shape)
      this.content(form, o, prev)
      this.tagEl.hidden = !o.tag
      if (o.tag) this.tagEl.textContent = t('cursor.tag')
      if (o.tag) this.fadeIn(this.tagEl)
      else this.tagEl.classList.remove('in')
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
    if (wasLabel && form !== 'label' && form !== 'scroll-hint' && !this.reduced) {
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
      this.dim(null)
      this.tagEl.hidden = true
      this.txt.className = ''
      this.txt.textContent = ''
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
      this.capAt = null
      this.capEl.classList.remove('in')
      return
    }
    const fresh = this.capEl.textContent !== text || !this.capEl.classList.contains('in')
    this.capEl.textContent = text
    this.capAt = { x: at.x, y: at.y }
    this.capEl.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`
    if (at.w) this.capEl.style.width = `${at.w}px`
    if (at.h) this.capEl.style.height = `${at.h}px`
    if (fresh) {
      this.capEl.classList.remove('in')
      this.fadeIn(this.capEl)
    }
  }

  /** Shows (or with null hides) a PR remark's detail under its label (`at`: the label's box), above it when the view ends first. */
  detail(d: { head: string; basis: string; reason: string; keys: string; reveal: () => void } | null, at?: Rect) {
    if (!d || !at) {
      this.detAt = null
      this.detEl.classList.remove('in')
      return
    }
    const basis = document.createElement('button')
    basis.className = 'ac-basis'
    basis.textContent = d.basis
    this.reveal = d.reveal
    const line = (cls: string, text: string) => Object.assign(document.createElement('div'), { className: cls, textContent: text })
    this.detEl.replaceChildren(line('ac-det-head', d.head), basis, line('ac-det-why', d.reason), line('ac-det-keys', d.keys))
    const { width: w, height: h } = this.detEl.getBoundingClientRect()
    const below = at.y + at.h + 6
    this.placeDetail(Math.max(8, Math.min(at.x, innerWidth - w - 8)), below + h > innerHeight - 8 ? Math.max(8, at.y - h - 6) : below)
    this.detEl.classList.remove('in')
    this.fadeIn(this.detEl)
  }
  private placeDetail(x: number, y: number) {
    this.detAt = { x, y }
    this.detEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }

  hide() {
    this.clearTimers()
    if (!this.shown) return
    this.shown = false
    this.form = null
    this.target = undefined
    this.tip.hidden = true
    this.txt.classList.remove('in')
    this.tagEl.classList.remove('in')
    this.caption(null)
    this.detail(null)
    this.set({ op: 0 })
    this.dim(null)
  }

  /** The tutorial's backdrop: everything but `r` darkened. Null lifts it. */
  dim(r: Rect | null) {
    if (!r) return this.dimEl.classList.remove('in')
    Object.assign(this.dimEl.style, { transform: `translate(${r.x - 6}px, ${r.y - 6}px)`, width: `${r.w + 12}px`, height: `${r.h + 12}px` })
    this.dimEl.classList.add('in')
  }

  /** The current box in screen pixels (for hit tests in tests and the near check). */
  box(): Rect {
    return { x: this.s.x.v, y: this.s.y.v, w: this.s.w.v, h: this.s.h.v }
  }

  private content(form: Form, o: ShowOptions, prev: Form | null) {
    if ((form === 'label' || form === 'scroll-hint') && o.text) {
      // The same words box updating (a guide's distance while scrolling): no fade, or it would blink.
      const keep = prev === form && this.txt.classList.contains('ac-txt') && this.txt.classList.contains('in')
      this.txt.className = keep ? 'ac-txt in' : 'ac-txt'
      this.txt.classList.toggle('busy', !!o.busy)
      this.txt.textContent = o.text
      if (o.aside) {
        const small = document.createElement('small')
        small.textContent = o.aside
        this.txt.append(small)
      }
      if (!keep) this.fadeIn(this.txt)
    } else if (form === 'scroll-hint') {
      this.txt.className = 'ac-arrow'
      this.txt.textContent = o.arrow === 'up' ? '↑' : '↓'
      this.fadeIn(this.txt)
    } else {
      this.txt.className = ''
      this.txt.textContent = ''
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
    let moving = false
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
    this.draw()
    // Stop the loop once everything rests; the next show/shift/near change starts it again.
    this.frame = moving ? requestAnimationFrame(this.tick) : 0
    if (!moving && !this.shown) this.el.hidden = true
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
    const drop = this.form === 'pointer' || ((!!this.selectionTarget || this.answerWidth > 0) && w < 42)
    const angle = drop && (dx || dy) ? Math.atan2(dy, dx) * 180 / Math.PI + 135 : 0
    st.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`
    this.tip.hidden = !this.shown || !t || (!dx && !dy) || (this.selectionTarget ? w < 100 : this.form !== 'label')
    if (!this.tip.hidden) {
      const horizontal = Math.abs(dx) * h > Math.abs(dy) * w
      const side = horizontal ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top')
      const tx = horizontal ? (dx > 0 ? x + w : x) : Math.max(x + 13, Math.min(cx + dx, x + w - 13))
      const ty = horizontal ? Math.max(y + 10, Math.min(cy + dy, y + h - 10)) : (dy > 0 ? y + h : y)
      this.tip.dataset.side = side
      this.tip.style.transform = `translate(${tx - 6}px, ${ty - 6}px) rotate(${{ top: 0, right: 90, bottom: 180, left: 270 }[side]}deg)`
    }
    st.width = `${Math.max(0, v('w'))}px`
    st.height = `${Math.max(0, v('h'))}px`
    st.borderRadius = `${Math.max(0, v('r1'))}px ${Math.max(0, v('r2'))}px ${Math.max(0, v('r3'))}px ${Math.max(0, v('r4'))}px`
    if (!this.selectionTarget && v('w') <= 18) this.answerWidth = 0
    const open = this.answerWidth ? Math.max(0, Math.min(1, (v('w') - 18) / (this.answerWidth - 18))) : 0
    st.background = this.answerWidth
      ? `color-mix(in srgb, var(--orca-popover) ${88 * open}%, rgb(var(--agent)))`
      : `rgba(var(--agent), ${Math.max(0, Math.min(1, v('fill')))})`
    this.tip.style.background = st.background
    this.tip.style.opacity = st.opacity
    if (this.selectionTarget) st.setProperty('--answer-open', String(open))
    st.opacity = String(Math.max(0, Math.min(1, v('op'))) * this.near())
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
