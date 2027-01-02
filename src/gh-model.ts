/** GitHub PR sync as the editor sees it: the shapes the worker sends, where a thread sits on the diff,
 *  and what a selection anchors to. Pure (no Node): the editor, the worker and the tests share it.
 *  Anchors are GitHub's line/side (real blob line numbers), never the deprecated diff `position`. */
import { type AgentChecks, bothSides, type CodePlace, type DiffLine, fileStatus, type Finding, type Hunk, isRepoPath, isRepoSlug, MAX_REVIEW_BYTES, readHead, type Review, type ReviewFile, serializeReview, type Step, unread } from './format'
import { REVIEW_EXT } from './build.mjs'
import { PACKAGE_JSON } from './changed-packages.mjs'
import { needsDecision } from './decisions'
import { coded, codeOf, locale, paramsOf } from './i18n'

/** The longest view of a tab (its unsent texts, boxes and cards, as JSON) the worker keeps. */
export const VIEW_MAX = 400_000
/** The question cards of a review without a PR, in Orca's storage. */
export const ASKS_DESK = 'asks:'

export type ViewedState = 'VIEWED' | 'UNVIEWED' | 'DISMISSED'
export type DiffSide = 'LEFT' | 'RIGHT'
/** GraphQL node ids (`PRRC_…`) and REST numeric ids are different things: only node ids cross to the editor. */
export type GhComment = {
  id: string
  author?: string
  /** GitHub's avatar URL (40px); the worker turns it into a data URI, since the editor frame loads no remote images. */
  avatarUrl?: string
  body: string
  createdAt: string
  url: string
  /** PENDING while it sits in the viewer's unsubmitted review. */
  state: string
  viewerCanUpdate: boolean
  viewerCanDelete: boolean
  diffHunk?: string
  /** When its review was submitted, if that is later than it was written: GitHub orders by it. */
  publishedAt?: string
  bot?: true
  /** Hidden on GitHub (minimized): why, '' when it does not say. */
  hidden?: string
  /** The text a review was submitted with: what the review said. */
  review?: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED'
}
/** Which of the PR's general comments and review texts could not be read, and why. */
export type PostsFailed = { comments?: string; reviews?: string }
/** A comment's time as github.com words it: relative up to 30 days, then the date (with the year if it is another one). */
export function commentTime(iso: string, now = Date.now()): string {
  const at = new Date(iso)
  const minutes = Math.max(0, now - at.getTime()) / 60_000 // a clock ahead of this one reads as now
  if (Number.isNaN(minutes)) return ''
  if (minutes > 30 * 1440) return at.toLocaleDateString(locale(), { month: 'short', day: 'numeric', ...(at.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) })
  return agoTime(iso, now)
}
/** How long ago, however long: a commit's age. */
export function agoTime(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, now - Date.parse(iso)) / 60_000
  if (Number.isNaN(minutes)) return ''
  const days = minutes / 1440
  const [n, unit] = minutes < 1 ? [0, 'second'] as const : minutes < 60 ? [minutes, 'minute'] as const : days < 1 ? [minutes / 60, 'hour'] as const : days <= 30 ? [days, 'day'] as const : days < 365 ? [Math.max(1, days / 30.44), 'month'] as const : [days / 365, 'year'] as const
  // `auto` says now and yesterday; from two on, and for months and years, plain numbers ("2일 전", not "그저께").
  return new Intl.RelativeTimeFormat(locale(), { numeric: n < 2 && days <= 30 ? 'auto' : 'always' }).format(-Math.floor(n), unit)
}
export type GhThread = {
  id: string
  path: string
  subjectType: 'LINE' | 'FILE'
  line: number | null
  startLine: number | null
  diffSide: DiffSide | null
  startDiffSide: DiffSide | null
  originalLine: number | null
  originalStartLine: number | null
  isResolved: boolean
  isOutdated: boolean
  viewerCanReply: boolean
  viewerCanResolve: boolean
  viewerCanUnresolve: boolean
  comments: GhComment[]
}
/** What GitHub answered a saved write with: a new thread, or a thread's id with only what the write changed of it. */
export type Saved = Partial<GhThread> & Pick<GhThread, 'id'>
/** The threads with a saved write in its place, as the next full read has it: GitHub lists threads and comments oldest first. */
export function withSaved(threads: GhThread[], { comments = [], ...saved }: Saved): GhThread[] {
  const was = threads.find((x) => x.id === saved.id)
  if (!was) return saved.path === undefined ? threads : [...threads, { ...saved, comments } as GhThread]
  const added = comments.filter((c) => !was.comments.some((x) => x.id === c.id))
  return threads.map((x) => (x === was ? { ...was, ...saved, comments: [...was.comments, ...added] } : x))
}
export type PrMeta = {
  id: string
  owner: string
  repo: string
  /** GitHub's number of the repository: it stays when the repository gets another name. */
  repoId?: number
  number: number
  url: string
  title: string
  /** The PR description (markdown), for the PR-mode director's context. */
  body?: string
  state: string
  isDraft: boolean
  reviewDecision: string | null
  author?: string
  baseSha: string
  /** The base branch name: a retarget keeps the head but changes the diff. */
  baseRef?: string
  defaultRef?: string
  crossRepo?: boolean
  /** The merge base now (the diff's old side), read only when the base tip moved since the review's build (always for a checkout review's, see checkoutBase). */
  mergeBase?: string
  /** Why that merge base could not be read: whether the diff on screen is still the PR's is not known then. */
  mergeBaseError?: string
  headSha: string
  /** The head branch name (to find a local workspace on it). */
  headRef?: string
  viewer: string
  /** The viewer's unsubmitted review, if any (others' pending reviews are invisible to the API). `mark`
   *  changes with any draft added, deleted or edited: a digest of every comment's id, text and last edit. */
  pending?: { id: string; count: number; mark?: string; /** The text it already has. */ body?: string; /** The commit it was started on: its comments sit on that commit's lines. */ commit?: string }
}
/** A checkout review's pinned merge base as gh.load's `since` and in diffAt: its base
 *  tip on GitHub is unknown (''), so GitHub's merge base is read every time and compared with the local one. */
export const checkoutBase = (repo?: Review['repo']) => (repo?.mergeBase ? { baseSha: '', mergeBase: repo.mergeBase } : undefined)
/** The commits the review's diff was built from: a PR review's own, or a checkout's pins. No `head`: a checkout
 *  review whose files are no commit's diff (repo.readAt), or from before heads were pinned; nothing says what it shows. */
export type DiffAt = { head?: string; baseSha: string; baseRef?: string; mergeBase?: string }
// No key holds undefined: Orca refuses a request with one ("input: Invalid input"), and this goes in gh.reload and gh.mutate.
export const diffAt = (review?: Pick<Review, 'github' | 'repo'>): DiffAt => {
  const g = review?.github
  if (g) return { head: g.headSha, baseSha: g.baseSha, ...(g.baseRef ? { baseRef: g.baseRef } : {}), ...(g.mergeBase ? { mergeBase: g.mergeBase } : {}) }
  const head = review?.repo?.headSha
  return { ...(head ? { head } : {}), baseSha: '', ...checkoutBase(review?.repo) }
}
/** The whole texts a review gives instead of git's (content.base, content.head; the walkthrough shows them), each with
 *  the path and the commit side it must match: the base side under its old path at the merge base, the head at the head. */
export const givenTexts = (files: Review['files']) =>
  files.flatMap((f) =>
    (['base', 'head'] as const).flatMap((side) => {
      const text = f.content?.[side]
      if (text === undefined) return []
      const path = side === 'base' ? (f.previousPath ?? f.path) : f.path
      return [{ key: `${side}:${path}`, side, path, text }]
    })
  )
/** Whether the package.json at `path` is the only one in the review, so that an import of a package it dropped was its own: a new one too can
 *  change whose an import is. Not when it was moved or deleted itself, or when the review may not have all changed files. */
export const droppedOnlyAt = ({ files, github, repo }: Pick<Review, 'files' | 'github' | 'repo'>, path: string) =>
  !github?.filesCapped && !!(repo ? repo.headSha : github) && files.filter((f) => [f.path, f.previousPath ?? ''].some((p) => PACKAGE_JSON.test(p)))
    .every((f) => f.path === path && !f.previousPath && fileStatus(f) === 'modified')
/** A side's text as ownFiles takes it from a read at that commit (gitShow): '' where git says the path is not there (an
 *  added file's base, a deleted file's head: git.noPath); any other failure rejects. */
export const sideText = (read: Promise<string>) => read.catch((e: unknown) => (codeOf(String(e)) === 'git.noPath' ? '' : Promise.reject(e)))
/** Whether a review's own files are not exactly `real`, the diff of the commit it is pinned to (a file without hunks
 *  is filled from that diff), or give a whole text (givenTexts, with or without hunks) that is not `texts`' (by its
 *  key) at that commit side (none: unreadable, so not shown to be the commit's; sideText reads a path missing there as ''). The
 *  MCP tool decides `headSha` or `readAt` by it; the editor checks every review it shows by it before a write that speaks about the diff. */
export const ownFiles = (files: Review['files'], real: Review['files'], texts: ReadonlyMap<string, string | undefined>) =>
  givenTexts(files).some((g) => g.text !== texts.get(g.key)) || changedFiles(files.map((f) => (f.hunks ? f : (real.find((x) => x.path === f.path) ?? f))), real).length > 0
/** Whether a checkout review's `files` are exactly the diff `real` of the commits `repo` pins (ownFiles), each whole text it
 *  gives read at its side with `read` (sideText; undefined: unreadable). One rule for the MCP tool (headSha or readAt) and the
 *  editor (whether a write speaks for that head). */
export async function isOwn(files: Review['files'], repo: { base: string; mergeBase?: string; headSha: string }, real: Review['files'], read: (ref: string, path: string) => Promise<string | undefined>): Promise<boolean> {
  const at = { base: `${repo.mergeBase ?? repo.base}...${repo.headSha}`, head: repo.headSha }
  const texts = new Map(await Promise.all(givenTexts(files).map(async (g) => [g.key, await read(at[g.side], g.path)] as const)))
  return !ownFiles(files, real, texts)
}
/** What keeps the review's diff from being the PR's, so its line numbers and its approval would mean other code: the
 *  head, or the base (a retarget, or a merge base that moved). One rule for the editor (what it offers) and the worker
 *  (what it sends). A moved base tip (always, for a checkout review) needs the review's own merge base: without one
 *  nothing says the diff held, so it counts as moved until 새로고침 reads it. `pr.mergeBase` unread skips that part
 *  here (the editor); the worker reads it before every write that speaks about the diff (src/github.ts readNow). */
