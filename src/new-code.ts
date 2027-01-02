/** Potential issues in new code: what the frame and the worker share. What the AI is asked is in `new-code-method.ts`.
 *  Pure: no DOM, no `orca`, no Node. */
import type { ReviewFile } from './format'
import { behaviorCacheKey, CHECK_BUDGET_BYTES, type CheckHunk, hunkId, isCheckSource, TEST } from './pr-digest'

export const NEW_CODE_SETTING = 'newCodeMarks'
export const MARKS_MAX = 3
/** The languages it was measured on. */
export const MEASURED = /\.(ts|tsx|js|jsx|mjs|cjs|svelte|vue)$/
export const CHANGELOG = /CHANGELOG|changeset/i

/** `code`: the added line as it is. `evidence`: the line the claim rests on, and where that is. */
export type NewCodeMark = { path: string; line: number; code: string; claim: string; evidence: string; from: { path: string; line?: number } }
/** Lines this pull request adds to documents. */
export type DocLines = { path: string; lines: [number, string][] }
export type NewCodeInput = { hunks: CheckHunk[]; docs: DocLines[] }

const DOCS_SENT = 16_000
/** What the AI is asked about; undefined when the pull request adds no code in a measured language. */
export function newCodeInput(files: ReviewFile[]): NewCodeInput | 'tooLarge' | undefined {
  const source = files.filter((f) => f.hunks?.length && (isCheckSource(f.path) || (TEST.test(f.path) && MEASURED.test(f.path))))
  if (!source.some((f) => MEASURED.test(f.path) && !TEST.test(f.path) && f.hunks!.some((h) => h.lines.some((l) => l.type === 'add')))) return
  const hunks = source.flatMap((f) => f.hunks!.map((h, i): CheckHunk => ({
    hunk: hunkId(f.path, i), header: h.header, lines: h.lines.map((l) => [l.type === 'add' ? '+' : l.type === 'del' ? '-' : ' ', l.text])
  })))
  if (!fits(hunks)) return 'tooLarge'
  let room = DOCS_SENT
  const docs = files.filter((f) => /\.mdx?$/.test(f.path) && !CHANGELOG.test(f.path)).map((f) => ({
    path: f.path, lines: (f.hunks ?? []).flatMap((h) => h.lines).flatMap((l): [number, string][] => l.type === 'add' && l.newNo && l.text.trim().length > 20 && (room -= l.text.length + 20) > 0 ? [[l.newNo, l.text]] : [])
  }))
  return { hunks, docs }
}
export const fits = (hunks: CheckHunk[]) => new TextEncoder().encode(JSON.stringify(hunks)).length <= CHECK_BUDGET_BYTES
export const newCodeKey = (identity: string) => behaviorCacheKey(identity, 'new-code-marks:v1')

/** The marks whose line is in the diff as an added line, word for word: of an answer, of storage, and before each drawing. */
export function marksOn(raw: unknown, lineAt: (path: string, line: number) => string | undefined): NewCodeMark[] {
  return (Array.isArray(raw) ? raw as Partial<NewCodeMark>[] : []).filter((m): m is NewCodeMark =>
    !!m && typeof m.path === 'string' && typeof m.line === 'number' && typeof m.claim === 'string' && !!m.claim && typeof m.evidence === 'string' && typeof m.from?.path === 'string' &&
    typeof m.code === 'string' && lineAt(m.path, m.line) === m.code).slice(0, MARKS_MAX)
}
export const addedLine = (files: ReviewFile[]) => (path: string, line: number) =>
  files.find((f) => f.path === path)?.hunks?.flatMap((h) => h.lines).find((l) => l.type === 'add' && l.newNo === line)?.text
