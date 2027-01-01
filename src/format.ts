/** The review document format (v4, reads v1 to v3) and its validator. Pure: no DOM, no `orca`, no Node.
 *  Shared by the editor, the worker and the MCP server. */
import { MCP_NAME } from './build.mjs'
import { type AgentUsage, agentUsageOf } from './cost'
import { liftLiveSteps } from './explain'
import { coded, codeOf, paramsOf, t } from './i18n'
import { parseSkillList, parseSkillRun, type SkillList, type SkillRun } from './skills'

export type LineType = 'add' | 'del' | 'ctx'
/** A level id of the review's scale (`scale`, below), or any word when it declares none. */
export type Severity = string
export type DiffLine = { type: LineType; oldNo?: number; newNo?: number; text: string }
export type Hunk = { header: string; lines: DiffLine[] }
/** Which side of the diff a code reference points at. */
export type CodeRef = 'base' | 'head'
/** `added` and `untracked` (new, not in git yet) have only a head side, `deleted` only a base side. */
export type FileStatus = 'modified' | 'added' | 'untracked' | 'deleted'
export type FileNote = 'binary' | 'missing' | 'rebuilt' | 'renamed' | 'emptied'
export const FILE_NOTES: readonly FileNote[] = ['binary', 'missing', 'rebuilt', 'renamed', 'emptied']
/** `hunks` absent: the file is listed by ref only; the editor asks the worker to fill it from git.
 *  `content`: whole-file text per side, for reviews without a repo (the walkthrough shows whole files).
 *  `note` (a PR opened by URL; `binary` also from git): why a file shows no lines (binary, no patch from GitHub, a pure rename) or that its
 *  diff was rebuilt from the base and head blobs. `previousPath`: a renamed file's old path. */
export type ReviewFile = { path: string; status?: FileStatus; hunks?: Hunk[]; content?: Partial<Record<CodeRef, string>>; note?: FileNote; previousPath?: string }
/** Its lines are not here: listed by ref only, or with none from GitHub (no patch, too big). */
export const unread = (f: ReviewFile | undefined) => !!f && (!f.hunks || (f.note === 'missing' && !f.hunks.length))
/** The changed lines of a file as far as they are known. Undefined: they were not read, or GitHub only said that a renamed file has none, which it also
 *  says of a binary one that changed. `same`: whether both sides of its picture, once read, are the same bytes. */
export function countsOf(f: ReviewFile, same?: boolean): { plus: number; minus: number } | 'binary' | undefined {
  if (same) return { plus: 0, minus: 0 }
  if (f.note === 'binary' || same === false) return 'binary'
  if (unread(f) || (f.note === 'renamed' && !f.hunks!.length)) return
  const lines = f.hunks!.flatMap((h) => h.lines)
  return { plus: lines.filter((l) => l.type === 'add').length, minus: lines.filter((l) => l.type === 'del').length }
}
/** A review of a GitHub PR opened by URL (no checkout): the diff is GitHub's at `headSha`. */
export type GithubSource = { url: string; owner: string; repo: string; number: number; headSha: string; baseSha: string; headOwner?: string; /** The merge base the diff was built on (GitHub's old side). */ mergeBase?: string; baseRef?: string; filesCapped?: number }
export type DismissReason = 'false-positive' | 'intended' | 'out-of-scope'
export type Decision = {
  state: 'accepted' | 'dismissed'
  reason?: DismissReason
  text?: string
  /** A `decide` finding: the option the person picked (state `accepted`); it is handed over like a decision. */
  choice?: string
  at: string
  /** When it was last sent (submit; again when its fix was sent back): a fix that read the decisions before it does not answer it (fixAnswers). Absent on older files. */
  sentAt?: string
  submitted?: boolean
}
/** A human entry is a comment (question or note: the agent tells which). `handoff: false` = left for the
 *  agent to read; true or absent (older files, where every human entry was a question) = handed over, the
 *  finding waits on the agent until it replies. */
export const answerAgentId = (id: unknown) => id === 'claude' || id === 'codex' ? id : undefined
export type AnswerAgentId = NonNullable<ReturnType<typeof answerAgentId>>

function savedLimitNotice(raw: unknown) {
  if (typeof raw !== 'string') return
  const key = codeOf(raw)
  if (key !== 'cli.usageLimit' && key !== 'cli.usageLimitUntil') return
  const params = paramsOf(raw)
  if (params?.agent !== 'Claude' && params?.agent !== 'Codex') return
  const { agent, at } = params
  if (key === 'cli.usageLimitUntil' && typeof at === 'number' && Number.isFinite(at) && at > 0 && at <= 8.64e15)
    return coded(key, { agent, at })
  return coded('cli.usageLimit', { agent })
}
export type ThreadEntry = { id: string; from: 'human' | 'agent'; text: string; at: string; handoff?: boolean; requestId?: string; citationsStale?: true; agentId?: AnswerAgentId }
/** A fix the agent attached: a commit, or (no `commit`) the working tree's diff against `base` (HEAD's sha), not committed yet. */
export type Fix = {
  commit?: string
  base?: string
  hunks: Hunk[]
  at?: string
  /** The person looked at the fix: `ok` (수정 확인) or `reopened` (다시 열기: the finding goes back to the agent with the next hand-off). */
  verdict?: FixVerdict
  /** When that was pressed: what tells one press from another of the same verdict (decisions.ts tookBack). */
  judgedAt?: string
  /** Per hunk (same index): the finding it serves, or a one-line reason. null = not explained. Absent on older fixes. */
  notes?: (FixNote | null)[]
  /** Instead of hunks: the agent changed nothing for this finding, and why in one line. */
  noChange?: string
  /** The option it was made for ('' when plainly accepted): another decision sent later needs a new answer (decisions.ts submit). Absent on older fixes. */
  choice?: string
  /** When the agent read the decisions it answers (review_get_decisions): a decision made since is not answered by it (fixAnswers). Absent on older fixes. */
  read?: string
  /** The file its hunks are in, when not the finding's (the fix renamed it). */
  path?: string
}
export type FixNote = { findingId?: string; reason?: string }
export type FixVerdict = 'ok' | 'reopened'
/** One place in the code, as the agent believes it is: `snippet` is the exact text it expects there. */
export type CodePlace = { path: string; ref: CodeRef; line: number; endLine?: number; note: string; snippet?: string; unconfirmed?: true }
/** A cited file as it was read. `matches`: several files end with the cited path, so the text is empty and one of them is to be
 *  read. `partial`: GitHub sent only part of its file list, so there may be others (or `matches` is empty). */
export type CitedFile = { path: string; text: string; matches?: string[]; partial?: true }
export type CitationOrigin = Pick<CodePlace, 'path' | 'ref' | 'line' | 'endLine'>
export type Hop = CodePlace & { id?: string; symbol?: string }
/** An explanation step, from a fixed catalog the editor knows how to draw. `live`: written by the
 *  editor's on-the-spot explainer (a model answering "이해 안 됨"), not by the review agent. */
export type Step = (
  | { id: string; kind: 'claim'; text: string; suggestion?: string }
  | ({ id: string; kind: 'code' } & CodePlace)
  | { id: string; kind: 'trace'; hops: Hop[] }
) & { live?: true }
/** Written by the editor when the human wants more; the agent marks it answered when it adds steps.
 *  `walkOrigin`: transient coordinates, removed when the request and its hop id are saved together.
 *  `answeredLive`: when the editor's on-the-spot explainer answered it (live steps); the agent still sees it. */
export type ExplainRequest = { recipientId?: AnswerAgentId; agentId?: AnswerAgentId; id: string; kind: 'more' | 'trace' | 'question'; text?: string; at: string; answeredAt?: string; answeredLive?: string; stepIds?: string[]; retryOf?: string; walkStop?: string; walkOrigin?: string; agent?: true; error?: string; origin?: CitationOrigin; citationsStale?: true }
export type AnswerChoice = 'why' | 'path' | 'fix' | 'more'
export type Verdict = 'confirmed' | 'refuted' | 'unknown'
/** An on-the-spot answer to one "이해 안 됨" question: its own short track of steps beside the main
 *  chain (which it never changes). `answer` is the one-sentence reply; steps are code or trace only.
 *  `stepId`: the walkthrough step it was asked at. `mode: 'investigate'`: a check the model ran (read-only
 *  tools in the workspace), ending in a verdict with its evidence (a URL, file:line or command output). */
export type Answer = {
  id: string
  agentId?: AnswerAgentId
  limitNotice?: string
  requestId?: string
  choice: AnswerChoice
  question?: string
  at: string
  answer?: string
  citationsStale?: true
  steps: Step[]
  stepId?: string
  mode?: 'investigate'
  verdict?: Verdict
  evidence?: { text: string; url?: string }[]
}
export const VERDICTS: readonly Verdict[] = ['confirmed', 'refuted', 'unknown']
export type Explain = { steps: Step[]; requests: ExplainRequest[]; answers?: Answer[] }
/** Why a finding holds: a guide `rule` (verbatim quote, `ref` path:line), a `requirement` (quote, `ref` its id)
 *  or a `scenario` (concrete input or state → wrong result). */
export type BasisKind = 'rule' | 'requirement' | 'scenario'
export type Basis = { kind: BasisKind; quote: string; ref?: string; sha?: string; file?: boolean }
/** How far the agent saw it: it happened, a real path leads there, or it only could. */
export type Reach = 'observed' | 'reachable' | 'hypothetical'
/** What the person does with it: fix a defect, weigh an improvement, pick an option, or only note what was there before. */
export type FindingKind = 'defect' | 'improvement' | 'pre-existing' | 'decide'
export type Confidence = 'confirmed' | 'plausible'
/** An exact replacement starting at `line`; `before` was checked against the file when the review was made. */
export type SuggestedEdit = { path: string; line: number; before: string; after: string; unconfirmed?: true }
/** An earlier decision the person sees with the finding. Without `similar`: on this very finding, whose place changed
 *  since. With it: on a finding titled `similar` here or on a neighbouring line, which may be another problem. */
