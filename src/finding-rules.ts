/** What makes a finding readable, as checks the MCP server runs on what the review agent sends: hard limits
 *  (errors) and soft ones (warnings it gets back). Also which section of the list a finding belongs to.
 *  Pure: shared by the MCP server, the panel model and the tests. Warnings are for the agent, in English. */
import type { Finding, FindingKind, Fix, Review } from './format'

/** The list row and cursor label text (`summary`, stored as `shortTitle`). */
export const SUMMARY_MAX = 60
/** Past these the card stops reading at a glance. */
export const TITLE_SOFT_MAX = 90
export const MESSAGE_SOFT_MAX = 500
/** How far from the given line the flagged text may be found (then the line is corrected). */
export const QUOTE_SEARCH = 20

/** A line reference inside prose: `retry.ts:41`, `L41`, `line 41`, `41번 줄`, `41行目`, `第41行`. */
const LINE_REF = /[\w-]+\.[A-Za-z]{1,5}:\d+|\bL\d+\b|\blines? \d+|\d+\s*번(째)?\s*줄|\d+\s*行目|第\s*\d+\s*行/i
export const hasLineRef = (s: string | undefined) => !!s && LINE_REF.test(s)

/** A title that names the defect instead of what happens: ends in a defect noun, or starts with one. */
const DEFECT_NAME_END = /(누락|없음|부재|미흡|미비|오류|버그|결함|위반|미처리|미사용|부족|문제)[.。]?$|(?:^|\s)(missing|lacks?|bug|issue|violation|problem|error)[.]?$/i
const DEFECT_NAME_START = /^(missing|no|lack of|unused|incorrect|wrong|bad|improper|unhandled|potential)\b/i
export const readsAsDefectName = (title: string) => DEFECT_NAME_END.test(title.trim()) || DEFECT_NAME_START.test(title.trim())

/** Things tools already catch (Never Review): type errors, formatting, lint a fixer fixes, import order. */
const NEVER: [RegExp, string][] = [
  [/\btype ?(error|check)|\bTS\d{4}\b|타입 (에러|오류)|型エラー|类型错误/i, 'a type error (the type checker catches it)'],
  [/\bformat(ting)?\b|\bindent(ation)?\b|trailing (comma|whitespace)|\bwhitespace\b|포맷|들여쓰기|공백|フォーマット|格式/i, 'formatting (the formatter fixes it)'],
  [/\b(es|ox)?lint\b.*\b(--fix|auto-?fix|fixable|fixer)\b|\b(--fix|auto-?fix|fixable)\b.*\blint/i, 'a lint rule with a fixer (the linter fixes it)'],
  [/import[ /](order|sort)|imports? (are |is )?(not )?(sorted|ordered)|import 순서|インポート順|导入顺序/i, 'import order (the linter fixes it)']
]
export function neverReview(f: Pick<Finding, 'title' | 'message'> & { category?: string }): string | undefined {
  const text = `${f.category ?? ''} ${f.title} ${f.message}`
  return NEVER.find(([re]) => re.test(text))?.[1]
}

/** Soft limits: the finding is kept, the agent hears what to write better next time. */
export function softWarnings(f: Pick<Finding, 'id' | 'title' | 'message' | 'background' | 'consequence' | 'suggestion'> & { category?: string }): string[] {
  const at = `finding ${f.id}`
  const out: string[] = []
  if (f.title.length > TITLE_SOFT_MAX) out.push(`${at}: title is ${f.title.length} characters; say in one short sentence what happens if it stays (≤ ${TITLE_SOFT_MAX}).`)
  if (readsAsDefectName(f.title)) out.push(`${at}: title "${f.title}" names the defect; write the consequence instead ("이대로 두면 무슨 일": e.g. "재시도 때 결제가 두 번 나갑니다").`)
  if (f.message.length > MESSAGE_SOFT_MAX) out.push(`${at}: message (무슨 일) is ${f.message.length} characters; keep it to the concrete situation in 1-3 sentences (≤ ${MESSAGE_SOFT_MAX}).`)
  for (const k of ['title', 'background', 'message', 'consequence'] as const)
    if (hasLineRef(f[k])) out.push(`${at}: ${k} has a line number in a sentence; the card shows the place, so say "the flagged line" instead.`)
  const never = neverReview(f)
  if (never) out.push(`${at}: looks like ${never}, which is on the Never Review list; leave it to the tool unless no tool catches it here.`)
  return out
}

/** The list's sections by what the person does, not by severity. Severity only orders inside one. */
export type ActionSection = 'fix' | 'decide' | 'note' | 'outside'
export const kindOf = (f: Pick<Finding, 'kind'>): FindingKind => f.kind ?? 'defect'
export function sectionOf(f: Pick<Finding, 'kind' | 'revisit'>): ActionSection {
  if (f.revisit) return 'decide'
  const k = kindOf(f)
  return k === 'decide' ? 'decide' : k === 'improvement' ? 'note' : k === 'pre-existing' ? 'outside' : 'fix'
}
/** Findings found outside the change are listed, not decided: they never count as left. */
export const needsDecision = (f: Pick<Finding, 'kind'>) => f.kind !== 'pre-existing'
/** A review written with the v4 fields: the list goes by action. Older reviews keep the severity sections. */
export const byAction = (r: Pick<Review, 'findings'>) => r.findings.some((f) => f.kind !== undefined || f.basis !== undefined)
/** The card shows the four parts (배경 / 무슨 일 / 결과 / 고치려면) for a finding that has any of them. */
export const isStructured = (f: Pick<Finding, 'background' | 'consequence' | 'basis' | 'kind'>) => !!(f.background || f.consequence || f.basis || f.kind)

/** Fix hunks nobody explained (null) or that serve no finding (a reason only): the card marks them, the cursor points there. */
export function looseHunks(fix: Pick<Fix, 'hunks' | 'notes'> | undefined): number[] {
  if (!fix?.notes) return []
  return fix.hunks.flatMap((_, i) => (!fix.notes![i]?.findingId ? [i] : []))
}
