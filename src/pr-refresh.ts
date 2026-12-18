// 새로고침 of a PR review whose diff is not the PR head's: the diff and head come from a fresh GitHub build,
// everything the person and agents wrote (findings and their decisions, notes, status, id) stays. Pure: the
// editor swaps the result into the open tab, so its drafts, current finding and scroll are untouched.
import type { Finding, Review } from './format'

/** A diff's identity: paths and every line's type, numbers and text (not fields a newer build may add). */
export const diffKey = (files: Review['files']) =>
  JSON.stringify(files.map((f) => [f.path, f.previousPath ?? '', (f.hunks ?? []).map((h) => h.lines.map((l) => [l.type, l.oldNo ?? 0, l.newNo ?? 0, l.text]))]))

/** Files whose diff differs between the two reviews, added or dropped ones included. */
export function changedFiles(before: Review['files'], after: Review['files']): string[] {
  const was = new Map(before.map((f) => [f.path, diffKey([f])]))
  const now = new Map(after.map((f) => [f.path, diffKey([f])]))
  return [...new Set([...was.keys(), ...now.keys()])].filter((p) => was.get(p) !== now.get(p))
}

/** A finding on a changed file follows its quoted line to the nearest new-side line with that text; else it stays. */
function follow(f: Finding, fresh: Review): Finding {
  const quote = f.quote?.split('\n')[0]?.trim()
  const file = fresh.files.find((x) => x.path === f.file)
  if (!quote || !file?.hunks) return f
  const lines = file.hunks.flatMap((h) => h.lines).filter((l) => l.type !== 'del' && l.newNo !== undefined)
  if (lines.some((l) => l.newNo === f.line && l.text.trim() === quote)) return f
  const at = lines.filter((l) => l.text.trim() === quote).sort((a, b) => Math.abs(a.newNo! - f.line) - Math.abs(b.newNo! - f.line))[0]?.newNo
  if (at === undefined) return f
  const shift = at - f.line
  return { ...f, line: at, ...(f.endLine !== undefined ? { endLine: f.endLine + shift } : {}) }
}

/** The review on the fresh build's diff and head, with its own findings, notes, status and id (a PR-URL review
 *  takes the PR's title and summary too, as opening it again does). */
export function carryReview(old: Review, fresh: Review): { review: Review; changed: string[] } {
  const changed = changedFiles(old.files, fresh.files)
  const moved = new Set(changed)
  return {
    review: { ...old, ...(old.github ? { title: fresh.title, summary: fresh.summary } : {}), files: fresh.files, github: fresh.github, findings: old.findings.map((f) => (moved.has(f.file) ? follow(f, fresh) : f)) },
    changed
  }
}