export type Revisit = { state: 'dismissed' | 'chosen'; reason?: DismissReason; text?: string; choice?: string; commit: string; at: string; similar?: string }
export type Finding = {
  id: string
  file: string
  line: number
  endLine?: number
  severity: Severity
  title: string
  /** Optional list title in the person's language (about 30 characters); the card keeps `title`. */
  shortTitle?: string
  /** Same cause as the other findings with this id: the list shows them as one row (else: identical title). */
  groupId?: string
  /** 무슨 일: the concrete situation (the card's second part; older files: the whole text). */
  message: string
  /** 고치려면. */
  suggestion?: string
  /** Optional GitHub comment, ready for the reviewer to edit. */
  commentDraft?: string
  /** 배경: what the changed code does and how this diff changed it. */
  background?: string
  /** 결과: what breaks. */
  consequence?: string
  kind?: FindingKind
  basis?: Basis
  reach?: Reach
  /** The flagged line's text, as checked against the file. */
  quote?: string
  edits?: SuggestedEdit[]
  /** `decide`: the choices the person picks from. */
  options?: string[]
  confidence?: Confidence
  /** Other reviewers that found it too (codex, claude-code, ...). */
  agreedBy?: string[]
  /** The review skill whose run added it (리뷰 스킬, src/skills.ts). */
  skill?: string
  revisit?: Revisit
  /** 새로고침 could not tell for certain where its lines are now (one seen outside the change); notes, edits and explanation places say the same. */
  unconfirmed?: true
  decision?: Decision
  /** When undo last put its decision back, to an earlier one or to none (decisions.ts decidedAt). */
  undoneAt?: string
  /** What undo took back here. Decisions use their time and content fingerprint. Older decisions have only their time. Fix verdicts use their verdict and judging time (decisions.ts tookBack). */
  undid?: string[]
  thread: ThreadEntry[]
  fix?: Fix
  explain?: Explain
}
export type Note = { id: string; file: string; line: number; text: string; at: string; exportToPr?: boolean; unconfirmed?: true }
export type ReviewStatus = 'open' | 'submitted' | 'fixing' | 'done'
/** The commit to read the review's code at, when it was kept (an older review: only the branch name). */
export const readHead = (r?: Repo) => r?.headSha ?? r?.readAt
/** The two sides of a review, as git or GitHub is asked for them: `...` is a merge base. Undefined: the review has only the text in it. */
export function sidesOf({ repo, github }: Pick<Review, 'repo' | 'github'>): { base: string; head: string; github?: { owner: string; repo: string; number: number } } | undefined {
  // The checkout diff's base side is read at the merge base and its head at the recorded commit.
  if (repo) {
    const head = readHead(repo) ?? repo.head
    return { base: `${repo.mergeBase ?? repo.base}...${head}`, head }
  }
  if (!github) return
  const { owner, repo: name, number, headSha, baseSha, mergeBase } = github
  return { base: mergeBase ?? `${baseSha}...${headSha}`, head: headSha, github: { owner, repo: name, number } }
}
export type Repo = { workspacePath?: string; base: string; head: string; /** The commit whose diff the review shows, exactly: the branch moves on, the diff does not. */ headSha?: string; /** Instead of `headSha` when the agent's own files are not that diff (uncommitted lines, some files only): the commit `head` named then. Code is read there (readHead); GitHub writes do not go by it (gh-model.ts diffAt). */ readAt?: string; /** The merge base of `base` and `head` then (the diff's old side): once base merges head, a merge base read now is head itself. */ mergeBase?: string }
/** The agent session that wrote the review (review_create fills it when it can tell), so the fix goes back to it. */
export type CreatedBy = { agent?: string; sessionId?: string }
/** How 에이전트에게 고치게 하기 reached an agent, written by the worker once per submission (`key`). */
export type Handoff = { at: string; path: 'live' | 'resume' | 'launch'; agent: string; sessionId?: string; terminalId: string; workspace: string; key: string; /** The press of Send it was (Review.sends). */ send?: string; queued?: boolean }
/** What 에이전트에게 고치게 하기 tells the editor. Here, not in handoff.ts: the editor must not import worker-only code (validate warns). */
export type HandoffResult = Handoff & { file: string; already?: boolean }
export type SelectionExplanation = {
  id: string
  path: string
  side: 'old' | 'new'
  line: number
  endLine: number
  col: number
  endCol: number
  head: string
  baseRevision?: string
  code: string
  summary: string
  text: string
  question?: string
  agentId?: AnswerAgentId
  limitNotice?: string
  unread?: true
  steps?: Step[]
  diffTag?: string
}

export type SelectionRange = Omit<SelectionExplanation, 'id' | 'summary' | 'text' | 'question' | 'unread' | 'steps' | 'diffTag' | 'agentId' | 'limitNotice'>

export const selectionMarkKey = ({ path, side, line, endLine, col, endCol, head, code, question, id }: SelectionRange & { question?: string; id?: string }) =>
  question ? JSON.stringify([id]) : JSON.stringify([path, side, line, endLine, col, endCol, head, code])

export const uniqueSelectionMarks = (entries: SelectionExplanation[]) =>
  [...new Map(entries.map((entry) => [selectionMarkKey(entry), entry])).values()]

export const SENDS = 10
/** Text for one line of the screen: no control or formatting characters, at most `max` characters. */
export const label = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : ''
/** How many decisions and comments of a review came with the branch, in its file. */
export type Came = { decisions: number; comments: number }
export const cameText = (c: Came) => t('head.came', { ...c, both: c.decisions && c.comments ? 'yes' : 'no' })
export type LeftOut = { title: string; file: string; line: number; from: string }
export type Review = {
  version: 4
  /** The original filename and decision marks used by the ledger before the review got an ID. */
  ledgerFrom?: { name: string; marks: Record<string, string[]> }
  title: string
  summary: string
  /** 이 변경이 하는 일 (2-3 sentences), the one-line verdict, and 확인하지 못한 것: the header shows each when present. */
  whatItDoes?: string
  verdict?: string
  notChecked?: string
  status: ReviewStatus
  repo?: Repo
  files: ReviewFile[]
  findings: Finding[]
  notes: Note[]
  selectionExplanations?: SelectionExplanation[]
  createdBy?: CreatedBy
  handoff?: Handoff
  /** A hand-off on its way to the agent: submission `key`, by worker generation `gen`. Still here once that worker is gone,
   *  nobody knows whether the agent got it: the worker refuses that submission again unless the person resends on purpose. */
  delivering?: { key: string; gen: string; send?: string }
  /** The submissions written into this file, by the id each press of Send gets, the last SENDS of them, newest last: whether one
   *  landed is whether its id is here. An older build drops the list when it saves. */
  sends?: string[]
  /** The review's own severity levels (scaleOf, below); none = inferred from the findings. */
  scale?: Level[]
  /** review_create's id: the key the editor keeps this review's running cost under. */
  id?: string
  /** The earlier round's id when this is a re-review (다시 리뷰 요청): 마지막으로 본 이후 compares with it. */
  previous?: string
  /** The branch whose ledger keeps its decisions, as the checkout was when the review was made: its head may be `HEAD` or a
   *  commit, and the checkout moves on (ledger-io.ts branchOf); `HEAD`: made on a detached HEAD. Absent: an older file, or review_create could not tell. */
  branch?: string
  /** Findings review_create left out for a decision that came with the branch, in the file `from` that git has (ledger-io.ts marker). */
  leftOut?: LeftOut[]
  /** What the review agent and the fix agent reported they spent (MCP `usage`), added up. */
  agentUsage?: { review?: AgentUsage; fix?: AgentUsage }
  /** The checks the fix agent last reported it ran (review_attach_fix `checks`). */
  checks?: AgentChecks
  github?: GithubSource
  /** The review skills the agent session reported, and the run of the chosen ones (src/skills.ts). */
  skills?: SkillList
  skillRun?: SkillRun
}
/** `repaired`: what reading fixed on the way (duplicate ids, appended live steps); the document differs from the review until it is written back. */
export type ParseResult = { ok: true; review: Review; repaired?: string[] } | { ok: false; errors: string[]; text: string }

export const FORMAT_VERSION = 4
export const DISMISS_REASONS: readonly DismissReason[] = ['false-positive', 'intended', 'out-of-scope']
export const STATUSES: readonly ReviewStatus[] = ['open', 'submitted', 'fixing', 'done']
const LINE_TYPES: readonly string[] = ['add', 'del', 'ctx']
const REFS: readonly CodeRef[] = ['base', 'head']
export const BASIS_KINDS: readonly BasisKind[] = ['rule', 'requirement', 'scenario']
export const REACHES: readonly Reach[] = ['observed', 'reachable', 'hypothetical']
export const FINDING_KINDS: readonly FindingKind[] = ['defect', 'improvement', 'pre-existing', 'decide']
export const CONFIDENCES: readonly Confidence[] = ['confirmed', 'plausible']
export const FILE_STATUSES: readonly FileStatus[] = ['modified', 'added', 'untracked', 'deleted']

/** The file's status: the review's own, else read from the hunks (all added from `-0,0`: added; all
 *  deleted to `+0,0`: deleted). A file with no hunks yet counts as modified. */
