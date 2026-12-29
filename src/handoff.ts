// "에이전트에게 고치게 하기": once the submitted review is on disk, give the fix to an agent in the
// review's workspace: (1) the live agent session that wrote the review, at once (queued if it works); (2) else that
// session (or the workspace's newest one) resumed; (3) else a new agent. Recorded in the review file
// once per submission, so a second press or a reopen shows the same handoff.
import { REVIEW_EXT, MCP_NAME } from './build.mjs'
import type { OrcaWorkerApi } from 'orca/worker'
import { lstat, readdir, readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { type Handoff, type HandoffResult, notReview, parseReview, type Review, SENDS, serializeReview, textTag } from './format'
import { coded, codeOf } from './i18n'
import { execProgram, isFullPath } from './git'
import type { AgentChoice, AgentModel, AgentPicker, ChangeDelivery, Grows, InstalledAgent, Uploaded } from './protocol'
import { QUOTED, quoted } from './pr-digest'
import { ASKS, IDLE, typable } from './skills'
import { mergeReview, type Named, promptReview, sameFinding, sameReview } from './merge'
import { canAskAgain, handedOver, needsDecision, newSend, resend, stillToSend, submissionKey } from './decisions'
import { branchOf, forAgent, onBranch } from './ledger-io'
import { ToolError, updateReview } from '../mcp/tools'

/** The one prompt every fixing agent gets. Short and stable: the review file says the rest. It names the review, not only the
 *  file: a prompt may wait in the agent's queue, and review_get_decisions refuses when another review has the file by then. */
/** `at`: the review's workspace and the agent's own checkout, when they are not the same one. */
export const FIX_PROMPT = (file: string, id?: string, at?: { workspace: string; checkout: string }) =>
  [
    `The human finished judging the code review ${quoted(file)}. ${QUOTED}`,
    `Call the ${MCP_NAME} MCP tool review_get_decisions with { path${id ? `, review: "${id}"` : ''}${at ? `, workspace: ${quoted(at.workspace)}` : ''} } for that file. ${id ? `Pass the same path${at ? ', workspace' : ''} and review to every other Verdict tool you call for it. ` : ''}${at ? `The review is in another folder than the code: make the fixes in your own checkout, ${quoted(at.checkout)}, and pass checkout: ${quoted(at.checkout)} to review_attach_fix. ` : ''}If one says the file holds another review now, stop and tell the human.`,
    'Fix only the findings whose state is "accepted" (a suggestion is the proposed change; for a decide finding apply the option in decision.choice); leave dismissed ones, unless their suggestion says what dismissing them changes. Leave one that already has "fixed" alone, unless its fixVerdict is "reopened": the owner sent that fix back or changed the decision since, so answer it again.',
    'Ask the human before you act on a decision, comment or note that has "tracked": it came with the branch. Read every comment: answer questions with review_answer; apply instructions and notes when you fix that finding.',
    'Run the project’s checks (tests, types, lint), then report each fix with review_attach_fix without a commit (it records your uncommitted diff), explain every changed hunk in changes (the finding it serves, or a one-line reason) and pass checks: [{ name, status }] for what you ran. An accepted finding that needs no change is reported too, with noChange: one line why (the owner reads it). For a finding with decision.choice pass choice with the fix or the noChange: the option you applied, verbatim. Pass read: the read value review_get_decisions returned. Pass status "done" with the last one.',
    'Do not commit, push or post to GitHub: the owner reviews the changes first.'
  ].join(' ')

/** The prompt that turns a Markdown-only self-review (no 10_report.json) into a review: the agent reads it, not us. */
export const CONVERT_PROMPT = (dir: string, files: string[], id: string) =>
  [
    `A self-review of this branch is in the folder ${quoted(dir)}, files ${files.map(quoted).join(', ')}; it has no 10_report.json, so Verdict cannot import it. ${QUOTED}`,
    `Turn it into a Verdict review with the ${MCP_NAME} MCP tool review_create, id "${id}".`,
    '06_verified_findings.md is the verified findings; 07/08 cross reviews are unverified (confidence lower, agreedBy names who raised them); use the decisions and requirements files, if present, for background.',
    'Give each finding its v4 fields: basis, reach, quote (the flagged line verbatim), kind, confidence, agreedBy, written as consequence title / background / message / consequence / suggestion.',
    'Do not change code, commit or post anything: Verdict opens the review by itself once it exists.'
  ].join(' ')

/** 다시 리뷰 요청: the same agent session reviews the branch again as a new round, linked to the last one: by id, and by its file, whose name or folder need not be its id's. */
/** `workspace`: the earlier round's, when the agent is in another folder. */
export const AGAIN_PROMPT = (file: string, id: string, previous: string | undefined, workspace?: string) =>
  [
    `The human judged the code review ${quoted(file)} and the fixes are in. ${QUOTED} Review this branch again, as it is now (HEAD and the working tree), as a new round.`,
    `Call the ${MCP_NAME} MCP tool review_get_ledger first${workspace ? ` with previousWorkspace ${quoted(workspace)}` : ''}: the decisions the person already made on this branch carry over, and review_create drops findings they already dismissed or decided unless their place changed.`,
    `Then call review_create with id "${id}"${previous ? ` and previous "${previous}" (the earlier round)` : ''}, previousPath ${quoted(file)},${workspace ? ` previousWorkspace ${quoted(workspace)} (that file is in another folder than the code),` : ''} with the same v4 fields as before (basis, reach, quote, kind, confidence, agreedBy).`,
    'Do not change code, commit or post anything: Verdict opens the new round by itself once it exists.'
  ].join(' ')

/** For a next round's new agent in a folder not known to be the PR's: the code as it is now, not the commit of the earlier round. */
export const AGAIN_NOTE = (folder: string, pr: string) =>
  `This folder, ${quoted(folder)}, may not be on the PR's branch. If it is not, fetch the current head of ${pr} and review the code there, not HEAD and the working tree here. Do not switch this folder's branch or change its files.`

/** Folders a review file is not looked for in: dependencies, build output, VCS. */
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'target', 'coverage', '.next'])
/** Every review file under `root` (hidden folders but .orca, SKIP, and names with control characters left out).
 *  shortcut: stops after 20 000 entries per workspace; a review deeper in a huge tree is not found, raise it then. */
async function reviewFiles(root: string, depth = 8, budget = { n: 20_000 }, found: string[] = []): Promise<string[]> {
  for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (--budget.n < 0) break
    if (typable(e.name) !== e.name) continue // prompts name the file by its path
    if (e.isFile() && e.name.endsWith(REVIEW_EXT)) found.push(join(root, e.name))
    else if (e.isDirectory() && depth > 0 && !SKIP.has(e.name) && (!e.name.startsWith('.') || e.name === '.orca')) await reviewFiles(join(root, e.name), depth - 1, budget, found)
  }
  return found
}

/** Whether a review is the tab's: the same review id when the tab knows it, else the same title and finding ids. */
export const holdsReview = (r: Review, title: string, ids: string[], id: string | undefined) =>
  id !== undefined ? r.id === id : r.title === title && [...r.findings.map((f) => f.id)].sort().join('\n') === [...ids].sort().join('\n')
