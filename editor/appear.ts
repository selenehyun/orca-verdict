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

function hiddenCopy(from: HTMLElement) {
  const copy = from.cloneNode(true) as HTMLElement
  const identifiers = ['id', 'data-anchor', 'data-key', 'data-kept', 'data-now', 'data-say']
  for (const el of [copy, ...copy.querySelectorAll(identifiers.map(name => `[${name}]`).join(','))]) {
    for (const name of identifiers) el.removeAttribute(name)
  }
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  return copy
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
    const finish = () => { input.abort(); out.cancel(); enter.cancel(); copy.remove() }
    const scrollTop = diff.scrollTop
    diff.addEventListener('scroll', () => { if (diff.scrollTop !== scrollTop) finish() }, { signal: input.signal })
    for (const event of ['pointerdown', 'keydown', 'wheel']) addEventListener(event, finish, { capture: true, signal: input.signal })
    void out.finished.then(finish, finish)
  }
}

let endCard: (() => void) | undefined
export const endCardMotion = () => endCard?.()

function endsEarly(animations: Animation[], cleanup: () => void) {
  const input = new AbortController()
  const finish = () => {
    if (input.signal.aborted) return
    input.abort()
    endCard = undefined
    for (const animation of animations) animation.cancel()
    cleanup()
  }
  endCard = finish
  for (const type of ['pointerdown', 'keydown', 'scroll', 'wheel', 'resize', 'pagehide', 'visibilitychange']) {
    addEventListener(type, finish, { capture: true, passive: true, signal: input.signal })
  }
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', finish, { signal: input.signal })
  void animations[0]!.finished.then(finish, finish)
}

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
    const shift = after.top - before.top
    const edgeAt = after.top + before.height
    const distance = after.bottom - edgeAt
    if (distance < 1 || Math.abs(end.width - at.width) > 1 || after.top < view.top || edgeAt >= Math.min(end.bottom, view.bottom)) return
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
      position: 'fixed', inset: 'auto', top: `${at.top + shift}px`, left: `${at.left}px`, width: `${at.width}px`, height: `${at.height}px`,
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
      const dx = start.left - to.left, dy = start.top + shift - to.top
      if (Math.abs(dx) <= 64 && Math.abs(dy) <= 24) animations.push(title.animate([{ translate: `${dx}px ${dy}px` }, {}], timing))
    }
    endsEarly(animations, () => layer.remove())
  }
}