export function fileStatus(f: Pick<ReviewFile, 'status' | 'hunks'>): FileStatus {
  if (f.status) return f.status
  const hunks = f.hunks ?? []
  const lines = hunks.flatMap((x) => x.lines)
  if (!lines.length) return 'modified'
  if (lines.every((l) => l.type === 'add') && hunks.every((x) => /^@@ -0(,0)? /.test(x.header))) return 'added'
  if (lines.every((l) => l.type === 'del') && hunks.every((x) => / \+0(,0)? @@/.test(x.header))) return 'deleted'
  return 'modified'
}
/** A file its source (git, GitHub) gave no added or deleted status: it is on both sides, whatever its hunks alone
 *  read as. An empty file that got its first lines is `modified`. A kept file with every line gone still reads as
 *  deleted (only its old lines can be shown and flagged), marked `emptied` so nothing calls it a deleted file. */
export const bothSides = (f: ReviewFile): ReviewFile => {
  const read = fileStatus(f)
  return read === (f.status ?? 'modified') ? f : read === 'deleted' ? { ...f, note: 'emptied' } : { ...f, status: 'modified' }
}
/** One side only: shown as one full-width editor, never split. */
export const isOneSided = (f: Pick<ReviewFile, 'status' | 'hunks'>) => fileStatus(f) !== 'modified'
const REQUEST_KINDS: readonly ExplainRequest['kind'][] = ['more', 'trace', 'question']
export const ANSWER_CHOICES: readonly AnswerChoice[] = ['why', 'path', 'fix', 'more']
/** A path inside the repository: relative, no `..`. A leading `-` is a file name (`-legacy.ts`): git gets every path as `ref:path` or after `--`. */
export const isRepoPath = (v: unknown): v is string =>
  typeof v === 'string' && v.trim() !== '' && !/^[\\/]|^[A-Za-z]:/.test(v) && !v.split(/[\\/]/).includes('..') && !v.includes('\0')
/** A path in git's tree, read as `ref:path`: there a leading `\` is a letter of the name. Never for a path on disk. */
export const isTreePath = (v: unknown): v is string => typeof v === 'string' && isRepoPath(v.replace(/^\\+/, ''))
/** A GitHub owner and repository name (`_`: an Enterprise Managed User's login): the one rule for the PR input and the review file. */
export const isRepoSlug = (owner: unknown, repo: unknown): boolean =>
  typeof owner === 'string' && /^[A-Za-z0-9_-]+$/.test(owner) && typeof repo === 'string' && /^[A-Za-z0-9._-]+$/.test(repo) && repo !== '.' && repo !== '..'
const unconfirmedOf = (o: Obj): { unconfirmed?: true } => (o.unconfirmed === true ? { unconfirmed: true } : {})
const MAX_ERRORS = 20

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
// Safe integers only: past them n + 1 === n, and a walk over a range never ends.
export const isLineNo = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0
/** A short fingerprint of a file's text: which of several copies of one review a tab has open (handoff.ts findReviewFile). */
export const textTag = (text: string) => {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i)
  return `${text.length.toString(36)}.${(h >>> 0).toString(36)}`
}
const hopPlace = (h: Hop, step: string, track?: string, lines = false) => JSON.stringify([
  track ?? '', step, 'place', h.ref, h.path, h.symbol, textTag(JSON.stringify([h.snippet, h.note])),
  ...(lines ? [h.line, h.endLine] : [])
])
export const hopStopKey = (h: Hop, step: string, track?: string) =>
  h.id ? JSON.stringify([track ?? '', step, 'hop', h.id]) : undefined
/** Until a hop has an id, its unique contents let an in-flight question follow a line move. */
export function hopOrigin(h: Hop, hops: Hop[], step: string, track?: string): string | undefined {
  const place = hopPlace(h, step, track)
  const peers = hops.filter((x) => hopPlace(x, step, track) === place)
  if (peers.length === 1) return place
  const exact = hopPlace(h, step, track, true)
  if (peers.filter((x) => hopPlace(x, step, track, true) === exact).length === 1) {
    // A coordinate is trustworthy only while the set of indistinguishable places is unchanged.
    return JSON.stringify([exact, peers.map((x) => [x.line, x.endLine]).sort((a, b) => a[0]! - b[0]! || (a[1] ?? 0) - (b[1] ?? 0))])
  }
}
/** Where a finding may be: a positive line, on a line the diff shows in one of its files (`shown`: path → the lines
 *  shown, undefined when they cannot be checked), or for one found outside the change (`outside`) anywhere inside
 *  the repository; with `endLine`, the range ends on such a line too, not before `line`. The one rule: the parser, review_create and the imports that pick a location by it. */
export const isPlace = (shown: ReadonlyMap<string, ReadonlySet<number> | undefined>, path: unknown, line: unknown, outside: boolean, endLine?: unknown): boolean => {
  const at = (n: unknown) => isLineNo(n) && typeof path === 'string' && (outside ? isRepoPath(path) : shown.has(path) && (shown.get(path)?.has(n) ?? true))
  return at(line) && (endLine === undefined || (at(endLine) && (endLine as number) >= (line as number)))
}
/** A basis citation's repository path and optional range end. */
export const placeRef = (ref: unknown): { path: string; line: number; endLine?: number } | undefined => {
  const [, path, first, last] = (typeof ref === 'string' && /^(.+):(\d+)(?:-(\d+))?$/.exec(ref)) || []
  const line = Number(first)
  const endLine = last === undefined ? undefined : Number(last)
  return isRepoPath(path) && !path.includes('://') && isLineNo(line) && (endLine === undefined || (isLineNo(endLine) && endLine >= line))
    ? { path, line, ...(endLine === undefined ? {} : { endLine }) }
    : undefined
}
/** `want`, or with the first free suffix (-2, -3 …) when it is used. */
export const freeId = (want: string, used: (id: string) => boolean): string => {
  let id = want
  for (let n = 2; used(id); n++) id = `${want}-${n}`
  return id
}
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)

/** A review id as a file may hold it: an older one may start with `-` or `_`, which review_create refuses for a new one. */
export const REVIEW_ID_RE = /^[A-Za-z0-9_-]{1,80}$/
export function welcomeWorkspace(text: string): string | undefined {
  try {
    const value: unknown = JSON.parse(text)
    if (isObj(value) && value.verdict === 'get-started' && typeof value.workspacePath === 'string') return value.workspacePath
  } catch {
    return undefined
  }
}

/** The open-PR form can also carry the PR choices and the workspace they belong to. */
export function isPrForm(text: string): boolean {
  try {
    const o: unknown = JSON.parse(text)
    return isObj(o) && o.verdict === 'open-pull-request' && (Object.keys(o).length === 1 ||
      (Object.keys(o).length === 3 && typeof o.which === 'string' && typeof o.workspacePath === 'string'))
  } catch {
    return false
  }
}

/** What a file says it is when it opens a commit of the line history in a tab (src/history-tab.ts). */
export const COMMIT_TAB = 'line-history'
export function isCommitTab(text: string): boolean {
  try {
    const o: unknown = JSON.parse(text)
    return isObj(o) && o.verdict === COMMIT_TAB && isObj(o.row) // a review's own `verdict` is free text
  } catch {
    return false
  }
}
/** A file of Verdict's own with the extension of a review: whoever looks for reviews passes it over. */
export const notReview = (text: string): boolean => isPrForm(text) || !!welcomeWorkspace(text) || isCommitTab(text)