export const diffDiffers = (at: DiffAt, pr: Pick<PrMeta, 'headSha' | 'baseSha' | 'baseRef' | 'mergeBase'>): 'head' | 'base' | undefined => {
  const moved = (a?: string, b?: string) => !!a && !!b && a !== b
  if (at.head !== pr.headSha) return 'head'
  return moved(at.baseRef, pr.baseRef) || moved(at.mergeBase, pr.mergeBase) || (!at.mergeBase && at.baseSha !== pr.baseSha) ? 'base' : undefined
}
/** In GitHub's order. */
export const MERGE_METHODS = ['MERGE', 'SQUASH', 'REBASE'] as const
export type StackEntry = { number: number; title: string; branch: string; head: string; state: 'OPEN' | 'CLOSED' | 'MERGED'; reason?: 'draft' | 'closed' | 'conflicts' | 'approvals' | 'checks' | 'blocked' }
export type PrStack = {
  number: number
  base: string
  target: string
  entries: StackEntry[]
  /** The first lower layer that prevents this merge. */
  block?: { pr: number; reason: 'draft' | 'closed' | 'conflicts' | 'approvals' | 'checks' | 'blocked' }
  readOnly: boolean
  queued: boolean
  queue?: boolean
  methods?: MergeMethod[]
  method?: MergeMethod
}
export const stackScope = (stack: PrStack, current: number) => stack.entries.slice(0, stack.entries.findIndex((entry) => entry.number === current) + 1).filter((entry) => entry.state !== 'MERGED')
export type StackOffer = { base: string; entries: StackEntry[]; existing?: { number: number; count: number } }
export type StackMergeResult = { status: 'pending' | 'enqueued' | 'merged' | 'failed' | 'unknown'; message?: string; uuid?: string; existing?: true; creation?: true }
export type MergeMethod = (typeof MERGE_METHODS)[number]
/** What GitHub says of merging an approved PR now (src/github.ts readMerge). */
export type MergeInfo = {
  head: string
  base: string
  /** Allowed by the repository and by every rule of the base branch, in GitHub's order. */
  methods: MergeMethod[]
  /** The viewer's default when allowed, else the first allowed one. */
  method?: MergeMethod
  /** The base branch takes merges only through its merge queue; `in`: this PR waits there. */
  queue?: 'required' | 'in'
  /** Why it cannot be merged now; `unknown`: a merge was sent and nobody knows yet whether it went through. */
  block?: { /** `unknown`: when it was sent. */ at?: number; why: 'conflicts' | 'changes' | 'approvals' | 'failed' | 'running' | 'threads' | 'behind' | 'checking' | 'blocked' | 'unknown'; n?: number }
  approvals: number
  /** Every approval is of an earlier commit. */
  older?: true
  /** `failing`: failed checks the branch does not require, by name. */
  checks: { passed: number; running: number; failing: string[] }
}
/** A merge sent without an outcome. */
export type LostMerge = { head: string; at: number }
/** What `gh.load` answers: the PR now, plus (checkout mode) what GitHub does not have yet. */
export type GhLoad = {
  key: string
  stale?: true
  /** This load's own copy of the lists, for gh.page: another tab's reload never moves this one's pages. */
  snap: string
  pr: PrMeta
  threads: number
  files: number
  postsFailed?: PostsFailed
  /** Commits on the review's branch that no remote has (checkout reviews whose head is not the PR's): only a push makes them match. */
  unpushed?: number
  /** The first page of each list, in the same answer (fewer frame messages); the rest via gh.page. */
  first?: { threads: { items: GhThread[]; next?: number }; viewed: { items: [string, ViewedState][]; next?: number }; posts: { items: GhComment[]; next?: number } }
}
export type GhErrorCode = 'noGh' | 'auth' | 'sso' | 'forbidden' | 'notFound' | 'rateLimited' | 'network' | 'invalid' | 'graphql' | 'stale' | 'localAhead' | 'unknownOutcome' | 'changed' | 'busy' | 'noPr' | 'whichPr' | 'account' | 'oldDraft' | 'draftCommit' | 'draftLarge' | 'mergeChanged' | 'mergePolicy' | 'mergeBypass'

/** `https://github.com/o/r/pull/12` (any tail), `github.com/o/r/pull/12` or `o/r#12`. */
export function parsePrUrl(input: string): { owner: string; repo: string; number: number } | undefined {
  const s = input.trim()
  const m = /^(?:https:\/\/)?(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(s) ?? /^([^/]+)\/([^/#]+)#(\d+)$/.exec(s)
  if (!m || !isRepoSlug(m[1], m[2])) return undefined
  const number = Number(m[3])
  return Number.isSafeInteger(number) && number > 0 ? { owner: m[1], repo: m[2], number } : undefined
}

/** One of the PRs a branch fits, for the person to pick from (src/github.ts prOfHead). */
export type PrChoice = { owner: string; repo: string; number: number; title: string; state: string; isDraft?: true }
/** Those a `whichPr` error names; none for any other text. */
export const whichPrs = (error: string) => (codeOf(error) === 'gh.err.whichPr' ? (JSON.parse(String(paramsOf(error).prs ?? '[]')) as PrChoice[]) : [])

/** The same PR, however its owner and repo are cased (gh answers GitHub's casing). */
export const samePr = (a: { owner: string; repo: string; number: number } | undefined, b: { owner: string; repo: string; number: number }) =>
  !!a && a.number === b.number && `${a.owner}/${a.repo}`.toLowerCase() === `${b.owner}/${b.repo}`.toLowerCase()
/** A remote's host and repo, from the URLs GitHub has: https, ssh and `git@host:owner/repo`. Anything else (file:, a path) is none.
 *  The host as written: ssh tells the case of an alias apart. */
export function remoteAt(url: string): { host: string; repo: string; ssh: boolean } | undefined {
  const m = /^(https?):\/\/(?:[^/@]*@)?([\w.-]+)(?::\d+)?\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(url) ?? /^(ssh):\/\/(?:[^/@]*@)?([\w.-]+)(?::\d+)?\/([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(url) ?? /^()(?:[^/@:]*@)?(\w[\w.-]+):\/?([^/:][^/]*\/[^/]+?)(?:\.git)?\/?$/.exec(url)
  return m ? { host: m[2]!, repo: m[3]!.toLowerCase(), ssh: !/^http/i.test(m[1]!) } : undefined
}
/** `owner/repo` (lower case) of a remote that is GitHub's by its host; an SSH alias of it is told apart in github.ts. */
export const repoOfRemote = (url: string): string | undefined => {
  const at = remoteAt(url)
  return at && (at.ssh ? ['github.com', 'ssh.github.com'] : ['github.com', 'www.github.com']).includes(at.host.toLowerCase()) ? at.repo : undefined
}
/** A branch src/pr-local.ts made for PR `number` when the head's own name was in use: `pr-12`, or `pr-12-2`. The name alone is not proof. */
export const isPrBranch = (branch: string | undefined, number: number) => new RegExp(`^pr-${number}(-\\d+)?$`).test(branch ?? '')

/** What the open-PR input takes: a PR URL, owner/repo#123, owner/repo 123, or 123 / #123, which is the
 *  workspace repo's PR (`{ number }` alone: the caller resolves the repo). */
export function parsePrInput(input: string): { owner: string; repo: string; number: number } | { owner?: undefined; repo?: undefined; number: number } | undefined {
  const s = input.trim()
  const full = parsePrUrl(s.replace(/^([^/\s]+\/[^/\s]+)\s+#?(\d+)$/, '$1#$2'))
  if (full) return full
  const m = /^#?(\d+)$/.exec(s)
  const number = m ? Number(m[1]) : 0
  return Number.isSafeInteger(number) && number > 0 ? { number } : undefined
}

/** The modified-model line (as src/diff-model.ts buildSides numbers it) a real line sits at or right after.
 *  RIGHT: the line showing that new line. LEFT: a deleted line has no modified line, so the one before the
 *  deletion (the hunk header when it opens the hunk); a context line is on both sides. A deleted file shows
 *  its old lines as the modified side. Undefined when the diff does not show that line. */
export function anchorLine(file: ReviewFile, side: DiffSide, line: number): number | undefined {
  const deleted = fileStatus(file) === 'deleted'
  let mod = 0
  for (const hunk of file.hunks ?? []) {
    mod++
    for (const l of hunk.lines) {
      if (deleted) {
        mod++
        if (side === 'LEFT' && l.oldNo === line) return mod
        continue
      }
      if (l.type !== 'del') mod++
      if (side === 'RIGHT' ? l.type !== 'del' && l.newNo === line : l.type !== 'add' && l.oldNo === line) return mod
    }
  }
  return undefined
}
/** The first and last of these lines that the file shows on that side: a fold can hide either end. */
export function shownEnds(file: ReviewFile, side: DiffSide, [from, to]: [number, number]): [number, number] | undefined {
  const shown = (file.hunks ?? []).flatMap((h) => h.lines.flatMap((l) => (l.type === (side === 'LEFT' ? 'add' : 'del') ? [] : (side === 'LEFT' ? l.oldNo : l.newNo) ?? []))).filter((no) => no >= from && no <= to)
  return shown.length ? [shown[0]!, shown.at(-1)!] : undefined
}
/** Whether the file shows both ends of these lines. */
export const showsAnchor = (file: ReviewFile, { side, line, startLine }: LineAnchor) => !!anchorLine(file, side, line) && !!anchorLine(file, side, startLine ?? line)

type Row = { type: 'ctx' | 'add' | 'del' | 'note'; oldNo?: number; newNo?: number }
const onSide = (l: Row, side: DiffSide, no: number) => (side === 'RIGHT' ? (l.type === 'ctx' || l.type === 'add') && l.newNo === no : (l.type === 'ctx' || l.type === 'del') && l.oldNo === no)
/** Indexes of the diff rows a comment covers: GitHub's range is every row from its start line to its line. */
function rowsBetween(rows: readonly Row[], side: DiffSide, line: number, startSide: DiffSide | null, startLine: number | null): number[] {
  const from = startLine !== null ? rows.findIndex((l) => onSide(l, startSide ?? side, startLine)) : -1
  const to = rows.findIndex((l, i) => i >= Math.max(from, 0) && onSide(l, side, line))
  if (to < 0) return []
  return Array.from({ length: to - (from < 0 ? to : from) + 1 }, (_, k) => (from < 0 ? to : from) + k).filter((i) => rows[i].type !== 'note')
}

/** Model lines (buildSides' two models) a line thread on the current diff covers; the editor marks them. */
export function threadLines(file: ReviewFile, t: GhThread): { original: number[]; modified: number[] } {
  const out = { original: [] as number[], modified: [] as number[] }
  if (t.line === null || !t.diffSide) return out
  // buildSides puts a deleted file's old lines on the modified side, numbered by their old numbers.
  const deleted = fileStatus(file) === 'deleted'
  const rows: (Row & { o?: number; m?: number })[] = []
  let o = 0
  let m = 0
  for (const hunk of file.hunks ?? []) {
    o++
    m++
    for (const l of hunk.lines) {
      if (deleted) rows.push({ type: 'del', oldNo: l.oldNo, m: ++m })
      else rows.push({ ...l, o: l.type !== 'add' ? ++o : undefined, m: l.type !== 'del' ? ++m : undefined })
    }
  }
  for (const i of rowsBetween(rows, t.diffSide, t.line, t.startDiffSide, t.startLine)) {
    if (rows[i].o) out.original.push(rows[i].o!)
    if (rows[i].m) out.modified.push(rows[i].m!)
  }
  return out
}

/** The lines of a comment's own diff hunk, numbered. */
function hunkRows(diffHunk: string): (Row & { text: string })[] {
  const text = diffHunk.split('\n')
  const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text[0] ?? '')
  if (!head) return []
  let oldNo = Number(head[1])
  let newNo = Number(head[2])
  return text.slice(1).map((l) => {
    const text = l.slice(1)
    if (l.startsWith('+')) return { type: 'add', newNo: newNo++, text }
    if (l.startsWith('-')) return { type: 'del', oldNo: oldNo++, text }
    if (l.startsWith('\\')) return { type: 'note', text }
    return { type: 'ctx', oldNo: oldNo++, newNo: newNo++, text }
  })
}
const coveredRows = (rows: readonly Row[], t: GhThread) => t.originalLine === null || !t.diffSide ? [] : rowsBetween(rows, t.diffSide, t.originalLine, t.startDiffSide, t.originalStartLine)
/** Lines of a comment's own diff hunk (index into its text, header = 0) that the comment covers, by its
 *  original lines: the snippet an outdated thread shows apart. */
export const hunkLines = (diffHunk: string, t: GhThread): number[] => coveredRows(hunkRows(diffHunk), t).map((i) => i + 1)

/** Whether a PR's thread is surely about lines of a commit that came with it: a line it was written on is there with the same number, or,
 *  moved by other changes, with two more of the lines above it and none that differs. `on`: only these of the commit's new lines. */
export function threadOn(t: GhThread, hunks: readonly Hunk[], on?: readonly number[]): boolean {
  const rows = hunkRows(t.comments[0]?.diffHunk ?? '')
  const lines = hunks.flatMap((h) => h.lines)
  const telling = (text: string) => /[\p{L}\p{N}]/u.test(text)
  return coveredRows(rows, t).some((i) => {
    const no = rows[i]!.type === 'del' ? 'oldNo' : 'newNo'
    const text = rows[i]!.text.trim()
    const at = rows[i]![no]!
    return telling(text) && lines.some((l) => {
      if (l[no] === undefined || l.text.trim() !== text || (on && (no === 'oldNo' || !on.includes(l.newNo!)))) return false
      if (l[no] === at) return true
      const beside = rows.flatMap((r, k) => {
        const there = k === i || r[no] === undefined ? undefined : lines.find((x) => x[no] === r[no]! + l[no]! - at)
        return there ? [[r.text.trim(), there.text.trim()] as const] : []
      })
      return beside.every(([a, b]) => a === b) && beside.filter(([a]) => telling(a)).length > 1
    })
  })
}

/** Each run of changed lines between unchanged ones. */
export function changeBlocks(lines: readonly DiffLine[]): { dels: DiffLine[]; adds: DiffLine[] }[] {
  const blocks: { dels: DiffLine[]; adds: DiffLine[] }[] = []
  lines.forEach((l, i) => {
    if (l.type === 'ctx') return
    if (!i || lines[i - 1]!.type === 'ctx') blocks.push({ dels: [], adds: [] })
    blocks.at(-1)![l.type === 'del' ? 'dels' : 'adds'].push(l)
  })
  return blocks
}

/** Those lines of the hunks with `n` more on each side. */
export const around = (hunks: readonly Hunk[], keep: ReadonlySet<DiffLine>, n: number): Hunk[] => hunks.flatMap(({ header, lines }) => {
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - n), i + n + 1).some((l) => keep.has(l)))
  const parts: Hunk[] = []
  lines.forEach((l, i) => {
    if (!near[i]) return
    if (!near[i - 1]) parts.push({ header, lines: [] })
    parts.at(-1)!.lines.push(l)
  })
  return parts
})

/** The words that differ between two texts, as [from, to) in each. None where less than half of either is in the other, which would
 *  be marks all over, and none in too long a pair. */
export function changedWords(was: string, is: string): [[number, number][], [number, number][]] {
  const wordsOf = (text: string): string[] => text.match(/[\p{L}\p{N}_$]+|[^\S\n]+|[^]/gu) ?? []
  const [a, b] = [wordsOf(was), wordsOf(is)]
  if (!a.length || !b.length || a.length * b.length > 1e6) return [[], []]
  const w = b.length + 1
  const same = new Uint16Array((a.length + 1) * w) // the longest run in common from here on
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i * w + j] = a[i] === b[j] ? same[(i + 1) * w + j + 1]! + 1 : Math.max(same[(i + 1) * w + j]!, same[i * w + j + 1]!)
  const kept = [new Set<number>(), new Set<number>()] as const
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) kept[0].add(i++), kept[1].add(j++)
    else if (same[(i + 1) * w + j]! >= same[i * w + j + 1]!) i++
    else j++
  }
  const letters = (words: string[], on?: Set<number>) => words.reduce((n, x, i) => n + (/[\p{L}\p{N}]/u.test(x) && (!on || on.has(i)) ? x.length : 0), 0)
  if (Math.max(letters(a, kept[0]) / letters(a), letters(b, kept[1]) / letters(b)) < .5) return [[], []]
  return [a, b].map((words, side) => {
    const text = side ? is : was
    const marks: [number, number][] = []
    let at = 0
    words.forEach((word, i) => {
      const last = marks.at(-1)
      if (!kept[side]!.has(i) && word !== '\n') {
        // A sign or a space alone between two changed words is part of the change.
        if (last && !/[\p{L}\p{N}\n]/u.test(text.slice(last[1], at))) last[1] = at + word.length
        else marks.push([at, at + word.length])
      }
      at += word.length
    })
    return marks
  }) as [[number, number][], [number, number][]]
}

