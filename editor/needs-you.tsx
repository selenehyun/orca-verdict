/** @jsxImportSource ../vendor/react */
// A question whose agent asks the person something in its terminal: the sign after the line that waits for the answer.
import type { AnswerAgentId } from '../src/format'
import { t } from '../src/i18n'
import { answerAgentName } from './github'
import { render } from './main'
import { onFrame } from './pending'

/** The terminal that asks, by question. Nothing of it is saved: the worker says it again (ask.asking, ask.replies). */
const asking = new Map<string, string>()
export const askingIn = (id: string) => asking.get(id)
/** Whether that changed. */
export function setAsking(id: string, terminalId?: string) {
  if (asking.get(id) === terminalId) return false
  if (terminalId) asking.set(id, terminalId)
  else asking.delete(id)
  return true
}
onFrame('ask.asking', ({ id, terminalId }) => { if (setAsking(id, terminalId)) render() })
// The last worker cannot say any more that one went on.
onFrame('worker.started', () => {
  if (asking.size) (asking.clear(), render())
})

/** As on the header's agent button. Said once: its words never change while it shows. */
export const NeedsYou = ({ agent }: { agent?: AnswerAgentId }) => (
  <span className="needs-you" data-say={`${answerAgentName(agent)} · ${t('agent.state.waiting')}`}><span className="agent-dot waiting" aria-hidden="true" />{t('agent.state.waiting')}</span>
)