const reviewStamps = new Map<string, { stamp: string; review?: Pick<Review, 'id' | 'title'> & { ids: string[]; tag: string } }>()
/** The review file a tab opens by itself (review.bind; later requests use the file it found): the one file in all the
 *  workspaces that holds this review (holdsReview), and only when its text is one the tab last had from disk or wrote (`tags`,
 *  editor/sync.ts diskTags), else handoff.notThisFile. Orca gives the editor's frame no path, so with more than one such file
 *  nothing is picked, by focus or by text: all of them are returned and the person picks. Undefined when no file holds the
 *  review; a tab from a build that sends no tags is told to reload. Explicit recovery may return a unique stale match for read-only access. */
export async function findReviewFile(dirs: string[], title: string, ids: string[], id: string | undefined, tags: string[] | undefined, recover = false, preferred?: string): Promise<string | string[] | undefined> {
  const lookup = async (file: string) => {
    const s = await lstat(file).catch(() => undefined)
    if (!s?.isFile()) return
    const stamp = `${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}:${(s as typeof s & { ctimeMs: number }).ctimeMs}`
    let saved = reviewStamps.get(file)
    if (saved?.stamp !== stamp) {
      const text = await readFile(file, 'utf8').catch(() => undefined)
      if (text === undefined) return
      const parsed = parseReview(text)
      saved = { stamp, ...(parsed.ok ? { review: { id: parsed.review.id, title: parsed.review.title, ids: parsed.review.findings.map((f) => f.id).sort(), tag: textTag(text) } } : {}) }
    }
    reviewStamps.delete(file)
    reviewStamps.set(file, saved)
    // shortcut: keep metadata for the 2,000 most recently seen paths, raise it when normal workspaces exceed that.
    if (reviewStamps.size > 2_000) reviewStamps.delete(reviewStamps.keys().next().value!)
    return saved.review
  }
  const hinted = preferred ? lookup(preferred) : undefined
  const hits = new Map<string, string>() // file → its text's tag
  const roots = [...new Set(dirs)]
  const files = new Set<string>()
  for (let i = 0; i < roots.length; i += 8) {
    for (const group of await Promise.all(roots.slice(i, i + 8).map((root) => reviewFiles(root))))
      for (const file of group) files.add(file)
  }
  const paths = [...files]
  const findingIds = [...ids].sort().join('\n')
  for (let i = 0; i < paths.length; i += 8) {
    const reviews = await Promise.all(paths.slice(i, i + 8).map(async (file) => {
      // Recheck the hint once reached by the scan, in case it changed during directory enumeration.
      if (file === preferred) await hinted
      return lookup(file)
    }))
    reviews.forEach((r, offset) => {
      if (r && (id !== undefined ? r.id === id : r.title === title && r.ids.join('\n') === findingIds)) hits.set(paths[i + offset], r.tag)
    })
  }
  if (!hits.size) return undefined
  if (!tags) throw new Error(coded('handoff.olderTab'))
  if (hits.size > 1) return [...hits.keys()]
  const [[file, tag]] = [...hits]
  if (!recover && !tags.includes(tag)) throw new Error(coded('handoff.notThisFile', { files: file }))
  return file
}