/** Whose history tells how lines of a diff came to be: on the old side their own, on the new side that of the lines they took the
 *  place of or are still. New lines have none before the change: `head`, by their own numbers. */
export function historyLines(file: ReviewFile, side: DiffSide, line: number, endLine: number): { ref: 'base' | 'head'; line: number; endLine: number } {
  if (side === 'LEFT') return { ref: 'base', line, endLine }
  const within = (l: DiffLine) => l.newNo !== undefined && l.newNo >= line && l.newNo <= endLine
  const old = (file.hunks ?? []).flatMap(({ lines }) => [
    ...lines.filter((l) => l.type === 'ctx' && within(l)),
    // As many out as in: line for line. Else any of them may be what a line was.
    ...changeBlocks(lines).flatMap(({ dels, adds }) => dels.length === adds.length ? dels.filter((_, k) => within(adds[k]!)) : adds.some(within) ? dels : [])
  ]).map((l) => l.oldNo!)
  return old.length ? { ref: 'base', line: Math.min(...old), endLine: Math.max(...old) } : { ref: 'head', line, endLine }
}

/** Whether a commit surely left the lines alone: each of `sent`, as an older commit has them, stands unchanged on both sides (`at`), with
 *  nothing put between them, and they are all of the lines asked about. The history of a line alone does not say it: a merge solved by hand can be missing there. */
export const stayed = (sent: number[], at: { old: number[]; new: number[] }, asked: number) =>
  sent.length >= asked && [at.old, at.new].every((x) => x.length === sent.length) && at.old.every((n, i) => at.new[i]! - n === at.new[0]! - at.old[0]!)

/** An outdated thread's own hunk as a one-hunk file (the snippet editor's input, through buildSides) and the
 *  model lines its comment covers on each side; model line 1 is the `@@` header on both. */
export function hunkView(path: string, diffHunk: string, t: GhThread): { file: ReviewFile; original: number[]; modified: number[] } | undefined {
  const text = diffHunk.split('\n')
  const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text[0] ?? '')
  if (!head) return undefined
  let oldNo = Number(head[1])
  let newNo = Number(head[2])
  let o = 1
  let m = 1
  const lines: DiffLine[] = []
  const at: { o?: number; m?: number }[] = [{}]
  for (const l of text.slice(1)) {
    const body = l.slice(1)
    if (l.startsWith('\\')) {
      at.push({})
    } else if (l.startsWith('+')) {
      lines.push({ type: 'add', newNo: newNo++, text: body })
      at.push({ m: ++m })
    } else if (l.startsWith('-')) {
      lines.push({ type: 'del', oldNo: oldNo++, text: body })
      at.push({ o: ++o })
    } else {
      lines.push({ type: 'ctx', oldNo: oldNo++, newNo: newNo++, text: body })
      at.push({ o: ++o, m: ++m })
    }
  }
  const covered = hunkLines(diffHunk, t).map((i) => at[i])
  // status: a lone `-` hunk must stay on the old side (buildSides moves a 'deleted' file's lines to the new one).
  return { file: { path, status: 'modified', hunks: [{ header: text[0], lines }] }, original: covered.flatMap((c) => c.o ?? []), modified: covered.flatMap((c) => c.m ?? []) }
}

/** The last lines of a comment's hunk, as github.com shows them: up to the commented line, with its whole range (of ten lines at most). */
export function hunkTail(diffHunk: string, t: GhThread): string {
  const text = diffHunk.split('\n')
  const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text[0] ?? '')
  const from = Math.max(text.length - 10, Math.min(text.length - 4, hunkLines(diffHunk, t)[0] ?? Infinity))
  if (!head || from <= 1) return diffHunk
  const cut = text.slice(1, from)
  const skipped = (other: string) => cut.filter((l) => !l.startsWith(other) && !l.startsWith('\\')).length
  return [`@@ -${Number(head[1]) + skipped('+')} +${Number(head[2]) + skipped('-')} @@`, ...text.slice(from)].join('\n')
}

/** Where the code a thread was written on is in the diff now: the one line of its side with the same words, below the same
 *  three lines. The diff is only a part of the file, so the words alone could be another place's. Undefined: not certain. */
export function lineNow(file: ReviewFile, t: GhThread): { side: DiffSide; line: number } | undefined {
  const hunk = t.comments[0]?.diffHunk
  const end = hunk && hunkLines(hunk, t).at(-1)
  if (!end || !t.diffSide) return undefined
  const side = t.diffSide
  const was = hunk.split('\n').slice(1, end + 1).filter((l) => l[0] === ' ' || l[0] === (side === 'LEFT' ? '-' : '+')).slice(-4).map((l) => l.slice(1))
  if (was.length < 4 || !/[\p{L}\p{N}]/u.test(was[3]!)) return undefined
  const same = (file.hunks ?? []).flatMap((x) => {
    const rows = x.lines.filter((l) => l.type !== (side === 'LEFT' ? 'add' : 'del'))
    return rows.filter((_, i) => i > 2 && was.every((text, k) => rows[i - 3 + k]!.text === text))
  })
  const line = side === 'LEFT' ? same[0]?.oldNo : same[0]?.newNo
  return same.length === 1 && line ? { side, line } : undefined
}

/** The drafts (editor/github.ts Desk, by box) that are comments GitHub does not have: new ones, replies, and edits that change what
 *  the comment says (`bodyOf`). Not the review's summary, a question to an agent, a blank text or the one being sent. */
export const unsentComments = (drafts: Iterable<readonly [string, string]>, sending: string | undefined, bodyOf: (comment: string) => string | undefined): string[] => {
  const said = (text?: string) => text?.replace(/\r\n?/g, '\n').trim()
  return [...drafts].filter(([key, text]) => key !== sending && said(text) && /^(?:(?:finding:[^:]*:)?new|reply|edit):/.test(key) && !(key.startsWith('edit:') && said(text) === said(bodyOf(key.slice(5))))).map(([key]) => key)
}

/** What the conversation tab lists, oldest first as on github.com (a review's text before its threads), the resolved threads apart. */
export function conversationOf(threads: readonly GhThread[], posts: readonly GhComment[]): { open: (GhThread | GhComment)[]; resolved: GhThread[]; /** Hidden comments are not counted, replies are part of their thread. */ count: number } {
  const at = (x: GhThread | GhComment) => {
    const c = 'comments' in x ? x.comments[0] : x
    return Date.parse(c?.publishedAt ?? c?.createdAt ?? '') || 0
  }
  const sorted = <T extends GhThread | GhComment>(xs: T[]) => xs.sort((a, b) => at(a) - at(b))
  return {
    open: sorted([...posts, ...threads.filter((t) => !t.isResolved)]),
    resolved: sorted(threads.filter((t) => t.isResolved)),
    count: threads.length + posts.filter((c) => c.hidden === undefined).length
  }
}

/** A github.com link to a line: a file at a commit (`sha`), or a line of a PR's diff (`pr`; the file by its path's SHA-256). */
export function codeLink(href: string): { side: DiffSide; line: number } & ({ sha: string; path: string } | { pr: string; hash: string }) | undefined {
  try {
    const u = new URL(href)
    if (u.origin !== 'https://github.com') return undefined
    const blob = /^\/[^/]+\/[^/]+\/blob\/([0-9a-f]{40})\/(.+)$/.exec(u.pathname)
    const line = /^#L(\d+)(?:C\d+)?(?:-L\d+(?:C\d+)?)?$/.exec(u.hash)
    if (blob && line) return { sha: blob[1]!, path: decodeURIComponent(blob[2]!), side: 'RIGHT', line: Number(line[1]) }
    const pr = /^\/([^/]+\/[^/]+)\/pull\/(\d+)\/(?:files|changes)\/?$/.exec(u.pathname)
    const at = /^#diff-([0-9a-f]{64})([LR])(\d+)(?:-[LR]\d+)?$/.exec(u.hash)
    return pr && at ? { pr: `${pr[1]}#${pr[2]}`.toLowerCase(), hash: at[1]!, side: at[2] === 'L' ? 'LEFT' : 'RIGHT', line: Number(at[3]) } : undefined
  } catch {
    return undefined // no URL, or a broken % in the path
  }
}

