/** What a human does to a review, as a pure reducer, plus the counts the UI and status bar show. */
import { levelOf, mustLevels } from './scale'
import { DISMISS_REASONS, type Decision, type DismissReason, type ExplainRequest, type Finding, type FixVerdict, type Note, type Review } from './format'
import { t } from './i18n'
import { needsDecision } from './finding-rules'

export type Action =
  | { type: 'accept'; ids: string[]; at: string }
  | { type: 'dismiss'; ids: string[]; reason: DismissReason; text?: string; at: string }
  /** A `decide` finding: the person picks one of its options instead of accepting or dismissing. */
  | { type: 'choose'; ids: string[]; choice: string; at: string }
  /** Undo: put each finding's decision back as it was (undefined = undecided). */
  | { type: 'restore'; entries: { id: string; decision?: Decision }[] }
  | { type: 'ask'; id: string; entryId: string; text: string; at: string; handoff: boolean }
  /** "이해 안 됨" and friends: ask the agent to explain more. */
  | { type: 'request'; id: string; request: ExplainRequest }
  /** Finish: every decision is marked submitted and the review handed to the agent. */
  | { type: 'submit'; at: string }
  /** The person looked at an attached fix: 수정 확인 (`ok`) or 다시 열기 (`reopened`: the decision is no
   *  longer submitted, so the next hand-off gives the finding back to the agent). */
  | { type: 'fixVerdict'; id: string; verdict: FixVerdict; at: string }
  /** Undo of a fix verdict: the finding as it was. */
  | { type: 'replace'; finding: Finding }

export type Result = { review: Review; undo?: Action }

const withFindings = (review: Review, ids: Set<string>, fn: (f: Finding) => Finding): Review => ({
  ...review,
  findings: review.findings.map((f) => (ids.has(f.id) ? fn(f) : f))
})

export function reduce(review: Review, action: Action): Result {
  switch (action.type) {
    case 'accept':
    case 'choose':
    case 'dismiss': {
      const ids = new Set(action.ids.filter((id) => review.findings.some((f) => f.id === id)))
      if (ids.size === 0) return { review }
      const decision: Decision =
        action.type === 'accept'
          ? { state: 'accepted', at: action.at }
          : action.type === 'choose'
            ? { state: 'accepted', choice: action.choice, at: action.at }
            : { state: 'dismissed', reason: action.reason, ...(action.text ? { text: action.text } : {}), at: action.at }
      const undo: Action = {
        type: 'restore',
        entries: review.findings.filter((f) => ids.has(f.id)).map((f) => ({ id: f.id, decision: f.decision }))
      }
      return { review: withFindings(review, ids, (f) => ({ ...f, decision })), undo }
    }
    case 'restore': {
      const by = new Map(action.entries.map((e) => [e.id, e.decision]))
      return {
        review: withFindings(review, new Set(by.keys()), (f) => {
          const { decision: _drop, ...rest } = f
          const d = by.get(f.id)
          return d ? { ...rest, decision: d } : rest
        })
      }
    }
    case 'ask': {
      const text = action.text.trim()
      if (!text) return { review }
      return {
        review: withFindings(review, new Set([action.id]), (f) => ({
          ...f,
          thread: [...f.thread, { id: action.entryId, from: 'human', text, at: action.at, handoff: action.handoff }]
        }))
      }
    }
    case 'request':
      return {
        review: withFindings(review, new Set([action.id]), (f) => ({
          ...f,
          explain: { ...f.explain, steps: f.explain?.steps ?? [], requests: [...(f.explain?.requests ?? []), action.request] }
        }))
      }
    case 'fixVerdict': {
      const f = review.findings.find((x) => x.id === action.id)
      if (!f?.fix) return { review }
      const reopened = action.verdict === 'reopened'
      return {
        review: withFindings(review, new Set([f.id]), (x) => ({
          ...x,
          fix: { ...x.fix!, verdict: action.verdict },
          ...(reopened && x.decision ? { decision: { state: x.decision.state, ...(x.decision.reason ? { reason: x.decision.reason } : {}), ...(x.decision.text ? { text: x.decision.text } : {}), ...(x.decision.choice ? { choice: x.decision.choice } : {}), at: action.at } } : {})
        })),
        undo: { type: 'replace', finding: f }
      }
    }
    case 'replace':
      return { review: withFindings(review, new Set([action.finding.id]), () => action.finding) }
    case 'submit':
      return {
        review: {
          ...review,
          status: 'submitted',
          findings: review.findings.map((f) => (f.decision ? { ...f, decision: { ...f.decision, submitted: true } } : f))
        }
      }
  }
}

export type FindingState = 'undecided' | 'accepted' | 'dismissed' | 'question' | 'answered'
export function findingState(f: Finding): FindingState {
  if (f.decision) return f.decision.state
  const last = f.thread.at(-1)
  if (last?.from === 'human' && last.handoff !== false) return 'question'
  if (f.thread.some((e) => e.from === 'agent')) return 'answered'
  return 'undecided'
}
export const STATE_ICON: Record<FindingState, string> = {
  undecided: '○',
  accepted: '✓',
  dismissed: '✕',
  question: '?',
  answered: '•'
}

