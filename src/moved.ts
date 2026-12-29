/** Moved code: blocks of changed lines that were cut in one place of the change and pasted in another. Pure.
 *  Git's `--color-moved` rules, stricter, as a false "moved" hides a real change: what is not sure stays removed and added. */
import type { Sides } from './diff-model'
import type { Hunk, ReviewFile } from './format'

/** `start` to `end` are the file's own line numbers: of the old side where the block left, of the new side where it is now. `name`: what moved, when all of it has one. */
export type MoveEnd = { path: string; start: number; end: number; name?: string }
/** `same`: [old, new] line numbers of the lines it was found by, the same but for one indentation of the whole block. `steps`: what changed on the way; lines in
 *  neither are too common to be found by, such as a brace. */
export type Move = { from: MoveEnd; to: MoveEnd; same: [number, number][]; steps: Step[] }
type Changed = { no: number; text: string }
/** One spot of a block that changed on the way: the lines that went and those that came. `above`: the line of the new side right below the ones that went. */
export type Step = { old: Changed[]; new: Changed[]; above: number }
/** One end of a block, for the file it is in. `changed`: its lines that are other ones at the other end. `steps`: what happened on the way, the same at both ends. */
export type End = { side: 'old' | 'new'; at: MoveEnd; other: MoveEnd; changed: number[]; steps: Step[] }

/** `change`: the run of changed lines it is in. `quoted`: it may be in a text of several lines, whose indentation means something. */
type Line = { path: string; no: number; change: number; text: string; indent: string; quoted: () => boolean }
/** Lines `old` to `old + size` are the lines `now` to `now + size`. */
type Run = { old: number; now: number; size: number; shift: string }

/** A block has at least so many lines of code, with so many letters and digits in them. */
const MIN_LINES = 3
const MIN_CHARS = 40
/** Lines changed on the way between two parts of one block, at most. */
const GAP = 5

