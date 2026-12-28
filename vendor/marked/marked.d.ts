export interface Token {
  type: string
  raw: string
  text?: string
  tokens?: Token[]
  items?: Token[]
  checked?: boolean
  ordered?: boolean
  start?: number | ''
  href?: string
  title?: string | null
  autolink?: boolean
  lang?: string
  depth?: number
  header?: Token[]
  rows?: Token[][]
  align?: ('left' | 'center' | 'right' | null)[]
  open?: boolean
  summary?: Token[]
  picture?: { asset: string; width?: number; height?: number }
}

export class Lexer {
  state: { inLink: boolean; inRawBlock: boolean }
  constructor(options?: object)
  lex(source: string): Token[]
  blockTokens(source: string, tokens?: Token[], last?: boolean): Token[]
  inline(source: string, tokens: Token[]): void
  inlineTokens(source: string, tokens?: Token[]): Token[]
}

export class Marked {
  defaults: object
  constructor(options: { extensions: {
    name: string
    level: 'block' | 'inline'
    tokenizer(this: { lexer: Lexer }, source: string): Token | undefined
  }[] })
}
