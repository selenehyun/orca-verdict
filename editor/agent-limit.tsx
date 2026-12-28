/** @jsxImportSource ../vendor/react */
import type { AnswerAgentId } from '../src/format'
import { coded, codeOf, paramsOf, text } from '../src/i18n'
import { agentWho } from './github'
import { Own } from './ui'

const notices = new Set<string>()
export function takeLimitNotice(reason?: string) {
  if (!reason || notices.has(reason)) return
  notices.add(reason)
  return text(codeOf(reason) === 'cli.usageLimitUntil' ? coded('cli.usageLimitNotice', paramsOf(reason)) : reason)
}

export function AnswerAgent({ agent }: { agent: AnswerAgentId }) {
  return <Own el={agentWho(agent)} />
}