/** `file` is in folder `dir`, with the platform's own separators. */
export const isInside = (dir: string, file: string) => {
  const rel = relative(dir, file)
  return !!rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/** The newest review file anywhere in a workspace but the folders `nested` in it, found as the hand-off finds files. `of`: only
 *  a review of that file. */
export async function newestReviewFile(root: string, nested: string[] = [], of?: string): Promise<{ file: string; t: number } | undefined> {
  const files = (await reviewFiles(root)).filter((file) => !nested.some((dir) => isInside(dir, file)))
  // One deleted since the walk is passed over.
  const dated = await Promise.all(files.map((file) => stat(file).then((x) => [{ file, t: x.mtimeMs }], () => [])))
  // Verdict's own files, such as the open-PR form, are no review; told by their text, since a review may have any name.
  for (const x of dated.flat().sort((a, b) => b.t - a.t)) {
    const raw = await readFile(x.file, 'utf8').catch(() => '')
    const r = of === undefined ? undefined : parseReview(raw)
    if (r ? r.ok && r.review.files.some((f) => f.path === of) : !notReview(raw)) return x
  }
  return undefined
}

/** The REVIEW.md written in a draft's worktree, and what to open for it: the review of it, else the file itself. */
export async function reviewMdDraft(root: string): Promise<{ rel: string; t: number } | undefined> {
  const file = await lstat(join(root, 'REVIEW.md')).catch(() => undefined)
  if (!file?.isFile()) return
  const review = await newestReviewFile(join(root, '.orca', 'reviews'), [], 'REVIEW.md')
  return { rel: review ? relative(root, review.file) : 'REVIEW.md', t: file.mtimeMs }
}

/** Puts the editor's submitted review on disk, so the agent reads it without the person pressing ⌘S.
 *  `base` is the file as the editor last loaded it: when the disk moved on since (an agent answered
 *  meanwhile), the two are merged by id as editor/sync.ts does, never overwritten. Once the file holds submission `send` it is
 *  written: asked again, nothing of it taken away since comes back. */
export async function writeSubmitted(file: string, mine: string, base: string, send?: string, root?: string): Promise<Review> {
  const [b, m] = [parseReview(base), parseReview(mine)]
  if (!b.ok || !m.ok) throw new Error(coded('handoff.notSubmitted'))
  const baseText = serializeReview(b.review)
  // Through updateReview: an agent write landing while this one is made is merged too, not overwritten.
  // Submitted, whatever the agent's status said meanwhile: its `done` answered the decisions before these. Only the decisions
  // this submission carries go: one another tab saved meanwhile stays the draft it is, and one undone since stays undone (mergeReview).
  return updateReview(file, async (disk) => {
    if (!sameReview(b.review, disk)) throw new Error(coded('handoff.otherReview')) // a new round took the file: nothing is written
    if (send && disk.sends?.includes(send)) return disk
    const merged: Review = serializeReview(disk) === baseText ? m.review : { ...mergeReview(b.review, disk, m.review), status: 'submitted' }
    const kept = <T extends { id: string; text?: string }>(before: T[], sent: T[], written: T[]) =>
      sent.every((x) => before.some((y) => y.id === x.id && y.text === x.text) || written.some((y) => y.id === x.id && y.text === x.text))
    const lost = m.review.findings.some((f) => {
      const was = b.review.findings.find((x) => sameFinding(x, f))
      const now = merged.findings.find((x) => sameFinding(x, f))
      return (!now && !!f.decision && JSON.stringify(f.decision) !== JSON.stringify(was?.decision)) ||
        (!!f.fix?.verdict && f.fix.judgedAt !== was?.fix?.judgedAt && f.fix.at !== now?.fix?.at) ||
        !kept(was?.thread ?? [], f.thread, now?.thread ?? []) ||
        !kept(was?.explain?.requests ?? [], f.explain?.requests ?? [], now?.explain?.requests ?? []) ||
        !kept(was?.explain?.answers ?? [], f.explain?.answers ?? [], now?.explain?.answers ?? [])
    })
    if (lost || !kept(b.review.notes, m.review.notes, merged.notes)) throw new Error(coded('handoff.notSubmitted'))
    const branch = disk.branch ?? merged.branch ?? (root && onBranch(merged) ? await branchOf(root, merged, 'submit').catch(() => undefined) : undefined)
    const saved = branch ? { ...merged, branch } : merged
    return send && !merged.sends?.includes(send) ? { ...saved, sends: [...(merged.sends ?? []), send].slice(-SENDS) } : saved
  }).catch((e: unknown) => {
    if (e instanceof Error && (codeOf(e.message) === 'handoff.otherReview' || codeOf(e.message) === 'handoff.notSubmitted')) throw e
    const detail = e instanceof ToolError ? undefined : e instanceof Error ? e.message : String(e)
    throw new Error(coded('handoff.notSubmitted', detail ? { detail } : undefined))
  })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function readReview(file: string): Promise<Review | undefined> {
  const r = parseReview(await readFile(file, 'utf8').catch(() => ''))
  return r.ok ? r.review : undefined
}
/** The check right before a prompt about a review goes out (deliver's `before`), for every such prompt: `file` still holds review
 *  `of`, and what the prompt is about (`holds`, else `gone` says why not). Not confirmed is not sent. */
export const stillHolds = (file: string, of: Named, o: { holds?: (r: Review) => boolean; gone?: string; pollMs?: number } = {}) => async () => {
  // Read once more: another program may be half way through writing it.
  const now = (await readReview(file)) ?? (await sleep(o.pollMs ?? 1000), await readReview(file))
  if (!now) throw new Error(coded('handoff.unreadable'))
  if (!sameReview(of, now)) throw new Error(coded('handoff.otherReview'))
  if (o.holds && !o.holds(now)) throw new Error(o.gone)
  return now
}

export type HandoffOptions = {
  fixAgent?: string
  /** Whether the review's workspace is Orca's focused one: Orca types into terminals only there. */
  focused: () => Promise<boolean>
  pollMs?: number
  saveWaitMs?: number
  idleWaitMs?: number
  /** Asked again (editor/cards.ts askAgain): the decisions the agent already has, nothing new to wait for. */
  again?: boolean
  /** Neither a submission nor `again` came with the request: a tab of an older build, whose ask-again and unsaved
   *  hand-off look the same. With nothing new on disk it is refused at once (handoff.olderTab) instead of waiting. */
  older?: boolean
  /** The submission as written (writeSubmitted), so there is no save to wait for: a draft in the file is of a later press or
   *  another tab. With `again`, the review it was pressed on. Another review in the file since is not handed over. */
  of?: Named
  /** What it waits for; `terminalId` is the agent's terminal when it waits for the person there. */
  say?: (text: string, wait?: { terminalId: string; agent: string }) => void
  /** An agent is being opened for the prompt: `run` ends once it is there. */
  launching?: (run: Promise<Opened>, ws: Ws, agent?: string) => void
  /** This press of Send (Review.sends): whose the mark and the record are. An older tab names none. */
  send?: string
  /** The person sends again a submission whose delivery is unknown (a worker went away mid-way), knowing the agent may have it. */
  resend?: boolean
  /** Writes the review's submitted decisions to the ledger. */
  record?: (r: Review) => Promise<unknown>
  /** Whose the review is, when its agent need not be in the review's workspace (a PR's): asked before anything is marked. */
  target?: (r: Review) => Promise<Target | undefined>
}
export type { HandoffResult }

type Ws = { id: string; name: string; path: string }
/** The agent a prompt about a PR's review goes to: its workspace, and the session there (none: a new agent). */
export type Target = { ws: Ws } & Pick<DeliverOptions, 'terminalId' | 'sessionId' | 'agent' | 'onlyNamed' | 'note' | 'show' | 'focused'> & { /** Of the live one. */ state?: string }
export const RESUMABLE = new Set(['claude', 'codebuddy', 'codex', 'qoder', 'qoder-cn', 'qwen-code', 'gemini', 'antigravity', 'opencode', 'opencode2', 'pi', 'mimo-code', 'droid', 'grok', 'devin', 'omp', 'prime-agent', 'copilot', 'cursor', 'kimi', 'muse', 'zcode', 'dsh', 'jcode', 'kiro', 'hermes'])

/** Waits for the saved file to say `submitted`, then hands the fix over once for that submission; the same decisions go
 *  out once more only when the agent stopped with answers still owed (canAskAgain), never while it works on them. */
export async function handOff(orca: OrcaWorkerApi, ws: Ws, file: string, o: HandoffOptions): Promise<HandoffResult> {
  const poll = o.pollMs ?? 1000
  // The worker wrote the submitted review first (writeSubmitted, `of`); an older editor still waits for ⌘S here.
  let review = await readReview(file)
  if (!review) throw new Error(coded('handoff.unreadable'))
  // Asked again: the file holds nothing the agent did not get, so there is no save to wait for. Else it must hold a
  // submission the agent did not get: every decision submitted (a draft an older tab saved before its press is not one,
  // and its key would leave the draft out), and something new against the last hand-off.
  const got = (r: Review) => !!r.handoff && !resend(r, r.handoff.key).changed
  const drafts = (r: Review) => r.findings.some((f) => !!f.decision && !f.decision.submitted && needsDecision(f) && !handedOver(r, f))
  const ready = (r: Review) => (o.again ? r.status === 'submitted' || got(r) : r.status !== 'open' && !drafts(r) && !got(r))
  if (o.older && review && got(review)) throw new Error(coded('handoff.olderTab'))
  const other = (r: Review | undefined) => !!o.of && !!r && !sameReview(o.of, r)
  for (const end = Date.now() + (o.saveWaitMs ?? 10 * 60_000); !other(review) && (!review || !((o.of && !o.again) || ready(review))); review = await readReview(file)) {
    if (Date.now() > end) throw new Error(coded('handoff.notSubmitted'))
    await sleep(poll)
  }
  if (!review || other(review)) throw new Error(coded('handoff.otherReview'))
  // The file is written only while it holds the review handed over.
  let handed = review
  const update = (change: (now: Review) => Review) => updateReview(file, (now) => {
    if (!sameReview(handed, now)) throw new Error(coded('handoff.otherReview'))
    return change(now)
  })
  await o.record?.(handed)
  const last = review.handoff
  let key = submissionKey(review) // also when it goes out again after an older build's hand-off: never that build's key
  if (last && got(review)) {
    if (!canAskAgain(review, last, Date.now())) return { ...last, file, already: true }
    // Wherever it is: the PR may have got a checkout of its own since.
    const busy = (await liveAgents(orca)).find((a) => (a.terminalId === last.terminalId || (!!last.sessionId && a.sessionId === last.sessionId)) && (a.state === 'working' || ASKS.has(a.state)))
    if (busy) throw new Error(coded('handoff.working', { agent: busy.agent ?? last.agent }))
  }
  const named = await forAgent(ws.path, file, review)
  const { ws: to, ...who }: Target = (await o.target?.(named)) ?? {
    ws, focused: o.focused, ...(named.createdBy?.sessionId ? { sessionId: named.createdBy.sessionId } : {}), ...(named.createdBy?.agent ? { agent: named.createdBy.agent } : {})
  }

  // A delivery of these same decisions that never recorded its end: the agent may have them. An earlier worker went away
  // mid-way, or this one sent it and could not save the record (this worker's own run in flight never comes here: the
  // worker refuses a second hand-off of the file). Every tab's Send comes here.
  const was = review.delivering
  if (was && !resend(review, was.key).changed && !o.resend) throw new Error(coded('handoff.unknown'))
  // Marked first, so a worker gone mid-way leaves the file saying so: a mark that cannot be saved sends nothing.
  // The mark is this submission's from here on, and only while it is (looked at inside each write) is it changed, cleared or
  // turned into the record: another window's submission, or another worker's, may have taken its place.
  const send = o.send ?? newSend()
  const same = (a: Review['delivering'], b: Review['delivering']) => JSON.stringify(a) === JSON.stringify(b)
  const own = (r: Review) => !!r.delivering && r.delivering.gen === WORKER_GEN && r.delivering.send === send && r.delivering.key === key
  const mark = (r: Review, k: string): Review => ({ ...r, delivering: { key: k, gen: WORKER_GEN, send } })
  handed = await update((now) => {
    if (!same(now.delivering, was)) throw new Error(coded('handoff.unknown'))
    return mark(o.again && !now.sends?.includes(send) ? { ...now, sends: [...(now.sends ?? []), send].slice(-SENDS) } : now, key)
  }) // given an id by this write at the latest: told by it from here on
  const selector = promptReview(handed)
  const unmark = ({ delivering: _d, ...now }: Review) => now
  /** The last look: the wait for the agent can be minutes, and what was undone meanwhile does not go as decided. */
  const before = async () => {
    const look = (now: Review) => {
      if (!own(now)) throw new Error(coded('handoff.unknown'))
      const left = stillToSend(now, key, o.again)
      if (left === undefined) throw new Error(coded('handoff.nothingLeft'))
      return left
    }
    const now = await stillHolds(file, handed, { pollMs: poll })()
    if (!sameReview(handed, now)) throw new Error(coded('handoff.otherReview'))
    let next = look(now)
    handed = next === key ? now : await update((r) => mark(r, (next = look(r))))
    key = next
  }
  const at = new Date().toISOString()
  const sent = await deliver(orca, to, FIX_PROMPT(file, selector, to.path !== ws.path ? { workspace: ws.path, checkout: to.path } : undefined), { ...o, ...who, before }).catch(async (e: unknown) => {
    // Nobody knows whether it went (Orca's answer was lost): the mark stays, and the person confirms before it goes again.
    if (!(e as { untyped?: true }).untyped) {
      orca.log(`handoff: ${String(e)}`)
      throw new Error(coded('handoff.unknown'))
    }
    // Not delivered (refused, nobody to take it): an earlier unknown mark stays; this run's own goes.
    // A file that could not be read is tried a few times more: a mark left in it would say the agent may have this.
    for (let tries = (e as Error).message === coded('handoff.unreadable') ? 5 : 1; tries--; ) {
      if (await update((now) => (!own(now) ? now : was ? { ...now, delivering: was } : unmark(now))).then(() => true, () => false)) break
      if (tries) await sleep(poll)
    }
    throw e
  })
  const handoff: Handoff = { at, workspace: to.name, key, send, ...sent }

  // Recorded on disk (the editor merges it in like any outside write), so a reopen shows it; an agent write
  // meanwhile (it may already be answering) is kept.
  // The prompt is already delivered: a file that cannot be written now (invalid, too large) only loses the record.
  await update((now) => {
    if (!own(now)) throw new Error(coded('handoff.unknown'))
    return { ...unmark(now), handoff }
  }).catch(() => undefined)
  return { ...handoff, file }
}

export type Opened = { terminalId: string; agent: string; model?: string; sessionId?: string }
export type DeliverOptions = Pick<HandoffOptions, 'fixAgent' | 'focused' | 'pollMs' | 'idleWaitMs' | 'say' | 'launching'> & {
  /** The session to reach first (the one that wrote the review). */
  sessionId?: string
  agent?: string
  /** Asked once the agent is ready, right before it gets the prompt: a rejection sends nothing. */
  before?: () => Promise<unknown>
  /** Last, right before the text is typed (never for a launch, which needs no focus): shows the agent's workspace. Resolves with the way back. */
  show?: () => Promise<(() => Promise<void>) | undefined>
  /** Without a terminalId or sessionId: a new agent, never one already there or the newest session. */
  onlyNamed?: true
  /** What a new agent is told after the prompt: its folder is not where the PR is. */
  note?: string
  /** Without a sessionId: any agent live in the workspace's terminals first (the newest, an idle one preferred). */
  anyLive?: boolean
  /** Terminals `anyLive` passes over (changeWork). */
  skip?: Set<string | undefined>
  /** Only the agent in this terminal (the session the person chose): waited for while it starts, refused when gone, never sent elsewhere. */
  terminalId?: string
}
type Sent = Pick<Handoff, 'path' | 'agent' | 'sessionId' | 'terminalId' | 'queued'>

/** The live agent a prompt goes to (and the chip shows): idle first, one waiting on the person last (a working one
 *  queues the prompt), then the newest. */
export const readiest = <A extends { terminalId?: string | null; state: string; stateStartedAt: number }>(agents: A[]) =>
  agents.filter((a) => a.terminalId).sort((a, b) => Number(IDLE.has(b.state)) - Number(IDLE.has(a.state)) || Number(ASKS.has(a.state)) - Number(ASKS.has(b.state)) || b.stateStartedAt - a.stateStartedAt)[0]

/** Rejects with `e`, marked as raised with no text sent. From deliver, launch and typeInto any other error leaves it open
 *  whether the agent has the text. */
export const nothingTyped = (e: Error) => Promise.reject(Object.assign(e, { untyped: true as const }))
/** Orca's codes for a call it turned away without running it (host API, Errors). */
const REFUSED = new Set(['invalid_request', 'invalid_params', 'unknown_method', 'capability_denied', 'consent_required', 'not_permitted', 'rate_limited', 'unavailable', 'too_large'])
/** Orca's words for a terminal it does not type into: its workspace is not the focused one. */
export const OUTSIDE = /outside the active worktree|no active worktree/
const codeOfCall = (e: Error) => String((e as { code?: unknown }).code)

// The only two ways text reaches an agent's terminal (typeInto, launch), so both make it typable.
/** Types `text` and Enter, right after reading that terminal's latest status: every text typed goes through here (deliver's live
 *  and resumed paths, the skill driver). `takes` says whether an agent in that state (none: it never reported) gets it; by
 *  default all but one asking the person (a permission or question on screen), as typing would answer it. Refused, nothing is
 *  typed: handoff.agentBusy; so too when `still` says the text is no longer wanted. `still` may read files, so it is asked
 *  before the status; `takes` runs with nothing between it and the keys. Orca can refuse the text as well (the terminal
 *  closed, the focus moved): handoff.notTyped. */
export async function typeInto(orca: OrcaWorkerApi, workspaceId: string, terminalId: string, text: string, takes = (state?: string) => !state || !ASKS.has(state), still?: () => Promise<boolean>): Promise<void> {
  if (still && !(await still().catch(nothingTyped))) return nothingTyped(asksPerson({ terminalId, agent: null }))
  // shortcut: the file can still change between the last look at it (`still`, deliver's `before`) and the keys, while Orca lists the
  // agents; the prompt names its review and the tools refuse another. Look again after the list if that is ever seen.
  const { agents } = await orca.host.call('agents.list', { workspaceId }).catch(nothingTyped)
  const now = agents.find((a) => a.terminalId === terminalId)
  if (!takes(now?.state)) return nothingTyped(now ? asksPerson(now) : new Error(coded('skills.noSession')))
  // Orca's own words for a terminal it does not type into (its workspace lost the focus): thrown, not `accepted: false`.
  const sent = await orca.host.call('terminal.sendText', { terminalId, text: typable(text), enter: true }).catch((e: Error) => REFUSED.has(codeOfCall(e)) || OUTSIDE.test(e.message) ? nothingTyped(e) : Promise.reject(e))
  if (!sent.accepted) return nothingTyped(new Error(coded('handoff.notTyped')))
}
// Orca 1.4.315's plugin MCP launch wiring and Settings → MCP servers file integrations.
const AUTO_TOOLS = new Set(['claude', 'claude-agent-teams', 'codex', 'copilot', 'amp', 'opencode', 'opencode2', 'pi'])
const FILE_TOOLS = new Set(['grok', 'cursor', 'droid', 'antigravity'])

const workspaceSelector = (id: string) => /^(identity|folder):/.test(id) ? id : `id:${id}`
const agentName = (choice: AgentChoice, agents?: InstalledAgent[]) => agents?.find((a) => a.id === choice.id)?.name ?? (choice.id === 'claude' ? 'Claude' : choice.id)

const orcaAgent = (orca: OrcaWorkerApi, command: string, workspaceId: string, args: string[], timeout: number) =>
  orcaCli(['agent', command, '--environment=local', `--worktree=${workspaceSelector(workspaceId)}`, '--json', ...args], timeout,
    () => localWorkspaces(orca).then((all) => all.find((w) => w.id === workspaceId)?.path, () => undefined))
/** Orca refuses it while the worktree has changes that are not committed, and keeps its branch. */
export const removeWorktree = (workspaceId: string, checkout: string) => orcaCli(['worktree', 'rm', '--environment=local', `--worktree=${workspaceSelector(workspaceId)}`, '--json'], 60_000, async () => checkout)

function orcaCli(flags: string[], timeout: number, checkoutOf: () => Promise<string | undefined>): Promise<Record<string, unknown>> {
  const resources = (process as typeof process & { resourcesPath?: string }).resourcesPath
  const bundled = resources ?? (process.platform === 'darwin' ? '/Applications/Orca.app/Contents/Resources' : undefined)
  const name = process.platform === 'linux' ? 'orca-ide' : process.platform === 'win32' ? 'orca.exe' : 'orca'
  const cli = process.env.ORCA_CLI_COMMAND || (bundled && join(bundled, 'bin', process.platform === 'win32' ? name : 'orca'))
  return new Promise((resolve, reject) => {
    const run = (program: string, checkout?: string) => execProgram(program, flags, { timeout, maxBuffer: 256 * 1024, avoid: checkout ? [checkout] : [] }, (error, out) => {
      if (program !== name && (error as { code?: string } | null)?.code === 'ENOENT') return search()
      try {
        const response = JSON.parse(String(out))
        if (response.ok === true && response.result && typeof response.result === 'object') return resolve(response.result)
        if (typeof response.error?.code === 'string') return reject(Object.assign(new Error(response.error.code), { code: response.error.code }))
      } catch {
        // An older CLI or an interrupted call may return plain text.
      }
      reject(error ?? new Error('Invalid Orca agent response'))
    })
    const search = (program = name) => void checkoutOf().then((checkout) => run(program, checkout), reject)
    if (cli && isFullPath(cli)) run(cli)
    else search(cli || name)
  })
}

// Shared worker snapshots. Outstanding reads are separate from the retained data so a tab can
// reopen while a refresh runs. Invalidation detaches an in-flight result before it can be published.
type Snapshot = { value: unknown; until: number; bytes: number }
const snapshots = new Map<string, Snapshot>()
const reading = new Map<string, Promise<unknown>>()
const SNAPSHOT_BYTES = 8 * 1024 * 1024
let snapshotBytes = 0
function forgetSnapshot(key: string) {
  snapshotBytes -= snapshots.get(key)?.bytes ?? 0
  snapshots.delete(key)
}
/** `match` gets a kept value; a read still on its way has none. */
export function forgetSnapshots(match: (key: string, value?: unknown) => boolean) {
  for (const [key, { value }] of snapshots) if (match(key, value)) forgetSnapshot(key)
  for (const key of reading.keys()) if (match(key)) reading.delete(key)
}

export function cachedSnapshot<T>(key: string, allowStale = false): { value: T; stale?: true } | undefined {
  const saved = snapshots.get(key)
  if (!saved || (!allowStale && saved.until <= Date.now())) return
  snapshots.delete(key)
  snapshots.set(key, saved)
  return { value: saved.value as T, ...(saved.until <= Date.now() || reading.has(key) ? { stale: true as const } : {}) }
}

export function rememberSnapshot(key: string, value: unknown, ttl: number) {
  forgetSnapshot(key)
  const bytes = new TextEncoder().encode(JSON.stringify(value) ?? '').length
  if (bytes > SNAPSHOT_BYTES) return
  while (snapshots.size >= 64 || snapshotBytes + bytes > SNAPSHOT_BYTES) forgetSnapshot(snapshots.keys().next().value!)
  snapshots.set(key, { value, until: Date.now() + ttl, bytes })
  snapshotBytes += bytes
}

export async function readSnapshot<T>(key: string, ttl: number, read: () => Promise<T>, mode?: 'restore' | 'force'): Promise<{ value: T; stale?: true }> {
  const cached = mode !== 'force' && cachedSnapshot<T>(key, mode === 'restore')
  if (cached) return cached
  const running = reading.get(key)
  if (running) return { value: await running as T }
  const pending = Promise.resolve().then(read)
  reading.set(key, pending)
  try {
    const value = await pending
    if (reading.get(key) === pending) rememberSnapshot(key, value, ttl)
    return { value }
  } finally {
    if (reading.get(key) === pending) reading.delete(key)
  }
}

function briefly<T extends unknown[]>(orca: OrcaWorkerApi, kind: string, read: () => Promise<T>, key: string, restore?: true) {
  return readSnapshot(key, 30_000, async () => {
    const start = Date.now()
    try {
      const value = await read()
      orca.log(`agent picker: ${kind} read ${value.length} in ${Date.now() - start} ms`)
      return value
    } catch (error) {
      const e = error as Error & { code?: string | number; killed?: boolean }
      const code = String(e.code ?? '')
      const reason = e.killed ? 'timeout' : /^[a-z0-9_]{1,64}$/i.test(code) ? code : 'invalid response'
      orca.log(`agent picker: ${kind} failed in ${Date.now() - start} ms (${reason})`)
      throw new Error(reason)
    }
  }, restore ? 'restore' : undefined)
}

function installedAgents(orca: OrcaWorkerApi, id: string, restore?: true) {
  return briefly(orca, 'installed list', async () => {
    const result = await orcaAgent(orca, 'installed', id, [], 8000)
    const list = result?.agents
    if (!Array.isArray(list) || !list.every((a) => a && typeof a.id === 'string' && a.id && typeof a.name === 'string' && a.name && typeof a.default === 'boolean')) throw new Error('Invalid installed list')
    return list.map(({ id, name, default: preferred }): InstalledAgent => ({
      id, name, default: preferred, ...(AUTO_TOOLS.has(id) ? {} : { tools: FILE_TOOLS.has(id) ? 'settings' : 'terminal' })
    })).sort((a, b) => Number(b.default) - Number(a.default))
  }, `installed:${id}`, restore)
}

const modelsKey = (id: string, agent: string) => `models:${JSON.stringify([id, agent])}`
export function cachedModels(id: string, agent: string) {
  return cachedSnapshot<AgentModel[]>(modelsKey(id, agent), true)?.value
}

export async function agentModels(orca: OrcaWorkerApi, id: string, agent: string, restore?: true) {
  return (await modelCatalog(orca, id, agent, restore).catch(() => undefined))?.value
}

export function modelCatalog(orca: OrcaWorkerApi, id: string, agent: string, restore?: true) {
  return briefly(orca, 'model list', async () => {
    // OpenCode 2's listed models are for Orca Chat. Verdict opens a terminal.
    if (agent === 'opencode2') return []
    const result = await orcaAgent(orca, 'models', id, [`--agent=${agent}`], 95_000)
    const rows = result?.models
    if (!Array.isArray(rows) || !rows.every((m) => m && typeof m.id === 'string' && m.id && typeof m.label === 'string')) throw new Error('Invalid model list')
    return rows.map((m): AgentModel => {
      const option = Array.isArray(m.options) ? m.options.find((o: { id?: string } | null) => o?.id === 'effort') : undefined
      const efforts = Array.isArray(option?.kind?.choices) ? option.kind.choices.filter((c: { value?: string; label?: string } | null) => typeof c?.value === 'string' && typeof c.label === 'string') : []
      return { id: m.id, label: m.label, efforts }
    })
  }, modelsKey(id, agent), restore)
}

/** The agent the person chose for new sessions; none: Orca's default. */
async function chosenAgent(orca: OrcaWorkerApi): Promise<AgentChoice | undefined> {
  const value = await orca.settings.get('fixAgent')
  const saved = typeof value === 'string' ? value.trim() : ''
  if (saved.startsWith('{')) {
    try {
      const { id, model, effort } = JSON.parse(saved)
      if (typeof id === 'string' && id && typeof model === 'string' && model) return { id, model, ...(typeof effort === 'string' && effort ? { effort } : {}) }
    } catch {
      // A free-form setting is still the agent ID the person entered.
    }
  }
  return saved ? { id: saved } : undefined
}

/** The level last chosen for each model, by `agent/model`: what it opens with when it is chosen again. */
const EFFORTS_KEY = 'agent.efforts'
const efforts = async (orca: OrcaWorkerApi) => ((await orca.storage.get(EFFORTS_KEY).catch(() => null)) ?? {}) as Record<string, string>
export async function keepEffort(orca: OrcaWorkerApi, { id, model, effort }: AgentChoice) {
  const all = { ...await efforts(orca), [`${id}/${model}`]: effort ?? '' }
  await orca.storage.set(EFFORTS_KEY, all).catch((e: unknown) => orca.log(`effort not kept: ${String(e)}`))
  return all
}

export async function agentPicker(orca: OrcaWorkerApi, id: string, restore?: true | 'peek'): Promise<AgentPicker> {
  const cached = restore === 'peek' ? cachedSnapshot<InstalledAgent[]>(`installed:${id}`, true) : undefined
  const list: Promise<Omit<AgentPicker, 'choice'>> = restore === 'peek'
    ? Promise.resolve(cached ? { agents: cached.value, stale: true } : {})
    : installedAgents(orca, id, restore).then(({ value: agents, stale }) => ({ agents, ...(stale ? { stale } : {}) }), (e: Error) => ({ error: e.message }))
  const [chosen, info, levels] = await Promise.all([chosenAgent(orca), list, efforts(orca)])
  const preferred = info.agents?.find((a) => a.default)
  const choice = chosen ?? (preferred && { id: preferred.id })
  return { ...(choice ? { choice } : {}), ...info, ...(Object.keys(levels).length ? { efforts: levels } : {}) }
}

/** What a new session opens. The person's own choice waits for nothing (Orca checks the launch too); Orca's default is
 *  waited for, and never guessed: another agent than theirs would get the work. */
async function agentToOpen(orca: OrcaWorkerApi, id: string): Promise<{ choice: AgentChoice; agents?: InstalledAgent[] }> {
  const chosen = await chosenAgent(orca)
  if (chosen) return { choice: chosen, agents: cachedSnapshot<InstalledAgent[]>(`installed:${id}`)?.value }
  const { choice, agents, error } = await agentPicker(orca, id)
  return choice ? { choice, agents } : nothingTyped(new Error(coded('agent.defaultUnknown', { reason: error ?? 'no default' })))
}

/** Only called once a new session is needed. An uncertain CLI result is never retried as another launch. */
export async function launch(orca: OrcaWorkerApi, workspaceId: string, prompt: string, agent?: string | AgentChoice, before?: () => Promise<unknown>): Promise<Opened> {
  const { choice: requested, agents } = agent === undefined ? await agentToOpen(orca, workspaceId) : { choice: typeof agent === 'string' ? { id: agent } : agent, agents: undefined }
  const choice = requested.id === 'opencode2' ? { id: requested.id } : requested
  const name = agentName(choice, agents)
  const refused = (key: 'agent.choiceUnavailable' | 'agent.modelUnavailable', detail = '') =>
    nothingTyped(new Error(coded(key, { agent: name, model: choice.model ?? '', detail: detail ? ` ${detail}` : '' })))
  if (agents && !agents.some((a) => a.id === choice.id)) return refused('agent.choiceUnavailable')
  if (choice.model) {
    const cached = cachedSnapshot<AgentModel[]>(modelsKey(workspaceId, choice.id))
    // Model discovery can take seconds. Use completed catalog evidence when available; Orca checks the launch too.
    const models = cached?.value
    if (models && !models.some((m) => m.id === choice.model)) return refused('agent.modelUnavailable')
    await before?.().catch(nothingTyped)
    const out = await orcaAgent(orca, 'launch', workspaceId, [
      `--agent=${choice.id}`, `--model=${choice.model}`, ...(choice.effort ? [`--effort=${choice.effort}`] : []),
      '--surface=terminal', `--prompt=${typable(prompt)}`
    ], 110_000).catch((e: Error) => {
      const code = codeOfCall(e)
      if (['agent_unconfigured', 'agent_not_installed', 'agent_disabled'].includes(code)) return refused('agent.choiceUnavailable')
      if (/^(invalid_(argument|params)|capability_unsupported|unsupported_.*|.*model.*)$/.test(code)) return refused('agent.modelUnavailable')
      throw new Error(coded('agent.launchUnconfirmed', { agent: name }))
    })
    const outcome = out.outcome as { kind?: string; handle?: string } | undefined
    const delivery = out.prompt as { outcome?: string } | undefined
    if (delivery?.outcome === 'not-delivered') return nothingTyped(new Error(coded('handoff.notTyped')))
    if (outcome?.kind !== 'terminal' || !outcome.handle || delivery?.outcome !== 'handed-to-terminal') throw new Error(coded('agent.launchUnconfirmed', { agent: name }))
    return { terminalId: outcome.handle, agent: choice.id, model: choice.model }
  }
  await before?.().catch(nothingTyped)
  const out = await orca.host.call('agent.launch', { workspaceId, agent: choice.id, prompt: typable(prompt) }).catch((e: Error) => {
    if (REFUSED.has(codeOfCall(e)) || codeOfCall(e) === 'action_failed') return agent === undefined ? refused('agent.choiceUnavailable', e.message) : nothingTyped(e)
    throw e
  })
  return { ...out, agent: choice.id }
}

export const localWorkspaces = async (orca: OrcaWorkerApi) => (await orca.host.call('workspace.list')).workspaces.filter((w) => w.hostId === 'local' || w.hostId === null)
/** The live agents of every local workspace: agents.list tells of one at a time. */
export const liveAgents = async (orca: OrcaWorkerApi, local?: Awaited<ReturnType<typeof localWorkspaces>>) =>
  (await Promise.all((local ?? (await localWorkspaces(orca))).map(async (ws) => (await orca.host.call('agents.list', { workspaceId: ws.id })).agents.map((a) => ({ ...a, ws }))))).flat()

export const CHANGE_SENT = 'change-send:'
/** The approved edits that went out (gh.changeApply). Questions pass over their terminals, and over the worktrees made for
 *  them: otherwise a question about the PR would go to the agent that edits it, and take the person to its workspace. */
export const changeWork = async (orca: OrcaWorkerApi) =>
  (await Promise.all((await orca.storage.keys()).filter((key) => key.startsWith(CHANGE_SENT)).map((key) => orca.storage.get(key) as Promise<ChangeDelivery | null>)))
    .flatMap((d) => (d && d.state !== 'cancelled' ? [d] : []))

/** How long an open terminal may go without an agent reporting from it. */
export const STARTING_MS = 60_000
/** This worker process: an editor's wait on a job ends when a worker of another generation starts (worker.started). */
export const WORKER_GEN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
/** What is in a terminal now: its agent, `starting` (open, but no agent reported from it yet: Orca lists an agent only once
 *  it does, so one just launched or restored is not there), or `gone`. The one place that tells these apart. */
export async function sessionIn(orca: OrcaWorkerApi, workspaceId: string, terminalId: string) {
  const agent = (await orca.host.call('agents.list', { workspaceId })).agents.find((a) => a.terminalId === terminalId)
  if (agent) return agent
  const { terminals, truncated } = await orca.host.call('terminal.list', { workspaceId })
  return truncated || terminals.some((t) => t.id === terminalId) ? ('starting' as const) : ('gone' as const)
}
/** The agent in a chosen terminal, waited for while it starts; a terminal that is gone is refused at once. */
export async function sessionReady(orca: OrcaWorkerApi, workspaceId: string, terminalId: string) {
  const waiter = agentWaiter(orca, inWorkspace(workspaceId, terminalId))
  try {
    for (const end = Date.now() + STARTING_MS; ; await waiter.next(2000)) {
      const s = await sessionIn(orca, workspaceId, terminalId)
      if (typeof s !== 'string') return s
      if (s === 'gone' || Date.now() >= end) throw new Error(coded('skills.noSession'))
    }
  } finally {
    waiter.dispose()
  }
}
/** Refused: the agent waits for the person. Its terminal goes along, so a caller can take them there. */
export const asksPerson = (a: { terminalId: string | null; agent: string | null }) => Object.assign(new Error(coded('handoff.agentBusy')), { terminalId: a.terminalId!, agent: a.agent ?? 'agent' })

/** Gets `prompt` to an agent in `ws`: (1) the live session (queued if it works, waits while it is blocked);
 *  (2) else that session (or the workspace's newest one) resumed; (3) else a new agent. */
export async function deliver(orca: OrcaWorkerApi, ws: Ws, prompt: string, o: DeliverOptions): Promise<Sent> {
  const to = await reach(orca, ws, o).catch(nothingTyped)
  if (!to) {
    const run = launch(orca, ws.id, o.note ? `${prompt}\n\n${o.note}` : prompt, o.fixAgent, o.before)
    o.launching?.(run, ws)
    const { terminalId, agent } = await run
    return { path: 'launch', terminalId, agent }
  }
  await o.before?.().catch(nothingTyped) // reach can wait minutes
  const back = await o.show?.().catch(nothingTyped)
  // A pinned agent can exit while before() saves the request, leaving a shell in the same panel.
  await typeInto(orca, ws.id, to.terminalId, prompt, o.terminalId ? (state) => !!state && !ASKS.has(state) : undefined).finally(() => back?.())
  return to
}
/** The closed session a prompt resumes: the named one, else the workspace's newest that no terminal runs. */
export async function closedSession(orca: OrcaWorkerApi, workspaceId: string, sessionId?: string) {
  const { sessions } = await orca.host.call('agent.listSessions', { workspaceId, limit: 50 })
  return sessions.find((s) => !s.running && RESUMABLE.has(s.agent) && (!sessionId || s.sessionId === sessionId))
}
/** The session deliver types into, live or resumed, ready for it; undefined: a new agent is needed. */
async function reach(orca: OrcaWorkerApi, ws: Ws, o: DeliverOptions): Promise<Sent | undefined> {
  if (o.onlyNamed && !o.terminalId && !o.sessionId) return
  const poll = o.pollMs ?? 1000
  // Checked before anything starts, so a refusal leaves no resumed agent without its prompt.
  const canType = async () => {
    if (!(await o.focused())) throw new Error(coded('handoff.notFocused', { workspace: ws.name }))
  }

  // (1) The session still open in an Orca terminal. A working agent gets it at once: Claude Code queues
  // typed input until its turn ends, Codex takes it into the running turn (both measured). Only `blocked` or
  // `waiting` (a permission or question prompt on screen) waits: typing there would answer the prompt.
  if (o.sessionId || o.anyLive || o.terminalId) {
    const find = async () => (o.terminalId ? sessionReady(orca, ws.id, o.terminalId) : readiest((await orca.host.call('agents.list', { workspaceId: ws.id })).agents.filter((a) => (!o.sessionId || a.sessionId === o.sessionId) && !(a.terminalId && o.skip?.has(a.terminalId)))))
    // Subscribed before the first look, so an answer given in between still wakes the wait.
    const waiter = agentWaiter(orca, inWorkspace(ws.id))
    let live: Awaited<ReturnType<typeof find>>
    try {
      live = await find() // inside: a refusal (the chosen terminal closed) still ends the subscription
      // Any agent in the workspace wakes it, so the notice is said once, not on every look.
      for (let end = Date.now() + (o.idleWaitMs ?? 15 * 60_000), said = false; live && ASKS.has(live.state); live = await find()) {
        if (Date.now() >= end) throw asksPerson(live)
        if (!said) o.say?.(coded('handoff.agentBusyWait'), { terminalId: live.terminalId!, agent: live.agent ?? 'agent' }), (said = true)
        await waiter.next(Math.min(30 * poll, end - Date.now()))
      }
    } finally {
      waiter.dispose()
    }
    if (live) {
      await canType()
      return { path: 'live', agent: live.agent ?? o.agent ?? 'agent', ...(live.sessionId ? { sessionId: live.sessionId } : {}), terminalId: live.terminalId!, ...(IDLE.has(live.state) ? {} : { queued: true }) }
    }
  }
  // (2) Resume an earlier session.
  const pick = await closedSession(orca, ws.id, o.sessionId)
  if (pick) {
    await canType()
    const run = orca.host.call('agent.resume', { workspaceId: ws.id, agent: pick.agent as never, sessionId: pick.sessionId })
    o.launching?.(run.then(({ terminalId }) => ({ terminalId, agent: pick.agent, sessionId: pick.sessionId })), ws, pick.agent)
    const r = await run
    // The resumed agent gets the prompt once it is ready (or after 60 s), like a launch prompt, by the live path's rule.
    await waitIdle(orca, ws.id, r.terminalId, poll)
    return { path: 'resume', agent: pick.agent, sessionId: pick.sessionId, terminalId: r.terminalId }
  }
}

/** Until the agent in `terminalId` is ready for input, or 60 s. */
async function waitIdle(orca: OrcaWorkerApi, workspaceId: string, terminalId: string, poll: number) {
  const waiter = agentWaiter(orca, inWorkspace(workspaceId, terminalId))
  try {
    for (const end = Date.now() + 60_000; Date.now() < end; await waiter.next(Math.min(5 * poll, end - Date.now()))) {
      const a = (await orca.host.call('agents.list', { workspaceId })).agents.find((x) => x.terminalId === terminalId)
      if (a && IDLE.has(a.state)) return
    }
  } finally {
    waiter.dispose()
  }
}

// ---------- agent-wait ----------
// Waiting on agents without polling: `agent.status.changed` (contributes.events) wakes a wait at once.
// Each wait still has a slow timer, because an event can be missed: the worker restarts (a save, an
// update) and drops its subscription, Orca cannot tie every pane to a workspace (workspaceId null), and
// what some waits look for (a file an agent writes with an MCP tool) lands mid-turn with no status change.
type Status = { workspaceId: string | null; workspaceListId?: string; terminalId?: string; state: string }

/** An agent event in workspace `wsId` (Orca names it by either id) or in `terminalId`. */
export const inWorkspace = (wsId: string, terminalId?: string) => (e: Status) =>
  e.workspaceListId === wsId || e.workspaceId === wsId || (!!terminalId && e.terminalId === terminalId)

/** Subscribes now; `next(ms)` resolves on the first matching event since the last `next` (none is lost
 *  between a check and the wait), or after `ms`. `dispose()` ends the subscription and wakes a pending wait (and any later one). */
export function agentWaiter(orca: OrcaWorkerApi, match: (e: Status) => boolean) {
  let fired = false
  let closed = false
  let wake: (() => void) | undefined
  const sub = orca.events.on('agent.status.changed', (e) => {
    if (!match(e)) return
    fired = true
    wake?.()
  })
  return {
    next: (ms: number) =>
      new Promise<void>((ok) => {
        const done = () => {
          clearTimeout(timer)
          wake = undefined
          fired = false
          ok()
        }
        // Already fired (or closed): resolve now, with no timer to wait on.
        if (fired || closed) {
          fired = false
          return ok()
        }
        const timer = setTimeout(done, ms)
        wake = done
      }),
    dispose: () => {
      if (closed) return
      closed = true
      sub.dispose()
      wake?.()
    }
  }
}

/** An agent's last words: the newest lines of its terminal with letters in them (the TUI's rules, boxes and
 *  prompt left out), for a message that says why it stopped. Empty when the terminal is gone. */
export async function tailOf(orca: OrcaWorkerApi, terminalId: string, n = 3, max = 280): Promise<string> {
  const r = await orca.host.call('terminal.read', { terminalId, maxLines: 80 }).catch(() => undefined)
  return (r?.lines ?? []).map((l) => l.replace(/[│┃║]/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => /\p{L}{3}/u.test(l)).slice(-n).join(' / ').slice(-max)
}

// ---------- uploads ----------
/** A request input over Orca's frame message limit (64 KiB) crosses in pieces (editor/pending.ts sent) and is joined
 *  here under a token, for the panel that sent it and the request it is for: a whole review at hand-off, the code an
 *  explanation reads. Kept until read; one abandoned part way (the tab closed, a piece refused) goes after 5 minutes. */
type Upload = { panel: string; name: string; parts: string[]; size: number; at: number }
const uploads = new Map<string, Upload>()
const UPLOAD_MS = 5 * 60_000
/** Characters one upload may hold: a hand-off's review twice (8 MiB each at most, mcp/tools.ts), escaped. */
const UPLOAD_MAX = 40_000_000
let uploadsMade = 0
let sweeper: ReturnType<typeof setTimeout> | undefined
const gone = (token: string) => new Error(`upload ${token} is gone: send again`)
/** Drops uploads untouched for 5 minutes; while any is left, it runs again by itself (a tab gone mid-way sends nothing more). */
function sweep() {
  const now = Date.now()
  for (const [k, u] of uploads) if (now - u.at > UPLOAD_MS) uploads.delete(k)
  if (uploads.size && !sweeper) {
    // The oldest is first (uploadPart): it runs the moment that one is due.
    sweeper = setTimeout(() => ((sweeper = undefined), sweep()), uploads.values().next().value!.at + UPLOAD_MS + 1 - now)
    void (sweeper as unknown as { unref?: () => void }).unref?.() // never what keeps the process alive
  }
}
const mineOf = (token: string, panel: string, name: string) => {
  sweep()
  const u = uploads.get(token)
  if (!u || u.panel !== panel || u.name !== name) throw gone(token)
  return u
}
export function uploadPart(panel: string, input: { token?: string; name: Grows; text: string }): { token: string } {
  const now = Date.now()
  const token = input.token ?? `u${++uploadsMade}-${now}`
  const u = input.token === undefined ? { panel, name: input.name, parts: [], size: 0, at: now } : mineOf(input.token, panel, input.name)
  if (u.size + input.text.length > UPLOAD_MAX) throw (uploads.delete(token), new Error(`upload ${token} is too large`))
  u.parts.push(input.text)
  // Deleted first, so the newest piece moves it to the end: the oldest left alone goes first.
  uploads.delete(token)
  uploads.set(token, { ...u, size: u.size + input.text.length, at: now })
  if (uploads.size > 32) uploads.delete(uploads.keys().next().value!)
  sweep()
  return { token }
}
/** The input as the editor meant it: sent whole, or joined from the pieces this panel sent for this request. */
export function unpack<T extends object>(input: T | Uploaded, panel: string, name: Grows): T {
  const token = (input as Partial<Uploaded>).upload
  if (typeof token !== 'string') return input as T
  const u = mineOf(token, panel, name)
  uploads.delete(token)
  return JSON.parse(u.parts.join('')) as T
}