/** List and J/K order: the review scale's rank (most important first), then the files' order, then line. */
export function orderFindings(review: Review): Finding[] {
  const fileIndex = new Map(review.files.map((f, i) => [f.path, i]))
  return [...review.findings].sort(
    (a, b) =>
      levelOf(review, a.severity).rank - levelOf(review, b.severity).rank ||
      (fileIndex.get(a.file) ?? 0) - (fileIndex.get(b.file) ?? 0) ||
      a.line - b.line
  )
}

/** The next undecided finding after `fromId` in list order, wrapping; undefined when all are decided. */
export function nextUndecided(review: Review, fromId?: string): Finding | undefined {
  const order = orderFindings(review)
  const start = order.findIndex((f) => f.id === fromId)
  for (let i = 1; i <= order.length; i++) {
    const f = order[(start + i + order.length) % order.length]
    if (!f.decision && needsDecision(f)) return f
  }
  return undefined
}

export function progress(review: Review) {
  // Findings seen outside the change are listed, never decided: they are not counted.
  const own = review.findings.filter(needsDecision)
  const decided = own.filter((f) => f.decision).length
  const total = own.length
  // "남음" counts the scale's critical levels (blocking, P0, must…); a scale without one has no such count.
  const must = mustLevels(review)
  const blockingLeft = own.filter((f) => must.some((l) => l.id === f.severity) && !f.decision).length
  const mustLabel = must.map((l) => l.label).join('·')
  const text = [t('progress.decided', { decided, total }), ...(must.length ? [t('progress.left', { label: mustLabel, n: blockingLeft })] : [])].join(' · ')
  return { decided, total, blockingLeft, mustLabel, text }
}

export const reasonLabel = (r: DismissReason) => t(`reason.${r}`)

/** The finish screen's numbers. `openedFiles` are the finding-free files the person expanded. */
export function finishSummary(review: Review, openedFiles: ReadonlySet<string>) {
  const accepted = review.findings.filter((f) => f.decision?.state === 'accepted')
  const dismissed = review.findings.filter((f) => f.decision?.state === 'dismissed')
  const byReason = Object.fromEntries(
    DISMISS_REASONS.map((r) => [r, dismissed.filter((f) => f.decision?.reason === r).length])
  ) as Record<DismissReason, number>
  const withFinding = new Set(review.findings.map((f) => f.file))
  return {
    accepted: accepted.length,
    acceptedWithSuggestion: accepted.filter((f) => f.suggestion).length,
    dismissed: dismissed.length,
    byReason,
    questions: review.findings.filter((f) => findingState(f) === 'question').length,
    comments: review.findings.reduce((n, f) => n + f.thread.filter((e) => e.from === 'human').length, 0) + review.notes.length,
    undecided: review.findings.filter((f) => !f.decision && needsDecision(f)).length,
    unopenedFiles: review.files.map((f) => f.path).filter((p) => !withFinding.has(p) && !openedFiles.has(p))
  }
}

/** A finding's status as marks and words (shown without a box): `✓ Accepted`, `◐ Fix commit a1b2c3d`. */
export function statusLine(f: Finding): string[] {
  const d = f.decision
  const st = findingState(f)
  return [
    d ? (d.choice ? t('status.chosen', { choice: d.choice }) : d.state === 'accepted' ? t('status.accepted') : t('status.dismissed', { reason: reasonLabel(d.reason ?? 'false-positive') })) + (d.text ? ` — ${d.text}` : '') + (d.submitted ? t('status.submitted') : '') : '',
    st === 'question' ? t('status.question') : st === 'answered' ? t('status.answered') : '',
    f.fix ? (f.fix.commit ? t('status.fix', { hash: f.fix.commit.slice(0, 7) }) : t('status.fixUncommitted')) : ''
  ].filter(Boolean)
}

/** Which submission this is: the submitted decisions. A handoff with the same key is not made again. */
export const submissionKey = (r: Review) =>
  r.findings
    .filter((f) => f.decision?.submitted)
    // A reopened fix makes it a new submission: the finding goes back to the agent.
    .map((f) => `${f.id}:${f.decision!.state}${f.fix?.verdict === 'reopened' ? `:reopened@${f.fix.at ?? ''}` : ''}`)
    .sort()
    .join(',')

/** What pressing send now would hand over, against the last hand-off's key (`sent`): `changed` counts the
 *  findings whose decision differs. The agent always gets the whole review file; the count is for the button. */
export function resend(r: Review, sent: string | undefined): { key: string; changed: number } {
  const key = submissionKey(reduce(r, { type: 'submit', at: '' }).review)
  if (sent === undefined) return { key, changed: 0 }
  const [now, was] = [key, sent].map((k) => new Set(k.split(',').filter(Boolean)))
  const differ = [...now].filter((x) => !was.has(x)).concat([...was].filter((x) => !now.has(x)))
  return { key, changed: new Set(differ.map((x) => x.split(':')[0])).size }
}

/** Why a send is refused now: one is in flight, or this same set of decisions was already handed over. */
export const sendBlocked = (r: Review, sent: string | undefined, busy: boolean): 'busy' | 'same' | undefined =>
  busy ? 'busy' : sent !== undefined && resend(r, sent).key === sent ? 'same' : undefined

/** A round is over: handed to the agent, nothing new to send, and the agent reported fixes (or the review is
 *  done). Verdict then offers 다시 리뷰 요청 (a new round in the same agent session). */
export const roundDone = (r: Review): boolean =>
  !!r.handoff && r.status !== 'open' && resend(r, r.handoff.key).changed === 0 && (r.status === 'done' || r.findings.some((f) => !!f.fix))
