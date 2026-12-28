/** Changed lines that may differ only in form, told from the hunks alone, and the file with such lines folded. Pure. What is found here is a
 *  guess: src/forms.mjs proves it over the whole files. */
import { fileStatus, type Hunk, type ReviewFile, textTag } from './format'

/** Real line numbers, first and last, on each side. `id`: tells it from the others of its file, those with the same text too, also after a
 *  refresh moved its lines. `text`: both sides' lines. */
export type FormSpan = { old: [number, number]; new: [number, number]; id: string; text: [string, string] }

export const SCRIPT = /\.[cm]?[jt]sx?$/i
/** The languages src/forms.mjs can prove. */
const LANGUAGE = /\.(?:[cm]?[jt]sx?|jsonc?|css|scss|less|go|java|kts?|swift|cs|c|cc|cpp|cxx|h|hh|hpp|m|mm|rs)$/i
/** In a changed run with real changes, a part this long folds by itself: as many lines as Focus view hides at least. */
const MIN_PART = 3
/** So many lines beside a real change stay open, as Git shows them around one: they explain it. */
const NEAR = 3
/** The most pairs of lines compared in one run: past it only its start and end are. */
const MAX_PAIRS = 1_000_000

const bare = (line: string) => line.replace(/^[ \t]+|[ \t\r]+$/g, '')
const words = (lines: string[]) => lines.join('\n').replace(/\s+/g, ' ').replace(/(?<![\w$]) | (?![\w$])/g, '').replace(/[,;()]/g, '').replaceAll('"', "'").replaceAll("\\'", "'")
/** Of a comment over several lines: its white space is text. */
const inComment = (line: string) => /^\s*(?:\*|\/\*(?!.*\*\/\s*$))/.test(line)

