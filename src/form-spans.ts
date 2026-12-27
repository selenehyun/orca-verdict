/** Changed lines that may differ only in form, told from the hunks alone, and the file with such lines folded. Pure. What is found here is a
 *  guess: src/forms.mjs proves it over the whole files. */
import { fileStatus, type Hunk, type ReviewFile, textTag } from './format'

/** Real line numbers, first and last, on each side. `tag`: tells its lines apart from any others, also after a refresh moved them. */
export type FormSpan = { old: [number, number]; new: [number, number]; tag: string }

const SCRIPT = /\.[cm]?[jt]sx?$/i
/** The languages src/forms.mjs can prove. */
const LANGUAGE = /\.(?:[cm]?[jt]sx?|jsonc?|css|scss|less|go|java|kts?|swift|cs|c|cc|cpp|cxx|h|hh|hpp|m|mm|rs)$/i
/** In a changed run with real changes, a part this long folds by itself: as many lines as Focus view hides at least. */
const MIN_PART = 3
/** The most pairs of lines compared in one run: past it only its start and end are. */
const MAX_PAIRS = 1_000_000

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

const found = new WeakMap<Hunk[], FormSpan[]>()
export function formSpans(file: ReviewFile): FormSpan[] {
  if (!file.hunks || !LANGUAGE.test(file.path) || fileStatus(file) !== 'modified') return []
  const had = found.get(file.hunks)
  if (had) return had
  const spans: FormSpan[] = []
  for (const { lines } of file.hunks) {
    for (let i = 0; i < lines.length; ) {
      if (lines[i].type === 'ctx') { i++; continue }
      const del: typeof lines = []
      const add: typeof lines = []
      for (; i < lines.length && lines[i].type !== 'ctx'; i++) (lines[i].type === 'del' ? del : add).push(lines[i])
      if (!del.length || !add.length) continue
      /** Lines `a` to `b` of the old ones and `c` to `d` of the new ones, the ends not included. */
      const put = (a: number, b: number, c: number, d: number) => {
        const [old, now] = [del.slice(a, b), add.slice(c, d)]
        if (!now.some((l) => /[\p{L}\p{N}]/u.test(l.text)) || [...old, ...now].some((l) => inComment(l.text))) return
        spans.push({ old: [old[0].oldNo!, old.at(-1)!.oldNo!], new: [now[0].newNo!, now.at(-1)!.newNo!], tag: textTag([...old, { text: '' }, ...now].map((l) => l.text.replace(/\r$/, '')).join('\n')) })
      }
      const [was, now] = [del, add].map((side) => side.map((l) => (inComment(l.text) ? `\0${l.text}` : l.text.trim())))
      const alike = (a: number, b: number, c: number, d: number) => a < b && c < d && SCRIPT.test(file.path) && words(was.slice(a, b)) === words(now.slice(c, d))
      const all = was.length === now.length && was.every((text, k) => text === now[k])
      if (![...was, ...now].some((text) => text[0] === '\0') && (all || alike(0, was.length, 0, now.length))) { put(0, was.length, 0, now.length); continue }
      // Parts of it: runs of the same lines, joined where what lies between is alike too.
      let part: [number, number, number, number] | undefined
      // Not where a bracket opened or closed before it in the run: the same lines stand under another condition then.
      const depth = (side: string[], n: number) => side.slice(0, n).join('\n').replace(/(["'`])(?:\\[^]|(?!\1)[^\\\n])*\1/g, '').split('').reduce((sum, c) => sum + ('{(['.includes(c) ? 1 : '})]'.includes(c) ? -1 : 0), 0)
      const end = () => part && part[1] - part[0] >= MIN_PART && part[3] - part[2] >= MIN_PART && depth(was, part[0]) === depth(now, part[2]) && put(...part)
      for (const [o, n] of pairs(was, now)) {
        if (was[o][0] === '\0') { end(); part = undefined; continue }
        if (part && ((o === part[1] && n === part[3]) || alike(part[1], o, part[3], n))) part = [part[0], o + 1, part[2], n + 1]
        else {
          end()
          part = [o, o + 1, n, n + 1]
        }
      }
      end()
    }
  }
  found.set(file.hunks, spans)
  return spans
}

/** Whether every changed line of the file is in one of `spans`. */
export const allForm = (file: ReviewFile, spans: FormSpan[]) =>
  spans.length > 0 && file.hunks!.every((hunk) => hunk.lines.every((l) => l.type === 'ctx' || spans.some((x) => (l.type === 'del' ? l.oldNo! >= x.old[0] && l.oldNo! <= x.old[1] : l.newNo! >= x.new[0] && l.newNo! <= x.new[1]))))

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
/** The file with each of `spans` as one line. */
export function foldSpans(file: ReviewFile, spans: FormSpan[]): ReviewFile {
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
        lines.push({ type: 'ctx', text: `${FOLDED} ${brackets(add.splice(0, span.new[1] - span.new[0] + 1).map((l) => l.text))}`.trimEnd() })
      }
      lines.push(...del, ...add)
    }
    return { ...hunk, lines }
  }) }
}
