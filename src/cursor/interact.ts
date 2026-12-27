// What the cursor does when the person works with the content itself: selects or drags code, clicks or
// double-clicks an identifier or a value, selects text in a card or a walkthrough step, copies. Pure:
// the settle rule (nothing fires while a selection is still being adjusted) and the instant answers
// (<100 ms, no model) read only the review's own hunks, so they are tested without a screen.
import { PRIORITY, type AnchorRef, type Cue, type Feature, type Side } from './cue'
import { atLeast, shorten, type Level } from './screen'
import { type CitationOrigin, readHead, type Review, type ReviewFile, type SelectionRange } from '../format'
import { t } from '../i18n'
import { promptPath } from '../pr-digest'

/** A selection that settled: where it is and what it says. Lines are real file lines. */
export type Selected = {
  how: 'drag' | 'click' | 'double' | 'copy'
  text: string
  omitted?: number
  where: 'code' | 'card' | 'step'
  path?: string
  side?: Side
  line?: number
  endLine?: number
  /** Where the text starts in `line` (1-based): which of two equal values was picked. */
  col?: number
  endCol?: number
  /** The card the text is in (card/step selections). */
  findingId?: string
}

export const MAX_EXPLAIN_SELECTION = 8_000
export function selectionExcerpt(text: string) {
  const omitted = text.length - MAX_EXPLAIN_SELECTION
  if (omitted <= 0) return { text }
  const half = MAX_EXPLAIN_SELECTION / 2
  return { text: text.slice(0, half) + text.slice(-half), omitted }
}
export type Place = { path: string; side: Side; line: number; col: number; len: number }

/** How long a selection must stay unchanged, with the pointer up, before anything reacts. */
export const SETTLE_MS = 250
/** A click on a word may be the first half of a double-click (macOS' default interval is ~500 ms):
 *  it waits this long, so one double-click yields one answer, not a click's and then a double's. */
export const DOUBLE_MS = 450
export const selKey = (s: Selected) => `${s.where}|${s.path ?? ''}|${s.side ?? ''}|${s.line ?? ''}-${s.endLine ?? ''}${s.col ? `:${s.col}` : ''}:${s.endCol ?? ''}|${s.text}`

/** The debounce: a selection counts once it has not changed for SETTLE_MS (a click: DOUBLE_MS) with the
 *  pointer up, and only when it differs from the last one that counted. Clearing it lets the same one
 *  count again. */
const wait = (s: Selected) => (s.how === 'click' ? DOUBLE_MS : SETTLE_MS)
export class Settle {
  private down = false
  private pending: Selected | null = null
  private at = -Infinity
  private last = ''
  private clicked = false

  pointer(down: boolean, now: number) {
    this.down = down
    this.at = now
  }
  change(sel: Selected | null, now: number) {
    this.pending = sel
    this.at = now
    if (!sel) this.last = ''
    if (sel?.how === 'click') this.clicked = true // also one that never settles: it closed the explanation
  }
  /** The settled selection, once; null while it is still moving, empty or already counted. */
  take(now: number): Selected | null {
    const p = this.pending
    if (!p || this.down || now - this.at < wait(p)) return null
    const k = selKey(p)
    // The same word dragged or double-clicked after a click asks for more than the click did.
    if (k === this.last && (!this.clicked || p.how === 'click')) return null
    this.last = k
    if (p.how !== 'click') this.clicked = false
    return p
  }
  /** When take() could next return something, or null. */
  dueAt(): number | null {
    return this.pending && !this.down ? this.at + wait(this.pending) : null
  }
}

/** The selection as the ask box quotes it: its lines kept (the common indent removed), clipped, and where. */
export type Quote = { text: string; where?: string; origin?: CitationOrigin }
export function quoteOf(s: Selected, max = 1200): Quote {
  const lines = s.text.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '').split('\n')
  // A drag usually starts mid-line: the first line has no indent of its own, so it does not count.
  const rest = lines.slice(1).filter((l) => l.trim())
  const indent = rest.length ? Math.min(...rest.map((l) => /^[ \t]*/.exec(l)![0].length)) : 0
  let text = [lines[0].trimStart(), ...lines.slice(1).map((l) => l.slice(indent))].join('\n')
  if (text.length > max) text = text.slice(0, max - 1) + '…'
  const where = s.path && s.line ? `${promptPath(s.path)}:${s.line}${s.endLine && s.endLine !== s.line ? `-${s.endLine}` : ''}${s.side === 'old' ? ' base' : ''}` : undefined
  const origin: CitationOrigin | undefined = s.side && s.path && s.line ? { path: s.path, ref: s.side === 'old' ? 'base' : 'head', line: s.line, ...(s.endLine ? { endLine: s.endLine } : {}) } : undefined
  return { text, ...(where ? { where } : {}), ...(origin ? { origin } : {}) }
}
/** What the request says: the person's words, then the quoted code as a fenced block. */
export const withQuote = (said: string, q?: Quote) => (q ? [said, `${q.where ?? ''}\n\`\`\`\n${q.text}\n\`\`\``.trim()].filter(Boolean).join('\n\n') : said)

