/** @jsxImportSource ../vendor/react */
import { NewCodeCard, NewCodeCount, NewCodeSection, type NewCodeState } from './new-code-parts'
import { css } from './style'

const marks = [
  { path: 'src/orders/refund.ts', line: 17, code: '  const amount = input.amount ?? order.total', claim: 'An amount larger than the order is refunded.', evidence: 'const amount = input.amount ?? order.total', from: { path: 'src/orders/refund.ts', line: 17 } },
  { path: 'src/orders/refund.ts', line: 16, code: "  if (!order) throw new Error('Order not found')", claim: 'Nobody checks who asks for the refund.', evidence: 'Every order route checks its owner.', from: { path: 'AGENTS.md' } }
]
const nothing = () => {}
const list = (state: NewCodeState, shown = state.status === 'done' ? marks : []) => () => <div className="plist" style={{ width: 300 }}><style>{css}</style><NewCodeSection state={state} marks={shown} open={nothing} /></div>

export default { title: 'Review/Lines worth checking' }
export const Count = () => <><style>{css}</style><div className="file-head"><NewCodeCount path="src/orders/refund.ts" count={2} activate={nothing} /></div></>
export const Found = list({ status: 'done' })
export const Running = list({ status: 'reading' })
export const Failed = list({ status: 'failed', reason: '⁣i18n:newCode.late', retry: nothing })
export const TooLarge = list({ status: 'tooLarge' })
export const Card = () => <div className="line-card" style={{ position: 'static', display: 'grid', gap: 8 }}><style>{css}</style><NewCodeCard mark={marks[0]!}><code>{marks[0]!.evidence}</code></NewCodeCard></div>