/** A LEFT line that is a deleted row: its original-model line (buildSides). Unified shows deleted rows in
 *  Monaco's own zone and split on the left editor, so a card on it goes under that row, not above. */
export function oldAnchor(file: ReviewFile, side: DiffSide, line: number): number | undefined {
  if (side !== 'LEFT' || fileStatus(file) === 'deleted') return undefined
  let o = 0
  for (const hunk of file.hunks ?? []) {
    o++
    for (const l of hunk.lines) {
      if (l.type === 'add') continue
      o++
      if (l.type === 'del' && l.oldNo === line) return o
    }
  }
  return undefined
}

export type Placement =
  | { kind: 'line'; path: string; afterLine: number; fromLine: number; oldLine?: number }
  | { kind: 'file'; path: string }
  | { kind: 'apart'; reason: 'outdated' | 'unanchored' | 'headDiffers' | 'noFile' }

/** Where a thread shows: on its current line, in its file's header (FILE), or apart with its original hunk.
 *  `headMatches`: the review's diff is the PR head's diff (else every line would be a guess). */
export function placeThread(files: readonly ReviewFile[], t: GhThread, headMatches: boolean): Placement {
  const file = files.find((f) => f.path === t.path)
  if (!file) return { kind: 'apart', reason: 'noFile' }
  if (t.subjectType === 'FILE') return { kind: 'file', path: t.path }
  if (t.isOutdated) return { kind: 'apart', reason: 'outdated' }
  if (!headMatches) return { kind: 'apart', reason: 'headDiffers' }
  if (t.line === null || !t.diffSide) return { kind: 'apart', reason: 'unanchored' }
  const afterLine = anchorLine(file, t.diffSide, t.line)
  if (!afterLine) return { kind: 'apart', reason: 'unanchored' }
  const from = t.startLine !== null && t.startDiffSide ? anchorLine(file, t.startDiffSide, t.startLine) : undefined
  const oldLine = oldAnchor(file, t.diffSide, t.line)
  return { kind: 'line', path: t.path, afterLine, fromLine: Math.min(from ?? afterLine, afterLine), ...(oldLine ? { oldLine } : {}) }
}

export type LineAnchor = { line: number; side: DiffSide; startLine?: number; startSide?: DiffSide }
/** Selected model lines (their real numbers on one side, in order) → GitHub's anchor. A hunk header inside
 *  the selection means it spans two hunks, which GitHub refuses. */
export function rangeAnchor(nos: readonly (number | undefined)[], side: DiffSide): LineAnchor | 'crossHunk' | 'empty' {
  nos = nos.filter((n) => n !== 0) // the title of moved code
  if (!nos.length) return 'empty'
  if (nos.some((n) => n === undefined)) return nos.length === 1 ? 'empty' : 'crossHunk'
  const first = nos[0]!
  const last = nos[nos.length - 1]!
  return first === last ? { line: last, side } : { line: last, side, startLine: first, startSide: side }
}

/** A gutter drag from model line `a` to `b` (one side's real numbers per model line, undefined on hunk
 *  headers): the model lines it covers, kept inside the hunk where it started, as GitHub does. */
export function dragLines(nos: readonly (number | undefined)[], a: number, b: number): [number, number] {
  let start = a
  while (start > 1 && nos[start - 2] !== undefined) start--
  let end = a
  while (end < nos.length && nos[end] !== undefined) end++
  return [Math.max(Math.min(a, b), start), Math.min(Math.max(a, b), end)]
}

/** GitHub's composer header numbers: +10 / -4, and a range's two ends. */
export function rangeEnds(a: LineAnchor): { from: string; to?: string } {
  const sign = (s: DiffSide) => (s === 'LEFT' ? '-' : '+')
  const to = `${sign(a.side)}${a.line}`
  return a.startLine !== undefined && a.startLine !== a.line ? { from: `${sign(a.startSide ?? a.side)}${a.startLine}`, to } : { from: to }
}

export type ThreadState = 'unresolved' | 'outdated' | 'resolved'
/** The list's three groups: resolved wins (it is done), then outdated. */
export const threadState = (t: GhThread): ThreadState => (t.isResolved ? 'resolved' : t.isOutdated ? 'outdated' : 'unresolved')

/** A JSON answer as Orca measures it: it refuses one over 1 MiB of UTF-8, or over 10,000 values (objects, arrays,
 *  strings, numbers…), whichever comes first; many short items reach the second first. */
export function jsonSize(value: unknown): { bytes: number; values: number; text: string } {
  let values = 0
  const text = JSON.stringify(value, (_k, v: unknown) => (values++, v))
  return { bytes: new TextEncoder().encode(text).length, values, text }
}

/** A thread too big for a page (1,000 short comments are about 11,000 values) crosses as pieces with its id, each
 *  with some of its comments, in order; the editor joins them (joinThreads). */
export function splitThreads(threads: readonly GhThread[], most = 4_000, budget = 300_000): GhThread[] {
  return threads.flatMap((t) => {
    const all = jsonSize(t)
    if (all.values <= most && all.bytes <= budget) return [t]
    const out: GhThread[] = []
    let comments: GhComment[] = []
    let bytes = 0
    let values = 0
    for (const c of t.comments) {
      const n = jsonSize(c)
      if (comments.length && (bytes + n.bytes > budget || values + n.values > most)) (out.push({ ...t, comments }), (comments = []), (bytes = values = 0))
      comments.push(c)
      bytes += n.bytes
      values += n.values
    }
    out.push({ ...t, comments })
    return out
  })
}
export const joinThreads = (threads: readonly GhThread[]) =>
  threads.reduce<GhThread[]>((out, t) => (out.at(-1)?.id === t.id ? (out[out.length - 1] = { ...t, comments: [...out.at(-1)!.comments, ...t.comments] }) : out.push(t), out), [])

/** What an agent is asked for the reply suggested in a thread's box: whose reply it is, as facts. How to write one is in the
 *  tool's own description (mcp/tools.ts), since a typed question holds 4,096 characters with the thread's comments in it. */
export function replyRequest(x: GhThread, pr: Pick<PrMeta, 'viewer' | 'author'>): string {
  const role = !pr.viewer || !pr.author ? 'unknown' : pr.viewer.toLowerCase() === pr.author.toLowerCase() ? 'author' : 'reviewer'
  // GitHub puts a suggestion block in place of exactly the thread's lines, on the new side of the current diff only.
  const lines = x.subjectType === 'LINE' && x.diffSide === 'RIGHT' && x.startDiffSide !== 'LEFT' && !x.isOutdated && x.line ? [x.startLine ?? x.line, x.line] : undefined
  const facts = JSON.stringify({ poster: pr.viewer || undefined, role, prAuthor: pr.author, threadOpenedBy: x.comments[0]?.author, suggestionLines: lines })
  const stance = {
    author: 'The author agrees and says what will change, explains why it stays, or asks back.',
    reviewer: 'A reviewer judges the author\'s change or answer and never promises a change, unless the comments say they will make it.',
    unknown: 'Do not guess a role: stay neutral and promise no change.'
  }[role]
  return `Also pass githubReply as its description says: a reply for this GitHub thread, in GitHub Flavored Markdown without HTML, from the side of its poster: ${facts}. ${stance} If review_reply lacks githubReply, end text with the reply (max 1000 characters, no heading) in a block fenced \`\`\`\`github-reply.`
}

/** Big lists cross in pages of at most `budget` JSON bytes and `most` values (jsonSize). `alone: false` (a page that shares its answer): an item over the budget waits for a page of its own. */
export function pageOf<T>(items: readonly T[], offset: number, budget = 450_000, alone = true, most = 9_000): { items: T[]; next?: number } {
  const out: T[] = []
  let bytes = 0
  let values = 0
  for (let i = offset; i < items.length; i++) {
    const n = jsonSize(items[i])
    if ((out.length || !alone) && (bytes + n.bytes > budget || values + n.values > most)) return { items: out, next: i }
    out.push(items[i])
    bytes += n.bytes
    values += n.values
  }
  return { items: out }
}

/** An answer too big for one (a whole review, a diff) crosses as parts of its JSON text: the worker keeps the text
 *  under a token until its last part is read, or 32 newer ones came (a walkthrough reads many files at once); the editor joins them (editor/pending.ts whole).
 *  `size`: how long the text is. */
export type Parts = { parts: string; size: number }
type Owner = { panel: string; end: AbortSignal; still: () => Promise<unknown>; lost: () => void }
const kept = new Map<string, { text: string; owner?: Owner }>()
let made = 0
/** Once: whatever drops an answer that did not come whole says so to its owner here. */
function drop(token: string) {
  const { owner } = kept.get(token) ?? {}
  if (kept.delete(token)) owner?.lost()
}
/** `owner`: only this panel may read the rest, until `end`, or until `still` rejects. `lost`: it did not come whole. */
export function partsOf<T>(value: T, owner?: Owner): T | Parts {
  // Orca's two limits (jsonSize): a diff of many short lines passes 10,000 values long before 1 MiB.
  const size = jsonSize(value)
  if (size.bytes <= 900_000 && size.values <= 9_000) return value
  const { text } = size
  const token = `p${++made}-${Date.now()}`
  kept.set(token, { text, owner })
  owner?.end.addEventListener('abort', () => drop(token), { once: true })
  if (kept.size > 32) {
    const done = [...kept].find(([, { text }]) => !text)?.[0] // came whole, and waits only for word that its last part did not
    if (done) kept.delete(done)
    else drop(kept.keys().next().value!)
  }
  return { parts: token, size: text.length }
}
/** The next part for `panel`, where what it is of may still be read. */
export async function partNow(token: string, offset: number, panel: string) {
  const owner = kept.get(token)?.owner
  if (owner && owner.panel !== panel) throw gone(token)
  try {
    await owner?.still()
  } catch (e) {
    drop(token)
    throw e
  }
  return partOf(token, offset)
}
const gone = (token: string) => new Error(`answer ${token} is gone: ask again`)
/** 300,000 UTF-16 units are at most 900 kB as UTF-8 (JSON text has no raw control characters to escape). */
export function partOf(token: string, offset: number): { text: string; next?: number } {
  const { text, owner } = kept.get(token) ?? {}
  if (text === undefined) throw gone(token)
  let end = Math.min(offset + 300_000, text.length)
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) end-- // a surrogate pair stays whole
  if (offset >= text.length) drop(token) // the editor gives it up, maybe as the last part did not reach it
  else if (end >= text.length) owner ? kept.set(token, { text: '', owner }) : kept.delete(token)
  return { text: text.slice(offset, end), ...(end < text.length ? { next: end } : {}) }
}

