// Three-way merge of a review by id: the editor's outside-write merge (editor/sync.ts) and the worker's
// direct write at hand-off (src/handoff.ts) use the same rules.
import type { Answer, Finding, ParseResult, Review } from './format'
import { carryReview } from './gh-model'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Union of two id-keyed lists, keeping `outside`'s order, then what only `mine` added; drops ids
 *  `mine` removed since `base`. */
function unionById<T extends { id: string }>(base: T[], outside: T[], mine: T[]): T[] {
  const baseIds = new Set(base.map((x) => x.id))
  const mineIds = new Set(mine.map((x) => x.id))
  const outIds = new Set(outside.map((x) => x.id))
  return [
    ...outside.filter((x) => mineIds.has(x.id) || !baseIds.has(x.id)),
    ...mine.filter((x) => !outIds.has(x.id) && !baseIds.has(x.id))
  ]
}

const answersOf = (all: Answer[], mine: Answer[]) => {
  const byId = new Map(mine.map((a) => [a.id, a]))
  const list = all.map((a) => byId.get(a.id) ?? a)
  return list.length ? { answers: list } : {}
}

/** Three-way merge by finding id. The agent (outside) owns the findings, diff, fixes and its answers;
 *  the human (mine) owns decisions, questions, notes and finishing. Both sides' new thread entries
 *  and notes are kept. */
export function mergeReview(base: Review, outside: Review, mine: Review): Review {
  // The worker wrote this very review at hand-off: keep the disk's text so the tab matches the file.
  if (same(outside, mine)) return outside
  // 새로고침 or the refs-only fill moved the tab's diff and is not saved yet: its diff, head (and pinned commits), title and finding places win.
  let moved = !same(base.files, mine.files) || !same(base.github, mine.github)
  if (moved) {
    // The agent's findings and notes sit on the disk's diff: they follow their lines onto the tab's, as 새로고침 moved
    // the tab's own. One the new diff does not show keeps the disk's diff (새로고침 again carries or splits it).
    const carried = carryReview(outside, mine)
    if (carried.lost) moved = false
    else outside = { ...outside, findings: carried.review.findings, notes: carried.review.notes }
  }
  const baseById = new Map(base.findings.map((f) => [f.id, f]))
  const mineById = new Map(mine.findings.map((f) => [f.id, f]))
  const findings = outside.findings.map((o): Finding => {
    const m = mineById.get(o.id)
    if (!m) return o
    const b = baseById.get(o.id)
    const mineChangedDecision = !same(b?.decision, m.decision)
    const decision = mineChangedDecision ? m.decision : o.decision
    const placed = moved && b && (b.line !== m.line || b.endLine !== m.endLine)
    const { decision: _drop, ...rest } = placed ? { ...o, line: m.line, endLine: m.endLine } : o
    // Steps are the agent's, requests the human's; both merge by id, and the agent's copy of a request
    // (with answeredAt) wins.
    const explain =
      o.explain || m.explain
        ? {
            steps: unionById(b?.explain?.steps ?? [], o.explain?.steps ?? [], m.explain?.steps ?? []),
            requests: unionById(b?.explain?.requests ?? [], o.explain?.requests ?? [], m.explain?.requests ?? []),
            // On-the-spot answers are the editor's (the human side): mine wins, the agent only keeps them.
            ...answersOf(unionById(b?.explain?.answers ?? [], o.explain?.answers ?? [], m.explain?.answers ?? []), m.explain?.answers ?? [])
          }
        : undefined
    // 수정 확인 / 다시 열기 is the human's, on the fix both sides hold (same `at`); a fix the agent attached since starts unjudged.
    const fix = o.fix && m.fix && o.fix.at === m.fix.at && !same(b?.fix?.verdict, m.fix.verdict) ? { ...o.fix, verdict: m.fix.verdict } : o.fix
    return { ...rest, ...(fix ? { fix } : {}), ...(decision ? { decision } : {}), thread: unionById(b?.thread ?? [], o.thread, m.thread), ...(explain ? { explain } : {}) }
  })
  return {
    ...outside,
    ...(moved ? { files: mine.files, github: mine.github, ...(mine.repo && !same(mine.repo, base.repo) ? { repo: mine.repo } : {}), ...(mine.title !== base.title ? { title: mine.title } : {}), ...(mine.summary !== base.summary ? { summary: mine.summary } : {}) } : {}),
    status: mine.status !== base.status ? mine.status : outside.status,
    notes: unionById(base.notes, outside.notes, mine.notes),
    findings
  }
}

export function mergeResults(base: ParseResult, outside: ParseResult, mine: ParseResult): ParseResult {
  if (!base.ok || !outside.ok || !mine.ok) return outside
  const review = mergeReview(base.review, outside.review, mine.review)
  // The same object back, so the editor encodes the file's exact text (editor/sync.ts).
  return review === outside.review ? outside : { ok: true, review }
}