/** Pairs of the same lines, in order: the longest such list. */
function pairs(was: string[], now: string[]): [number, number][] {
  const out: [number, number][] = []
  let start = 0
  while (start < was.length && start < now.length && was[start] === now[start]) out.push([start, start++])
  let end = 0
  while (end < Math.min(was.length, now.length) - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end++
  const [n, m] = [was.length - start - end, now.length - start - end]
  if (n && m && n * m <= MAX_PAIRS) {
    const best = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = was[start + i] === now[start + j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (was[start + i] === now[start + j]) out.push([start + i++, start + j++])
      else if (best[i + 1][j] >= best[i][j + 1]) i++
      else j++
    }
  }
  for (let k = end; k > 0; k--) out.push([was.length - k, now.length - k])
  return out
}

/** Lines `old` (first and last) that may be the lines `now` in another form. They fold together or not at all. */
type Unit = { run: number; old: [number, number]; now: [number, number] }
const depth = (line: string) => [...line.replace(/(["'`])(?:\\[^]|(?!\1)[^\\\n])*\1/g, '')].reduce((sum, c) => sum + ('{(['.includes(c) ? 1 : '})]'.includes(c) ? -1 : 0), 0)

const found = new WeakMap<Hunk[], FormSpan[]>()
export function formSpans(file: ReviewFile): FormSpan[] {
  if (!file.hunks || !LANGUAGE.test(file.path) || fileStatus(file) !== 'modified') return []
  const had = found.get(file.hunks)
  if (had) return had
  const script = SCRIPT.test(file.path)
  const units: Unit[] = []
  const runs: Unit[] = []
  const text = { old: new Map<number, string>(), now: new Map<number, string>() }
  const moved = { old: new Set<number>(), now: new Set<number>() }
  for (const { lines } of file.hunks) {
    for (let i = 0; i < lines.length; ) {
      if (lines[i].type === 'ctx') { i++; continue }
      const del: typeof lines = []
      const add: typeof lines = []
      for (; i < lines.length && lines[i].type !== 'ctx'; i++) (lines[i].type === 'del' ? del : add).push(lines[i])
      for (const l of del) text.old.set(l.oldNo!, l.text)
      for (const l of add) text.now.set(l.newNo!, l.text)
      if (!del.length || !add.length) continue
      runs.push({ run: runs.length, old: [del[0].oldNo!, del.at(-1)!.oldNo!], now: [add[0].newNo!, add.at(-1)!.newNo!] })
      // A comment line that only moved sideways never folds, but it is no real change to keep code open for.
      const [said, says] = [del, add].map((side) => new Set(side.filter((l) => inComment(l.text)).map((l) => bare(l.text))))
      for (const l of del) if (inComment(l.text) && says.has(bare(l.text))) moved.old.add(l.oldNo!)
      for (const l of add) if (inComment(l.text) && said.has(bare(l.text))) moved.now.add(l.newNo!)
      const [was, now] = [del, add].map((side) => side.map((l) => (inComment(l.text) ? `\0${l.text}` : bare(l.text))))
      /** Lines `a` to `b` of the old ones and `c` to `d` of the new ones, the ends not included. Not where a bracket opened or closed before
       *  them in the run: they stand under another condition then. */
      const [deep, deepNow] = [was, now].map((lines) => { let sum = 0; return lines.map((line) => { const before = sum; sum += depth(line); return before }) })
      const put = (a: number, b: number, c: number, d: number) => {
        if (deep[a] === deepNow[c]) units.push({ run: runs.length - 1, old: [del[a].oldNo!, del[b - 1].oldNo!], now: [add[c].newNo!, add[d - 1].newNo!] })
      }
      const alike = (a: number, b: number, c: number, d: number) => a < b && c < d && script && ![...was.slice(a, b), ...now.slice(c, d)].some((x) => x[0] === '\0') && words(was.slice(a, b)) === words(now.slice(c, d))
      const same = pairs(was, now)
      if (same.length < Math.max(was.length, now.length) && alike(0, was.length, 0, now.length)) { put(0, was.length, 0, now.length); continue }
      let [o, n] = [0, 0]
      for (const [a, b] of same) {
        if (o && alike(o, a, n, b)) put(o, a, n, b)
        if (was[a][0] !== '\0') put(a, a + 1, b, b + 1)
        ;[o, n] = [a + 1, b + 1]
      }
    }
  }
  // What is left of the changed lines are real changes.
  const real = { old: new Set(text.old.keys()), now: new Set(text.now.keys()) }
  for (const unit of units) for (const side of ['old', 'now'] as const) for (let n = unit[side][0]; n <= unit[side][1]; n++) real[side].delete(n)
  if (!script && real.old.size + real.now.size) return found.set(file.hunks, []), []
  for (const side of ['old', 'now'] as const) for (const n of moved[side]) real[side].delete(n)
  const far = (unit: Unit) => (['old', 'now'] as const).every((side) => {
    for (let n = unit[side][0] - NEAR; n <= unit[side][1] + NEAR; n++) if (real[side].has(n)) return false
    return true
  })
  const parts: Unit[] = []
  for (const unit of units.filter(far)) {
    const last = parts.at(-1)
    if (last && last.run === unit.run && last.old[1] + 1 === unit.old[0] && last.now[1] + 1 === unit.now[0]) [last.old[1], last.now[1]] = [unit.old[1], unit.now[1]]
    else parts.push({ run: unit.run, old: [...unit.old], now: [...unit.now] })
  }
  const seen = new Map<string, number>()
  const spans = parts.flatMap(({ run, old, now }): FormSpan[] => {
    const lines = (side: 'old' | 'now', [from, to]: [number, number]) => Array.from({ length: to - from + 1 }, (_, i) => text[side].get(from + i)!.replace(/\r$/, ''))
    const [size, sizeNow] = [old[1] - old[0] + 1, now[1] - now[0] + 1]
    const whole = size === runs[run].old[1] - runs[run].old[0] + 1 && sizeNow === runs[run].now[1] - runs[run].now[0] + 1
    if ((!whole && Math.min(size, sizeNow) < MIN_PART) || !lines('now', now).some((x) => /[\p{L}\p{N}]/u.test(x))) return []
    const tag = textTag([...lines('old', old), '', ...lines('now', now)].join('\n'))
    seen.set(tag, (seen.get(tag) ?? 0) + 1)
    const all = (side: 'old' | 'now', [from, to]: [number, number]) => Array.from({ length: to - from + 1 }, (_, i) => text[side].get(from + i)!).join('\n')
    return [{ old, new: now, id: `${tag}#${seen.get(tag)}`, text: [all('old', old), all('now', now)] }]
  })
  found.set(file.hunks, spans)
  return spans
}

/** What of the form can change, in the order it is named. */
export const KINDS = ['indent', 'spaces', 'breaks', 'commas', 'semicolons', 'quotes', 'parens'] as const
export type FormKind = (typeof KINDS)[number]
const MARKS: Record<string, FormKind> = { ',': 'commas', ';': 'semicolons', '(': 'parens', ')': 'parens' }
/** What changed between two texts that are the same but for their form; nothing when that is not sure. */
export function formKinds(was: string, now: string): FormKind[] | undefined {
  // Another end of a line has no name here.
  if (was.includes('\r') !== now.includes('\r') || was.endsWith('\r') !== now.endsWith('\r') || [was, now].some((x) => x.includes('\r\n') && /(^|[^\r])\n/.test(x))) return
  const kinds = new Set<FormKind>()
  // Each side is read from one letter to the next, with the white space since the last letter both have.
  const sides = [was, now].map((text) => ({ text: `\n${text}`, at: 0, gap: '', left: new Set<FormKind>() }))
  const [a, b] = sides
  const read = (s: typeof a) => { const from = s.at; while (/\s/.test(s.text[s.at] ?? '')) s.at++; s.gap += s.text.slice(from, s.at) }
  const after = (s: typeof a) => /\S/.exec(s.text.slice(s.at + 1, s.at + 200))?.[0]
  const leave = (s: typeof a, kind: FormKind) => { kinds.add(kind); s.left.add(kind); s.at++; read(s) }
  const more = was.split(')').length - now.split(')').length
  const shape = (gap?: string) => (gap?.includes('\n') ? '\n' : gap)
  /** Both sides have a `)` here, but this side's is one it has more, and the next one is the other side's. */
  const extra = (s: typeof a, o: typeof a) => shape(s.gap) !== shape(o.gap) && shape(/^\)(\s*)\)/.exec(s.text.slice(s.at, s.at + 200))?.[1]) === shape(o.gap)
  let swapped = false
  const quote = (c: string | undefined) => c === '"' || c === "'"
  const compare = () => {
    const [m, n] = [a.gap.split('\n'), b.gap.split('\n')]
    if (m.length !== n.length) kinds.add('breaks')
    if (m.length === 1 ? n.length === 1 && a.gap !== b.gap : n.length > 1 && m[0] !== n[0]) kinds.add('spaces')
    if (m.length === 1 || n.length === 1) return
    if (m.at(-1) !== n.at(-1)) kinds.add(a.at < a.text.length ? 'indent' : 'spaces')
    // The empty lines between: those of the side with fewer are all on the other one, or their white space changed too.
    const [few, many] = [m.slice(1, -1), n.slice(1, -1)].sort((p, q) => p.length - q.length)
    let same = 0
    for (const line of many) if (line === few[same]) same++
    if (same < few.length) kinds.add('spaces')
  }
  for (const s of sides) read(s)
  while (a.at < a.text.length || b.at < b.text.length) {
    const [x, y] = [a.text[a.at], b.text[b.at]]
    if (x !== y && !(quote(x) && quote(y))) {
      const [p, q] = [MARKS[x], MARKS[y]]
      if (x === '\\' && quote(a.text[a.at + 1])) leave(a, 'quotes')
      else if (y === '\\' && quote(b.text[b.at + 1])) leave(b, 'quotes')
      // Of two marks the one goes that leaves the other one on both sides.
      else if (p && (!q || (after(a) === y ? after(b) !== x : after(b) !== x && p !== 'parens'))) leave(a, p)
      else if (q) leave(b, q)
      else return
      continue
    }
    if (x === ')' && more > 0 && extra(a, b)) { leave(a, 'parens'); continue }
    if (x === ')' && more < 0 && extra(b, a)) { leave(b, 'parens'); continue }
    // It went to the end of the line above, or is another one.
    if (x === ';' && a.gap.includes('\n') !== b.gap.includes('\n')) return
    if (x !== y) swapped = true
    compare()
    for (const s of sides) (s.at++, (s.gap = ''), read(s))
  }
  compare() // what stands after the last letter
  if (kinds.has('quotes') && !swapped) return // only their escapes
  if (swapped) kinds.add('quotes')
  // The same mark gone at one place and new at another: read out of step.
  if (!kinds.size || (['commas', 'semicolons', 'parens'] as const).some((kind) => a.left.has(kind) && b.left.has(kind))) return
  return KINDS.filter((kind) => kinds.has(kind))
}

/** Which lines the hunks show, [first, how many] of the old side and of the new one, and a tag of their text. */
export type Shown = { ranges: [number, number, number, number][]; tag: string }
const tagOf = (lines: string[]) => textTag(lines.map((line) => line.replace(/\r$/, '')).join('\n'))
const tagged = new WeakMap<Hunk[], Shown>()
export function shownOf(hunks: Hunk[]): Shown {
  const had = tagged.get(hunks)
  if (had) return had
  const sides = hunks.map(({ lines }) => [lines.filter((l) => l.type !== 'add'), lines.filter((l) => l.type !== 'del')])
  const shown: Shown = { ranges: sides.map(([old, now]) => [old[0]?.oldNo ?? 1, old.length, now[0]?.newNo ?? 1, now.length]), tag: tagOf(sides.flatMap(([old, now]) => [...old, ...now].map((l) => l.text))) }
  tagged.set(hunks, shown)
  return shown
}
/** Whether these two files are the ones the hunks were made from, as far as they show them. */
export const showsThese = ({ ranges, tag }: Shown, old: string[], now: string[]) =>
  tagOf(ranges.flatMap(([a, n, b, m]) => [...old.slice(a - 1, a - 1 + n), ...now.slice(b - 1, b - 1 + m)])) === tag

/** Whether every changed line of the file is in one of `spans`. */
export const allForm = (file: ReviewFile, spans: FormSpan[]) =>
  spans.length > 0 && file.hunks!.every((hunk) => hunk.lines.every((l) => l.type === 'ctx' || spans.some((x) => (l.type === 'del' ? l.oldNo! >= x.old[0] && l.oldNo! <= x.old[1] : l.newNo! >= x.new[0] && l.newNo! <= x.new[1]))))

/** Whether each of its old lines is the new one at the same place in another form. */
export function lineForLine({ text }: FormSpan) {
  const [was, now] = text.map((x) => x.split('\n'))
  return was.length === now.length && was.every((line, i) => words([line]).trim() === words([now[i]]).trim())
}

/** What stands in the text for folded lines: one line of both sides without a number, so that whatever counts lines counts it too. */
export const FOLDED = '⋯'
/** The brackets that these lines leave open or close, for the colours of the brackets below. */
function brackets(lines: string[]) {
  const open: string[] = []
  for (const c of lines.join('\n').replace(/(["'`])(?:\\[^]|(?!\1)[^\\])*\1|\/\/.*/g, '').match(/[()[\]{}]/g) ?? []) {
    if (')]}'.includes(c) && open.length && '([{'.indexOf(open.at(-1)!) === ')]}'.indexOf(c)) open.pop()
    else open.push(c)
  }
  return open.join('')
}
/** The file with each of `spans` as one line; `hide`: with its new lines as unchanged ones, which have no number (0) on the old side. */
export function foldSpans(file: ReviewFile, spans: FormSpan[], hide = false): ReviewFile {
  if (!spans.length) return file
  const at = (no: number | undefined, side: 'old' | 'new') => (no === undefined ? undefined : spans.find((x) => no >= x[side][0] && no <= x[side][1]))
  return { ...file, hunks: file.hunks!.map((hunk) => {
    // The new lines of a change stand after all its old ones, but the row stands between what is around it on both sides.
    const lines: Hunk['lines'] = []
    for (let i = 0; i < hunk.lines.length; ) {
      if (hunk.lines[i].type === 'ctx') { lines.push(hunk.lines[i++]); continue }
      const run: Hunk['lines'] = []
      for (; i < hunk.lines.length && hunk.lines[i].type !== 'ctx'; i++) run.push(hunk.lines[i])
      const [del, add] = [run.filter((l) => l.type === 'del'), run.filter((l) => l.type === 'add')]
      for (const span of spans.filter((x) => del.some((l) => at(l.oldNo, 'old') === x))) {
        lines.push(...del.splice(0, del.findIndex((l) => at(l.oldNo, 'old') === span)), ...add.splice(0, add.findIndex((l) => at(l.newNo, 'new') === span)))
        del.splice(0, span.old[1] - span.old[0] + 1)
        const now = add.splice(0, span.new[1] - span.new[0] + 1)
        if (hide) lines.push(...now.map((l) => ({ ...l, type: 'ctx' as const, oldNo: 0 })))
        else lines.push({ type: 'ctx', text: `${FOLDED} ${brackets(now.map((l) => l.text))}`.trimEnd() })
      }
      lines.push(...del, ...add)
    }
    return { ...hunk, lines }
  }) }
}
