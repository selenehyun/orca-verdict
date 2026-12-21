/** A review file's hunks as the two texts Monaco's diff editor compares, plus the maps between real file
 *  line numbers and model lines. Pure: the editor and its tests share it. */
import { fileStatus, type Finding, type ReviewFile } from './format'

export type Sides = {
  original: string
  modified: string
  /** Real line number per model line (index = model line - 1); undefined on hunk header lines. */
  oldNos: (number | undefined)[]
  newNos: (number | undefined)[]
  /** Model lines holding a hunk header, the same on both sides. */
  headers: number[]
  /** [original, modified] model lines that are the same line on both sides (hunk headers and context), in
   *  order: split view lines these up, so a card or a wrapped line on one side never paints over the other. */
  pairs: [number, number][]
}

/** Hunks are joined without the unchanged lines between them (the review does not carry those); each hunk
 *  starts with its `@@` header as an identical line on both sides so the jump in numbers is visible.
 *  A deleted file has nothing on the new side: its old lines go on the modified side, numbered by their
 *  old line numbers (the numbers its findings use), so it shows as one full-width editor like a new file. */
export function buildSides(file: ReviewFile): Sides {
  if (fileStatus(file) === 'deleted') {
    return buildSides({ ...file, status: 'added', hunks: file.hunks?.map((h) => ({ ...h, lines: h.lines.map((l) => ({ type: 'add' as const, newNo: l.oldNo, text: l.text })) })) })
  }
  const orig: string[] = []
  const mod: string[] = []
  const s: Sides = { original: '', modified: '', oldNos: [], newNos: [], headers: [], pairs: [] }
  for (const hunk of file.hunks ?? []) {
    orig.push(hunk.header)
    mod.push(hunk.header)
    s.oldNos.push(undefined)
    s.newNos.push(undefined)
    s.headers.push(mod.length)
    s.pairs.push([orig.length, mod.length])
    for (const l of hunk.lines) {
      if (l.type !== 'add') {
        orig.push(l.text)
        s.oldNos.push(l.oldNo)
      }
      if (l.type !== 'del') {
        mod.push(l.text)
        s.newNos.push(l.newNo)
      }
      if (l.type === 'ctx') s.pairs.push([orig.length, mod.length])
    }
  }
  s.original = orig.join('\n')
  s.modified = mod.join('\n')
  return s
}

/** The modified model line showing real new line `no`, if the diff shows it. */
export const modelLine = (s: Sides, no: number): number | undefined => {
  const i = s.newNos.indexOf(no)
  return i < 0 ? undefined : i + 1
}

/** Where each finding's card goes: under its last line (`endLine ?? line`); a finding the diff does not
 *  show goes under the file's last line, in review order. */
export function zoneAnchors(s: Sides, findings: Pick<Finding, 'id' | 'line' | 'endLine'>[]): { id: string; afterLine: number }[] {
  const last = Math.max(s.newNos.length, 1)
  return findings.map((f) => ({ id: f.id, afterLine: modelLine(s, f.endLine ?? f.line) ?? findingLines(s, f).at(-1)?.[1] ?? last }))
}

/** Contiguous runs of shown model lines covered by a finding. Hunk headers are outside the range. */
export function findingLines(s: Sides, f: Pick<Finding, 'line' | 'endLine'>): [number, number][] {
  const end = f.endLine ?? f.line
  const ranges: [number, number][] = []
  s.newNos.forEach((no, i) => {
    if (no === undefined || no < f.line || no > end) return
    const last = ranges.at(-1)
    if (last?.[1] === i) last[1] = i + 1
    else ranges.push([i + 1, i + 1])
  })
  return ranges
}

/** Each hunk's model lines (header included) on both sides, in order. */
export function hunkRanges(s: Sides): { old: [number, number]; new: [number, number] }[] {
  const starts = (nos: (number | undefined)[]) => nos.flatMap((n, i) => (n === undefined ? [i + 1] : []))
  const o = starts(s.oldNos)
  const n = starts(s.newNos)
  return n.map((start, k) => ({ old: [o[k], (o[k + 1] ?? s.oldNos.length + 1) - 1], new: [start, (n[k + 1] ?? s.newNos.length + 1) - 1] }))
}