/** Parses v1 (no `version`), v2, v3 or v4 text into a v4 review. A v1 file loads as status `open` with no decisions. */
export function parseReview(text: string): ParseResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { ok: false, errors: [`Not valid JSON: ${(error as Error).message}`], text }
  }
  const errors: string[] = []
  const repaired: string[] = []
  const err = (msg: string) => {
    if (errors.length < MAX_ERRORS) errors.push(msg)
  }
  const str = (o: Obj, key: string, at: string, optional = false): string | undefined => {
    const v = o[key]
    if (v === undefined && optional) return undefined
    if (typeof v !== 'string' || (!optional && v.trim() === '')) {
      err(`${at}.${key}: expected ${optional ? 'a string' : 'a non-empty string'}`)
      return undefined
    }
    return v
  }
  const parseHunks = (raw: unknown, at: string, seen?: Set<number>): Hunk[] => {
    const hunks: Hunk[] = []
    if (!Array.isArray(raw)) {
      err(`${at}: expected an array`)
      return hunks
    }
    raw.forEach((h, hi) => {
      const hat = `${at}[${hi}]`
      if (!isObj(h)) return err(`${hat}: expected an object`)
      const header = str(h, 'header', hat, true) ?? ''
      if (!Array.isArray(h.lines)) return err(`${hat}.lines: expected an array`)
      const lines: DiffLine[] = []
      h.lines.forEach((l, li) => {
        const lat = `${hat}.lines[${li}]`
        if (!isObj(l)) return err(`${lat}: expected an object`)
        if (!oneOf(LINE_TYPES, l.type)) return err(`${lat}.type: expected "add", "del" or "ctx"`)
        if (typeof l.text !== 'string') return err(`${lat}.text: expected a string`)
        for (const key of ['oldNo', 'newNo'] as const)
          if (l[key] !== undefined && !isLineNo(l[key])) err(`${lat}.${key}: expected a positive integer`)
        if (l.type !== 'del' && !isLineNo(l.newNo)) err(`${lat}.newNo: required for "${l.type}" lines`)
        if (l.type !== 'add' && !isLineNo(l.oldNo)) err(`${lat}.oldNo: required for "${l.type}" lines`)
        const line: DiffLine = { type: l.type as LineType, text: l.text }
        if (isLineNo(l.oldNo) && l.type !== 'add') line.oldNo = l.oldNo
        if (isLineNo(l.newNo) && l.type !== 'del') {
          line.newNo = l.newNo
          seen?.add(l.newNo)
        }
        lines.push(line)
      })
      hunks.push({ header, lines })
    })
    return hunks
  }

  if (!isObj(data)) return { ok: false, errors: ['The document must be a JSON object.'], text }
  const version = data.version ?? 1
  if (typeof version === 'number' && version > FORMAT_VERSION)
    err(`$.version: this file was written by a newer Verdict (format ${version}); this one reads up to ${FORMAT_VERSION}. Update the plugin, then restart the agent session (or reconnect its ${MCP_NAME} MCP server) to load the current tools.`)
  else if (![1, 2, 3, FORMAT_VERSION].includes(version as number)) err(`$.version: expected 1 to ${FORMAT_VERSION}, got ${JSON.stringify(version)}`)
  const title = str(data, 'title', '$')
  const summary = str(data, 'summary', '$', true) ?? ''
  const status = data.status ?? 'open'
  if (!oneOf(STATUSES, status)) err(`$.status: expected one of ${STATUSES.join(', ')}`)

  let repo: Repo | undefined
  if (data.repo !== undefined) {
    if (!isObj(data.repo)) err('$.repo: expected an object')
    else {
      const base = str(data.repo, 'base', '$.repo')
      const head = str(data.repo, 'head', '$.repo')
      const workspacePath = str(data.repo, 'workspacePath', '$.repo', true)
      const o = data.repo
      const sha = (k: 'headSha' | 'readAt' | 'mergeBase') => (typeof o[k] === 'string' && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(o[k]) ? { [k]: o[k] } : {})
      if (base && head) repo = { ...(workspacePath ? { workspacePath } : {}), base, head, ...sha('headSha'), ...sha('readAt'), ...sha('mergeBase') }
    }
  }

  const files: ReviewFile[] = []
  // path → new-side line numbers shown; undefined for a refs-only file (lines can't be checked yet).
  const newLines = new Map<string, Set<number> | undefined>()
  if (!Array.isArray(data.files) || data.files.length === 0) err('$.files: expected a non-empty array')
  else
    data.files.forEach((f, fi) => {
      const at = `files[${fi}]`
      if (!isObj(f)) return err(`${at}: expected an object`)
      const path = str(f, 'path', at)
      if (path && newLines.has(path)) err(`${at}.path: "${path}" is listed twice`)
      let fstatus: FileStatus | undefined
      if (f.status !== undefined) {
        if (!oneOf(FILE_STATUSES, f.status)) err(`${at}.status: expected one of ${FILE_STATUSES.join(', ')}`)
        else fstatus = f.status
      }
      let content: ReviewFile['content']
      if (f.content !== undefined) {
        if (!isObj(f.content) || Object.entries(f.content).some(([k, v]) => !oneOf(REFS, k) || typeof v !== 'string'))
          err(`${at}.content: expected { base?: string, head?: string }`)
        else content = f.content as ReviewFile['content']
      }
      const extra: Pick<ReviewFile, 'note' | 'previousPath'> = {}
      if (f.note !== undefined) {
        if (!oneOf(FILE_NOTES, f.note)) err(`${at}.note: expected one of ${FILE_NOTES.join(', ')}`)
        else extra.note = f.note
      }
      if (f.previousPath !== undefined) {
        if (!isRepoPath(f.previousPath)) err(`${at}.previousPath: expected a repository path`)
        else extra.previousPath = f.previousPath
      }
      if (f.hunks === undefined) {
        if (!repo) err(`${at}.hunks: required when the review has no repo to read the diff from`)
        if (path) {
          newLines.set(path, undefined)
          files.push({ path, ...(fstatus ? { status: fstatus } : {}), ...(content ? { content } : {}), ...extra })
        }
        return
      }
      const seen = new Set<number>()
      const hunks = parseHunks(f.hunks, `${at}.hunks`, seen)
      if (path) {
        // A deleted file has no new side: its findings point at the old lines it shows.
        const deleted = fileStatus({ status: fstatus, hunks }) === 'deleted'
        newLines.set(path, deleted ? new Set(hunks.flatMap((x) => x.lines.map((l) => l.oldNo ?? 0)).filter(Boolean)) : seen)
        files.push({ path, ...(fstatus ? { status: fstatus } : {}), hunks, ...(content ? { content } : {}), ...extra })
      }
    })

  const findings: Finding[] = []
  const ids = new Set<string>()
  if (!Array.isArray(data.findings)) err('$.findings: expected an array')
  else
    data.findings.forEach((f, i) => {
      const at = `findings[${i}]`
      if (!isObj(f)) return err(`${at}: expected an object`)
      const id = str(f, 'id', at)
      if (id && ids.has(id)) err(`${at}.id: "${id}" is used twice`)
      if (id) ids.add(id)
      const file = str(f, 'file', at)
      // Found outside the change: its place need not be in the diff, only inside the repository.
      const outside = f.kind === 'pre-existing'
      const lines = file === undefined || outside ? undefined : newLines.get(file)
      const line = f.line
      // isPlace, said part by part.
      if (file !== undefined) {
        if (!outside && !newLines.has(file)) err(`${at}.file: "${file}" is not one of files[].path`)
        if (outside && !isRepoPath(file)) err(`${at}.file: expected a path inside the repository`)
      }
      if (!isLineNo(line)) err(`${at}.line: expected a positive integer`)
      else if (lines && !lines.has(line)) err(`${at}.line: ${line} is not a new-side line shown in ${file}`)
      const endLine = f.endLine
      if (endLine !== undefined) {
        if (!isLineNo(endLine) || (isLineNo(line) && endLine < line)) err(`${at}.endLine: expected an integer >= line`)
        else if (lines && !lines.has(endLine)) err(`${at}.endLine: ${endLine} is not a new-side line shown in ${file}`)
      }
      if (typeof f.severity !== 'string' || !f.severity.trim() || f.severity.length > 40) err(`${at}.severity: expected a level id (a short word, such as one of the review's scale)`)
      const ftitle = str(f, 'title', at)
      const shortTitle = str(f, 'shortTitle', at, true)
      const groupId = str(f, 'groupId', at, true)
      const message = str(f, 'message', at)
      const suggestion = str(f, 'suggestion', at, true)
      const commentDraft = str(f, 'commentDraft', at, true)
      const decision = f.decision === undefined ? undefined : parseDecision(f.decision, `${at}.decision`, err)
      const thread = parseThread(f.thread, `${at}.thread`, err)
      let fix: Fix | undefined
      if (f.fix !== undefined) {
        if (!isObj(f.fix)) err(`${at}.fix: expected an object`)
        else {
          const commit = str(f.fix, 'commit', `${at}.fix`, true)
          const fbase = str(f.fix, 'base', `${at}.fix`, true)
          const hunks = parseHunks(f.fix.hunks, `${at}.fix.hunks`)
          const fat = str(f.fix, 'at', `${at}.fix`, true)
          const verdict = f.fix.verdict
          const noChange = str(f.fix, 'noChange', `${at}.fix`, true)
          const read = str(f.fix, 'read', `${at}.fix`, true)
          const fpath = str(f.fix, 'path', `${at}.fix`, true)
          if (fpath !== undefined && !isRepoPath(fpath)) err(`${at}.fix.path: expected a path inside the repository`)
          if (verdict !== undefined && verdict !== 'ok' && verdict !== 'reopened') err(`${at}.fix.verdict: expected "ok" or "reopened"`)
          // A noChange answer changed no code: outside git it has no commit to name.
          if (!commit && !fbase && !(noChange && !hunks.length)) err(`${at}.fix: expected a commit, or the base of an uncommitted fix`)
          else {
            const notes = f.fix.notes === undefined ? undefined : parseFixNotes(f.fix.notes, hunks.length, `${at}.fix.notes`, err)
            fix = { ...(commit ? { commit } : fbase ? { base: fbase } : {}), hunks, ...(fat ? { at: fat } : {}), ...(verdict === 'ok' || verdict === 'reopened' ? { verdict, ...(typeof f.fix.judgedAt === 'string' ? { judgedAt: f.fix.judgedAt } : {}) } : {}), ...(notes ? { notes } : {}), ...(noChange && !hunks.length ? { noChange } : {}), ...(typeof f.fix.choice === 'string' ? { choice: f.fix.choice } : {}), ...(read ? { read } : {}), ...(fpath && isRepoPath(fpath) ? { path: fpath } : {}) }
          }
        }
      }
      const explain = f.explain === undefined ? undefined : parseExplain(f.explain, `${at}.explain`, err, (m) => repaired.push(m), (path) => newLines.has(path))
      const undoneAt = str(f, 'undoneAt', at, true)
      const undid = Array.isArray(f.undid) ? f.undid.filter((x): x is string => typeof x === 'string') : []
      const v4 = parseV4(f, at, err)
      if (id && file && isLineNo(line) && ftitle && message !== undefined)
        findings.push({
          id,
          file,
          line,
          ...(isLineNo(endLine) ? { endLine } : {}),
          severity: f.severity as Severity,
          title: ftitle,
          ...(shortTitle?.trim() ? { shortTitle } : {}),
          ...(groupId?.trim() ? { groupId: groupId.trim() } : {}),
          message,
          ...(suggestion ? { suggestion } : {}),
          ...(commentDraft?.trim() ? { commentDraft } : {}),
          ...(decision ? { decision } : {}),
          ...(undoneAt ? { undoneAt } : {}),
          ...(undid.length ? { undid } : {}),
          thread,
          ...v4,
          ...(fix ? { fix } : {}),
          ...(explain ? { explain } : {})
        })
    })

  const notes: Note[] = []
  if (data.notes !== undefined && !Array.isArray(data.notes)) err('$.notes: expected an array')
  else
    ((data.notes as unknown[] | undefined) ?? []).forEach((n, i) => {
      const at = `notes[${i}]`
      if (!isObj(n)) return err(`${at}: expected an object`)
      const id = str(n, 'id', at)
      const file = str(n, 'file', at)
      const ntext = str(n, 'text', at)
      const nat = str(n, 'at', at)
      if (!isLineNo(n.line)) err(`${at}.line: expected a positive integer`)
      if (n.exportToPr !== undefined && typeof n.exportToPr !== 'boolean') err(`${at}.exportToPr: expected a boolean`)
      if (id && file && ntext && nat && isLineNo(n.line))
        notes.push({ id, file, line: n.line, text: ntext, at: nat, ...(n.exportToPr === true ? { exportToPr: true } : {}), ...unconfirmedOf(n) })
    })

  const selectionExplanations = new Map<string, SelectionExplanation>()
  if (data.selectionExplanations !== undefined && !Array.isArray(data.selectionExplanations)) err('$.selectionExplanations: expected an array')
  else for (const entry of data.selectionExplanations ?? []) {
    if (!isObj(entry)) { err('$.selectionExplanations: expected an object'); continue }
    const { id, path, side, line, endLine, col, endCol, head, baseRevision, code, summary, text, question, unread, steps, diffTag } = entry
    if (typeof id !== 'string' || !id || selectionExplanations.has(id) || !isTreePath(path) || (side !== 'old' && side !== 'new') ||
      !isLineNo(line) || !isLineNo(endLine) || !isLineNo(col) || !isLineNo(endCol) || endLine < line || (line === endLine && endCol <= col) ||
      typeof head !== 'string' || typeof code !== 'string' || typeof summary !== 'string' || !summary || typeof text !== 'string' || !text) {
      err('$.selectionExplanations: invalid entry')
      continue
    }
    const agentId = answerAgentId(entry.agentId)
    const limitNotice = savedLimitNotice(entry.limitNotice)
    const parsedSteps = steps === undefined ? undefined : parseExplain({ steps }, '$.selectionExplanations', err)?.steps
    selectionExplanations.set(id, { id, path, side, line, endLine, col, endCol, head, ...(typeof baseRevision === 'string' && baseRevision ? { baseRevision } : {}), code, summary, text, ...(agentId ? { agentId } : {}), ...(limitNotice ? { limitNotice } : {}), ...(typeof question === 'string' && question ? { question, ...(unread === true ? { unread } : {}), ...(parsedSteps?.length ? { steps: parsedSteps } : {}), ...(typeof diffTag === 'string' ? { diffTag } : {}) } : {}) })
  }

  const opt = (o: Obj, k: string) => (typeof o[k] === 'string' && (o[k] as string).trim() ? { [k]: o[k] as string } : {})
  let createdBy: CreatedBy | undefined
  if (data.createdBy !== undefined) {
    if (!isObj(data.createdBy)) err('$.createdBy: expected { agent?, sessionId? }')
    else createdBy = { ...opt(data.createdBy, 'agent'), ...opt(data.createdBy, 'sessionId') }
  }
  let scale: Level[] | undefined
  if (data.scale !== undefined) {
    if (!Array.isArray(data.scale) || !data.scale.length) err('$.scale: expected a non-empty array of { id, label, rank, tone, batch? }')
    else {
      scale = []
      data.scale.forEach((l, i) => {
        const lat = `$.scale[${i}]`
        if (!isObj(l)) return err(`${lat}: expected an object`)
        if (typeof l.id !== 'string' || !l.id.trim() || l.id.length > 40) return err(`${lat}.id: expected a short word`)
        if (scale!.some((x) => x.id === l.id)) return err(`${lat}.id: "${l.id}" is declared twice`)
        if (typeof l.rank !== 'number' || !Number.isFinite(l.rank)) return err(`${lat}.rank: expected a number (lower = more important)`)
        if (!oneOf(TONES, l.tone)) return err(`${lat}.tone: expected one of ${TONES.join(', ')}`)
        if (l.batch !== undefined && typeof l.batch !== 'boolean') return err(`${lat}.batch: expected a boolean`)
        const label = typeof l.label === 'string' && l.label.trim() ? l.label.slice(0, 40) : l.id
        scale!.push({ id: l.id, label, rank: l.rank, tone: l.tone, ...(l.batch ? { batch: true } : {}) })
      })
    }
  }
  const ledgerFrom = isObj(data.ledgerFrom) && typeof data.ledgerFrom.name === 'string' && data.ledgerFrom.name && !data.ledgerFrom.name.includes('/') && isObj(data.ledgerFrom.marks)
    ? { name: data.ledgerFrom.name, marks: Object.fromEntries(Object.entries(data.ledgerFrom.marks).flatMap(([id, marks]) => Array.isArray(marks) ? [[id, marks.filter((mark): mark is string => typeof mark === 'string')]] : [])) }
    : undefined
  const leftOut = (Array.isArray(data.leftOut) ? data.leftOut.slice(0, 500) : []).flatMap((x): LeftOut[] =>
    isObj(x) && isRepoPath(x.file) && isLineNo(x.line) && label(x.title, 300) && label(x.from, 300) ? [{ title: label(x.title, 300), file: label(x.file, 1000), line: x.line, from: label(x.from, 300) }] : [])
  const rid = typeof data.id === 'string' && REVIEW_ID_RE.test(data.id) ? data.id : undefined
  if (data.id !== undefined && !rid) err('$.id: letters, digits, "-" and "_" only (max 80)')
  const previous = typeof data.previous === 'string' && data.previous.trim() && !/[\\/\0]/.test(data.previous) ? data.previous : undefined
  if (data.previous !== undefined && !previous) err('$.previous: a review id or file name')
  let agentUsage: Review['agentUsage']
  if (data.agentUsage !== undefined) {
    if (!isObj(data.agentUsage)) err('$.agentUsage: expected { review?, fix? }')
    else
      for (const k of ['review', 'fix'] as const) {
        if (data.agentUsage[k] === undefined) continue
        const u = agentUsageOf(data.agentUsage[k])
        if (typeof u === 'string') err(`$.agentUsage.${k}: ${u}`)
        else agentUsage = { ...agentUsage, [k]: u }
      }
  }
  let checks: AgentChecks | undefined
  if (data.checks !== undefined) {
    const c = data.checks
    const items = isObj(c) && typeof c.at === 'string' ? checksOf(c.items) : 'expected { at, items }'
    if (typeof items === 'string') err(`$.checks: ${items}`)
    else checks = { at: (c as Obj).at as string, items, ...(typeof (c as Obj).commit === 'string' ? { commit: (c as Obj).commit as string } : {}), ...((c as Obj).earlier === true ? { earlier: true } : {}) }
  }
  let github: GithubSource | undefined
  if (data.github !== undefined) {
    const g = data.github
    const ok = isObj(g) && typeof g.url === 'string' && /^https:\/\/github\.com\//.test(g.url) && isRepoSlug(g.owner, g.repo) && Number.isInteger(g.number) && (g.number as number) > 0 && typeof g.headSha === 'string' && /^[0-9a-f]{40}$/.test(g.headSha) && typeof g.baseSha === 'string' && /^[0-9a-f]{40}$/.test(g.baseSha)
    if (!ok) err('$.github: expected { url: https://github.com/…, owner, repo, number, headSha, baseSha, mergeBase?, baseRef?, filesCapped? }')
    else github = { url: g.url as string, owner: g.owner as string, repo: g.repo as string, number: g.number as number, headSha: g.headSha as string, baseSha: g.baseSha as string, ...(typeof g.headOwner === 'string' && isRepoSlug(g.headOwner, 'repo') ? { headOwner: g.headOwner } : {}), ...(typeof g.mergeBase === 'string' && /^[0-9a-f]{40}$/.test(g.mergeBase) ? { mergeBase: g.mergeBase } : {}), ...(typeof g.baseRef === 'string' ? { baseRef: g.baseRef } : {}), ...(Number.isInteger(g.filesCapped) ? { filesCapped: g.filesCapped as number } : {}) }
  }
  const skills = data.skills === undefined ? undefined : parseSkillList(data.skills)
  if (typeof skills === 'string') err(`$.skills: ${skills}`)
  const skillRun = data.skillRun === undefined ? undefined : parseSkillRun(data.skillRun)
  if (typeof skillRun === 'string') err(`$.skillRun: ${skillRun}`)
  let handoff: Handoff | undefined
  if (data.handoff !== undefined) {
    const o = data.handoff
    if (!isObj(o) || !['live', 'resume', 'launch'].includes(o.path as string) || ['at', 'agent', 'terminalId', 'workspace', 'key'].some((k) => typeof o[k] !== 'string'))
      err('$.handoff: expected { at, path: live|resume|launch, agent, sessionId?, terminalId, workspace, key }')
    else handoff = { at: o.at as string, path: o.path as Handoff['path'], agent: o.agent as string, ...opt(o, 'sessionId'), terminalId: o.terminalId as string, workspace: o.workspace as string, key: o.key as string, ...opt(o, 'send'), ...(o.queued === true ? { queued: true } : {}) }
  }
  const d = data.delivering
  const delivering = isObj(d) && typeof d.key === 'string' && typeof d.gen === 'string' ? { key: d.key, gen: d.gen, ...opt(d, 'send') } : undefined
  const sends = Array.isArray(data.sends) ? data.sends.filter((x): x is string => typeof x === 'string').slice(-SENDS) : []

  const head: Pick<Review, 'whatItDoes' | 'verdict' | 'notChecked'> = {}
  for (const k of ['whatItDoes', 'verdict', 'notChecked'] as const) {
    const v = str(data, k, '$', true)
    if (v?.trim()) head[k] = v
  }

  if (errors.length > 0 || !title) return { ok: false, errors, text }
  // Live steps that an older build appended to the chain move into their answer track.
  findings.forEach((f, i) => {
    const lifted = liftLiveSteps(f)
    if (lifted !== f) (findings[i] = lifted), repaired.push(`findings "${f.id}": appended live steps moved into answer tracks`)
  })
  // Notes and questions are one kind of entry now: a note on a finding's lines becomes a comment in its
  // thread (left for the agent, not handed over). A note on lines without a finding stays a note.
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i]
    const f = findings.find((x) => x.file === n.file && n.line >= x.line && n.line <= (x.endLine ?? x.line))
    if (!f) continue
    if (!f.thread.some((e) => e.id === n.id)) f.thread.push({ id: n.id, from: 'human', text: n.text, at: n.at, handoff: false })
    f.thread.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    notes.splice(i, 1)
    repaired.push(`notes[${i}] moved into findings "${f.id}" thread as a comment`)
  }
  return {
    ok: true,
    review: { version: FORMAT_VERSION, title, summary, ...head, status: status as ReviewStatus, ...(repo ? { repo } : {}), files, findings, notes, ...(selectionExplanations.size ? { selectionExplanations: uniqueSelectionMarks([...selectionExplanations.values()]) } : {}), ...(createdBy && Object.keys(createdBy).length ? { createdBy } : {}), ...(handoff ? { handoff } : {}), ...(delivering ? { delivering } : {}), ...(sends.length ? { sends } : {}), ...(rid ? { id: rid } : {}), ...(ledgerFrom ? { ledgerFrom } : {}), ...(typeof data.branch === 'string' && data.branch.trim() ? { branch: data.branch } : {}), ...(previous ? { previous } : {}), ...(leftOut.length ? { leftOut } : {}), ...(scale ? { scale } : {}), ...(agentUsage ? { agentUsage } : {}), ...(checks ? { checks } : {}), ...(github ? { github } : {}), ...(skills && typeof skills !== 'string' ? { skills } : {}), ...(skillRun && typeof skillRun !== 'string' ? { skillRun } : {}) },
    ...(repaired.length ? { repaired } : {})
  }
}

