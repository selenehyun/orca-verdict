/** "마지막으로 본 이후": what changed in a review since the person last looked at it. Per person (the
 *  editor keeps `Seen` in orca.storage by review), pure here. Three kinds of new: a fix the agent
 *  attached, an agent answer in a finding's thread, and changed lines outside every finding (from the
 *  worker's `git diff <snapshot>`, where the snapshot is the working tree when the person last looked). */
import type { DiffLine, Finding, Review, ReviewFile } from './format'

export type Seen = {
  at: string
  /** A commit of the working tree then (`git stash create`, or HEAD when it was clean). */
  snap?: string
  /** Per finding: the fix's `at` and how many agent entries its thread had. */
  findings: Record<string, { fixAt?: string; agent: number }>
  /** Outside changes already looked at since `snap`. */
  hunks: string[]
}
export type OutsideChange = { id: string; path: string; line: number; adds: number; dels: number; lines: DiffLine[] }
export type Delta = { fixed: string[]; answered: string[]; outside: OutsideChange[]; lines: number }
export type DeltaItem = { kind: 'finding'; id: string } | { kind: 'outside'; id: string }

const agentEntries = (f: Finding) => f.thread.filter((e) => e.from === 'agent').length
const seenOf = (f: Finding) => ({ ...(f.fix?.at ? { fixAt: f.fix.at } : {}), agent: agentEntries(f) })

export function snapshot(r: Review, at: string, snap?: string): Seen {
  return { at, ...(snap ? { snap } : {}), findings: Object.fromEntries(r.findings.map((f) => [f.id, seenOf(f)])), hunks: [] }
}

/** A short stable id for a changed stretch: its file and its lines. */
function hunkId(path: string, lines: DiffLine[]) {
  let h = 5381
  for (const c of path + '\n' + lines.map((l) => `${l.type[0]}${l.text}`).join('\n')) h = ((h << 5) + h + c.charCodeAt(0)) | 0
  return `${path}:${(h >>> 0).toString(36)}`
}

/** Lines near a finding (its range ± 3) or inside one of its fixes count as that finding's, not outside. */
const NEAR = 3
function inFinding(r: Review, path: string, from: number, to: number) {
  return r.findings.some((f) => {
    if (f.file !== path) return false
    if (from <= (f.endLine ?? f.line) + NEAR && to >= f.line - NEAR) return true
    const fixed = (f.fix?.hunks ?? []).flatMap((h) => h.lines).flatMap((l) => (l.newNo !== undefined && l.type !== 'ctx' ? [l.newNo] : []))
    return fixed.some((n) => n >= from && n <= to)
  })
}

export function deltaOf(r: Review, seen: Seen | undefined, changed: readonly ReviewFile[]): Delta {
  if (!seen) return { fixed: [], answered: [], outside: [], lines: 0 }
  const fixed = r.findings.filter((f) => f.fix?.at && f.fix.at !== seen.findings[f.id]?.fixAt).map((f) => f.id)
  const answered = r.findings.filter((f) => agentEntries(f) > (seen.findings[f.id]?.agent ?? 0)).map((f) => f.id)
  const outside: OutsideChange[] = []
  for (const file of changed)
    for (const h of file.hunks ?? []) {
      const lines = h.lines.filter((l) => l.type !== 'ctx')
      if (!lines.length) continue
      const adds = lines.filter((l) => l.type === 'add')
      // A deletion only has the new-side line it sits before (the header's +N).
      const line = adds[0]?.newNo ?? Number(/\+(\d+)/.exec(h.header)?.[1] ?? 1)
      const end = adds.at(-1)?.newNo ?? line
      const id = hunkId(file.path, lines)
      if (seen.hunks.includes(id) || inFinding(r, file.path, line, end)) continue
      outside.push({ id, path: file.path, line, adds: adds.length, dels: lines.length - adds.length, lines })
    }
  return { fixed, answered, outside, lines: outside.reduce((n, o) => n + o.adds + o.dels, 0) }
}

/** The one key's order: fixed and answered findings in list order, then outside changes by file. */
export function deltaItems(d: Delta, order: readonly string[]): DeltaItem[] {
  const ids = new Set([...d.fixed, ...d.answered])
  return [...order.filter((id) => ids.has(id)).map((id) => ({ kind: 'finding' as const, id })), ...d.outside.map((o) => ({ kind: 'outside' as const, id: o.id }))]
}

/** Looked at: the finding's fix and answers, or one outside change, are no longer new. */
export function markSeen(seen: Seen, r: Review, item: DeltaItem): Seen {
  if (item.kind === 'outside') return seen.hunks.includes(item.id) ? seen : { ...seen, hunks: [...seen.hunks, item.id] }
  const f = r.findings.find((x) => x.id === item.id)
  return f ? { ...seen, findings: { ...seen.findings, [f.id]: seenOf(f) } } : seen
}

export const isEmpty = (d: Delta) => !d.fixed.length && !d.answered.length && !d.outside.length
