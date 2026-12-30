/** @jsxImportSource ../vendor/react */
// Orca's tooltip for everything that has a `title`, in place of the browser's: one for the page, so a list of hundreds of rows costs
// nothing. The `title` stays what a component writes and a screen reader hears; it is empty only while the pointer is there.
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../vendor/orca-ui/orca-ui.js'
import { drawSlot } from './review-root'

let layer: HTMLElement | undefined
let shown: { el: HTMLElement; text: string } | undefined
/** What the pointer is on, with the text taken from it: the browser shows no tooltip for an empty title. A screen reader still gets it. */
let under: { el: HTMLElement; text: string } | undefined
let timer = 0
let nth = 0
/** A key or a press closed it: it stays away until the pointer moves to another control, whatever is drawn again under it. */
let quiet = false
let at = ''
const place = (e: PointerEvent) => `${e.clientX},${e.clientY}`
/** Something drew the control again while the pointer is on it, with another title or none. */
const redrawn = new MutationObserver(() => {
  const title = under?.el.getAttribute('title')
  if (!under || title === '') return
  under.text = title ?? ''
  if (title) take(under)
  else under.el.ariaDescription = null
  if (shown?.el === under.el) show(under)
})

function show(next: typeof shown) {
  clearTimeout(timer)
  if (!next && !shown) return
  const was = next ?? shown!
  shown = next?.text && !next.el.matches('[aria-haspopup][aria-expanded="true"]') ? { ...next } : undefined
  if (shown) nth++
  if (!layer) {
    layer = document.createElement('div')
    layer.style.display = 'contents'
    document.body.append(layer)
  }
  const box = was.el.getBoundingClientRect()
  drawSlot(layer,
    <TooltipProvider><Tooltip open={!!shown}>
      <TooltipTrigger asChild><i style={{ position: 'fixed', left: box.x, top: box.y, width: box.width, height: box.height, pointerEvents: 'none' }} /></TooltipTrigger>
      {/* Beside its control where that is over the page itself (a `popover`). Esc is still the review's: Radix would mark the key as used. */}
      <TooltipContent key={nth} portalContainer={was.el.closest<HTMLElement>('[popover]')} style={{ maxWidth: 'min(30rem, calc(100vw - 1rem))', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}
        onEscapeKeyDown={(e) => { e.preventDefault = () => Reflect.deleteProperty(e, 'preventDefault') }}>{was.text}</TooltipContent>
    </Tooltip></TooltipProvider>
  )
  // A redraw or a scroll may take its control away or move it.
  const follow = (now = shown) => requestAnimationFrame(() => {
    if (!now || shown !== now) return
    const { x, y } = now.el.getBoundingClientRect()
    if (x === box.x && y === box.y && now.el.isConnected) follow(now)
    else show(undefined)
  })
  follow()
}
function take({ el, text }: NonNullable<typeof under>) {
  el.title = ''
  el.ariaDescription = text === el.ariaLabel ? null : text
}
function leave() {
  redrawn.disconnect()
  if (under?.el.getAttribute('title') === '') under.el.title = under.text
  if (under) under.el.ariaDescription = null
  under = undefined
}

/** For a touch on a label whose full text doesn't fit. */
export function touchTip(e: { pointerType: string; currentTarget: HTMLElement }) {
  if (e.pointerType !== 'touch') return
  const el = e.currentTarget
  if (el.scrollWidth > el.clientWidth) show({ el, text: el.title || (under?.el === el ? under.text : '') })
}

export function wireTips() {
  addEventListener('pointerover', (e) => {
    const target = e.target as Element
    if (place(e) !== at) quiet = false
    at = place(e)
    if (e.pointerType === 'touch' || under?.el.isConnected && under.el.contains(target) && !target.closest('[title]:not([title=""])')) return
    const was = under
    leave()
    const el = target.closest<HTMLElement>('[title]:not([title=""])')
    if (!el) return quiet ? undefined : show(undefined) // drawn again under a pointer that stays: the text is the focused control's
    under = { el, text: el.title }
    take(under)
    redrawn.observe(el, { attributeFilter: ['title'] })
    if (quiet) return
    if (shown && was?.text === under.text && !was.el.isConnected) return show(under) // the same control, drawn again
    show(undefined)
    timer = setTimeout(show, 600, under)
  })
  addEventListener('pointermove', (e) => { at = place(e) }, { capture: true, passive: true })
  document.documentElement.addEventListener('pointerleave', () => (leave(), show(undefined)))
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { quiet = true }, true)
  for (const type of ['pointerdown', 'keydown', 'focusout', 'wheel', 'blur']) addEventListener(type, () => show(undefined), { capture: true, passive: true })
  // Only where Tab came from another control beside it: not when the focus goes into what a control opened or comes back, nor row by row in a list.
  const inside = (el: Element) => el.closest('[role="dialog"], [role="menu"]')
  addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement
    if (e.relatedTarget && inside(e.relatedTarget as Element) === inside(el) && el.matches('[title]:focus-visible:not(.row, .frow input)')) show({ el, text: el.title || under?.text || '' })
  }, true)
}
