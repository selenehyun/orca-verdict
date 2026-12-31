/** @jsxImportSource ../vendor/react */
import { BehaviorChange, BehaviorSides } from './behavior-change'
import { css } from './style'

type Args = Parameters<typeof BehaviorSides>[0] & { split?: boolean }
const link = <button type="button" className="link">Ask</button>

export default {
  title: 'Review/Changed behavior',
  component: BehaviorSides,
  render: ({ split, ...args }: Args) => <>
    <style>{css}</style>
    <style>{`.story { --code-left: 60px; --old-w: 400px; --new-x: ${split ? 460 : 0}px; --new-w: ${split ? 400 : 800}px; margin-left: 60px; }`}</style>
    <div className="story">
      <section className={`gh behavior-lines${split ? ' split' : ''}`} role="note"><BehaviorSides {...args}>{link}</BehaviorSides></section>
    </div>
  </>
}

const both = { before: 'The discount could leave a negative total.', after: 'The total stops at zero.' }
export const Split = { args: { ...both, split: true } }
export const Unified = { args: both }
export const UnderDeletedLines = { args: { ...both, line: 6 } }
export const WithItsCode = { args: { ...both, old: { aside: false }, now: { aside: false }, split: true } }
export const BesideACommentsBar = { args: { ...both, old: { aside: false }, now: { aside: true }, split: true } }
export const Added = { args: { before: '', after: 'The receipt includes the discount.', split: true } }
export const Removed = { args: { before: 'The receipt showed the old total.', after: '', split: true } }
export const InAQuestionCard = {
  render: () => <><style>{css}</style><section className="gh gh-asked about-behavior"><BehaviorChange {...both} /></section></>
}
