/** GitHub PR sync as the editor sees it: the shapes the worker sends, where a thread sits on the diff,
 *  and what a selection anchors to. Pure (no Node): the editor, the worker and the tests share it.
 *  Anchors are GitHub's line/side (real blob line numbers), never the deprecated diff `position`. */
import { fileStatus, type ReviewFile } from './format'

export type ViewedState = 'VIEWED' | 'UNVIEWED' | 'DISMISSED'
export type DiffSide = 'LEFT' | 'RIGHT'
/** GraphQL node ids (`PRRC_…`) and REST numeric ids are different things: only node ids cross to the editor. */
export type GhComment = {
  id: string
  author?: string
  body: string
  createdAt: string
  url: string
  /** PENDING while it sits in the viewer's unsubmitted review. */
  state: string
  viewerCanUpdate: boolean
  viewerCanDelete: boolean
  diffHunk?: string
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
export type PrMeta = {
  id: string
  owner: string
  repo: string
  number: number
  url: string
  title: string
  state: string
  isDraft: boolean
  reviewDecision: string | null
  author?: string
  baseSha: string
  headSha: string
  /** The head branch name (to find a local workspace on it). */
  headRef?: string
  viewer: string
  /** The viewer's unsubmitted review, if any (others' pending reviews are invisible to the API). */
  pending?: { id: string; count: number }
}
/** What `gh.load` answers: the PR now, plus (checkout mode) the commit the review's diff was made from. */
export type GhLoad = {
  key: string
  pr: PrMeta
  threads: number
  files: number
  localHead?: string
  workspaceHead?: string
  /** The first page of each list, in the same answer (fewer frame messages); the rest via gh.page. */
  first?: { threads: { items: GhThread[]; next?: number }; viewed: { items: [string, ViewedState][]; next?: number } }
}
export type GhErrorCode = 'noGh' | 'auth' | 'sso' | 'forbidden' | 'notFound' | 'rateLimited' | 'network' | 'invalid' | 'graphql' | 'stale' | 'localAhead' | 'unknownOutcome' | 'notApplied' | 'busy' | 'noPr'

/** `https://github.com/o/r/pull/12` (any tail), `github.com/o/r/pull/12` or `o/r#12`. */
export function parsePrUrl(input: string): { owner: string; repo: string; number: number } | undefined {
  const s = input.trim()
  const m = /^(?:https:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/pull\/(\d+)(?:[/?#].*)?$/.exec(s) ?? /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)#(\d+)$/.exec(s)
  if (!m || m[2] === '.' || m[2] === '..') return undefined
  const number = Number(m[3])
  return Number.isSafeInteger(number) && number > 0 ? { owner: m[1], repo: m[2], number } : undefined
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

export type Placement =
  | { kind: 'line'; path: string; afterLine: number; fromLine: number }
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
  return { kind: 'line', path: t.path, afterLine, fromLine: Math.min(from ?? afterLine, afterLine) }
}

export type LineAnchor = { line: number; side: DiffSide; startLine?: number; startSide?: DiffSide }
/** Selected model lines (their real numbers on one side, in order) → GitHub's anchor. A hunk header inside
 *  the selection means it spans two hunks, which GitHub refuses. */
export function rangeAnchor(nos: readonly (number | undefined)[], side: DiffSide): LineAnchor | 'crossHunk' | 'empty' {
  if (!nos.length) return 'empty'
  if (nos.some((n) => n === undefined)) return nos.length === 1 ? 'empty' : 'crossHunk'
  const first = nos[0]!
  const last = nos[nos.length - 1]!
  return first === last ? { line: last, side } : { line: last, side, startLine: first, startSide: side }
}

export type ThreadState = 'unresolved' | 'outdated' | 'resolved'
/** The list's three groups: resolved wins (it is done), then outdated. */
export const threadState = (t: GhThread): ThreadState => (t.isResolved ? 'resolved' : t.isOutdated ? 'outdated' : 'unresolved')

/** Orca refuses a request answer over 1 MiB: big lists cross in pages of at most `budget` JSON bytes. */
export function pageOf<T>(items: readonly T[], offset: number, budget = 450_000): { items: T[]; next?: number } {
  const out: T[] = []
  let size = 0
  for (let i = offset; i < items.length; i++) {
    const n = JSON.stringify(items[i]).length
    if (out.length && size + n > budget) return { items: out, next: i }
    out.push(items[i])
    size += n
  }
  return { items: out }
}

/** A finding as the text a person edits before it goes to the pending review: nothing posts by itself. */
export function findingDraft(f: { title: string; message: string; suggestion?: string; consequence?: string }): string {
  return [`**${f.title}**`, f.message, f.consequence, f.suggestion ? `\n${f.suggestion}` : undefined].filter((x) => x && x.trim()).join('\n\n')
}
