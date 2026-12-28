// The cursor's usage record: per day and kind of cue, how often it came up and what the person did with it, and the summed time
// until they followed it. Only what the screen can tell for certain is an outcome; the rest is not known. No text ever gets in:
// a kind or outcome that is not named here is dropped. Pure: shared by the editor, the worker and the tests.
import { isGuide, type Feature } from './cue'
import { type EndReason, type Planned, readMs } from './engine'
import { answerAgentId, type AnswerAgentId } from '../format'

export const USE_KEY = 'cursor.use'
export const USE_SETTING = 'cursorUse'
const DAYS = 30
/** Longer than this the person was away. */
const MOST_MS = 60_000

export const OUTCOMES = ['shown', 'followed', 'closed', 'passed'] as const
export type Outcome = (typeof OUTCOMES)[number]
/** The kinds, each with what can be told of it besides that it came up. */
export const TOLD = {
  drag: ['followed', 'passed'],
  names: ['followed'],
  answers: ['followed'],
  'evidence.away': ['followed', 'closed', 'passed'],
  'evidence.mark': [],
  'evidence.stuck': [],
  'summary.summary': ['followed', 'closed', 'passed'],
  'summary.risk': ['followed', 'closed', 'passed'],
  'summary.test-gap': ['followed', 'closed', 'passed'],
  'next.start': ['followed', 'closed', 'passed'],
  'next.rest': [],
  'next.after': []
} as const satisfies Record<string, readonly Outcome[]>
export type Kind = keyof typeof TOLD
/** `ms`: for `followed`, since it came up. */
export type Used = { kind: Kind; outcome: Outcome; ms?: number } | { agentId: AnswerAgentId }
/** Times shown, followed, closed and passed, and the ms until followed, summed. */
export type Counts = [number, number, number, number, number]
export type Use = { v: 1; days: Record<string, Partial<Record<Kind, Counts>>>; selectionAnswers?: Record<string, Partial<Record<AnswerAgentId, number>>> }

/** Never throws, also for a kind of a remark that has no place here: the keys and the drawing ask it. */
export const tells = (kind: string, outcome: Outcome) => Object.hasOwn(TOLD, kind) && (outcome === 'shown' || (TOLD[kind as Kind] as readonly Outcome[]).includes(outcome))
export const asUse = (v: unknown): Use => ((v as Use | null)?.v === 1 && typeof (v as Use).days === 'object' ? (v as Use) : { v: 1, days: {} })
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The record with these added to `now`'s day, and without the days before the last 30. */
export function addUse(use: Use, events: readonly Used[], now: Date): Use {
  const first = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS + 1))
  const days = Object.fromEntries(Object.entries(use.days).filter(([day]) => day >= first))
  const date = dayOf(now)
  const today = { ...days[date] }
  const selectionAnswers = Object.fromEntries(Object.entries(use.selectionAnswers ?? {}).filter(([day]) => day >= first))
  const answered = { ...selectionAnswers[date] }
  for (const event of events) {
    if (!event || typeof event !== 'object') continue
    if ('agentId' in event) {
      const agent = answerAgentId(event.agentId)
      if (agent) answered[agent] = (answered[agent] ?? 0) + 1
      continue
    }
    const { kind, outcome, ms } = event
    if (!tells(kind, outcome)) continue
    const n = (today[kind] = [...(today[kind] ?? [0, 0, 0, 0, 0])] as Counts)
    n[OUTCOMES.indexOf(outcome)]!++
    if (outcome === 'followed' && Number.isFinite(ms)) n[4] += Math.round(Math.max(0, Math.min(MOST_MS, ms!)))
  }
  if (Object.keys(answered).length) selectionAnswers[date] = answered
  return { v: 1, days: { ...days, [date]: today }, ...(Object.keys(selectionAnswers).length ? { selectionAnswers } : {}) }
}

/** A feature's counts over all its kinds and the last 30 days, with the outcomes that can be told of it. `rest`: what became of
 *  these is not known; not of a kind that has nothing to follow. */
export function useOf(use: Use, f: Feature, now: Date) {
  const kinds = (Object.keys(TOLD) as Kind[]).filter((k) => k.split('.')[0] === f)
  const counts: Counts = [0, 0, 0, 0, 0]
  let rest = 0
  for (const day of Object.values(addUse(use, [], now).days)) for (const k of kinds) {
    const n = day[k]
    if (!n) continue
    n.forEach((x, i) => (counts[i]! += x))
    if (TOLD[k].length) rest += n[0] - n[1] - n[2] - n[3]
  }
  return { counts, rest, told: OUTCOMES.filter((o) => kinds.some((k) => tells(k, o))) }
}

/** What a cue counts as. None: what the person started (the guide, the walkthrough), and the pointer that goes with the start card. */
export function kindOf(c: Planned): Kind | undefined {
  if (c.source === 'tutorial' || c.source === 'walk' || c.id === 'start-finding') return undefined
  switch (c.feature) {
    case 'evidence': return c.form === 'scroll-hint' ? 'evidence.away' : c.target.kind === 'element' && ['btn.ask', 'card.actions'].includes(c.target.id) ? 'evidence.stuck' : 'evidence.mark'
    case 'summary': return `summary.${c.kind ?? 'summary'}`
    case 'next': return c.id.startsWith('rule:rest:') ? 'next.rest' : 'next.after'
    default: return c.feature
  }
}

/** Whether a cue that ended was passed by: the person scrolled away from where a guide led, or a summary went at their key or
 *  click before it could be read. Moving on to another finding is told where that happens (editor/cursor/index.ts). */
export function passedBy(c: Planned, reason: EndReason, heldMs: number): boolean {
  if (isGuide(c)) return reason === 'away'
  const acted = reason === 'input' || (reason === 'until' && c.until !== 'scroll')
  return c.feature === 'summary' && acted && heldMs < readMs(c.text)
}
