/** The decision ledger on disk and the git questions it asks. Node only: the worker and the MCP server. */
import { REVIEW_EXT, LEDGER_PREFIX } from './build.mjs'
import { createHash } from 'node:crypto'
import { appendFile, lstat, mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { writeAtomic } from './ask-reply'
import { compareSaid, decidedAt, handedOver, type Said, time, unchanged } from './decisions'
import { DIFF, gitHead, isSafeRef, lineOf, literal, parseUnifiedDiff, run as git } from './git'
import { type DismissReason, type Finding, isRepoPath, parseReview, readHead, type Review } from './format'
import { repeatsCard } from './cursor/interact'

export const reviewsDirOf = (root: string) => join(root, '.orca', 'reviews')

/** The workspace's real reviews folder, made when missing. A checkout (a fork PR's too) may commit `.orca` or
 *  `reviews` as a link: never write through one. */
export async function realReviewsDir(root: string): Promise<string> {
  const real = await realpath(root)
  const dir = reviewsDirOf(real)
  for (const p of [join(real, '.orca'), dir]) if ((await lstat(p).catch(() => undefined))?.isSymbolicLink()) throw new Error('.orca/reviews must be a real folder inside the workspace, not a link')
  await mkdir(dir, { recursive: true })
  return dir
}


const excluded = new Map<string, Promise<void>>()
/** Keeps review files out of `git status` (and Orca's uncommitted count on deleting a workspace): `.orca/reviews/`
 *  goes into the repo's local exclude, which linked worktrees share. Once per workspace per process; a folder
 *  outside git is skipped, and a failure is only logged. */
export function excludeReviews(root: string, log: (m: string) => void = (m) => console.warn(m)): Promise<void> {
  let p = excluded.get(root)
  if (!p)
    excluded.set(
      root,
      (p = addExclude(root).catch((e: Error) => {
        excluded.delete(root) // tried again on the next write or open
        log(`verdict: .orca/reviews/ not added to the git exclude: ${e.message}`)
      }))
    )
  return p
}
async function addExclude(root: string): Promise<void> {
  const [out, prefix] = await Promise.all([git(root, ['rev-parse', '--git-path', 'info/exclude']), git(root, ['rev-parse', '--show-prefix'])].map((p) => p.then((s) => s.replace(/\r?\n$/, ''), () => undefined)))
  if (!out || prefix === undefined) return
  // The folder itself already ignored by any rule (.orca/, a .gitignore, an earlier run): nothing to add. Ignoring the review files alone is not enough: the ledger sits there too.
  if (await git(root, ['check-ignore', '-q', '--no-index', '.orca/reviews/']).then(() => true, () => false)) return
  const file = resolve(root, out)
  const text = await readFile(file, 'utf8').catch(() => '')
  await mkdir(dirname(file), { recursive: true })
  // Appended, never rewritten: a concurrent writer can at worst add the line twice. A workspace below the repo's top gets its own path,
  // as a pattern that names only it (`[app]` is a character class, a leading `#` a comment).
  const own = prefix.replace(/[\\*?[\]]/g, '\\$&').replace(/^[#!]/, '\\$&')
  await appendFile(file, `${text && !text.endsWith('\n') ? '\n' : ''}${own}.orca/reviews/\n`)
}
const isBranch = (root: string, b: string) => isSafeRef(b) && b !== 'HEAD' && git(root, ['rev-parse', '--verify', '-q', `refs/heads/${b}`]).then(() => true, () => false)
/** The local branch `ref` names, as git reads a name (so a review's ledger is of the branch its diff was read from): `refs/heads/x`
 *  is the branch `x`, and only without one the branch called `refs/heads/x`; a doubled prefix likewise. */
async function localBranch(root: string, ref: string): Promise<string | undefined> {
  const short = ref.startsWith(HEADS) ? ref.slice(HEADS.length) : undefined
  for (const b of [short, ref]) if (b && (await isBranch(root, b))) return b
  return short && localBranch(root, short)
}
const HEADS = 'refs/heads/'
/** A ledger's branch as git is asked for it: in full, since `refs/heads/x` alone would be read as `x`. */
const tipRef = async (root: string, branch: string) => ((await isBranch(root, branch)) ? HEADS + branch : branch)
const bare = (ref: string) => ref.replace(/^(refs\/heads\/)+/, '')
/** Which branch's ledger, by one rule for every reader and writer:
 *  - `ref`, a branch a call or a review file names: the local branch it names, else the name without its `refs/heads/`;
 *  - `head`, the head of a review being recorded or checked: the local branch it names, else the checkout's branch (the
 *    review was read there), else (a detached HEAD) the head without its `refs/heads/`;
 *  - neither: the checkout's branch. */
export async function ledgerBranch(root: string, o: { ref?: string; head?: string } = {}): Promise<string> {
  const named = o.ref ?? o.head
  const local = named && named !== 'HEAD' && isSafeRef(named) ? await localBranch(root, named) : undefined
  if (local) return local
  if (o.ref !== undefined) return bare(o.ref)
  const b = lineOf(await git(root, ['symbolic-ref', '-q', 'HEAD']).catch(() => ''))
  return b.startsWith(HEADS) ? b.slice(HEADS.length) : o.head && isSafeRef(o.head) ? bare(o.head) : 'HEAD'
}

export const ledgerPath = (root: string, branch: string) => join(reviewsDirOf(root), ledgerName(branch))
/** The branch's ledger, empty when there is none. One that is there but cannot be read throws: taken as empty, the
 *  next write would replace every decision in it. */
export async function readLedger(root: string, branch: string): Promise<Ledger> {
  // Before names were one-to-one, `feature/x` and `feature__x` shared a file: the old name is read only when it holds this branch.
  const own = ledgerPath(root, branch)
  for (const file of LEDGER_PREFIX ? [own] : [own, join(reviewsDirOf(root), `${branch.replace(/[^A-Za-z0-9._-]+/g, '__').replace(/^\.+/, '_')}.decisions.json`)]) {
    const l = await ledgerFile(file)
    if (l?.branch === branch) return migrate(root, l)
    if (l && file === own) throw unreadable(file, `it is not the ledger of ${branch}`)
  }
  return migrate(root, emptyLedger(branch))
}
const unreadable = (file: string, why: string) => new Error(`the decision ledger ${file} cannot be read (${why}); repair it, or delete it to start over`)
/** A ledger file as written (entries checked), undefined when there is none. */
async function ledgerFile(file: string): Promise<Ledger | undefined> {
  const raw = await readFile(file, 'utf8').catch((e: Error & { code?: string }) => {
    if (e.code === 'ENOENT' || e.code === 'ENAMETOOLONG') return '' // a long branch's old name never was a file
    throw unreadable(file, e.message)
  })
  if (!raw) return undefined
  let l: Ledger | null
  try {
    l = JSON.parse(raw) as Ledger | null
  } catch (e) {
    throw unreadable(file, (e as Error).message)
  }
  if (!l || typeof l.branch !== 'string' || !Array.isArray(l.entries)) throw unreadable(file, 'it is not a decision ledger')
  return { ...emptyLedger(l.branch), entries: l.entries.filter((e) => e && typeof e.file === 'string' && typeof e.title === 'string'), ...(Array.isArray(l.migrated) ? { migrated: l.migrated.filter((m) => typeof m === 'string') } : {}), ...(l.dropped && typeof l.dropped === 'object' ? { dropped: Object.fromEntries(Object.entries(l.dropped).filter(([, at]) => typeof at === 'string')) } : {}) }
}
/** Before ledgerBranch, a review of `refs/heads/feature` could be recorded under that full name (a detached checkout), or
 *  under `refs/heads/refs/heads/feature`. Such a ledger is merged into the branch's own once, and the merge is recorded in
 *  `migrated`: by id, the newer decision wins (addEntries), and one its review since took back (accepted, or undecided) is left
 *  out, with when it was in `dropped`, so nothing dropped comes back. Not while git has a branch of that very name. */
async function migrate(root: string, l: Ledger): Promise<Ledger> {
  let next = l
  let copies: Review[] | undefined
  for (const old of [`refs/heads/${l.branch}`, `refs/heads/refs/heads/${l.branch}`]) {
    if (next.migrated?.includes(old)) continue
    const from = await ledgerFile(ledgerPath(root, old)).catch(() => undefined)
    if (from?.branch !== old || (await isBranch(root, old))) continue
    copies ??= await reviewCopies(root)
    const ids = new Set(from.entries.map((e) => e.id))
    const settled = copies.flatMap(settledOf).filter((x) => ids.has(x.id) && dated(x.at))
    next = { ...addEntries(next, from.entries.filter((e) => !takenBack(copies!, e)), settled, await datesOf(root, [...next.entries, ...from.entries])).ledger, migrated: [...(next.migrated ?? []), old] }
  }
  if (next !== l) await writeAtomic(join(await realReviewsDir(root), ledgerName(l.branch)), JSON.stringify(next, null, 2) + '\n')
  return next
}
/** Whether a copy of the entry's review took the decision back since (settledOf), or, when none says when, whether a copy has it
 *  undecided and none has the dismissal or choice. */
function takenBack(copies: Review[], e: LedgerEntry): boolean {
  const same = copies.filter((r) => e.id === entryId(r, { id: e.findingId }))
  const gone = same.flatMap(settledOf).filter((x) => x.id === e.id)
  return gone.some((x) => dated(x.at) && compareSaid(x, said(e)) > 0) || (gone.some((x) => !dated(x.at)) && !same.some((r) => entriesOf(r, '').some((x) => x.id === e.id)))
}
/** Every review in the reviews folder, with its id or else its file name, as a ledger keys it. */
async function reviewCopies(root: string): Promise<Review[]> {
  const dir = reviewsDirOf(root)
  const read = (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && entry.name.endsWith(REVIEW_EXT)).map(async ({ name }) => {
    const p = parseReview(await readFile(join(dir, name), 'utf8').catch(() => ''))
    return p.ok ? [{ ...p.review, id: p.review.id ?? name.slice(0, -REVIEW_EXT.length) }] : []
  })
  return (await Promise.all(read)).flat()
}
/** Nearby decisions as recorded on disk. This reader never syncs or migrates ledgers. */
export async function nearbyDecisions(root: string, path: string, line: number, end: number) {
  const dir = reviewsDirOf(root)
  const files = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const nearby = (f: { file: string; line: number; endLine?: number }) => f.file === path && (f.endLine ?? f.line) >= line - 5 && f.line <= end + 5
  const [copies, ledgers] = await Promise.all([
    reviewCopies(root),
    Promise.all(files.filter((f) => f.isFile() && f.name.startsWith(LEDGER_PREFIX) && f.name.endsWith('.decisions.json')).map((f) => ledgerFile(join(dir, f.name)).catch(() => undefined)))
  ])
  const fromReviews = copies.flatMap((r) => r.findings.filter(nearby).flatMap((f) => {
    const d = f.decision
    return d ? [{ id: entryId(r, f), title: f.title, state: d.state, line: f.line, date: d.at, ...(d.reason ? { reason: d.reason } : {}), ...(d.text || d.choice ? { text: d.text || d.choice! } : {}) }] : []
  }))
  const fromLedgers = ledgers.flatMap((l) => (l?.entries ?? []).filter(nearby).map((e) => ({
    id: e.id, title: e.title, state: e.state === 'chosen' ? 'accepted' as const : 'dismissed' as const, line: e.line, date: e.at,
    ...(e.reason ? { reason: e.reason } : {}), ...(e.text || e.choice ? { text: e.text || e.choice! } : {})
  })))
  const records = [...fromReviews, ...fromLedgers].sort((a, b) => time(b.date) - time(a.date))
  return [...new Map(records.slice().reverse().map((d) => [d.id, d])).values()].reverse().slice(0, 8)
    .map(({ id: _id, title, text, ...rest }) => ({ ...rest, title: title.slice(0, 300), ...(text ? { text: text.slice(0, 500) } : {}) }))
}

type LedgerAlias = { id?: string; ledgerFrom?: Review['ledgerFrom'] }
/** Only marks present when the legacy file got its ID belong to that review. */
async function rekey(root: string, ledger: Ledger, aliases: LedgerAlias[]): Promise<Ledger> {
  let next = ledger
  for (const { id, ledgerFrom } of aliases) {
    if (!id || !ledgerFrom) continue
    for (const [finding, marks] of Object.entries(ledgerFrom.marks)) {
      const from = `${ledgerFrom.name}/${finding}`
      const to = `${id}/${finding}`
      if (from === to) continue
      const entry = next.entries.find((e) => e.id === from && marks.includes(e.at))
      const dropped = { ...next.dropped }
      const at = dropped[from]
      const drop = at !== undefined && marks.includes(at)
      if (!entry && !drop) continue
      if (drop) delete dropped[from]
      const moved = entry ? [{ ...entry, id: to }] : []
      const dates = await datesOf(root, [...next.entries.filter((e) => e.id === to), ...moved])
      next = addEntries({ ...next, entries: entry ? next.entries.filter((e) => e !== entry) : next.entries, dropped }, moved, drop ? [{ id: to, at }] : [], dates).ledger
    }
  }
  return next
}

/** Brings the branch's ledger up to date with what reviews hold (`entries`, `settled`) by addEntries' rule, and writes it when that
 *  changes it. Only the changes go to the write, made on the ledger as it is on disk then: entries another writer added since the
 *  first read stay, and one it dropped stays dropped. */
async function fold(root: string, branch: string, entries: LedgerEntry[], settled: Settled[], aliases: LedgerAlias[] = []): Promise<{ ledger: Ledger; added: number }> {
  const original = await readLedger(root, branch)
  const ledger = await rekey(root, original, aliases)
  const dates = await datesOf(root, [...ledger.entries, ...entries])
  const next = addEntries(ledger, entries, settled, dates)
  if (!next.added && ledger === original) return { ledger, added: 0 }
  const known = new Map(ledger.entries.map((e) => [e.id, e]))
  const left = new Set(next.ledger.entries.map((e) => e.id))
  const fresh: LedgerEntry[] = []
  for (const e of next.ledger.entries) if (known.get(e.id) !== e) fresh.push({ ...e, commit: e.commit || (await decisionCommit(root, branch, e.at)) })
  const dropped = next.ledger.dropped ?? {}
  const gone = [
    ...Object.entries(dropped).filter(([id, at]) => ledger.dropped?.[id] !== at).map(([id, at]) => ({ id, at })),
    ...[...known.keys()].filter((id) => !left.has(id) && !dropped[id]).map((id) => ({ id, at: '' }))
  ]
  const dir = await realReviewsDir(root)
  await excludeReviews(root)
  const latest = await readLedger(root, branch)
  const keyed = await rekey(root, latest, aliases)
  const out = addEntries(keyed, fresh, gone, dates)
  if (out.added || keyed !== latest) await writeAtomic(join(dir, ledgerName(branch)), JSON.stringify(out.ledger, null, 2) + '\n')
  return out
}

/** Where the branch pointed when a decision was made at `at`: the newest reflog entry committed before it
 *  (a later rebase or amend recommits, so it is skipped). A late record must not stamp a later HEAD, or
 *  placeOf would miss the edits made in between. The branch tip, then HEAD, when git cannot say. */
async function decisionCommit(root: string, branch: string, at: string): Promise<string> {
  const ref = await tipRef(root, branch)
  const then = (await git(root, ['log', '-g', '-1', '--format=%H', `--before=${at}`, ref, '--']).catch(() => '')).trim()
  return then || (await git(root, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]).catch(() => '')).trim() || (await gitHead(root)) || 'HEAD'
}
/** The commit the person decided on: the local head the review's diff was read at (its findings' lines are there), else ''
 *  (the branch's commit at the decision, looked up when the entry is written: fold). */
const pinned = (r: Pick<Review, 'repo'>) => readHead(r.repo) ?? ''

/** A PR opened by URL (GitHub only, no checkout) is of no local branch: its decisions stay out of every branch's
 *  ledger, and no branch's ledger drops its findings. */
export const onBranch = (r: Pick<Review, 'repo' | 'github'>) => !!r.repo || !r.github
/** A review without a pinned head or named branch is recorded at hand-off instead. */
export const ledgerHead = (r: Pick<Review, 'repo' | 'status'>) => r.status === 'open' || r.repo?.head === 'HEAD' ? undefined : r.repo?.head

/** A detached ref can use a unique local tip, else a unique containing branch. */
export async function handoffLedgerBranch(root: string, head?: string): Promise<string | undefined> {
  if (!head || head === 'HEAD') return ledgerBranch(root)
  if (!isSafeRef(head)) return
  const branch = await localBranch(root, head)
  if (branch) return branch
  const commit = (await git(root, ['rev-parse', '--verify', `${head}^{commit}`]).catch(() => '')).trim()
  if (!/^[a-f0-9]{40,64}$/.test(commit)) return
  const branches = async (which: '--points-at' | '--contains') => (await git(root, ['for-each-ref', '--format=%(refname:strip=2)', `${which}=${commit}`, 'refs/heads']).catch(() => '')).trim().split('\n').filter(Boolean)
  const tips = await branches('--points-at')
  if (tips.length === 1) return tips[0]
  if (tips.length) return
  const containing = await branches('--contains')
  if (containing.length === 1) return containing[0]
}

export async function scansLedgerHead(root: string, head: string, branch: string, tip: string): Promise<boolean | undefined> {
  return (await ledgerBranch(root, { ref: head })) === branch || (/^[0-9a-f]{7,64}$/.test(head) && (await git(root, ['merge-base', head, tip]).then((b) => b.startsWith(head), () => undefined)))
}

/** Adds a submitted review's dismissals and choices to its branch's ledger, and drops its entries for findings
 *  the person since accepted or undecided (settledOf). */
export async function recordDecisions(root: string, review: Review, target?: string): Promise<{ branch: string | undefined; added: number }> {
  const branch = target ?? await handoffLedgerBranch(root, review.repo?.head)
  if (!branch || !onBranch(review)) return { branch, added: 0 }
  return { branch, added: (await fold(root, branch, entriesOf(review, pinned(review)), settledOf(review), [review])).added }
}

/** Per ledger: the HEAD and branch tip of the last sync, and what each review file read then (`<name>:<mtime>`) says for this
 *  branch, so a file is read again only once it changes. Every file's say is compared each time: an old copy of a review never
 *  stands alone against a newer one. */
type Say = { entries: LedgerEntry[]; settled: Settled[]; alias?: LedgerAlias }
const folded = new Map<string, { at: string; files: Map<string, Say> }>()
/** The ledger after catching up with every submitted review in the reviews folder (the person may have
 *  finished one that no tool has read since). Only reviews of this branch: its head names the branch, or is
 *  a commit the branch contains; a review of `HEAD` or of plain files cannot say, and its decisions reach the
 *  ledger when submitted (`recordDecisions`). */
export async function syncedLedger(root: string, branch: string): Promise<Ledger> {
  const dir = reviewsDirOf(root)
  const head = (await gitHead(root)) || 'HEAD'
  const tip = await tipRef(root, branch)
  const at = `${head}:${(await git(root, ['rev-parse', '--verify', '-q', tip]).catch(() => '')).trim()}`
  const was = folded.get(ledgerPath(root, branch))
  const files = new Map<string, Say>()
  const known: Say[] = []
  for (const name of (await readdir(dir).catch(() => [])).filter((n) => n.endsWith(REVIEW_EXT))) {
    const st = await lstat(join(dir, name)).catch(() => undefined)
    if (!st?.isFile()) continue
    const tag = `${name}:${st.mtimeMs}`
    let say = was?.at === at ? was.files.get(tag) : undefined
    if (!say) {
      const parsed = parseReview(await readFile(join(dir, name), 'utf8').catch(() => ''))
      if (!parsed.ok) continue
      const r = { ...parsed.review, id: parsed.review.id ?? name.slice(0, -REVIEW_EXT.length) }
      const h = ledgerHead(r)
      // undefined: git could not say (not kept, so the next sync asks again).
      let mine = !h ? false : await scansLedgerHead(root, h, branch, tip)
      if (mine === false && h) mine = await handoffLedgerBranch(root, h) === branch
      if (mine === undefined) continue
      say = mine ? { entries: entriesOf(r, pinned(r)), settled: settledOf(r), ...(r.ledgerFrom ? { alias: { id: r.id, ledgerFrom: r.ledgerFrom } } : {}) } : { entries: [], settled: [] }
    }
    files.set(tag, say)
    known.push(say)
  }
  const { ledger } = await fold(root, branch, known.flatMap((x) => x.entries), known.flatMap((x) => x.settled), known.flatMap((x) => x.alias ? [x.alias] : []))
  folded.set(ledgerPath(root, branch), { at, files })
  return ledger
}

/** How far apart two lines may be and still be the same place. */
const NEAR = 3
/** Reviewers anchor one problem on lines this far apart. */
const NEIGHBOUR = 10
/** One `git diff` per decision commit, head and file, for every entry and finding that asks (`decidedBefore`'s `diffs`).
 *  Only a diff between two commit ids is kept: a branch name or the working tree may move meanwhile. */
export type Diffs = Map<string, Promise<string | undefined>>
/** Where an entry's decided place is now (line ranges), and whether it changed since the decision: in `head`, else in
 *  the working tree. Changed: the file's diff from the decision commit touches the lines around it, or a changed line
 *  holds a line of the flagged text (one of 8 characters or more: `}` is everywhere). When git cannot say (the decision commit is gone), it counts as changed, anywhere in the file. */
async function placeOf(root: string, e: LedgerEntry, head: string | undefined, diffs: Diffs): Promise<{ changed: boolean; at: [number, number][] }> {
  if (!/^[0-9a-f]{7,64}$/.test(e.commit) || !isRepoPath(e.file)) return { changed: false, at: [[e.line, e.line]] }
  const read = () => git(root, [...DIFF, '-U0', e.commit, ...(isSafeRef(head) ? [head] : []), '--', literal(e.file)]).catch(() => undefined)
  const key = head && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(head) ? `${e.commit}\0${head}\0${e.file}` : undefined
  const out = await (key === undefined ? read() : (diffs.get(key) ?? diffs.set(key, read()).get(key)!))
  if (out === undefined) return { changed: true, at: [[0, Infinity]] }
  const quotes = (e.quote ?? '').split('\n').map(norm).filter((q) => q.length >= 8)
  let shift = 0
  const holds = (text: string) => quotes.some((q) => norm(text).includes(q))
  let changed = false
  const at: [number, number][] = []
  for (const h of parseUnifiedDiff(out).flatMap((f) => f.hunks ?? [])) {
    const [start, len, newStart, newLen] = (/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/.exec(h.header) ?? []).slice(1).map((n) => Number(n ?? 1))
    const end = start + Math.max(len, 1) - 1
    if (start - NEAR <= e.line && e.line <= end + 1 + NEAR) at.push([newStart, newStart + Math.max(newLen, 1) - 1])
    if (end < e.line) shift += newLen - len
    changed ||= h.lines.some((l) => holds(l.text))
    for (const l of h.lines) if (l.newNo && l.type === 'add' && holds(l.text)) at.push([l.newNo, l.newNo]) // moved there
  }
  return { changed: changed || at.length > 0, at: [...at, [e.line + shift, e.line + shift]] }
}

/** What the person already decided on this finding or one like it, from the place (the line the diff maps the decided
 *  one to, and the flagged text) and the title only; a summary is a label two problems share.
 *
 *  | place                          | title         | match                                                      |
 *  | the same                       | equal         | `same`: hidden (`changed` when the code there changed)     |
 *  | the same                       | any other     | `similar`                                                  |
 *  | within NEIGHBOUR lines         | equal         | `similar` (`changed` when the code there changed)          |
 *  | within NEIGHBOUR lines         | alike         | `similar`                                                  |
 *  | further away                   | any           | none: new                                                  |
 *
 *  The newest entry on this very finding wins, else the newest one at its place, else the newest near it.
 *  `heads`: what the review shows, a commit or (undefined) the working tree; both when it may hold uncommitted work,
 *  and then a change in either counts. `diffs`: shared by the calls of one review's findings; `tree`: the working tree
 *  as one snapshot commit for all of them (git.ts gitSnapshot), so its diffs are kept too. */
export async function decidedBefore(root: string, l: Ledger, f: Pick<Finding, 'file' | 'line' | 'title' | 'shortTitle' | 'quote'>, heads: (string | undefined)[], diffs: Diffs = new Map(), tree?: string): Promise<{ entry: LedgerEntry; match: 'same' | 'changed' | 'similar' } | undefined> {
  let here: LedgerEntry | undefined
  let near: LedgerEntry | undefined
  for (const entry of l.entries.filter((e) => e.file === f.file).sort((a, b) => compareSaid(said(b), said(a)) || (a.id < b.id ? -1 : 1))) {
    const equal = foldTitle(entry.title) === foldTitle(f.title)
    const quoted = sameText(entry.quote, f.quote) // an imported finding has no quote: then the line alone is the place
    const alike = equal || sameSymptom({ file: entry.file, title: entry.title }, { file: f.file, title: f.title })
    if (!quoted && !alike) continue // no row can match: no diff to read
    const places = await Promise.all(heads.map((h) => placeOf(root, entry, h ?? tree, diffs)))
    const changed = places.some((p) => p.changed)
    const at = places.flatMap((p) => p.at)
    // A review of uncommitted work has its lines in the working tree, not in the commit its decisions are diffed from: there the old line counts too.
    if (heads.includes(undefined)) at.push([entry.line, entry.line])
    const within = (n: number) => at.some(([from, to]) => f.line >= from - n && f.line <= to + n)
    // An older entry never hides what this newer one asks again.
    if (equal && changed && within(NEIGHBOUR)) return { entry, match: 'changed' }
    if (equal && quoted && within(0)) return { entry, match: 'same' }
    // Git cannot say where it is now, or a rewritten hunk covers it and no quote tells the line: not a known place.
    const known = at.every(([, to]) => Number.isFinite(to)) && (!changed || !!(entry.quote && f.quote))
    if (quoted && known && within(0)) here ??= entry
    else if (alike && within(NEIGHBOUR)) near ??= entry
  }
  const entry = here ?? near
  return entry && { entry, match: 'similar' }
}

// ---------- ledger ----------
/** The decision ledger: what the person dismissed or chose on a branch, so the next review on it does not
 *  raise the same thing again. Kept per branch in `<workspace>/.orca/reviews/<branch>.<hash>.decisions.json`
 *  (beside the reviews: the MCP server reads it, and it cannot read plugin storage). Pure; the file and
 *  git work is above. */
export type LedgerEntry = {
  /** `<review id>/<finding id>`: one entry per finding per review; a later decision replaces it. */
  id: string
  findingId: string
  file: string
  line: number
  title: string
  summary?: string
  quote?: string
  state: 'dismissed' | 'chosen'
  reason?: DismissReason
  text?: string
  choice?: string
  /** The branch's commit when the decision was made: a re-review diffs the file from here. */
  commit: string
  at: string
  /** When undo put this decision back after another one (Finding.undoneAt): it orders the entries, `at` and `commit` stay the decision's. */
  undoneAt?: string
}
/** An entry's time for newest wins (decidedAt), and the entry as compareSaid takes it. */
const since = (e: LedgerEntry) => e.undoneAt ?? e.at
const said = (e: LedgerEntry): Said => ({ ...e, at: since(e) })
export type Ledger = { schema: 'orca-review-decisions/1'; branch: string; entries: LedgerEntry[]; /** Older ledgers merged in (migrate). */ migrated?: string[]; /** Findings last accepted or undecided, by entry id, and when, with or without an entry then: a copy of the review that still holds the older decision does not bring it back. */ dropped?: Record<string, string> }
export const emptyLedger = (branch: string): Ledger => ({ schema: 'orca-review-decisions/1', branch, entries: [] })

/** A file name for the branch, one per branch (case and length safe): `feature/x` → `feature__x.<hash>.decisions.json`. */
export const ledgerName = (branch: string) =>
  `${LEDGER_PREFIX}${branch.replace(/[^A-Za-z0-9._-]+/g, '__').replace(/^\.+/, '_').slice(0, 80)}.${createHash('sha256').update(branch).digest('hex').slice(0, 12)}.decisions.json`

type Decided = Pick<Review, 'id' | 'title' | 'findings' | 'handoff' | 'delivering'>
/** The decisions handed over (handedOver, as the agent is told them) that a ledger keeps: dismissals and options picked (accepting is not a decision to remember). */
export function entriesOf(r: Decided, commit: string): LedgerEntry[] {
  return r.findings.flatMap((f) => {
    const d = f.decision
    if (!d || !handedOver(r, f) || (d.state !== 'dismissed' && !d.choice)) return []
    return [
      {
        id: entryId(r, f),
        findingId: f.id,
        file: f.file,
        line: f.line,
        title: f.title,
        ...(f.shortTitle ? { summary: f.shortTitle } : {}),
        ...(f.quote ? { quote: f.quote } : {}),
        state: d.choice ? ('chosen' as const) : ('dismissed' as const),
        ...(d.reason ? { reason: d.reason } : {}),
        ...(d.text ? { text: d.text } : {}),
        ...(d.choice ? { choice: d.choice } : {}),
        commit,
        at: d.at,
        ...(time(f.undoneAt) > time(d.at) ? { undoneAt: f.undoneAt } : {})
      }
    ]
  })
}

const entryId = (r: Pick<Review, 'id' | 'title'>, f: Pick<Finding, 'id'>) => `${r.id ?? r.title}/${f.id}`
/** A finding of a review with no entry now, and when that was (decidedAt; '' = not known). */
type Settled = { id: string; at: string }
const dated = (at: string) => time(at) > -Infinity
/** When each commit was made, for the decisions that come with more than one. Git counts in seconds, so those of the same second
 *  (a fix committed by a script) are told by their history: each comes after the ones it is made on. */
const decisionKey = (e: LedgerEntry) => JSON.stringify([e.id, time(e.at), e.choice ? 1 : e.state === 'dismissed' ? 0 : 2, e.choice ?? '', e.reason ?? '', e.text ?? ''])
const atCommit = (decision: string, commit: string) => JSON.stringify([decision, commit])
async function datesOf(root: string, entries: LedgerEntry[]): Promise<Map<string, number>> {
  const byDecision = new Map<string, Set<string>>()
  for (const e of entries) {
    const key = decisionKey(e)
    const commits = byDecision.get(key) ?? new Set<string>()
    commits.add(e.commit)
    byDecision.set(key, commits)
  }
  const groups = [...byDecision].filter(([, commits]) => commits.size > 1)
  const commits = new Set(groups.flatMap(([, group]) => [...group]).filter((c) => /^[0-9a-f]{7,64}$/.test(c)))
  const times = new Map(await Promise.all([...commits].map(async (c) => [c, await git(root, ['log', '-1', '--format=%ct', c, '--']).then(Number, () => Infinity)] as const)))
  const dates = new Map<string, number>()
  await Promise.all(groups.flatMap(([decision, group]) => [...group].map(async (c) => {
    const time = times.get(c) ?? Infinity
    const ancestors = await Promise.all([...group].filter((x) => x !== c && time !== Infinity && times.get(x) === time).map((x) => git(root, ['merge-base', '--is-ancestor', x, c]).then(() => 1, () => 0)))
    dates.set(atCommit(decision, c), time + ancestors.reduce<number>((a, b) => a + b, 0) / group.size)
  })))
  return dates
}
/** The review's findings it decides for now without an entry: accepted and handed over, or undecided (never decided, or the decision
 *  taken back). A changed decision not sent yet is not one: the old entry stays. */
const settledOf = (r: Decided): Settled[] =>
  r.findings.filter((f) => !f.decision || (f.decision.state !== 'dismissed' && !f.decision.choice && handedOver(r, f))).map((f) => ({ id: entryId(r, f), at: decidedAt(f) }))

/** The one place a ledger's entries change (recordDecisions, syncedLedger, migrate): by id the newest say wins (compareSaid), in
 *  whatever order they come, whether an entry, a `settled` finding or an earlier drop. A dated settled finding is kept in `dropped`
 *  with no entry to drop too: an older copy's dismissal may come later. One settled at an unknown time drops the entry only when
 *  no entry for it comes along (another copy still decides it). `added` counts every change.
 *  Copies of a review hold one decision at two places when one was refreshed since: the entry keeps the place it was made on,
 *  that of the oldest commit (`dates`, datesOf; unknown last), in whatever order they come. */
export function addEntries(l: Ledger, entries: LedgerEntry[], settled: Settled[] = [], dates: Map<string, number> = new Map()): { ledger: Ledger; added: number } {
  const age = (e: LedgerEntry) => dates.get(atCommit(decisionKey(e), e.commit)) ?? Infinity
  // Nothing tells which was first: one commit, two unknown ones, or two of one second on branches of their own. Kept is the one
  // that sorts first (by its hash, then its place): a guess, but the same one whatever order the copies come in, so the entry
  // never goes back and forth.
  const place = (e: LedgerEntry) => JSON.stringify([e.commit ? 0 : 1, e.commit, e.line, e.file, e.title, e.summary, e.quote])
  const older = (a: LedgerEntry, b: LedgerEntry) => (age(a) === age(b) ? place(a) <= place(b) : age(a) < age(b))
  const have = new Map(l.entries.map((e) => [e.id, e]))
  const dropped = { ...l.dropped }
  const latest = new Map<string, string>()
  for (const x of settled) if (!latest.has(x.id) || time(x.at) > time(latest.get(x.id))) latest.set(x.id, x.at)
  const given = new Set(entries.map((e) => e.id))
  let added = 0
  for (const [id, at] of latest) {
    const was = have.get(id)
    if (dated(at) ? (was ? compareSaid({ at }, said(was)) < 0 : time(at) <= time(dropped[id])) : !was || given.has(id)) continue
    have.delete(id)
    if (dated(at)) dropped[id] = at
    added++
  }
  for (const e of entries) {
    const was = have.get(e.id)
    // The same decision, in another copy or put back by undo: one entry, of the place it was made on and the last time it was put back.
    if (was && unchanged(was, e)) {
      const [made, back] = [older(was, e) ? was : e, time(since(was)) >= time(since(e)) ? was : e]
      if (made === was && back === was) continue
      const { undoneAt: _was, ...rest } = made
      have.set(e.id, { ...rest, ...(back.undoneAt ? { undoneAt: back.undoneAt } : {}) })
      added++
      continue
    }
    if (was ? compareSaid(said(was), said(e)) >= 0 : e.id in dropped && compareSaid({ at: dropped[e.id] }, said(e)) > 0) continue
    have.set(e.id, e)
    delete dropped[e.id]
    added++
  }
  return { ledger: { ...l, entries: [...have.values()], ...(l.dropped || Object.keys(dropped).length ? { dropped } : {}) }, added }
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
/** The same flagged text within a few lines. */
export const sameSpot = (a: Pick<Finding, 'file' | 'line' | 'quote'>, b: Pick<Finding, 'file' | 'line' | 'quote'>) => !!a.quote && !!b.quote && a.file === b.file && norm(a.quote) === norm(b.quote) && Math.abs(a.line - b.line) <= NEAR
/** A title whatever its case and spacing; signs and operators stay: `returns -1` is not `returns 1`. */
const foldTitle = (s: string) => norm(s.normalize('NFC')).toLowerCase()
/** The same flagged text, or one a long enough part of the other; unknown on either side counts as the same. */
function sameText(a?: string, b?: string): boolean {
  if (!a || !b) return true
  const [short, long] = [norm(a), norm(b)].sort((x, y) => x.length - y.length)
  return short === long || (short.length >= 8 && long.includes(short))
}
/** A like symptom in the same file: either title/summary repeats much of the other. Two problems can read that much
 *  alike, so this alone never hides a finding (decidedBefore). */
export function sameSymptom(e: Pick<LedgerEntry, 'file' | 'title' | 'summary'>, f: Pick<Finding, 'file' | 'title' | 'shortTitle'>): boolean {
  if (e.file !== f.file) return false
  const mine = [e.title, e.summary ?? ''].filter(Boolean)
  const theirs = [f.title, f.shortTitle ?? ''].filter(Boolean)
  return theirs.some((x) => repeatsCard(x, mine)) || mine.some((x) => repeatsCard(x, theirs))
}
