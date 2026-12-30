/** @jsxImportSource ../vendor/react */
import { Component, createRef, Fragment, type ReactElement, type ReactNode, type ReactPortal, type RefObject } from '../vendor/react/react.js'
import { createPortal, createRoot, flushSync } from '../vendor/react/react-dom.js'

const slots = new Map<Element, { ref: RefObject<Slot | null>; portal: ReactPortal }>()
let made = 0
let root: ReturnType<typeof createRoot>

export function mountReviewRoot(page: ReactNode) {
  document.body.replaceChildren()
  root = createRoot(document.createDocumentFragment())
  drawSlot(document.body, page)
}

const threw = new WeakSet<object>()
/** Whether nothing of `node` is on the page, as it threw in its slot. */
export const broke = (node: ReactElement) => threw.has(node)
/** A failed slot retries on its next draw. The DOM of the other slots stays in place. */
class Slot extends Component<{ node: ReactNode }, { node: ReactNode; given: ReactNode; failed: boolean }> {
  state = { node: this.props.node, given: this.props.node, failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { threw.add(this.state.node as object) }
  static getDerivedStateFromProps({ node }: { node: ReactNode }, { given }: { given: ReactNode }) { return node === given ? null : { node, given: node, failed: false } }
  render() { return this.state.failed ? null : this.state.node }
}

/** Keep the existing synchronous measurement and focus points, and reuse the other portals on each draw. */
export function drawSlot(target: Element, node: ReactNode) {
  const slot = slots.get(target)?.ref.current
  if (slot) return commit(() => slot.setState({ node, failed: false }))
  if (node == null) return
  const ref = createRef<Slot>()
  slots.set(target, { ref, portal: createPortal(<Slot ref={ref} node={node} />, target, made++) })
  drawPortals()
}
const drawPortals = () => commit(renderRoot)
const renderRoot = () => root.render(Array.from(slots.values(), ({ portal }) => portal))

let together: Set<() => void> | undefined
const commit = (change: () => void) => void (together ? together.add(change) : flushSync(change))
/** The slots that `draw` draws, in one commit: each commit goes over all slots, too much for one per file. */
export function drawTogether(draw: () => void) {
  if (together) return draw() // part of a larger one
  const changes = together = new Set()
  try {
    draw()
  } finally {
    together = undefined
    if (changes.size) flushSync(() => changes.forEach((change) => change()))
  }
}

/** The same with new elements at each draw, as `drawIn` (ui.tsx): what gives back the focus, the text and the selection (main.ts) counts on that. */
export const drawAnew = (target: Element, node: ReactNode) => drawSlot(target, node ? <Fragment key={made++}>{node}</Fragment> : null)

/** For a target that does not come back, such as the element of a dialog that closed. */
export function dropSlot(target: Element) {
  if (slots.delete(target)) drawPortals()
}

/** Each on its own: one that throws leaves the others. */
export const apart = (nodes: ReactNode[]) => nodes.map((node, i) => <Slot key={i} node={node} />)
/** The same, and one that moves among them stays the same element. Their keys are never the same. */
export const apartByKey = (nodes: ReactElement[]) => nodes.map((node) => <Slot key={node.key} node={node} />)
/** Several over each other in one slot, the last on top. */
export const drawLayers = (target: Element, nodes: ReactNode[]) => drawSlot(target, apart(nodes))
