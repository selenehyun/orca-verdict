// Three-way merge of a review by id: the editor's outside-write merge (editor/sync.ts) and the worker's
// direct write at hand-off (src/handoff.ts) use the same rules.
import { type Answer, type Finding, type Fix, type GithubSource, parseReview, type Review, type ReviewFile, SENDS, serializeReview, type Step, textTag, uniqueSelectionMarks } from './format'
import { carryReview, type Held, samePr, sized } from './gh-model'
import { judgedAs, outlasts, putBack, time, tookBack, unchanged } from './decisions'
import { codeOf } from './i18n'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** One finding in two texts: its id alone is no proof, every review counts its findings from `f1`. */
export const sameFinding = (f: Spot, g: Spot) => shareFinding([f], [g])
/** A finding as it is told from another: a short hash of its id and file with its title, and one with its message. */
export type Tags = [title: string, message: string]
type Spot = Pick<Finding, 'id' | 'file' | 'title' | 'message'> | Tags
export const spotOf = (f: Spot): Tags => (Array.isArray(f) ? f : [textTag(JSON.stringify([f.id, f.file, f.title])), textTag(JSON.stringify([f.id, f.file, f.message]))])
/** What tells a review from another. */
export type Named = { id?: string; branch?: string; title: string; github?: Pick<GithubSource, 'owner' | 'repo' | 'number'>; findings: Spot[] }
/** Enough of `r` for sameReview to say what it says of `r` itself, small enough for a message: its id, title and PR, and each finding's hashes. */
export const nameOf = (r: Review): Named => ({ ...(r.id ? { id: r.id } : {}), ...(r.branch ? { branch: r.branch } : {}), title: r.title, ...(r.github ? { github: { owner: r.github.owner, repo: r.github.repo, number: r.github.number } } : {}), findings: r.findings.map(spotOf) })
const shareFinding = (a: Spot[], b: Spot[]) => {
  const [titles, messages] = [0, 1].map((i) => new Set(b.map((g) => spotOf(g)[i])))
  return a.map(spotOf).some(([t, m]) => titles!.has(t) || messages!.has(m))
}
/** Whether two texts of one file are the same review, by id. One without an id (by hand, or an older build: every write of ours
 *  gives it one, mcp/tools.ts updateReview) is told by its findings, or by its title when one text has none.
 *  Of two different PRs they never are (a refresh gives a review its PR: one side without says nothing).
 *  shortcut: two without ids that share a finding's id, file and title count as one; give them ids (our first write does).
 *  shortcut: a hand edit that gives it an id and replaces all its findings at once counts as another review; nothing in the file links the two. */
export const sameReview = (a: Named, b: Named) =>
  !(a.branch && b.branch && a.branch !== b.branch) &&
  !(a.github && b.github && !samePr(a.github, b.github)) &&
  (a.id && b.id ? a.id === b.id : a.findings.length && b.findings.length ? shareFinding(a.findings, b.findings) : a.title === b.title)

/** The review selector carried by a queued MCP prompt, scoped to its PR if it has one. */
export const promptReview = ({ id, github }: Pick<Named, 'id' | 'github'>) =>
  id && github ? `${id}@${encodeURIComponent(github.owner.toLowerCase())}/${encodeURIComponent(github.repo.toLowerCase())}#${github.number}` : id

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

// The tab's copy only where it changed it. A copy still as it was in `base` belongs to the disk.
function preferChanged<T extends { id: string }>(all: T[], mine: T[], base: T[]): T[] {
  const was = new Map(base.map((x) => [x.id, x]))
  const changed = new Map(mine.filter((x) => !same(x, was.get(x.id))).map((x) => [x.id, x]))
  return all.map((x) => changed.get(x.id) ?? x)
}

const answersOf = (all: Answer[], mine: Answer[], base: Answer[]) => {
  const list = preferChanged(all, mine, base)
  return list.length ? { answers: list } : {}
}

/** `r`'s files with the lines they lack (an agent wrote the review without hunks) taken from `from`, each file only while
 *  the review still opens: a finding whose line that diff does not show (the branch moved) would leave a file that does not. */
