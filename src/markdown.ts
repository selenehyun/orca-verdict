/** GitHub comment Markdown as plain data, so the frame builds it from text nodes only: raw HTML stays
 *  text, and only https links are links. A small subset (paragraphs, headings, lists, quotes, fences,
 *  tables, code, bold, italic, links); anything else shows as its source text. Pure. */
export type Inline = { t: 'text' | 'code' | 'b' | 'i'; text: string } | { t: 'link'; text: string; href: string }
export type Block =
  | { kind: 'p' | 'h' | 'quote'; inline: Inline[] }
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
  return cells.map(cell => cell.trim().replace(/\\([\\|])/g, '$1'))
}

const fenceLine = /^\s*(```+|~~~+)\s*([\w+-]*)/
const headingLine = /^#{1,6}\s+(.*)$/
const listLine = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) blocks.push({ kind: 'p', inline: inline(para.join('\n')) })
    para = []
  }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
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
    else if (l.startsWith('>')) {
      flush()
      const q: string[] = []
      for (; i < lines.length && lines[i].startsWith('>'); i++) q.push(lines[i].replace(/^>\s?/, ''))
      i--
      blocks.push({ kind: 'quote', inline: inline(q.join('\n')) })
    } else if (item) {
      flush()
      const ordered = !item[1]
      const items: Inline[][] = []
      for (; i < lines.length; i++) {
        const m = listLine.exec(lines[i])
        if (!m || !m[1] !== ordered) break
        items.push(inline(m[3]))
      }
      i--
      blocks.push({ kind: 'list', ordered, items })
    } else {
      const header = tableCells(l)
      const next = lines[i + 1] ?? ''
      const separator = header?.length ? tableCells(next) ?? [next.trim()] : []
      if (!header?.length || header.length !== separator.length || !separator.every(cell => /^:?-+:?$/.test(cell))) {
        para.push(l)
        continue
      }
      flush()
      const align = separator.map(cell => cell.endsWith(':') ? cell.startsWith(':') ? 'center' : 'right' : cell.startsWith(':') ? 'left' : null)
      const rows: Inline[][][] = []
      for (i += 2; i < lines.length; i++) {
        const row = lines[i]
        if (row.startsWith('>') || fenceLine.test(row) || headingLine.test(row) || listLine.test(row)) break
        const cells = tableCells(row)
        if (!cells) break
        rows.push(header.map((_, col) => inline(cells[col] ?? '')))
      }
      i--
      blocks.push({ kind: 'table', align, header: header.map(inline), rows })
    }
  }
  flush()
  return blocks
}

export const hasMermaidFence = (text: string) => /^\s*(?:```+|~~~+)\s*mermaid[ \t]*$/im.test(text)
