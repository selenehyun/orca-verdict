/** @jsxImportSource ../vendor/react */
// What the zones in React share: where they are drawn (drawIn), what still makes its own elements inside them (Own), the buttons, and
// the text box of a comment, a reply or a question. docs/zones.md says who owns what.
import type { ComponentProps, MouseEvent, ReactElement, ReactNode } from '../vendor/react/react.js'
import { createElement, Fragment } from '../vendor/react/react.js'
import { createRoot, flushSync, type Root } from '../vendor/react/react-dom.js'
import { Button as OrcaButton } from '../vendor/orca-ui/orca-ui.js'
import { desk, focusKey, refused, startReason, waitsFor, wireBox } from './github'
import { mountReviewRoot } from './review-root'

export function mountReviewSlots(top: HTMLElement[], body: HTMLElement[], bottom: HTMLElement[]) {
  const slots = (nodes: HTMLElement[]) => nodes.map((el, i) => <Own key={i} el={el} />)
  mountReviewRoot(<>{slots(top)}<div className="body">{slots(body)}</div>{slots(bottom)}</>)
}

const roots = new WeakMap<Element, Root>()
const outerRoots = new WeakMap<Element, HTMLElement>()
let made = 0
let thrown: { error: unknown } | undefined
/** Draws `node` in `box`, an element that stays, at once. Each call makes new elements, as `replaceChildren` did: what gives back the
 *  focus, the text and the selection (main.ts) counts on that. Throws what a component threw, for the caller to try again. */
export const drawIn = (box: Element, node: ReactNode) => drawOver(box, node ? <Fragment key={++made}>{node}</Fragment> : null)
/** The same, but what has the key and the type it had stays the same element: for a box that is being written in (walkthrough.tsx). */
export function drawOver(box: Element, node: ReactNode) {
  let root = roots.get(box)
  if (!root) {
    if (!node) return
    roots.set(box, root = createRoot(box, { onUncaughtError: (error) => { thrown ??= { error } } }))
  }
  flushSync(() => root.render(node))
  const failed = thrown
  thrown = undefined
  if (failed) throw failed.error
}

/** A slot is leaving the page. */
export function dropDraw(box: Element) {
  roots.get(box)?.unmount()
  roots.delete(box)
  const outer = outerRoots.get(box)
  if (outer) {
    outerRoots.delete(box)
    outer.append(box) // React removes the element from the container that created it.
    dropDraw(outer)
  }
}

/** The other way round: an element of its own, to keep and to put anywhere. React hears a press only inside the box it draws in, so that box
 *  is the part's own outer element, whose own `on…` are never heard. Components are called to have it: none with hooks. */
export function elementOf({ type, props }: ReactElement<any>): HTMLElement {
  while (typeof type === 'function') ({ type, props } = (type as (props: unknown) => ReactElement<any>)(props))
  const { children, ...outer } = props
  const box = document.createElement('div')
  drawIn(box, createElement(type, outer))
  const el = box.firstElementChild as HTMLElement
  drawIn(el, children)
  outerRoots.set(el, box)
  return el
}

/** An element made without React, in its place in a component: markdown, a picture, a part that has not moved. Nothing is around it. */
export function Own({ el, onRemove }: { el: Node; onRemove?(): void }) {
  return <i hidden ref={(at) => {
    const parent = at!.parentNode!
    at!.replaceWith(el)
    return () => {
      onRemove?.()
      // A new Monaco zone can already own the history element. React still removes its old placeholder.
      if (el.parentNode === parent) (el as ChildNode).replaceWith(at!)
      else parent.appendChild(at!)
    }
  }} />
}

type Button = Omit<ComponentProps<'button'>, 'onClick' | 'ref'> & {
  ref?(el: HTMLButtonElement | null): void
  onClick(event: MouseEvent<HTMLButtonElement>): void
  /** What it sends to waits for this at the start (github.ts needs). */
  needs?: 'pr' | 'agent'
  [data: `data-${string}`]: string | boolean | undefined
}
/** github.ts `btn`: its press is its own, never one on the card around it.
 *  `disabled` is the element's alone: conversation.tsx switches it in place, and React would hold back presses by the prop it remembers. */
export function Btn({ onClick, needs, disabled, ref, orca, ...attrs }: Button & { orca?: 'ghost-muted' }) {
  const held = needs && waitsFor(needs) ? startReason(needs) : undefined
  const Control = orca ? OrcaButton : 'button'
  return <Control type="button" {...(orca && { variant: orca, size: 'xs' as const })} {...attrs} {...held} ref={(b) => { if (b) b.disabled = !!disabled; ref?.(b) }} onClick={(e) => {
    e.stopPropagation()
    if (held && refused(needs!)) return e.preventDefault()
    onClick(e)
  }} />
}
/** github.ts `busyBtn`: while its press is on its way, a spinner before its words. */
export function BusyBtn({ busy, disabled, children, ...attrs }: Button & { busy: boolean }) {
  return <Btn {...attrs} disabled={busy || disabled} aria-busy={busy ? 'true' : undefined}>{busy && <><span className="spin" aria-hidden="true" />{' '}</>}{children}</Btn>
}

/** How far the text in each box was scrolled, and that text. */
const tops = new Map<string, [number, string]>()
/** A new text box is scrolled to where the one before it was, when it holds the same text: another one opens at its start. */
export function keepScroll(ta: HTMLTextAreaElement) {
  const { boxScope, key, box } = ta.dataset
  const name = JSON.stringify([boxScope, key, box])
  const [top, text] = tops.get(name) ?? [0]
  for (const type of ['scroll', 'input']) ta.addEventListener(type, () => { if (ta.clientHeight) tops.set(name, [ta.scrollTop, ta.value]) }) // off the page it reads 0
  if (!top || text !== ta.value) return
  // Once it has a size: Monaco shows a card some frames later, or only when the page is scrolled to it.
  const shown = new ResizeObserver(() => { if (ta.clientHeight) shown.disconnect(), ta.scrollTop = top })
  shown.observe(ta)
}

/** The text box of a comment, a reply or a question. React makes the element and never touches it again: the text is the desk's, and the
 *  caret, the suggestion and the keys are github.ts `wireBox`'s. */
export function TextBox({ box, placeholder, anchor, operation, ...wiring }: { box: string; placeholder: string; anchor?: string; /** What it sends, where one key can send two things. */ operation?: string } & Parameters<typeof wireBox>[3]) {
  const focused = focusKey === box // now: React takes the box before off the page first, and its blur clears focusKey
  return <textarea className="gh-input" rows={3} aria-label={placeholder} data-anchor={anchor} data-key={box} data-box={operation} data-box-scope={desk.scope} ref={(ta) => { if (ta) wireBox(ta, box, placeholder, wiring, focused), keepScroll(ta) }} />
}
export type { ReactElement, ReactNode }
