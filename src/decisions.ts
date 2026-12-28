/** What a human does to a review, as a pure reducer, plus the counts the UI and status bar show. */
import { SENDS, type Decision, type DiffLine, DISMISS_REASONS, type DismissReason, type ExplainRequest, type Finding, type FindingKind, type Fix, type FixVerdict, type Handoff, levelOf, mustLevels, type Note, type Review, type ReviewFile, textTag, type ThreadEntry } from './format'
import { visibleRequests } from './explain'
import { t } from './i18n'

export type Action =
  | { type: 'accept'; ids: string[]; at: string }
  | { type: 'dismiss'; ids: string[]; reason: DismissReason; text?: string; at: string }
  /** A `decide` finding: the person picks one of its options instead of accepting or dismissing. */
  | { type: 'choose'; ids: string[]; choice: string; at: string }
  | { type: 'ask'; id: string; entryId: string; text: string; at: string; handoff: boolean }
  /** "이해 안 됨" and friends: ask the agent to explain more. */
  | { type: 'requestError'; id: string; requestId: string; error: string }
  | { type: 'request'; id: string; request: ExplainRequest }
  /** Finish: every decision is marked submitted and the review handed to the agent. `send`: this press's id (newSend). */
  | { type: 'submit'; at: string; send?: string }
  /** The person looked at an attached fix: 수정 확인 (`ok`) or 다시 열기 (`reopened`: the decision is no
   *  longer submitted, so the next hand-off gives the finding back to the agent). */
  | { type: 'fixVerdict'; id: string; verdict: FixVerdict; at: string }
  | (Undo & { at: string })
/** What undo puts back, only where the finding still is as that action left it (`made`, `judged`): another tab may have decided since. */
export type Undo =
  /** Each finding's decision as it was (undefined = undecided). */
  | { type: 'restore'; entries: { id: string; made: Decision; decision?: Decision }[] }
  /** A fix verdict: that fix's verdict and the decision as they were; nothing once another fix arrived, or another press (`judgedAt`). */
  | { type: 'unjudge'; id: string; fixAt?: string; judged: FixVerdict; judgedAt?: string; made?: Decision; was?: Pick<Fix, 'verdict' | 'judgedAt'>; decision?: Decision }

/** `review` is the same object when nothing changed. */
export type Result = { review: Review; undo?: Undo }

const withFindings = (review: Review, ids: Set<string>, fn: (f: Finding) => Finding): Review => ({
  ...review,
  findings: review.findings.map((f) => (ids.has(f.id) ? fn(f) : f))
})

/** The same decision, whenever made: reduce's put-back and the dismiss box's check that nothing changed since it opened. */
export const sameDecision = (a: Decision | undefined, b: Decision | undefined) => a?.state === b?.state && a?.choice === b?.choice && a?.reason === b?.reason && a?.text === b?.text
/** A time to compare: as text, `10:00:00Z` sorts after `10:00:00.100Z`. One not known comes before every other. */
export const time = (at: string | undefined) => {
  const t = Date.parse(at ?? '')
  return Number.isNaN(t) ? -Infinity : t
}
const cmp = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0)
/** What a finding was said to be, and when; no `state`: no decision. A Decision, or the ledger's entry or take-back. */
export type Said = { at?: string; state?: string; choice?: string; reason?: string; text?: string }
/** Newest wins, the one comparison wherever two versions of a finding's decision meet (the tab merge, undo, the branch's ledger):
 *  above 0 when `a` stays, 0 for the very same one. In the same millisecond what they say decides, whichever comes first: what
 *  keeps the finding in sight stays (no decision, accepted, an option, dismissed), then the words. */
export const compareSaid = (a: Said | undefined, b: Said | undefined) => {
  const sight = (s?: Said) => (!s?.state ? 3 : s.choice ? 1 : s.state === 'dismissed' ? 0 : 2)
  const words = (s?: Said) => JSON.stringify([s?.choice ?? '', s?.reason ?? '', s?.text ?? ''])
  return cmp(time(a?.at), time(b?.at)) || cmp(sight(a), sight(b)) || cmp(words(a), words(b))
}
/** When a finding's decision became what it is, made or put back by undo. '' = not known: undecided from the start, or undone by an older build. */
export const decidedAt = (f: Pick<Finding, 'decision' | 'undoneAt'>) => (time(f.undoneAt) > time(f.decision?.at) ? f.undoneAt! : (f.decision?.at ?? ''))
/** Two decisions made apart from each other, in two tabs: whether `a` stays. The later sent one does of the same decision. Asked
 *  with when each was made, not decidedAt: an undo took back another decision than `b`, so it never beats it, however late it was pressed. */
export const outlasts = (a: Decision | undefined, b: Decision | undefined) => (compareSaid(a, b) || cmp(time(a?.sentAt), time(b?.sentAt))) >= 0
export const unchanged = (now: Said | undefined, made: Said | undefined) => compareSaid(now, made) === 0
const decisionMark = (d: Decision | undefined) => d ? `${d.at}|${textTag(JSON.stringify([d.state, d.choice, d.reason, d.text]))}` : ''
/** The fix verdict `f` holds as Finding.undid names it: that one press. */
const verdictMark = ({ fix }: Finding) => (fix?.verdict ? `${fix.verdict}@${fix.judgedAt ?? fix.at ?? ''}` : '')
/** Whether undo took back, in `f`, the decision or the fix verdict `g` holds, and `g`'s side has not seen that: a submission
 *  that lands late, or another tab's copy. The one rule for what arrives but is not news (merge.ts mergeReview, for the tab and
 *  for the worker's write alike). An older build's undo says only when it was (undoneAt): a decision made before that, and not the
 *  one it left, is the one it took back, with the 다시 열기 that made it. Not when the one both came from (`base`) is gone from `f`
 *  and is not `g`'s: that is the one it took back. */
