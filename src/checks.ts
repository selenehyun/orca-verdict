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

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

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
