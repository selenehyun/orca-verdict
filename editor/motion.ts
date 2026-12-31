/** Reveal the finished view under one screenful of the outgoing code. */
export function coverFade(from: HTMLElement, into: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { top, left, width, height } = from.getBoundingClientRect()
  const bounds = from.closest('.diff')?.getBoundingClientRect()
  if (!height || !width || !bounds || top >= bounds.bottom || top + height <= bounds.top) return
  const copy = from.cloneNode(true) as HTMLElement
  for (const child of copy.querySelectorAll('[id]')) child.removeAttribute('id')
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  copy.classList.add('preview-fade')
  Object.assign(copy.style, {
    position: 'fixed', zIndex: '1', pointerEvents: 'none', top: `${top}px`, left: `${left}px`,
    width: `${width}px`, height: `${height}px`,
    clipPath: `inset(${Math.max(0, bounds.top - top)}px 0 ${Math.max(0, top + height - bounds.bottom)}px 0)`,
  })
  into.after(copy)
  const timing = { duration: 150, easing: 'ease' }
  // Only one set of text is legible at a time.
  const out = copy.animate([{ opacity: 1 }, { opacity: 0.72, offset: 0.499 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], timing)
  const enter = into.animate([{ opacity: 0 }, { opacity: 0, offset: 0.499 }, { opacity: 0.72, offset: 0.5 }, { opacity: 1 }], timing)
  const input = new AbortController()
  const finish = () => { input.abort(); out.cancel(); enter.cancel(); copy.remove() }
  for (const event of ['pointerdown', 'keydown', 'scroll', 'wheel']) addEventListener(event, finish, { capture: true, signal: input.signal })
  void out.finished.then(finish, finish)
}
