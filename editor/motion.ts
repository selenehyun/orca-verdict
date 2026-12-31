/** Reveal the finished view under one screenful of the outgoing code. */
export function coverFade(from: HTMLElement, into: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { top, left, width, height } = from.getBoundingClientRect()
  const bounds = from.closest('.diff')?.getBoundingClientRect()
  if (!height || !width || !bounds || top >= bounds.bottom || top + height <= bounds.top) return
  const copy = viewportCopy(from)
  copy.classList.add('preview-fade')
  Object.assign(copy.style, {
    position: 'fixed', zIndex: '1', pointerEvents: 'none', top: `${top}px`, left: `${left}px`,
    width: `${width}px`, height: `${height}px`,
    clipPath: `inset(${Math.max(0, bounds.top - top)}px 0 ${Math.max(0, top + height - bounds.bottom)}px 0)`,
  })
  into.after(copy)
  // Only one set of text is legible at a time.
  play([
    [copy, [{ opacity: 1 }, { opacity: 0.72, offset: 0.499 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }]],
    [into, [{ opacity: 0 }, { opacity: 0, offset: 0.499 }, { opacity: 0.72, offset: 0.5 }, { opacity: 1 }]],
  ], () => copy.remove())
}

let interrupt: (() => void) | undefined

function viewportCopy(from: HTMLElement) {
  const copy = from.cloneNode(true) as HTMLElement
  copy.removeAttribute('id')
  for (const child of copy.querySelectorAll('[id]')) child.removeAttribute('id')
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  return copy
}

function play(items: [HTMLElement, Keyframe[]][], cleanup: () => void) {
  interrupt?.()
  const animations = items.map(([el, frames]) => el.animate(frames, { duration: 150, easing: 'ease' }))
  const input = new AbortController()
  const finish = () => {
    if (input.signal.aborted) return
    input.abort()
    for (const animation of animations) animation.cancel()
    cleanup()
    if (interrupt === finish) interrupt = undefined
  }
  interrupt = finish
  for (const event of ['pointerdown', 'keydown', 'scroll', 'wheel']) addEventListener(event, finish, { capture: true, signal: input.signal })
  void animations[0]!.finished.then(finish, finish)
}

const growth = '--review-card-growth'
let registered = false

/** The card edge and both Monaco panes move from the same value on every paint. */
export function prepareCardOpen(chip: HTMLElement, lines: number, title?: Element | null) {
  // shortcut: skip 5,000-line files, revisit after measuring a smaller viewport copy.
  if (lines >= 5000 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const host = chip.closest<HTMLElement>('.host'), track = host?.parentElement
  const view = host?.closest('.diff')?.getBoundingClientRect()
  if (!host || !track || !view) return
  interrupt?.()
  const before = chip.getBoundingClientRect(), at = host.getBoundingClientRect()
  const start = title?.getBoundingClientRect()
  if (before.top < view.top || before.bottom >= Math.min(at.bottom, view.bottom)) return
  const copy = viewportCopy(host)
  return (card: HTMLElement, title?: HTMLElement | null) => {
    if (!host.contains(card)) return
    const end = host.getBoundingClientRect(), after = card.getBoundingClientRect()
    const distance = after.bottom - before.bottom
    if (distance < 1 || Math.abs(end.top - at.top) > 1 || Math.abs(end.width - at.width) > 1 || Math.abs(after.top - before.top) > 8) return
    if (!registered) {
      CSS.registerProperty({ name: growth, syntax: '<length>', inherits: true, initialValue: '0px' })
      registered = true
    }
    const offset = `var(${growth})`
    const layer = document.createElement('div'), edge = document.createElement('div')
    layer.className = 'card-motion-copy'
    layer.inert = true
    layer.setAttribute('aria-hidden', 'true')
    Object.assign(layer.style, { position: 'fixed', inset: '0', clipPath: `inset(${view.top}px 0 ${innerHeight - view.bottom}px 0)`, pointerEvents: 'none', zIndex: '2' })
    Object.assign(copy.style, {
      position: 'fixed', inset: 'auto', top: `${at.top}px`, left: `${at.left}px`, width: `${at.width}px`, height: `${at.height}px`,
      clipPath: `inset(${before.bottom - at.top}px 0 0)`, translate: `0 ${offset}`,
    })
    Object.assign(edge.style, {
      position: 'fixed', left: `${after.left}px`, top: `${before.bottom - 1}px`, width: `${after.width}px`,
      height: '1px', background: 'var(--orca-border)', translate: `0 ${offset}`,
    })
    layer.append(copy, edge)
    track.append(layer)
    const clip = host.style.clipPath
    host.style.clipPath = `inset(${Math.max(0, view.top - end.top)}px 0 max(0px, calc(${end.bottom - before.bottom}px - ${offset})) 0)`
    const items: [HTMLElement, Keyframe[]][] = [[track, [{ [growth]: '0px' }, { [growth]: `${distance}px` }]]]
    if (title && start) {
      const to = title.getBoundingClientRect()
      const dx = start.left - to.left, dy = start.top - to.top
      if (Math.abs(dx) <= 64 && Math.abs(dy) <= 24) items.push([title, [{ translate: `${dx}px ${dy}px` }, {}]])
    }
    play(items, () => { host.style.clipPath = clip; layer.remove() })
  }
}