export const tookBack = (f: Finding, g: Finding, base?: Finding) => {
  const undone = (mark: string | undefined) => !!mark && !!f.undid?.includes(mark) && !g.undid?.includes(mark)
  const another = !!base?.decision && !unchanged(f.decision, base.decision) && !unchanged(g.decision, base.decision)
  const older = !another && !f.undid && !!g.decision && !unchanged(f.decision, g.decision) && time(f.undoneAt) > Math.max(time(g.decision.at), time(g.undoneAt))
  return { decision: older || undone(decisionMark(g.decision)) || undone(g.decision?.at), verdict: (older && g.fix?.verdict === 'reopened' && time(g.fix.judgedAt ?? g.decision!.at) < time(f.undoneAt)) || undone(verdictMark(g)) }
}
/** `f` after an undo, remembering `marks` as taken back. The decision it holds now is not one of them. */
const undid = (f: Finding, was: Finding, marks: string[]): Finding => ({ ...f, undid: [...new Set([...(was.undid ?? []), ...marks])].filter((x) => x && x !== decisionMark(f.decision) && x !== f.decision?.at) })
/** `f` with decision `d` put back, and when. Where the one it replaces was sent since, the agent has that one: `d` is submitted
 *  only if the agent has it too, and keeps when the newest was sent (fixAnswers). */
export const putBack = (r: Review, f: Finding, d: Decision | undefined, at?: string): Finding => {
  const { decision: now, undoneAt: _was, ...bare } = f
  const rest = { ...bare, ...(at ? { undoneAt: at } : {}) }
  if (!d) return rest
  const { submitted, ...draft } = d
  const sentAt = now?.sentAt ?? d.sentAt
  return { ...rest, decision: { ...draft, ...(submitted && (!now?.submitted || agentHas(r, f, d)) ? { submitted } : {}), ...(sentAt ? { sentAt } : {}) } }
}

/** Whether a fix was made for decision `d` as last sent: for its option, and read from a file that had that send (a late
 *  reply to an earlier send of the same option is not; `read` is the newest send the file held, review_get_decisions).
 *  A decision an older build sent (no sentAt) is answered by any fix for its option, an older build's (no choice) too;
 *  one this build sent only by a fix that read it, so a fix from before it (an older build's included) does not.
 *  The one rule: submit, review_attach_fix, the card, unfixed and roundDone ask it. */
export const fixAnswers = (fix: Fix, d: Decision) =>
  d.state === 'accepted' && (fix.choice === undefined || fix.choice === (d.choice ?? '')) && (d.sentAt === undefined || (fix.read !== undefined && fix.read >= d.sentAt))

/** The newest send the file holds (review_get_decisions' `read`, which review_attach_fix compares against it). */
export const newestSent = (r: Pick<Review, 'findings'>) => r.findings.reduce<string | undefined>((m, f) => (f.decision?.sentAt && (m === undefined || f.decision.sentAt > m) ? f.decision.sentAt : m), undefined)

/** A fix's verdict with when it was pressed, or neither. */
export const judgedAs = (fix: Pick<Fix, 'verdict' | 'judgedAt'> | undefined) => (fix?.verdict ? { verdict: fix.verdict, ...(fix.judgedAt ? { judgedAt: fix.judgedAt } : {}) } : {})
/** A decision, and a comment, note or question, as two copies of a review are compared (ledger-io.ts cameWith). */
export const decidedKey = ({ id, decision: d }: Finding) => d && JSON.stringify([id, d.state, d.at, d.reason, d.text, d.choice])
export const wordsKey = (e: { id: string; text?: string }) => JSON.stringify([e.id, e.text])
/** The same as it is remembered on the machine it was made on (ask-reply.ts rememberOwn): with what the finding says and
 *  where, so it does not hold for another finding that a file shows under the same id. No line numbers: they move with the diff. */
export const ownMark = (key: string, on: Finding | Note) => JSON.stringify([key, on.file, ...('title' in on ? [on.title, on.message, on.suggestion, on.options, on.edits?.map((e) => [e.path, e.before, e.after])] : [])])
/** What the person decided, wrote and asked in `r`. */
export const ownMarks = (r: Review): string[] => [
  ...r.findings.flatMap((f) => [decidedKey(f) ?? [], ...f.thread.filter((e) => e.from === 'human').map(wordsKey), ...(f.explain?.requests ?? []).map(wordsKey)].flat().map((key) => ownMark(key, f))),
  ...r.notes.map((n) => ownMark(wordsKey(n), n))
]
/** What the person's `action` (none: a question they asked) made theirs in `next`: what is new in it, and the decision of each finding
 *  pressed. That one may be there already: a decision that came with the branch, agreed to. */
export function newMarks(was: Review, next: Review, action?: Action): string[] {
  const had = new Set(ownMarks(was))
  const ids = action && 'ids' in action ? action.ids : []
  const pressed = next.findings.filter((f) => ids.includes(f.id) && needsDecision(f)).map((f) => ownMark(decidedKey(f)!, f))
  return [...new Set([...ownMarks(next).filter((m) => !had.has(m)), ...pressed])]
}
/** The agent sessions a review names (createdBy, handoff, skillRun), each with what of it is compared. */
export const sessionsOf = (r: Pick<Review, 'createdBy' | 'handoff' | 'skillRun'>) => ({ createdBy: r.createdBy?.sessionId, handoff: r.handoff && JSON.stringify([r.handoff.key, r.handoff.at, r.handoff.sessionId, r.handoff.terminalId]), skillRun: r.skillRun?.session })
export const sessionMark = (id: string | undefined, name: string, value: string) => JSON.stringify(['session', id, name, value])
export const sessionMarks = (r: Review): string[] => Object.entries(sessionsOf(r)).flatMap(([name, value]) => (value ? [sessionMark(r.id, name, value)] : []))

