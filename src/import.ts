/** Reviews other tools already wrote, as review_create input, so nobody retypes them:
 *  - a self-review `10_report.json` (schema `self-review-report/1`),
 *  - Claude Code code-review findings ({ file, line, summary, failure_scenario, severity, verdict, category }).
 *  Pure: the MCP server and the worker's palette command read the file and create the review. */
import { createHash } from 'node:crypto'
import { SUMMARY_MAX } from './decisions'
import type { Level } from './format'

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
  for (const it of Array.isArray(r.items) ? r.items : []) {
    if (!isObj(it)) continue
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
