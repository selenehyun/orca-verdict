// Through here: editor/main.ts already loads as many files as `orca plugin validate` reads at once.
export { endFold, pressFold, slideFold, takePress } from './fold-motion'

const play = (el: HTMLElement, from: Keyframe, duration: number) => {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([from, {}], { duration, easing: 'ease' })
}
/** A menu or popover comes in as Orca's does. For what opens it to call: with an animation in CSS, one drawn anew while it is open would come in again. */
export const appear = (el: HTMLElement, scale = 0.95) => play(el, { opacity: 0, scale, translate: '0 -8px' }, 150)
/** The same for a dialog, with the page behind it. */
export function appearDialog(overlay: HTMLElement, content = overlay.firstElementChild as HTMLElement) {
  play(overlay, { opacity: 0 }, 200)
  play(content, { scale: 0.95 }, 200)
}
