/** @jsxImportSource ../vendor/react */
import { BehaviorChange } from './behavior-change'
import { css } from './style'

export default {
  title: 'Review/Changed behavior',
  component: BehaviorChange,
  render: (args: Parameters<typeof BehaviorChange>[0]) => <>
    <style>{css}</style>
    <section className="gh changed-behavior-box" role="note"><BehaviorChange {...args} /></section>
  </>
}

export const BeforeAndAfter = {
  args: { before: 'The discount could leave a negative total.', after: 'The total stops at zero.' }
}

export const Added = {
  args: { before: '', after: 'The receipt includes the discount.' }
}

export const Removed = {
  args: { before: 'The receipt showed the old total.', after: '' }
}
