import type { Section } from './diff'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const play = (el: HTMLElement, from: Keyframe, duration: number) => {
  if (!still()) el.animate([from, {}], { duration, easing: 'ease' })
}
/** A menu or popover comes in as Orca's does. For what opens it to call: with an animation in CSS, one drawn anew while it is open would come in again. */
export const appear = (el: HTMLElement, scale = 0.95) => play(el, { opacity: 0, scale, translate: '0 -8px' }, 150)
/** The same for a dialog, with the page behind it. */
export function appearDialog(overlay: HTMLElement, content = overlay.firstElementChild as HTMLElement) {
  play(overlay, { opacity: 0 }, 200)
  play(content, { scale: 0.95 }, 200)
}

// ---- From where it was to where it is: the page is drawn at its end at once, and only what is painted moves there. ----
// A motion that starts makes the browser lay the page out once more, 14 ms in a large review. So it starts right after the draw, before anything asks for
// a place, and gets where it comes from (`setKeyframes`: no layout) once the places are there: each helper is called before the draw, what it returns right
// after, and what that returns at the end.

type Early = { end(): void; goesOn(e: Event): boolean; moves(): Animation[]; /** The press that holds it, then its release. */ held?: PointerEvent }
const ends = new Set<Early>()
const endNow = (x: Early) => { if (ends.delete(x)) x.end() }
/** Still where it was last painted: a pause alone waits for the next frame, and goes on to there. */
function hold(a: Animation) {
  const at = a.currentTime
  if (at === null) return // cancelled, as a row that keeps its place
  a.pause()
  a.currentTime = at
}
/** What a click must reach. Anywhere else, as in code, a press may begin a selection or a drag, which needs all in its place at once. */
const CONTROL = 'a, button, input, label, select, summary, textarea, [role="button"]'
/** What is held ends only by the pointer that pressed, or by what has no pointer: a key, a scroll, `click()` (its `pointerId` is below 1). Once that
 *  pointer is let go, the next press counts too: another tap has another `pointerId`. */
const counts = (x: Early, e: Event) => !x.held || !(e instanceof PointerEvent) || e.pointerId < 1 || e.pointerId === x.held.pointerId
  || e.type === 'pointerdown' && x.held.type !== 'pointerdown'
const early = (e: Event) => {
  const presses = e.type === 'pointerdown' && (e as PointerEvent).button === 0 && e.target instanceof Element && e.target.closest(CONTROL)
  for (const x of [...ends]) {
    if (!counts(x, e) || x.goesOn(e)) continue
    if (!presses) endNow(x)
    // Still under the pointer until it is let go, else the click would find something else there. The click ends it.
    else for (const a of (x.held = e as PointerEvent, x.moves())) hold(a)
  }
}
const letGo = (e: Event) => { for (const x of [...ends]) if (x.held && counts(x, e)) endNow(x) }
/** The click comes first, if one does: that of a finger is sent on its own, some milliseconds after `pointerup`. A press meanwhile holds on. */
const released = (e: PointerEvent) => {
  for (const x of ends) if (x.held && counts(x, e)) {
    x.held = e
    setTimeout(() => { if (x.held === e) endNow(x) }, e.type === 'pointerup' && e.pointerType === 'touch' ? 300 : 0)
  }
}
let listens = false
/** `end` is called when a press, a key, a scroll, another window size, a hidden page or a change of reduced motion comes before the motion is over, save for
 *  what `goesOn` says. A press on a control holds `moves` still, and `end` comes with its click. The contract: `end` is called once at most, and what this
 *  returns must be called when the motion finishes or is cancelled. */
export function endsEarly(end: () => void, goesOn: (e: Event) => boolean = () => false, moves: () => Animation[] = () => []) {
  if (!listens) {
    listens = true
    for (const type of ['pointerdown', 'click', 'keydown', 'scroll', 'resize', 'visibilitychange']) addEventListener(type, early, { capture: true, passive: true })
    for (const type of ['pointerup', 'pointercancel', 'contextmenu'] as const) addEventListener(type, released, true)
    // Another window took the release: no click comes. `blur` only of the window, as a press takes the focus from what had it.
    addEventListener('blur', letGo)
    addEventListener('pointermove', (e) => { if (!e.buttons && e.pointerType !== 'touch') letGo(e) }, { capture: true, passive: true })
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', early)
  }
  const x: Early = { end, goesOn, moves }
  ends.add(x)
  return () => void ends.delete(x)
}
/** A motion that ends as said, at its end. Without `goesOn` nothing can be out of place in it: only reduced motion ends it. */
function alone(a: Animation, goesOn = (e: Event) => e.type !== 'change') {
  const over = endsEarly(() => a.finish(), goesOn, () => [a])
  a.finished.then(over, over)
  return a
}
/** A picture of what goes away: nobody can press it, and nothing that looks for the living one finds it. */
export function hiddenCopy(el: HTMLElement, copy = el.cloneNode(true) as HTMLElement) {
  for (const x of [copy, ...copy.querySelectorAll('*')]) for (const { name } of [...x.attributes]) if (/^(id|role|name|for|aria-current|data-(?!md-|(alert|align|side|slot|suggestion)$).*)$/.test(name)) x.removeAttribute(name)
  copy.inert = true
  copy.ariaHidden = 'true'
  return copy
}

/** A drawing's arrows and colors go by its ids, which a picture has not: what holds one goes at once. */
export const hasDrawing = (el: HTMLElement) => !!el.querySelector('svg [id]')

const isPress = (e: Event) => ['pointerdown', 'click', 'keydown'].includes(e.type)
const isEnter = (e: Event) => e instanceof KeyboardEvent && (e.key === 'Enter' || e.key === ' ')
/** The pointer or the keyboard has pressed what `by` names. Not from `pointerdown` on: it may be on its way itself, and is held still until the click. */
const presses = (e: Event, by: string) => (e.type === 'click' || isEnter(e)) && !!(e.target as Element).closest?.(by)

