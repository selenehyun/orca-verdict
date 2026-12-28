/** The decision ledger on disk and the git questions it asks. Node only: the worker and the MCP server. */
import { REVIEW_EXT, LEDGER_PREFIX } from './build.mjs'
import { createHash } from 'node:crypto'
import { appendFile, lstat, mkdir, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import { knownOwn, SAVE_TRIES, writeOver } from './ask-reply'
import { compareSaid, decidedAt, decidedKey, handedOver, ownMark, type Said, sessionMark, sessionsOf, SUMMARY_MAX, time, unchanged, wordsKey } from './decisions'
import { DIFF, isSafeRef, lineOf, literal, parseUnifiedDiff, run as git } from './git'
import { type Came, type DismissReason, type Finding, type Note, isPrForm, welcomeWorkspace, isRepoPath, type Level, parseReview, readHead, REVIEW_ID_RE, type Review } from './format'
import { repeatsCard } from './cursor/interact'

export const reviewsDirOf = (root: string) => join(root, '.orca', 'reviews')
/** In the reviews folder: the agent found no remark to add to REVIEW.md (review_skill_done). */
export const NO_ADDITIONS = 'init-review-md.none'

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
const refCommit = (root: string, ref: string) => git(root, ['rev-parse', '--verify', '-q', `${ref}^{commit}`], [0, 1]).then(lineOf)
const isBranch = (root: string, b: string) => isSafeRef(b) && b !== 'HEAD' && refCommit(root, `refs/heads/${b}`).then(Boolean)
/** The local branch `ref` names, as git reads a name (so a review's ledger is of the branch its diff was read from): `refs/heads/x`
 *  is the branch `x`, and only without one the branch called `refs/heads/x`. */
async function localBranch(root: string, ref: string): Promise<string | undefined> {
  const short = ref.startsWith(HEADS) ? ref.slice(HEADS.length) : undefined
  for (const b of [short, ref]) if (b && (await isBranch(root, b))) return b
  return undefined
}
const HEADS = 'refs/heads/'
/** A ledger's branch as git is asked for it: in full, since `refs/heads/x` alone would be read as `x`. */
const tipRef = async (root: string, branch: string) => (!isSafeRef(branch) || (await isBranch(root, branch)) ? HEADS + branch : branch)
/** One prefix only, as git reads it: what is left of `refs/heads/refs/heads/x` is another branch than `x`. */
const bare = (ref: string) => (ref.startsWith(HEADS) ? ref.slice(HEADS.length) : ref)
const named = async (root: string, ref?: string) => (ref && ref !== 'HEAD' && isSafeRef(ref) ? localBranch(root, ref) : undefined)
/** The checkout as one moment: its branch (none on a detached HEAD or outside git), then the commit of that very branch. On a
 *  detached HEAD the ref is looked at again once the commit is read, and both are read once more when it changed. A git error throws. */
export type Checkout = { branch?: string; commit: string }
export async function checkout(root: string): Promise<Checkout> {
  const symref = () => git(root, ['symbolic-ref', '-q', 'HEAD'], [0, 1]).then(lineOf)
  let ref = await symref().catch((e: Error) => {
    if (/not a git repository/i.test(e.message)) return undefined
    throw e
  })
  if (ref === undefined) return { commit: '' }
  const read = (at: string) => git(root, ['rev-parse', '--verify', '-q', `${at || 'HEAD'}^{commit}`], at ? [0, 1] : [0]).then(lineOf)
  let commit = await read(ref)
  if (!ref && (ref = await symref())) commit = await read(ref)
  return { ...(ref.startsWith(HEADS) ? { branch: ref.slice(HEADS.length) } : {}), commit }
}
const lines = (out: string) => out.split('\n').filter(Boolean)
/** Which branch's ledger a call means: the local branch `ref` names, else the name without its `refs/heads/`; without one the
 *  checkout's branch, on a detached HEAD `HEAD`'s own. */
export const ledgerBranch = async (root: string, ref?: string): Promise<string> => (ref === undefined ? ((await checkout(root)).branch ?? 'HEAD') : ((await named(root, ref)) ?? bare(ref)))
const SHA = /^[0-9a-f]{7,64}$/
/** The commit a review is of; none for plain files. */
export const commitOf = (r: Pick<Review, 'repo'>) => [readHead(r.repo), r.repo?.head].find((c) => !!c && SHA.test(c))
/** Which branch's ledger keeps a review's decisions, the same one for good: the one it was made on (`branch`, `HEAD` for a detached
 *  HEAD). An older review without it: the branch its head names; else undefined, never the checkout's branch on a guess.
 *  `making`: the review is being made in this checkout, so it is the checkout's, unless its commit is not on that branch.
 *  `'submit'`: the write that submits an older review, which then keeps the answer (handoff.ts writeSubmitted): also the only
 *  local branch that holds its commit. */
export async function branchOf(root: string, r: Pick<Review, 'branch' | 'repo'>, making?: Checkout | 'submit'): Promise<string | undefined> {
  if (r.branch) return r.branch
  const head = r.repo?.head ?? 'HEAD'
  const known = await named(root, head)
  if (known) return known
  const name = isSafeRef(head) && head !== 'HEAD' && !SHA.test(head) && !/[~^]|@\{/.test(head) ? bare(head) : undefined
  if (typeof making !== 'object' && name && !(await git(root, ['rev-parse', '--verify', '-q', head], [0, 1]).then(lineOf))) return name // a deleted branch, whichever holds its commit by now
  if (!making) return undefined
  const sha = commitOf(r)
  if (making !== 'submit') {
    const here = making.branch
    if (!here && !name) return 'HEAD'
    // Without a commit: plain files, or before the first commit.
    if (here && (sha ? making.commit && lineOf(await git(root, ['merge-base', sha, making.commit], [0, 1])).startsWith(sha) : head === 'HEAD')) return here
  }
  const on = sha ? lines(await git(root, ['for-each-ref', '--format=%(refname)', `--contains=${sha}`, HEADS])) : []
  return on.length === 1 ? on[0]!.slice(HEADS.length) : making === 'submit' ? undefined : name
}

/** A path as a disk that ignores case, or how an accent is written, takes it. */
const plain = (path: string) => path.normalize('NFKC').toLowerCase()
/** Tells the files under `dir` (from `root`) that came with the branch from the person's own: the path git has it by, or its own where
 *  git lists it nowhere (behind a link, in a submodule); undefined for an untracked file, and outside git. */
export async function cameWithBranch(root: string, dir: string): Promise<(path: string) => string | undefined> {
  const list = (...args: string[]) => git(root, ['ls-files', '-z', ...args]).then((out) => out.split('\0').filter(Boolean))
  const [others, tracked] = await Promise.all([list('--others', '--', `:(literal)${dir}`), list('--', `:(icase,literal)${dir}`)]).catch((e: Error) => {
    if (/not a git repository/i.test(e.message)) return [undefined, []]
    throw e
  })
  if (!others) return () => undefined
  const own = new Set(others.map(plain))
  const theirs = new Map(tracked!.map((path) => [plain(path), path]))
  return (path) => theirs.get(plain(path)) ?? (own.has(plain(path)) ? undefined : path)
}
/** A file as git writes it on checkout, from the index. */
const gitCopy = (root: string, path: string) => git(root, ['cat-file', '--filters', `:./${path}`])
/** What of the review in `file` came with the branch: what it holds as git has the file, except what was decided, written or started in
 *  Verdict here (knownOwn), which stays the person's once they add or commit it. Undefined for an untracked file, and where git has no copy to compare with. */
export type CameWith = { file: string; decision: (f: Finding) => boolean; comment: (e: { id: string; text?: string }, on: Finding | Note) => boolean; count: (r: Review) => Came; /** `r` without the agent sessions it named as it came: no session here is chosen by them. */ unnamed: (r: Review) => Review }
export async function cameWith(root: string, file: string, home = homedir()): Promise<CameWith | undefined> {
  const path = relative(root, file).replaceAll(sep, '/')
  const at = (await cameWithBranch(root, path))(path)
  const p = at && parseReview(await gitCopy(root, at).catch(() => ''))
  if (!p || !p.ok) return undefined
  const was = p.review
  const own = await knownOwn(home)
  const human = (f: Finding) => f.thread.filter((e) => e.from === 'human')
  const decided = new Set(was.findings.flatMap((f) => decidedKey(f) ?? []))
  const written = new Set([...was.findings.flatMap((f) => [...human(f), ...(f.explain?.requests ?? [])]), ...was.notes].map(wordsKey))
  const decision = (f: Finding) => { const key = decidedKey(f); return !!key && decided.has(key) && !own(ownMark(key, f)) }
  const comment: CameWith['comment'] = (e, on) => written.has(wordsKey(e)) && !own(ownMark(wordsKey(e), on))
  return {
    file: at,
    decision,
    comment,
    count: (r) => ({ decisions: r.findings.filter(decision).length, comments: r.findings.flatMap((f) => human(f).filter((e) => comment(e, f))).length + r.notes.filter((n) => comment(n, n)).length }),
    unnamed: (r) => {
      const [now, then] = [sessionsOf(r), sessionsOf(was)]
      const theirs = (name: keyof typeof now) => !!now[name] && now[name] === then[name] && !own(sessionMark(r.id, name, now[name]))
      return { ...r, ...(theirs('createdBy') ? { createdBy: { ...r.createdBy, sessionId: undefined } } : {}), ...(theirs('handoff') ? { handoff: undefined } : {}), ...(theirs('skillRun') ? { skillRun: undefined } : {}) }
    }
  }
}
/** `r` for choosing its agent (CameWith.unnamed); as it is when git cannot say. */
export const forAgent = (root: string, file: string, r: Review): Promise<Review> => cameWith(root, file).then((c) => c?.unnamed(r) ?? r, () => r)
const LEDGER_EXT = '.decisions.json'
/** Marks the entries whose decision came with the branch (LedgerEntry.tracked): one a ledger or a review file in the reviews folder holds
 *  as git writes that file on checkout. What the person decided in such a file since is theirs. When git cannot say, `unread` gets why and nothing is marked. */
async function marker(root: string, unread: string[] = []): Promise<(entries: LedgerEntry[]) => LedgerEntry[]> {
  const names = await folderNames(reviewsDirOf(root)) // before git is asked: a ledger saved after that is not taken for the branch's
  const came = await cameWithBranch(root, '.orca/reviews').catch((e: Error) => {
    unread.push(`git does not say which decisions came with the branch: ${e.message}`)
    return () => undefined
  })
  const key = (e: LedgerEntry) => JSON.stringify([e.findingId, e.state, e.at])
  const from = new Map<string, string>()
  await Promise.all(names.filter((name) => name.endsWith(LEDGER_EXT) || name.endsWith(REVIEW_EXT)).map(async (name) => {
    const path = came(`.orca/reviews/${name}`)
    if (!path) return
    const text = await gitCopy(root, path).catch(() => readFile(join(reviewsDirOf(root), name), 'utf8')).catch(() => '')
    const entries = (): LedgerEntry[] => {
      if (name.endsWith(LEDGER_EXT)) return (JSON.parse(text) as Ledger).entries.filter((e) => !!e)
      const p = parseReview(text)
      return p.ok ? entriesOf(p.review, '') : []
    }
    try {
      for (const e of entries()) from.set(key(e), path)
    } catch { /* No ledger: nothing is left out by it. */ }
  }))
  return (entries) => (from.size ? entries.map((e) => (from.has(key(e)) ? { ...e, tracked: from.get(key(e))! } : e)) : entries)
}

export const ledgerPath = (root: string, branch: string) => join(reviewsDirOf(root), ledgerName(branch))
/** Its file, then the one of before names were one-to-one, which `feature/x` and `feature__x` shared: read only when it holds the branch. */
const ledgerPaths = (root: string, branch: string) => LEDGER_PREFIX ? [ledgerPath(root, branch)] : [ledgerPath(root, branch), join(reviewsDirOf(root), `${branch.replace(/[^A-Za-z0-9._-]+/g, '__').replace(/^\.+/, '_')}.decisions.json`)]
/** The branch's ledger, empty when there is none. One that is there but cannot be read throws: taken as empty, the
 *  next write would replace every decision in it. */
export const readLedger = (root: string, branch: string): Promise<Ledger> => updateLedger(root, branch, (l) => migrate(root, l))
/** Every write of a ledger. It is replaced only while it still holds what was read, under a lock between processes (writeOver);
 *  when another process wrote it meanwhile, `change` runs again on that one. The same ledger back from `change` writes nothing. */
async function updateLedger(root: string, branch: string, change: (l: Ledger) => Promise<Ledger>): Promise<Ledger> {
  const file = ledgerPath(root, branch)
  for (let tries = 0; tries < SAVE_TRIES; tries++) {
    // Read before the ledger itself is: one written in between is told by it.
    const raw = await readFile(file, 'utf8').catch(() => undefined) // storedLedger says why it cannot be read
    const l = await storedLedger(root, branch)
    const next = await change(l)
    if (next === l) return l
    const end = await writeOver(join(await realReviewsDir(root), ledgerName(branch)), raw, JSON.stringify(next, null, 2) + '\n')
    if (end === 'saved') return next
    if (end === 'held') break
  }
  throw new Error(`nothing was saved to the decision ledger ${file}: other programs are saving it at the same time; try again in a few seconds`)
}
async function storedLedger(root: string, branch: string): Promise<Ledger> {
  const own = ledgerPath(root, branch)
  for (const file of ledgerPaths(root, branch)) {
    const l = await ledgerFile(file)
    if (l?.branch === branch) return l
    if (l && file === own) throw unreadable(file, `it is not the ledger of ${branch}`)
  }
  return emptyLedger(branch)
}
const unreadable = (file: string, why: string) => new Error(`the decision ledger ${file} cannot be read (${why}); repair it, or delete it to start over`)
/** A ledger file as written (entries checked), undefined when there is none. */
async function ledgerFile(file: string, history = false): Promise<Ledger | undefined> {
  const raw = await lstat(file).then((st) => {
    if (!st.isFile()) throw new Error('expected a regular file')
    return readFile(file, 'utf8')
  }).catch((e: Error & { code?: string }) => {
    if (e.code === 'ENOENT' || e.code === 'ENAMETOOLONG') return undefined // a long branch's old name never was a file
    throw unreadable(file, e.message)
  })
  if (raw === undefined) return undefined
  let l: Ledger | null
  try {
    l = JSON.parse(raw) as Ledger | null
  } catch (e) {
    throw unreadable(file, (e as Error).message)
  }
  const valid = (e: LedgerEntry) => e && [e.id, e.file, e.title, e.at].every((value) => typeof value === 'string')
  if (!l || typeof l.branch !== 'string' || !Array.isArray(l.entries) || (!history && !l.entries.every((e) => valid(e) && typeof e.commit === 'string'))) throw unreadable(file, 'it is not a decision ledger')
  const entries = history ? l.entries.filter((e) => valid(e) && Number.isFinite(e.line) && (e.state === 'dismissed' || e.state === 'chosen') && [e.reason, e.text, e.choice, e.undoneAt].every((value) => value === undefined || typeof value === 'string')) : l.entries
  return { ...emptyLedger(l.branch), entries, ...(Array.isArray(l.migrated) ? { migrated: l.migrated.filter((m) => typeof m === 'string') } : {}), ...(l.dropped && typeof l.dropped === 'object' ? { dropped: Object.fromEntries(Object.entries(l.dropped).filter(([, at]) => typeof at === 'string')) } : {}) }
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
    copies ??= (await reviewCopies(root)).filter((review) => !review.branch || review.branch === l.branch)
    const ids = new Set(from.entries.map((e) => e.id))
    const settled = copies.flatMap(settledOf).filter((x) => ids.has(x.id) && dated(x.at))
    next = { ...addEntries(next, (await marker(root))(from.entries.filter((e) => !takenBack(copies!, e))), settled, await datesOf(root, [...next.entries, ...from.entries])).ledger, migrated: [...(next.migrated ?? []), old] }
  }
  return next
}
/** Whether a copy of the entry's review took the decision back since (settledOf), or, when none says when, whether a copy has it
 *  undecided and none has the dismissal or choice. */
function takenBack(copies: Review[], e: LedgerEntry): boolean {
  const same = copies.filter((r) => e.id === entryId(r, { id: e.findingId }))
  const gone = same.flatMap(settledOf).filter((x) => x.id === e.id)
  return gone.some((x) => dated(x.at) && compareSaid(x, said(e)) > 0) || (gone.some((x) => !dated(x.at)) && !same.some((r) => entriesOf(r, '').some((x) => x.id === e.id)))
}
/** Every review in the reviews folder (only the files `own` names, when given), with its id or else its file name, as a ledger keys it. */
async function reviewCopies(root: string, own?: Set<string>): Promise<Review[]> {
  const dir = reviewsDirOf(root)
  const read = (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isFile() && entry.name.endsWith(REVIEW_EXT) && (!own || own.has(entry.name))).map(async ({ name }) => {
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
    Promise.all(files.filter((f) => f.isFile() && f.name.startsWith(LEDGER_PREFIX) && f.name.endsWith('.decisions.json')).map((f) => ledgerFile(join(dir, f.name), true).catch(() => undefined)))
  ])
  const owners = new Map<string, Promise<string | undefined>>()
  await Promise.all(copies.map(async (r) => {
    const head = r.repo?.head
    if (r.branch || !head || head === 'HEAD') return
    const owner = owners.get(head) ?? branchOf(root, r).catch(() => undefined)
    owners.set(head, owner)
    r.branch = await owner
  }))
  const withdrawn = new Map<string, number>()
  const key = (branch: string | undefined, id: string) => `${branch ?? ''}\0${id}`
  const remember = (branch: string | undefined, id: string, at: string) => {
    const k = key(branch, id)
    const stamp = time(at)
    if (stamp > (withdrawn.get(k) ?? -Infinity)) withdrawn.set(k, stamp)
  }
  for (const r of copies) if (r.status !== 'open') for (const { id, at } of settledOf(r)) remember(r.branch, id, at)
  for (const l of ledgers) if (l) for (const [id, at] of Object.entries(l.dropped ?? {})) remember(l.branch, id, at)
  const visible = (branch: string | undefined, id: string, at: string, accepted = false) => {
    const back = withdrawn.get(key(branch, id))
    return back === undefined || (accepted ? time(at) >= back : time(at) > back)
  }
  const fromReviews = copies.flatMap((r) => r.findings.filter(nearby).flatMap((f) => {
    const d = f.decision
    const id = entryId(r, f)
    const when = decidedAt(f)
    return d && visible(r.branch, id, when, d.state === 'accepted' && !d.choice) ? [{ id, title: f.title, state: d.state, line: f.line, date: d.at, when, ...(d.reason ? { reason: d.reason } : {}), ...(d.text || d.choice ? { text: d.text || d.choice! } : {}) }] : []
  }))
  const fromLedgers = ledgers.flatMap((l) => (l?.entries ?? []).filter((e) => nearby({ file: e.file, line: e.line }) && visible(l?.branch, e.id, since(e))).map((e) => ({
    id: e.id, title: e.title, state: e.state === 'chosen' ? 'accepted' as const : 'dismissed' as const, line: e.line, date: e.at, when: since(e),
    ...(e.reason ? { reason: e.reason } : {}), ...(e.text || e.choice ? { text: e.text || e.choice! } : {})
  })))
  const records = [...fromReviews, ...fromLedgers].sort((a, b) => time(b.when) - time(a.when))
  const seen = new Set<string>()
  return records.filter(({ id }) => {
    if (seen.has(id)) return false
    seen.add(id)
    return true
  }).slice(0, 8)
    .map(({ id: _id, when: _when, title, text, ...rest }) => ({ ...rest, title: title.slice(0, 300), ...(text ? { text: text.slice(0, 500) } : {}) }))
}

/** What the person decided and wrote in the reviews of this repository, over all its worktrees, newest first: the last word of 100
 *  findings, as handed over. `repos`: the GitHub repositories of its remotes. `change`: the PR or branch, to tell one change's remarks from a habit.
 *  `finding`: the agent's title. `said`: only what the person typed. Read only. */
export async function ownRemarks(root: string, repos: Set<string>) {
  const trees = (await git(root, ['worktree', 'list', '--porcelain', '-z'])).split('\0').flatMap((l) => (l.startsWith('worktree ') ? [l.slice(9)] : []))
  const found = new Map<string, { change: string; at: string; file: string; finding?: string; state?: 'accepted' | 'dismissed'; reason?: DismissReason; choice?: string; said?: string[] }>()
  for (const dir of new Set([root, ...trees])) {
    // A file that git has comes from whoever committed it, so only untracked ones are the person's. git never looks behind a link
    // or into a submodule. A disk may take `.Orca`, or an accent written another way, for the same path while git does not: so no name counts that git has anywhere.
    const [others, tracked] = await Promise.all([['--others', '-z', '--', '.orca/reviews'], ['-z', '--', `:(top,icase)*${REVIEW_EXT}`]].map(async (args) => (await git(dir, ['ls-files', ...args])).split('\0').map((path) => basename(path)))).catch(() => [[], []])
    const theirs = new Set(tracked!.map(plain))
    for (const r of await reviewCopies(dir, new Set(others!.filter((name) => !theirs.has(plain(name)))))) {
      // A PR of another repository may be reviewed from this folder.
      if (r.github && !repos.has(`${r.github.owner}/${r.github.repo}`.toLowerCase())) continue
      const change = r.github ? `https://github.com/${r.github.owner}/${r.github.repo}/pull/${r.github.number}` : (r.branch ?? r.repo?.head ?? 'HEAD')
      const add = (id: string, x: { file: string; title?: string }, texts: (string | undefined)[], at: string, d?: Finding['decision']) => {
        const said = [...new Set(texts.flatMap((s) => (s?.trim() ? [s.trim().slice(0, 500)] : [])))].slice(-5)
        const key = `${r.id}/${id}`
        if ((!d && !said.length) || time(at) <= time(found.get(key)?.at ?? '')) return
        found.set(key, { change, at, file: x.file, ...(x.title ? { finding: x.title.slice(0, 300) } : {}), ...(d ? { state: d.state } : {}), ...(d?.reason ? { reason: d.reason } : {}), ...(d?.choice ? { choice: d.choice } : {}), ...(said.length ? { said } : {}) })
      }
      for (const f of r.findings) {
        const d = f.decision && handedOver(r, f) ? f.decision : undefined
        const own = f.thread.filter((e) => e.from === 'human')
        add(f.id, f, [...own.map((e) => e.text), d?.text], [d?.at, ...own.map((e) => e.at)].reduce<string>((a, b) => (b && !(time(a) >= time(b)) ? b : a), ''), d)
      }
      for (const n of r.notes) add(n.id, { file: n.file }, [n.text], n.at)
    }
  }
  return [...found.values()].sort((a, b) => time(b.at) - time(a.at)).slice(0, 100)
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
 *  changes it. Only the changes go to the write, made on the ledger as it is on disk then (updateLedger): entries another writer added
 *  since the first read stay, and one it dropped stays dropped. */
async function fold(root: string, branch: string, entries: LedgerEntry[], settled: Settled[], aliases: LedgerAlias[] = []): Promise<{ ledger: Ledger; added: number }> {
  const original = await readLedger(root, branch)
  const ledger = await rekey(root, original, aliases)
  const dates = await datesOf(root, [...ledger.entries, ...entries])
  const next = addEntries(ledger, entries, settled, dates)
  if (!next.added && ledger === original) return { ledger, added: 0 }
  const known = new Map(ledger.entries.map((e) => [e.id, e]))
  const fresh = next.ledger.entries.filter((e) => known.get(e.id) !== e)
  await realReviewsDir(root)
  await excludeReviews(root)
  let added = 0
  const saved = await updateLedger(root, branch, async (l) => {
    const latest = await migrate(root, l)
    const keyed = await rekey(root, latest, aliases)
    const out = addEntries(keyed, fresh, settled, dates)
    added = out.added
    return added || keyed !== latest ? out.ledger : latest
  })
  return { ledger: saved, added }
}

/** Prefer where the branch pointed when the decision was made, before a later amend or rebase. */
async function stampEntries(root: string, branch: string, entries: LedgerEntry[], saved: Ledger): Promise<LedgerEntry[]> {
  const known = new Map(saved.entries.map((e) => [e.id, e]))
  const fresh: LedgerEntry[] = []
  let ref: string | undefined
  let tip = ''
  for (const e of entries) {
    const old = known.get(e.id)
    if (old && unchanged(old, e) && !e.commit) {
      if (time(since(e)) > time(since(old))) fresh.push({ ...old, undoneAt: e.undoneAt })
      continue
    }
    if (old && compareSaid(said(old), said(e)) >= 0 && !unchanged(old, e)) continue
    if (e.commit) {
      fresh.push(e)
      continue
    }
    if (ref === undefined) {
      ref = await tipRef(root, branch)
      tip = branch === 'HEAD' ? (await checkout(root)).commit : await refCommit(root, ref)
    }
    const then = tip && lineOf(await git(root, ['log', '-g', '-1', '--format=%H', `--before=${e.at}`, ref, '--']))
    fresh.push({ ...e, commit: then || tip || 'HEAD' })
  }
  return fresh
}
/** A PR opened by URL (GitHub only, no checkout) is of no local branch: its decisions stay out of every branch's
 *  ledger, and no branch's ledger drops its findings. */
export const onBranch = (r: Pick<Review, 'repo' | 'github'>) => !!r.repo || !r.github

const missing = (e: Error & { code?: string }) => e.code === 'ENOENT'
const folderNames = (dir: string) => readdir(dir).catch((e) => {
  if (missing(e)) return []
  throw e
})
export async function recordDecisions(root: string, review: Review): Promise<{ added: number }> {
  if (!onBranch(review)) return { added: 0 }
  const branch = await branchOf(root, review)
  if (!branch) throw new Error(`the review does not say which branch it was made on (${review.repo ? `its head is ${review.repo.head}` : 'it names no head'}), and the checkout may be on another by now`)
  const own = await readLedger(root, branch)
  const entries = await stampEntries(root, branch, (await marker(root))(entriesOf(review, commitOf(review) ?? '')), own)
  return fold(root, branch, entries, settledOf(review), [review])
}

const reviewKey = (id: string) => id.split('/', 1)[0]!

async function readReviews(dir: string, names: string[], branch: string, warnings: string[]) {
  const reviews: Review[] = []
  const bad = new Set<string>()
  for (const name of names.filter((n) => n.endsWith(REVIEW_EXT))) {
    const file = join(dir, name)
    const filename = name.slice(0, -REVIEW_EXT.length)
    let id: string | undefined
    try {
      if (!(await lstat(file)).isFile()) continue
      const raw = await readFile(file, 'utf8')
      if (isPrForm(raw) || welcomeWorkspace(raw)) continue
      const parsed = parseReview(raw)
      if (!parsed.ok) {
        try {
          const data = JSON.parse(raw)
          if (data && typeof data === 'object' && !Array.isArray(data) && data.branch === branch) {
            if (data.id === undefined) id = filename
            else if (typeof data.id === 'string' && REVIEW_ID_RE.test(data.id)) id = data.id
          }
        } catch {
          // A file whose branch is unknown cannot exclude any branch's decisions.
        }
        throw new Error(parsed.errors.join(', '))
      }
      if (onBranch(parsed.review)) reviews.push({ ...parsed.review, id: parsed.review.id ?? filename })
    } catch (e) {
      if (id !== undefined) bad.add(id)
      warnings.push(`the review ${file} cannot be read: ${(e as Error).message}`)
    }
  }
  return { reviews, bad }
}

/** Catch up only the requested ledger, using submitted copies of reviews of its branch. `from`: another checkout of the repository,
 *  where the earlier round is: its decisions on the branch are taken over, so the rounds after this one have them too. */
export async function syncedLedger(root: string, branch: string, from?: string): Promise<Ledger & { unread?: string[] }> {
  const own = await readLedger(root, branch)
  const dir = reviewsDirOf(root)
  const unread: string[] = []
  const mark = await marker(root, unread)
  const { reviews, bad } = await readReviews(dir, await folderNames(dir), branch, unread)
  const entries: LedgerEntry[] = []
  const settled: Settled[] = []
  const aliases: LedgerAlias[] = []
  if (from && from !== root) {
    const there = await syncedLedger(from, branch).catch((e: Error) => ({ ...emptyLedger(branch), unread: [e.message] }))
    entries.push(...there.entries)
    settled.push(...Object.entries(there.dropped ?? {}).map(([id, at]) => ({ id, at })))
    unread.push(...(there.unread ?? []))
  }
  for (const review of reviews) {
    if (review.status === 'open') continue
    const saved = mark(entriesOf(review, commitOf(review) ?? ''))
    try {
      if (await branchOf(root, review) !== branch) continue
      entries.push(...saved)
      settled.push(...settledOf(review))
      if (review.ledgerFrom) aliases.push(review)
    } catch (e) {
      unread.push((e as Error).message)
    }
  }
  let l = own
  try {
    const fresh = await stampEntries(root, branch, entries, own)
    l = (await fold(root, branch, fresh, settled, aliases)).ledger
  } catch (e) {
    unread.push((e as Error).message)
    l = addEntries(own, [], settled).ledger
  }
  const undated = new Set(settled.filter((x) => !dated(x.at) && !entries.some((e) => e.id === x.id)).map((x) => x.id))
  if (l.entries.some((e) => undated.has(e.id))) unread.push('a take-back has no recorded time; its finding stays visible')
  return { ...l, entries: mark(l.entries.filter((e) => !bad.has(reviewKey(e.id)) && !undated.has(e.id))), ...(unread.length ? { unread: [...new Set(unread)] } : {}) }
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
async function placeOf(root: string, e: LedgerEntry, head: string | undefined, diffs: Diffs, warnings?: Set<string>): Promise<{ changed: boolean; at: [number, number][] }> {
  if (!/^[0-9a-f]{7,64}$/.test(e.commit) || !isRepoPath(e.file)) return { changed: false, at: [[e.line, e.line]] }
  const read = () => git(root, [...DIFF, '-U0', e.commit, ...(isSafeRef(head) ? [head] : []), '--', literal(e.file)]).catch((e: Error) => {
    warnings?.add(e.message)
    return undefined
  })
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
export async function decidedBefore(root: string, l: Ledger, f: Pick<Finding, 'file' | 'line' | 'title' | 'shortTitle' | 'quote'>, heads: (string | undefined)[], diffs: Diffs = new Map(), tree?: string, warnings?: Set<string>): Promise<{ entry: LedgerEntry; match: 'same' | 'changed' | 'similar' } | undefined> {
  let here: LedgerEntry | undefined
  let near: LedgerEntry | undefined
  for (const entry of l.entries.filter((e) => e.file === f.file).sort((a, b) => compareSaid(said(b), said(a)) || (a.id < b.id ? -1 : 1))) {
    const equal = foldTitle(entry.title) === foldTitle(f.title)
    const quoted = sameText(entry.quote, f.quote) // an imported finding has no quote: then the line alone is the place
    const alike = equal || sameSymptom({ file: entry.file, title: entry.title }, { file: f.file, title: f.title })
    if (!quoted && !alike) continue // no row can match: no diff to read
    const places = await Promise.all(heads.map((h) => placeOf(root, entry, h ?? tree, diffs, warnings)))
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
  /** The file git has that this decision came in, from the workspace: it came with the branch. */
  tracked?: string
}
/** An entry's time for newest wins (decidedAt), and the entry as compareSaid takes it. */
const since = (e: LedgerEntry) => e.undoneAt ?? e.at
const said = (e: LedgerEntry): Said => ({ ...e, at: since(e) })
export type Ledger = { schema: 'orca-review-decisions/1'; branch: string; entries: LedgerEntry[]; migrated?: string[]; /** Findings last accepted or undecided, by entry id, and when, with or without an entry then: a copy of the review that still holds the older decision does not bring it back. */ dropped?: Record<string, string> }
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

/** The one place a ledger's entries change (recordDecisions, syncedLedger): by id the newest say wins (compareSaid), in
 *  whatever order they come, whether an entry, a `settled` finding or an earlier drop. A dated settled finding is kept in `dropped`
 *  with no entry to drop too: an older copy's dismissal may come later. `added` counts every change.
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
  let added = 0
  for (const [id, at] of latest) {
    const was = have.get(id)
    if (!dated(at) || (was ? compareSaid({ at }, said(was)) < 0 : time(at) <= time(dropped[id]))) continue
    have.delete(id)
    dropped[id] = at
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

/** Reviews other tools already wrote, as review_create input, so nobody retypes them:
 *  - a self-review `10_report.json` (schema `self-review-report/1`),
 *  - Claude Code code-review findings ({ file, line, summary, failure_scenario, severity, verdict, category }).
 *  Pure: the MCP server and the worker's palette command read the file and create the review. */

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
const hasBasis = (v: unknown) => isObj(v) && !!(str(v.quote) || str(v.ref))
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : s) // never half an emoji
const clip = (s: string, n = SUMMARY_MAX) => cut(s.replace(/\s+/g, ' ').trim(), n)

/** What review_create takes, as far as an import fills it. */
export type CreateInput = {
  title: string
  summary?: string
  verdict?: string
  repo?: { base: string; head: string }
  scale: Level[]
  findings: Obj[]
}
export type Imported = { source: 'self-review' | 'code-review'; input: CreateInput; skipped: string[] }

export const SELF_REVIEW_SCALE: Level[] = [
  { id: 'red', label: '🔴', rank: 0, tone: 'critical' },
  { id: 'yellow', label: '🟡', rank: 1, tone: 'caution' },
  { id: 'green', label: '🟢', rank: 2, tone: 'minor' },
  { id: 'none', label: '—', rank: 3, tone: 'neutral' }
]
export const CODE_REVIEW_SCALE: Level[] = [
  { id: 'important', label: 'important', rank: 0, tone: 'critical' },
  { id: 'nit', label: 'nit', rank: 1, tone: 'minor', batch: true },
  { id: 'pre_existing', label: 'pre-existing', rank: 2, tone: 'info', batch: true }
]

const SELF_REVIEW_SCHEMA = 'self-review-report/1'
export function detectImport(data: unknown): Imported['source'] | undefined {
  if (isObj(data) && data.schema === SELF_REVIEW_SCHEMA) return 'self-review'
  const list = Array.isArray(data) ? data : isObj(data) ? data.findings : undefined
  if (Array.isArray(list) && list.every((f) => isObj(f) && typeof f.file === 'string' && typeof f.summary === 'string')) return 'code-review'
  return undefined
}

export function importReview(data: unknown): Imported {
  const source = detectImport(data)
  if (source === 'self-review') return { source, ...fromSelfReview(data as Obj) }
  if (source === 'code-review') return { source, ...fromCodeReview(data) }
  throw new Error('not a self-review 10_report.json (schema self-review-report/1) nor a list of code-review findings ({ file, line, summary, failure_scenario, severity, verdict })')
}

const SECTION_KIND: Record<string, string> = { fix: 'defect', decide: 'decide', note: 'improvement' }

function fromSelfReview(r: Obj): { input: CreateInput; skipped: string[] } {
  const skipped: string[] = []
  const findings: Obj[] = []
  if (!Array.isArray(r.items)) skipped.push('items: not a list')
  for (const it of Array.isArray(r.items) ? r.items : []) {
    if (!isObj(it)) {
      skipped.push('an item that is not an object')
      continue
    }
    const n = it.n
    // Every place it lists with a path and a line: review_create takes the first the diff shows (isPlace), and drops
    // the item when none is.
    const locations = (Array.isArray(it.locations) ? it.locations.filter(isObj) : []).filter((l) => typeof l.path === 'string' && Number.isInteger(l.line))
    const loc = locations[0]
    const title = str(it.title)
    if (!loc || !title) {
      skipped.push(`item ${String(n)}: no location in the code${title ? ` ("${clip(title, 40)}")` : ''}`)
      continue
    }
    const section = String(it.section)
    const sev = typeof it.severity === 'string' ? it.severity : 'none'
    // A decide item needs two options to pick from: without them it is sorted like any other item.
    const options = (Array.isArray(it.options) ? it.options : []).filter(str)
    const kind = (section === 'decide' && options.length < 2 ? undefined : SECTION_KIND[section]) ?? (sev === 'red' || sev === 'yellow' ? 'defect' : 'improvement')
    const fix = isObj(it.fix) ? it.fix : {}
    const ag = isObj(it.agreement) ? it.agreement : {}
    const agreedBy = [ag.codex === true ? 'codex' : '', ag.claudeCode === true ? 'claude-code' : ''].filter(Boolean)
    findings.push({
      // The report's numbers never repeat on a target, so they are stable ids across re-reviews.
      id: `n${String(n)}`,
      file: loc.path,
      line: loc.line,
      // A range end as given (null too): review_create tries the next place on a bad one, and drops the end only when none fits.
      locations: locations.map((l) => ({ path: l.path, line: l.line, ...(l.endLine !== undefined ? { endLine: l.endLine } : {}) })),
      severity: sev,
      kind,
      title,
      summary: clip(title),
      ...(hasBasis(it.basis) ? { basis: it.basis } : {}),
      ...(str(it.background) ? { background: it.background } : {}),
      message: str(it.what) ?? title,
      ...(str(it.consequence) ? { consequence: it.consequence } : {}),
      ...(str(fix.text) ? { suggestion: fix.text } : {}),
      ...(str(it.commentDraft) ? { commentDraft: it.commentDraft } : {}),
      ...(Array.isArray(fix.edits) && fix.edits.length ? { edits: fix.edits } : {}),
      ...(options.length ? { options } : {}),
      confidence: it.isVerified === false ? 'plausible' : 'confirmed',
      ...(agreedBy.length ? { agreedBy } : {})
    })
  }
  const ild = isObj(r.ildukm) ? r.ildukm : undefined
  return {
    input: {
      // Cut to review_create's limits (title 200, summary 2000, verdict 300): one long text must not lose the report.
      title: cut(`self-review — ${str(r.target) ?? 'report'}`, 200),
      ...(str(r.summary) ? { summary: cut(r.summary as string, 2000) } : {}),
      ...(ild && str(ild.verdict) ? { verdict: cut(`${ild.verdict}${str(ild.reason) ? ` — ${ild.reason}` : ''}`, 300) } : {}),
      ...(str(r.base) && str(r.head) ? { repo: { base: r.base as string, head: r.head as string } } : {}),
      scale: SELF_REVIEW_SCALE,
      findings
    },
    skipped
  }
}

function fromCodeReview(data: unknown): { input: CreateInput; skipped: string[] } {
  const list = (Array.isArray(data) ? data : ((data as Obj).findings as unknown[])).filter(isObj)
  const skipped: string[] = []
  const findings: Obj[] = []
  list.forEach((f, i) => {
    const summary = str(f.summary)
    if (!summary || !Number.isInteger(f.line)) return void skipped.push(`finding ${i + 1}: no line`)
    const scenario = str(f.failure_scenario)
    const sev = f.severity === 'important' || f.severity === 'nit' || f.severity === 'pre_existing' ? f.severity : 'important'
    findings.push({
      id: `cc${i + 1}`,
      file: f.file,
      line: f.line,
      locations: [{ path: f.file, line: f.line }],
      severity: sev,
      kind: sev === 'pre_existing' ? 'pre-existing' : 'defect',
      title: summary,
      summary: clip(str(f.short_summary) ?? summary),
      message: scenario ?? summary,
      ...(str(f.commentDraft) ? { commentDraft: f.commentDraft } : {}),
      ...(hasBasis(f.basis) ? { basis: f.basis } : scenario ? { basis: { kind: 'scenario', quote: scenario } } : {}),
      ...(f.verdict === 'CONFIRMED' ? { confidence: 'confirmed' } : f.verdict === 'PLAUSIBLE' ? { confidence: 'plausible' } : {}),
      ...(str(f.category) ? { category: f.category } : {})
    })
  })
  return { input: { title: 'Claude Code code-review', scale: CODE_REVIEW_SCALE, findings }, skipped }
}

/** The review id a self-review gets: of its target, its files' names and texts as read, and the head, so only the same report finds
 *  the review made from it, and a report written again (or of another target that reads the same here) becomes its own. 60
 *  characters before the head, as 다시 리뷰 요청 keeps them, and the head last, which it replaces (worker.ts reviewAgain). */
export const reportId = (target: string, files: { name: string; text: string }[], head: string) =>
  ['self-review', target.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 31), createHash('sha256').update(JSON.stringify([target, ...files.map((f) => [f.name, f.text])])).digest('hex').slice(0, 16), head.replace(/[^0-9a-f]/gi, '').slice(0, 12)].filter(Boolean).join('-')
/** reportId of a `10_report.json`: `report` as parsed from `text`. Anything else is an import that fails. */
export function importId(report: unknown, text: string): string {
  if (!isObj(report) || report.schema !== SELF_REVIEW_SCHEMA) throw new Error(`10_report.json: schema ${JSON.stringify(isObj(report) ? report.schema : undefined) ?? 'missing'}, expected "${SELF_REVIEW_SCHEMA}"`)
  return reportId(String(report.target ?? 'report'), [{ name: '10_report.json', text }], String(report.head ?? ''))
}