/** The id one press of Send gets (Review.sends). */
export const newSend = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export function reduce(review: Review, action: Action): Result {
  switch (action.type) {
    case 'accept':
    case 'choose':
    case 'dismiss': {
      // A finding seen outside the change is listed, never decided: no decision reaches it, so none is handed over.
      const ids = new Set(action.ids.filter((id) => review.findings.some((f) => f.id === id && needsDecision(f))))
      if (ids.size === 0) return { review }
      const decision: Decision =
        action.type === 'accept'
          ? { state: 'accepted', at: action.at }
          : action.type === 'choose'
            ? { state: 'accepted', choice: action.choice, at: action.at }
            : { state: 'dismissed', reason: action.reason, ...(action.text ? { text: action.text } : {}), at: action.at }
      // One that has it already keeps its own: undoing this press leaves it as it is, and undoes nothing pressed before.
      const undo: Undo = { type: 'restore', entries: review.findings.filter((f) => ids.has(f.id)).map((f) => ({ id: f.id, made: sameDecision(f.decision, decision) ? f.decision! : decision, decision: f.decision })) }
      // The decision it already has, pressed again, or the one last sent, put back: nothing to send, so it is as it was sent.
      // Not over a submitted one: that went out after the last recorded hand-off (it may still be on its way), so the
      // hand-off's key no longer says what the agent has.
      // It keeps when it was last sent: put back, the fixes that read before that still do not answer it (fixAnswers).
      const mine = (f: Finding): Decision => (f.decision?.sentAt ? { ...decision, sentAt: f.decision.sentAt } : decision)
      return { review: withFindings(review, ids, (f) => (sameDecision(f.decision, decision) ? f : !f.decision?.submitted && agentHas(review, f, decision) ? { ...f, decision: { ...mine(f), submitted: true } } : { ...f, decision: mine(f) })), undo }
    }
    case 'restore': {
      const by = new Map(action.entries.map((e) => [e.id, e]))
      const ids = new Set(review.findings.filter((f) => by.has(f.id) && unchanged(f.decision, by.get(f.id)!.made)).map((f) => f.id))
      return { review: ids.size ? withFindings(review, ids, (f) => (unchanged(by.get(f.id)!.decision, by.get(f.id)!.made) ? f : undid(putBack(review, f, by.get(f.id)!.decision, action.at), f, [decisionMark(f.decision)]))) : review }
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
    case 'requestError':
      return {
        review: withFindings(review, new Set([action.id]), (f) => !f.explain ? f : ({
          ...f,
          explain: { ...f.explain, requests: f.explain.requests.map((q) => q.id === action.requestId && !q.answeredAt ? { ...q, error: action.error } : q) }
        }))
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
      // Only this finding: another one put back while a newer hand-off is on its way stays a draft (see choose above).
      const next = settled(withFindings(review, new Set([f.id]), (x) => ({
          ...x,
          fix: { ...x.fix!, verdict: action.verdict, judgedAt: action.at },
          ...(reopened && x.decision ? { decision: { state: x.decision.state, ...(x.decision.reason ? { reason: x.decision.reason } : {}), ...(x.decision.text ? { text: x.decision.text } : {}), ...(x.decision.choice ? { choice: x.decision.choice } : {}), at: action.at, ...(x.decision.sentAt ? { sentAt: x.decision.sentAt } : {}) } } : {})
      })), f.id)
      return { review: next, undo: { type: 'unjudge', id: f.id, fixAt: f.fix.at, judged: action.verdict, judgedAt: action.at, made: next.findings.find((x) => x.id === f.id)?.decision, was: { verdict: f.fix.verdict, judgedAt: f.fix.judgedAt }, decision: f.decision } }
    }
    case 'unjudge': {
      const f = review.findings.find((x) => x.id === action.id)
      if (!f?.fix || f.fix.at !== action.fixAt || f.fix.verdict !== action.judged || (f.fix.judgedAt ?? action.judgedAt) !== action.judgedAt || !unchanged(f.decision, action.made)) return { review }
      const { verdict: _v, judgedAt: _j, ...fix } = f.fix
      const back = { ...f, fix: { ...fix, ...judgedAs(action.was) } }
      // An OK left the decision alone: only 다시 열기 made one to put back.
      const next = action.judged === 'reopened' ? putBack(review, back, action.decision, action.at) : back
      return { review: settled(withFindings(review, new Set([f.id]), () => undid(next, f, [verdictMark(f), action.judged === 'reopened' ? decisionMark(f.decision) : ''])), f.id) }
    }
    case 'submit':
      return {
        review: {
          ...review,
          status: 'submitted',
          ...(action.send ? { sends: [...(review.sends ?? []), action.send].slice(-SENDS) } : {}),
          // A finding seen outside the change keeps no decision (one an older build let it take is dropped here).
          findings: review.findings.map((f) => {
            if (!f.decision) return f
            // A fix belongs to the decision it was made for: another one sent now leaves the finding without an answer.
            // Sent now (a new decision, or one whose fix was sent back, which 다시 열기 left unsubmitted): a fix that read the decisions before this does not answer it.
            const sentAt = !f.decision.submitted ? { sentAt: action.at } : {}
            const decision = { ...f.decision, submitted: true as const, ...sentAt }
            if (needsDecision(f)) return { ...f, decision, ...(f.fix && !handedOver(review, f) && !fixAnswers(f.fix, decision) ? { fix: f.fix.verdict === 'reopened' ? f.fix : { ...f.fix, verdict: 'reopened' as const, judgedAt: action.at } } : {}) }
            const { decision: _drop, ...rest } = f
            return rest
          })
        }
      }
  }
}

export type FindingState = 'undecided' | 'accepted' | 'dismissed' | 'question' | 'answered'
// shortcut: a late unlinked reply to an older question on this finding can count, until review_answer identifies the question.
export const commentAnswered = (thread: ThreadEntry[], index: number): boolean =>
  thread.slice(index + 1).some((e) => e.from === 'agent' && !e.requestId && e.at >= thread[index].at)

/** The newest question handed to the agent with no answer after it, on a decided finding too; a note written since does not hide it. */
export function openQuestion({ thread }: Pick<Finding, 'thread'>): ThreadEntry | undefined {
  for (let i = thread.length - 1; i >= 0; i--) {
    const e = thread[i]
    if (e.from === 'human' && e.handoff !== false && !commentAnswered(thread, i)) return e
  }
}
export function findingState(f: Finding): FindingState {
  if (f.decision) return f.decision.state
  if (openQuestion(f)) return 'question'
  if (f.thread.some((e) => e.from === 'agent')) return 'answered'
  return 'undecided'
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
    questions: review.findings.filter(openQuestion).length,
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
    f.unconfirmed ? t('check.unconfirmed') : '',
    d ? (d.choice ? t('status.chosen', { choice: d.choice }) : d.state === 'accepted' ? t('status.accepted') : t('status.dismissed', { reason: reasonLabel(d.reason ?? 'false-positive') })) + (d.text ? ` — ${d.text}` : '') + (d.submitted ? t('status.submitted') : '') : '',
    st === 'question' ? t('status.question') : st === 'answered' ? t('status.answered') : '',
    f.fix ? (f.fix.noChange ? t('status.noChange') : f.fix.commit ? t('status.fix', { hash: f.fix.commit.slice(0, 7) }) : t('status.fixUncommitted')) : ''
  ].filter(Boolean)
}