export function fillHunks(r: Review, from: ReviewFile[], check = true): ReviewFile[] {
  const byPath = new Map(from.map((f) => [f.path, f]))
  const opens = (files: ReviewFile[]) => parseReview(serializeReview({ ...r, files })).ok
  const filled = r.files.map((f) => {
    const got = f.hunks ? undefined : byPath.get(f.path)
    return got?.hunks ? { ...got, ...f, hunks: got.hunks } : f
  })
  // shortcut: one whole-review parse per file when the full one fails (rare: the branch moved); validate per file if big reviews stall here.
  return !check || opens(filled) ? filled : filled.map((f, i) => (f === r.files[i] || opens(r.files.map((g, j) => (j === i ? f : g))) ? f : r.files[i]!))
}

type At = { line: number; endLine?: number; unconfirmed?: true; file?: string; path?: string; ref?: string }
/** What names a place's code, never its words: the file (or path and side) and the lines. */
const whereOf = (x: At) => JSON.stringify([x.file ?? x.path, x.ref ?? null, x.line, x.endLine ?? null])
/** The disk left the place where `base` had it (or `base` lacks it: editor/cards.ts), and the tab holds it in the same file. */
const tabPlaced = (was?: At, disk?: At, tab?: At) => !!disk && !!tab && (tab.file ?? tab.path) === (disk.file ?? disk.path) && tab.ref === disk.ref && (!was || whereOf(was) === whereOf(disk))
const find = <T extends { id: string }>(list: T[] | undefined, id: string) => list?.find((x) => x.id === id)
/** Every place of `carried` (the disk's review on the adopted diff; finding, note, edit, step, hop), each on its own: where the disk
 *  left it as `base` had it, or `base` lacks it (editor/cards.ts), at the line `mine` has: the tab's 새로고침 may have read the files
 *  to tell, which a merge cannot, or it is `base` carried onto the disk's own new diff. Whatever the disk set itself (another
 *  file, line or side), and every word, the disk's. */
function withTabPlaces(base: Review, outside: Review, mine: Review, carried: Review): Review {
  const at = <T extends At>(to: T, was?: At, disk?: At, tab?: At): T => {
    if (!tab || !tabPlaced(was, disk, tab)) return to
    const { unconfirmed: _u, endLine: _e, ...rest } = to
    return { ...rest, line: tab.line, ...(tab.endLine !== undefined ? { endLine: tab.endLine } : {}), ...(tab.unconfirmed ? { unconfirmed: true } : {}) } as T
  }
  const step = (s: Step, sb?: Step, so?: Step, sm?: Step): Step => {
    if (s.kind === 'code' && so?.kind === 'code' && sm?.kind === 'code') return !sb || sb.kind === 'code' ? at(s, sb, so, sm) : s // a step the disk turned into code is its own new one
    if (s.kind !== 'trace' || so?.kind !== 'trace' || sm?.kind !== 'trace' || sm.hops.length !== so.hops.length) return s
    // A trace the disk cut or grew is its own new one.
    if (sb && (sb.kind !== 'trace' || sb.hops.length !== so.hops.length)) return s
    return { ...s, hops: s.hops.map((h, i) => at(h, sb?.hops[i], so.hops[i], sm.hops[i])) }
  }
  const findings = carried.findings.map((f): Finding => {
    const [b, o, m] = [base, outside, mine].map((r) => find(r.findings, f.id))
    const steps = f.explain?.steps.map((s) => step(s, ...([b, o, m].map((x) => find(x?.explain?.steps, s.id)) as [Step?, Step?, Step?])))
    // An on-the-spot answer's steps too: one another tab added or moved keeps its own place.
    const answers = f.explain?.answers?.map((a) => {
      const [ab, ao, am] = [b, o, m].map((x) => find(x?.explain?.answers, a.id))
      return { ...a, steps: a.steps.map((s) => step(s, ...([ab, ao, am].map((x) => find(x?.steps, s.id)) as [Step?, Step?, Step?]))) }
    })
    const edits = f.edits?.map((e, i) => at(e, b?.edits?.[i], o?.edits?.[i], m?.edits?.[i]))
    return { ...at(f, b, o, m), ...(edits ? { edits } : {}), ...(steps ? { explain: { ...f.explain!, steps, ...(answers ? { answers } : {}) } } : {}) }
  })
  return { ...carried, findings, notes: carried.notes.map((n) => at(n, find(base.notes, n.id), find(outside.notes, n.id), find(mine.notes, n.id))) }
}
/** Every place of `r` in `files` (finding, note, edit, step, hop) marked unconfirmed, at its own line. */
function unsure(r: Review, files: string[]): Review {
  const mark = <T extends At>(x: T): T => (files.includes((x.file ?? x.path)!) ? { ...x, unconfirmed: true } : x)
  const step = (s: Step): Step => (s.kind === 'code' ? mark(s) : s.kind === 'trace' ? { ...s, hops: s.hops.map(mark) } : s)
  return {
    ...r,
    notes: r.notes.map(mark),
    findings: r.findings.map((f) => ({ ...mark(f), ...(f.edits ? { edits: f.edits.map(mark) } : {}), ...(f.explain ? { explain: { ...f.explain, steps: f.explain.steps.map(step), ...(f.explain.answers ? { answers: f.explain.answers.map((a) => ({ ...a, steps: a.steps.map(step) })) } : {}) } } : {}) }))
  }
}

