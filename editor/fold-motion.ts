// A file folds under its title, or comes out from under it, and the files below slide along. The layout, the focus and the folds are at their end
// at once: only what is painted moves, and only what is on screen.
import { h, type Section, sections, updateBehaviorPositions } from './diff'
import { lessMotion } from './github'
import { cursor, diffEl } from './main'

const MS = 150
/** `from`, `to`: where on screen the file seems to end, never below the diff. `box`: where it really is. `top`: its title.
 *  `picture`: of the code that is gone, from `pictureTop` down. */
type Slide = { s: Section; top: number; from: number; to: number; box?: DOMRect; scroll?: number; ms: number; runs: Animation[]; picture?: HTMLElement; pictureTop: number }
let slide: Slide | undefined
/** Where a key or click ended the last one: a second press on the same title goes on from there. */
let cut: { s: Section; edge: number } | undefined
/** The file whose title or Viewed the person just pressed: no other one slides. */
let pressed: string | undefined
export const pressFold = (path: string) => { pressed = path }

const y = (el: Element) => el.getBoundingClientRect()
function edgeOf({ from, to, runs }: Slide) {
  if (!runs.length) return from
  return from + (to - from) * (runs[0].effect!.getComputedTiming().progress ?? 1)
}
function end() {
  if (!slide) return
  const { s, runs, picture } = slide
  slide = undefined
  for (const run of runs) run.cancel()
  picture?.remove()
  s.section.style.removeProperty('position')
  // What stands on the code by its place on screen may have looked for it on the way.
  if (runs.length) (updateBehaviorPositions(), cursor?.moved())
}

// What these do can measure the code or scroll it: nothing may be out of its place then.
for (const type of ['keydown', 'click', 'wheel', 'touchmove', 'resize', 'visibilitychange']) addEventListener(type, () => {
  if (!slide?.runs.length) return
  const now = cut = { s: slide.s, edge: edgeOf(slide) }
  setTimeout(() => { if (cut === now) cut = undefined })
  end()
}, { capture: true, passive: true })
// By the scrollbar, a finger or our own code. The scroll of the press itself is told a frame later.
document.addEventListener('scroll', (e) => { if (e.target === diffEl && slide?.runs.length && diffEl.scrollTop !== slide.scroll) end() }, { capture: true, passive: true })

/** Before the redraw that folds or opens these files. `still`: the opening still puts the page back. */
export function slideFold(turns: string[], still: boolean) {
  const s = turns.length === 1 && turns[0] === pressed && !still ? sections.get(pressed) : undefined
  pressed = undefined
  if (!turns.length) return
  const edge = !s ? undefined : slide?.s === s ? edgeOf(slide) : cut?.s === s ? cut.edge : undefined
  end()
  if (!s || lessMotion() || !diffEl.clientHeight) return
  const box = y(s.section), head = y(s.head)
  const from = Math.min(y(diffEl).top + diffEl.clientHeight, edge ?? box.bottom)
  const picture = s.section.classList.contains('collapsed') || from <= head.bottom ? undefined : pictureOf(s, box, head.bottom, from)
  start({ s, top: head.top, from, to: from, ms: MS, runs: [], picture, pictureTop: head.bottom })
}
/** Before a redraw, or once late lines and comments are in, while a file slides: all is at its real place at once, to be measured, and before the
 *  next frame it goes on from where it seemed to be. */
export function slideOn(redraw = false) {
  if (!slide?.runs.length) return
  const { runs, box, ...was } = slide
  if (!redraw) {
    const now = y(was.s.section)
    if (now.width !== box!.width) return end() // another width, or hidden: the picture is of the old one
    if (now.bottom === box!.bottom) return
  }
  const from = edgeOf(slide), ms = Math.max(0, was.ms - Number(runs[0].currentTime ?? 0))
  for (const run of runs) run.cancel()
  start({ ...was, from, to: from, ms, runs: [] })
}
/** Once the redraw and what follows it are done, still before the next frame. */
function start(next: Slide) {
  slide = next
  queueMicrotask(() => { if (slide === next) play(next) })
}

function play(x: Slide) {
  const { s: { section, head }, from, picture } = x
  const box = x.box = y(section), pane = y(diffEl), view = pane.top + diffEl.clientHeight
  x.scroll = diffEl.scrollTop
  x.to = Math.min(view, box.bottom)
  // The title went elsewhere: the page moved, and nothing here is where it was.
  if (Math.abs(y(head).top - x.top) > 1 || x.to === from) return end()
  // All is read before anything moves: each look after a change would lay out every file again.
  const below: Element[] = []
  let last = box.bottom
  for (let el = section.nextElementSibling; el; el = el.nextElementSibling) {
    const at = y(el)
    if (at.top - box.bottom + Math.min(from, x.to) >= view) break
    below.push(el)
    last = at.bottom
  }
  // Near its end the diff would get longer for a moment, to be scrolled into and cut again: there it is all at its place at once.
  if (below.length && last + Math.max(from, x.to) - box.bottom > pane.top + diffEl.scrollHeight - x.scroll) return end()
  if (picture && !picture.isConnected) {
    section.style.position = 'relative'
    picture.style.top = `${x.pictureTop - box.top}px`
    section.append(picture)
  }
  const bottom = picture ? x.pictureTop + parseFloat(picture.style.height) : box.bottom
  const move = (el: Element, at: (edge: number) => Keyframe) => x.runs.push(el.animate([at(from), at(x.to)], { duration: x.ms, easing: 'ease' }))
  // Outlines stand up to 2px outside.
  move(picture ?? section, (edge) => ({ clipPath: `inset(-2px -2px ${bottom - edge - 2}px)` }))
  for (const el of below) move(el, (edge) => ({ translate: `0 ${edge - box.bottom}px` }))
  x.runs[0].onfinish = end
}

/** The attributes of a copy that only its look needs. By any other the page finds its boxes, drafts and buttons. */
const LOOKS = /^data-(md-|slot|suggestion|side|align)/
/** What shows from `top` to `bottom` now. Monaco draws only what is on screen, so a long file costs no more than a short one. */
function pictureOf({ section, head }: Section, { left, width }: DOMRect, top: number, bottom: number) {
  const picture = h('div', { class: 'fold-picture', 'aria-hidden': 'true', inert: true })
  Object.assign(picture.style, { width: `${width}px`, height: `${bottom - top}px` })
  for (const part of section.children) {
    if (part === head) continue
    const box = y(part)
    // A page in a frame would load again.
    if (!box.height || box.top >= bottom || box.bottom <= top || part.querySelector('iframe')) continue
    const copy = part.cloneNode(true) as HTMLElement
    // `name`: a chosen radio button would take the choice from the real one.
    for (const el of [copy, ...copy.querySelectorAll('*')]) for (const name of el.getAttributeNames())
      if (name === 'id' || name === 'name' || (name.startsWith('data-') && !LOOKS.test(name))) el.removeAttribute(name)
    Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${box.left - left}px`, top: `${box.top - top}px`, width: `${box.width}px`, height: `${box.height}px` })
    picture.append(copy)
  }
  return picture
}
