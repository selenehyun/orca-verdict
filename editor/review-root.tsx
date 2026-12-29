/** @jsxImportSource ../vendor/react */
import { Component, createRef, type ReactNode, type ReactPortal, type RefObject } from '../vendor/react/react.js'
import { createPortal, createRoot, flushSync } from '../vendor/react/react-dom.js'

const slots = new Map<Element, RefObject<Slot | null>>()
const portals: ReactPortal[] = []
let root: ReturnType<typeof createRoot>

export function mountReviewRoot(page: ReactNode) {
  document.body.replaceChildren()
  root = createRoot(document.createDocumentFragment())
  drawSlot(document.body, page)
}

/** A failed slot retries on its next draw. The DOM of the other slots stays in place. */
class Slot extends Component<{ node: ReactNode }, { node: ReactNode; failed: boolean }> {
  state = { node: this.props.node, failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.state.node }
}

/** Keep the existing synchronous measurement and focus points, and reuse the other portals on each draw. */
export function drawSlot(target: Element, node: ReactNode) {
  const slot = slots.get(target)?.current
  if (slot) return flushSync(() => slot.setState({ node, failed: false }))
  if (node == null) return
  const ref = createRef<Slot>()
  slots.set(target, ref)
  portals.push(createPortal(<Slot ref={ref} node={node} />, target, portals.length))
  flushSync(() => root.render([...portals]))
}