/** The v4 fields of a finding, all optional (older files have none). */
function parseV4(f: Obj, at: string, err: (m: string) => void): Partial<Finding> {
  const out: Partial<Finding> = {}
  const s = (k: 'background' | 'consequence' | 'quote') => {
    if (f[k] === undefined) return
    if (typeof f[k] !== 'string') return err(`${at}.${k}: expected a string`)
    if ((f[k] as string).trim()) out[k] = f[k] as string
  }
  Object.assign(out, unconfirmedOf(f))
  s('background')
  s('consequence')
  s('quote')
  if (f.skill !== undefined) typeof f.skill === 'string' && f.skill.trim() && f.skill.length <= 120 ? (out.skill = f.skill) : err(`${at}.skill: expected a skill name`)
  if (f.kind !== undefined) oneOf(FINDING_KINDS, f.kind) ? (out.kind = f.kind) : err(`${at}.kind: expected one of ${FINDING_KINDS.join(', ')}`)
  if (f.reach !== undefined) oneOf(REACHES, f.reach) ? (out.reach = f.reach) : err(`${at}.reach: expected one of ${REACHES.join(', ')}`)
  if (f.confidence !== undefined) oneOf(CONFIDENCES, f.confidence) ? (out.confidence = f.confidence) : err(`${at}.confidence: expected one of ${CONFIDENCES.join(', ')}`)
  if (f.basis !== undefined) {
    const b = f.basis
    if (!isObj(b) || !oneOf(BASIS_KINDS, b.kind) || typeof b.quote !== 'string' || !b.quote.trim() || (b.ref !== undefined && typeof b.ref !== 'string'))
      err(`${at}.basis: expected { kind: ${BASIS_KINDS.join('|')}, quote, ref? }`)
    else out.basis = { kind: b.kind, quote: b.quote, ...(typeof b.ref === 'string' && b.ref.trim() ? { ref: b.ref } : {}), ...(/^[a-f0-9]{7,40}$/i.test(typeof b.sha === 'string' ? b.sha : '') ? { sha: b.sha as string } : {}), ...(b.file === false || (b.file === true && isRepoPath(b.ref)) ? { file: b.file } : {}) }
  }
  const strings = (k: 'options' | 'agreedBy') => {
    if (f[k] === undefined) return
    const v = f[k]
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x.trim())) return err(`${at}.${k}: expected an array of non-empty strings`)
    // One option is no choice: the card would show it in place of accept and dismiss.
    if (v.length >= (k === 'options' ? 2 : 1)) out[k] = v as string[]
  }
  strings('options')
  strings('agreedBy')
  if (f.edits !== undefined) {
    if (!Array.isArray(f.edits)) err(`${at}.edits: expected an array`)
    else
      out.edits = f.edits.flatMap((e, i) => {
        if (!isObj(e) || !isRepoPath(e.path) || !isLineNo(e.line) || typeof e.before !== 'string' || typeof e.after !== 'string')
          return err(`${at}.edits[${i}]: expected { path, line, before, after }`), []
        return [{ path: e.path, line: e.line, before: e.before, after: e.after, ...unconfirmedOf(e) }]
      })
  }
  if (f.revisit !== undefined) {
    const r = f.revisit
    if (!isObj(r) || (r.state !== 'dismissed' && r.state !== 'chosen') || typeof r.commit !== 'string' || typeof r.at !== 'string') err(`${at}.revisit: expected { state: dismissed|chosen, commit, at, reason?, text?, choice? }`)
    else
      out.revisit = {
        state: r.state,
        ...(oneOf(DISMISS_REASONS, r.reason) ? { reason: r.reason } : {}),
        ...(typeof r.text === 'string' && r.text ? { text: r.text } : {}),
        ...(typeof r.choice === 'string' && r.choice ? { choice: r.choice } : {}),
        commit: r.commit,
        at: r.at,
        ...(typeof r.similar === 'string' && r.similar ? { similar: r.similar } : {})
      }
  }
  return out
}

