import { Lexer, Marked, type Token } from '../vendor/marked/marked.js'

export type Inline =
  | { t: 'text' | 'code' | 'br'; text: string }
  | { t: 'b' | 'i' | 'del'; children: Inline[] }
  | { t: 'link'; href: string; title?: string; children: Inline[] }
export type Block =
  | { kind: 'p'; inline: Inline[] }
  | { kind: 'h'; depth: number; inline: Inline[] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'details'; raw: string; open: boolean; summary?: Inline[]; blocks: Block[] }
  | { kind: 'list'; ordered: boolean; start?: number; items: { checked?: boolean; blocks: Block[] }[] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'literal'; text: string }
  | { kind: 'hr' }
  | { kind: 'table'; align: ('left' | 'center' | 'right' | null)[]; header: Inline[][]; rows: Inline[][][] }

export function safeHref(raw: string): string | undefined {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined
  } catch {
    return undefined
  }
}

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  copy: '©', reg: '®', trade: '™', hellip: '…', ndash: '–', mdash: '—'
}
function decode(text: string) {
  return text.replace(/&(#(?:[xX][\da-fA-F]{1,6}|\d{1,7})|[a-zA-Z][a-zA-Z0-9]*);/g, (raw, name: string) => {
    if (!name.startsWith('#')) return Object.hasOwn(entities, name) ? entities[name] : raw
    const hex = name[1].toLowerCase() === 'x'
    const value = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10)
    return value && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff) ? String.fromCodePoint(value) : '\ufffd'
  })
}

