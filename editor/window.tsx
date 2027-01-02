/** @jsxImportSource ../vendor/react */
// A window over the review, such as the shortcuts one (keys.tsx): its overlay, title and close button, and the keys while it is open.
// One is open at a time, from the View settings menu. It is one element across renders, so its focus, scroll and text stay.
import { type MouseEvent, type ReactNode, useRef } from '../vendor/react/react.js'
import { t } from '../src/i18n'
import { h } from './diff'
import { Icon } from './icons'
import { render } from './main'
import { drawSlot, dropSlot } from './review-root'
import { Own } from './ui'

type Shown = {
  /** A `<Window>`. */
  draw(): ReactNode
  /** Every key first; true: it took it. */
  key?(e: KeyboardEvent): boolean
  dropped?(): void
}
let open: { shown: Shown; el: HTMLElement; own: ReactNode } | undefined

export function openWindow(shown: Shown) {
  dropWindow() // one that threw is still kept, for the next draw
  const el = h('div', { class: 'overlay' })
  open = { shown, el, own: <Own el={el} /> }
  render()
}
/** Without a redraw: the finish dialog takes its place (render). */
export function dropWindow() {
  const was = open
  open = undefined
  was?.shown.dropped?.()
  if (was) dropSlot(was.el) // what runs in it, such as a moving picture, ends
}
function close() {
  dropWindow()
  render()
  document.querySelector<HTMLElement>('.ac-gear')?.focus()
}
const draw = () => open && drawSlot(open.el, open.shown.draw())
export function drawWindow() {
  draw()
  if (open?.el.isConnected && !open.el.firstChild) render() // it threw: its empty overlay would cover the page
}
/** For render(): the same node while it is open, so a redraw leaves the element in its place. None when the window threw. */
export function windowDialog(): ReactNode {
  draw()
  return open?.el.firstChild ? open.own : undefined
}

/** `head` stays in place above `children`, which scroll. */
export function Window({ id, title, help, head, children }: { id: string; title: string; help: string; head?: ReactNode; children: ReactNode }) {
  const first = useRef<Element | null>(null)
  // The first press of a double-click can open this window, move its rows or hand the focus on: the rest of it never reaches another
  // button, nor takes the focus back.
  const keepButton = (e: MouseEvent) => {
    if (!e.detail || e.button) return
    const button = (e.target as Element).closest('button')
    if (e.detail === 1) first.current = button
    else if (button) {
      e.preventDefault()
      if (button !== first.current) e.stopPropagation()
    }
  }
  return (
    <div className="gh gh-submit keys-win" onMouseDownCapture={keepButton} onClickCapture={keepButton} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-help`}>
      <div className="keys-head">
        <h2 id={`${id}-title`}>{title}</h2>
        <div className="gh-hint" id={`${id}-help`}>{help}</div>
        {head}
        <button type="button" className="icon-btn" data-key={`${id}.close`} title={t('action.close')} aria-label={t('action.close')} onClick={close}><Icon name="close" /></button>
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
