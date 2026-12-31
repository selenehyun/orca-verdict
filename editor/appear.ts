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

const ends = new Map<() => void, (e: Event) => boolean>()
const early = (e: Event) => { for (const [end, goesOn] of [...ends]) if (!goesOn(e) && ends.delete(end)) end() }
let listens = false
/** `end` is called when a press, a key, a scroll, another window size, a hidden page or a change of reduced motion comes before the motion is over, save for
 *  what `goesOn` says. The contract: `end` is called once at most, and what this returns must be called when the motion finishes or is cancelled. */
export function endsEarly(end: () => void, goesOn: (e: Event) => boolean = () => false) {
  if (!listens) {
    listens = true
    for (const type of ['pointerdown', 'click', 'keydown', 'scroll', 'resize', 'visibilitychange']) addEventListener(type, early, { capture: true, passive: true })
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', early)
  }
  ends.set(end, goesOn)
  return () => void ends.delete(end)
}
/** A motion that ends as said, at its end. Without `goesOn` nothing can be out of place in it: only reduced motion ends it. */
function alone(a: Animation, goesOn = (e: Event) => e.type !== 'change') {
  const over = endsEarly(() => a.finish(), goesOn)
  a.finished.then(over, over)
  return a
}
/** A picture of what goes away: nobody can press it, and nothing that looks for the living one finds it. */
export function hiddenCopy(el: HTMLElement, deep = true) {
  const copy = el.cloneNode(deep) as HTMLElement
  // A drawing needs its own ids: its arrows and colors go by them.
  for (const x of [copy, ...copy.querySelectorAll('*')]) for (const { name } of [...x.attributes]) if (!(name === 'id' && x instanceof SVGElement) && /^(id|role|name|for|aria-current|data-(?!md-|alert).*)$/.test(name)) x.removeAttribute(name)
  copy.inert = true
  copy.ariaHidden = 'true'
  return copy
}

const isPress = (e: Event) => ['pointerdown', 'click', 'keydown'].includes(e.type)
const isEnter = (e: Event) => e instanceof KeyboardEvent && (e.key === 'Enter' || e.key === ' ')
/** The pointer or the keyboard presses what `by` names. */
const presses = (e: Event, by: string) => (e.type === 'pointerdown' || e.type === 'click' || isEnter(e)) && !!(e.target as Element).closest?.(by)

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
    const around = hiddenCopy(up, false)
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
  by: string
  /** The pictures of rows on their way out, by name. */
  out: Map<string, { el: HTMLElement; whole: HTMLElement; move: Animation }>
  moves: Animation[]
  /** It has where it comes from. Before that nothing can go on from it. */
  placed: boolean
  leaves(row: HTMLElement): void
  /** What else ends with it. */
  with?: () => void
  end(): void
  off(): void
}
/** One list moves at a time. */
let gliding: Glide | undefined

/** The rows of a list go to their new places. A row with the same name in both slides over, one that is new comes out from under the row above it, and one
 *  that is gone goes back there. One that would start below the end of the list is there at once: it would make the list longer. */
