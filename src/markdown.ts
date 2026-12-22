/** GitHub comment Markdown as plain data, so the frame builds it from text nodes only: raw HTML stays
 *  text, and only https links are links. A small subset (paragraphs, headings, lists, quotes, fences,
 *  tables, code, bold, italic, links); anything else shows as its source text. Pure. */
export type Inline = { t: 'text' | 'code' | 'b' | 'i'; text: string } | { t: 'link'; text: string; href: string }
export type Block =
  | { kind: 'p' | 'h' | 'quote'; inline: Inline[] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'list'; ordered: boolean; items: Inline[][] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'table'; align: ('left' | 'center' | 'right' | null)[]; header: Inline[][]; rows: Inline[][][] }

/** An https URL GitHub could link to; anything else (javascript:, http:, data:, relative) is not a link. */
export function safeHref(raw: string): string | undefined {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined
  } catch {
    return undefined
  }
}

export const commentLink = /\[([^[\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g

export function inline(s: string): Inline[] {
  const out: Inline[] = []
  const push = (x: Inline) => {
    const last = out[out.length - 1]
    if (x.t === 'text' && last?.t === 'text') last.text += x.text
    else if (x.text) out.push(x)
  }
  // A link's text stops at another `[` and its address at an unpaired `(`: scanning on from each one took seconds on a comment full of them.
  const styles = /`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*/
  const bareLink = /(https:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/
  const re = new RegExp(`${styles.source}|${commentLink.source}|${bareLink.source}`, 'g')
  let at = 0
  for (const m of s.matchAll(re)) {
    push({ t: 'text', text: s.slice(at, m.index) })
    at = m.index! + m[0].length
    if (m[1] !== undefined) push({ t: 'code', text: m[1] })
    else if (m[2] !== undefined || m[3] !== undefined) push({ t: 'b', text: (m[2] ?? m[3])! })
    else if (m[4] !== undefined) push({ t: 'i', text: m[4] })
    else if (m[5] !== undefined) {
      const href = safeHref(m[6])
      push(href ? { t: 'link', text: m[5], href } : { t: 'text', text: m[0] })
    } else {
      // A refused address (credentials, a bad port) stays as its text, as a refused [text](url) does.
      const href = safeHref(m[7])
      push(href ? { t: 'link', text: m[7], href } : { t: 'text', text: m[7] })
    }
  }
  push({ t: 'text', text: s.slice(at) })
  return out
}

const unescapeCell = (cell: string) => cell.trim().replace(/\\[\\|]/g, escape => escape === '\\|' ? '|' : escape)

function tableCells(line: string): string[] | undefined {
  const text = line.trim()
  const cells: string[] = []
  let start = 0
  for (const match of text.matchAll(/\\[\\|]|\|/g)) {
    if (match[0] !== '|') continue
    cells.push(text.slice(start, match.index))
    start = match.index + 1
  }
  if (!start) return undefined
  if (text.startsWith('|')) cells.shift()
  if (start < text.length) cells.push(text.slice(start))
  return cells.map(unescapeCell)
}

const fenceLine = /^\s*(```+|~~~+)\s*([\w+-]*)/
const headingLine = /^#{1,6}\s+(.*)$/
const listLine = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/
const indentedCode = /^(?: {4}| {0,3}\t)/
const quotePrefix = /^ {0,3}>[ \t]?/
const thematicBreak = /^(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/
// GFM HTML block starts, types 1–6. HTML itself stays in the text renderer.
const htmlBlockTag = /^(?:<(?:script|pre|style|textarea)(?=[ \t>]|$)|<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[ \t>]|\/>|$))/i
const htmlBlockMarker = /^(?:<!--|<\?|<![A-Z]|<!\[CDATA\[)/

function startsBlock(line: string) {
  const text = line.trim()
  return !text || indentedCode.test(line) || quotePrefix.test(line) || fenceLine.test(text) ||
    headingLine.test(text) || /^#{1,6}$/.test(text) || listLine.test(text) || thematicBreak.test(text) ||
    htmlBlockTag.test(text) || htmlBlockMarker.test(text)
}

export function parseMarkdown(src: string): Block[] {
  // Bound all rendered cells, including padding, across one comment or answer.
  return parseBlocks(src.replace(/\r\n?/g, '\n').split('\n'), { cells: 10_000, tables: 0 })
}

function parseBlocks(lines: string[], budget: { cells: number; tables: number }, quoted = false): Block[] {
  const blocks: Block[] = []
  let para: string[] = []
  let listIndent = 0
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', inline: inline(para.join('\n')) })
    para = []
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (listIndent && l.slice(0, listIndent).trim()) listIndent = 0
    const fence = fenceLine.exec(l)
    if (fence) {
      flush()
      const body: string[] = []
      for (i++; i < lines.length && !lines[i].trimStart().startsWith(fence[1]); i++) body.push(lines[i])
      blocks.push({ kind: 'code', lang: fence[2], text: body.join('\n') })
      continue
    }
    const head = headingLine.exec(l)
    const item = listLine.exec(l)
    if (!l.trim()) flush()
    else if (head) flush(), blocks.push({ kind: 'h', inline: inline(head[1]) })
    else if (quotePrefix.test(l)) {
      flush()
      const q: string[] = []
      for (; i < lines.length && quotePrefix.test(lines[i]); i++) q.push(lines[i].replace(quotePrefix, ''))
      i--
      const tables = budget.tables
      const contents = quoted ? [] : parseBlocks(q, budget, true)
      blocks.push(budget.tables > tables
        ? { kind: 'quote', blocks: contents }
        : { kind: 'quote', inline: inline(q.join('\n')) })
    } else if (item) {
      flush()
      const ordered = !item[1]
      const items: Inline[][] = []
      for (; i < lines.length; i++) {
        const m = listLine.exec(lines[i])
        if (!m || !m[1] !== ordered) break
        items.push(inline(m[3]))
        listIndent = m[0].length - m[3].length
      }
      i--
      blocks.push({ kind: 'list', ordered, items })
    } else {
      const header = listIndent || startsBlock(l) ? undefined : tableCells(l)
      const next = lines[i + 1] ?? ''
      const separator = header?.length && !startsBlock(next) ? tableCells(next) : undefined
      if (!header?.length || header.length !== separator?.length || !separator.every(cell => /^:?-+:?$/.test(cell))) {
        para.push(l)
        continue
      }
      flush()
      budget.tables++
      const start = i
      i += 2
      let overflow = start
      if (budget.cells >= header.length) {
        budget.cells -= header.length
        const align = separator.map(cell => cell.endsWith(':') ? cell.startsWith(':') ? 'center' : 'right' : cell.startsWith(':') ? 'left' : null)
        const rows: Inline[][][] = []
        for (; i < lines.length && budget.cells >= header.length && !startsBlock(lines[i]); i++) {
          budget.cells -= header.length
          const cells = tableCells(lines[i]) ?? [unescapeCell(lines[i])]
          rows.push(header.map((_, col) => inline(cells[col] ?? '')))
        }
        blocks.push({ kind: 'table', align, header: header.map(inline), rows })
        overflow = i
      }
      for (; i < lines.length && !startsBlock(lines[i]); i++) {}
      if (overflow < i) blocks.push({ kind: 'p', inline: [{ t: 'text', text: lines.slice(overflow, i).join('\n') }] })
      i--
    }
  }
  flush()
  return blocks
}

export const hasMermaidFence = (text: string) => /^\s*(?:```+|~~~+)\s*mermaid[ \t]*$/im.test(text)
