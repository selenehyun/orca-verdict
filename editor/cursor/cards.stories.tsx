/** @jsxImportSource ../../vendor/react */
import { createRef } from '../../vendor/react/react.js'
import { AskOffer, RemarkDetail, StartCard } from './cards'
import { cursorCss } from './renderer'

export default { title: 'Review/Cursor cards' }

export const Start = {
  render: () => <><style>{cursorCss}</style><aside className="ac-start in">
    <StartCard title="Where to start" rows={[{ name: 'retry.ts', title: 'src/retry.ts', reason: 'Changes the delay' }]} pick={() => {}} />
  </aside></>,
}

export const Ask = {
  render: () => <><style>{cursorCss}</style><AskOffer button={createRef()} hidden={false} ask={() => {}} /></>,
}

export const Detail = {
  render: () => <><style>{cursorCss}</style><div className="ac-det in">
    <RemarkDetail head="Quoted code" basis="return retry()" reason="The operation can run again." keys="Tab · Esc" />
  </div></>,
}
