/** Changed lines that differ only in form, told from the hunks alone, and the file with such lines folded. Pure. Lines that are the same but
 *  for white space are sure here, in any language, as with `git diff -w`. The rest is a guess: src/forms.mjs proves it over the whole files. */
import { fileStatus, type Hunk, type ReviewFile, textTag } from './format'

/** Lines that are the same but for white space, by their real numbers. `end`: another end of the line (CRLF or LF), which has no name in a row;
 *  `dashes`: also other dashes under a table's header. */
type SpacedLine = { old: number; new: number; kinds: FormKind[]; end: boolean; dashes: boolean }
/** Real line numbers, first and last, on each side. `id`: tells it from the others of its file, those with the same text too, also after a
 *  refresh moved its lines. `text`: both sides' lines. `spaced`: its lines that differ only in white space; `sure`: that is all of them, so
 *  nothing is left to prove. `table`: rows of a Markdown table. */
export type FormSpan = { old: [number, number]; new: [number, number]; id: string; text: [string, string]; spaced: SpacedLine[]; sure: boolean; table: boolean }

export const SCRIPT = /\.[cm]?[jt]sx?$/i
const MARKDOWN = /\.(?:md|mdx|markdown)$/i
/** In a changed run with real changes, a part this long folds by itself: as many lines as Focus view hides at least. */
const MIN_PART = 3
/** So many lines beside a real change stay open, as Git shows them around one: they explain it. */
const NEAR = 3
/** The most pairs of lines compared in one run, and in one file: past it only a run's start and end are. */
const MAX_PAIRS = 1_000_000
const MAX_FILE_PAIRS = 4_000_000

const WORD = /[\p{L}\p{N}]/u
const bare = (line: string) => line.replace(/^[ \t]+|[ \t\r]+$/g, '')
/** Without the white space that `git diff -w` leaves out. */
const tight = (line: string) => line.replace(/[ \t\r\v\f]+/g, '')
const words = (lines: string[]) => lines.join('\n').replace(/\s+/g, ' ').replace(/(?<![\w$]) | (?![\w$])/g, '').replace(/[,;()]/g, '').replaceAll('"', "'").replaceAll("\\'", "'")
/** Of a comment over several lines: its white space is text. */
const inComment = (line: string) => /^\s*(?:\*|\/\*(?!.*\*\/\s*$))/.test(line)
/** What changed in a line that is the same but for white space (and the dashes under a table's header). */
function spacedKinds(was: string, now: string): FormKind[] {
  const [[, a, x], [, b, y]] = [was, now].map((line) => /^([ \t]*)([^]*)$/.exec(line)!)
  if (!x || !y) return was === now ? [] : ['spaces']
  return [...(a === b ? [] : ['indent' as const]), ...(x === y ? [] : ['spaces' as const])]
}

type Line = Hunk['lines'][number]
const RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/
const cells = (line: string) => line.replace(/\\./g, '').trim().replace(/^\||\|$/g, '').split('|').length
/** The rows under the header of the hunk's tables, on one side, but for those that stand in a block of code. */
function tableRules(lines: Line[]): Line[] {
  const rules = lines.filter((l, i) => i && l.text.includes('|') && RULE.test(l.text) && lines[i - 1].text.includes('|') && cells(lines[i - 1].text) === cells(l.text))
  if (!rules.length) return []
  const fence = (l: Line) => /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(l.text)
  const first = lines.find(fence)
  /** `open`: the fence of the block that is open at the hunk's start. */
  const outside = (open: string) => new Set(lines.filter((l) => {
    const [, mark, name] = fence(l) ?? []
    if (mark && !open) open = mark
    else if (mark?.startsWith(open) && !name.trim()) open = ''
    return !open
  }))
  // A first fence without a language can end a block that began above the hunk.
  const known = [outside(''), ...(first && !fence(first)![2].trim() ? [outside(fence(first)![1])] : [])]
  return rules.filter((l) => known.every((x) => x.has(l)))
}

