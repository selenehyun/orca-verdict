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

/** Orca's time and curve for a list that folds. */
const SLIDE = { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
/** A row that comes or goes moves no further than this, however many come with it. */
const FAR = 160

/** Rows by name, from the top. */
type Rows = Map<string, { el: HTMLElement; at: DOMRect }>
/** How a row looks at this moment, on its way or not. `arrow`: which way its fold arrow points. */
const look = (el: HTMLElement) => {
  const arrow = el.querySelector('.fold-arrow')
  return { at: el.getBoundingClientRect(), opacity: getComputedStyle(el).opacity, arrow: arrow && getComputedStyle(arrow).rotate }
}
/** How tall the run of rows is that ends with each row `stays` does not know: from that far up it comes, or that far it goes. */
function runs(rows: Rows, stays: Rows) {
  const tall = new Map<string, number>()
  let top: number | undefined
  for (const [name, { at }] of rows) {
    if (stays.has(name)) top = undefined
    else tall.set(name, Math.min(FAR, at.bottom - (top ??= at.top)))
  }
  return tall
}
/** A picture of a row, in empty copies of what it stands in, for its styles. */
function picture(box: HTMLElement, row: HTMLElement) {
  const el = row.cloneNode(true) as HTMLElement
  let whole = el
  for (let up = row.parentElement!; ; up = up.parentElement!) {
    const around = up.cloneNode() as HTMLElement
    around.append(whole)
    whole = around
    if (up === box) break
    around.style.display = 'contents'
  }
  for (const x of [whole, ...whole.querySelectorAll('*')]) for (const { name } of [...x.attributes]) if (/^(id|role|data-(anchor|id|key|now-row|order-group|say))$/.test(name)) x.removeAttribute(name)
  whole.inert = true
  whole.ariaHidden = 'true'
  return { el, whole }
}
/** The pictures of rows on their way out of a list, by name. */
const leaving = new WeakMap<HTMLElement, Map<string, { el: HTMLElement; whole: HTMLElement }>>()

/** The rows of a list go to their new places. Call it before the draw, and what it returns after. A row with the same name in both slides over, one that
 *  is new comes out from under the row above it, and one that is gone goes back there. Returns one of the movements: while it runs, a draw glides on. */
export function glide(box: HTMLElement, selector: string, nameOf: (row: HTMLElement) => string, foldOf?: (name: string) => string | undefined): () => Animation | undefined {
  if (still() || !box.checkVisibility({ visibilityProperty: true })) return () => undefined
  const view = box.getBoundingClientRect()
  const seen = (at: DOMRect) => at.height > 0 && at.bottom > view.top && at.top < view.bottom
  const read = (): Rows => new Map(Array.from(box.querySelectorAll<HTMLElement>(selector), (el) => [nameOf(el), { el, at: el.getBoundingClientRect() }]))
  const was = read(), out = leaving.get(box) ?? new Map()
  leaving.set(box, out)
  const old = new Map(Array.from(out, ([name, { el }]) => [name, look(el)]))
  // Pictured now: the draw may empty what it takes away.
  const pictures = new Map<string, ReturnType<typeof picture>>()
  for (const [name, { el, at }] of was) if (seen(at)) (old.set(name, look(el)), pictures.set(name, picture(box, el)))
  return () => {
    let last: Animation | undefined
    const play = (el: Element, from: Keyframe, to: Keyframe = {}, timing: KeyframeAnimationOptions = SLIDE) => (last = el.animate([from, to], { ...timing, id: 'glide' }))
    // A list may keep its rows: they start again from where they were.
    for (const { el } of was.values()) for (const a of el.isConnected ? el.getAnimations() : []) if (a.id === 'glide') a.cancel()
    const now = read(), from = runs(now, was), to = runs(was, now)
    // Pictures are cut off at the list's edges as the list is, and not in it: there they would make the list longer.
    const edges = { position: 'absolute', left: `${box.offsetLeft}px`, top: `${box.offsetTop}px`, width: `${box.clientWidth}px`, height: `${box.clientHeight}px`, padding: '0', overflow: 'hidden', pointerEvents: 'none', background: 'none' }
    // All is read before the first one moves: a read after that lays the list out again.
    const looks = new Map(Array.from(old.keys()).filter((name) => now.has(name)).map((name) => [name, look(now.get(name)!.el)]))
    for (const [name, { el, at }] of now) {
      out.get(name)?.whole.remove()
      out.delete(name)
      const before = old.get(name)
      if (before) {
        const { at: { x, y }, opacity, arrow } = looks.get(name)!, dx = before.at.x - x, dy = before.at.y - y
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5 || opacity !== before.opacity) play(el, { opacity: before.opacity, transform: `translate(${dx}px, ${dy}px)` })
        if (arrow !== before.arrow) play(el.querySelector('.fold-arrow')!, { rotate: before.arrow! })
      } else if (seen(at)) {
        const fold = foldOf?.(name)
        const foldedAt = fold ? was.get(fold)?.at : undefined
        const place = was.get(name)?.at ?? (foldedAt && seen(foldedAt) ? foldedAt : undefined)
        play(el, place ? { transform: `translateY(${place.y - at.y}px)` } : { opacity: 0, transform: `translateY(${-from.get(name)!}px)` })
      }
    }
    for (const [name, { el, whole }] of pictures) {
      if (now.has(name)) continue
      const { at, opacity } = old.get(name)!
      out.set(name, { el, whole })
      Object.assign(whole.style, edges)
      Object.assign(el.style, { position: 'absolute', left: `${at.x - view.x}px`, top: `${at.y - view.y}px`, width: `${at.width}px`, height: `${at.height}px`, margin: '0', boxSizing: 'border-box' })
      box.after(whole)
      const fold = foldOf?.(name)
      const target = fold ? now.get(fold)?.at : undefined
      const intoFold = target && seen(target)
      if (intoFold) el.classList.add('settling-decision')
      const transform = intoFold
        ? `translate(${target.x - at.x}px, ${target.y - at.y}px) scale(0.9)`
        : `translateY(${-to.get(name)!}px)`
      const exit = { opacity: 0, transform, transformOrigin: 'top left' }
      const motion = play(el, { opacity }, exit, { ...(intoFold ? { duration: 240, easing: 'ease-in-out' } : SLIDE), fill: 'forwards' })
      const remove = () => {
        whole.remove()
        if (out.get(name)?.el === el) out.delete(name)
      }
      void motion.finished.then(remove, remove)
    }
    return last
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
    if (el && was !== null && now && now !== was && !still()) filling.set(el, el.animate([{ transform: `scaleX(${was / now})` }, {}], { duration: 300, easing: 'ease-out' }))
  }
}

/** The line under the chosen tab, its `::after`, slides over from the one chosen before. Call it before the draw, and what it returns after. */
export function slideLine(tab: () => HTMLElement | null) {
  const place = (el = tab()) => {
    if (!el) return
    const { x, y, width } = el.getBoundingClientRect(), { a, e, f } = new DOMMatrix(getComputedStyle(el, '::after').transform)
    return { x: x + e, y: y + f, width: width * a }
  }
  const was = place()
  return () => {
    const now = place()
    if (was?.width && now?.width && !still()) return tab()!.animate([{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px) scaleX(${was.width / now.width})` }, {}], { ...SLIDE, pseudoElement: '::after' })
  }
}
