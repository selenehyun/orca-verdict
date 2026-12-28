/** @jsxImportSource ../vendor/react */
import type { AnswerAgentId } from '../src/format'
import { text } from '../src/i18n'
import { agentWho } from './github'
import { Own } from './ui'

const notices = new Set<string>()
export function takeLimitNotice(reason?: string) {
  if (!reason || notices.has(reason)) return
  notices.add(reason)
  return text(reason)
}

export function AnswerAgent({ agent, notice }: { agent: AnswerAgentId; notice?: string }) {
  return <><Own el={agentWho(agent)} />{notice && <div className="ac-selection-stale"><small>{notice}</small></div>}</>
}