/** Which submission this is: the submitted decisions (with a dismissal's reason and text), the newest note and the
 *  newest handed-over question on each finding, decided or not. A handoff with the same key is not made again. */
const KEY_V = 'v6;'
// `%`, `,` and `:` escaped in the id and every value: the key splits on `,` and `:`, and this round-trips every string (a
// lone surrogate too, where encodeURIComponent throws).
const esc = (s: string) => s.replace(/[%,:]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)
/** How a key writes its values and a reopened fix's time: v6 escapes every one, v4 and older held values URI-encoded and the
 *  time raw. Each key is read as its version wrote it (v5, the time raw too, is rewritten as v6: fromV5). */
type Codec = { val: (s: string) => string; at: (s: string) => string }
const V6: Codec = { val: esc, at: esc }
const unesc = (s: string) => s.replace(/%(25|2c|3a)/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
// A key before v5 held the id raw and its values URI-encoded; it never held a string encodeURIComponent throws on.
const uri = (s: string) => {
  try {
    return encodeURIComponent(s)
  } catch {
    return esc(s)
  }
}
const OLD: Codec = { val: uri, at: (s) => s }
const structured = (sent: string) => sent.startsWith(KEY_V) || sent.startsWith('v5;')
const codecOf = (sent: string) => (structured(sent) ? V6 : OLD)
const literal = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')
/** A v5 key's body as v6 writes it. Its only raw value, a reopened fix's time, may hold `,` or `:note@`: where it ends is told by
 *  the time that finding's fix has. One replaced since is read up to the next separator. */
const fromV5 = (findings: Finding[], body: string) =>
  findings.reduce((b, { id, fix }) => (fix?.at ? b.replace(new RegExp(`((?:^|,)${literal(esc(id))}:[^,]*?:reopened@)${literal(fix.at)}(?=:note@|:ask@|,|$)`), (_m, head: string) => head + esc(fix.at!)) : b), body)
/** One finding in a key: its id and the rest, compared as a pair (the one compare rule: resend, handedOver). */
type Entry = [id: string, rest: string]
const newest = (f: Finding, handed: boolean) => f.thread.filter((e) => e.from === 'human' && (e.handoff !== false) === handed).at(-1)
const entryOf = (f: Finding, { val: enc, at: encAt }: Codec, choice = true, note = true, ask = true, why = true): Entry => {
  const d = f.decision?.submitted ? f.decision : undefined
  const last = note ? newest(f, false) : undefined
  const q = ask ? newest(f, true) : undefined
  // A reopened fix makes it a new submission: the finding goes back to the agent. So does a note or a question written after the hand-off.
  return [f.id, `${d?.state ?? 'open'}${choice && d?.choice ? `=${enc(d.choice)}` : ''}${why && (d?.reason || d?.text) ? `:why@${enc(`${d.reason ?? ''}/${d.text ?? ''}`)}` : ''}${f.fix?.verdict === 'reopened' ? `:reopened@${encAt(f.fix.at ?? '')}` : ''}${last ? `:note@${enc(last.id)}` : ''}${q ? `:ask@${enc(q.id)}` : ''}`]
}
const submitted = (r: Review) => r.findings.filter((f) => f.decision?.submitted || newest(f, true) || newest(f, false))
export const submissionKey = (r: Review) =>
  KEY_V +
  submitted(r)
    .map((f) => {
      const [id, rest] = entryOf(f, V6)
      return `${esc(id)}:${rest}`
    })
    .sort()
    .join(',')

/** What a hand-off of `r` still tells an agent, once its submission's decisions may have been undone since the key `was`: the key
 *  now, or undefined when nothing is left of it (no decision or comment, or no more than the last hand-off told; asked again: no
 *  answer owed). */
export function stillToSend(r: Review, was: string, again?: boolean): string | undefined {
  const { delivering: _d, ...now } = r
  const key = submissionKey(now)
  return (again ? !!r.handoff && workOwed(now, r.handoff).count > 0 : hasNewNotes(now) || (key !== KEY_V && (key === was || !r.handoff || compareSubmission(now, r.handoff.key).changed))) ? key : undefined
}

/** The entries of a hand-off's key `sent`, or undefined when an older key reads more than one way. A reopened fix that
 *  was sent and has since been replaced by a newer one is served: only its mark is gone, nothing to send. */
const sentEntries = (findings: Finding[], sent: string): Entry[] | undefined => {
  const fixAt = new Map(findings.map((f) => [f.id, f.fix?.at === undefined ? undefined : codecOf(sent).at(f.fix.at)]))
  const bare = sent.replace(/^v\d+;/, '')
  const body = sent.startsWith('v5;') ? fromV5(findings, bare) : bare
  const list = structured(sent) ? body.split(',').filter(Boolean).map((x) => split(x)).map(([id, rest]): Entry => [unesc(id), rest]) : olderEntries(findings, body)
  return list?.map(([id, rest]) => [id, rest.replace(/:reopened@(.*?)(?=:note@|:ask@|$)/, (mark, at: string) => ((fixAt.get(id) ?? at) === at ? mark : ''))])
}
const ASK_MARK = /:ask@([^:]*)$/
const sentQuestionIndex = (f: Finding, id: string, encode: Codec['val']): number =>
  f.thread.findIndex((e) => e.from === 'human' && e.handoff !== false && encode(e.id) === id)
const split = (x: string): Entry => (x.includes(':') ? [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)] : [x, ''])
/** What one entry's rest may be: a state, then the choice, reason, reopened fix (its time holds `:`), note and question. */
const ENTRY = /^(open|accepted|dismissed)(=[^:]*)?(:why@[^:]*)?(:reopened@.*?)?(:note@[^:]*)?(:ask@[^:]*)?$/
/** A key before v5 holds ids raw, so an id may hold `,` and `:` and the body may read as other entries: every reading
 *  of known ids followed by a well-formed rest (values were encoded, so a rest ends at the next `,`). More than one:
 *  undefined (resend counts it as changed). */
