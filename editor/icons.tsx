/** @jsxImportSource ../vendor/react */

/** Lucide's icons (ISC), those Orca shows: panel-left, refresh-cw, rotate-ccw, x and the chevrons. */
const ICONS = {
  list: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18',
  refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
  reset: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
  close: 'M18 6 6 18M6 6l12 12',
  down: 'm6 9 6 6 6-6',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6'
}
/** 16px in a 28px button, 14px beside words, 12px in a 24px button. */
export const Icon = ({ name, size = 16, className }: { name: keyof typeof ICONS; size?: 12 | 14 | 16; className?: string }) =>
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
/** The arrow of what folds, first in its button or `summary`: it turns down while that is open (style.ts). */
export const FoldArrow = () => <Icon name="right" size={14} className="fold-arrow" />
/** The same for markdown, which is built while React draws, when it cannot draw anything else. */
export function foldArrow() {
  const box = document.createElement('div')
  box.innerHTML = `<svg class="fold-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS.right}" /></svg>`
  return box.firstElementChild!
}
