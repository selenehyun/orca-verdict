import { Lexer, Marked, type Token } from '../vendor/marked/marked.js'

export type MarkdownChange = 'added' | 'removed'
export type MarkdownMark = MarkdownChange | 'edited'
export type ListItem = { checked?: boolean; blocks: Block[]; mark?: MarkdownMark }
export type FootnoteItem = { id: string; blocks: Block[]; mark?: MarkdownChange }
export type Inline =
  /** `file`: the text is a link to a line of a file, by a relative address, which may leave the repository (isRepoPath). */
  | { t: 'text' | 'code' | 'br'; text: string; file?: { path: string; line: number; label: string } }
  | { t: 'b' | 'i' | 'del' | 'kbd' | 'sub' | 'sup'; children: Inline[] }
  | { t: MarkdownChange; children: Inline[] }
  | { t: 'link'; href: string; title?: string; children: Inline[]; picture?: Picture; relative?: true; image?: true; imageSource?: string; size?: PictureSize }
  | { t: 'footnote'; id: string; children: Inline[] }
export type PictureSize = { width?: number; height?: number }
/** A picture attached on GitHub, with the size its comment gives it. */
export type Picture = { asset: string } & PictureSize
export type Block = { mark?: MarkdownMark } & (
  | { kind: 'p'; inline: Inline[] }
  | { kind: 'h'; depth: number; inline: Inline[] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'details'; raw: string; open: boolean; summary?: Inline[]; blocks: Block[] }
  | { kind: 'alert'; alert: 'note' | 'tip' | 'important' | 'warning' | 'caution'; blocks: Block[] }
  | { kind: 'footnotes'; items: FootnoteItem[] }
  | { kind: 'frontMatter'; text: string }
  | { kind: 'list'; ordered: boolean; start?: number; items: ListItem[] }
  | { kind: 'code'; lang: string; text: string }
  | { kind: 'literal'; text: string }
  | { kind: 'hr' }
  | { kind: 'table'; align: ('left' | 'center' | 'right' | null)[]; header: Inline[][]; rows: Inline[][][]; rowMarks?: (MarkdownMark | undefined)[] }
)

export function safeHref(raw: string): string | undefined {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined
  } catch {
    return undefined
  }
}