function parseFixNotes(raw: unknown, hunks: number, at: string, err: (m: string) => void): (FixNote | null)[] | undefined {
  if (!Array.isArray(raw) || raw.length !== hunks) return err(`${at}: expected one entry per hunk (${hunks})`), undefined
  return raw.map((n, i) => {
    if (n === null) return null
    if (!isObj(n) || (n.findingId !== undefined && typeof n.findingId !== 'string') || (n.reason !== undefined && typeof n.reason !== 'string')) return err(`${at}[${i}]: expected { findingId?, reason? } or null`), null
    const note: FixNote = { ...(typeof n.findingId === 'string' && n.findingId ? { findingId: n.findingId } : {}), ...(typeof n.reason === 'string' && n.reason.trim() ? { reason: n.reason } : {}) }
    return note.findingId || note.reason ? note : null
  })
}

function parseDecision(raw: unknown, at: string, err: (m: string) => void): Decision | undefined {
  if (!isObj(raw)) return err(`${at}: expected an object`), undefined
  if (raw.state !== 'accepted' && raw.state !== 'dismissed') return err(`${at}.state: expected "accepted" or "dismissed"`), undefined
  if (typeof raw.at !== 'string') return err(`${at}.at: expected a string`), undefined
  if (raw.reason !== undefined && !oneOf(DISMISS_REASONS, raw.reason))
    return err(`${at}.reason: expected one of ${DISMISS_REASONS.join(', ')}`), undefined
  if (raw.text !== undefined && typeof raw.text !== 'string') return err(`${at}.text: expected a string`), undefined
  return {
    state: raw.state,
    ...(raw.reason ? { reason: raw.reason as DismissReason } : {}),
    ...(typeof raw.text === 'string' && raw.text ? { text: raw.text } : {}),
    ...(typeof raw.choice === 'string' && raw.choice ? { choice: raw.choice } : {}),
    at: raw.at,
    ...(raw.submitted === true ? { submitted: true } : {}),
    ...(typeof raw.sentAt === 'string' ? { sentAt: raw.sentAt } : {})
  }
}

function parseThread(raw: unknown, at: string, err: (m: string) => void): ThreadEntry[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) return err(`${at}: expected an array`), []
  const out: ThreadEntry[] = []
  raw.forEach((e, i) => {
    const eat = `${at}[${i}]`
    if (!isObj(e)) return err(`${eat}: expected an object`)
    if (e.from !== 'human' && e.from !== 'agent') return err(`${eat}.from: expected "human" or "agent"`)
    if (typeof e.text !== 'string' || !e.text.trim()) return err(`${eat}.text: expected a non-empty string`)
    if (typeof e.at !== 'string') return err(`${eat}.at: expected a string`)
    // Hand-written entries may lack an id; derive a stable one so merges by id still work.
    const id = typeof e.id === 'string' && e.id ? e.id : `${e.from}-${e.at}-${i}`
    if (e.handoff !== undefined && typeof e.handoff !== 'boolean') return err(`${eat}.handoff: expected a boolean`)
    if (e.requestId !== undefined && typeof e.requestId !== 'string') return err(`${eat}.requestId: expected a string`)
    const agentId = e.from === 'agent' ? answerAgentId(e.agentId) : undefined
    out.push({ id, ...(agentId ? { agentId } : {}), ...(typeof e.requestId === 'string' ? { requestId: e.requestId } : {}), from: e.from, text: e.text, at: e.at, ...(typeof e.handoff === 'boolean' ? { handoff: e.handoff } : {}), ...(e.citationsStale === true ? { citationsStale: true } : {}) })
  })
  return out
}

/** `fix` hears each repair made while reading (duplicate ids), so the caller can write the fixed document back. `shown`: a file the
 *  review has, whose name may start with a `\`. */
