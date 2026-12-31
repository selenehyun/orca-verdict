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

/** Capture code before the swap, then fade it within the finished file's edges. */
export function coverFade(from: HTMLElement, into: HTMLElement) {
  if (still()) return
  const { top, left, width, height } = from.getBoundingClientRect()
  const diff = from.closest<HTMLElement>('.diff'), file = from.closest('.file'), track = from.parentElement
  const view = diff?.getBoundingClientRect()
  if (!height || !width || !diff || !file || !track || !view || top >= view.bottom || top + height <= view.top) return
  const copy = from.cloneNode(true) as HTMLElement
  const identifiers = ['id', 'data-anchor', 'data-key', 'data-kept', 'data-now', 'data-say']
  for (const el of [copy, ...copy.querySelectorAll(identifiers.map(name => `[${name}]`).join(','))]) {
    for (const name of identifiers) el.removeAttribute(name)
  }
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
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
    const finish = () => { input.abort(); out.cancel(); enter.cancel(); copy.remove() }
    const scrollTop = diff.scrollTop
    diff.addEventListener('scroll', () => { if (diff.scrollTop !== scrollTop) finish() }, { signal: input.signal })
    for (const event of ['pointerdown', 'keydown', 'wheel']) addEventListener(event, finish, { capture: true, signal: input.signal })
    void out.finished.then(finish, finish)
  }
}
