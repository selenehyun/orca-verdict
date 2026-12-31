/** @jsxImportSource ../../vendor/react */
import { createRef } from '../../vendor/react/react.js'
import { cursorCss } from './renderer'
import { SelectionCard } from './selection-card'

export default { title: 'Review/Selection explanation', component: SelectionCard }

export const Answer = {
  render() {
    const noop = () => {}
    return <><style>{cursorCss}</style><section className="ac-selection">
      <SelectionCard told={1} state={{ changed: false, partial: false, reading: false, canRetry: true,
        content: 'Counts each item once.', saved: true, hasHistory: true, diagram: false }}
        meaning={createRef()} details={createRef()} question={noop} ask={noop} retry={noop} place={noop} />
    </section></>
  },
}