const inlineCommentCode = /(`+)[\s\S]*?(?<!`)\1(?!`)/g
const commentCodeBlock = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[ \t]*(?=\n|$)|(?![\s\S]))/gm
const commentLink = /\[([^[\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g
const commentCodeOrLink = new RegExp(`${inlineCommentCode.source}|${commentLink.source}`, 'g')
function commentSentences(text: string): string[] {
  // Keep offsets while skipping sentence punctuation inside code and link targets.
  const prose = text.replace(inlineCommentCode, (code) => 'x'.repeat(code.length))
    .replace(commentLink, (link) => 'x'.repeat(link.length))
    .replace(/(?:https?:\/\/|\bwww\.)\S+/gi, (url) => url.replace(/^.*[^.!?。！？]/, (address) => 'x'.repeat(address.length)))
    .replace(/\b(?:[a-z]\.){2,}/gi, (abbreviation) => 'x'.repeat(abbreviation.length))
  const parts: string[] = []
  let start = 0
  for (const boundary of prose.matchAll(/(?<=[!?。！？])|(?<=\.)(?=\s|[가-힣])|\n[ \t\r]*\n/g)) {
    parts.push(text.slice(start, boundary.index))
    start = boundary.index + boundary[0].length
  }
  return [...parts, text.slice(start)].map((part) => part.trim()).filter(Boolean)
}
const privateCommentContext = /\b(?:findings?|severity|codex|claude\s+code|review\s+(?:says|states|notes|agents?|decisions?)|agent\s+decisions?|step\s*#?\d+|p[0-4])\b|^decisions?\s*(?:[:—]|$)|^agents?$|지적|심각도|^에이전트$|(?:리뷰|검토)\s*에이전트|판정|(?:승인|수락|기각|보류)\s*결정|^결정\s*(?:[:—]|$)|리뷰\s*(?:에서|에선|에 따르면|단계|요약|결정)|단계별\s*설명|(?:\d+\s*|(?:이전|다음|위|아래)\s*)단계|^단계$|[①-⑳]|(?:내부|리뷰)\s*ID|\bID\s*:/i
const privateCommentArtifact = /\bverdict\b|\.orca\/reviews\/|\b_workspace\/|\.decisions\.json\b|\b\d{2}_[\w-]+\.(?:md|json)\b|\b[\w./-]+\.[\w-]+:\d+/i
const privateCommentLink = /https?:\/\/|\bwww\.|\]\(/i
const reviewExtension = REVIEW_EXT.replace(/^\.dev/, '.')
const patchLine = /^[ \t]*[+-](?!\d)[ \t]*\S/m
const rawCodeSuggestion = /^(?:[\w$]+(?:(?:\.|\?\.)[\w$]+)*\s*\(|(?:const|let|var)\s+[\w$]+\s*=)/
const commentLimit = 320
const commentQuestion = '이 경우도 처리할 수 있을까요?'
const fixLabel = /(?:^|\n|(?<=[.!?。！？])[ \t]+)[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*)?(?:fix|suggestion|수정(?:\s*(?:방법|제안))?)\s*(?:\*\*)?[:：](?:\*\*)?\s*/i
const commentProse = (text: string) => text.replace(commentCodeOrLink, (part) => 'x'.repeat(part.length))

function splitCommentFix(text: string): [string, string?] {
  const label = fixLabel.exec(commentProse(text))
  return label ? [text.slice(0, label.index), text.slice(label.index + label[0].length)] : [text]
}

function scenarioProse(text: string): string {
  // shortcut: rewrite chains of three or more events, keep a single arrow as possible transition notation
  const chunks: string[] = []
  let start = 0
  for (const arrow of commentProse(text).matchAll(/→/g)) {
    chunks.push(text.slice(start, arrow.index).trim())
    start = arrow.index + 1
  }
  if (chunks.length < 2) return text
  chunks.push(text.slice(start).trim())
  if (!/[가-힣]/.test(text)) return chunks.join(', then ')
  const last = chunks.pop()!.replace(/된다\.?$/, '됩니다.').replace(/한다\.?$/, '합니다.')
  const lead = chunks.map((chunk, index) => {
    const action = chunk.replace(/\s+(성공|실패)$/, '에 $1').replace(/(?:했다|한다)$/, '하다').replace(/(?:됐다|된다)$/, '되다')
    const stem = /[하되]다$/.test(action) ? action.slice(0, -1) : `${action}하`
    if (index === chunks.length - 1) return `${stem}면 `
    if (chunk.endsWith('했다')) return `${stem.slice(0, -1)}한 뒤 `
    if (chunk.endsWith('됐다')) return `${stem.slice(0, -1)}된 뒤 `
    return `${stem}고, `
  }).join('')
  return lead + last
}

function fixQuestion(text: string): string {
  if (/[?？]$/.test(text)) return text
  const fix = text.replace(/[.!。！]$/, '')
  if (!/[가-힣]/.test(commentProse(fix))) {
    const verb = /^(?:add|avoid|check|keep|remove|replace|return|reuse|skip|use|validate|wait)\b/i.exec(fix)
    return verb ? `Could we ${verb[0].toLowerCase()}${fix.slice(verb[0].length)}?` : text
  }
  const polite = fix.replace(/합니다$/, '하면').replace(/됩니다$/, '되면').replace(/는다$/, '으면')
    .replace(/([가-힣])다$/, (ending, syllable: string) => {
      const code = syllable.charCodeAt(0)
      return (code - 0xac00) % 28 === 4 ? `${String.fromCharCode(code - 4)}면` : ending
    })
  return polite.endsWith('면') ? `${polite} 어떨까요?` : `“${fix}” 방향으로 수정하면 어떨까요?`
}

/** Give the PR author the case, impact and next step. Card titles and basis links may require private review context. */
export function findingDraft(f: Finding, findingIds: readonly string[] = [f.id], severityLabels: readonly string[] = []): string {
  const quotedIdentifiers = new Set(f.quote?.match(/[\w$]+/g))
  const isReviewId = (word: string) => findingIds.includes(word) && !quotedIdentifiers.has(word)
  const labels = new Set(['blocking', 'critical', 'major', 'minor', 'nit', f.severity, ...severityLabels].map((label) => label.trim().toLowerCase()))
  const withoutLinkTargets = (text: string, external = false) => text.replace(commentCodeOrLink, (part, _ticks, label?: string, url?: string) => {
    if (!label || !url || privateCommentArtifact.test(part) || url.toLowerCase().includes(reviewExtension)) return part
    const path = url.replace(/^\.\//, '').split('#', 1)[0]
    const relativeDoc = /\.(?:md|mdx|rst|txt)$/i.test(path) && !/[:?]/.test(path) && isRepoPath(path)
    return relativeDoc || (external && /^https?:\/\//i.test(url)) ? label : part
  })
  const privateSource = (text: string) => {
    const lower = text.toLowerCase()
    return privateCommentArtifact.test(text) || privateCommentLink.test(text) || lower.includes(reviewExtension) || lower.includes(`.dev${reviewExtension.slice(1)}`)
  }
  const publicText = (text: string) => {
    if (patchLine.test(text) || /^ {0,3}(?:`{3,}|~{3,})/m.test(text) || privateSource(text)) return false
    // Code identifiers can contain words such as agent or decision.
    const prose = text
      .replace(inlineCommentCode, (code) => {
        const identifier = code.replace(/^`+|`+$/g, '')
        const source = /^[\w$.]+$/.test(identifier) || /[(){}[\]=<>+*?&|]/.test(identifier)
        return source && !(identifier.match(/[\w-]+/g) ?? []).some(isReviewId) ? ' '.repeat(code.length) : code
      })
      .replace(/\b(?:\w+(?:\.\w+)+\b(?![.:/\w-])|\w+(?=\())/g, (token, at, source) => source[at - 1] === '/' || isReviewId(token) ? token : ' ')
    const label = [...prose.matchAll(/\[([^\]\n]+)\]|^[ \t]*([^:\n—]+?)[ \t]*(?=[:—]|$)/gm)]
      .some((match) => labels.has((match[1] ?? match[2] ?? '').trim().toLowerCase()))
    return !privateCommentContext.test(prose) && !label && !(prose.match(/[\w-]+/g) ?? []).some(isReviewId)
  }
  const draft = f.commentDraft && withoutLinkTargets(f.commentDraft, true)
  let authoredCase: string | undefined
  if (draft?.trim() && draft.length <= commentLimit && commentSentences(draft).length <= 3 && publicText(draft)) {
    const [body, fix] = splitCommentFix(draft)
    const scenario = scenarioProse(body).trim()
    if (!fix && scenario === draft.trim()) return draft
    const comment = [scenario, fix && fixQuestion(fix.trim())].filter(Boolean).join(' ')
    if ((fix || /[?？]$/.test(scenario)) && comment.length <= commentLimit && commentSentences(comment).length <= 3 && publicText(comment)) return comment
    authoredCase = scenario
  }
  const firstPublicSentence = (field?: string) => {
    const text = field && withoutLinkTargets(field.replace(commentCodeBlock, ''))
    const sentence = text && !patchLine.test(text) && commentSentences(text).find(publicText)
    return sentence && (/[.!?。！？]$/.test(sentence) ? sentence : `${sentence}.`)
  }
  const [message, inlineFix] = splitCommentFix(f.message.replace(commentCodeBlock, ''))
  const result: string[] = []
  const fits = (sentence: string) => [...result, sentence].join(' ').length <= commentLimit
  for (const sentence of new Set([firstPublicSentence(authoredCase ?? scenarioProse(message)), firstPublicSentence(f.consequence)])) {
    if (sentence && fits(sentence)) result.push(sentence)
  }
  const suggestion = [f.suggestion, inlineFix].map((field) => {
    if (!field) return undefined
    const [body, labelled] = splitCommentFix(field.replace(commentCodeBlock, ''))
    const fix = (labelled ?? body).trim()
    const prose = !rawCodeSuggestion.test(fix) && firstPublicSentence(fix)
    const question = prose && fixQuestion(prose)
    return question && fits(question) && publicText(question) ? question : prose && fits(prose) ? prose : undefined
  }).find(Boolean)
  const languageSample = (result.join(' ') || [f.message, f.consequence, f.suggestion, f.title].join(' ')).replace(inlineCommentCode, '')
  const next = suggestion || (/[가-힣]/.test(languageSample) ? commentQuestion : undefined)
  if (next && fits(next) && publicText(next) && !result.includes(next)) result.push(next)
  return result.join(' ')
}

// ---------- pr-refresh ----------
// 새로고침 of a PR review whose diff is not the PR head's: the diff and head come from a fresh GitHub build,
// everything the person and agents wrote (findings and their decisions, notes, status, id) stays. Pure: the
// editor swaps the result into the open tab, so its drafts, current finding and scroll are untouched.
/** A diff's identity: paths and every line's type, numbers and text (not fields a newer build may add). */
export const diffKey = (files: Review['files']) =>
  JSON.stringify(files.map((f) => [f.path, f.previousPath ?? '', (f.hunks ?? []).map((h) => h.lines.map((l) => [l.type, l.oldNo ?? 0, l.newNo ?? 0, l.text]))]))

/** What a review's lines and places are measured against: its files (status, content, lines) and the commits it names.
 *  Any change of it is another diff (editor/main.ts show, 새로고침 before it applies). */
export const diffSource = (r: Review) => JSON.stringify([r.files, r.github ?? null, r.repo ?? null])
const commitsOf = (r: Review) => JSON.stringify([r.github, r.repo])

export function editSpan(was: string, now: string, range?: readonly [number, number]) {
  if (!range) return undefined
  const [start, end] = range
  const added = now.length - was.length + end - start
  if (start < 0 || end < start || end > was.length || added < 0 || was.slice(0, start) !== now.slice(0, start) || was.slice(end) !== now.slice(start + added))
    return undefined
  return { start, end, added }
}
/** Files whose diff differs between the two reviews, added or dropped ones included. A status both name must agree (an added
 *  and a deleted file can have the same lines: none); one an older file left out says nothing. */
export function changedFiles(before: Review['files'], after: Review['files']): string[] {
  const [was, now] = [before, after].map((l) => new Map(l.map((f) => [f.path, f])))
  return [...new Set([...was!.keys(), ...now!.keys()])].filter((p) => {
    const [a, b] = [was!.get(p), now!.get(p)]
    return !a || !b || diffKey([a]) !== diffKey([b]) || (!!a.status && !!b.status && a.status !== b.status)
  })
}

/** One side of a file's diff, as written (only a line ending's \\r dropped: spaces are code); unless told, the one a finding or note sits on: the new side (a deleted file's old
 *  side), as the format checks them. */
