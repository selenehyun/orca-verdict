/** A review file's hunks as the two texts Monaco's diff editor compares, plus the maps between real file
 *  line numbers and model lines. Pure: the editor and its tests share it. */
import { fileStatus, type Finding, type ReviewFile } from './format'
import { type CutHunk, type EndLook, TITLE } from './moved'
import { OPEN_FORM } from './form-spans'

export type Sides = {
  original: string
  modified: string
  /** Real line number per model line (index = model line - 1); undefined on hunk header lines, 0 on the title of moved code and on a line dropped on its way (moved.ts addTitles). */
  oldNos: (number | undefined)[]
  newNos: (number | undefined)[]
  /** Model lines holding a hunk header, the same on both sides. */
  headers: number[]
  /** Modified model lines that stand for folded lines (foldSpans). */
  folds: number[]
  /** Runs of lines dropped on the way of moved code: the original model line of the first, and the modified one right below them. */
  dropped: { at: [number, number]; size: number }[]
  /** Where lines of moved code are left out (moved.ts addTitles): right after the model line `line` of side `on`. */
  cuts: { look: EndLook; on: 'old' | 'new'; line: number; size: number }[]
  /** [original, modified] model lines that are the same line on both sides (hunk headers and context), in
   *  order: split view lines these up, so a card or a wrapped line on one side never paints over the other. */
  pairs: [number, number][]
}

/** Hunks are joined without the unchanged lines between them (the review does not carry those); each hunk
 *  starts with its `@@` header as an identical line on both sides so the jump in numbers is visible.
 *  A deleted file has nothing on the new side: its old lines go on the modified side, numbered by their
 *  old line numbers (the numbers its findings use), so it shows as one full-width editor like a new file. */
