/** @jsxImportSource ../vendor/react */
import { Component, createRef, type ReactNode, type ReactPortal, type RefObject } from '../vendor/react/react.js'
import { createPortal, createRoot, flushSync } from '../vendor/react/react-dom.js'

const slots = new Map<Element, { ref: RefObject<Slot | null>; portal: ReactPortal }>()
let made = 0
let root: ReturnType<typeof createRoot>

export function mountReviewRoot(page: ReactNode) {
  document.body.replaceChildren()
  root = createRoot(document.createDocumentFragment())
  drawSlot(document.body, page)
}

/** A failed slot retries on its next draw. The DOM of the other slots stays in place. */
class Slot extends Component<{ node: ReactNode }, { node: ReactNode; given: ReactNode; failed: boolean }> {
  state = { node: this.props.node, given: this.props.node, failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  static getDerivedStateFromProps({ node }: { node: ReactNode }, { given }: { given: ReactNode }) { return node === given ? null : { node, given: node, failed: false } }
  render() { return this.state.failed ? null : this.state.node }
}

/** Keep the existing synchronous measurement and focus points, and reuse the other portals on each draw. */
export function drawSlot(target: Element, node: ReactNode) {
  const slot = slots.get(target)?.ref.current
  if (slot) return flushSync(() => slot.setState({ node, failed: false }))
  if (node == null) return
  const ref = createRef<Slot>()
  slots.set(target, { ref, portal: createPortal(<Slot ref={ref} node={node} />, target, made++) })
  drawPortals()
}
const drawPortals = () => flushSync(() => root.render(Array.from(slots.values(), ({ portal }) => portal)))

/** For a target that does not come back, such as the element of a dialog that closed. */
export function dropSlot(target: Element) {
  if (slots.delete(target)) drawPortals()
}

/** Several over each other in one slot, the last on top. One that throws leaves the others. */
export const drawLayers = (target: Element, nodes: ReactNode[]) => drawSlot(target, nodes.map((node, i) => <Slot key={i} node={node} />))