function olderEntries(findings: Finding[], body: string): Entry[] | undefined {
  const state = new Set(findings.map((f) => f.id))
  const readings: Entry[][] = []
  const walk = (p: number, acc: Entry[]): void => {
    if (readings.length > 16) return // a crafted key: ambiguous anyway
    if (p >= body.length) return void readings.push(acc)
    const end = (from: number) => (body.indexOf(',', from) < 0 ? body.length : body.indexOf(',', from))
    let known = false
    for (const id of state) {
      if (!body.startsWith(`${id}:`, p)) continue
      const from = p + id.length + 1
      const rest = body.slice(from, end(from))
      if (ENTRY.test(rest)) (known = true), walk(end(from) + 1, [...acc, [id, rest]])
    }
    // A finding no longer in the review: up to the next `,`.
    const x = body.slice(p, end(p))
    if (!known) walk(end(p) + 1, x ? [...acc, split(x)] : acc)
  }
  walk(0, [])
  // More than one reading: never inferred from the file (its decisions may be the ones this very press saved). It counts
  // as changed: a repeated hand-off is undone by the agent, a refused one loses the decision.
  return readings.length === 1 ? readings[0] : undefined
}
/** Whether the agent has this finding's decision as it is now: marked submitted (not while another submission is in flight: an
 *  older build's tab marked one put back, whatever was on its way), or changed and put back to what the last hand-off sent. The
 *  one meaning of "handed over": reduce, unfixed, and the MCP tools that read or answer decisions. */
export function handedOver(r: Pick<Review, 'findings' | 'handoff' | 'delivering'>, f: Finding): boolean {
  const d = f.decision
  return !!d && ((!!d.submitted && (!r.delivering || inKey(r.findings, r.delivering.key, { ...f, decision: d }))) || agentHas(r, f, d))
}
/** Whether the agent has decision `d` on `f` as far as the file can tell: the last hand-off's key holds it, and so does the key
 *  of a delivery in flight, which may reach the agent instead. The one rule: reduce's put-back, settled, and the MCP reads and fixes. */
function agentHas(r: Pick<Review, 'findings' | 'handoff' | 'delivering'>, f: Finding, d: Decision): boolean {
  return !!r.handoff && inKey(r.findings, r.handoff.key, { ...f, decision: d }) && (!r.delivering || inKey(r.findings, r.delivering.key, { ...f, decision: d }))
}
/** Whether the key `sent` holds `f`'s decision as it is. */
function inKey(findings: Finding[], sent: string, f: Finding & { decision: Decision }): boolean {
  const [id, mine] = entryOf({ ...f, decision: { ...f.decision, submitted: true } }, codecOf(sent), true, false, false)
  // An older key that reads more than one way: not taken as handed over (it goes out again when sent).
  return !!sentEntries(findings, sent)?.some((x) => x[0] === id && x[1].replace(/:(?:note|ask)@[^:]*/g, '') === mine)
}

/** `r` with exactly the decisions the agent already has (handedOver: changed and put back, an older build's file) marked
 *  submitted, as reduce marks a put-back: the list, the card and the drafts count read `submitted`. */
export function settled(r: Review, only?: string): Review {
  const due = (f: Finding) => (only === undefined || f.id === only) && !!f.decision && !!f.decision.submitted !== handedOver(r, f)
  const mark = (f: Finding): Finding => {
    const { submitted: was, ...d } = f.decision!
    return { ...f, decision: was ? d : { ...d, submitted: true } }
  }
  return r.findings.some(due) ? { ...r, findings: r.findings.map((f) => (due(f) ? mark(f) : f)) } : r
}

/** What pressing send now would hand over, against the last hand-off's key (`sent`): `changed` counts the
 *  findings whose decision differs. The agent always gets the whole review file; the count is for the button. */
export function resend(r: Review, sent: string | undefined): { key: string; changed: number } {
  return compareSubmission(reduce(r, { type: 'submit', at: '' }).review, sent)
}
const hasNewNotes = (r: Review): boolean => r.notes.some((note) => !r.handoff || note.at > r.handoff.at)
function compareSubmission(next: Review, sent: string | undefined): { key: string; changed: number } {
  const key = submissionKey(next)
  if (sent === undefined) return { key, changed: 0 }
  // An older key held ids raw and values URI-encoded (v4), had no reasons nor notes on undecided findings (v3), no questions (v2), nor notes and, at first,
  // choices (unversioned, no `=`): rebuild ours the same way, keeping what the person changed after that hand-off.
  // No hand-off time to go by: nothing counts as later, as before (a duplicate is worse than a held send).
  const after = (at: string) => !!next.handoff && at > next.handoff.at
  const later = (f: Finding, handed: boolean) => f.thread.some((e) => e.from === 'human' && (e.handoff !== false) === handed && after(e.at))
  const [v2, v3] = [sent.startsWith('v2;'), sent.startsWith('v3;')]
  const [v4, v5] = [sent.startsWith('v4;'), structured(sent)]
  const ours = v5 || v4
    ? submitted(next).map((f) => entryOf(f, codecOf(sent)))
    : next.findings
        .filter((f) => f.decision?.submitted || (v3 && needsDecision(f) && newest(f, true)) || later(f, true) || later(f, false))
        .map((f) => entryOf(f, OLD, v2 || v3 || sent.includes('=') || after(f.decision?.at ?? ''), v2 || v3 || later(f, false), v3 || later(f, true), after(f.decision?.at ?? '')))
  // An older build let a finding outside the change keep a decision; submit now drops it, so its old entry is not a change.
  const outside = new Set(v5 || v4 ? [] : next.findings.filter((f) => !needsDecision(f)).map((f) => f.id))
  const entries = sentEntries(next.findings, sent)
  // An older key that reads more than one way: every finding counts as changed, so nothing goes out or ends on its own
  // (ask again, a finished round), and a press sends it all.
  if (!entries) return { key, changed: Math.max(1, new Set(ours.map((x) => x[0])).size) }
  if (key === KEY_V && !hasNewNotes(next)) return { key, changed: 0 }
  const findings = new Map(next.findings.map((f) => [f.id, f]))
  const encode = codecOf(sent).val
  const was = entries.flatMap(([id, rest]): Entry[] => {
    if (outside.has(id)) return []
    const f = findings.get(id)
    const kept = rest.replace(ASK_MARK, (mark, q: string) => f && sentQuestionIndex(f, q, encode) >= 0 ? mark : '')
    return kept === 'open' && kept !== rest ? [] : [[id, kept]]
  })
  const pair = (x: Entry) => JSON.stringify(x)
  const [nowSet, wasSet] = [new Set(ours.map(pair)), new Set(was.map(pair))]
  const differ = ours.filter((x) => !wasSet.has(pair(x))).concat(was.filter((x) => !nowSet.has(pair(x))))
  return { key, changed: new Set(differ.map((x) => x[0])).size }
}

