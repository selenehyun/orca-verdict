/** A menu or popover comes in as Orca's does. For what opens it to call: with an animation in CSS, one drawn anew while it is open would come in again. */
export function appear(el: HTMLElement, scale = 0.95) {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ opacity: 0, scale, translate: '0 -8px' }, {}], { duration: 150, easing: 'ease' })
}
