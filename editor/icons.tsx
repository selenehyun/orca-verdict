/** @jsxImportSource ../vendor/react */

/** Lucide's icons (ISC), those Orca shows: panel-left, refresh-cw, rotate-ccw, triangle-alert, x and the chevrons. */
export const ICONS = {
  list: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18',
  listTree: 'M21 5h-13m13 7h-8m8 7h-8M3 10a2 2 0 0 0 2 2h3M3 5v12a2 2 0 0 0 2 2h3',
  listRows: 'M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13',
  refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
  reset: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
  pullRequest: 'M7 8v8M14 6h1a4 4 0 0 1 4 4v6M14 6l2-2m-2 2 2 2M7 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm12 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  branch: 'M6 8v8m0-2a8 8 0 0 0 8-8M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM16 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  imageOff: 'M2 2l20 20M10.41 10.41a2 2 0 1 1-2.83-2.83M13.5 13.5 6 21M18 12l3 3M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59M21 15V5a2 2 0 0 0-2-2H9',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 16v-4m0-4h.01',
  warning: 'm21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3ZM12 9v4m0 4h.01',
  close: 'M18 6 6 18M6 6l12 12',
  edit: 'm13.5 6.5 4 4M4 20l4-.8L20 7l-4-4L4 15l-.8 5z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5',
  down: 'm6 9 6 6 6-6',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6'
}
/** 16px in a 28px button, 14px beside words, 12px in a 24px button. */
export const Icon = ({ name, size = 16, className }: { name: keyof typeof ICONS; size?: 12 | 14 | 16; className?: string }) =>
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
/** The arrow of what folds, first in its button or `summary`: it turns down while that is open (style.ts). */
export const FoldArrow = () => <Icon name="right" size={14} className="fold-arrow" />