/** Orca's time and curve for a list that folds. */
const SLIDE = { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
/** A row that comes or goes moves no further than this, however many come with it. */
const FAR = 160

type Row = { el: HTMLElement; at: DOMRect }
/** Rows by name, from the top. `null`: a name that two have, so neither moves. */
type Rows = Map<string, Row | null>
/** How a row looks at this moment, on its way or not. `arrow`: which way its fold arrow points. */
const look = (el: HTMLElement) => {
  const arrow = el.querySelector('.fold-arrow')
  return { opacity: getComputedStyle(el).opacity, arrow: arrow && getComputedStyle(arrow).rotate }
}
/** How tall the run of rows is that ends with each row `stays` does not know: from that far up it comes, or that far it goes. */
function runs(rows: Rows, stays: Map<string, unknown>) {
  const tall = new Map<string, number>()
  let top: number | undefined
  for (const [name, row] of rows) {
    if (stays.has(name)) top = undefined
    else if (row) tall.set(name, Math.min(FAR, row.at.bottom - (top ??= row.at.top)))
  }
  return tall
}
/** A picture of a row, in empty copies of what it stands in, for its styles. The row may be out of the page already. */
function picture(box: HTMLElement, row: HTMLElement) {
  const el = hiddenCopy(row)
  let whole = el
  for (let up = row.parentElement ?? box; ; up = up.parentElement ?? box) {
    const around = hiddenCopy(up, up.cloneNode() as HTMLElement)
    around.append(whole)
    whole = around
    if (up === box) return { el, whole }
    around.style.display = 'contents'
  }
}

/** Pictures are cut off at the list's edges as the list is, and not in it: there they would make the list longer. */
const edgesOf = (box: HTMLElement) => ({ position: 'absolute', left: `${box.offsetLeft}px`, top: `${box.offsetTop}px`, width: `${box.clientWidth}px`, height: `${box.clientHeight}px`, padding: '0', overflow: 'hidden', pointerEvents: 'none', background: 'none' })

type Glide = {
  box: HTMLElement; rows: string; nameOf: (row: HTMLElement) => string | undefined
  /** What was pressed, as a selector: pressed again, the rows turn back from where they are. */
  by: string | undefined
  /** The pictures of rows on their way out, by name. */
  out: Map<string, { el: HTMLElement; whole: HTMLElement; move: Animation }>
  moves: Animation[]
  /** It has where it comes from. Before that nothing can go on from it. */
  placed: boolean
  leaves(row: HTMLElement): void
  /** What else ends with it. */
  with?: { moves: Animation[]; end(): void }
  end(): void
  off(): void
}
/** One list moves at a time. */
let gliding: Glide | undefined

/** The rows of a list go to their new places. A row with the same name in both slides over, one that is new comes out from under the row above it, and one
 *  that is gone goes back there. One that would start below the end of the list is there at once: it would make the list longer. */
export function glide(box: HTMLElement, rows: string, nameOf: Glide['nameOf'], by?: string, redraw = false, foldOf?: (name: string) => string | undefined): (() => (() => void) | void) | undefined {
  if (still() || !by || gliding?.by !== by || gliding.box !== box || !gliding.placed) endGlide()
  if (still()) return
  const before = gliding
  const named = () => {
    const all = new Map<string, HTMLElement | null>()
    for (const el of box.querySelectorAll<HTMLElement>(rows)) {
      const name = nameOf(el)
      if (name) all.set(name, all.has(name) ? null : el)
    }
    return all
  }
  const placed = (all: Iterable<[string, HTMLElement | null]>): Rows => new Map(Array.from(all, ([name, el]) => [name, el && { el, at: el.getBoundingClientRect() }]))
  let view = box.getBoundingClientRect()
  const atTop = !by && !box.scrollTop // a group can come in above all that were there
  const seen = (y: number, height: number) => height > 0 && y + height > view.top && y < view.bottom
  const was = placed(named()), out: Glide['out'] = before?.out ?? new Map()
  const old = new Map(Array.from(out, ([name, { el }]) => [name, { y: el.getBoundingClientRect().y, ...look(el) }]))
  for (const [name, row] of was) if (row && seen(row.at.y, row.at.height)) old.set(name, { y: row.at.y, ...look(row.el) })
  const edges = edgesOf(box)
  const pictures = new Map<string, ReturnType<typeof picture>>()
  let left = 0, top = 0
  const size = !by ? new ResizeObserver(() => {
    const { width, height } = box.getBoundingClientRect()
    if (width !== view.width || height !== view.height) me.end()
  }) : undefined
  before?.off()
  const off = endsEarly(() => me.end(), (e) => {
    if (e.type === 'scroll') return e.target !== box || !me.placed || (Math.abs(box.scrollTop - top) < 1 && Math.abs(box.scrollLeft - left) < 1)
    // Enter from nowhere opens and folds the current row (panel.tsx).
    return !!by && (presses(e, by) || (isEnter(e) && e.target === document.body))
  }, () => [...me.moves, ...Array.from(out.values(), ({ move }) => move), ...(me.with?.moves ?? [])])
  const me: Glide = gliding = {
    box, rows, nameOf, by, out, moves: before?.moves ?? [], placed: false, with: before?.with,
    leaves(row) {
      const name = nameOf(row)
      if (name && old.has(name) && !row.querySelector('textarea')) pictures.set(name, picture(box, row))
    },
    end() {
      me.off()
      if (gliding === me) gliding = undefined
      for (const a of me.moves) a.cancel()
      for (const { whole } of out.values()) whole.remove()
      out.clear()
      me.with?.end()
    },
    off() { off(); size?.disconnect() }
  }
  return () => {
    if (gliding !== me) return // ended before the draw
    // A list may keep its rows: they start again from where they were.
    for (const a of me.moves) a.cancel()
    const now = named()
    if (redraw && [...now.keys()].join('\n') !== [...was.keys()].join('\n')) return void me.end()
    // All that were in sight, and the new ones that can be, from the first of those on: none is lower than 16 px.
    const first = atTop ? 0 : [...now.keys()].findIndex((name) => old.has(name))
    const near = first < 0 ? [] : [...now].filter(([name, el], i) => el && was.get(name) !== null && (old.has(name) || (i >= first && i < first + view.height / 16))) as [string, HTMLElement][]
    const play = (el: Element, from: Keyframe, to: Keyframe = {}) => el.animate([from, to], { ...SLIDE, ...(!by && { id: 'glide' }), fill: to.transform ? 'forwards' : 'none' })
    const routed: { el: HTMLElement; target: HTMLElement; from: Keyframe; move: Animation }[] = []
    for (const [name, { whole }] of out) if (now.has(name)) (whole.remove(), out.delete(name))
    me.moves = near.map(([, el]) => play(el, { transform: 'translateY(0)' }))
    for (const [name, el] of by ? near : []) {
      const rotate = old.get(name)?.arrow, arrow = el.querySelector('.fold-arrow')
      if (rotate && arrow) me.moves.push(play(arrow, { rotate }))
    }
    const to = runs(was, now)
    for (const [name, row] of was) {
      const then = old.get(name)
      if (!row || !then || now.has(name)) continue
      const fold = foldOf?.(name)
      if (foldOf && !fold) continue
      // What the draw took away whole is still as it was.
      const made = pictures.get(name) ?? (row.el.firstChild && !row.el.querySelector('textarea') ? picture(box, row.el) : undefined)
      if (!made) continue
      const { el, whole } = made
      Object.assign(whole.style, edges)
      Object.assign(el.style, { position: 'absolute', left: `${row.at.x - view.x}px`, top: `${then.y - view.y}px`, width: `${row.at.width}px`, height: `${row.at.height}px`, margin: '0', boxSizing: 'border-box' })
      box.after(whole)
      const from = { opacity: then.opacity }
      const move = play(el, from, { opacity: 0, transform: `translateY(${-to.get(name)!}px)` })
      const target = fold ? now.get(fold) : undefined
      if (target) {
        el.classList.add('settling-decision')
        routed.push({ el, target, from, move })
      }
      out.set(name, { el, whole, move })
    }
    void Promise.allSettled([...me.moves, ...Array.from(out.values(), ({ move }) => move)].map((a) => a.finished)).then(() => gliding === me && me.end())
    return () => {
      if (gliding !== me) return
      view = box.getBoundingClientRect()
      left = box.scrollLeft
      top = box.scrollTop
      me.placed = true
      size?.observe(box)
      const floor = view.top - top + box.scrollHeight, rows = placed(near), from = runs(rows, was)
      for (const { el, target, from, move } of routed) {
        const { y, height } = target.getBoundingClientRect()
        if (seen(y, height)) {
          const dy = y - view.y - parseFloat(el.style.top)
          const effect = move.effect as KeyframeEffect
          effect.updateTiming({ duration: 240, easing: 'ease-in-out' })
          effect.setKeyframes([from, { opacity: 0, transform: `translateY(${dy}px) scale(0.9)`, transformOrigin: 'top left' }])
        }
      }
      near.forEach(([name], i) => {
        const { y, height, bottom } = rows.get(name)!.at, past = was.get(name), then = old.get(name)
        const fold = foldOf?.(name), origin = fold ? was.get(fold)?.at : undefined
        let dy = past || then ? (then?.y ?? past!.at.y) - y : origin && seen(origin.y, origin.height) ? origin.y - y : -from.get(name)!
        if (Math.abs(dy) > view.height) dy = Math.sign(dy) * FAR
        if (bottom + dy > floor + 0.5) dy = 0
        // One that stays out of sight, or in its place, keeps still.
        const visible = seen(y, height) || seen(y + dy, height)
        if (!by && (!visible || (!dy && (then?.opacity ?? (past ? '1' : '0')) === '1'))) {
          me.moves[i]!.cancel()
        } else if (visible) {
          ;(me.moves[i]!.effect as KeyframeEffect).setKeyframes([{ transform: `translateY(${dy}px)`, ...(then ? { opacity: then.opacity } : !past && { opacity: 0 }) }, {}])
        }
      })
    }
  }
}
/** The same list is drawn again in the middle: it glides on, if it still has the same rows. */
export const glideOn = () => gliding?.by ? glide(gliding.box, gliding.rows, gliding.nameOf, gliding.by, true) : void endGlide()
/** `row` is about to be emptied: its picture is taken now. */
export const leaves = (row: HTMLElement) => gliding?.leaves(row)
/** All rows are in their places, and no picture is left. */
export const endGlide = () => gliding?.end()

type Unfold = { button: Element; /** How much of it is in sight now, 0 to 1. */ share(): number; end(): void }
let unfolding: Unfold | undefined
/** `part` of `box` opens or folds: `by`, its button, says which, and pressed again it turns back from where it is. What stands under the part slides, and
 *  uncovers it or covers it. Folding plays on a picture of the open box, as the box itself is small already. `list`: `box` is a row of it, and it glides
 *  (`glide`, called first). One that scrolls, or would, opens and folds at once: its scrollbar moves what is in it, and its edge stays. */
export function unfolds(box: HTMLElement, part: string, by: string, list?: HTMLElement): (() => () => void) | undefined {
  const button = box.querySelector<HTMLElement>(by)!, from = unfolding?.button === button ? unfolding.share() : undefined
  const scrolls = () => !list && box.scrollHeight > box.clientHeight
  if (still() || scrolls()) return void unfolding?.end()
  const folds = button.ariaExpanded === 'true'
  const sizes = () => ({ y: box.getBoundingClientRect().y, whole: box.offsetHeight, part: box.querySelector<HTMLElement>(part)!.offsetHeight })
  const was = sizes(), { x, width } = box.getBoundingClientRect()
  const copy = !folds ? undefined : list ? picture(list, box) : (({ el }) => ({ el, whole: el }))({ el: hiddenCopy(box) })
  const pressed = copy?.el.querySelector<HTMLElement>(by)
  if (copy && pressed) {
    // Its button is still under the pointer or has the focus.
    const { outline, outlineOffset, background, color, borderColor } = getComputedStyle(button)
    Object.assign(pressed.style, { outline, outlineOffset, background, color, borderColor })
    const view = list?.getBoundingClientRect()
    if (list) Object.assign(copy.whole.style, edgesOf(list))
    Object.assign(copy.el.style, { ...(view ? { position: 'absolute', left: `${x - view.x}px`, top: `${was.y - view.y}px` } : { zIndex: '41', maxHeight: 'none' }), width: `${width}px`, height: `${was.whole}px`, margin: '0', boxSizing: 'border-box', pointerEvents: 'none' })
  }
  unfolding?.end()
  return () => {
    const el = copy?.el ?? box, inner = el.querySelector<HTMLElement>(part)!, below: Element[] = []
    for (let up: Element = inner; up !== el; up = up.parentElement!) for (let next = up.nextElementSibling; next; next = next.nextElementSibling) below.push(next)
    pressed?.replaceChildren(...button.cloneNode(true).childNodes)
    const moves = [el, inner, ...below].map((x) => x.animate([{ clipPath: 'none' }, {}], { ...SLIDE, fill: copy ? 'forwards' : 'none' }))
    if (copy) list ? list.after(copy.whole) : document.body.append(copy.whole)
    let top = NaN
    const me: Unfold = unfolding = {
      button,
      share() {
        const done = moves[0]!.effect!.getComputedTiming().progress ?? 1
        return folds ? (from ?? 1) * (1 - done) : (from ?? 0) + (1 - (from ?? 0)) * done
      },
      end() {
        off()
        if (unfolding === me) unfolding = undefined
        for (const a of moves) a.cancel()
        copy?.whole.remove()
      }
    }
    // The list says when for its rows.
    const off = list ? () => {} : endsEarly(me.end, (e) => e.type === 'scroll' ? !(e.target as Node).contains(box) || (e.target === box && Math.abs(box.scrollTop - top) < 1) : presses(e, by), () => moves)
    if (list && gliding) gliding.with = { moves, end: me.end }
    moves[0]!.finished.then(() => unfolding === me && me.end(), () => {})
    return () => {
      if (scrolls()) return me.end()
      const now = sizes(), whole = Math.abs(now.whole - was.whole), tall = Math.abs(now.part - was.part)
      top = box.scrollTop
      /** `hidden`: the share that is out of sight. The box's shadow and side borders stay outside its cut. */
      const at = (hidden: number): Keyframe[] => [
        { clipPath: `inset(-40px -40px ${hidden * whole || -40}px)`, ...((copy || !list) && { transform: `translateY(${hidden * (copy ? now.y - was.y : was.y - now.y)}px)` }) },
        { clipPath: `inset(0 0 ${hidden * tall}px)` },
        { transform: `translateY(${-hidden * tall}px)` }
      ]
      const first = at(1 - (from ?? (folds ? 1 : 0))), last = at(folds ? 1 : 0)
      moves.forEach((a, i) => (a.effect as KeyframeEffect).setKeyframes([first[Math.min(i, 2)]!, last[Math.min(i, 2)]!]))
    }
  }
}

const filling = new WeakMap<Element, Animation>()
/** A progress bar goes on from the length it has. Call it before the draw, and what it returns after. By its own style, as every draw asks: nothing is
 *  laid out for it. */
export function fills(bar: () => HTMLElement | null) {
  const share = (el = bar()) => el && parseFloat(el.style.width) * (filling.get(el)?.playState === 'running' ? new DOMMatrix(getComputedStyle(el).transform).a : 1)
  const was = share()
  return () => {
    const el = bar(), now = share(el)
    if (el && was !== null && now && now !== was && !still()) filling.set(el, alone(el.animate([{ transform: `scaleX(${was / now})` }, {}], { duration: 300, easing: 'ease-out' })))
  }
}

/** The mark of the chosen one slides over from the one chosen before: its pseudo-element, or its own background, as large as it is. For that a box stands in
 *  for the time it moves: `.mark` in the chosen one, which is `.marking` then and has no mark of its own (style there). `fits`: the mark is stretched
 *  along. `list`: what it scrolls in. Both places have to be whole in there, or its edge would cut the mark. */
export function slideMark(chosen: () => HTMLElement | null, pseudoElement?: '::after', fits = true, list?: HTMLElement | null) {
  const boxOf = (el: HTMLElement) => el.querySelector<HTMLElement>(':scope > .mark')
  const place = (el: HTMLElement) => {
    const { x, y, width, height } = el.getBoundingClientRect(), box = pseudoElement ? el : boxOf(el)
    if (!box) return { x, y, width, height }
    const { a, d, e, f } = new DOMMatrix(getComputedStyle(box, pseudoElement).transform)
    return { x: x + e, y: y + f, width: width * a, height: height * d }
  }
  /** The whole of it is in sight. */
  const whole = ({ x, y, width, height }: NonNullable<typeof was>) => {
    if (!list) return true
    const view = list.getBoundingClientRect(), left = view.x + list.clientLeft - 0.5, top = view.y + list.clientTop - 0.5
    return x >= left && y >= top && x + width <= left + list.clientWidth + 1 && y + height <= top + list.clientHeight + 1
  }
  const old = chosen(), was = old && place(old), starts = !!was?.width && whole(was)
  const clean = (el: HTMLElement) => (boxOf(el)?.remove(), el.classList.remove('marking'))
  return () => {
    const el = starts && !still() ? chosen() : null, going = el === old && el && boxOf(el)?.getAnimations()[0]
    if (going) return { motion: going, from() {} } // the same one is drawn again
    if (old && !pseudoElement) clean(old)
    if (!el) return
    const box = pseudoElement ? el : Object.assign(document.createElement('i'), { className: 'mark', ariaHidden: 'true' })
    if (box !== el) (el.append(box), el.classList.add('marking'))
    const motion = box.animate([{ transform: 'none' }, {}], { ...SLIDE, pseudoElement })
    const over = () => void (box !== el && box.isConnected && clean(el))
    motion.finished.then(over, over)
    // Another choice of the same group: on from there. The code, which a key scrolls too, does not carry the mark.
    const group = el.closest('[role="radiogroup"], [role="tablist"]')
    let top = NaN, left = NaN
    return {
      motion: alone(motion, (e) => isPress(e) ? !!group?.contains(e.target as Node) : e.type === 'scroll' && (!(e.target as Node).contains(el) || (e.target === list && Math.abs(list!.scrollTop - top) < 1 && Math.abs(list!.scrollLeft - left) < 1))),
      from() {
        const now = el.getBoundingClientRect()
        if (list) ({ scrollTop: top, scrollLeft: left } = list)
        if (!now.width || !whole(now)) motion.cancel()
        else (motion.effect as KeyframeEffect).setKeyframes([{ transform: `translate(${was!.x - now.x}px, ${was!.y - now.y}px)${fits ? ` scale(${was!.width / now.width}, ${was!.height / now.height})` : ''}` }, {}])
      }
    }
  }
}

/** The same card at another place goes there. A click or a key in it goes on from where it is, where the press held it. */
export function goes(card: () => Element | null) {
  const was = card()?.getBoundingClientRect()
  return () => {
    const el = card()
    if (!el || !was || still()) return
    for (const a of el.getAnimations()) if (a.id === 'goes') a.cancel()
    const motion = alone(el.animate([{ transform: 'none' }, {}], { ...SLIDE, duration: 240, id: 'goes' }), (e) => e.type !== 'pointerdown' && isPress(e) && el.contains(e.target as Node))
    return () => {
      const { x, y } = el.getBoundingClientRect()
      ;(motion.effect as KeyframeEffect).setKeyframes([{ transform: `translate(${was.x - x}px, ${was.y - y}px)` }, {}])
    }
  }
}

/** What a toast looks like. To copy every property there is takes 15 ms. */
const LOOK = 'display flex place-items align-self flex-wrap place-content gap box-sizing width height min-width min-height margin padding border-width border-style border-color border-radius background-color box-shadow color font letter-spacing text-align text-overflow white-space word-break overflow-wrap overflow opacity visibility outline outline-offset'.split(' ')
/** What is about to be taken away leaves the window at its right, as a picture in `into`. Call it before the draw, and what it returns after. It has no
 *  class, as those that are there are counted by theirs. A press leaves it alone; what moves the page or cancels it takes it away. */
export function leavesRight(el: HTMLElement, into: HTMLElement) {
  if (still()) return () => {}
  const { x, y, width, height } = el.getBoundingClientRect(), whole = hiddenCopy(el)
  const copies = [whole, ...whole.querySelectorAll<HTMLElement>('*')]
  for (const [i, from] of [el, ...el.querySelectorAll('*')].entries()) {
    const copy = copies[i]!, style = getComputedStyle(from)
    copy.removeAttribute('class')
    for (const name of LOOK) copy.style.setProperty(name, style.getPropertyValue(name))
  }
  Object.assign(whole.style, { position: 'fixed', inset: 'auto', left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, zIndex: '8', pointerEvents: 'none' })
  return () => {
    into.append(whole)
    const move = whole.animate([{}, { transform: `translateX(${innerWidth - x}px)` }], { duration: 200, easing: 'ease-in', fill: 'forwards' })
    // Over, cancelled or ended early: a cancel calls it once more.
    const gone = () => (over(), move.cancel(), whole.remove()), over = endsEarly(gone, isPress)
    move.finished.then(gone, gone)
  }
}

type Look = { transform: string; opacity: string }
/** One entry at a time goes between its row and the page. `goes`: a picture of it on its way back. */
let growing: { id: string; el: HTMLElement; goes: boolean; /** By its own press. */ drawn?: boolean; end(): void } | undefined
const looks = (el: HTMLElement): Look => (({ transform, opacity }) => ({ transform, opacity }))(getComputedStyle(el))
/** `el`, by its top left corner, as small as `row` and over it. `el` may be on its way. */
function small(el: HTMLElement, row: DOMRect): Look {
  const { x, y, width } = el.getBoundingClientRect(), { a, e, f } = new DOMMatrix(getComputedStyle(el).transform)
  return { transform: `translate(${row.x - x + e}px, ${row.y - y + f}px) scale(${(row.width * a) / width})`, opacity: '0' }
}
const cuts = new Set<object>()
/** Cut, so that the page gets no larger. Only on the way: a page that is cut looks for no picture that is still below the screen. What this returns ends it,
 *  unless another motion still needs it. */
function cut(page: HTMLElement) {
  const me = {}
  cuts.add(me)
  page.style.overflow = 'clip'
  return () => {
    cuts.delete(me)
    if (!cuts.size) page.style.overflow = ''
  }
}
/** `list`: of its row, found before the draw, which makes the row anew. */
function grow(id: string, el: HTMLElement, list: HTMLElement, goes: boolean, frames: Keyframe[], options: KeyframeAnimationOptions, scroll: number) {
  el.style.transformOrigin = '0 0'
  const uncut = cut(el.parentElement!)
  const move = el.animate(frames, options)
  // Its buttons turn it back from where it is, and so does Escape.
  const off = endsEarly(() => me.end(), (e) => e.type === 'scroll' ? !(e.target as Node).contains(list) && (e.target !== el || el.scrollTop === scroll)
    : presses(e, '[data-anchor="wide.close"], .conv-wide') || (e instanceof KeyboardEvent && e.key === 'Escape'), () => [move])
  const me: NonNullable<typeof growing> = growing = { id, el, goes, drawn: !goes, end() {
    off()
    if (growing === me) growing = undefined
    move.cancel()
    uncut()
    if (goes) el.remove()
  } }
  move.finished.then(() => growing === me && me.end(), () => {})
  return move.effect as KeyframeEffect
}
/** `row` of a list grows over the page as `el`, or from where it is on its way back. In a window so narrow that the row is the wider one, it is there at once. */
export function grows(id: string, el: HTMLElement, row: HTMLElement) {
  const from = growing?.id === id && growing.goes ? looks(growing.el) : undefined, at = row.getBoundingClientRect(), list = row.closest<HTMLElement>('.plist')!
  growing?.end()
  return () => {
    if (still()) return
    const effect = grow(id, el, list, false, [{ transform: 'none', opacity: 0 }, {}], { ...SLIDE, duration: 240 }, 0)
    return () => at.width < el.offsetWidth ? effect.setKeyframes([from ?? small(el, at), { opacity: 1, offset: 0.3 }, {}]) : growing?.end()
  }
}
/** A copy down to `bottom` only: the rest of a long one takes time and is not seen. */
function inSight(el: Element, bottom: number) {
  const copy = el.cloneNode() as HTMLElement
  if (el instanceof HTMLTextAreaElement) (copy as HTMLTextAreaElement).value = el.value
  else for (const x of el.childNodes) {
    if (x instanceof Element && x.getBoundingClientRect().top > bottom) break
    copy.append(x instanceof Element ? inSight(x, bottom) : x.cloneNode())
  }
  return copy
}
/** `el` goes back into `row`, as a picture: what this returns puts it there. A row out of sight takes nothing back. */
export function shrinks(id: string, el: HTMLElement, row: HTMLElement | undefined, list: HTMLElement | null | undefined) {
  const at = row?.getBoundingClientRect(), view = list?.getBoundingClientRect()
  const to = at?.width && at.width < el.offsetWidth && !hasDrawing(el) && view && at.bottom > view.top && at.top < view.bottom && !still() ? small(el, at) : undefined
  const from = growing?.el === el ? looks(el) : {}, scroll = el.scrollTop
  const copy = to && hiddenCopy(el, inSight(el, el.getBoundingClientRect().bottom))
  growing?.end()
  return copy && (() => {
    copy.style.zIndex = '30' // the heads of the files are in front of the code again
    el.after(copy)
    grow(id, copy, list!, true, [from, { opacity: 1, offset: 0.6 }, to], { duration: 200, easing: 'ease-in-out', fill: 'forwards' }, scroll)
    if (scroll) copy.scrollTop = scroll
  })
}
export const endGrow = () => growing?.end()
/** The page is drawn: the motion goes on through the draw of its own press only, as the next one may move its row or change what it shows. */
export function grewOn() {
  if (growing?.drawn) growing.end()
  else if (growing) growing.drawn = true
}

const ON_CODE = '.ac, .ac-tag, .ac-cap, .ac-det, .ac-ask'
let aside: { placed: boolean; end(): void } | undefined
/** Where the code was painted when a press ended the motion: the same press may turn it back from there. */
let stopped: { x: number; by: Event | undefined } | undefined
/** The list goes out at the left or comes in, and what is `beside` it goes along. That is laid out once, at its new width. `holds`: the page keeps the
 *  reading place by scrolling. Call it before the draw, what it returns with the change of the list, and what that returns at the end. `settled`: for what stands on the code by its place on screen, and may have looked for it on the way. */
export function slideAside(panel: HTMLElement, beside: HTMLElement[], opens: boolean, holds: () => boolean, settled: () => void) {
  const code = beside.find((el) => !el.hidden)
  // Where the focus is, in an answer, stays in sight.
  if (still() || !code || document.activeElement?.closest(ON_CODE)) return
  const at = () => code.getBoundingClientRect().x
  const was = stopped?.by && stopped.by === window.event ? stopped.x : at(), width = panel.offsetWidth
  aside?.end()
  return () => {
    // Its place is gone at once: until it is out of sight it only looks as if it were there.
    if (!opens) ((panel.style.visibility = 'visible'), (panel.inert = true))
    const uncut = cut(code.parentElement!)
    const moves = [panel, ...beside].map((el) => el.animate([{ transform: 'none' }, {}], SLIDE))
    // The agent's cursor and what it says stand beside a line by its place on screen: out of sight until the code has its place.
    const unseen = { opacity: 0, pointerEvents: 'none' }, away = Array.from(document.querySelectorAll(ON_CODE), (el) => el.animate([unseen, unseen], { duration: 1e6 }))
    const me: NonNullable<typeof aside> = aside = { placed: false, end() {
      off()
      if (aside === me) aside = undefined
      stopped = { x: at(), by: window.event }
      for (const a of moves) a.cancel()
      uncut()
      if (!opens) ((panel.style.visibility = ''), (panel.inert = false))
      settled()
      for (const a of away) a.cancel()
    } }
    // A press or a key ends that hold, but what the page scrolled just before is told a frame later, with all still in its place.
    const places = () => [code, panel.querySelector('.plist')].map((el) => el?.scrollTop).join()
    let pressedAt: string | undefined
    // Its button is on its way to a click with these keys, as with a press: that turns it back from where it is.
    const off = endsEarly(me.end, (e) => e.type === 'scroll' ? holds() || places() === pressedAt : (pressedAt = places(), e.type === 'keydown' && isEnter(e) && !!(e.target as Element).closest?.('[data-anchor="header.list"]')), () => moves)
    moves[0]!.finished.then(() => aside === me && me.end(), () => {})
    return () => {
      const dx = was - at(), away = opens ? 0 : -width
      me.placed = true
      if (!dx) return me.end()
      moves.forEach((a, i) => (a.effect as KeyframeEffect).setKeyframes([{ transform: `translateX(${dx + (i ? 0 : away)}px)` }, { transform: `translateX(${i ? 0 : away}px)` }]))
    }
  }
}
/** The list is there or gone for another reason than its button. */
export const endAside = () => aside?.placed && aside.end()

// ---- A file folds under its title, or comes out from under it, and the files below slide along: only what is on screen. ----

/** `from`: where on screen the file seemed to end, never below the pane. `top`: of its title. `picture`: of the code that is gone, from `pictureTop` down.
 *  `off`: of `endsEarly`. `settled`: for what stands on the code by its place on screen, and may have looked for it on the way. */
type Fold = { s: Section; pane: HTMLElement; top: number; from: number; at?: string; runs: Animation[]; picture?: HTMLElement; pictureTop: number; settled(): void; off?(): void }
let folding: Fold | undefined
/** The file whose title or Viewed the person just pressed: no other one slides. */
let pressed: string | undefined
export const pressFold = (path: string) => { pressed = path }
/** Only for the redraw that asks: one that is held back or hidden shows no motion later. */
export function takePress() {
  const path = pressed
  pressed = undefined
  return path
}

const rect = (el: Element) => el.getBoundingClientRect()
const where = ({ s, pane }: Fold, { left, width, bottom } = rect(s.section)) => [left, width, bottom, pane.clientHeight].join()
/** Everything is at its real place at once. For what measures the code, changes it or scrolls it, before it does. `ifMoved`: only when the file or the
 *  pane is no longer as it was. */
export function endFold(ifMoved = false) {
  if (!folding || (ifMoved && where(folding) === folding.at)) return
  const { s, runs, picture, settled, off } = folding
  folding = undefined
  off?.()
  for (const run of runs) run.cancel()
  picture?.remove()
  s.section.style.removeProperty('position')
  if (runs.length) settled()
}

/** Before the redraw that folds or opens this file: it slides once that and what follows it are done, still before the next frame. */
export function slideFold(s: Section, pane: HTMLElement, settled: () => void) {
  if (still() || !pane.clientHeight) return
  const box = rect(s.section), head = rect(s.head)
  const from = Math.min(rect(pane).top + pane.clientHeight, box.bottom)
  const picture = s.section.classList.contains('collapsed') || from <= head.bottom ? undefined : codePicture(s, box, head.bottom, from)
  const next: Fold = folding = { s, pane, top: head.top, from, runs: [], picture, pictureTop: head.bottom, settled }
  queueMicrotask(() => { if (folding === next) roll(next) })
}

function roll(x: Fold) {
  const { s: { section, head }, pane, picture } = x
  const box = rect(section), { top } = rect(pane), view = top + pane.clientHeight
  const to = Math.min(view, box.bottom)
  x.at = where(x, box)
  // The title went elsewhere: the page moved, and nothing here is where it was.
  if (Math.abs(rect(head).top - x.top) > 1) return endFold()
  // All is read before anything moves: each look after a change would lay out every file again.
  const below: Element[] = []
  let last = box.bottom
  for (let el = section.nextElementSibling; el; el = el.nextElementSibling) {
    const at = rect(el)
    if (at.top - box.bottom + Math.min(x.from, to) >= view) break
    below.push(el)
    last = Math.max(last, at.bottom, at.top + el.scrollHeight) // what stands out of a file counts too
  }
  // Past its end the diff would get longer for a moment, to be scrolled into and cut again: there the files, and the picture, come from as far as it reaches.
  const from = Math.min(x.from, box.bottom + top + pane.scrollHeight - pane.scrollTop - last)
  // The last bit of a long way looks like a twitch.
  if (Math.abs(from - to) <= Math.abs(x.from - to) / 5) return endFold()
  if (picture) {
    section.style.position = 'relative'
    // Without the 2px it may paint below itself: they count as its length.
    Object.assign(picture.style, { top: `${x.pictureTop - box.top}px`, height: `${from - x.pictureTop - 2}px` })
    section.append(picture)
  }
  const bottom = picture ? from - 2 : box.bottom
  const move = (el: Element, at: (edge: number) => Keyframe) => x.runs.push(el.animate([at(from), at(to)], { duration: 150, easing: 'ease' }))
  // Outlines stand up to 2px outside.
  move(picture ?? section, (edge) => ({ clipPath: `inset(-2px -2px ${bottom - edge - 2}px)` }))
  for (const el of below) move(el, (edge) => ({ translate: `0 ${edge - box.bottom}px` }))
  x.runs[0]!.onfinish = () => endFold()
  // The scroll of the press itself is told a frame later, with the file still in its place.
  x.off = endsEarly(endFold, (e) => e.type === 'scroll' && where(x) === x.at, () => x.runs)
}

/** What shows from `top` to `bottom` now. Monaco draws only what is on screen, so a long file costs no more than a short one. */
function codePicture({ section, head }: Section, { left, width }: DOMRect, top: number, bottom: number) {
  const picture = document.createElement('div')
  picture.className = 'fold-picture'
  picture.style.width = `${width}px`
  for (const part of section.children) {
    if (part === head) continue
    const box = rect(part)
    // A page in a frame would load again.
    if (!box.height || box.top >= bottom || box.bottom <= top || part.querySelector('iframe')) continue
    const copy = hiddenCopy(part as HTMLElement)
    Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${box.left - left}px`, top: `${box.top - top}px`, width: `${box.width}px`, height: `${box.height}px` })
    picture.append(copy)
  }
  return picture
}

/** Capture code before the swap, then fade it within the finished file's edges. */
export function coverFade(from: HTMLElement, into: HTMLElement) {
  if (still()) return
  const { top, left, width, height } = from.getBoundingClientRect()
  const diff = from.closest<HTMLElement>('.diff'), file = from.closest('.file'), track = from.parentElement
  const view = diff?.getBoundingClientRect()
  if (!height || !width || !diff || !file || !track || !view || top >= view.bottom || top + height <= view.top) return
  const copy = hiddenCopy(from)
  copy.classList.add('preview-fade')
  return () => {
    const bottom = Math.min(file.getBoundingClientRect().bottom, view.bottom)
    if (bottom <= Math.max(top, view.top)) return
    Object.assign(copy.style, {
      position: 'fixed', zIndex: '1', pointerEvents: 'none', top: `${top}px`, left: `${left}px`,
      width: `${width}px`, height: `${height}px`, clipPath: `inset(${Math.max(0, view.top - top)}px 0 ${Math.max(0, top + height - bottom)}px 0)`,
    })
    track.after(copy)
    const timing = { duration: 150, easing: 'ease' }
    // Only one set of text is legible at a time.
    const out = copy.animate([{ opacity: 1 }, { opacity: 0.72, offset: 0.499 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], timing)
    const enter = into.animate([{ opacity: 0 }, { opacity: 0, offset: 0.499 }, { opacity: 0.72, offset: 0.5 }, { opacity: 1 }], timing)
    const input = new AbortController()
    const finish = () => {
      if (input.signal.aborted) return
      input.abort()
      off()
      out.cancel()
      enter.cancel()
      copy.remove()
    }
    const scrollTop = diff.scrollTop
    const off = endsEarly(finish, (e) => e.type === 'scroll' && (e.target !== diff || diff.scrollTop === scrollTop), () => [out, enter])
    addEventListener('wheel', finish, { capture: true, signal: input.signal })
    void out.finished.then(finish, finish)
  }
}

let endCard: (() => void) | undefined
export const endCardMotion = () => endCard?.()

/** Open into the card's final place while the visible code follows its lower edge. */
export function prepareCardOpen(chip: HTMLElement, title?: Element | null) {
  if (still()) return
  const host = chip.closest<HTMLElement>('.host'), track = host?.parentElement
  const view = host?.closest('.diff')?.getBoundingClientRect()
  if (!host || !track || !view) return
  endCardMotion()
  const before = chip.getBoundingClientRect(), at = host.getBoundingClientRect()
  const start = title?.getBoundingClientRect()
  if (before.top < view.top || before.bottom >= Math.min(at.bottom, view.bottom)) return
  const copy = hiddenCopy(host)
  return (card: HTMLElement, title?: HTMLElement | null) => {
    if (!host.contains(card)) return
    const end = host.getBoundingClientRect(), after = card.getBoundingClientRect()
    const to = title?.getBoundingClientRect()
    const edgeAt = before.bottom
    const distance = after.bottom - edgeAt
    if (distance < 1 || Math.abs(after.top - before.top) > 8 || Math.abs(end.width - at.width) > 1 || after.top < view.top || edgeAt >= Math.min(end.bottom, view.bottom)) return
    const layer = document.createElement('div'), shade = document.createElement('div'), edge = document.createElement('div')
    layer.className = 'card-motion-copy'
    layer.inert = true
    layer.setAttribute('aria-hidden', 'true')
    Object.assign(layer.style, {
      position: 'fixed', inset: '0', contain: 'layout paint',
      clipPath: `inset(${Math.max(view.top, end.top)}px 0 ${innerHeight - Math.min(view.bottom, end.bottom)}px 0)`,
      pointerEvents: 'none', zIndex: '2',
    })
    Object.assign(copy.style, {
      position: 'fixed', inset: 'auto', top: `${at.top}px`, left: `${at.left}px`, width: `${at.width}px`, height: `${at.height}px`,
      clipPath: `inset(${before.bottom - at.top}px 0 0)`,
    })
    Object.assign(shade.style, {
      position: 'fixed', left: `${end.left}px`, top: `${edgeAt}px`, width: `${end.width}px`,
      bottom: '0', background: 'var(--orca-background)',
    })
    Object.assign(edge.style, {
      position: 'fixed', left: `${after.left - end.left}px`, top: '-1px', width: `${after.width}px`,
      height: '1px', background: 'var(--orca-border)',
    })
    // Cover the real layout visually while its controls remain pressable.
    shade.append(edge)
    layer.append(shade, copy)
    track.append(layer)
    const timing = { duration: 150, easing: 'ease' }
    const slide = [{ translate: '0 0' }, { translate: `0 ${distance}px` }]
    const animations = [copy.animate(slide, timing), shade.animate(slide, timing)]
    if (title && start && to) {
      const dx = start.left - to.left, dy = start.top - to.top
      if (Math.abs(dx) <= 64 && Math.abs(dy) <= 24) animations.push(title.animate([{ translate: `${dx}px ${dy}px` }, {}], timing))
    }
    const finish = () => {
      if (endCard !== finish) return
      off()
      endCard = undefined
      for (const animation of animations) animation.cancel()
      layer.remove()
    }
    const off = endsEarly(finish, undefined, () => animations)
    endCard = finish
    void animations[0]!.finished.then(finish, finish)
  }
}
