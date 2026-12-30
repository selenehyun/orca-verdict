/** @jsxImportSource ../vendor/react */
import { drawAnew } from './review-root'

function PeekNote({ note, warning, again }: { note: string; warning: string; again?: { text: string; press(): void } }) {
  return <>
    <span>{note}</span>
    {warning && <span className="symbol-package-note">{warning}</span>}
    {again && <button type="button" className="btn sm" onClick={again.press}>{again.text}</button>}
  </>
}
/** What is under the list of usages or definitions (symbols.ts), in the element that stays there. */
export const drawPeekNote = (foot: HTMLElement, props: Parameters<typeof PeekNote>[0]) => {
  foot.hidden = !props.note && !props.warning
  drawAnew(foot, <PeekNote {...props} />)
}
