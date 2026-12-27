/** Moved code: blocks of changed lines that were cut in one place of the change and pasted in another. Pure.
 *  Git's `--color-moved` rules, stricter, as a false "moved" hides a real change: what is not sure stays removed and added. */
import type { Hunk, ReviewFile } from './format'

/** `start` to `end` are the file's own line numbers: of the old side where the block left, of the new side where it is now. `name`: what moved, when all of it has one. */
export type MoveEnd = { path: string; start: number; end: number; name?: string }
/** `same`: [old, new] line numbers of the lines that are the same but for one indentation of the whole block. The others in it changed on the way. */
export type Move = { from: MoveEnd; to: MoveEnd; same: [number, number][] }
/** One end of a block, for the file it is in. `changed`: its lines that are other ones at the other end. `count`: changed lines and all lines, the same at both ends. */
export type End = { side: 'old' | 'new'; at: MoveEnd; other: MoveEnd; changed: number[]; count: [number, number] }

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
    return [{
      from: end(del, old, oldEnd),
      to: end(add, now, nowEnd),
      same: same.map(([o, n]): [number, number] => [del[o].no, add[n].no])
    }]
  })
}

/** The ends of every move, by the file they are in. */
export function moveEnds(files: ReviewFile[]): Map<string, End[]> {
  const ends = new Map<string, End[]>()
  for (const { from, to, same } of findMoves(files)) {
    const [old, now] = [from, to].map(({ start, end }, i) => {
      const kept = new Set(same.map((pair) => pair[i]))
      return Array.from({ length: end - start + 1 }, (_, k) => start + k).filter((no) => !kept.has(no))
    })
    // Lines can also be added or dropped on the way: both ends tell of the one with more.
    const most = Math.max(old.length, now.length)
    const count: End['count'] = [most, same.filter(([no]) => no >= from.start).length + most] // an empty line before the first is not in it
    for (const end of [{ side: 'old', at: from, other: to, changed: old, count }, { side: 'new', at: to, other: from, changed: now, count }] satisfies End[]) {
      ends.set(end.at.path, [...(ends.get(end.at.path) ?? []), end])
    }
  }
  return ends
}

/** What stands in the text for the title above a block: one line of its side with the number 0, which no line of a file has, so that whatever
 *  counts lines counts it too. Not the same on both sides, or a diff would pair them. */
export const TITLE = { old: '⇄', new: '⇆' }
export const withoutTitles = (text: string) => text.replace(/^[⇄⇆](?:\r?\n|$)/gm, '')
/** The file with a line for the title above each block, before its first line that shows. */
export function addTitles(file: ReviewFile, ends: End[]): ReviewFile {
  if (!ends.length || !file.hunks) return file
  const left = new Set(ends)
  return { ...file, hunks: file.hunks.map((hunk) => ({ ...hunk, lines: hunk.lines.flatMap((line): Hunk['lines'] => {
    if (line.type === 'ctx' || !left.size) return [line]
    const [side, no] = line.type === 'del' ? ['old', line.oldNo!] as const : ['new', line.newNo!] as const
    const starts = [...left].filter((end) => end.side === side && no >= end.at.start && no <= end.at.end)
    for (const end of starts) left.delete(end)
    return [...starts.map(() => (side === 'old' ? { type: 'del' as const, oldNo: 0, text: TITLE.old } : { type: 'add' as const, newNo: 0, text: TITLE.new })), line]
  }) })) }
}
