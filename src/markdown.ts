import { Lexer, Marked, type Token } from '../vendor/marked/marked.js'
import { answerRefs, citationPlace, type CitationRead, diagramRefs, mermaidSourceRefs } from './explain'
import type { CitationOrigin, ReviewFile, Step } from './format'

export type Inline =
  | { t: 'text' | 'code' | 'br'; text: string }
  | { t: 'b' | 'i' | 'del'; children: Inline[] }
  | { t: 'link'; href: string; title?: string; children: Inline[] }
export type Block =
  | { kind: 'p'; inline: Inline[] }
  | { kind: 'h'; depth: number; inline: Inline[] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'details'; open: boolean; summary?: Inline[]; blocks: Block[] }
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

export function parseMarkdown(src: string): Block[] {
  // Raw length and ambiguous inline delimiters also bound the work of the synchronous lexer.
  if (src.length > 32_768 || (src.match(/[*_~]/g)?.length ?? 0) > 768) return [literal(src)]
  const lines = src.split(/\r\n?|\n/)
  let width = 1
  for (const line of lines) width = Math.max(width, line.split('|').length)
  // Marked pads short table rows before exposing their tokens.
  if (width * lines.length > 80_000) return [literal(src)]
  let tokens: Token[]
  // A failed lexer must still leave the answer readable.
  try { tokens = markdown.lexer(src) } catch { return [literal(src)] }

  let nodes = 4_000
  let cells = 10_000
  function useNode() {
    if (--nodes < 0) throw overflow
  }

  function inlines(parts: Token[] = [], depth = 0): Inline[] {
    const out: Inline[] = []
    for (const part of parts) {
      useNode()
      const { type, raw, text = raw } = part
      if (depth >= maxDepth) out.push({ t: 'text', text: raw })
      else if (type === 'strong' || type === 'em' || type === 'del') {
        out.push({ t: type === 'strong' ? 'b' : type === 'em' ? 'i' : 'del', children: inlines(part.tokens, depth + 1) })
      } else if (type === 'link' || type === 'image') {
        const href = safeHref(part.autolink ? part.href ?? '' : decode(part.href ?? ''))
        if (href) out.push({
          t: 'link', href, title: part.title ? decode(part.title) : undefined,
          children: type === 'link' && !part.autolink && part.tokens
            ? inlines(part.tokens, depth + 1)
            : [{ t: 'text', text: part.autolink ? text : decode(text) }]
        })
        else out.push({ t: 'text', text: raw })
      } else if (type === 'codespan') out.push({ t: 'code', text })
      else if (type === 'br') out.push({ t: 'br', text: '\n' })
      else if (type !== 'checkbox') out.push({ t: 'text', text: type === 'text' ? decode(text) : text })
    }
    return out
  }

  function blocks(parts: Token[], depth: number, out: Block[] = [], inDetails = false): Block[] {
    for (const token of parts) {
      useNode()
      if (depth >= maxDepth) out.push(literal(token.raw))
      else if (token.type === 'blockquote') out.push({ kind: 'quote', blocks: blocks(token.tokens ?? [], depth + 1, [], inDetails) })
      else if (token.type === 'details') out.push({
        kind: 'details', open: !!token.open, summary: token.summary && inlines(token.summary),
        blocks: blocks(token.tokens ?? [], depth + 1, [], true)
      })
      else if (token.type === 'list') out.push({
        kind: 'list', ordered: !!token.ordered, start: typeof token.start === 'number' ? token.start : undefined,
        items: (token.items ?? []).map(item => {
          useNode()
          return { checked: item.checked, blocks: blocks(item.tokens ?? [], depth + 1, [], inDetails) }
        })
      })
      else if (token.type === 'table' && token.header && token.rows) {
        const header = token.header
        // A lone HTML line can be misread as a row and lose text past the first pipe.
        const rawRows = token.raw.replace(/\n$/, '').split('\n').slice(2)
        const rawStart = rawRows.length === token.rows.length ? rawRows.findIndex(line => {
          const text = line.trim()
          // A tight HTML details body can contain text that only resembles an excess table cell.
          if (inDetails && text.split('|').length - Number(text.startsWith('|')) - Number(text.endsWith('|')) > header.length) return true
          if (!/^ {0,3}<\/?[A-Za-z]/.test(line) || !line.includes('|')) return false
          const parts = Lexer.lexInline(text)
          return parts.length === 1 && parts[0].type === 'html'
        }) : -1
        const rows = rawStart < 0 ? token.rows : token.rows.slice(0, rawStart)
        const count = header.length * (rows.length + 1)
        if (count > cells) out.push(literal(token.raw))
        else {
          cells -= count
          out.push({
            kind: 'table', align: token.align ?? [], header: header.map(t => inlines(t.tokens)),
            rows: rows.map(row => row.map(t => inlines(t.tokens)))
          })
          if (rawStart >= 0) out.push(literal(rawRows.slice(rawStart).join('\n')))
        }
      } else if (token.type === 'code') out.push({ kind: 'code', lang: token.lang?.trim().split(/\s+/)[0] ?? '', text: token.text ?? '' })
      else if (token.type === 'heading') out.push({ kind: 'h', depth: token.depth ?? 4, inline: inlines(token.tokens) })
      else if (token.type === 'paragraph' || token.type === 'text') out.push({ kind: 'p', inline: inlines(token.tokens ?? [token]) })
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

export function answerPlaces(text: string, files: ReviewFile[], steps: Step[] = [], origin?: CitationOrigin): (Step & CitationRead)[] {
  if (steps.length) return steps
  const places = new Map<string, Step & CitationRead>()
  const paths = new Set(files.map((file) => file.path))
  const inlineRefs = (parts: Inline[]): ReturnType<typeof diagramRefs> => parts.flatMap(p =>
    p.t === 'link' ? [] : 'children' in p ? inlineRefs(p.children) : answerRefs(p.text, p.t === 'code', paths))
  const blockRefs = (block: Block): ReturnType<typeof diagramRefs> => {
    if (block.kind === 'code') return block.lang.toLowerCase() === 'mermaid'
      ? mermaidSourceRefs(block.text, paths)
      : answerRefs(block.text, false, paths)
    if (block.kind === 'list') return block.items.flatMap(item => item.blocks.flatMap(blockRefs))
    if ('blocks' in block) return [...(block.kind === 'details' ? inlineRefs(block.summary ?? []) : []), ...block.blocks.flatMap(blockRefs)]
    return inlineRefs(block.kind === 'table' ? [block.header, ...block.rows].flat(2) : 'inline' in block ? block.inline : [])
  }
  for (const ref of parseMarkdown(text).flatMap(blockRefs)) {
    const place = citationPlace(ref.path, ref.line, files, [], origin, ref.pathHint)
    const id = `${place.ref}:${ref.pathHint ?? (place.preferred ? ref.path : place.path)}:${place.line}`
    if (!places.has(id)) places.set(id, { ...place, id, kind: 'code' })
  }
  return [...places.values()]
}