export function parseExplain(raw: unknown, at: string, err: (m: string) => void, fix: (m: string) => void = () => {}, shown: (path: string) => boolean = () => false): Explain | undefined {
  if (!isObj(raw)) return err(`${at}: expected { steps, requests }`), undefined
  const list = (key: string) => (raw[key] === undefined ? [] : Array.isArray(raw[key]) ? (raw[key] as unknown[]) : (err(`${at}.${key}: expected an array`), []))
  const place = (o: Obj, pat: string): CodePlace | undefined => {
    const bad = (m: string) => (err(`${pat}${m}`), undefined)
    if (!isRepoPath(o.path) && !(isTreePath(o.path) && shown(o.path))) return bad('.path: expected a path inside the repository')
    if (!oneOf(REFS, o.ref)) return bad('.ref: expected "base" or "head"')
    if (!isLineNo(o.line)) return bad('.line: expected a positive integer')
    if (o.endLine !== undefined && (!isLineNo(o.endLine) || o.endLine < o.line)) return bad('.endLine: expected an integer >= line')
    if (typeof o.note !== 'string' || !o.note.trim()) return bad('.note: expected a non-empty string')
    if (o.snippet !== undefined && typeof o.snippet !== 'string') return bad('.snippet: expected a string')
    return { path: o.path, ref: o.ref, line: o.line, ...(isLineNo(o.endLine) ? { endLine: o.endLine } : {}), note: o.note, ...(typeof o.snippet === 'string' ? { snippet: o.snippet } : {}), ...unconfirmedOf(o) }
  }
  // Hand-written steps and requests may lack an id; derive a stable one so merges by id still work.
  // Steps (the chain's and the answers') share one id space, answers and requests each have their own.
  // A duplicate never blocks opening: a step gets a fresh id (its content kept), a request or an answer
  // is merged into the first one with that id (see below).
  const stepIds = new Set<string>()
  const idOf = (o: Obj, fallback: string, pat: string) => {
    const want = typeof o.id === 'string' && o.id ? o.id : fallback
    const id = freeId(want, (x) => stepIds.has(x))
    if (id !== want) fix(`${pat}.id: "${want}" was used twice; renamed to "${id}"`)
    stepIds.add(id)
    return id
  }
  const plainId = (o: Obj, fallback: string) => (typeof o.id === 'string' && o.id ? o.id : fallback)
  const parseSteps = (raw: unknown[], sat0: string, prefix: string): Step[] => {
  const steps: Step[] = []
  raw.forEach((s, i) => {
    const sat = `${sat0}[${i}]`
    if (!isObj(s)) return err(`${sat}: expected an object`)
    const id = idOf(s, `${prefix}${i + 1}`, sat)
    const live = s.live === true ? { live: true as const } : {}
    if (s.kind === 'claim') {
      if (typeof s.text !== 'string' || !s.text.trim()) return err(`${sat}.text: expected a non-empty string`)
      if (s.suggestion !== undefined && typeof s.suggestion !== 'string') return err(`${sat}.suggestion: expected a string`)
      steps.push({ id, kind: 'claim', text: s.text, ...(typeof s.suggestion === 'string' && s.suggestion ? { suggestion: s.suggestion } : {}), ...live })
    } else if (s.kind === 'code') {
      const p = place(s, sat)
      if (p) steps.push({ id, kind: 'code', ...p, ...live })
    } else if (s.kind === 'trace') {
      if (!Array.isArray(s.hops) || s.hops.length === 0) return err(`${sat}.hops: expected a non-empty array`)
      const hops: Hop[] = []
      s.hops.forEach((h, hi) => {
        const hat = `${sat}.hops[${hi}]`
        if (!isObj(h)) return err(`${hat}: expected an object`)
        if (h.symbol !== undefined && typeof h.symbol !== 'string') return err(`${hat}.symbol: expected a string`)
        const p = place(h, hat)
        if (p) hops.push({ ...p, ...(typeof h.id === 'string' && h.id ? { id: h.id } : {}), ...(typeof h.symbol === 'string' && h.symbol ? { symbol: h.symbol } : {}) })
      })
      if (hops.length === s.hops.length) steps.push({ id, kind: 'trace', hops, ...live })
    } else err(`${sat}.kind: expected "claim", "code" or "trace"`)
  })
  return steps
  }
  const steps = parseSteps(list('steps'), `${at}.steps`, 'step-')
  const answers: Answer[] = []
  list('answers').forEach((a, i) => {
    const aat = `${at}.answers[${i}]`
    if (!isObj(a)) return err(`${aat}: expected an object`)
    const id = plainId(a, `answer-${i + 1}`)
    if (!oneOf(ANSWER_CHOICES, a.choice)) return err(`${aat}.choice: expected one of ${ANSWER_CHOICES.join(', ')}`)
    if (typeof a.at !== 'string') return err(`${aat}.at: expected a string`)
    for (const k of ['requestId', 'question', 'answer', 'stepId'] as const) if (a[k] !== undefined && typeof a[k] !== 'string') return err(`${aat}.${k}: expected a string`)
    if (a.mode !== undefined && a.mode !== 'investigate') return err(`${aat}.mode: expected "investigate"`)
    if (a.verdict !== undefined && !oneOf(VERDICTS, a.verdict)) return err(`${aat}.verdict: expected one of ${VERDICTS.join(', ')}`)
    const evidence = Array.isArray(a.evidence) ? a.evidence.filter((e): e is Obj => isObj(e) && typeof e.text === 'string' && !!e.text.trim()).map((e) => ({ text: e.text as string, ...(typeof e.url === 'string' && /^https?:\/\//.test(e.url) ? { url: e.url } : {}) })) : []
    const asteps = a.steps === undefined ? [] : Array.isArray(a.steps) ? parseSteps(a.steps, `${aat}.steps`, `${id}-step-`) : (err(`${aat}.steps: expected an array`), [])
    const opt = (k: 'requestId' | 'question' | 'answer' | 'stepId') => (typeof a[k] === 'string' && (a[k] as string).trim() ? { [k]: a[k] as string } : {})
    const limitNotice = savedLimitNotice(a.limitNotice)
    const next: Answer = {
      id, ...opt('requestId'), choice: a.choice, ...opt('question'), at: a.at, ...opt('answer'), steps: asteps, ...opt('stepId'),
      ...(answerAgentId(a.agentId) ? { agentId: answerAgentId(a.agentId) } : {}),
      ...(limitNotice ? { limitNotice } : {}),
      ...(a.citationsStale === true ? { citationsStale: true } : {}),
      ...(a.mode === 'investigate' ? { mode: 'investigate' as const } : {}), ...(a.verdict ? { verdict: a.verdict as Verdict } : {}), ...(evidence.length ? { evidence } : {})
    }
    const k = answers.findIndex((x) => x.id === id)
    if (k < 0) return answers.push(next)
    fix(`${aat}.id: "${id}" was used twice; merged into the first`)
    answers[k] = { ...answers[k], ...next, at: answers[k].at, steps: [...answers[k].steps, ...asteps] }
  })
  const requests: ExplainRequest[] = []
  list('requests').forEach((q, i) => {
    const qat = `${at}.requests[${i}]`
    if (!isObj(q)) return err(`${qat}: expected an object`)
    const id = plainId(q, `request-${i + 1}`)
    if (!oneOf(REQUEST_KINDS, q.kind)) return err(`${qat}.kind: expected "more", "trace" or "question"`)
    if (typeof q.at !== 'string') return err(`${qat}.at: expected a string`)
    if (q.text !== undefined && typeof q.text !== 'string') return err(`${qat}.text: expected a string`)
    if (q.answeredAt !== undefined && typeof q.answeredAt !== 'string') return err(`${qat}.answeredAt: expected a string`)
    if (q.answeredLive !== undefined && typeof q.answeredLive !== 'string') return err(`${qat}.answeredLive: expected a string`)
    if (q.stepIds !== undefined && (!Array.isArray(q.stepIds) || q.stepIds.some((id) => typeof id !== 'string'))) return err(`${qat}.stepIds: expected step ids`)
    if (q.walkStop !== undefined && typeof q.walkStop !== 'string') return err(`${qat}.walkStop: expected a stop key`)
    if (q.retryOf !== undefined && typeof q.retryOf !== 'string') return err(`${qat}.retryOf: expected a request id`)
    if (q.agent !== undefined && q.agent !== true) return err(`${qat}.agent: expected true`)
    if (q.error !== undefined && typeof q.error !== 'string') return err(`${qat}.error: expected a string`)
    const agentId = answerAgentId(q.agentId)
    const recipientId = answerAgentId(q.recipientId)
    const next: ExplainRequest = { id, ...(agentId ? { agentId } : {}), ...(recipientId ? { recipientId } : {}), ...(Array.isArray(q.stepIds) ? { stepIds: q.stepIds as string[] } : {}), ...(typeof q.retryOf === 'string' ? { retryOf: q.retryOf } : {}), ...(typeof q.walkStop === 'string' ? { walkStop: q.walkStop } : {}), ...(q.agent === true ? { agent: true } : {}), ...(typeof q.error === 'string' ? { error: q.error } : {}), kind: q.kind, ...(typeof q.text === 'string' && q.text ? { text: q.text } : {}), at: q.at, ...(typeof q.answeredAt === 'string' ? { answeredAt: q.answeredAt } : {}), ...(typeof q.answeredLive === 'string' ? { answeredLive: q.answeredLive } : {}) }
    if (isObj(q.origin)) {
      const { path, line, endLine, ref } = q.origin
      if (isRepoPath(path) && isLineNo(line) && (ref === 'base' || ref === 'head') && (endLine === undefined || (isLineNo(endLine) && endLine >= line))) {
        next.origin = { path, line, ref, ...(typeof endLine === 'number' ? { endLine } : {}) }
      }
    }
    if (q.citationsStale === true) next.citationsStale = true
    const k = requests.findIndex((x) => x.id === id)
    if (k < 0) return requests.push(next)
    // The same request written twice: one copy, with every mark either copy has (answeredLive, answeredAt).
    fix(`${qat}.id: "${id}" was used twice; merged into the first`)
    requests[k] = { ...requests[k], ...next, at: requests[k].at }
  })
  return { steps, requests, ...(answers.length ? { answers } : {}) }
}

/** A review file bigger than this is neither written nor read (mcp/tools.ts). */
export const MAX_REVIEW_BYTES = 8 * 1024 * 1024
/** Indented, for the people and agents who read these files and their diffs, but each diff line on one line: spread over five, the
 *  indents alone took almost half of the 8 MiB cap. JSON text holds no raw newline, so only whole diff lines match. */
// Persist the hop and its question atomically. The pre-save coordinates never reach the file.
function pinQuestionHops(f: Finding): Finding {
  const explain = f.explain
  if (!explain?.requests.some((q) => q.walkOrigin)) return f
  const pinned = new Map<string, string>()
  const keys = (steps: Step[], track?: string) => steps.flatMap((s) => s.kind === 'trace' ? s.hops.map((h) => hopStopKey(h, s.id, track)) : [])
  const saved = new Set([...keys(explain.steps), ...(explain.answers ?? []).flatMap((a) => keys(a.steps, a.id))])
  const pin = (steps: Step[], track?: string) => steps.map((s): Step => s.kind !== 'trace' ? s : {
    ...s,
    hops: s.hops.map((hop) => {
      const origin = hopOrigin(hop, s.hops, s.id, track)
      const request = origin && explain.requests.find((q) => q.walkOrigin === origin && !saved.has(q.walkStop))
      if (!request) return hop
      const next = hop.id ? hop : { ...hop, id: request.id }
      pinned.set(origin, hopStopKey(next, s.id, track)!)
      return next
    })
  })
  const steps = pin(explain.steps)
  const answers = explain.answers?.map((a) => ({ ...a, steps: pin(a.steps, a.id) }))
  const requests = explain.requests.map(({ walkOrigin, ...q }) =>
    walkOrigin && !saved.has(q.walkStop) && pinned.has(walkOrigin) ? { ...q, walkStop: pinned.get(walkOrigin) } : q)
  return { ...f, explain: { ...explain, steps, requests, ...(answers ? { answers } : {}) } }
}

export const serializeReview = (review: Review): string =>
  JSON.stringify(review.findings?.some((f) => f.explain?.requests.some((q) => q.walkOrigin)) ? { ...review, findings: review.findings.map(pinQuestionHops) } : review, null, 2).replace(/\{\n +("type": "(?:add|del|ctx)",\n(?: +"(?:text|oldNo|newNo)": .*\n)+) +\}/g, (_m, line: string) => `{ ${line.trim().replace(/\n +/g, ' ')} }`) + '\n'

// ---------- scale ----------
/** The review's own severity scale: the levels its findings use, their order, colour and grouping.
 *  The reviewing agent declares it (`scale`), so any review skill's levels open as written; without one
 *  it is inferred from the findings' severity words. Pure: shared by the editor, panel, cursor and MCP. */
/** Colours stay in Orca's palette: a level picks one of these, never a colour of its own. */
export type Tone = 'critical' | 'caution' | 'minor' | 'info' | 'neutral'
export const TONES: readonly Tone[] = ['critical', 'caution', 'minor', 'info', 'neutral']
/** One level: `rank` orders importance (lower first), `batch` puts it in 한꺼번에 볼 것 (folded, decided in a batch). */
export type Level = { id: string; label: string; rank: number; tone: Tone; batch?: boolean }

/** The inference table: words review skills use, with a sensible rank and tone. Only used when a review
 *  declares no scale (or a finding uses a level it did not declare). */
const KNOWN: [RegExp, Omit<Level, 'id' | 'label'>][] = [
  [/^(blocking|blocker|critical|important|p0|must|error|severe|high)$/, { rank: 0, tone: 'critical' }],
  [/^(warning|warn|major|p1|should|medium|bug)$/, { rank: 1, tone: 'caution' }],
  [/^(minor|p2|could|low|suggestion|consider)$/, { rank: 2, tone: 'minor' }],
  [/^(nit|nitpick|nits|style|trivial|cosmetic|optional)$/, { rank: 3, tone: 'minor', batch: true }],
  [/^(info|note|fyi|question|p3|pre[_-]?existing|praise)$/, { rank: 4, tone: 'info', batch: true }]
]
const known = (id: string) => KNOWN.find(([re]) => re.test(id.trim().toLowerCase()))?.[1]

/** A level for a word nobody declared: the table's, else neutral, ranked after the known ones in order of first use. */
export function inferLevel(id: string, order = 0): Level {
  const k = known(id)
  return k ? { id, label: id, ...k } : { id, label: id, rank: 10 + order, tone: 'neutral' }
}

/** The scale in rank order: the declared levels, plus an inferred one for any severity they lack. */
export function scaleOf(r: { scale?: Level[]; findings: { severity: string }[] }): Level[] {
  const levels = [...(r.scale ?? [])]
  const unknown: string[] = []
  for (const f of r.findings) if (!levels.some((l) => l.id === f.severity) && !unknown.includes(f.severity)) unknown.push(f.severity)
  levels.push(...unknown.map((id, i) => inferLevel(id, i)))
  return levels.sort((a, b) => a.rank - b.rank)
}

const cache = new WeakMap<object, Map<string, Level>>()
/** A finding's level (cached per review object: reviews are immutable values here). */
export function levelOf(r: { scale?: Level[]; findings: { severity: string }[] }, severity: string): Level {
  let m = cache.get(r)
  if (!m) cache.set(r, (m = new Map(scaleOf(r).map((l) => [l.id, l]))))
  return m.get(severity) ?? inferLevel(severity)
}

/** The levels a person must clear first (critical tone): what the header counts as "남음". */
export const mustLevels = (r: { scale?: Level[]; findings: { severity: string }[] }) => scaleOf(r).filter((l) => l.tone === 'critical')

/** The project's checks shown in the review header: what the fix agent ran (review_attach_fix `checks`)
 *  and, for a PR, GitHub's checks on its head (`gh pr checks`, run by the worker). Pure. */

export const CHECK_STATUSES = ['pass', 'fail', 'pending', 'skipped'] as const
export type CheckStatus = (typeof CHECK_STATUSES)[number]
export type ProjectCheck = { name: string; status: CheckStatus; url?: string }
/** As stored in the review: the fix agent's last report. */
export type AgentChecks = {
  at: string
  items: ProjectCheck[]
  /** The fix's commit they ran on; none for an uncommitted fix. */
  commit?: string
  /** 새로고침 moved the review past the commit they ran on: no word on the code shown. */
  earlier?: true
}
/** The fix agent's checks that speak for the code shown. */
export const agentItems = (c?: AgentChecks): ProjectCheck[] => (c && !c.earlier ? c.items : [])


/** Validates `[{ name, status, url? }]` (the MCP argument and the document field); a string is the error. */
export function checksOf(v: unknown): ProjectCheck[] | string {
  if (!Array.isArray(v)) return 'expected an array of { name, status, url? }'
  if (v.length > 100) return 'at most 100 checks'
  const out: ProjectCheck[] = []
  for (const [i, c] of v.entries()) {
    if (!isObj(c) || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 200) return `[${i}].name: expected a non-empty string (at most 200 characters)`
    if (!CHECK_STATUSES.includes(c.status as CheckStatus)) return `[${i}].status: expected "pass", "fail", "pending" or "skipped"`
    if (c.url !== undefined && !(typeof c.url === 'string' && /^https?:\/\/\S+$/.test(c.url) && c.url.length <= 2000)) return `[${i}].url: expected an http(s) URL`
    out.push({ name: c.name.trim(), status: c.status as CheckStatus, ...(c.url ? { url: c.url as string } : {}) })
  }
  return out
}

/** `gh pr checks --json bucket`: pass, fail, pending, skipping, cancel. */
export const fromBucket = (bucket: unknown): CheckStatus =>
  bucket === 'pass' ? 'pass' : bucket === 'fail' || bucket === 'cancel' ? 'fail' : bucket === 'pending' ? 'pending' : 'skipped'

/** `gh pr checks --json name,bucket,link` output → checks (anything unreadable is dropped). */
export function ghChecks(json: string): ProjectCheck[] {
  let rows: unknown
  try {
    rows = JSON.parse(json)
  } catch {
    return []
  }
  if (!Array.isArray(rows)) return []
  return rows.filter(isObj).flatMap((r) => (typeof r.name === 'string' && r.name ? [{ name: r.name, status: fromBucket(r.bucket), ...(typeof r.link === 'string' && /^https?:\/\//.test(r.link) ? { url: r.link } : {}) }] : []))
}

/** The header's one word: failed wins, then running, then passed, then skipped (all of them); `none` hides it. */
export type CheckSummary = { state: 'none' | 'pass' | 'fail' | 'pending' | 'skipped'; failed: number; pending: number; total: number }
export function checkSummary(items: readonly ProjectCheck[]): CheckSummary {
  const failed = items.filter((c) => c.status === 'fail').length
  const pending = items.filter((c) => c.status === 'pending').length
  const state = !items.length ? 'none' : failed ? 'fail' : pending ? 'pending' : items.some((c) => c.status === 'pass') ? 'pass' : 'skipped'
  return { state, failed, pending, total: items.length }
}