export function glide(box: HTMLElement, rows: string, nameOf: Glide['nameOf'], by: string, redraw = false): (() => (() => void) | void) | undefined {
  if (still() || gliding?.by !== by || gliding.box !== box || !gliding.placed) endGlide()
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
  const seen = (y: number, height: number) => height > 0 && y + height > view.top && y < view.bottom
  const was = placed(named()), out: Glide['out'] = before?.out ?? new Map()
  const old = new Map(Array.from(out, ([name, { el }]) => [name, { y: el.getBoundingClientRect().y, ...look(el) }]))
  for (const [name, row] of was) if (row && seen(row.at.y, row.at.height)) old.set(name, { y: row.at.y, ...look(row.el) })
  const edges = edgesOf(box)
  const pictures = new Map<string, ReturnType<typeof picture>>()
  let left = 0, top = 0
  before?.off()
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
      me.with?.()
    },
    off: endsEarly(() => me.end(), (e) => {
      if (e.type === 'scroll') return e.target !== box || !me.placed || (Math.abs(box.scrollTop - top) < 1 && Math.abs(box.scrollLeft - left) < 1)
      // Enter from nowhere opens and folds the current row (panel.tsx).
      return presses(e, by) || (isEnter(e) && e.target === document.body)
    })
  }
  return () => {
    if (gliding !== me) return // ended before the draw
    // A list may keep its rows: they start again from where they were.
    for (const a of me.moves) a.cancel()
    const now = named()
    if (redraw && [...now.keys()].join('\n') !== [...was.keys()].join('\n')) return void me.end()
    // All that were in sight, and the new ones that can be, from the first of those on: none is lower than 16 px.
    const first = [...now.keys()].findIndex((name) => old.has(name))
    const near = first < 0 ? [] : [...now].filter(([name, el], i) => el && was.get(name) !== null && (old.has(name) || (i > first && i < first + view.height / 16))) as [string, HTMLElement][]
    const play = (el: Element, from: Keyframe, to: Keyframe = {}) => el.animate([from, to], { ...SLIDE, fill: to.transform ? 'forwards' : 'none' })
    for (const [name, { whole }] of out) if (now.has(name)) (whole.remove(), out.delete(name))
    me.moves = near.map(([, el]) => play(el, { transform: 'translateY(0)' }))
    for (const [name, el] of near) {
      const rotate = old.get(name)?.arrow, arrow = el.querySelector('.fold-arrow')
      if (rotate && arrow) me.moves.push(play(arrow, { rotate }))
    }
    const to = runs(was, now)
    for (const [name, row] of was) {
      const then = old.get(name)
      if (!row || !then || now.has(name)) continue
      // What the draw took away whole is still as it was.
      const made = pictures.get(name) ?? (row.el.firstChild && !row.el.querySelector('textarea') ? picture(box, row.el) : undefined)
      if (!made) continue
      const { el, whole } = made
      Object.assign(whole.style, edges)
      Object.assign(el.style, { position: 'absolute', left: `${row.at.x - view.x}px`, top: `${then.y - view.y}px`, width: `${row.at.width}px`, height: `${row.at.height}px`, margin: '0', boxSizing: 'border-box' })
      box.after(whole)
      out.set(name, { el, whole, move: play(el, { opacity: then.opacity }, { opacity: 0, transform: `translateY(${-to.get(name)!}px)` }) })
    }
    void Promise.allSettled([...me.moves, ...Array.from(out.values(), ({ move }) => move)].map((a) => a.finished)).then(() => gliding === me && me.end())
    return () => {
      if (gliding !== me) return
      view = box.getBoundingClientRect()
      left = box.scrollLeft
      top = box.scrollTop
      me.placed = true
      const floor = view.top - top + box.scrollHeight, rows = placed(near), from = runs(rows, was)
      near.forEach(([name], i) => {
        const { y, height, bottom } = rows.get(name)!.at, past = was.get(name), then = old.get(name)
        let dy = past || then ? (then?.y ?? past!.at.y) - y : -from.get(name)!
        if (Math.abs(dy) > view.height) dy = Math.sign(dy) * FAR
        if (bottom + dy > floor + 0.5) dy = 0
        // One that stays out of sight, or in its place, keeps still.
        if (seen(y, height) || seen(y + dy, height)) (me.moves[i]!.effect as KeyframeEffect).setKeyframes([{ transform: `translateY(${dy}px)`, ...(then ? { opacity: then.opacity } : !past && { opacity: 0 }) }, {}])
      })
    }
  }
}
/** The same list is drawn again in the middle: it glides on, if it still has the same rows. */
export const glideOn = () => gliding && glide(gliding.box, gliding.rows, gliding.nameOf, gliding.by, true)
/** `row` is about to be emptied: its picture is taken now. */
export const leaves = (row: HTMLElement) => gliding?.leaves(row)
/** All rows are in their places, and no picture is left. */
export const endGlide = () => gliding?.end()

type Fold = { button: Element; /** How much of it is in sight now, 0 to 1. */ share(): number; end(): void }
let folding: Fold | undefined
/** `part` of `box` opens or folds: `by`, its button, says which, and pressed again it turns back from where it is. What stands under the part slides, and
 *  uncovers it or covers it. Folding plays on a picture of the open box, as the box itself is small already. `list`: `box` is a row of it, and it glides
 *  (`glide`, called first). */
