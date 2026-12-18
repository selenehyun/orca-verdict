/** The decision ledger: what the person dismissed or chose on a branch, so the next review on it does not
 *  raise the same thing again. Kept per branch in `<workspace>/.orca/reviews/<branch>.decisions.json`
 *  (beside the reviews: the MCP server reads it, and it cannot read plugin storage). Pure; the file and
 *  git work is in ledger-io.ts. */
import type { DismissReason, Finding, Review } from './format'
import { repeatsCard } from './cursor/interact'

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
  /** HEAD when the decision was recorded: a re-review diffs the file from here. */
  commit: string
  at: string
}
export type Ledger = { schema: 'orca-review-decisions/1'; branch: string; entries: LedgerEntry[] }
export const emptyLedger = (branch: string): Ledger => ({ schema: 'orca-review-decisions/1', branch, entries: [] })

/** A file name for the branch: `feature/x` → `feature__x.decisions.json`. */
export const ledgerName = (branch: string) => `${branch.replace(/[^A-Za-z0-9._-]+/g, '__').replace(/^\.+/, '_')}.decisions.json`

/** The submitted decisions a ledger keeps: dismissals and options picked (accepting is not a decision to remember). */
export function entriesOf(r: Pick<Review, 'id' | 'title' | 'findings'>, commit: string): LedgerEntry[] {
  return r.findings.flatMap((f) => {
    const d = f.decision
    if (!d?.submitted || (d.state !== 'dismissed' && !d.choice)) return []
    return [
      {
        id: `${r.id ?? r.title}/${f.id}`,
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
        at: d.at
      }
    ]
  })
}

/** Adds entries it does not have yet. An entry already recorded keeps its commit (the one at decision time). */
export function addEntries(l: Ledger, entries: LedgerEntry[]): { ledger: Ledger; added: number } {
  const have = new Map(l.entries.map((e) => [e.id, e]))
  let added = 0
  for (const e of entries) {
    const old = have.get(e.id)
    if (old && old.at === e.at) continue
    have.set(e.id, old ? { ...e, commit: old.commit } : e)
    added++
  }
  return { ledger: { ...l, entries: [...have.values()] }, added }
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
/** The same defect: the same file and the same symptom; line numbers do not matter. The symptom is the
 *  same when the flagged line's text is, or when either title/summary repeats the other. */
export function sameSymptom(e: Pick<LedgerEntry, 'file' | 'title' | 'summary' | 'quote'>, f: Pick<Finding, 'file' | 'title' | 'shortTitle' | 'quote'>): boolean {
  if (e.file !== f.file) return false
  if (e.quote && f.quote && norm(e.quote) === norm(f.quote)) return true
  const mine = [e.title, e.summary ?? ''].filter(Boolean)
  const theirs = [f.title, f.shortTitle ?? ''].filter(Boolean)
  return theirs.some((x) => repeatsCard(x, mine)) || mine.some((x) => repeatsCard(x, theirs))
}

/** The newest entry for this finding's symptom, if any. */
export function matchEntry(l: Ledger, f: Pick<Finding, 'file' | 'title' | 'shortTitle' | 'quote'>): LedgerEntry | undefined {
  return l.entries.filter((e) => sameSymptom(e, f)).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))[0]
}