/** The file and line a relative link names; its path may be shortened too. The line may be only in its label. */
function fileLink(href: string, label: string) {
  const [, path, hash, colon] = /^(?:\.\/)?([^?#:]+)(?:#L(\d+)(?:C\d+)?(?:-L?\d+(?:C\d+)?)?|:(\d+)(?:-\d+)?)?$/.exec(href) ?? []
  const line = Number(hash ?? colon ?? /:(\d+)(?:-\d+)?`?$/.exec(label)?.[1])
  if (!path || !Number.isSafeInteger(line) || line < 1) return
  try {
    return { path: decodeURIComponent(path), line, label: label.replace(/^`(.*)`$/, '$1') }
  } catch {} // quiet: a broken % in the path, so it stays text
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

// GitHub writes a pasted picture as an <img> tag, alone or in <a>, <p> or <picture>. An unquoted `<` ends a tag, so a scan stays short.
const attributes = `(?=[\\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>`
const picture = `((?:<(?:a|p|picture|source)${attributes}\\s*){0,8})(<img${attributes})(?:\\s*</(?:a|p|picture)\\s*>)*`
const pictureStart = /* @__PURE__ */ new RegExp('^' + picture, 'i')
// In an HTML block, a tag in a comment or in code is not a picture.
const pictureInHtml = /* @__PURE__ */ new RegExp(`<!--[^]*?(?:-->|$)|<(code|pre|kbd|script|style|textarea)(?=[\\s>])[^]*?(?:</\\1\\s*>|$)|${picture}`, 'gi')
function attribute(tag: string, name: string) {
  for (const [, key, ...value] of tag.replace(/^<\w+/, '').matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    if (key.toLowerCase() === name) return value.find(v => v !== undefined)
  }
}
/** The size in pixels that an <img> tag gives. A percentage, zero or what no screen has counts as none. */
function sizeIn(img: string): PictureSize | undefined {
  const [width, height] = ['width', 'height'].map(name => Number(/^\s*(\d+)(?:px)?\s*$/i.exec(attribute(img, name) ?? '')?.[1])).map(n => n > 0 && n <= 10_000 ? n : undefined)
  return width || height ? { ...(width ? { width } : {}), ...(height ? { height } : {}) } : undefined
}
/** Only what was attached on GitHub: a picture from elsewhere stays a link. */
function attached(src: string, img = ''): Picture | undefined {
  const asset = /^https:\/\/github\.com\/user-attachments\/assets\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/.exec(src)?.[1]
  return asset ? { asset, ...sizeIn(img) } : undefined
}
type DocumentPicture = { imageSource?: string; size?: PictureSize }
/** The tag as Markdown's image token, or as its link when an <a> goes elsewhere. Without a safe address it stays text. */
function pictureToken(raw: string, wrappers: string, img: string, document = false): (Token & DocumentPicture) | undefined {
  const src = attribute(img, 'src')
  if (!src || !(safeHref(decode(src)) || document && markdownRelative(decode(src), 'file.md'))) return
  const link = attribute(/<a(?=\s)[^]*/i.exec(wrappers)?.[0] ?? '', 'href')
  return { type: 'image', raw, href: link && safeHref(decode(link)) ? link : src, text: attribute(img, 'alt')?.trim() || 'image', picture: attached(decode(src), img), ...(document ? { imageSource: decode(src), size: sizeIn(img) } : {}) }
}

const noteRef = /^\[\^([^\]\s]{1,128})\]/
const inlineTag = /^(?:<(kbd|sub|sup)>([^<\n\r]*)<\/\1>|<br\s*\/?>)/i
type Extension = ConstructorParameters<typeof Marked>[0]['extensions'][number] & { start?(source: string): number | undefined }

// Recognize only pictures and simple details containers; all other HTML stays text.
const shared: Extension[] = [{
  name: 'picture',
  level: 'inline',
  tokenizer(source) {
    const { state } = this.lexer
    const match = state.inRawBlock ? null : pictureStart.exec(source)
    const token = match ? pictureToken(match[0], match[1], match[2], this.lexer instanceof ReviewLexer && this.lexer.document) : undefined
    // Marked does not see the </a> taken here.
    if (token && /<\/a\s*>/i.test(token.raw)) state.inLink = false
    return token
  }
}, {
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
}]
const markdown = /* @__PURE__ */ new Marked({ extensions: shared })
const documentExtensions: Extension[] = [{
  name: 'footnoteDefinition',
  level: 'block',
  start(source) {
    // Bound the scan even for one paragraph with many prospective block starts.
    const paragraph = source.slice(0, 4096).split(/\n[ \t]*\n/, 1)[0]
    return /(?:^|\n) {0,3}\[\^[^\]\s]{1,128}\]:/.exec(paragraph)?.index
  },
  tokenizer(source) {
    if (this.lexer instanceof ReviewLexer) this.lexer.checkDocumentTime()
    const match = /^ {0,3}\[\^([^\]\s]{1,128})\]:[ \t]*([^\n]*)(?:\n|$)((?:(?:[ \t]*\n)* {4}[^\n]*(?:\n|$))*)/.exec(source)
    if (match) return { type: 'footnoteDefinition', raw: match[0], href: match[1], tokens: this.lexer.blockTokens(match[2] + '\n' + match[3].replace(/^ {4}/gm, '')) }
  }
}, {
  name: 'documentInline',
  level: 'inline',
  tokenizer(source) {
    if (this.lexer instanceof ReviewLexer) this.lexer.checkDocumentTime()
    if (this.lexer.state.inRawBlock) return
    const note = noteRef.exec(source)
    if (note?.index === 0 && !this.lexer.state.inLink) return { type: 'footnoteRef', raw: note[0], href: note[1] }
    const tag = inlineTag.exec(source)
    if (tag?.index !== 0) return
    return { type: tag[1]?.toLowerCase() ?? 'br', raw: tag[0], tokens: tag[1] ? this.lexer.inlineTokens(tag[2]) : undefined }
  }
}]
let documentMarkdown: Marked | undefined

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
  private blockWork = 0
  private checks = 0
  private readonly deadline: number

  constructor(readonly document: boolean) {
    super({ ...(document ? (documentMarkdown ??= new Marked({ extensions: [...shared, ...documentExtensions] })) : markdown).defaults })
    this.deadline = document ? performance.now() + 500 : Infinity
  }

  checkDocumentTime() {
    if (this.document && (++this.checks & 63) === 0 && performance.now() > this.deadline) throw overflow
  }

  override blockTokens(source: string, tokens?: Token[], last?: boolean): Token[] {
    this.checkDocumentTime()
    // Marked tokenizes each nested container again. Charge for its text and the cost of the call.
    if (this.document && (this.blockWork += source.length + 64) > 750_000) throw overflow
    return super.blockTokens(source, tokens, last)
  }

  override inlineTokens(source: string, tokens: Token[] = []): Token[] {
    // Marked scans emphasis delimiters within an inline run; fenced code never enters this path.
    const markers = source.match(/[*_~]/g)?.length ?? 0
    const cost = markers * markers
    if (markers > 768 || this.inlineCost + cost > 1_000_000) {
      if (this.document) throw overflow
      tokens.push({ type: 'literalInline', raw: source })
      return tokens
    }
    this.inlineCost += cost
    return super.inlineTokens(source, tokens)
  }
}

/** Relative targets are resolved against a repository, never the plugin's frame URL. */
export function markdownRelative(href: string, from: string): { path: string; hash: string } | undefined {
  if (!href || /^[\s/]*\/\/|^[\s]*[a-z][a-z\d+.-]*:|[\\\x00-\x1f\x7f]/i.test(href)) return
  try {
    const root = 'https://repository.invalid/'
    const source = new URL(from.split('/').map(encodeURIComponent).join('/'), root)
    const to = new URL(href, source)
    if (to.origin !== source.origin || /%2f|%5c/i.test(to.pathname)) return
    const path = decodeURIComponent(to.pathname.slice(1)).replace(/\/$/, '')
    const hash = decodeURIComponent(to.hash.slice(1))
    if (/[\\\x00-\x1f\x7f]/.test(path) || path.split('/').some(part => part === '..' || part === '.')) return
    return { path, hash }
  } catch { return undefined }
}

export class MarkdownPreviewLimit extends Error {}

export const MARKDOWN_DOCUMENT_LIMIT = 224 * 1024

export function parseMarkdown(src: string, document = false): Block[] {
  const limited = () => {
    if (document) throw new MarkdownPreviewLimit()
    return [literal(src)]
  }
  // Leave room for a full GitHub comment even when its characters use two UTF-16 units.
  if (document ? src.length > MARKDOWN_DOCUMENT_LIMIT : src.length > 98_304 && (src.length > 131_072 || [...src].length > 98_304)) return limited()
  const frontMatter = document ? /^(?:\uFEFF)?---[ \t]*\r?\n((?=[\w-]+[ \t]*:)[^]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(src) : null
  const body = frontMatter ? src.slice(frontMatter[0].length) : src
  const lines = body.split(/\r\n?|\n/)
  let width = 1
  for (const line of lines) width = Math.max(width, line.split('|').length)
  // Marked pads short table rows before exposing their tokens.
  if (width * lines.length > 80_000) return limited()
  let tokens: Token[]
  // A failed lexer must still leave the answer readable.
  try { tokens = new ReviewLexer(document).lex(body) } catch { return limited() }
  const definitions = new Map<string, Token>()
  function collect(parts: Token[], depth = 0) {
    if (depth >= maxDepth) return
    for (const token of parts) {
      if (token.type === 'footnoteDefinition' && token.href) definitions.set(token.href, token)
      if (token.tokens) collect(token.tokens, depth + 1)
      if (token.items) collect(token.items, depth + 1)
    }
  }
  if (document) collect(tokens)
  const notes = new Set<string>()

  // Leave room for text in 10,000 cells as well as the surrounding comment.
  let nodes = document ? 64_000 : 16_000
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
      else if (type === 'kbd' || type === 'sub' || type === 'sup') out.push({ t: type, children: inlines(part.tokens, depth + 1, label) })
      else if (type === 'footnoteRef' && part.href && definitions.has(part.href) && !label) {
        notes.add(part.href)
        out.push({ t: 'footnote', id: part.href, children: [] })
      } else if (type === 'strong' || type === 'em' || type === 'del') {
        out.push({ t: type === 'strong' ? 'b' : type === 'em' ? 'i' : 'del', children: inlines(part.tokens, depth + 1, label) })
      } else if (type === 'link' || type === 'image') {
        if (label) {
          out.push({ t: 'text', text: decode(text) })
          continue
        }
        const rawHref = part.autolink ? part.href ?? '' : decode(part.href ?? '')
        const href = document && !/^\s*https:/i.test(rawHref) ? undefined : safeHref(rawHref)
        const relative = !href && document && markdownRelative(rawHref, 'file.md')
        if (href || relative) {
          const children: Inline[] = type === 'link' && !part.autolink && part.tokens
            ? inlines(part.tokens, depth + 1, true)
            : [{ t: 'text', text: part.autolink ? text : decode(text) }]
          const image = type === 'image' ? part : part.tokens?.length === 1 && part.tokens[0].type === 'image' ? part.tokens[0] : undefined
          const picture = image && ('picture' in image ? image.picture : attached(decode(image.href ?? '')))
          out.push({
            t: 'link', href: href ?? rawHref, title: part.title ? decode(part.title) : undefined,
            children: hasVisibleText(children) ? children : [{ t: 'text', text: href ?? rawHref }],
            ...(relative ? { relative: true } : {}),
            ...(document && type === 'image' ? { image: true } : {}),
            ...(document && image && (type === 'link' || ('imageSource' in image && image.imageSource !== rawHref))
              ? { imageSource: (image as Token & DocumentPicture).imageSource ?? decode(image.href ?? '') } : {}),
            ...(image && (image as Token & DocumentPicture).size ? { size: (image as Token & DocumentPicture).size } : {}),
            ...(picture ? { picture } : {})
          })
        } else {
          const file = type === 'link' ? fileLink(decode(part.href ?? ''), decode(text)) : undefined
          out.push({ t: 'text', text: raw, ...(file ? { file } : {}) })
        }
      } else if (type === 'codespan') out.push({ t: 'code', text })
      else if (type === 'br') out.push({ t: 'br', text: '\n' })
      else if (type !== 'checkbox') {
        const plain = type === 'text' ? decode(text) : text
        out.push({ t: 'text', text: document && type === 'text' ? plain.replace(/(?<! ) *\n */g, ' ') : plain })
      }
    }
    return out
  }

  function blocks(parts: Token[], depth: number, out: Block[] = []): Block[] {
    for (const token of parts) {
      useNode()
      if (depth >= maxDepth) out.push(literal(token.raw))
      else if (token.type === 'blockquote') {
        const alert = document ? /^ {0,3}>[ \t]*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i.exec(token.raw) : null
        if (alert) {
          const first = token.tokens?.[0]
          const label = first?.tokens?.[0]
          const rest = first?.type === 'paragraph' && label?.type === 'text' && label.text ? label.text.replace(/^\[!\w+\][ \t]*(?:\n|$)/, '') : undefined
          const tail = rest === undefined ? token.tokens ?? [] : rest || first!.tokens!.length > 1
            ? [{ ...first!, tokens: [{ ...label!, text: rest }, ...first!.tokens!.slice(1)] }, ...token.tokens!.slice(1)]
            : token.tokens!.slice(1)
          out.push({ kind: 'alert', alert: alert[1].toLowerCase() as Extract<Block, { kind: 'alert' }>['alert'], blocks: blocks(tail, depth + 1) })
        } else out.push({ kind: 'quote', blocks: blocks(token.tokens ?? [], depth + 1) })
      }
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
        if (count > cells && document) throw overflow
        if (count > cells || lines.length !== rows.length) {
          out.push(literal(token.raw))
          continue
        }
        const tails = lines.map(line => surplusCells(line, header.length))
        cells -= count
        out.push({
          kind: 'table', align: token.align ?? [], header: header.map(t => inlines(t.tokens)),
          rows: rows.map((row, i) => row.map((t, col) => {
            const tail = col === header.length - 1 ? tails[i] : ''
            // A `|` in a picture's alt text split its tag into cells.
            const match = tail ? pictureStart.exec((t.text ?? '') + tail) : null
            const image = match ? pictureToken(match[0], match[1], match[2], document) : undefined
            const content = inlines(image ? [image] : t.tokens)
            const rest = image ? ((t.text ?? '') + tail).slice(image.raw.length) : tail
            if (rest) content.push({ t: 'text', text: rest })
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
      else if (token.type === 'html') {
        if (document && !pictureStart.test(token.raw)) {
          out.push(literal(token.raw))
          continue
        }
        let at = 0
        for (const match of token.raw.matchAll(pictureInHtml)) {
          const image = match[3] ? pictureToken(match[0], match[2], match[3], document) : undefined
          if (!image) continue
          const before = token.raw.slice(at, match.index).trim()
          if (before) out.push(literal(before))
          out.push({ kind: 'p', inline: inlines([image]) })
          at = match.index + match[0].length
        }
        const rest = token.raw.slice(at)
        if (!at || rest.trim()) out.push(literal(at ? rest.trim() : rest))
      }
      else if (!['space', 'checkbox', 'footnoteDefinition'].includes(token.type)) out.push(literal(token.raw))
    }
    return out
  }

  // Keep the unconverted source once if a single block would exhaust the DOM budget.
  const result: Block[] = frontMatter ? [{ kind: 'frontMatter', text: frontMatter[1] }] : []
  for (let i = 0; i < tokens.length; i++) {
    const start = result.length
    try { blocks([tokens[i]], 0, result) } catch (error) {
      if (error !== overflow) throw error
      if (document) return limited()
      result.length = start
      result.push(literal(tokens.slice(i).map(token => token.raw).join('')))
      break
    }
  }
  if (notes.size && nodes > 0) {
    const items = []
    for (const id of notes) {
      try { items.push({ id, blocks: blocks(definitions.get(id)?.tokens ?? [], 1) }) } catch (error) {
        if (error !== overflow) throw error
        if (document) return limited()
        items.push({ id, blocks: [literal(definitions.get(id)!.raw)] })
        break
      }
    }
    result.push({ kind: 'footnotes', items })
  }
  for (const [id, token] of definitions) if (!notes.has(id)) result.push(literal(token.raw))
  return result
}
