/** @jsxImportSource ../vendor/react */
// A question whose agent asks the person something in its terminal: the sign after the line that waits for the answer.
import type { AnswerAgentId } from '../src/format'
import { t } from '../src/i18n'
import { useSyncExternalStore } from '../vendor/react/react.js'
import { flushSync } from '../vendor/react/react-dom.js'
import { announceDrawn, answerAgentName } from './github'
import { flash } from './main'
import { focusTerminal, onFrame } from './pending'

/** The terminal that asks, by question. Nothing of it is saved: the worker says it again at each look (ask.asking, ask.replies). */
const asking = new Map<string, string>()
const signs = new Set<() => void>()
const listen = (sign: () => void) => (signs.add(sign), () => void signs.delete(sign))
const useAsking = (id: string) => useSyncExternalStore(listen, () => asking.get(id))

/** Only the signs of that question change, in place: no card is drawn again, so what is typed, selected or composed in one stays. */
export function setAsking(id: string, terminalId?: string) {
  if (asking.get(id) === terminalId) return
  if (terminalId) asking.set(id, terminalId)
  else {
    asking.delete(id)
    // Its button goes out of reach: the keyboard stays in the card.
    const held = document.activeElement?.closest('.question-session')
    held?.closest<HTMLElement>(`[data-question="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  }
  flushSync(() => signs.forEach((sign) => sign()))
  announceDrawn()
}
onFrame('ask.asking', ({ id, terminalId }) => setAsking(id, terminalId))

/** As on the header's agent button. Its place is taken from the start, unseen and out of reach (`inert`, style.ts), so that nothing moves when it comes or goes. */
const Sign = ({ on, agent }: { on: boolean; agent?: AnswerAgentId }) => (
  <span className="needs-you" inert={!on} data-say={on ? `${answerAgentName(agent)} · ${t('agent.state.waiting')}` : undefined}><span className="agent-dot waiting" aria-hidden="true" />{t('agent.state.waiting')}</span>
)
export const NeedsYou = ({ id, agent }: { id: string; agent?: AnswerAgentId }) => <Sign on={!!useAsking(id)} agent={agent} />
/** The same with the way to that terminal, for a line that has none. */
export function NeedsYouThere({ id, agent }: { id: string; agent?: AnswerAgentId }) {
  const terminalId = useAsking(id)
  return <span className="question-session" inert={!terminalId}>{' · '}<Sign on={!!terminalId} agent={agent} />{' · '}<button type="button" className="link inline" onClick={() => terminalId && focusTerminal(terminalId, flash)}>{t('ask.toSession')}</button></span>
}