const IMPORT = /^(?:import|from|using|use|require|package|include|@import|@use)\b|^#\s*include|^export\b.*\bfrom\b|=\s*require\(|^(?:type\s+)?[\w$]+(?:\s+as\s+[\w$]+)?,?$/
/** Where the indentation of whole lines means nothing. Elsewhere (Python, YAML, a heredoc of a shell script) other indentation is another program. */
const FREE = /\.(?:[cm]?[jt]sx?|jsonc?|css|scss|less|go|java|kts?|swift|cs|c|cc|cpp|cxx|h|hh|hpp|m|mm|rs)$/i
/** A text of several lines may start or end on this line: a quote is left open. */
const turnsText = (text: string) => ['`', '"'].some((quote) => text.includes(quote) && text.replace(/\\.|'["`]'/g, '').split(quote).length % 2 === 0)
const COMMENT = /^(?:\/\/|\/\*|\*(?:\s|\/|$)|#\s|<!--|--\s|"""|''')/
/** The first line of a whole function, class or type: it does the same wherever it stands. */
const DECLARES = /^(?:(?:export|default|declare|async|public|private|protected|internal|static|abstract|final|override|pub)\s+)*(?:function|class|interface|type|enum|struct|trait|impl|def|fn|func|fun|protocol)\*?\s+[\w$(]/
/** A constant that may run nothing: a function, a table or a plain value. */
const TOP = /^(?:export\s+)?(?:const|let|var)\s[^=]*=\s*(?:async\b\s*)?(?:[({['"`\d]|function\b|[\w$]+\s*=>)/
const [ROUND, BODY] = [String.raw`\((?:[^()]|\([^()]*\))*\)`, String.raw`\{(?:\n(?:[ \t].*)?)*\n\};?\s*$`]
/** All of a constant is one function, which nothing calls there. After an arrow without a body in lines of its own, no other constant follows. */
const FUNCTION = new RegExp(String.raw`^[^=]*=\s*(?:async\b\s*)?(?:function\b[\s\w$*]*${ROUND}(?::[^={]*)?\s*${BODY}|(?:[\w$]+|${ROUND}(?::[^=]*)?)\s*=>(?:\s*${BODY}|(?:[^=]|=>|===?|(?<=[!<>])=)*$))`)
/** What plain values are written with. A name is none: what it stands for may be another value at another place. */
const PLAIN = /(?:'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`[^`\\$]*`)(?:\s*:)?|-?\b\d[\w.]*(?:\s*:)?|[\w$]+\s*:|\b(?:true|false|null|undefined|as const)\b|[\s[\]{},;]/g
const runsNothing = (constant: string) => {
  const code = constant.replace(/('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[^]|[^`\\])*`)|\/\*[^]*?\*\/|\/\/.*/g, '$1')
  return FUNCTION.test(code) || !code.replace(/^[^=]*=/, '').replace(PLAIN, '')
}
/** `name(…) {`: a method, when all its brackets are closed. A call with a callback leaves one open, unless a text in it has another. */
const METHOD = /^(?!(?:if|else|for|foreach|while|switch|catch|try|with|using|lock|fixed|synchronized|return|throw|await|yield|new|case|do)\b)(?!.*(?:->|\b(?:function|new|delegate)\b))[\w$#<[][^=;:.(]*\([^=;]*\)[^=;()]*\{$/
const NAME = /^(?:(?:export|default|declare|async|public|private|protected|internal|static|abstract|final|override|pub)\s+)*(?:function|class|interface|type|enum|struct|trait|def|fn|func|fun|protocol|const|let|var|val)\*?\s+(?:\([^()]*\)\s*)?([\p{L}_$][\p{L}\p{N}_$]*)/u
/** What these lines declare, when they are nothing but declarations: variables inside something else name nothing. More than two are counted. */
function nameOf(lines: Line[]) {
  const code = lines.filter(({ text }) => text && !COMMENT.test(text) && !/^[@(){}[\]]/.test(text))
  const least = Math.min(...code.map(({ indent }) => indent.length))
  const names = code.filter(({ indent }) => indent.length === least)
    .map(({ text }) => NAME.exec(text)?.[1] ?? (text.length < 300 && METHOD.test(text) ? /([\w$#]+)\s*(?:<[^()]*>)?\(/.exec(text)?.[1] : undefined))
  if (!names.length || !names.every(Boolean) || (least && code.some(({ text, indent }) => indent.length === least && /^(?:const|let|var|val)\b/.test(text)))) return
  return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '')
}
function enough(lines: Line[]) {
  let chars = 0
  return lines.some(({ text }) => (chars += text.match(/[\p{L}\p{N}_$]/gu)?.length ?? 0) >= MIN_CHARS)
}
const WORDS = /[\p{L}\p{N}_$][^\p{L}\p{N}_$]+[\p{L}\p{N}_$]/u

/** What was put before the old indentation, or taken from it; undefined when the one does not come from the other. */
const shiftOf = (old: Line, now: Line) =>
  now.indent.endsWith(old.indent) ? `+${now.indent.slice(0, now.indent.length - old.indent.length)}`
    : old.indent.endsWith(now.indent) ? `-${old.indent.slice(0, old.indent.length - now.indent.length)}` : undefined

function changedLines(files: ReviewFile[]) {
  const sides: { del: Line[]; add: Line[] } = { del: [], add: [] }
  let change = 0
  for (const { path, hunks } of files) for (const hunk of hunks ?? []) {
    change++
    // Nobody knows on which side of a quote the text is, as the hunk may start inside one: all of a side with an open quote may be text.
    const opens = (side: 'del' | 'add') => {
      let known: boolean | undefined
      return () => known ??= hunk.lines.some((l) => (l.type === 'ctx' || l.type === side) && turnsText(l.text))
    }
    const quoted = { del: opens('del'), add: opens('add') }
    for (const { type, text, oldNo, newNo } of hunk.lines) {
      if (type === 'ctx') change++
      const no = type === 'del' ? oldNo : newNo
      if (type === 'ctx' || no === undefined) continue
      const bare = text.trimStart()
      sides[type].push({ path, no, change, text: bare, indent: text.slice(0, text.length - bare.length), quoted: quoted[type] })
    }
  }
  return sides
}

/** Where each text is, by its index; -1: in several places. */
function places(lines: Line[]) {
  const at = new Map<string, number>()
  for (const [i, { text }] of lines.entries()) at.set(text, at.has(text) ? -1 : i)
  return at
}

/** The most lines two short stretches share, in their order. */
function shared(old: Line[], now: Line[], same: (a: Line, b: Line) => boolean): [Line, Line][] {
  if (!old.length || !now.length) return []
  const rest = [shared(old.slice(1), now, same), shared(old, now.slice(1), same)]
  if (same(old[0], now[0])) rest.unshift([[old[0], now[0]], ...shared(old.slice(1), now.slice(1), same)])
  return rest.reduce((most, next) => (next.length > most.length ? next : most))
}

export function findMoves(files: ReviewFile[]): Move[] {
  const { del, add } = changedLines(files)
  /** Enough of a statement to tell a place by. Asked again for the same text, as an opening waits for this. */
  const asked = new Map<string, boolean>()
  const isCode = (text: string) => {
    let code = asked.get(text)
    if (code === undefined) asked.set(text, code = !IMPORT.test(text) && !COMMENT.test(text) && WORDS.test(text))
    return code
  }
  const added = places(add)
  const [goneUsed, newUsed] = [new Set<number>(), new Set<number>()]
  /** The longest run around one pair of lines, of those that are in no block yet. */
  const grow = (old: number, now: number): Run | undefined => {
    const [gone, here] = [del[old], add[now]]
    const shift = shiftOf(gone, here)
    // One change replaced by the same lines in another indentation or order moved nowhere.
    if (shift === undefined || gone.change === here.change) return
    const same = (o: number, n: number) => {
      const [a, b] = [del[o], add[n]]
      return !!a && !!b && a.change === gone.change && b.change === here.change && a.text === b.text &&
        !goneUsed.has(o) && !newUsed.has(n) && (!a.text || shiftOf(a, b) === shift)
    }
    if (!same(old, now)) return
    let [up, down] = [0, 1]
    while (same(old - up - 1, now - up - 1)) up++
    while (same(old + down, now + down)) down++
    return { old: old - up, now: now - up, size: up + down, shift }
  }
  // A block needs a line that is in one place only on each side: a copy among several is left as it is.
  const anchors = [...places(del)].flatMap(([text, old]) => {
    const now = added.get(text) ?? -1
    return old < 0 || now < 0 ? [] : [[old, now, text] as const]
  })
  const runs: Run[] = []
  // The longest first: it takes the lines that also fit another block, such as a closing brace.
  let seen: Run | undefined
  const first = anchors.flatMap(([old, now, text]) => {
    if (seen && old >= seen.old && old < seen.old + seen.size && now - old === seen.now - seen.old) return [] // found from the line before
    if (!isCode(text)) return []
    seen = grow(old, now)
    return seen ? [{ old, now, size: seen.size }] : []
  })
  for (const { old, now } of first.sort((a, b) => b.size - a.size)) {
    const run = grow(old, now)
    if (!run) continue
    runs.push(run)
    for (let i = 0; i < run.size; i++) (goneUsed.add(run.old + i), newUsed.add(run.now + i))
  }
  const blocks: Run[][] = []
  for (const run of runs.sort((a, b) => a.old - b.old)) {
    const last = blocks.at(-1)?.at(-1)
    const [gone, here] = last ? [run.old - last.old - last.size, run.now - last.now - last.size] : [-1, -1]
    if (last && last.shift === run.shift && gone >= 0 && gone <= GAP && here >= 0 && here <= GAP &&
      del[last.old].change === del[run.old].change && add[last.now].change === add[run.now].change) blocks.at(-1)!.push(run)
    else blocks.push([run])
  }
  /** Whether a block is whole functions or the like, so that its place decides nothing: no line beside them is a step that came along.
   *  `within`: it stays in its file, where a constant that runs something is a step too. */
  const whole = (block: Run[]) => {
    const all = block.flatMap(({ old, now, size }) => Array.from({ length: size }, (_, i) => ({ ...del[old + i], top: !del[old + i].indent && !add[now + i].indent })))
    const lines = all.filter(({ text }) => text && !/^@/.test(text) && !COMMENT.test(text))
    // All lines of each constant at the top, its comments too: a line that looks like one may be code (`* rate()`).
    const constants = new Map<(typeof all)[number], string[]>()
    let constant: string[] = []
    for (const line of all) {
      if (line.top && (DECLARES.test(line.text) || TOP.test(line.text))) constants.set(line, (constant = []))
      constant.push(line.indent + line.text)
    }
    const declares = (line: (typeof all)[number]) => {
      const { path, text, top } = line
      return DECLARES.test(text) || (top && TOP.test(text) && runsNothing(constants.get(line)!.join('\n'))) ||
        (/\.(?:[cm]?[jt]sx?|java|cs)$/i.test(path) || (top && /\.(?:c|cc|cpp|cxx|h|hh|hpp)$/i.test(path))) && text.length < 300 && METHOD.test(text) && text.split('(').length === text.split(')').length
    }
    return lines.length > 0 && declares(lines[0]) && lines.every((line) => line.indent.length > lines[0].indent.length || /^[)\]}{]/.test(line.text) || declares(line))
  }
  // Other lines are steps of something: out of a condition, into a loop or before a check they do something else. So they are no move within
  // their file, and between two files they keep the order and the indentation of all that went the same way.
  const sure = new Map<string, Run[][]>()
  const cross = (x: Run, y: Run) => x.old < y.old !== x.now < y.now
  const length = (block: Run[]) => block.reduce((sum, run) => sum + run.size, 0)
  for (const { block, free } of blocks.map((block) => ({ block, free: whole(block) })).sort((a, b) => Number(b.free) - Number(a.free) || length(b.block) - length(a.block))) {
    const [{ old, now, shift }] = block
    const way = `${del[old].path}\0${add[now].path}`
    const others = sure.get(way) ?? []
    if (!free && (del[old].path === add[now].path || others.some((other) => other[0].shift !== shift || other.some((x) => block.some((y) => cross(x, y)))))) continue
    sure.set(way, [...others, block])
  }
  return [...sure.values()].flat().sort(([a], [b]) => a.old - b.old).flatMap((block) => {
    const same = block.flatMap(({ old, now, size }) => Array.from({ length: size }, (_, i) => [old + i, now + i] as const))
    const code = same.map(([old]) => del[old]).filter((line) => isCode(line.text))
    // An empty line can come along, but it is no place to name.
    const [[old, now], [oldEnd, nowEnd]] = [same.find(([o]) => del[o].text) ?? same[0], same.at(-1)!]
    if (code.length < MIN_LINES || !enough(code)) return []
    // Another function that looks like it is no move: two thirds of the code in the block are the same lines.
    const most = Math.max(...[del.slice(old, oldEnd + 1), add.slice(now, nowEnd + 1)].map((lines) => lines.filter((line) => isCode(line.text)).length))
    if (code.length * 3 < most * 2) return []
    if (block[0].shift.length > 1 && (![del[old].path, add[now].path].every((path) => FREE.test(path)) || code.filter(({ text }) => /[=(){}[\];]/.test(text)).length * 2 < code.length || same.some(([o, n]) => del[o].quoted() || add[n].quoted()))) return []
    const end = (lines: Line[], from: number, to: number): MoveEnd => {
      const name = nameOf(lines.slice(from, to + 1))
      return { path: lines[from].path, start: lines[from].no, end: lines[to].no, ...(name ? { name } : {}) }
    }
    // What is between two of its runs changed, but for lines too common to be found by, such as a brace: those came along.
    const steps: Step[] = []
    const changed = ({ no, indent, text }: Line): Changed => ({ no, text: indent + text })
    const kept = same.filter(([o]) => o >= old)
    for (const [i, [o, n]] of kept.slice(1).entries()) {
      const gone = del.slice(kept[i][0] + 1, o)
      const came = add.slice(kept[i][1] + 1, n)
      const along = shared(gone, came, (a, b) => a.text === b.text && (!a.text || shiftOf(a, b) === block[0].shift) && !goneUsed.has(del.indexOf(a, kept[i][0])) && !newUsed.has(add.indexOf(b, kept[i][1])))
      let [a, b] = [0, 0]
      for (const [c, d] of [...along.map(([x, y]) => [gone.indexOf(x), came.indexOf(y)]), [gone.length, came.length]]) {
        if (c > a || d > b) steps.push({ old: gone.slice(a, c).map(changed), new: came.slice(b, d).map(changed), above: add[kept[i][1] + 1 + b].no })
        ;[a, b] = [c + 1, d + 1]
      }
    }
    return [{
      from: end(del, old, oldEnd),
      to: end(add, now, nowEnd),
      same: same.map(([o, n]): [number, number] => [del[o].no, add[n].no]),
      steps
    }]
  })
}

/** The ends of every move, by the file they are in. */
export function moveEnds(files: ReviewFile[]): Map<string, End[]> {
  const ends = new Map<string, End[]>()
  for (const { from, to, steps } of findMoves(files)) {
    const [old, now] = (['old', 'new'] as const).map((side) => steps.flatMap((step) => step[side].map(({ no }) => no)))
    for (const end of [{ side: 'old', at: from, other: to, changed: old, steps }, { side: 'new', at: to, other: from, changed: now, steps }] satisfies End[]) {
      ends.set(end.at.path, [...(ends.get(end.at.path) ?? []), end])
    }
  }
  return ends
}

/** How many lines were removed, added and edited on the way. At one spot an old line and a new one, both with text, are one edited line, pair by pair.
 *  What is left over was removed or added, and so is every empty line: no code became another there. */
export function tally(steps: Step[]) {
  const sum = { removed: 0, added: 0, edited: 0 }
  for (const step of steps) {
    const pairs = Math.min(...[step.old, step.new].map((lines) => lines.filter(({ text }) => text.trim()).length))
    sum.edited += pairs
    sum.removed += step.old.length - pairs
    sum.added += step.new.length - pairs
  }
  return sum
}

/** What stands in the text for the title above a block: one line of its side with the number 0, which no line of a file has, so that whatever
 *  counts lines counts it too. Not the same on both sides, or a diff would pair them. */
export const TITLE = { old: '⇄', new: '⇆' }
export const withoutTitles = (text: string) => text.replace(/^[⇄⇆](?:\r?\n|$)/gm, '')
type Span = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
/** What is selected of a text (`lines`, with their numbers `nos`), without what is no line of its file: titles and dropped lines. */
export function codeOf(lines: string[], nos: (number | undefined)[], sel: Span) {
  return lines.flatMap((line, i) => {
    const n = i + 1
    if (n < sel.startLineNumber || n > sel.endLineNumber || nos[i] === 0) return []
    return [line.slice(n === sel.startLineNumber ? sel.startColumn - 1 : 0, n === sel.endLineNumber ? sel.endColumn - 1 : undefined)]
  }).join('\n')
}
/** How an end shows while moved code folds or hides. `out`: its lines that are left out while it is not `open`, as [first, last]. `title`: whether it has one.
 *  `away`: what changed on the way shows at the other end only. */
export type EndLook = { end: End; out: [number, number][]; open: boolean; title: boolean; away: boolean }
/** The lines of an end that can be left out. What changed on the way stays, unless it shows at the other end (`away`), and so do `pins`: each with
 *  the line before and after it. */
export function leftOut({ side, at, steps }: End, pins: { from: number; to?: number }[], away: boolean): [number, number][] {
  const stay = pins.filter(({ from, to = from }) => from <= at.end && to >= at.start).map(({ from, to = from }) => [from - 1, to + 1])
  if (!away) for (const { old, new: now, above } of steps) {
    if (side === 'new') stay.push([above - 1, above + now.length])
    else if (old.length) stay.push([old[0].no - 1, old.at(-1)!.no + 1])
  }
  const out: [number, number][] = []
  let next = at.start
  for (const [from, to] of [...stay.sort((x, y) => x[0] - y[0]), [at.end + 1, at.end + 1]]) {
    if (from > next) out.push([next, from - 1])
    next = Math.max(next, to + 1)
  }
  return out
}
export const sizeOf = (lines: [number, number][]) => lines.reduce((sum, [from, to]) => sum + to - from + 1, 0)
/** Lines left out of a hunk, `after` so many of the lines it shows. */
type Cut = { look: EndLook; after: number; size: number }
export type CutHunk = Hunk & { cuts?: Cut[] }

/** The file with a line for the title above each block, before its first line that shows. At its new place, each line that was dropped on the way
 *  stands where it was: a removed line, with the number 0 too. `looks`: the ends that may be folded or hidden, without their lines that are left out. */
export function addTitles(file: ReviewFile, ends: End[], looks: EndLook[] = []): ReviewFile {
  if (!ends.length || !file.hunks) return file
  const closed = looks.filter((x) => !x.open && x.out.length)
  const bare = new Set(looks.flatMap((x) => (x.title ? [] : [x.end])))
  const left = new Set(ends)
  const dropped = new Set(ends.flatMap(({ side, at, steps }) => (side === 'new' ? steps.filter((step) => step.old.length).map((step) => ({ ...step, at })) : [])))
  return { ...file, hunks: file.hunks.map((hunk): CutHunk => {
    const cuts: Cut[] = []
    const lines: Hunk['lines'] = []
    for (const line of hunk.lines) {
      if (line.type === 'ctx' || (!left.size && !dropped.size && !closed.length)) { lines.push(line); continue }
      const [side, no] = line.type === 'del' ? ['old', line.oldNo!] as const : ['new', line.newNo!] as const
      const starts = [...left].filter((end) => end.side === side && no >= end.at.start && no <= end.at.end)
      for (const end of starts) left.delete(end)
      const gone = side === 'new' ? [...dropped].filter((step) => no >= step.above && no <= step.at.end) : []
      for (const step of gone) dropped.delete(step)
      // Those of the block around it come before the title of a block that starts here.
      const [own, around] = [true, false].map((mine) => gone.filter((step) => starts.some((end) => end.at === step.at) === mine)
        .flatMap((step) => step.old.map(({ text }) => ({ type: 'del' as const, oldNo: 0, text }))))
      lines.push(
        ...around,
        ...starts.filter((end) => !bare.has(end)).map(() => (side === 'old' ? { type: 'del' as const, oldNo: 0, text: TITLE.old } : { type: 'add' as const, newNo: 0, text: TITLE.new })),
        ...own
      )
      const look = closed.find((x) => x.end.side === side && x.out.some(([from, to]) => no >= from && no <= to))
      const last = cuts.at(-1)
      if (!look) lines.push(line)
      else if (last?.look === look && last.after === lines.length) last.size++
      else cuts.push({ look, after: lines.length, size: 1 })
    }
    return { ...hunk, lines, ...(cuts.length ? { cuts } : {}) }
  }) }
}

/** Model lines, `end` not included. */
type Lines = [from: number, end: number]
export type Part = { old: Lines; new: Lines; step: boolean }
/** The parts of the two texts that differ, to compare one by one, so that each dropped line stays where it was: a diff of the whole would put it
 *  above all the new lines around it. Never over a line that stayed. `step`: dropped lines and what came right in their place, which is one change. */
export function partsAt(sides: Pick<Sides, 'dropped' | 'pairs' | 'oldNos' | 'newNos'>, ends: End[]): Part[] {
  const came = new Map(ends.flatMap(({ side, steps }) => (side === 'new' ? steps.map((step) => [step.above, new Set(step.new.map(({ no }) => no))] as const) : [])))
  const parts: Part[] = []
  let [old, now] = [1, 1]
  const upTo = (o: number, n: number, step = false) => {
    if (o > old || n > now) parts.push({ old: [old, o], new: [now, n], step })
    ;[old, now] = [o, n]
  }
  for (const { at: [o, n], size } of [...sides.pairs.map((at) => ({ at, size: 0 })), ...sides.dropped].sort((a, b) => a.at[0] - b.at[0])) {
    upTo(o, n)
    if (!size) [old, now] = [o + 1, n + 1]
    else {
      // As far as they show: one can be in a row of formatting changes, or in another block, whose title and dropped lines are parts of their own.
      const nos = came.get(sides.newNos[n - 1]!)
      let end = n
      while (nos?.has(sides.newNos[end - 1]!)) end++
      upTo(o + size, end, true)
    }
  }
  upTo(sides.oldNos.length + 1, sides.newNos.length + 1)
  return parts
}
