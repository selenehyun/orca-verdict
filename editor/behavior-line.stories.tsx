/** @jsxImportSource ../vendor/react */
import { BehaviorLine } from './behavior-line'
import { css } from './style'

export default {
  title: 'Review/Changed behavior on a line',
  component: BehaviorLine,
  render: (args: Parameters<typeof BehaviorLine>[0]) => <><style>{css}</style><BehaviorLine {...args} /></>,
}

const place = { path: 'src/cart.ts', line: 5, side: 'new', text: 'Negative quantities count as zero.', before: 'They reduced the total.', after: 'They count as zero.', open: false } as const
export const Inline = { args: { id: 'example', place, activate() {} } }
export const BelowCode = { args: { id: 'example', place, row: true, activate() {} } }