/** Why a send is refused now: one is in flight, this same set of decisions was already handed over, or it may have been
 *  (`unknown`: the submission whose delivery nobody can tell, after a worker restart mid-hand-off). */
export const sendBlocked = (r: Review, sent: string | undefined, busy: boolean, unknown?: string): 'busy' | 'same' | 'unknown' | undefined =>
  busy ? 'busy' : sent !== undefined && !resend(r, sent).changed ? 'same' : unknown !== undefined && !resend(r, unknown).changed ? 'unknown' : undefined

/** Handed-over findings the agent still owes an answer: accepted with no fix (a `noChange` one counts), with the
 *  one the person sent back, or with one made for another option (it landed as they changed their mind). A picked option
 *  without a fix in a `done` review is an older build's finished round. MCP uses this for the decisions it can read and answer. */
export const unfixed = (r: Review): Finding[] =>
  r.findings.filter((f) => f.decision?.state === 'accepted' && handedOver(r, f) && (f.fix ? f.fix.verdict === 'reopened' || !fixAnswers(f.fix, f.decision) : !(r.status === 'done' && f.decision.choice)))

type LastHandoff = Pick<Handoff, 'at' | 'key' | 'send'>

/** The delivered key keeps the decisions and questions of this send even while the person drafts the next one. */
export function workOwed(r: Review, last: LastHandoff) {
  const timed = !!last.send || !!newestSent(r) || r.findings.some((f) => !!f.fix?.read)
  const entries = new Map(sentEntries(r.findings, last.key))
  const { val: encode } = codecOf(last.key)
  const questions = r.findings.flatMap((f) => {
    const id = entries.get(f.id)?.match(ASK_MARK)?.[1]
    if (id === undefined) return []
    const index = sentQuestionIndex(f, id, encode)
    if (index < 0) return []
    return commentAnswered(f.thread, index) ? [] : [f.thread[index]]
  })
  if (!timed) {
    const fixes = unfixed(r).length
    return { fixes, questions, count: fixes + questions.length, legacy: true }
  }
  const fixes = r.findings.filter((f) => {
    const sent = entries.get(f.id)?.match(ENTRY)
    if (sent?.[1] !== 'accepted') return false
    const fix = f.fix
    if (!fix || (fix.verdict === 'reopened' && sent[4])) return true
    const at = f.decision?.sentAt
    return !fixAnswers({ ...fix, choice: fix.choice === undefined ? undefined : encode(fix.choice) }, {
      state: 'accepted', at: last.at, choice: sent[2]?.slice(1), sentAt: at !== undefined && at <= last.at ? at : undefined
    })
  }).length
  return { fixes, questions, count: fixes + questions.length }
}
/** The agent may have stopped part way: nothing new to send, answers still owed, and it had two minutes. Whether it is
 *  working now only the worker can tell (review.handoff). */
export const ASK_AGAIN_MS = 120_000
export const canAskAgain = (r: Review, last: LastHandoff, now: number): boolean => now - Date.parse(last.at) >= ASK_AGAIN_MS && !resend(r, last.key).changed && workOwed(r, last).count > 0

/** A file from before sends and reads were tracked still uses its stored status. */
const legacyAnswered = (r: Review, sentAt: string): boolean =>
  (r.status === 'done' ||
    (r.findings.some((f) => !!f.fix) &&
      (r.status === 'fixing' || (r.status === 'submitted' && !r.findings.some(openQuestion) && r.findings.some((f) => f.thread.some((e) => e.from === 'agent' && e.at > sentAt))))))

/** Where a review that was sent is, the one rule for every reader (header, status bar item, worker): `now` is `working` until the agent
 *  answered all of it, then `done`; neither once decisions changed after that (`changed` counts them, as resend).
 *  `last`: the hand-off to go by, for a tab that knows of one before the file says so. */
export function roundState(r: Review, last = r.handoff): { changed: number; now?: 'working' | 'done' } | undefined {
  if (!last || r.status === 'open') return
  const current = r.handoff === last ? r : { ...r, handoff: last }
  const { changed } = resend(current, last.key)
  const owed = workOwed(current, last)
  const answered = !owed.count && (!owed.legacy || legacyAnswered(r, last.at))
  return { changed, now: !answered ? 'working' : changed ? undefined : 'done' }
}

/** A round is over. Verdict then offers 다시 리뷰 요청 (a new round in the same agent session). */
export const roundDone = (r: Review, last?: Handoff): boolean => roundState(r, last)?.now === 'done'

// ---------- notify ----------
// What the person hears about when they are not looking at a review: agent answers and attached
// fixes, each counted once by id, so a file read again (another status change) never says it twice.
export type Marks = { answers: string[]; fixes: string[] }

/** Every agent answer (thread entry id) and attached fix (finding id + its time) in `r`. */
export function marksOf(r: Review): Marks {
  return {
    answers: r.findings.flatMap((f) => f.thread.filter((e) => e.from === 'agent').map((e) => `${f.id}/${e.id}`)),
    fixes: r.findings.flatMap((f) => (f.fix ? [`${f.id}@${f.fix.at ?? f.fix.commit ?? JSON.stringify(f.fix.hunks)}`] : []))
  }
}

/** How many answers and fixes `now` has that `before` did not. */
export function newsSince(before: Marks, now: Marks): { answers: number; fixes: number } {
  const was = (xs: string[]) => new Set(xs)
  const [a, f] = [was(before.answers), was(before.fixes)]
  return { answers: now.answers.filter((x) => !a.has(x)).length, fixes: now.fixes.filter((x) => !f.has(x)).length }
}