/** Three-way merge by finding id. The agent (outside) owns the findings, diff, fixes and its answers;
 *  the human (mine) owns decisions, questions, notes and finishing. Both sides' new thread entries
 *  and notes are kept. `held`: the tab's files whose places are still on an earlier diff (gh-model.ts carryReview). `boxes`: the
 *  files its comment boxes are on. Throws when the two together are more than a review file takes (sized). */
export function mergeReview(base: Review, outside: Review, mine: Review, held?: Held, boxes?: string[]): Review {
  const merged = mergeWith(base, outside, mine, true, held)
  // As 새로고침 checks before it swaps (editor/github.ts): a carry the file format refuses (a finding off the lines its diff
  // shows) is not kept. The disk's own places stay, each it inherited marked: nothing guessed, nothing refused.
  return sized(merged.carried && !parseReview(serializeReview(merged.review)).ok ? mergeWith(base, outside, mine, false, held).review : merged.review, boxes)
}
function mergeWith(base: Review, outside: Review, mine: Review, carry: boolean, held?: Held): { review: Review; carried?: true } {
  // The worker wrote this very review at hand-off: keep the disk's text so the tab matches the file.
  if (same(outside, mine)) return { review: outside }
  let carried: true | undefined
  // The tab read in the lines a refs-only file lacks: the same diff, now shown. Only a place that waited for them moved.
  const read = same(base.github, mine.github) && same(base.repo, mine.repo) && !same(base.files, mine.files) && mine.files.length === base.files.length && base.files.every((f, i) => f.path === mine.files[i]!.path && (!f.hunks || same(f, mine.files[i])))
  // 새로고침 moved the tab's diff and is not saved yet: its diff, head (and pinned commits), title and finding places win.
  let checks = outside.checks
  // What the tab's answers are compared with: `base`'s, carried as the tab's were onto a new diff from the disk.
  let answersAt = base
  // Unless the disk brought a diff of its own too (another tab's 새로고침, saved): the saved one is never undone by an unsaved
  // older one; the tab's places follow onto it below, and 새로고침 reads the PR again from there.
  // A head the disk moved alone is the tab's base only at a hand-off, whose base takes the tab's head (editor/cards.ts).
  const theirs = !same(base.files, outside.files) || !same(base.repo, outside.repo) || (!same(base.github, outside.github) && !same(base.github, mine.github))
  let moved = !read && !theirs &&(!same(base.files, mine.files) || !same(base.github, mine.github))
  if (moved) {
    // The agent's findings and notes sit on the disk's diff: they follow their lines onto the tab's, as 새로고침 moved
    // the tab's own. One the new diff does not show keeps the disk's diff (새로고침 again carries or splits it).
    const carried = carryReview(outside, mine)
    // Only what the tab has not placed yet can be lost.
    const unplaced = <T extends { id: string } & At>(of: (r: Review) => T[]) => of(outside).filter((x) => !tabPlaced(find(of(base), x.id), x, find(of(mine), x.id)))
    if (carried.lost && carryReview({ ...outside, findings: unplaced((r) => r.findings), notes: unplaced((r) => r.notes) }, mine).lost) {
      // The tab's own notes and answers sit on its diff: back onto the disk's with it.
      moved = false
      const back = carryReview(mine, outside, {}, held).review
      mine = { ...mine, findings: back.findings, notes: back.notes }
    }
    else {
      // The agent has not reported since: what 새로고침 said of its checks stays.
      checks = same(outside.checks, base.checks) ? mine.checks : carried.review.checks
      outside = withTabPlaces(base, outside, mine, { ...outside, findings: carried.review.findings, notes: carried.review.notes })
    }
  } else if (theirs || !same(base.github, outside.github)) {
    // The disk brought a new diff: every place still on the old one follows its lines onto it. The tab's own notes and answers,
    // and what the agent left as it was at `base` (a place it moved itself is on its new diff already).
    // shortcut: what the two diffs cannot tell stays unconfirmed (no gh.lines read here, a merge is pure); 새로고침 confirms it.
    const onto = carryReview(mine, outside, {}, held).review
    mine = { ...mine, findings: onto.findings, notes: onto.notes }
    // Only with other lines or commits: a hand-off merges on the tab's head as the base's (editor/cards.ts), where the disk's same
    // diff holds its places.
    const { review: from, changed } = carryReview(base, outside, {}, held)
    // The agent has not reported since: its checks are of the head they ran on, as 새로고침 says (gh-model.ts checksAfter),
    // an empty commit (only the head moved) too.
    if (same(outside.checks, base.checks)) checks = from.checks
    answersAt = from
    if (!same(base.files, outside.files) || !same(base.repo, outside.repo)) {
      outside = withTabPlaces(base, outside, carry ? (read ? onto : from) : unsure(base, changed), outside)
      carried = true
    }
  } else if (read) outside = withTabPlaces(base, outside, mine, outside)
  const baseById = new Map(base.findings.map((f) => [f.id, f]))
  const mineById = new Map(mine.findings.map((f) => [f.id, f]))
  const findings = outside.findings.map((o): Finding => {
    const m = mineById.get(o.id)
    if (!m) return o
    const b = baseById.get(o.id)
    // Decided on both sides since: the newer decision stays (decisions.ts outlasts). One side only sent the decision they both
    // had: the other's new decision, or its undo of that one, stays.
    const [mineNew, diskNew] = [!unchanged(b?.decision, m.decision), !unchanged(b?.decision, o.decision)]
    // Taken back on one side since: the other's copy of it (a submission that lands late) is no news.
    const [mineBack, diskBack] = [tookBack(m, o, b), tookBack(o, m, b)]
    const mineDecides = diskBack.decision ? false : mineBack.decision ? true : mineNew !== diskNew ? mineNew : !same(b?.decision, m.decision) && (same(b?.decision, o.decision) || outlasts(m.decision, o.decision))
    // The disk's was sent after the tab's: the agent has that one (putBack).
    const { decision, undoneAt: undone, ...rest } = !mineDecides ? o : time(m.decision?.sentAt) < time(o.decision?.sentAt) ? putBack(outside, o, m.decision, m.undoneAt) : { ...o, decision: m.decision, undoneAt: m.undoneAt }
    // The same decision, or none, on both sides: the newest undo says since when, whichever side it is on.
    const undid = [...new Set([...(o.undid ?? []), ...(m.undid ?? [])])]
    const undoneAt = !unchanged(m.decision, o.decision) ? undone : time(m.undoneAt) > time(o.undoneAt) ? m.undoneAt : o.undoneAt
    // Steps are the agent's, requests the human's; both merge by id, and the agent's copy of a request
    // (with answeredAt) wins.
    const explain =
      o.explain || m.explain
        ? {
            steps: unionById(b?.explain?.steps ?? [], o.explain?.steps ?? [], m.explain?.steps ?? []),
            // The tab's answeredLive stays on the agent's copy too (as format.ts merges a request written twice).
            requests: unionById(b?.explain?.requests ?? [], o.explain?.requests ?? [], m.explain?.requests ?? []).map((q) => {
              const tab = m.explain?.requests.find((x) => x.id === q.id)
              const request = { ...tab, ...q }
              if (q.walkStop && !q.walkOrigin) delete request.walkOrigin
              // A finished answer clears the mark. A known error beats the provisional stopped reason.
              const live = [q, tab].filter((x) => x?.answeredLive)
              if (live.length) {
                const error = live.find((x) => codeOf(x?.error) !== 'live.stopped')?.error
                if (live.some((x) => !x?.error)) delete request.error
                else request.error = error ?? live[0]!.error
              }
              return request
            }),
            // On-the-spot answers are the editor's (the human side): mine wins, the agent only keeps them.
            ...answersOf(unionById(b?.explain?.answers ?? [], o.explain?.answers ?? [], m.explain?.answers ?? []), m.explain?.answers ?? [], find(answersAt.findings, o.id)?.explain?.answers ?? [])
          }
        : undefined
    // 수정 확인 / 다시 열기 is the human's, on the fix both sides hold (same `at`); a fix the agent attached since starts unjudged.
    // Judged on both sides: 다시 열기 is a decision too, so the verdict goes with the side whose decision stays.
    const judged = judgedAs(b?.fix?.at === o.fix?.at ? b?.fix : undefined)
    const mineJudged = judgedAs(m.fix)
    const diskJudged = judgedAs(o.fix)
    const myVerdict = !diskBack.verdict && (mineBack.verdict || (!same(judged, mineJudged) && (same(judged, diskJudged) || (m.fix?.verdict === o.fix?.verdict ? time(m.fix?.judgedAt) > time(o.fix?.judgedAt) : mineDecides))))
    const { verdict: _v, judgedAt: _j, ...asFixed } = o.fix ?? ({} as Fix)
    const fix = o.fix && m.fix && o.fix.at === m.fix.at && myVerdict ? { ...asFixed, ...judgedAs(m.fix) } : o.fix
    return { ...rest, ...(fix ? { fix } : {}), ...(decision ? { decision } : {}), ...(undoneAt ? { undoneAt } : {}), ...(undid.length ? { undid } : {}), thread: unionById(b?.thread ?? [], o.thread, m.thread), ...(explain ? { explain } : {}) }
  })
  const beforeExplanations = base.selectionExplanations ?? []
  const tabExplanations = mine.selectionExplanations ?? []
  const selectionExplanations = preferChanged(unionById(beforeExplanations, outside.selectionExplanations ?? [], tabExplanations), tabExplanations, beforeExplanations)
  const sends = [...(outside.sends ?? []), ...(mine.sends ?? []).filter((x) => !base.sends?.includes(x) && !outside.sends?.includes(x))].slice(-SENDS)
  const merged: Review = {
    ...outside,
    ...(sends.length ? { sends } : {}),
    ...(checks ? { checks } : {}),
    ...(moved ? { files: mine.files, github: mine.github, ...(mine.repo && !same(mine.repo, base.repo) ? { repo: mine.repo } : {}), ...(mine.title !== base.title ? { title: mine.title } : {}), ...(mine.summary !== base.summary ? { summary: mine.summary } : {}) } : {}),
    status: mine.status !== base.status ? mine.status : outside.status,
    notes: unionById(base.notes, outside.notes, mine.notes),
    ...(selectionExplanations.length ? { selectionExplanations: uniqueSelectionMarks(selectionExplanations) } : {}),
    findings
  }
  // Read at the commits the disk's review names still; else they are read again (editor/main.ts show).
  return { review: read && same(base.repo, outside.repo) ? { ...merged, files: fillHunks(merged, mine.files) } : merged, ...(carried ? { carried } : {}) }
}