// ---------- reading the diff ----------

const IDENT = /^[A-Za-z_$][\w$]*$/
const isIdent = (s: string) => IDENT.test(s) && s.length >= 2
/** Numbers, quoted strings, identifiers, then any other single character. */
const TOKEN = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`|-?\d[\w.]*|[A-Za-z_$][\w$]*|\S/g
const isLiteral = (tok: string) => /^(["'`]|-?\d)/.test(tok) || tok === 'true' || tok === 'false' || tok === 'null'

/** The text on one side of a file's hunks, by real line number. */
export function sideLines(file: ReviewFile, side: Side): Map<number, string> {
  const out = new Map<number, string>()
  for (const h of file.hunks ?? [])
    for (const l of h.lines) {
      const no = side === 'new' ? (l.type !== 'del' ? l.newNo : undefined) : l.type !== 'add' ? l.oldNo : undefined
      if (no) out.set(no, l.text)
    }
  return out
}

export const selectionHead = (r: Review) => r.github?.headSha ?? readHead(r.repo) ?? ''
export const selectionBase = (r: Review) => r.github?.mergeBase ?? r.repo?.mergeBase ?? (r.github ? `${r.github.baseSha}...${r.github.headSha}` : undefined)

export function rangeCode(file: ReviewFile | undefined, range: Pick<SelectionRange, 'side' | 'line' | 'endLine' | 'col' | 'endCol'>): string | undefined {
  if (!file) return
  const { side, line, endLine, col, endCol } = range
  const lines = sideLines(file, side)
  if (!lines.has(line) || !lines.has(endLine)) return
  return [...lines].filter(([n]) => n >= line && n <= endLine)
    .map(([n, text]) => text.slice(n === line ? col - 1 : 0, n === endLine ? endCol - 1 : undefined)).join('\n')
}

export const selectionChanged = (r: Review, x: SelectionRange) =>
  selectionHead(r) !== x.head || (x.side === 'old' && !!x.baseRevision && selectionBase(r) !== x.baseRevision) ||
  rangeCode(r.files.find((f) => f.path === x.path), x) !== x.code

/** The changed line paired with this one on the other side: the i-th removed line of a change block
 *  with its i-th added line. Context and unpaired lines have none. */
export function pairedLine(file: ReviewFile, side: Side, line: number): { line: number; text: string } | undefined {
  for (const h of file.hunks ?? []) {
    const ls = h.lines
    for (let i = 0; i < ls.length; ) {
      if (ls[i].type === 'ctx') {
        i++
        continue
      }
      const dels: typeof ls = []
      const adds: typeof ls = []
      while (i < ls.length && ls[i].type === 'del') dels.push(ls[i++])
      while (i < ls.length && ls[i].type === 'add') adds.push(ls[i++])
      const from = side === 'new' ? adds : dels
      const to = side === 'new' ? dels : adds
      const k = from.findIndex((l) => (side === 'new' ? l.newNo : l.oldNo) === line)
      if (k >= 0 && to[k]) return { line: (side === 'new' ? to[k].oldNo : to[k].newNo) ?? 0, text: to[k].text }
    }
  }
  return undefined
}

/** A value the change touched: the selected literal's counterpart on the other side, or for a config
 *  key (`retries: 3`, `MAX = 5`) its value on both sides. Undefined when nothing differs. `col`: where the
 *  selection starts in `here`, so a value written twice means the one picked. */