export function unfolds(box: HTMLElement, part: string, by: string, list?: HTMLElement): (() => () => void) | undefined {
  const button = box.querySelector<HTMLElement>(by)!, from = folding?.button === button ? folding.share() : undefined
  if (still()) return void folding?.end()
  const folds = button.ariaExpanded === 'true', scroll = box.scrollTop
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
  folding?.end()
  return () => {
    const el = copy?.el ?? box, inner = el.querySelector<HTMLElement>(part)!, below: Element[] = []
    for (let up: Element = inner; up !== el; up = up.parentElement!) for (let next = up.nextElementSibling; next; next = next.nextElementSibling) below.push(next)
    pressed?.replaceChildren(...button.cloneNode(true).childNodes)
    const moves = [el, inner, ...below].map((x) => x.animate([{ clipPath: 'none' }, {}], { ...SLIDE, fill: copy ? 'forwards' : 'none' }))
    if (copy) list ? list.after(copy.whole) : document.body.append(copy.whole)
    if (scroll) copy?.el.scrollTo(0, scroll)
    let top = NaN
    const me: Fold = folding = {
      button,
      share() {
        const done = moves[0]!.effect!.getComputedTiming().progress ?? 1
        return folds ? (from ?? 1) * (1 - done) : (from ?? 0) + (1 - (from ?? 0)) * done
      },
      end() {
        off()
        if (folding === me) folding = undefined
        for (const a of moves) a.cancel()
        copy?.whole.remove()
      }
    }
    // The list says when for its rows.
    const off = list ? () => {} : endsEarly(me.end, (e) => e.type === 'scroll' ? !(e.target as Node).contains(box) || (e.target === box && Math.abs(box.scrollTop - top) < 1) : presses(e, by))
    if (list && gliding) gliding.with = me.end
    moves[0]!.finished.then(() => folding === me && me.end(), () => {})
    return () => {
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

/** The same card at another place goes there. A press in it goes on from where it is. */
export function goes(card: () => Element | null) {
  const was = card()?.getBoundingClientRect()
  return () => {
    const el = card()
    if (!el || !was || still()) return
    for (const a of el.getAnimations()) if (a.id === 'goes') a.cancel()
    const motion = alone(el.animate([{ transform: 'none' }, {}], { ...SLIDE, duration: 240, id: 'goes' }), (e) => isPress(e) && el.contains(e.target as Node))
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
let growing: { id: string; el: HTMLElement; goes: boolean; /** Drawn once since: for its own press. */ drawn?: boolean; end(): void } | undefined
const looks = (el: HTMLElement): Look => (({ transform, opacity }) => ({ transform, opacity }))(getComputedStyle(el))
/** `el`, by its top left corner, as small as `row` and over it. `el` may be on its way. */
function small(el: HTMLElement, row: DOMRect): Look {
  const { x, y, width } = el.getBoundingClientRect(), { a, e, f } = new DOMMatrix(getComputedStyle(el).transform)
  return { transform: `translate(${row.x - x + e}px, ${row.y - y + f}px) scale(${(row.width * a) / width})`, opacity: '0' }
}
function grow(id: string, el: HTMLElement, row: HTMLElement, goes: boolean, frames: Keyframe[], options: KeyframeAnimationOptions, scroll: number) {
  el.style.transformOrigin = '0 0'
  // Not the row: the draw makes it anew.
  const list = row.closest('.plist')!, move = el.animate(frames, options)
  // Its buttons turn it back from where it is, and so does Escape.
  const off = endsEarly(() => me.end(), (e) => e.type === 'scroll' ? !(e.target as Node).contains(list) && (e.target !== el || el.scrollTop === scroll)
    : presses(e, '[data-anchor="wide.close"], .conv-wide') || (e instanceof KeyboardEvent && e.key === 'Escape'))
  const me: NonNullable<typeof growing> = growing = { id, el, goes, end() {
    off()
    if (growing === me) growing = undefined
    move.cancel()
    if (goes) el.remove()
  } }
  move.finished.then(() => growing === me && me.end(), () => {})
  return move.effect as KeyframeEffect
}
/** `row` of a list grows over the page as `el`, or from where it is on its way back. */
export function grows(id: string, el: HTMLElement, row: HTMLElement) {
  const from = growing?.id === id && growing.goes ? looks(growing.el) : undefined, at = row.getBoundingClientRect()
  growing?.end()
  return () => {
    if (still()) return
    const effect = grow(id, el, row, false, [{ transform: 'none', opacity: 0 }, {}], { ...SLIDE, duration: 240 }, 0)
    return () => effect.setKeyframes([from ?? small(el, at), { opacity: 1, offset: 0.3 }, {}])
  }
}
/** `el` goes back into `row`, as a picture: what this returns puts it there. A row out of sight takes nothing back. */
export function shrinks(id: string, el: HTMLElement, row: HTMLElement | undefined, list: HTMLElement | null | undefined) {
  const at = row?.getBoundingClientRect(), view = list?.getBoundingClientRect()
  const to = at?.width && view && at.bottom > view.top && at.top < view.bottom && !still() ? small(el, at) : undefined
  const from = growing?.el === el ? looks(el) : {}, scroll = el.scrollTop
  const copy = to && hiddenCopy(el)
  if (copy) for (const [i, box] of el.querySelectorAll('textarea').entries()) copy.querySelectorAll('textarea')[i]!.value = box.value
  growing?.end()
  return copy && (() => {
    copy.style.zIndex = '30' // the heads of the files are in front of the code again
    el.after(copy)
    grow(id, copy, row!, true, [from, { opacity: 1, offset: 0.6 }, to], { duration: 200, easing: 'ease-in-out', fill: 'forwards' }, scroll)
    if (scroll) copy.scrollTop = scroll
  })
}
export const endGrow = () => growing?.end()
/** The page is drawn: a picture on its way back stays for its own press only, as the next draw may move its row. */
export function grewOn() {
  if (growing?.goes && growing.drawn) growing.end()
  else if (growing) growing.drawn = true
}