/** Pairs of the same lines, in order: the longest such list. `spend`: how many pairs of lines may be compared. */
function pairs(was: string[], now: string[], spend: (n: number) => boolean): [number, number][] {
  const out: [number, number][] = []
  let start = 0
  while (start < was.length && start < now.length && was[start] === now[start]) out.push([start, start++])
  let end = 0
  while (end < Math.min(was.length, now.length) - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end++
  // A line that the other side has not is in no pair.
  const both = (lines: string[], others: string[]) => {
    const there = new Set(others.slice(start, others.length - end))
    return lines.slice(start, lines.length - end).flatMap((line, i) => (there.has(line) ? [start + i] : []))
  }
  const [a, b] = [both(was, now), both(now, was)]
  const [n, m] = [a.length, b.length]
  if (n && m && spend(n * m)) {
    const best = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = was[a[i]] === now[b[j]] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (was[a[i]] === now[b[j]]) out.push([a[i++], b[j++]])
      else if (best[i + 1][j] >= best[i][j + 1]) i++
      else j++
    }
  }
  for (let k = end; k > 0; k--) out.push([was.length - k, now.length - k])
  return out
}

/** Lines `old` (first and last) that may be the lines `now` in another form. They fold together or not at all. */
type Unit = { run: number; old: [number, number]; now: [number, number]; spaced: SpacedLine[]; sure: boolean; table: boolean }
const depth = (line: string) => [...line.replace(/(["'`])(?:\\[^]|(?!\1)[^\\\n])*\1/g, '')].reduce((sum, c) => sum + ('{(['.includes(c) ? 1 : '})]'.includes(c) ? -1 : 0), 0)

const found = new WeakMap<Hunk[], [fold?: FormSpan[], hide?: FormSpan[]]>()
/** `hide`: the lines are to be hidden, not folded: those that differ only in white space count right up to a real change, however few. */
export function formSpans(file: ReviewFile, hide = false): FormSpan[] {
  if (!file.hunks || fileStatus(file) !== 'modified') return []
  const known = found.get(file.hunks) ?? []
  found.set(file.hunks, known)
  return known[+hide] ??= spansOf(file.path, file.hunks, hide)
}
function spansOf(path: string, hunks: Hunk[], hide: boolean): FormSpan[] {
  const [script, markdown] = [SCRIPT.test(path), MARKDOWN.test(path)]
  let left = MAX_FILE_PAIRS
  const spend = (n: number) => n <= Math.min(MAX_PAIRS, left) && ((left -= n), true)
  const units: Unit[] = []
  const runs: Pick<Unit, 'old' | 'now'>[] = []
  const text = { old: new Map<number, string>(), now: new Map<number, string>() }
  for (const { lines } of hunks) {
    const rules = new Set(markdown ? (['add', 'del'] as const).flatMap((other) => tableRules(lines.filter((l) => l.type !== other))) : [])
    const key = (l: Line) => (rules.has(l) ? tight(l.text).replace(/-+/g, '-') : tight(l.text))
    for (let i = 0; i < lines.length; ) {
      if (lines[i].type === 'ctx') { i++; continue }
      const del: typeof lines = []
      const add: typeof lines = []
      for (; i < lines.length && lines[i].type !== 'ctx'; i++) (lines[i].type === 'del' ? del : add).push(lines[i])
      for (const l of del) text.old.set(l.oldNo!, l.text)
      for (const l of add) text.now.set(l.newNo!, l.text)
      if (!del.length || !add.length) continue
      runs.push({ old: [del[0].oldNo!, del.at(-1)!.oldNo!], now: [add[0].newNo!, add.at(-1)!.newNo!] })
      const same = pairs(del.map(key), add.map(key), spend)
      /** Lines `a` to `b` of the old ones and `c` to `d` of the new ones, the ends not included, with the pairs of `same` in them. */
      const put = (a: number, b: number, c: number, d: number, sure: boolean, within: typeof same) => {
        const spaced = within.map(([o, n]) => ({ old: del[o].oldNo!, new: add[n].newNo!, kinds: spacedKinds(del[o].text, add[n].text), end: del[o].text.endsWith('\r') !== add[n].text.endsWith('\r'), dashes: tight(del[o].text) !== tight(add[n].text) }))
        units.push({ run: runs.length - 1, old: [del[a].oldNo!, del[b - 1].oldNo!], now: [add[c].newNo!, add[d - 1].newNo!], spaced, sure, table: markdown && del.slice(a, b).every((l) => /^\s*\|/.test(l.text)) })
      }
      if (script && same.length < Math.max(del.length, add.length)) {
        const [was, now] = [del, add].map((side) => side.map((l) => (inComment(l.text) ? `\0${l.text}` : bare(l.text))))
        // Not where a bracket opened or closed before them in the run: they stand under another condition then.
        const [deep, deepNow] = [was, now].map((side) => { let sum = 0; return side.map((line) => { const before = sum; sum += depth(line); return before }) })
        const alike = (a: number, b: number, c: number, d: number) => a < b && c < d && deep[a] === deepNow[c] && ![...was.slice(a, b), ...now.slice(c, d)].some((x) => x[0] === '\0') && words(was.slice(a, b)) === words(now.slice(c, d))
        if (alike(0, was.length, 0, now.length)) { put(0, was.length, 0, now.length, false, same); continue }
        let [o, n] = [0, 0]
        for (const [a, b] of same) {
          if (o && alike(o, a, n, b)) put(o, a, n, b, false, [])
          put(a, a + 1, b, b + 1, true, [[a, b]])
          ;[o, n] = [a + 1, b + 1]
        }
      } else for (const [a, b] of same) put(a, a + 1, b, b + 1, true, [[a, b]])
    }
  }
  // What is left of the changed lines are real changes.
  const real = { old: new Set(text.old.keys()), now: new Set(text.now.keys()) }
  for (const unit of units) for (const side of ['old', 'now'] as const) for (let n = unit[side][0]; n <= unit[side][1]; n++) real[side].delete(n)
  /** Right up to a real change: the rows of a table, and what is hidden. */
  const close = (unit: Unit) => unit.table || (hide && unit.sure)
  const far = (unit: Unit) => close(unit) || (['old', 'now'] as const).every((side) => {
    for (let n = unit[side][0] - NEAR; n <= unit[side][1] + NEAR; n++) if (real[side].has(n)) return false
    return true
  })
  const parts: Unit[] = []
  for (const unit of units.filter(far)) {
    const last = parts.at(-1)
    if (last && last.run === unit.run && last.old[1] + 1 === unit.old[0] && last.now[1] + 1 === unit.now[0]) {
      ;[last.old[1], last.now[1]] = [unit.old[1], unit.now[1]]
      last.spaced.push(...unit.spaced)
      ;[last.sure, last.table] = [last.sure && unit.sure, last.table && unit.table]
    } else parts.push({ ...unit, old: [...unit.old], now: [...unit.now] })
  }
  const seen = new Map<string, number>()
  return parts.flatMap((part): FormSpan[] => {
    const { run, old, now, spaced, sure, table } = part
    const lines = (side: 'old' | 'now', [from, to]: [number, number]) => Array.from({ length: to - from + 1 }, (_, i) => text[side].get(from + i)!)
    const [was, is] = [lines('old', old), lines('now', now)]
    const whole = was.length === runs[run].old[1] - runs[run].old[0] + 1 && is.length === runs[run].now[1] - runs[run].now[0] + 1
    if (!close(part) && ((!whole && Math.min(was.length, is.length) < MIN_PART) || !is.some((x) => WORD.test(x)))) return []
    const tag = textTag([...was, '', ...is].map((line) => line.replace(/\r$/, '')).join('\n'))
    seen.set(tag, (seen.get(tag) ?? 0) + 1)
    return [{ old, new: now, id: `${tag}#${seen.get(tag)}`, text: [was.join('\n'), is.join('\n')], spaced, sure, table }]
  })
}

/** What the proof of a span is kept under: its place. An `id` counts the same text among the spans of its list, and those to fold and to hide are two lists. */
export const placeOf = (span: FormSpan) => [span.old, span.new].join()
const partsOf = new WeakMap<FormSpan, Map<string, FormSpan[]>>()
/** The parts of a span that still fold or hide when it does not as a whole: its lines with only such changes of white space that are not `off`. */
export function spacedParts(span: FormSpan, off: ReadonlySet<FormKind>, hide: boolean): FormSpan[] {
  if (span.sure && !span.spaced.some((line) => line.kinds.some((kind) => off.has(kind)))) return [span]
  const known = partsOf.get(span) ?? new Map<string, FormSpan[]>()
  partsOf.set(span, known)
  const key = [hide, ...off].join()
  const had = known.get(key)
  if (had) return had
  const groups: SpacedLine[][] = []
  for (const line of span.spaced) {
    if (line.kinds.some((kind) => off.has(kind))) continue
    const last = groups.at(-1)?.at(-1)
    if (last && last.old + 1 === line.old && last.new + 1 === line.new) groups.at(-1)!.push(line)
    else groups.push([line])
  }
  const [was, now] = span.text.map((x) => x.split('\n'))
  const parts = groups.filter((x) => hide || span.table || (x.length >= MIN_PART && x.some((line) => WORD.test(now[line.new - span.new[0]])))).map((lines): FormSpan => {
    const [a, b, n] = [lines[0].old - span.old[0], lines[0].new - span.new[0], lines.length]
    return { old: [lines[0].old, lines[n - 1].old], new: [lines[0].new, lines[n - 1].new], id: `${span.id}+${a}`, text: [was.slice(a, a + n).join('\n'), now.slice(b, b + n).join('\n')], spaced: lines, sure: true, table: span.table }
  })
  known.set(key, parts)
  return parts
}

/** What of the form can change, in the order it is named. */
export const KINDS = ['indent', 'spaces', 'breaks', 'commas', 'semicolons', 'quotes', 'parens'] as const
export type FormKind = (typeof KINDS)[number]
const MARKS: Record<string, FormKind> = { ',': 'commas', ';': 'semicolons', '(': 'parens', ')': 'parens' }
/** What changed in the lines of a span; nothing when that is not sure. */
export function spanKinds(span: FormSpan) {
  if (!span.sure) return formKinds(...span.text)
  if (span.spaced.some((line) => line.end)) return
  const kinds = KINDS.filter((kind) => span.spaced.some((line) => line.kinds.includes(kind)))
  return kinds.length ? kinds : undefined
}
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

/** Finds the span of a changed line. A file can have thousands of both. */
function spanAt(spans: FormSpan[]) {
  const [old, now] = (['old', 'new'] as const).map((side) => new Map(spans.flatMap((x) => Array.from({ length: x[side][1] - x[side][0] + 1 }, (_, i) => [x[side][0] + i, x] as const))))
  return (l: Hunk['lines'][number]) => (l.type === 'del' ? old.get(l.oldNo!) : now.get(l.newNo!))
}
/** Whether every changed line of the file is in one of `spans`. */
export function allForm(file: ReviewFile, spans: FormSpan[]) {
  const at = spanAt(spans)
  return spans.length > 0 && file.hunks!.every((hunk) => hunk.lines.every((l) => l.type === 'ctx' || at(l)))
}

/** Whether each of its old lines is the new one at the same place in another form. */
export function lineForLine({ text, sure }: FormSpan) {
  if (sure) return true
  const [was, now] = text.map((x) => x.split('\n'))
  return was.length === now.length && was.every((line, i) => words([line]).trim() === words([now[i]]).trim())
}

/** What stands in the text for folded lines: one line of both sides without a number, so that whatever counts lines counts it too. */
export const FOLDED = '⋯'
export const OPEN_FORM = '⋯⋯'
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
export function foldSpans(file: ReviewFile, spans: FormSpan[], hide = false, open?: ReadonlySet<FormSpan>): ReviewFile {
  if (!spans.length) return file
  const at = spanAt(spans)
  return { ...file, hunks: file.hunks!.map((hunk) => {
    // The new lines of a change stand after all its old ones, but the row stands between what is around it on both sides.
    const lines: Hunk['lines'] = []
    for (let i = 0; i < hunk.lines.length; ) {
      if (hunk.lines[i].type === 'ctx') { lines.push(hunk.lines[i++]); continue }
      const run: Hunk['lines'] = []
      for (; i < hunk.lines.length && hunk.lines[i].type !== 'ctx'; i++) run.push(hunk.lines[i])
      const [del, add] = [run.filter((l) => l.type === 'del'), run.filter((l) => l.type === 'add')]
      for (const span of new Set(del.flatMap((l) => at(l) ?? []))) {
        lines.push(...del.splice(0, del.findIndex((l) => at(l) === span)), ...add.splice(0, add.findIndex((l) => at(l) === span)))
        const was = del.splice(0, span.old[1] - span.old[0] + 1)
        const now = add.splice(0, span.new[1] - span.new[0] + 1)
        if (hide) lines.push(...now.map((l) => ({ ...l, type: 'ctx' as const, oldNo: 0 })))
        else if (open?.has(span)) lines.push({ type: 'ctx', oldNo: 0, newNo: 0, text: OPEN_FORM }, ...was, ...now)
        else lines.push({ type: 'ctx', text: `${FOLDED} ${brackets(now.map((l) => l.text))}`.trimEnd() })
      }
      lines.push(...del, ...add)
    }
    return { ...hunk, lines }
  }) }
}