/** Index of the hunk holding modified model line `at`. */
export const hunkOf = (s: Sides, at: number): number => s.headers.filter((h) => h <= at).length - 1

/** Split: the line on the other side on the same row as line `n` of side `from` inside its change (or the
 *  change's last line there when that side is shorter), for the twin of a card under that row. */
export function splitRow(s: Sides, n: number, from: 'old' | 'new' = 'old'): number {
  const [a, b] = from === 'old' ? [0, 1] : [1, 0]
  // A shared line (context, a header) has its own pair: the other side's line is known, not guessed.
  const same = s.pairs.find((p) => p[a] === n)
  if (same) return same[b]
  const before = s.pairs.filter((p) => p[a] < n).pop() ?? [0, 0]
  const next = s.pairs.find((p) => p[a] > n)
  const end = next ? next[b] - 1 : (from === 'old' ? s.newNos : s.oldNos).length
  return Math.min(before[b] + (n - before[a]), end)
}

/** Split view: where a card under modified model line `m` goes on each side. Under `m` when the next line
 *  is shared (context, a header); inside a change, at the end of the change on both sides, so the card has
 *  the same lines above it on the left and the right. */
export function splitAnchor(s: Sides, m: number): { orig: number; mod: number } {
  const next = s.pairs.find(([, pm]) => pm > m)
  return next ? { orig: next[0] - 1, mod: next[1] - 1 } : { orig: s.oldNos.length, mod: s.newNos.length }
}

// ---- Diff layout: the unified/split toggle state. Pure. ----
export type DiffMode = 'unified' | 'split'
/** `mode` is the whole review's choice; `overrides` flips single files away from it. */
export type ViewState = { mode: DiffMode; overrides: Record<string, DiffMode> }

export const isSplit = (s: ViewState, path: string) => (Object.hasOwn(s.overrides, path) ? s.overrides[path] : s.mode) === 'split'

/** S: switch the whole review; per-file overrides are cleared, as GitHub's toggle does. */
export const toggleAll = (s: ViewState): ViewState => ({ mode: s.mode === 'split' ? 'unified' : 'split', overrides: {} })

/** ⇧S or the file's button: flip one file; an override equal to the review's mode is dropped. */
export function toggleFile(s: ViewState, path: string): ViewState {
  const next: DiffMode = isSplit(s, path) ? 'unified' : 'split'
  const { [path]: _drop, ...rest } = s.overrides
  return { ...s, overrides: next === s.mode ? rest : { ...rest, [path]: next } }
}

export const asMode = (v: unknown): DiffMode | undefined => (v === 'split' || v === 'unified' ? v : undefined)

/** Where the person had scrolled the diff and the list, and when, kept per review: a tab Orca tore down comes
 *  back there. */
export type Scroll = { diff: number; list: number; at: number }
const offset = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
/** Storage holds what an older build or another hand wrote: anything but two offsets and a time is no scroll. */
export function asScroll(v: unknown): Scroll | undefined {
  const s = v && typeof v === 'object' ? (v as Partial<Record<keyof Scroll, unknown>>) : {}
  return offset(s.diff) && offset(s.list) && offset(s.at) ? { diff: s.diff, list: s.list, at: s.at } : undefined
}

/** For showing a restored layout only once it holds still: the returned check is true when `sig` has not
 *  changed for `quietMs`, or `capMs` after its first call, whichever comes first. */
export function stillness(quietMs: number, capMs: number) {
  let last: string | undefined
  let since = 0
  let start: number | undefined
  return (sig: string, now: number): boolean => {
    start ??= now
    if (sig !== last) ((last = sig), (since = now))
    return now - since >= quietMs || now - start >= capMs
  }
}