export function valueChange(sel: string, here: string, there: string, col?: number): { key?: string; was: string; now: string } | undefined {
  const s = sel.trim()
  const toks = [...here.matchAll(TOKEN)]
  const a = toks.map((m) => m[0])
  const b: string[] = there.match(TOKEN) ?? []
  const start = col === undefined ? undefined : col - 1 + sel.length - sel.trimStart().length
  const i = toks.findIndex((m) => m[0] === s && (start === undefined || m.index === start))
  if (i < 0) return undefined
  const valueAfter = (line: string, key: string) => {
    const m = new RegExp(`(?:^|[^\\w$-])["']?${escape(key)}["']?\\s*[:=]\\s*(.+?)\\s*[,;]?\\s*$`).exec(line)
    return m?.[1]
  }
  if (!isLiteral(s) && (a[i + 1] === ':' || a[i + 1] === '=') && a[i + 2] !== '=') {
    const was = valueAfter(there, s)
    const now = valueAfter(here, s)
    return was !== undefined && now !== undefined && was !== now ? { key: s, was: shorten(was, 24), now: shorten(now, 24) } : undefined
  }
  if (!isLiteral(s) || a.length !== b.length) return undefined
  // Same shape on both sides: the token in the same place is the old value.
  return b[i] !== s && a.every((x, j) => j === i || x === b[j] || isLiteral(x)) ? { was: b[i], now: s } : undefined
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Every whole-word occurrence on one side of every file's hunks. */
export function occurrences(files: ReviewFile[], word: string, side: Side): Place[] {
  if (!isIdent(word)) return []
  const re = new RegExp(`(?<![\\w$])${escape(word)}(?![\\w$])`, 'g')
  const out: Place[] = []
  for (const f of files)
    for (const [line, text] of sideLines(f, side)) for (const m of text.matchAll(re)) out.push({ path: f.path, side, line, col: m.index + 1, len: word.length })
  return out
}

/** Words that open a block the way a method does, in every language or in the files named: `if (x) {` defines nothing, but
 *  `lock(key) {` does outside C#. Only that form: `const lock = …` and `async lock(k) {` are always found. */
const CONTROL: [RegExp, string[]][] = [
  [/(?:)/, ['if', 'elif', 'for', 'while', 'switch', 'catch']],
  [/(?<!\.([cm]?[jt]sx?|vue|svelte|java|kts?|swift|dart|go|rs|astro|html?|g[jt]s))$/i, ['foreach', 'until', 'unless']], // also C++ (Qt), PHP, PowerShell, Perl
  [/\.cs$/i, ['using', 'lock', 'fixed']],
  [/\.(java|kts?|scala|groovy)$/i, ['synchronized']],
  [/\.(kts?|groovy|[cm]?js)$/i, ['with']]
]
/** Where the identifier is declared in the diff (new side first), if it is. */
export function definition(files: ReviewFile[], word: string): Place | undefined {
  if (!isIdent(word)) return undefined
  const w = escape(word)
  const declIn = (path: string) => [
    new RegExp(`\\b(?:function\\*?|const|let|var|class|interface|type|enum|def|fn|func|struct)\\s+${w}(?![\\w$])`),
    // a method or a property holding a function: `  async name(a) {`, `name = (a) =>`, `name: function`
    new RegExp(`^\\s*(?:(?:export|public|private|protected|static|async|readonly|override)\\s+)${CONTROL.some(([files, words]) => files.test(path) && words.includes(word)) ? '+' : '*'}${w}\\s*(?:<[^>]*>)?\\([^)]*\\)\\s*(?::[^{]+)?\\{\\s*$`),
    new RegExp(`^\\s*(?:(?:export|public|private|protected|static|readonly)\\s+)*${w}\\s*[:=]\\s*(?:async\\s*)?(?:function\\b|\\([^)]*\\)\\s*=>)`)
  ]
  for (const side of ['new', 'old'] as const)
    for (const f of files) {
      const decl = declIn(f.path)
      for (const [line, text] of sideLines(f, side)) {
        const m = decl.map((re) => re.exec(text)).find(Boolean)
        if (m) return { path: f.path, side, line, col: text.search(new RegExp(`(?<![\\w$])${w}(?![\\w$])`)) + 1, len: word.length }
      }
    }
  return undefined
}

/** The first `file:line` (or `file:12-14`) in a text that names a file of this review. */
export function refIn(text: string, files: ReviewFile[]): { path: string; line: number; endLine: number } | undefined {
  // Not the end of another name or of a path this review does not have (`./` aside). A letter of another script ends an ASCII
  // path's sentence (`은src/a.ts`) but is part of a name in that script.
  // In an open `…` a name after a space is the end of another path written there (`my notes.md`); one with a folder is a path
  // of its own after plain words, as in a command (`vitest src/a.ts`).
  const partOf = (at: string, name: string) => {
    const quotes = at.slice(at.lastIndexOf('\n') + 1).split('`')
    return /\s$/.test(at) && quotes.length % 2 === 0 && (/[\\/]/.test(quotes.at(-1)!) || !name.includes('/') || !files.some((f) => f.path === name))
  }
  const ends = (before: string, name: string) =>
    before.endsWith(name) && !partOf(before.slice(0, -name.length), name) && !(/^[\w.]/.test(name) ? /[\w.\\/-]$/ : /[\p{L}\p{N}_.\\/-]$/u).test(before.slice(0, -name.length).replace(/(^|[^\w.\\/-])\.[\\/]$/, '$1'))
  const longest = (names: { path: string; name: string }[]) => names.filter((x) => names.every((y) => y.name.length <= x.name.length))
  const whole = files.map(({ path }) => ({ path, name: path }))
  const parts = whole.flatMap(({ path }) => [...path.matchAll(/\//g)].map((x) => ({ path, name: path.slice(x.index + 1) })))
  for (const m of text.matchAll(/:(\d+)(?:-(\d+))?/g)) {
    // The review's own paths are looked for before the colon, since a path may hold any character: as they are, then as Windows
    // writes them, then from any folder on, when that names one file only.
    const before = text.slice(0, m.index)
    const slashed = before.replace(/\\/g, '/')
    const exact = longest(whole.filter((x) => ends(before, x.name)))[0] ?? longest(whole.filter((x) => ends(slashed, x.name)))[0]
    const short = exact ? [] : longest(parts.filter((x) => ends(slashed, x.name)))
    const hit = exact ?? (short.length === 1 ? short[0] : undefined)
    if (!hit) continue
    const line = Number(m[1])
    return { path: hit.path, line, endLine: Math.max(line, Number(m[2] ?? line)) }
  }
  return undefined
}

type FindingRef = { id: string; file: string; line: number; endLine?: number; title: string; shortTitle?: string }
const span = (f: FindingRef) => [f.line, f.endLine ?? f.line] as const
/** The finding whose lines the selection overlaps, else the closest one in its file. */
export function nearestFinding(findings: FindingRef[], sel: Pick<Selected, 'path' | 'line' | 'endLine'>): { finding: FindingRef; overlaps: boolean } | undefined {
  if (!sel.path || !sel.line) return undefined
  const a = sel.line
  const b = sel.endLine ?? a
  let best: { finding: FindingRef; d: number } | undefined
  for (const f of findings) {
    if (f.file !== sel.path) continue
    const [x, y] = span(f)
    const d = b < x ? x - b : a > y ? a - y : 0
    if (!best || d < best.d) best = { finding: f, d }
  }
  return best && { finding: best.finding, overlaps: best.d === 0 }
}

// ---------- the instant answer ----------

export type InteractContext = {
  level: Level
  files: ReviewFile[]
  findings: FindingRef[]
  /** The open card's finding. */
  current?: string
  off?: ReadonlySet<Feature>
}
export type Instant = {
  kind: 'ref' | 'value' | 'finding' | 'symbol' | 'none'
  cues: Cue[]
  /** Painted at every level but off: the selected identifier's other places in the diff. */
  occurrences: Place[]
  definition?: Place
}

const lines = (path: string, side: Side, line: number, endLine = line): AnchorRef => ({ kind: 'lines', path, side, line, endLine })

/** One instant answer, most specific first: a file:line named in a card or step → a guide there; a
 *  changed value → its old ↔ new; lines a finding is about → that finding's card; an identifier → its
 *  uses and a guide to its definition. Quiet paints the uses only: no words, no moves. */
export function instantFor(sel: Selected, ctx: InteractContext, again = false): Instant {
  const none: Instant = { kind: 'none', cues: [], occurrences: [] }
  if (ctx.level === 'off' || ctx.off?.has('names') || !sel.text.trim()) return none
  const word = sel.text.trim()
  const side: Side = sel.side ?? 'new'
  const occ = sel.where === 'code' || isIdent(word) ? occurrences(ctx.files, word, side) : []
  const def = occ.length ? definition(ctx.files, word) : undefined
  const speak = atLeast(ctx.level, 'normal') && !again
  let n = 0
  const cue = (c: Omit<Cue, 'id' | 'priority'>): Cue => ({ id: `rule:select:${n++}`, priority: PRIORITY.answer, feature: 'names', ...c })
  const out = (kind: Instant['kind'], cues: Cue[]): Instant => ({ kind, cues: speak ? cues : [], occurrences: occ, ...(def ? { definition: def } : {}) })

  if (sel.where !== 'code') {
    const ref = refIn(sel.text, ctx.files)
    if (ref) return out('ref', [cue({ form: 'scroll-hint', target: lines(ref.path, 'new', ref.line, ref.endLine), arrive: 'highlight', text: t('cue.ref', { place: `${ref.path.split('/').pop()}:${ref.line}` }), durationMs: 3000 })])
    return out(occ.length ? 'symbol' : 'none', occ.length > 1 ? [cue({ form: 'highlight', target: lines(occ[0].path, side, occ[0].line), text: t('cue.useOne', { n: occ.length }), durationMs: 1400 })] : [])
  }
  if (!sel.path || !sel.line) return out('none', [])
  const here = lines(sel.path, side, sel.line, sel.endLine ?? sel.line)
  const file = ctx.files.find((f) => f.path === sel.path)
  // A value: one line selected (or clicked), and the line changed.
  if (file && (sel.endLine ?? sel.line) === sel.line) {
    const pair = pairedLine(file, side, sel.line)
    const text = sideLines(file, side).get(sel.line)
    const v = pair && text !== undefined ? valueChange(sel.text, text, pair.text, sel.col) : undefined
    if (v) {
      const [was, now] = side === 'new' ? [v.was, v.now] : [v.now, v.was]
      return out('value', [cue({ form: 'label', target: here, text: v.key ? t('cue.keyValue', { key: shorten(v.key, 20), was, now }) : t('cue.value', { was, now }), durationMs: 4000 })])
    }
  }
  const near = nearestFinding(ctx.findings, sel)
  // A drag over a finding's lines is about that finding; a word picked by (double-)click is about the word.
  if (near?.overlaps && (sel.how === 'drag' || !isIdent(word))) {
    const f = near.finding
    const target: AnchorRef = { kind: 'element', id: f.id === ctx.current ? 'card' : `chip.${f.id}` }
    return out('finding', [cue({ form: 'scroll-hint', target, arrive: 'ring', text: t('cue.findingHere', { title: shorten(f.shortTitle ?? f.title, 30) }), durationMs: 3000 })])
  }
  // A single click paints the uses (IDE-like) and says nothing more: clicks also just place the caret.
  if ((occ.length > 1 || def) && sel.how === 'click') return out('symbol', [])
  if (occ.length > 1 || def) {
    const uses = occ.length
    const onDef = def && def.path === sel.path && def.side === side && def.line >= sel.line && def.line <= (sel.endLine ?? sel.line)
    return out('symbol', [
      def && !onDef
        ? cue({ form: 'scroll-hint', target: lines(def.path, def.side, def.line), arrive: 'pointer', text: t('cue.usesDef', { n: uses }), durationMs: 3000 })
        : cue({ form: 'label', target: here, text: t('cue.uses', { n: uses }), durationMs: 3000 })
    ])
  }
  return out('none', [])
}

// ---------- a label that only repeats the card ----------

const norm = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
/** The longest run of characters two strings share. */
function commonRun(a: string, b: string): number {
  let best = 0
  let prev = new Array<number>(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    const row = new Array<number>(b.length + 1).fill(0)
    for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) best = Math.max(best, (row[j] = prev[j - 1] + 1))
    prev = row
  }
  return best
}
/** The words would say what the visible card already says (its title or summary): half of them are
 *  one run of that text, or 70% of their words are in it (the last may be cut short by an ellipsis). */
export function repeatsCard(label: string, card: string[]): boolean {
  const a = norm(label)
  const pool = card.map(norm).filter(Boolean)
  if (!a || !pool.length) return false
  if (Math.max(...pool.map((b) => commonRun(a, b))) >= Math.max(8, a.length * 0.5)) return true
  const known = new Set(pool.join(' ').split(' '))
  const words = a.split(' ')
  const last = words.length - 1
  const hits = words.filter((w, i) => known.has(w) || (i === last && /…$/.test(label.trim()) && [...known].some((k) => k.startsWith(w)))).length
  return hits / words.length >= 0.7
}
