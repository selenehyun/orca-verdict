// A file folds under its title, or comes out from under it, and the files below slide along. The layout, the focus and the folds are at their end
// at once: only what is painted moves, and only what is on screen.
import { h, type Section, sections, updateBehaviorPositions } from './diff'
import { lessMotion } from './github'
import { cursor, diffEl } from './main'

/** `from`: where on screen the file seemed to end, never below the diff. `top`: of its title. `picture`: of the code that is gone, from `pictureTop` down.
 *  `at`: where the file was as it began. */
type Slide = { s: Section; top: number; from: number; at?: string; runs: Animation[]; picture?: HTMLElement; pictureTop: number }
let slide: Slide | undefined
/** The file whose title or Viewed the person just pressed: no other one slides. */
let pressed: string | undefined
export const pressFold = (path: string) => { pressed = path }
/** Only for the redraw that asks: one that is held back or hidden shows no motion later. */
export function takePress() {
  const path = pressed
  pressed = undefined
  return path
}

const y = (el: Element) => el.getBoundingClientRect()
const where = ({ section }: Section, { left, width, bottom } = y(section)) => [left, width, bottom, diffEl.clientHeight].join()
/** Everything is at its real place at once. For what measures the code, changes it or scrolls it, before it does. `ifMoved`: only when the file or the
 *  pane is no longer as it was. */
export function endFold(ifMoved = false) {
  if (!slide || (ifMoved && where(slide.s) === slide.at)) return
  const { s, runs, picture } = slide
  slide = undefined
  for (const run of runs) run.cancel()
  picture?.remove()
  s.section.style.removeProperty('position')
  // What stands on the code by its place on screen may have looked for it on the way.
  if (runs.length) (updateBehaviorPositions(), cursor?.moved())
}
for (const type of ['keydown', 'click', 'wheel', 'touchmove', 'resize', 'visibilitychange']) addEventListener(type, () => endFold(), { capture: true, passive: true })
// By the scrollbar, a finger or our own code. The scroll of the press itself is told a frame later, with the file still in its place.
document.addEventListener('scroll', (e) => { if (e.target === diffEl) endFold(true) }, { capture: true, passive: true })

/** Before the redraw that folds or opens this file: it slides once that and what follows it are done, still before the next frame. */
export function slideFold(s: Section) {
  if (lessMotion() || !diffEl.clientHeight) return
  const box = y(s.section), head = y(s.head)
  const from = Math.min(y(diffEl).top + diffEl.clientHeight, box.bottom)
  const picture = s.section.classList.contains('collapsed') || from <= head.bottom ? undefined : pictureOf(s, box, head.bottom, from)
  const next: Slide = slide = { s, top: head.top, from, runs: [], picture, pictureTop: head.bottom }
  queueMicrotask(() => { if (slide === next) play(next) })
}

function play(x: Slide) {
  const { s: { section, head }, picture } = x
  const box = y(section), pane = y(diffEl), view = pane.top + diffEl.clientHeight
  const to = Math.min(view, box.bottom)
  x.at = where(x.s, box)
  // The title went elsewhere: the page moved, and nothing here is where it was.
  if (Math.abs(y(head).top - x.top) > 1) return endFold()
  // All is read before anything moves: each look after a change would lay out every file again.
  const below: Element[] = []
  let last = box.bottom
  for (let el = section.nextElementSibling; el; el = el.nextElementSibling) {
    const at = y(el)
    if (at.top - box.bottom + Math.min(x.from, to) >= view) break
    below.push(el)
    last = Math.max(last, at.bottom, at.top + el.scrollHeight) // what stands out of a file counts too
  }
  // Past its end the diff would get longer for a moment, to be scrolled into and cut again: there the files, and the picture, come from as far as it reaches.
  const from = Math.min(x.from, box.bottom + pane.top + diffEl.scrollHeight - diffEl.scrollTop - last)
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
  x.runs[0].onfinish = () => endFold()
}

/** The attributes of a copy that only its look needs. By any other the page finds its boxes, drafts and buttons. */
const LOOKS = /^data-(md-|slot|suggestion|side|align)/
/** What shows from `top` to `bottom` now. Monaco draws only what is on screen, so a long file costs no more than a short one. */
function pictureOf({ section, head }: Section, { left, width }: DOMRect, top: number, bottom: number) {
  const picture = h('div', { class: 'fold-picture', 'aria-hidden': 'true', inert: true })
  picture.style.width = `${width}px`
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
