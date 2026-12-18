/** The decision ledger on disk and the git questions it asks. Node only: the worker and the MCP server. */
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { isSafeRef, parseUnifiedDiff } from './git'
import { isRepoPath, parseReview, type Review } from './format'
import { addEntries, emptyLedger, entriesOf, ledgerName, type Ledger, type LedgerEntry } from './ledger'

const git = (cwd: string, args: string[]) =>
  new Promise<string>((resolve, reject) =>
    execFile('git', ['-C', cwd, ...args], { maxBuffer: 16 * 1024 * 1024 }, (e, out) => (e ? reject(new Error(`git ${args[0]} failed: ${e.message}`)) : resolve(out)))
  )

export const reviewsDirOf = (root: string) => join(root, '.orca', 'reviews')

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
  const [out, prefix] = await Promise.all([git(root, ['rev-parse', '--git-path', 'info/exclude']), git(root, ['rev-parse', '--show-prefix'])].map((p) => p.then((s) => s.trim(), () => undefined)))
  if (!out || prefix === undefined) return
  // Already ignored by any rule (.orca/, a .gitignore, an earlier run): nothing to add.
  if (await git(root, ['check-ignore', '-q', '--no-index', '.orca/reviews/x.orcareview']).then(() => true, () => false)) return
  const file = resolve(root, out)
  const text = await readFile(file, 'utf8').catch(() => '')
  await mkdir(dirname(file), { recursive: true })
  // Appended, never rewritten: a concurrent writer can at worst add the line twice. A workspace below the repo's top gets its own path.
  await appendFile(file, `${text && !text.endsWith('\n') ? '\n' : ''}${prefix}.orca/reviews/\n`)
}
/** The workspace's branch; a detached HEAD falls back to the review's head ref. */
export async function branchOf(root: string, fallback?: string): Promise<string> {
  const b = (await git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => '')).trim()
  return b && b !== 'HEAD' ? b : fallback && isSafeRef(fallback) ? fallback : 'HEAD'
}
export const headOf = async (root: string) => (await git(root, ['rev-parse', 'HEAD']).catch(() => '')).trim()

export const ledgerPath = (root: string, branch: string) => join(reviewsDirOf(root), ledgerName(branch))
export async function readLedger(root: string, branch: string): Promise<Ledger> {
  const raw = await readFile(ledgerPath(root, branch), 'utf8').catch(() => '')
  if (!raw) return emptyLedger(branch)
  try {
    const l = JSON.parse(raw) as Ledger
    return Array.isArray(l.entries) ? { ...emptyLedger(branch), entries: l.entries.filter((e) => e && typeof e.file === 'string' && typeof e.title === 'string') } : emptyLedger(branch)
  } catch {
    return emptyLedger(branch)
  }
}
async function writeLedger(root: string, l: Ledger): Promise<void> {
  const file = ledgerPath(root, l.branch)
  await mkdir(reviewsDirOf(root), { recursive: true })
  await excludeReviews(root)
  const tmp = `${file}.${randomUUID()}.tmp`
  await writeFile(tmp, JSON.stringify(l, null, 2) + '\n', { flag: 'wx' })
  await rename(tmp, file)
}

/** Adds a submitted review's dismissals and choices to its branch's ledger, with HEAD as the decision commit. */
export async function recordDecisions(root: string, review: Review): Promise<{ branch: string; added: number }> {
  const branch = await branchOf(root, review.repo?.head)
  const entries = entriesOf(review, (await headOf(root)) || 'HEAD')
  if (!entries.length) return { branch, added: 0 }
  const { ledger, added } = addEntries(await readLedger(root, branch), entries)
  if (added) await writeLedger(root, ledger)
  return { branch, added }
}

/** The ledger after catching up with every submitted review in the reviews folder (the person may have
 *  finished one that no tool has read since). */
export async function syncedLedger(root: string, branch: string): Promise<Ledger> {
  const dir = reviewsDirOf(root)
  let ledger = await readLedger(root, branch)
  let added = 0
  const head = (await headOf(root)) || 'HEAD'
  for (const name of (await readdir(dir).catch(() => [])).filter((n) => n.endsWith('.orcareview'))) {
    const parsed = parseReview(await readFile(join(dir, name), 'utf8').catch(() => ''))
    if (!parsed.ok || parsed.review.status === 'open') continue
    const r = parsed.review
    // Another branch's review (its head names a branch other than this one) is not this ledger's.
    const h = r.repo?.head
    if (h && h !== branch && h !== 'HEAD' && !/^[0-9a-f]{7,64}$/.test(h)) continue
    const next = addEntries(ledger, entriesOf({ ...r, id: r.id ?? name.slice(0, -'.orcareview'.length) }, head))
    ledger = next.ledger
    added += next.added
  }
  if (added) await writeLedger(root, ledger)
  return ledger
}

/** Whether the decided place changed since the decision: the working tree's diff of the file from the
 *  decision commit touches the lines around it, or a changed line holds the flagged text. */
export async function placeChanged(root: string, e: Pick<LedgerEntry, 'commit' | 'file' | 'line' | 'quote'>): Promise<boolean> {
  if (!/^[0-9a-f]{7,64}$/.test(e.commit) || !isRepoPath(e.file)) return false
  const out = await git(root, ['diff', '--no-color', '--no-ext-diff', '-U0', e.commit, '--', e.file]).catch(() => '')
  const hunks = parseUnifiedDiff(out).flatMap((f) => f.hunks ?? [])
  const near = (n?: number) => n !== undefined && Math.abs(n - e.line) <= 3
  const quote = e.quote?.trim()
  return hunks.some((h) => {
    const m = /^@@ -(\d+)(?:,(\d+))?/.exec(h.header)
    const start = Number(m?.[1] ?? 0)
    const len = m?.[2] === undefined ? 1 : Number(m[2])
    const overlaps = start - 3 <= e.line && e.line <= start + Math.max(len, 1) + 3
    return overlaps || h.lines.some((l) => near(l.oldNo) || (!!quote && l.text.includes(quote)))
  })
}
