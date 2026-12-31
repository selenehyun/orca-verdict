// A file folds under its title, or comes out from under it, and the files below slide along. The layout, the focus and the folds are at their end
// at once: only what is painted moves, and only what is on screen.
import { h, type Section } from './diff'
import { lessMotion } from './github'
import { diffEl } from './main'

const MS = 150
/** `from`, `to`: where on screen the file seems to end, never below the diff. `bottom`: where it really does. `top`: its title.
 *  `picture`: of the code that is gone, from `pictureTop` down. */
type Slide = { s: Section; top: number; from: number; to: number; bottom?: number; ms: number; runs: Animation[]; picture?: HTMLElement; pictureTop: number }
let slide: Slide | undefined
/** Where a key or click ended the last one: a second press on the same title goes on from there. */
let cut: { s: Section; edge: number } | undefined

const y = (el: Element) => el.getBoundingClientRect()
function edgeOf({ from, to, runs }: Slide) {
  if (!runs.length) return from
  return from + (to - from) * (runs[0].effect!.getComputedTiming().progress ?? 1)
}
function end() {
  for (const run of slide?.runs ?? []) run.cancel()
  slide?.picture?.remove()
  slide?.s.section.style.removeProperty('position')
  slide = undefined
}
/** What stands on the code by its place on screen looks for it again, as after a scroll. */
const settled = () => diffEl.dispatchEvent(new Event('scroll'))

// What they do can measure the code, to scroll to it: nothing may be out of its place then.
for (const type of ['keydown', 'click']) addEventListener(type, () => {
  if (!slide?.runs.length) return
  const now = cut = { s: slide.s, edge: edgeOf(slide) }
  setTimeout(() => { if (cut === now) cut = undefined })
  end()
  settled()
}, { capture: true, passive: true })

/** Before the redraw that folds or opens this one file. Without a file nothing slides: several at once, or a jump. */
export function slideFold(s?: Section) {
  const edge = slide?.s === s ? slide && edgeOf(slide) : cut?.s === s ? cut?.edge : undefined
  end()
  if (!s || lessMotion() || !diffEl.clientHeight) return
  const from = Math.min(y(diffEl).bottom, edge ?? y(s.section).bottom)
  const picture = s.section.classList.contains('collapsed') ? undefined : pictureOf(s, from)
  start({ s, top: y(s.head).top, from, to: from, ms: MS, runs: [], picture, pictureTop: y(s.head).bottom })
}
/** Another redraw, or late lines and comments, while a file slides: it goes on from where it is to its new place. */
export function slideOn(redraw = false) {
  if (!slide?.runs.length || (!redraw && y(slide.s.section).bottom === slide.bottom)) return
  const { runs, ...was } = slide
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
  const box = y(section), view = y(diffEl).bottom
  x.bottom = box.bottom
  x.to = Math.min(view, box.bottom)
  // The title went elsewhere: the page moved, and nothing here is where it was.
  if (Math.abs(y(head).top - x.top) > 1 || x.to === from) return end()
  // All is read before anything moves: each look after a change would lay out every file again.
  const below: Element[] = []
  for (let el = section.nextElementSibling; el && y(el).top - box.bottom + Math.min(from, x.to) < view; el = el.nextElementSibling) below.push(el)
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
  x.runs[0].onfinish = () => (end(), settled())
}

/** What shows under the title now. Monaco draws only what is on screen, so a long file costs no more than a short one. */
function pictureOf({ section, head }: Section, bottom: number) {
  const { left, width } = y(section), top = y(head).bottom
  if (bottom <= top) return
  const picture = h('div', { class: 'fold-picture', 'aria-hidden': 'true', inert: true })
  Object.assign(picture.style, { width: `${width}px`, height: `${bottom - top}px` })
  for (const part of section.children) {
    const box = y(part)
    // A page in a frame would load again.
    if (part === head || !box.height || box.top >= bottom || box.bottom <= top || part.querySelector('iframe')) continue
    const copy = part.cloneNode(true) as HTMLElement
    for (const el of [copy, ...copy.querySelectorAll('[id], [data-anchor], [data-now]')]) for (const name of ['id', 'data-anchor', 'data-now']) el.removeAttribute(name)
    Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${box.left - left}px`, top: `${box.top - top}px`, width: `${box.width}px`, height: `${box.height}px` })
    picture.append(copy)
  }
  return picture
}