// ---------- delta ----------
/**
 *  "마지막으로 본 이후": what changed in a review since the person last looked at it. Per person (the
 *  editor keeps `Seen` in orca.storage by review), pure here. Three kinds of new: a fix the agent
 *  attached, an agent answer in a finding's thread, and changed lines outside every finding (from the
 *  worker's `git diff <snapshot>`, where the snapshot is the working tree when the person last looked). */
export type Seen = {
  at: string
  /** A commit of the working tree then (`git stash create`, or HEAD when it was clean). */
  snap?: string
  /** Per finding: the fix's `at` and how many agent entries its thread had. */
  findings: Record<string, { fixAt?: string; agent: number; replies?: Record<string, string> }>
  /** Outside changes already looked at since `snap`. */
  hunks: string[]
}
/** `cut`: too large to send (capFiles); its lines are not here. */
export type OutsideChange = { id: string; path: string; line: number; adds: number; dels: number; lines: DiffLine[]; cut?: true }
export type Delta = { fixed: string[]; answered: string[]; outside: OutsideChange[]; lines: number }
export type DeltaItem = { kind: 'finding'; id: string } | { kind: 'outside'; id: string }

const agentEntries = (f: Finding) => f.thread.filter((e) => e.from === 'agent').length
const repliesOf = (f: Finding) => visibleRequests(f).filter((q) => q.answeredAt)
const seenOf = (f: Finding) => ({ ...(f.fix?.at ? { fixAt: f.fix.at } : {}), agent: agentEntries(f), replies: Object.fromEntries(repliesOf(f).map((q) => [q.id, q.answeredAt!])) })

export function snapshot(r: Review, at: string, snap?: string): Seen {
  return { at, ...(snap ? { snap } : {}), findings: Object.fromEntries(r.findings.map((f) => [f.id, seenOf(f)])), hunks: [] }
}

/** A short stable id for a changed stretch: its file, where it starts in the snapshot (fixed while the person
 *  works on), and its lines. */
function hunkId(path: string, at: string, lines: DiffLine[]) {
  let h = 5381
  const text = `${path}\n${at}\n` + lines.map((l) => `${l.type[0]}${l.text}`).join('\n')
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0 // every unit: an emoji is two
  return `${path}:${(h >>> 0).toString(36)}`
}

/** Lines near a finding (its range ± 3) or inside one of its fixes count as that finding's, not outside. */
const NEAR = 3
function inFinding(r: Review, path: string, from: number, to: number) {
  return r.findings.some((f) => {
    if (f.file === path && from <= (f.endLine ?? f.line) + NEAR && to >= f.line - NEAR) return true
    // Its fix's lines, in the file the fix is in (it may have renamed the finding's).
    if ((f.fix?.path ?? f.file) !== path) return false
    const fixed = (f.fix?.hunks ?? []).flatMap((h) => h.lines).flatMap((l) => (l.newNo !== undefined && l.type !== 'ctx' ? [l.newNo] : []))
    return fixed.some((n) => n >= from && n <= to)
  })
}

export function newReply(seen: Seen | undefined, id: string, q: ExplainRequest): boolean {
  if (!seen || !q.answeredAt) return false
  const replies = seen.findings[id]?.replies
  return replies ? replies[q.id] !== q.answeredAt : Date.parse(q.answeredAt) > Date.parse(seen.at)
}

export function deltaOf(r: Review, seen: Seen | undefined, changed: readonly ReviewFile[]): Delta {
  if (!seen) return { fixed: [], answered: [], outside: [], lines: 0 }
  const fixed = r.findings.filter((f) => f.fix?.at && f.fix.at !== seen.findings[f.id]?.fixAt).map((f) => f.id)
  const answered = r.findings.filter((f) => agentEntries(f) > (seen.findings[f.id]?.agent ?? 0) ||
    repliesOf(f).some((q) => newReply(seen, f.id, q))).map((f) => f.id)
  const outside: OutsideChange[] = []
  for (const file of changed)
    for (const h of file.hunks ?? []) {
      const lines = h.lines.filter((l) => l.type !== 'ctx')
      // No lines at all: a hunk the worker cut for size (capFiles), listed without its lines.
      if (!lines.length && h.lines.length) continue
      const adds = lines.filter((l) => l.type === 'add')
      // A deletion only has the new-side line it sits before (the header's +N).
      const line = adds[0]?.newNo ?? Number(/\+(\d+)/.exec(h.header)?.[1] ?? 1)
      // A cut hunk counts its header's sizes (`-a,b +c,d`, context included: a little over).
      const [, b = '1', d = '1'] = h.lines.length ? [] : (/-\d+(?:,(\d+))? \+\d+(?:,(\d+))?/.exec(h.header) ?? [])
      const end = adds.at(-1)?.newNo ?? (h.lines.length ? line : line + Math.max(Number(d), 1) - 1)
      // A cut hunk has no lines to tell a later change in the same stretch: its whole header does.
      const id = hunkId(file.path, h.lines.length ? (/-\d+/.exec(h.header)?.[0] ?? '') : h.header, lines)
      if (seen.hunks.includes(id) || inFinding(r, file.path, line, end)) continue
      const cut = h.lines.length ? {} : { adds: Number(d), dels: Number(b), cut: true as const }
      outside.push({ id, path: file.path, line, adds: adds.length, dels: lines.length - adds.length, lines, ...cut })
    }
  return { fixed, answered, outside, lines: outside.reduce((n, o) => n + o.adds + o.dels, 0) }
}

/** The one key's order: fixed and answered findings in list order, then outside changes by file. */
export function deltaItems(d: Delta, order: readonly string[]): DeltaItem[] {
  const ids = new Set([...d.fixed, ...d.answered])
  return [...order.filter((id) => ids.has(id)).map((id) => ({ kind: 'finding' as const, id })), ...d.outside.map((o) => ({ kind: 'outside' as const, id: o.id }))]
}

/** Looked at: the finding's fix and answers, or one outside change, are no longer new. */
export function markSeen(seen: Seen, r: Review, item: DeltaItem): Seen {
  if (item.kind === 'outside') return seen.hunks.includes(item.id) ? seen : { ...seen, hunks: [...seen.hunks, item.id] }
  const f = r.findings.find((x) => x.id === item.id)
  return f ? { ...seen, findings: { ...seen.findings, [f.id]: seenOf(f) } } : seen
}

