import type { Agent } from './agents'
import { coded, codeOf } from './i18n'

const CLAUDE_LIMIT = /^(?:You['’]ve hit your (?:(?:5-hour|session|weekly|Opus|Sonnet|usage) )?limit|You['’]re out of usage credits)(?=$|[. ·])/i
const CODEX_LIMIT = /^You['’]ve hit your usage limit(?=\.|$)/i
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY = 86_400_000
const RETRY = 15 * 60_000
type Limit = { at?: number; until: number }
// shortcut: a model-specific quota pauses the CLI, use per-model state if the runner can choose another model.
const limits = new Map<Agent, Limit>()

/** The time in the CLI message is a wall clock time, sometimes with an explicit zone. */
function resetAt(value: string, now: number): number | undefined {
  const m = /^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+|([A-Z][a-z]{2})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(?:(\d{4})\s+)?(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s+\(([^)]+)\))?/i.exec(value)
  if (!m) return
  const [_, weekday, month, day, year, hour, minute, half, timeZone] = m
  if (+hour < 1 || +hour > 12 || Number(minute ?? 0) > 59) return
  let clock: Intl.DateTimeFormat
  try {
    clock = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
  } catch {
    return
  }
  const wall = (at: number) => {
    const parts = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, Number(value)]))
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  }
  const local = new Date(wall(now))
  const h = +hour % 12 + (half.toLowerCase() === 'pm' ? 12 : 0)
  let target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, Number(minute ?? 0))
  if (month) {
    const i = MONTHS.indexOf(month)
    if (i < 0 || +day < 1 || +day > 31) return
    target = Date.UTC(year ? +year : local.getUTCFullYear(), i, +day, h, Number(minute ?? 0))
    if (new Date(target).getUTCMonth() !== i) return
    if (!year && target < local.getTime()) target = Date.UTC(local.getUTCFullYear() + 1, i, +day, h, Number(minute ?? 0))
    if (!year && target - local.getTime() > 31 * DAY) return // usage credits reset by the month
  } else {
    if (weekday) target += ((WEEKDAYS.indexOf(weekday) - local.getUTCDay() + 7) % 7) * DAY
    if (target < local.getTime()) target += weekday ? 7 * DAY : DAY
  }
  const guess = target + now - wall(now)
  const rounded = Math.floor(guess / 60_000) * 60_000
  const at = rounded + target - wall(rounded)
  return wall(at) === target && (month || weekday || at - now <= DAY / 2) ? at : undefined
}

export const isUsageLimit = (error?: string) => codeOf(error) === 'cli.usageLimit' || codeOf(error) === 'cli.usageLimitUntil'

/** Only trust a failed turn's CLI diagnosis, never text from a successful answer or a tool. */
export function noteUsageLimit(agent: Agent, error: string, info?: unknown, now = Date.now()): string | undefined {
  const detail = info as { status?: string; rateLimitType?: string; errorCode?: string; resetsAt?: number; overageStatus?: string; isUsingOverage?: boolean } | undefined
  if (agent === 'claude' && (detail?.isUsingOverage || detail?.overageStatus === 'allowed' || detail?.overageStatus === 'allowed_warning')) return
  const structured = agent === 'codex'
    ? info === 'usageLimitExceeded'
    : detail?.status === 'rejected' && (detail.errorCode === 'credits_required' || ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet', 'overage', 'seven_day_overage_included'].includes(detail.rateLimitType ?? ''))
  const message = error.trim().replace(/^(?:claude|codex) exited \d+:\s*/i, '').replace(/^Error:\s*/i, '')
  if (!structured && !(agent === 'claude' ? CLAUDE_LIMIT.test(message) : CODEX_LIMIT.test(message) || /^(?:Your workspace is out of credits|You hit your spend cap)\b/i.test(message) || /^You['’]ve hit your usage limit for [^\n]+\. Switch to another model now,/i.test(message))) return
  const reset = Number.isFinite(detail?.resetsAt) ? detail!.resetsAt! * 1000 : undefined
  const time = /\b(?:resets|try again at)\s+([^\r\n]+)/i.exec(message)?.[1]
  const candidate = reset ?? (time ? resetAt(time, now) : undefined)
  const at = candidate !== undefined && candidate > now && candidate <= 8.64e15 ? candidate : undefined
  const known = limits.get(agent)
  if (at !== undefined || !known || known.until <= now) limits.set(agent, { at, until: Math.min(at ?? Infinity, now + RETRY) })
  return usageLimit(agent, now)
}

export function usageLimitRetryIn(agent: Agent, now = Date.now()): number {
  return Math.max(1000, (limits.get(agent)?.until ?? now + RETRY) - now)
}

export function usageLimit(agent: Agent, now = Date.now()): string | undefined {
  const limit = limits.get(agent)
  if (!limit || limit.until <= now) return
  const name = agent === 'claude' ? 'Claude' : 'Codex'
  return limit.at ? coded('cli.usageLimitUntil', { agent: name, at: limit.at }) : coded('cli.usageLimit', { agent: name })
}