const shownLines = (f: ReviewFile | undefined, left = !!f && fileStatus(f) === 'deleted'): Shown => {
  const list = (f?.hunks ?? []).flatMap((h) => h.lines).flatMap((l) => {
    const no = left ? l.oldNo : l.type !== 'del' ? l.newNo : undefined
    return no === undefined ? [] : [{ no, text: l.text.replace(/\r$/, '') }]
  })
  const byText = new Map<string, Shown['list']>()
  list.forEach((l) => byText.get(l.text)?.push(l) ?? byText.set(l.text, [l]))
  return { list, byNo: new Map(list.map((l) => [l.no, l.text])), byText }
}
type Shown = { list: { no: number; text: string }[]; byNo: Map<number, string>; byText: Map<string, { no: number; text: string }[]> }
type Sides = { was: Shown; now: Shown }
const sidesOf = (old: Review, fresh: Review, path: string, left?: boolean): Sides => {
  const of = (r: Review) => shownLines(r.files.find((x) => x.path === path), left)
  return { was: of(old), now: of(fresh) }
}

/** Lines `line`..`end` of a changed file follow their text in the old diff (else `quote`), every line of it in a row,
 *  to where the fresh diff shows it with the same line on each side where the old diff showed one (the same text alone
 *  may be another function's). `sure` only for the diff's own text with a neighbour line kept and one such place; else
 *  `at` is the nearest, a guess to mark unconfirmed. Undefined when it is not there (the old number would point at other
 *  code), null when there is no text to follow. */
function follow({ was: { byNo: was }, now: { list: now, byNo, byText } }: Sides, line: number, end: number, quote?: string): { at: number; sure: boolean } | undefined | null {
  // A range longer than the lines shown is not all shown (and a huge one is never built).
  const text = end - line < was.size ? Array.from({ length: end - line + 1 }, (_, k) => was.get(line + k)) : [undefined]
  const shown = text.every((x) => x !== undefined)
  // The quote is the agent's text, its indentation unsure: only it is compared trimmed.
  const norm = shown ? (s: string) => s : (s: string) => s.trim()
  const want = shown ? (text as string[]) : quote?.split('\n').map(norm)
  if (!want?.some((w) => w.trim())) return null
  const [above, below] = [was.get(line - 1), was.get(line + want.length)]
  const hits = (shown ? (byText.get(want[0]!) ?? []) : now)
    .filter((l) => want.every((w, k) => byNo.has(l.no + k) && norm(byNo.get(l.no + k)!) === w))
    .filter((l) => (above === undefined || byNo.get(l.no - 1) === above) && (below === undefined || byNo.get(l.no + want.length) === below))
    .sort((x, y) => Math.abs(x.no - line) - Math.abs(y.no - line))
  return hits[0] && { at: hits[0].no, sure: shown && (above !== undefined || below !== undefined) && hits.length === 1 }
}

/** The lines of one side of `f` where a walk over the file may see something change: each hunk's edges and lines. Between two of them every line moves alike, so a walk leaps from one to the next (the header's numbers
 *  can be a billion lines apart with a few lines between). */
function stops(f: ReviewFile | undefined, side: 'old' | 'new'): number[] {
  const at: number[] = []
  for (const h of f?.hunks ?? []) {
    const m = /-(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/.exec(h.header)
    if (m) {
      const [s, n] = (side === 'old' ? [m[1], m[2] ?? '1'] : [m[3], m[4] ?? '1']).map(Number) as [number, number]
      at.push(s, s + 1, s + n, s + n + 1)
    }
    for (const l of h.lines) {
      const no = side === 'old' ? l.oldNo : l.newNo
      if (no !== undefined) at.push(no, no + 1)
    }
  }
  return [...new Set(at)].sort((a, b) => a - b)
}
/** Where a walk at `n` goes on from: the line before the next of `points` (sorted) past `n`, at most `last`. */
function leap(points: number[], n: number, last: number): number {
  let [lo, hi] = [0, points.length]
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid]! > n) hi = mid
    else lo = mid + 1
  }
  return Math.max(n, Math.min(last, (points[lo] ?? Infinity) - 1))
}
const walks = new WeakMap<Sides, number[]>()
/** A head walk's stops over one file, once per carry: the old diff's new side, and the fresh diff's old side taken back by
 *  the old diff's offset where each lands (outside its hunks a line's old number grows with its new one; its neighbours'
 *  offsets too, as a spare stop costs one step and a missing one a wrong answer). */
function walkPoints(sides: Sides, was: ReviewFile | undefined, now: ReviewFile | undefined): number[] {
  const known = walks.get(sides)
  if (known) return known
  const own = stops(was, 'new')
  const segs = [{ from: -Infinity, by: 0 }, ...own.map((n) => ({ from: n - offset(was, n, 'new'), by: offset(was, n, 'new') }))].sort((a, b) => a.from - b.from)
  const back = stops(now, 'old').flatMap((p) => {
    let [lo, hi] = [0, segs.length - 1]
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (segs[mid]!.from <= p) lo = mid
      else hi = mid - 1
    }
    return [segs[lo - 1], segs[lo], segs[lo + 1]].flatMap((s) => (s ? [p + s.by] : []))
  })
  const points = [...new Set([...own, ...back])].sort((a, b) => a - b)
  walks.set(sides, points)
  return points
}
/** Whether every line `line`..`end` is in `shown`, counted over the lines shown, never over the range (it may be as long as its file). */
const allIn = (shown: ReadonlyMap<number, string>, line: number, end: number) => [...shown.keys()].filter((n) => n >= line && n <= end).length === end - line + 1

type Ends = { end: number; by: number }[]
const indexes = new WeakMap<ReviewFile, { old: Ends; new: Ends; byOld: Map<number, DiffLine> }>()
/** A file's diff read once for the line walks: per side, where each hunk ends (the furthest so far: lines past it are past all
 *  before it too) and how far the lines after it have moved, in order; and its lines by their old number. */
function indexOf(f: ReviewFile) {
  const known = indexes.get(f)
  if (known) return known
  const index = { old: [] as Ends, new: [] as Ends, byOld: new Map<number, DiffLine>() }
  for (const h of f.hunks ?? []) {
    for (const l of h.lines) if (l.oldNo !== undefined && !index.byOld.has(l.oldNo)) index.byOld.set(l.oldNo, l)
    const m = /-(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/.exec(h.header)
    if (!m) continue
    const [a, b, c, d] = [m[1], m[2] ?? '1', m[3], m[4] ?? '1'].map(Number) as [number, number, number, number]
    // The first line after the hunk on each side (an empty side `-a,0` sits after line a).
    const ends = { old: b ? a + b : a + 1, new: d ? c + d : c + 1 }
    for (const side of ['old', 'new'] as const) index[side].push({ end: Math.max(ends[side], index[side].at(-1)?.end ?? 0), by: ends.new - ends.old })
  }
  indexes.set(f, index)
  return index
}
/** How far a line past every hunk that ends above it has moved: those hunks' size changes (`@@ -a,b +c,d @@`), on the
 *  old side (`old`, a base line) or the new one. */
function offset(f: ReviewFile | undefined, line: number, side: 'old' | 'new'): number {
  if (!f) return 0
  const ends = indexOf(f)[side]
  let [lo, hi] = [0, ends.length]
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (ends[mid]!.end > line) hi = mid
    else lo = mid + 1
  }
  return ends[lo - 1]?.by ?? 0
}
/** Where line `line` of a diff's old side is on its new side; undefined when the diff changed or removed it. */
const across = (f: ReviewFile | undefined, line: number) => {
  const l = f && indexOf(f).byOld.get(line)
  return l ? (l.type === 'ctx' ? l.newNo : undefined) : line + offset(f, line, 'old')
}

/** One file at two commits, to diff. */
export type Versions = { from: { sha: string; path: string }; to: { sha: string; path: string } }
/** The diffs of `Versions`, by the key they were asked under (worker: gh.lines). */
export type Maps = Record<string, ReviewFile>
/** `shown`: each file's lines in both diffs, read once per refresh (a big file's take long). */
type Carry = { old: Review; fresh: Review; shown: (path: string) => Sides; moved: Set<string>; rebased: boolean; maps: Maps; asks: Record<string, Versions> }
/** The commit a review's code is read at. */
const headOf = (r: Review) => readHead(r.repo) ?? r.github?.headSha
const baseOf = (r: Review) => r.repo?.mergeBase ?? r.github?.mergeBase
/** The same commit and file on side `ref` of both reviews: the same lines, whatever either diff shows. */
const sameCode = (old: Review, fresh: Review, path: string, ref: 'base' | 'head') => {
  const side = ref === 'head' ? headOf : baseOf
  const name = (r: Review) => (ref === 'base' ? r.files.find((x) => x.path === path)?.previousPath : undefined) ?? path
  return !!side(old) && side(old) === side(fresh) && name(old) === name(fresh)
}
const rebasedTo = (old: Review, fresh: Review) => {
  const [was, now] = [baseOf(old), baseOf(fresh)]
  return was && now ? was !== now : old.github?.baseSha !== fresh.github?.baseSha
}

/** Where lines `line`..`end` of one side of `path` are after a refresh: the one answer for findings outside the change, notes,
 *  edits and explanations. The two PR diffs settle it when they show the lines, or when both start from the same base. Else
 *  the diff of the file itself between the two commits does, once it was read (`maps`); until then it is asked for (`asks`).
 *  'unsure': `line` is the best guess, and the place is to be marked unconfirmed. 'gone': the fresh head changed the lines. */
function place(c: Carry, path: string, ref: 'base' | 'head', line: number, end: number): { line: number; state: 'sure' | 'unsure' | 'gone' } {
  // Past the safe integers a line never ends a walk (format.ts takes none; an object made in code might).
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(end) || end < line) return { line, state: 'unsure' }
  const [was, now] = [c.old, c.fresh].map((r) => r.files.find((x) => x.path === path))
  const name = (f: ReviewFile | undefined) => (ref === 'base' ? f?.previousPath : undefined) ?? path
  const sides = c.shown(path)
  const shown = ref === 'head' ? sides.was.byNo : new Map<number, string>()
  const allShown = allIn(shown, line, end)
  // A file GitHub gave no lines for, or left out of a capped list, may have changed unseen.
  const capped = !(was && now) && !!(c.old.github?.filesCapped || c.fresh.github?.filesCapped)
  // Its name left the diff, or was given up in it: the path may no longer exist.
  const renamed = !now && (!!was?.previousPath || c.fresh.files.some((f) => f.previousPath === path))
  // Of the agent's own files (repo.readAt) only the lines shown count: a file or hunk they leave out says nothing, and lines
  // they do not show were checked at that commit, so the file's own diff from there tells.
  const own = !!(c.old.repo?.readAt || c.fresh.repo?.readAt)
  const known = !own && !capped && !renamed && ![was, now].some((f) => f?.note === 'missing' || f?.note === 'binary')
  // The same base, but another file under it (another rename source) is not the same lines.
  if (ref === 'base' ? !c.rebased && name(was) === name(now) : !c.moved.has(path) && (allShown || (known && !c.rebased))) return { line, state: 'sure' }
  // Lines of the agent's own files may be in no commit, so no diff between commits tells where they went.
  const uncommitted = own && ref === 'head' && ([...shown.keys()].some((n) => n >= line && n <= end) || was?.content?.head !== undefined)
  const side = ref === 'head' ? headOf : baseOf
  const [from, to] = [{ sha: side(c.old), path: name(was) }, { sha: side(c.fresh), path: name(now) }]
  // The same commit and file on both sides: the same lines, whatever either diff shows, before any walk over the range.
  if (!uncommitted && sameCode(c.old, c.fresh, path, ref)) return { line, state: 'sure' }
  let gone = false
  let guess: number | undefined
  // A diff whose lines were never read says nothing of where they were: the file's own diff does.
  if (ref === 'head' && !unread(was) && !unread(now) && (allShown || (known && !c.rebased))) {
    // Lines the old diff showed follow their text; the others move with the hunks above them. All by as much, or the range was cut.
    const by = new Set<number | undefined>()
    let sure = true
    // A line the old diff does not show moves by its hunks above (offset), then by the fresh diff's around where that puts it.
    const points = walkPoints(sides, was, now)
    for (let n = line; n <= end; n = leap(points, n, end) + 1) {
      const start = n
      while (shown.has(n) && n < end && shown.has(n + 1)) n++
      const at = shown.has(start) ? follow(sides, start, n) : across(now, start - offset(was, start, 'new'))
      if (at === null) continue
      if (typeof at === 'object' && at) sure &&= at.sure
      const to = typeof at === 'object' ? at?.at : at
      by.add(to === undefined ? undefined : to - start)
    }
    const [shift] = by
    if (by.size === 1 && shift !== undefined) {
      if (sure) return { line: line + shift, state: 'sure' }
      guess = line + shift
    } else gone = by.size > 0
  }
  if (uncommitted) return { line: guess ?? line, state: gone ? 'gone' : 'unsure' }
  // The file's own diff is told by the commits and paths it was read between, not by `path` alone: those may have moved since it was asked.
  const key = [ref, from.sha, from.path, to.sha, to.path].join(' ')
  const map = c.maps[key]
  if (map) {
    const dest = across(map, line)
    const at = (n: number) => dest !== undefined && across(map, n) === n + dest - line
    let held = dest !== undefined
    const points = stops(map, 'old')
    for (let n = line; held && n <= end; n = leap(points, n, end) + 1) held = at(n)
    if (!held) return { line, state: 'gone' }
    // As in follow: with a changed neighbour, the same text may be another function's.
    return { line: dest!, state: (line === 1 || at(line - 1)) && at(end + 1) ? 'sure' : 'unsure' }
  }
  if (from.sha && to.sha) c.asks[key] = { from: { ...from, sha: from.sha }, to: { ...to, sha: to.sha } }
  return { line: guess ?? line, state: gone ? 'gone' : 'unsure' }
}
/** `p` (an explanation's place, an edit, a note, a finding outside the change) at its new line; never dropped: one whose lines
 *  are gone or not told for certain says so, to the person and the agent. `waited`: its mark said only that its file's lines were not read yet. */