export const isEmpty = (d: Delta) => !d.fixed.length && !d.answered.length && !d.outside.length

// ---------- finding-rules ----------
/** What makes a finding readable, as checks the MCP server runs on what the review agent sends: hard limits
 *  (errors) and soft ones (warnings it gets back). Also which section of the list a finding belongs to.
 *  Pure: shared by the MCP server, the panel model and the tests. Warnings are for the agent, in English. */
/** The list row and cursor label text (`summary`, stored as `shortTitle`). */
export const SUMMARY_MAX = 60
/** Past these the card stops reading at a glance. */
export const TITLE_SOFT_MAX = 90
export const MESSAGE_SOFT_MAX = 500
/** How far from the given line the flagged text may be found (then the line is corrected). */
export const QUOTE_SEARCH = 20

/** A line reference inside prose: `retry.ts:41`, `L41`, `line 41`, `41번 줄`, `41行目`, `第41行`. */
const LINE_REF = /[\w-]+\.[A-Za-z]{1,5}:\d+|\bL\d+\b|\blines? \d+|\d+\s*번(째)?\s*줄|\d+\s*行目|第\s*\d+\s*行/i
export const hasLineRef = (s: string | undefined) => !!s && LINE_REF.test(s)

/** A title that names the defect instead of what happens: ends in a defect noun, or starts with one. */
const DEFECT_NAME_END = /(누락|없음|부재|미흡|미비|오류|버그|결함|위반|미처리|미사용|부족|문제)[.。]?$|(?:^|\s)(missing|lacks?|bug|issue|violation|problem|error)[.]?$/i
const DEFECT_NAME_START = /^(missing|no|lack of|unused|incorrect|wrong|bad|improper|unhandled|potential)\b/i
export const readsAsDefectName = (title: string) => DEFECT_NAME_END.test(title.trim()) || DEFECT_NAME_START.test(title.trim())

/** Things tools already catch (Never Review): type errors, formatting, lint a fixer fixes, import order. */
const NEVER: [RegExp, string][] = [
  [/\btype ?(error|check)|\bTS\d{4}\b|타입 (에러|오류)|型エラー|类型错误/i, 'a type error (the type checker catches it)'],
  [/\bformat(ting)?\b|\bindent(ation)?\b|trailing (comma|whitespace)|\bwhitespace\b|포맷|들여쓰기|공백|フォーマット|格式/i, 'formatting (the formatter fixes it)'],
  [/\b(es|ox)?lint\b.*\b(--fix|auto-?fix|fixable|fixer)\b|\b(--fix|auto-?fix|fixable)\b.*\blint/i, 'a lint rule with a fixer (the linter fixes it)'],
  [/import[ /](order|sort)|imports? (are |is )?(not )?(sorted|ordered)|import 순서|インポート順|导入顺序/i, 'import order (the linter fixes it)']
]
export function neverReview(f: Pick<Finding, 'title' | 'message'> & { category?: string }): string | undefined {
  const text = `${f.category ?? ''} ${f.title} ${f.message}`
  return NEVER.find(([re]) => re.test(text))?.[1]
}

/** Soft limits: the finding is kept, the agent hears what to write better next time. */
export function softWarnings(f: Pick<Finding, 'id' | 'title' | 'message' | 'background' | 'consequence' | 'suggestion'> & { category?: string }): string[] {
  const at = `finding ${f.id}`
  const out: string[] = []
  if (f.title.length > TITLE_SOFT_MAX) out.push(`${at}: title is ${f.title.length} characters; say in one short sentence what happens if it stays (≤ ${TITLE_SOFT_MAX}).`)
  if (readsAsDefectName(f.title)) out.push(`${at}: title "${f.title}" names the defect; write the consequence instead ("발생 상황": e.g. "재시도하면 결제가 두 번 처리돼요").`) // i18n-exempt: agent-facing warning
  if (f.message.length > MESSAGE_SOFT_MAX) out.push(`${at}: message (발생 상황) is ${f.message.length} characters; keep it to the concrete situation in 1-3 sentences (≤ ${MESSAGE_SOFT_MAX}).`) // i18n-exempt: agent-facing warning
  for (const k of ['title', 'background', 'message', 'consequence'] as const)
    if (hasLineRef(f[k])) out.push(`${at}: ${k} has a line number in a sentence; the card shows the place, so say "the flagged line" instead.`)
  const never = neverReview(f)
  if (never) out.push(`${at}: looks like ${never}, which is on the Never Review list; leave it to the tool unless no tool catches it here.`)
  return out
}

/** The list's sections by what the person does, not by severity. Severity only orders inside one. */
export type ActionSection = 'fix' | 'decide' | 'note' | 'outside'
export const kindOf = (f: Pick<Finding, 'kind'>): FindingKind => f.kind ?? 'defect'
export function sectionOf(f: Pick<Finding, 'kind' | 'revisit'>): ActionSection {
  if (f.revisit) return 'decide'
  const k = kindOf(f)
  return k === 'decide' ? 'decide' : k === 'improvement' ? 'note' : k === 'pre-existing' ? 'outside' : 'fix'
}
/** Findings found outside the change are listed, not decided: they never count as left. */
export const needsDecision = (f: Pick<Finding, 'kind'>) => f.kind !== 'pre-existing'
/** A review written with the v4 fields: the list goes by action. Older reviews keep the severity sections. */
export const byAction = (r: Pick<Review, 'findings'>) => r.findings.some((f) => f.kind !== undefined || f.basis !== undefined)
/** The card shows the four parts (배경 / 무슨 일 / 결과 / 고치려면) for a finding that has any of them. */
export const isStructured = (f: Pick<Finding, 'background' | 'consequence' | 'basis' | 'kind'>) => !!(f.background || f.consequence || f.basis || f.kind)

/** Fix hunks nobody explained (null) or that serve no finding (a reason only): the card marks them, the cursor points there. */
export function looseHunks(fix: Pick<Fix, 'hunks' | 'notes'> | undefined): number[] {
  if (!fix?.notes) return []
  return fix.hunks.flatMap((_, i) => (!fix.notes![i]?.findingId ? [i] : []))
}