export function buildSides(file: ReviewFile, deleted = false): Sides {
  if (fileStatus(file) === 'deleted') {
    return buildSides({ ...file, status: 'added', hunks: file.hunks?.map((h) => ({ ...h, lines: h.lines.map((l) => ({ type: 'add' as const, newNo: l.oldNo, text: l.text })) })) }, true)
  }
  const orig: string[] = []
  const mod: string[] = []
  const s: Sides = { original: '', modified: '', oldNos: [], newNos: [], headers: [], folds: [], dropped: [], cuts: [], pairs: [] }
  for (const hunk of file.hunks ?? []) {
    orig.push(hunk.header)
    mod.push(hunk.header)
    s.oldNos.push(undefined)
    s.newNos.push(undefined)
    s.headers.push(mod.length)
    s.pairs.push([orig.length, mod.length])
    const cutsAt = (i: number) => {
      for (const { look, after, size } of (hunk as CutHunk).cuts ?? []) if (after === i) {
        const on = deleted ? 'new' : look.end.side
        s.cuts.push({ look, on, line: (on === 'old' ? orig : mod).length, size })
      }
    }
    for (const [i, l] of hunk.lines.entries()) {
      cutsAt(i)
      if (l.type !== 'add') {
        orig.push(l.text)
        s.oldNos.push(l.oldNo)
        if (l.type === 'del' && l.oldNo === 0 && l.text !== TITLE.old) { // a line hidden as formatting has the number 0 too
          const last = s.dropped.at(-1)
          if (last && last.at[1] === mod.length + 1) last.size++
          else s.dropped.push({ at: [orig.length, mod.length + 1], size: 1 })
        }
      }
      if (l.type !== 'del') {
        mod.push(l.text)
        s.newNos.push(l.newNo)
      }
      if (l.type === 'ctx') s.pairs.push([orig.length, mod.length])
      if (l.type === 'ctx' && ((l.newNo === undefined && l.oldNo === undefined) || (l.newNo === 0 && l.text === OPEN_FORM))) s.folds.push(mod.length)
    }
    cutsAt(hunk.lines.length)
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
  const n = s.headers
  const o = s.pairs.filter(([, m]) => n.includes(m)).map(([line]) => line)
  return n.map((start, k) => ({ old: [o[k], (o[k + 1] ?? s.oldNos.length + 1) - 1], new: [start, (n[k + 1] ?? s.newNos.length + 1) - 1] }))
}

/** The modified model lines of `now` that are the shared lines `lines` of `was`, the same file before a refresh. Told by their number on the
 *  old side: lines added or removed above do not change it.
 *  shortcut: none when the old side's own text changed (another merge base); follow its lines too if people miss what they had unfolded then. */
export function sameShared(was: Sides, now: Sides, lines: number[]): number[] {
  const texts = new Map(now.original.split('\n').map((text, i) => [now.oldNos[i], text]))
  if (was.original.split('\n').some((text, i) => was.oldNos[i] && (texts.get(was.oldNos[i]) ?? text) !== text)) return []
  const wanted = new Set(was.pairs.filter(([, m]) => lines.includes(m)).map(([o]) => was.oldNos[o - 1]))
  wanted.delete(undefined)
  // A hunk header goes with its first line.
  return now.pairs.filter(([o]) => wanted.has(now.oldNos[o - 1] ?? now.oldNos[o])).map(([, m]) => m)
}

/** What stays folded of the lines `from` up to `to` (not included) with `open` shown. Monaco folds one run in each stretch: the longest one left. */
export function foldAround([from, to]: [number, number], open: number[]): [number, number] {
  let kept: [number, number] = [from, from]
  let start = from
  for (const line of [...open.filter((n) => n >= from && n < to).sort((a, b) => a - b), to]) {
    if (line - start > kept[1] - kept[0]) kept = [start, line]
    start = line + 1
  }
  return kept
}

/** Index of the hunk holding modified model line `at`. */
export const hunkOf = (s: Sides, at: number): number => s.headers.filter((h) => h <= at).length - 1

/** Monaco's line change: an end of 0 is a side without lines, the change then being right after its start line. */
export type LineChange = {
  originalStartLineNumber: number; originalEndLineNumber: number; modifiedStartLineNumber: number; modifiedEndLineNumber: number
  charChanges?: {
    originalStartLineNumber: number; originalStartColumn: number; originalEndLineNumber: number; originalEndColumn: number
    modifiedStartLineNumber: number; modifiedStartColumn: number; modifiedEndLineNumber: number; modifiedEndColumn: number
  }[]
}

/** The hunks' own changes, until Monaco has computed its diff. */
export function hunkChanges(s: Sides): LineChange[] {
  const ends: [number, number][] = [...s.pairs, [s.oldNos.length + 1, s.newNos.length + 1]]
  return ends.flatMap(([o, m], i) => {
    const [po, pm] = ends[i - 1] ?? [0, 0]
    if (o === po + 1 && m === pm + 1) return []
    const side = (from: number, to: number) => (to > from + 1 ? [from + 1, to - 1] : [from, 0])
    const [[os, oe], [ms, me]] = [side(po, o), side(pm, m)]
    return [{ originalStartLineNumber: os, originalEndLineNumber: oe, modifiedStartLineNumber: ms, modifiedEndLineNumber: me }]
  })
}

type Pair = { old: number; new: number }
/** A model line of one side. */
export type SideLine = { side: 'old' | 'new'; line: number }
/** Split: the lines Monaco lines up as one step around line `n` of side `from`, `end` not included: a shared line, or a part of a change.
 *  It lines the sides up in steps inside a change too (its computeRangeAlignment). `width`: an original line's last column. */
function splitStep(changes: LineChange[], n: number, from: 'old' | 'new', width: (line: number) => number): { at: Pair; end: Pair } {
  const to = from === 'old' ? 'new' : 'old'
  let shift = 0
  for (const c of changes) {
    const start = { old: c.originalStartLineNumber + (c.originalEndLineNumber ? 0 : 1), new: c.modifiedStartLineNumber + (c.modifiedEndLineNumber ? 0 : 1) }
    const end = { old: c.originalEndLineNumber ? c.originalEndLineNumber + 1 : start.old, new: c.modifiedEndLineNumber ? c.modifiedEndLineNumber + 1 : start.new }
    if (n < start[from]) break
    const steps = (c.charChanges ?? []).flatMap((x) => [
      ...(x.originalStartColumn > 1 && x.modifiedStartColumn > 1 ? [{ old: x.originalStartLineNumber, new: x.modifiedStartLineNumber }] : []),
      ...(x.originalEndColumn < width(x.originalEndLineNumber) ? [{ old: x.originalEndLineNumber, new: x.modifiedEndLineNumber }] : [])
    ])
    let at = start
    let first = true
    for (const step of [...steps, end]) {
      if (step.old < at.old || step.new < at.new) continue
      if (!first && step !== end && (step.old === at.old || step.new === at.new)) continue
      first = false
      if (n < step[from]) return { at, end: step }
      at = step
    }
    shift = end[to] - end[from]
  }
  const at = { [from]: n, [to]: n + shift } as Pair
  return { at, end: { old: at.old + 1, new: at.new + 1 } }
}

/** Split: each card lies over both columns, so its other side keeps room for it too: a twin on the card's row, as tall as the card.
 *  Where a line of one side wraps to more rows or has a card in its own column, the shorter side gets the difference on top: in the twin, or as `pad` above the card. In the same zone: Monaco pairs the zones under a shared line one by one.
 *  No twin (0 px) where the other side has only filler: Monaco makes that taller for the card, and would count a twin on another row once more.
 *  `tall`: how high a line of a side is, with the card in its column. `first`: before the other cards of its row. */
export function splitTwins(
  changes: LineChange[],
  cards: { side: 'old' | 'new'; line: number; px: number; first?: boolean }[],
  tall: (side: 'old' | 'new', line: number) => number,
  width: (line: number) => number = () => Infinity
): { line?: number; px: number; pad: number }[] {
  const out: { line?: number; px: number; pad: number }[] = cards.map(() => ({ px: 0, pad: 0 }))
  const all = cards.map((card, i) => {
    const step = splitStep(changes, card.line, card.side, width)
    return { ...card, ...step, i, row: card.line - step.at[card.side] }
  }).sort((a, b) => a.at.old + a.at.new - b.at.old - b.at.new || a.row - b.row || Number(!!b.first) - Number(!!a.first) || Number(a.side === 'old') - Number(b.side === 'old'))
  /** The first line of each side below the last twin of this step: down to there both sides are level. */
  let below: Pair = { old: 0, new: 0 }
  const height = (side: 'old' | 'new', to: number) => {
    let px = 0
    for (let n = below[side]; n <= to; n++) px += tall(side, n)
    return px
  }
  for (const [k, { side, line, px, at, end, row, i }] of all.entries()) {
    const other = side === 'old' ? 'new' : 'old'
    const before = all[k - 1]
    if (before?.at.old !== at.old || before.at.new !== at.new) below = { ...at }
    const last = end[other] - 1
    const twin = Math.min(at[other] + row, last)
    if (last < at[other]) continue
    const more = height(side, line) - height(other, twin)
    if (at[other] + row > last && more >= 0) continue
    out[i] = { line: twin, px: px + Math.max(0, more), pad: Math.max(0, -more) }
    below = { [side]: line + 1, [other]: twin + 1 } as Pair
  }
  return out
}

/** Split: whether line `b` is a later row than line `a`, each of either side, as Monaco lines the sides up. By the rows that splitTwins pairs, not by how
 *  high they are: a card under the later one has both lines above it, however they wrap. `width`: an original line's last column. */
export function isLower(a: SideLine, b: SideLine, changes: LineChange[], width: (line: number) => number = () => Infinity): boolean {
  const [x, y] = [a, b].map(({ side, line }) => {
    const { at } = splitStep(changes, line, side, width)
    return { step: at.old + at.new, row: line - at[side] }
  }) as [{ step: number; row: number }, { step: number; row: number }]
  return y.step === x.step ? y.row > x.row : y.step > x.step
}

/** Split view: the modified model line a card for line `m` goes under. `m` itself when the next line is shared (context, a
 *  header); inside a change, the change's last line. */
export function splitAnchor(s: Sides, m: number): number {
  return (s.pairs.find(([, pm]) => pm > m)?.[1] ?? s.newNos.length + 1) - 1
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
 *  back there. `tall`: the height each open file had, by its index in the review, so a return can hold a file's room before it draws it. */
export type Scroll = { diff: number; list: number; at: number; read?: Place; tall?: Record<string, number> }
/** What was being read: a file, or a line of its editor (counted there) when the file starts above the screen, at `y` px on screen. `no`: the line's
 *  own number, as rows above it can be open that a return finds closed. */
export type Place = { file: string; y: number; line?: number; no?: number }
/** The model line of a place: the one with its number, or where that does not show the next one that does. */
export function placeLine({ newNos }: Pick<Sides, 'newNos'>, { line, no }: Pick<Place, 'line' | 'no'>): number | undefined {
  if (!no || !newNos.length) return line
  const at = newNos.findIndex((n) => n !== undefined && n >= no)
  return at < 0 ? newNos.length : at + 1
}
const offset = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
/** Storage holds what an older build or another hand wrote: anything but two offsets and a time is no scroll. */
export function asScroll(v: unknown): Scroll | undefined {
  const s = v && typeof v === 'object' ? (v as Partial<Record<keyof Scroll, unknown>>) : {}
  if (!offset(s.diff) || !offset(s.list) || !offset(s.at)) return
  const { file, y, line, no } = (s.read ?? {}) as Partial<Record<keyof Place, unknown>>
  const read = typeof file === 'string' && Number.isFinite(y) && { file, y: y as number, ...(offset(line) && line >= 1 ? { line, ...(offset(no) && no >= 1 ? { no } : {}) } : {}) }
  const tall = s.tall && typeof s.tall === 'object' && Object.values(s.tall).every(offset) ? (s.tall as Record<string, number>) : undefined
  return { diff: s.diff, list: s.list, at: s.at, ...(read ? { read } : {}), ...(tall ? { tall } : {}) }
}

/** The parts of a kept view that hold one value per file or card. */
const BY_NAME = ['overrides', 'folds', 'fixShown', 'orderExpanded', 'screens', 'screenHighlight']
/** A kept view that is read late (`saved`), with what the person changed meanwhile, from `was` to `now`. */
export function withEdits<T extends { opened: string[] }>(saved: T, was: T, now: T): T {
  type Values = Record<string, Record<string, unknown> | undefined>
  const [s, w, n] = [saved, was, now] as unknown as Values[]
  const out: Record<string, unknown> = { ...saved }
  for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (JSON.stringify(w![key]) === JSON.stringify(n![key])) continue
    if (n![key] === undefined) delete out[key]
    else if (key === 'opened') out[key] = [...new Set([...saved.opened.filter((path) => !was.opened.includes(path)), ...now.opened])]
    else if (BY_NAME.includes(key)) out[key] = { ...Object.fromEntries(Object.entries(s![key] ?? {}).filter(([name]) => !(name in (w![key] ?? {})))), ...n![key] }
    else out[key] = n![key]
  }
  return out as T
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