function movePlace<T extends { line: number; endLine?: number; unconfirmed?: true }>(p: T, at: { line: number; state: 'sure' | 'unsure' | 'gone'; waited?: boolean }): T {
  const by = at.line - p.line
  if (at.waited && at.state === 'sure' && p.unconfirmed) (({ unconfirmed: _was, ...rest }) => (p = rest as T))(p)
  if (!by && at.state === 'sure') return p
  return { ...p, line: at.line, ...(p.endLine !== undefined ? { endLine: p.endLine + by } : {}), ...(at.state === 'sure' ? {} : { unconfirmed: true as const }) }
}
/** Each file the screen lists without its lines yet, with the last review whose diff its places and comment boxes are on
 *  (editor/github.ts adopted). */
export type Held = ReadonlyMap<string, Review>
/** A place by what names its line; `kind`: its side, or what it is of a finding. */
const spot = (kind: string, path: string, line: number) => `${kind} ${line} ${path}`
type Spot = [name: string, unconfirmed: boolean]
/** Every place of a finding (its own, its edits, its steps), and whether it is marked. */
function spotsOf(f: Finding): Spot[] {
  const code = (p: CodePlace): Spot => [spot(p.ref, p.path, p.line), !!p.unconfirmed]
  const steps = [...(f.explain?.steps ?? []), ...(f.explain?.answers ?? []).flatMap((a) => a.steps)]
  return [[spot('at', f.file, f.line), !!f.unconfirmed], ...(f.edits ?? []).map((e): Spot => [spot('edit', e.path, e.line), !!e.unconfirmed]), ...steps.flatMap((s) => (s.kind === 'code' ? [code(s)] : s.kind === 'trace' ? s.hops.map(code) : []))]
}
/** What a place goes by: a carry, or (its file's lines not read yet) its own line for now, marked when they may be others. */
type Way = { c?: Carry; waited: boolean; state: 'sure' | 'unsure' }
/** Everything else of a finding that names a line: its explanation's places and its exact edits. */
function moveDetails(f: Finding, from: (kind: string, path: string, line: number) => Way, stale: boolean): Finding {
  const status = (r: Review, path: string) => r.files.filter((x) => x.path === path).map(fileStatus)[0]
  // The push deleted the file: its old lines, still shown, take a finding or a note, but no edit or step about the new code.
  const at = (path: string, ref: CodePlace['ref'], line: number, end: number, kind: string = ref) => {
    const { c, waited, state } = from(kind, path, line)
    if (!c) return { line, state }
    return ref === 'head' && status(c.fresh, path) === 'deleted' && status(c.old, path) !== 'deleted' ? { line, state: 'gone' as const } : { ...place(c, path, ref, line, end), waited }
  }
  const code = <T extends CodePlace>(p: T) => movePlace(p, at(p.path, p.ref, p.line, p.endLine ?? p.line))
  const step = (s: Step): Step => (s.kind === 'code' ? code(s) : s.kind === 'trace' ? { ...s, hops: s.hops.map(code) } : s)
  // Exact steps can be carried; prose has no verified map back to its line numbers.
  const citations = stale ? { citationsStale: true as const } : {}
  return {
    ...f,
    ...(stale ? { thread: f.thread.map((entry) => entry.from === 'agent' ? { ...entry, ...citations } : entry) } : {}),
    ...(f.edits ? { edits: f.edits.map((e) => movePlace(e, at(e.path, 'head', e.line, e.line + e.before.split('\n').length - 1, 'edit'))) } : {}),
    ...(f.explain ? { explain: { ...f.explain, steps: f.explain.steps.map(step), requests: stale ? f.explain.requests.map((q) => ({ ...q, ...citations })) : f.explain.requests, ...(f.explain.answers ? { answers: f.explain.answers.map((a) => ({ ...a, ...citations, steps: a.steps.map(step) })) } : {}) } } : {})
  }
}

/** The fix agent's report after the head moved: of an earlier commit, unless it ran on the new one. */
const checksAfter = ({ earlier: _was, ...checks }: AgentChecks, head?: string): AgentChecks => (checks.commit && checks.commit === head ? checks : { ...checks, earlier: true })

/** What the places of `old` are carried onto `fresh` by. */
function carryOf(old: Review, fresh: Review, maps: Maps, asks: Carry['asks']): Carry {
  const rebased = rebasedTo(old, fresh)
  // A file listed without lines says nothing of them: at another head or base it may hold other code under the same list.
  const moved = new Set([...changedFiles(old.files, fresh.files), ...(headOf(old) !== headOf(fresh) || rebased ? old.files.filter(unread).map((f) => f.path) : [])])
  const sides = new Map<string, Sides>()
  const shown = (path: string) => sides.get(path) ?? sides.set(path, sidesOf(old, fresh, path)).get(path)!
  return { old, fresh, shown, moved, rebased, maps, asks }
}

/** Every place in code an explanation points at. */
const codesOf = (f?: Finding) => [...(f?.explain?.steps ?? []), ...(f?.explain?.answers ?? []).flatMap((a) => a.steps)].flatMap((s): CodePlace[] => (s.kind === 'code' ? [s] : s.kind === 'trace' ? s.hops : []))

/** A marked place on a file without its lines may have been moved meanwhile, by the file's own diff and not for certain
 *  (place): it goes back to where its held review has it, so every carry starts from the line that was sure. Told by what it is,
 *  without its line; one the held review has twice, or not at all, stays. */
function onHeld(r: Review, held: Held): Review {
  type Placed = { line: number; endLine?: number; unconfirmed?: true }
  const what = ({ line: _line, endLine: _end, unconfirmed: _mark, ...is }: Placed) => JSON.stringify(is)
  const back = <T extends Placed>(p: T, path: string, twins: (on: Review) => T[], is = what): T => {
    const on = p.unconfirmed && held.get(path)
    if (!on) return p
    const [was, more] = twins(on).filter((x) => is(x) === is(p))
    return !was || more || was.line === p.line ? p : { ...p, line: was.line, ...(p.endLine !== undefined ? { endLine: p.endLine + was.line - p.line } : {}) }
  }
  const findingOf = (on: Review, id: string) => on.findings.find((f) => f.id === id)
  const id = (x: Placed) => (x as unknown as { id: string }).id
  return {
    ...r,
    notes: r.notes.map((n) => back(n, n.file, (on) => on.notes.filter((x) => x.file === n.file), id)),
    findings: r.findings.map((f) => {
      const step = (s: Step): Step => (s.kind === 'code' ? back(s, s.path, (on) => codesOf(findingOf(on, f.id)) as (typeof s)[]) : s.kind === 'trace' ? { ...s, hops: s.hops.map((x) => back(x, x.path, (on) => codesOf(findingOf(on, f.id)))) } : s)
      return {
        ...back(f, f.file, (on) => on.findings.filter((x) => x.file === f.file), id),
        ...(f.edits ? { edits: f.edits.map((e) => back(e, e.path, (on) => findingOf(on, f.id)?.edits ?? [])) } : {}),
        ...(f.explain ? { explain: { ...f.explain, steps: f.explain.steps.map(step), ...(f.explain.answers ? { answers: f.explain.answers.map((a) => ({ ...a, steps: a.steps.map(step) })) } : {}) } } : {})
      }
    })
  }
}

/** The review on the fresh build's diff and head, with its own findings, notes, status and id (a PR-URL review
 *  takes the PR's title and summary too, as opening it again does). `lost`: some finding's or note's line is not
 *  found again, so this review cannot be carried (the editor opens the new head as its own round). `asks`: the file versions
 *  whose diff would tell what is still unconfirmed; carry again with them as `maps`.
 *  `held` (the editor's): a place still where its file's held review has it moves from that one, every other from `old`; on a
 *  file `fresh` lists without the lines it is to read in (`unread`: those GitHub sent none of go by the file's own diff), it stays until they are there, marked unconfirmed
 *  when the commits moved (it may be saved so): the carry that places it takes that mark off. */
