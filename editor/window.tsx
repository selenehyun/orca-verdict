/** @jsxImportSource ../vendor/react */
// A window over the review, such as the shortcuts one (keys.tsx): its overlay, title and close button, and the keys while it is open.
// One is open at a time, from the View settings menu or a commit of the line history (history-window.tsx). It is one element across renders, so its focus, scroll and text stay.
import type { ReactNode } from '../vendor/react/react.js'
import { createRoot, flushSync, type Root } from '../vendor/react/react-dom.js'
import { t } from '../src/i18n'
import { h } from './diff'
import { render } from './main'

type Shown = {
  /** A `<Window>`. */
  draw(): ReactNode
  /** Every key first; true: it took it. */
  key?(e: KeyboardEvent): boolean
  dropped?(): void
  /** Where the keyboard goes once it is closed: else to the View settings button, which opened it. */
  back?(): void
  /** A press beside it closes it. */
  outside?: true
}
let open: { shown: Shown; el: HTMLElement; root: Root } | undefined

export const windowOpen = () => !!open
export function openWindow(shown: Shown) {
  const el = h('div', { class: 'overlay' })
  if (shown.outside) {
    // Not the end of a selection that began inside.
    let from: EventTarget | null
    el.addEventListener('pointerdown', (e) => { from = e.target })
    el.addEventListener('click', (e) => { if (e.target === el && from === el) close() })
  }
  open = { shown, el, root: createRoot(el) }
  render()
}
/** Without a redraw: the finish dialog takes its place (render). */
export function dropWindow() {
  const was = open
  open = undefined
  was?.shown.dropped?.()
  was?.root.unmount() // what runs in it, such as a moving picture, ends
}
function close() {
  const back = open?.shown.back
  dropWindow()
  render()
  back ? back() : document.querySelector<HTMLElement>('.ac-gear')?.focus()
}
export const drawWindow = () => flushSync(() => open?.root.render(open.shown.draw()))
/** For render(). */
export function windowDialog(): HTMLElement | undefined {
  drawWindow()
  return open?.el
}

/** `head` stays in place above `children`, which scroll. */
export function Window({ id, title, help, head, className, children }: { id: string; title: string; help?: string; head?: ReactNode; /** One that takes the focus itself. */ className?: string; children: ReactNode }) {
  return (
    <div className={`gh gh-submit keys-win ${className ?? ''}`} tabIndex={className ? -1 : undefined} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={help && `${id}-help`}>
      <div className="keys-head">
        <h2 id={`${id}-title`}>{title}</h2>
        {help && <div className="gh-hint" id={`${id}-help`}>{help}</div>}
        {head}
        <button type="button" className="icon-btn" data-key={`${id}.close`} title={t('action.close')} aria-label={t('action.close')} onClick={close}>×</button>
      </div>
      {children}
    </div>
  )
}

export const isEsc = (e: KeyboardEvent) => e.key === 'Escape' && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
// On the window, in capture, and added as this module loads: before every other handler of the review's keys. While a window is open
// none of them hears a key. The page behind is inert (coverPage), so Tab stays inside.
addEventListener('keydown', (e) => {
  if (!open?.el.isConnected) return
  e.stopImmediatePropagation()
  if (open.shown.key?.(e)) return
  if (isEsc(e)) {
    e.preventDefault()
    if (!e.repeat) close()
  } else if (e.repeat && e.key === 'Enter' && (e.target as Element).matches('button')) e.preventDefault() // a held Enter presses once
}, true)