// Recognize only simple details containers; all other HTML stays text.
const markdown = /* @__PURE__ */ new Marked({ extensions: [{
  name: 'details',
  level: 'block',
  tokenizer(source) {
    const start = /^ {0,3}<details(?:[ \t]+(open)(?:=(?:""|''|"open"|'open'|open))?)?[ \t]*>[ \t]*\n?/i.exec(source)
    if (!start) return
    const rest = source.slice(start[0].length)
    const end = /<details(?=[\s>])|(<\/details>[ \t]*(?:\n|$))/i.exec(rest)
    if (!end?.[1]) return
    const body = rest.slice(0, end.index)
    const label = /^\s*<summary>([^\n]*?)<\/summary>[ \t]*\n?/i.exec(body)
    const content = body.slice(label?.[0].length ?? 0)
    if (/<\/?summary(?=[\s>])/i.test(content)) return
    const tokens = this.lexer.blockTokens(content)
    const last = tokens.at(-1)
    const fence = last?.type === 'code' ? /^ {0,3}(```+|~~~+)[^\n]*\n/.exec(last.raw) : null
    // A closing tag inside an open fence is still example code.
    if (fence && last) {
      const close = last.raw.slice(fence[0].length).trimEnd().split('\n').at(-1)?.trimStart() ?? ''
      if (!close.startsWith(fence[1]) || close.replaceAll(fence[1][0], '')) return
    }
    const summary: Token[] | undefined = label ? [] : undefined
    if (summary && label) this.lexer.inline(label[1], summary)
    return {
      type: 'details', raw: source.slice(0, start[0].length + end.index + end[0].length),
      open: !!start[1], summary, tokens
    }
  }
}] })

const literal = (text: string): Block => ({ kind: 'literal', text })
const overflow = Symbol('markdown output budget')
const maxDepth = 24

// Marked drops surplus cells; preserve the original suffix after the final visible cell.
function surplusCells(line: string, width: number): string {
  // Marked treats a non-breaking space at either edge as cell content.
  const text = line.replace(/^[ 	]+|(?<=[^ 	])[ 	]+$/g, '')
  const pipes = [...text.matchAll(/\\.|\|/g)].filter(m => m[0] === '|').map(m => m.index!)
  if (text.startsWith('|')) pipes.shift()
  const end = pipes.at(-1) === text.length - 1 ? pipes.pop()! : text.length
  const surplus = pipes[width - 1]
  return surplus === undefined ? '' : text.slice(text.slice(0, surplus).trimEnd().length, end)
}

function hasVisibleText(parts: Inline[]): boolean {
  return parts.some(part => 'text' in part ? /[^\s\p{Cf}]/u.test(part.text) : hasVisibleText(part.children))
}

class ReviewLexer extends Lexer {
  private inlineCost = 0

  override inlineTokens(source: string, tokens: Token[] = []): Token[] {
    // Marked scans emphasis delimiters within an inline run; fenced code never enters this path.
    const markers = source.match(/[*_~]/g)?.length ?? 0
    const cost = markers * markers
    if (markers > 768 || this.inlineCost + cost > 1_000_000) {
      tokens.push({ type: 'literalInline', raw: source })
      return tokens
    }
    this.inlineCost += cost
    return super.inlineTokens(source, tokens)
  }
}

export function parseMarkdown(src: string): Block[] {
  // Leave room for a full GitHub comment even when its characters use two UTF-16 units.
  if (src.length > 98_304 && (src.length > 131_072 || [...src].length > 98_304)) return [literal(src)]
  const lines = src.split(/\r\n?|\n/)
  let width = 1
  for (const line of lines) width = Math.max(width, line.split('|').length)
  // Marked pads short table rows before exposing their tokens.
  if (width * lines.length > 80_000) return [literal(src)]
  let tokens: Token[]
  // A failed lexer must still leave the answer readable.
  try { tokens = new ReviewLexer({ ...markdown.defaults }).lex(src) } catch { return [literal(src)] }

  // Leave room for text in 10,000 cells as well as the surrounding comment.
  let nodes = 16_000
  let cells = 10_000
  function useNode() {
    if (--nodes < 0) throw overflow
  }

  function inlines(parts: Token[] = [], depth = 0, label = false): Inline[] {
    const out: Inline[] = []
    for (const part of parts) {
      useNode()
      const { type, raw, text = raw } = part
      if (depth >= maxDepth) out.push({ t: 'text', text: raw })
      else if (type === 'strong' || type === 'em' || type === 'del') {
        out.push({ t: type === 'strong' ? 'b' : type === 'em' ? 'i' : 'del', children: inlines(part.tokens, depth + 1, label) })
      } else if (type === 'link' || type === 'image') {
        if (label) {
          out.push({ t: 'text', text: decode(text) })
          continue
        }
        const href = safeHref(part.autolink ? part.href ?? '' : decode(part.href ?? ''))
        if (href) {
          const children: Inline[] = type === 'link' && !part.autolink && part.tokens
            ? inlines(part.tokens, depth + 1, true)
            : [{ t: 'text', text: part.autolink ? text : decode(text) }]
          out.push({
            t: 'link', href, title: part.title ? decode(part.title) : undefined,
            children: hasVisibleText(children) ? children : [{ t: 'text', text: href }]
          })
        } else out.push({ t: 'text', text: raw })
      } else if (type === 'codespan') out.push({ t: 'code', text })
      else if (type === 'br') out.push({ t: 'br', text: '\n' })
      else if (type !== 'checkbox') out.push({ t: 'text', text: type === 'text' ? decode(text) : text })
    }
    return out
  }

  function blocks(parts: Token[], depth: number, out: Block[] = []): Block[] {
    for (const token of parts) {
      useNode()
      if (depth >= maxDepth) out.push(literal(token.raw))
      else if (token.type === 'blockquote') out.push({ kind: 'quote', blocks: blocks(token.tokens ?? [], depth + 1) })
      else if (token.type === 'details') {
        const summary = inlines(token.summary)
        out.push({
          kind: 'details', raw: token.raw, open: !!token.open, summary: hasVisibleText(summary) ? summary : undefined,
          blocks: blocks(token.tokens ?? [], depth + 1)
        })
      }
      else if (token.type === 'list' && token.items?.some(item => item.tokens?.length)) out.push({
        kind: 'list', ordered: !!token.ordered, start: typeof token.start === 'number' ? token.start : undefined,
        items: (token.items ?? []).map(item => {
          useNode()
          return { checked: item.checked, blocks: blocks(item.tokens ?? [], depth + 1) }
        })
      })
      else if (token.type === 'table' && token.header && token.rows) {
        const header = token.header
        const rows = token.rows
        const count = header.length * (rows.length + 1)
        const lines = token.raw.replace(/\n+$/, '').split('\n').slice(2)
        if (count > cells || lines.length !== rows.length) {
          out.push(literal(token.raw))
          continue
        }
        const tails = lines.map(line => surplusCells(line, header.length))
        cells -= count
        out.push({
          kind: 'table', align: token.align ?? [], header: header.map(t => inlines(t.tokens)),
          rows: rows.map((row, i) => row.map((t, col) => {
            const content = inlines(t.tokens)
            const tail = tails[i]
            if (tail && col === header.length - 1) content.push({ t: 'text', text: tail })
            return content
          }))
        })
      } else if (token.type === 'code') out.push({ kind: 'code', lang: token.lang?.trim().split(/\s+/)[0] ?? '', text: token.text ?? '' })
      else if (token.type === 'heading') {
        const inline = inlines(token.tokens)
        out.push(hasVisibleText(inline) ? { kind: 'h', depth: token.depth ?? 4, inline } : literal(token.raw))
      }
      else if (token.type === 'paragraph' || token.type === 'text') {
        if (token.tokens?.length === 1 && token.tokens[0].type === 'literalInline') out.push(literal(token.raw))
        else out.push({ kind: 'p', inline: inlines(token.tokens ?? [token]) })
      }
      else if (token.type === 'hr') out.push({ kind: 'hr' })
      else if (token.type !== 'space' && token.type !== 'checkbox') out.push(literal(token.raw))
    }
    return out
  }

  // Keep the unconverted source once if a single block would exhaust the DOM budget.
  const result: Block[] = []
  for (let i = 0; i < tokens.length; i++) {
    const start = result.length
    try { blocks([tokens[i]], 0, result) } catch (error) {
      if (error !== overflow) throw error
      result.length = start
      result.push(literal(tokens.slice(i).map(token => token.raw).join('')))
      break
    }
  }
  return result
}