export function carryReview(now: Review, fresh: Review, maps: Maps = {}, held?: Held): { review: Review; changed: string[]; lost: boolean; asks: Record<string, Versions> } {
  const old = held?.size ? onHeld(now, held) : now
  const asks: Carry['asks'] = {}
  const carries = new Map<Review, Carry>()
  const by = (r: Review) => carries.get(r) ?? carries.set(r, carryOf(r, fresh, maps, asks)).get(r)!
  const waits = new Set(held && fresh.repo ? fresh.files.filter((f) => !f.hunks).map((f) => f.path) : [])
  const spots = new Map<Review, Map<string, Map<string, boolean>>>()
  const spotsIn = (r: Review, id: string) =>
    (spots.get(r) ?? spots.set(r, new Map([...r.findings.map((f) => [`f ${f.id}`, new Map(spotsOf(f))] as const), ...r.notes.map((n) => [`n ${n.id}`, new Map([[spot('at', n.file, n.line), !!n.unconfirmed]])] as const)])).get(r)!).get(id)
  // shortcut: told by its line, so a step an agent moved onto a line another step of the finding had there goes by the held one.
  const from = (id: string) => (kind: string, path: string, line: number): Way => {
    const on = held?.get(path)
    const was = on && spotsIn(on, id)?.get(spot(kind, path, line))
    const of = on && was !== undefined ? on : old
    if (!waits.has(path) || (on && was === undefined)) return { c: by(of), waited: was === false, state: 'sure' }
    return { waited: false, state: commitsOf(of) === commitsOf(fresh) && (headOf(fresh) || !of.files.find((f) => f.path === path)?.hunks) ? 'sure' : 'unsure' }
  }
  // A deleted file shows only its old lines, and a finding or note on it names one of those: it follows the base side, which
  // a retarget moves under the same head.
  const deleted = (r: Review, path: string) => r.files.some((x) => x.path === path && fileStatus(x) === 'deleted')
  const sideOf = (c: Carry, path: string) => (deleted(c.old, path) ? 'base' : 'head')
  // Brought back by the push, its new side is other lines: where the old one went is no proof.
  const at = (c: Carry, path: string, line: number, end: number) => {
    const p = place(c, path, sideOf(c, path), line, end)
    return p.state === 'sure' && deleted(c.old, path) && !deleted(fresh, path) ? { ...p, state: 'unsure' as const } : p
  }
  const staleCitations = headOf(old) !== headOf(fresh) || by(old).rebased ||
    (!!(old.repo?.readAt || fresh.repo?.readAt) && by(old).moved.size > 0)
  const details = old.findings.map((f) => moveDetails(f, from(`f ${f.id}`), staleCitations))
  const findings = details.map((f) => {
    const { c, waited, state } = from(`f ${f.id}`)('at', f.file, f.line)
    const stays = () => movePlace(f, { line: f.line, state, waited })
    if (!c) return stays()
    if (needsDecision(f)) {
      if (!c.moved.has(f.file)) return stays()
      // The same commit and file on its side, its lines still shown: they are in place, as place() takes them.
      const end = f.endLine ?? f.line
      const own = !!(c.old.repo?.readAt || fresh.repo?.readAt)
      if (!own && deleted(c.old, f.file) === deleted(fresh, f.file) && sameCode(c.old, fresh, f.file, sideOf(c, f.file)) && allIn(c.shown(f.file).now.byNo, f.line, end)) return stays()
      // With its old lines never read, a quote alone may be another function's: the file's own diff tells, else it is marked.
      const now = fresh.files.find((x) => x.path === f.file)
      const was = c.old.files.find((x) => x.path === f.file)
      const told = !was || unread(was) || unread(now)
      const to = told ? at(c, f.file, f.line, end) : undefined
      // No lines on either side to follow its text through: where the file's own diff left it, or kept and marked.
      if (to && (to.state !== 'unsure' || !now || unread(now))) return to.state === 'gone' ? undefined : movePlace(f, { ...to, waited })
      const hit = follow(c.shown(f.file), f.line, end, f.quote) ?? undefined
      return hit === undefined ? undefined : movePlace(f, { line: hit.at, state: told || !hit.sure ? 'unsure' : 'sure', waited })
    }
    // Seen outside the change: it may sit on a line the diff does not show (format.ts), and a moved base alone never splits the review.
    const to = at(c, f.file, f.line, f.endLine ?? f.line)
    return to.state === 'gone' && !c.rebased ? undefined : movePlace(f, { ...to, waited })
  })
  const notes = old.notes.map((n) => {
    const { c, waited, state } = from(`n ${n.id}`)('at', n.file, n.line)
    if (!c) return movePlace(n, { line: n.line, state })
    const to = at(c, n.file, n.line, n.line)
    return to.state === 'gone' ? undefined : movePlace(n, { ...to, waited })
  })
  // A checkout review's pinned commits follow the diff, so the walkthrough and agents read the code it shows: the files are
  // now exactly that head's, so `headSha` again where `readAt` stood (format.ts Repo).
  const pin = fresh.github
  const repo = old.repo && pin && (({ mergeBase: _was, readAt: _own, ...r }) => ({ ...r, headSha: pin.headSha, ...(pin.mergeBase ? { mergeBase: pin.mergeBase } : {}) }))(old.repo)
  const changed = changedFiles(old.files, fresh.files)
  // A file the push left alone keeps its very hunks: the editor draws a file again when it gets others.
  const same = new Map(old.files.flatMap((f) => (changed.includes(f.path) ? [] : [[f.path, f.hunks] as const])))
  const files = fresh.files.map((f) => {
    const was = same.get(f.path)
    return was && f.hunks && f.hunks.every((h, i) => h.header === was[i]?.header) ? { ...f, hunks: was } : f
  })
  return {
    review: { ...old, ...(old.github ? { title: fresh.title, summary: fresh.summary } : {}), ...(repo ? { repo } : {}), ...(old.checks && diffAt(old).head !== diffAt(fresh).head ? { checks: checksAfter(old.checks, headOf(fresh)) } : {}), files, github: fresh.github, findings: findings.map((f, i) => f ?? { ...details[i]!, unconfirmed: true }), notes: notes.map((n, i) => n ?? { ...old.notes[i]!, unconfirmed: true }) },
    changed,
    lost: findings.includes(undefined) || notes.includes(undefined),
    asks
  }
}

/** The files a review's findings (their edits and steps too) and notes are on. */
export const usedPaths = (r: Review) => [...r.notes.map((n) => n.file), ...r.findings.flatMap((f) => [f.file, ...(f.edits ?? []).map((e) => e.path), ...codesOf(f).map((p) => p.path)])]
/** How far lines nothing is on may fill a review file: the last 1 MiB of the size it is written and read with is for what
 *  findings, notes and answers add later. */
const FIT_BYTES = MAX_REVIEW_BYTES - 1024 * 1024
/** The one size budget of a review file, measured as it is written, whole: lines a finding (its edits and steps too), a note
 *  or one of the editor's boxes (`boxes`, their files) is on stay up to MAX_REVIEW_BYTES, all others while the file stays within FIT_BYTES. The biggest of those leave their lines out first
 *  (`missing`). Undefined when it would still not fit, or lose lines something is on. */
export function fitted(review: Review, boxes: string[] = []): Review | undefined {
  const bytes = (r: Pick<Review, 'files'>) => new TextEncoder().encode(serializeReview(r as Review)).length
  const bare = review.files.map((f) => (f.hunks?.length ? bothSides({ ...f, hunks: [], note: 'missing' }) : f))
  // Each file's lines measured alone, against the same file without them: the whole past the limit is never built as one text.
  const lines = review.files.map((f, i) => (f === bare[i] ? 0 : bytes({ files: [f] }) - bytes({ files: [bare[i]!] })))
  const least = bytes({ ...review, files: bare })
  const used = new Set([...boxes, ...usedPaths(review)])
  // A box is moved to the file's new name only once this diff is in: its old one counts for it.
  const isUsed = (i: number) => used.has(review.files[i]!.path) || used.has(review.files[i]!.previousPath ?? '')
  let size = least
  const kept = new Set([...lines.keys()].sort((a, b) => Number(isUsed(b)) - Number(isUsed(a)) || lines[a]! - lines[b]!).filter((i) => size + lines[i]! <= (isUsed(i) ? MAX_REVIEW_BYTES : FIT_BYTES) && ((size += lines[i]!), true)))
  if (least > MAX_REVIEW_BYTES || [...lines.keys()].some((i) => lines[i]! > 0 && isUsed(i) && !kept.has(i))) return undefined
  return { ...review, files: review.files.map((f, i) => (kept.has(i) ? f : bare[i]!)) }
}

/** A review that lines or findings were added to, as a file may hold it: itself while it is within the size, else `fitted`; an
 *  error when lines something is on would not fit, and the review before stays. */
export function sized(review: Review, boxes?: string[]): Review {
  if (new TextEncoder().encode(serializeReview(review)).length <= MAX_REVIEW_BYTES) return review
  const next = fitted(review, boxes)
  if (!next) throw new Error(coded('error.tooBig'))
  return next
}

/** Where a comment box's or question card's lines sit on the fresh diff: they follow their text as findings do (`follow`),
 *  on their own side. Undefined: not shown there. No `place`: GitHub takes a comment only on lines the diff shows, so where
 *  the file's own diff would put others is of no use here. */
export function carryAnchor(old: Review, fresh: Review, path: string, a: LineAnchor): LineAnchor | undefined {
  if ((a.startSide ?? a.side) !== a.side) return undefined
  const from = a.startLine ?? a.line
  const left = a.side === 'LEFT'
  const sides = sidesOf(old, fresh, path, left)
  // The old side of an unmoved base under the same old path is the same file: the same lines, if still shown.
  const source = (r: Review) => r.files.find((f) => f.path === path)?.previousPath ?? path
  // Another old file under the same name: its lines are other code, whatever text and neighbours they share.
  if (left && source(old) !== source(fresh)) return undefined
  // So is the new side at the same head (a retarget): kept where the fresh diff still shows it, as place() takes it.
  if (!old.repo?.readAt && (left ? !rebasedTo(old, fresh) : sameCode(old, fresh, path, 'head'))) {
    if (a.line - from >= sides.now.list.length) return undefined
    for (let n = from; n <= a.line; n++) if (!sides.now.byNo.has(n) || sides.now.byNo.get(n) !== sides.was.byNo.get(n)) return undefined
    return a
  }
  // A box goes on a line only where follow is sure: else it waits on the file, its text kept.
  const at = follow(sides, from, a.line)
  return at?.sure ? { ...a, line: at.at + a.line - from, ...(a.startLine !== undefined ? { startLine: at.at } : {}) } : undefined
}

/** The keyboard returns beside a lost anchor. Follow a nearby line with context away from the deletion. */
export function carryReturnLine(old: Review, fresh: Review, path: string, { side, line, shown }: Pick<LineAnchor, 'side' | 'line'> & { shown?: ReviewFile }): number {
  const left = side === 'LEFT'
  if ((left || !(old.repo?.readAt || fresh.repo?.readAt)) && sameCode(old, fresh, path, left ? 'base' : 'head')) return line
  const was = shownLines(shown ?? old.files.find((f) => f.path === path), left)
  const now = shownLines(fresh.files.find((f) => f.path === path), left)
  const pairsOf = (step: -1 | 1) => {
    const pairs = new Map<string, Map<string, number | undefined>>()
    // Count appearances in overlapping hunks as follow does, even at the same line number.
    for (const { no, text } of now.list) {
      const neighbour = now.byNo.get(no + step)
      if (neighbour === undefined || now.byNo.get(no) !== text) continue
      let at = pairs.get(text)
      if (!at) pairs.set(text, (at = new Map()))
      at.set(neighbour, at.has(neighbour) ? undefined : no)
    }
    return pairs
  }
  const abovePairs = pairsOf(-1), belowPairs = pairsOf(1)
  // shortcut: only the displayed diff can place a lost line here, use a commit-to-commit diff if invisible changes need to be followed.
  const nearby = (no: number, text: string, beside: 'above' | 'below') => {
    const above = beside === 'above'
    const neighbour = was.byNo.get(no + (above ? -1 : 1))
    if (neighbour !== undefined) {
      const lineText = was.byNo.get(no)
      if (!lineText?.trim()) return undefined
      return (above ? abovePairs : belowPairs).get(lineText)?.get(neighbour)
    }
    const matches = now.byText.get(text)
    if (matches?.length === 1 && was.byText.get(text)?.length === 1) return matches[0]!.no
  }
  const text = was.byNo.get(line)
  if (text !== undefined) {
    const here = nearby(line, text, 'above') ?? nearby(line, text, 'below')
    if (here !== undefined) return here
  }
  let before: number | undefined
  for (let i = was.list.length - 1; i >= 0; i--) {
    const { no, text } = was.list[i]!
    const at = no < line ? nearby(no, text, 'above') : undefined
    if (at !== undefined) { before = at - no; break }
  }
  for (const { no, text } of was.list) {
    const at = no > line ? nearby(no, text, 'below') : undefined
    // When the gap kept its length, keep the offset within it.
    if (at !== undefined) return before === at - no ? line + before : at
  }
  return line + (before ?? 0)
}

/** A draft key of a question, not of a GitHub comment (editor/github.ts composerKey, editor/questions.tsx AskBox). */
export const isAsk = (key = '') => /^(finding:[^:]*:)?(q|ask|ask-more):/.test(key)
