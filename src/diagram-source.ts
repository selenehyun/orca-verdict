/** What Mermaid gets of a source, if anything. `comment`: a stranger wrote it, and Mermaid cannot be stopped once it runs. */
export function diagramSource(source: string, comment: boolean) {
  return comment ? plainDiagram(source) : outsideFree(source) ? source : undefined
}

/** One `key: value` of a shape's data, with no name for a value (`&a`), no key spelled another way and no YAML comment, also behind a comma in a value without quotes. Read as `(?=(…))\1`, it is never tried a second way. */
const PAIR = String.raw`(?=((?:(["'])(?!img\b)[a-z]+\2\s*:\s*|(?!img\b)[a-z]+\s*:\s+)(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'&*!|>{}[\]:,#?](?:[^\s"{}[\]:,]|[^\S\n](?!#)|:(?!\s)|,(?!\s*(?:["'?&*!]|[a-z]+\s*:\s)))*)(?=[\s,}])))\1`
const PLAIN_DATA = new RegExp(String.raw`^(?:[\s,]*${PAIR})*[\s,]*\}`, 'i')

/** Mermaid's config is the editor's to decide, and nothing may be loaded: not by an answer's diagram either. */
function outsideFree(source: string) {
  if (/^\s*---|%%\s*\{|\burl\s*\(|\bimg\s*[:=]|<\s*img\b/i.test(source)) return false
  // YAML and this check can read the same data differently, but a key `img` needs the word itself or an escape.
  if (/@\s*\{/.test(source) && /\bimg\b|\\[ux\r\n]/i.test(source)) return false
  // A shape's data is YAML, which can spell `img` in many ways and repeat a value without end.
  if (source.split(/@\s*\{/).slice(1).some((data) => !PLAIN_DATA.test(data))) return false
  // The icon an actor's properties name is loaded (`details` reads them from the page), and a `rect` takes any paint, escaped too.
  return !/\bsequenceDiagram\b/i.test(source) || !source.split('\n').some((line) =>
    /:/.test(after(line, /(?:^|[;}]|\bend\b|\bsequenceDiagram\b)\s*(?:properties|details)\b/i)) || /\\|#\w+;/.test(after(line, /(?:^|;)[^:;]*?\brect\b/i)))
}
/** The rest of a line behind the first `start`, or nothing. */
const after = (line: string, start: RegExp) => {
  const at = start.exec(line)
  return at ? line.slice(at.index + at[0].length) : ''
}

// What is drawn from a comment. All else is not: each list of what to refuse had a way around it.
// No part may match a text in two ways, nor start again after each character: the time must only grow with the length.
/** `<` only as a tag without attributes, or before no letter. */
const TAG = String.raw`<(?:/?[a-z]+ ?/?>|(?![a-z/!?]))`
const QUOTED = `"(?:[^"<]|${TAG})*"`
const LABEL = String.raw`(?:[\s/\\]*${QUOTED}[\s/\\]*|(?:[^"<()[\]{}|]|${TAG})*)`
const BOX = String.raw`(?:[[({]{1,3}|>)${LABEL}[\])}]{1,3}`
const WORD = String.raw`[\p{L}\p{M}\p{N}_]+`
const NAME = `${WORD}(?:[.-]${WORD})*`
const LINK = String.raw`[<xo]?(?:-{2,6}[->xo]|={2,6}[=>xo]|-\.{1,6}-[>xo]?|~{3,6})(?:\s*\|${LABEL}\|)?|(?:--|==|-\.)(?:\s*${QUOTED}\s*|(?:[\p{L}\p{M}\p{N}\p{Extended_Pictographic}\uFE0F\u200D_ ,.?!/:'+()]|-(?=[\p{L}\p{N}]))+)(?:-{2,6}[->xo]|={2,6}[=>xo]|\.{1,6}-[>xo]?)`
const FLOW_PART = new RegExp(`(${LINK})|(${BOX})|(:::${NAME})|(${NAME})|[\\s;&]`, 'giuy')
const FLOW_BLOCK = new RegExp(String.raw`^(?:end|direction\s+(?:TB|TD|BT|RL|LR)|subgraph(?:\s+(?=\S)(?:${NAME}\s*${BOX}|${QUOTED}|(?:[\p{L}\p{M}\p{N}_ .&/-]|:(?!:))+))?);?$`, 'iu')
/** A line of nodes with links between them, without its class names, which are the editor's own too. */
const flowLine = (line: string) => FLOW_BLOCK.test(line) ? line
  : /^(?:;|nb?c?(?:[&l;]|$))*$/.test(line.replace(FLOW_PART, (part, link, box, name, node) => link ? 'l' : box ? 'b' : name ? 'c' : node ? 'n' : part).replace(/\s/g, ''))
    ? line.replace(FLOW_PART, (part, _link, _box, name) => name ? '' : part) : undefined

/** A `;` ends a statement, but for the one of a character's code (`#35;`). */
const TEXT = String.raw`(?:[^;<#]|#\w+;|#(?!\w+;)|${TAG})*`
/** `-x` is an arrow, and ` as ` ends a participant's name. */
const ACTOR = String.raw`${WORD}(?:(?! as\s|-x)[ .-]${WORD})*`
const SEQUENCE_LINE = new RegExp(String.raw`^(?:end|autonumber(?:\s+\d+){0,2}|title\s${TEXT}|(?:create\s+)?(?:participant|actor)\s+${ACTOR}(?:\s+as\s${TEXT})?|(?:destroy|activate|deactivate)\s+${ACTOR}|${ACTOR}\s*(?:<<)?--?(?:>>?|x|\))\s*(?:[+-]\s*)?${ACTOR}\s*:${TEXT}|note\s+(?:left of|right of|over)\s+${ACTOR}(?:\s*,\s*${ACTOR})?\s*:${TEXT}|(?:loop|alt|else|opt|par|and|critical|option|break|box)(?:\s${TEXT})?|rect\s+(?:rgba?\([\d\s.,%]+\)|[a-z]+));?$`, 'iu')

/** The source without its colours, if it is a flowchart or a sequence diagram of plain statements, small enough to be drawn at once. */
function plainDiagram(source: string) {
  if (source.length > 4096) return undefined
  const [first = '', ...rest] = source.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('%%'))
  const sequence = /^sequenceDiagram;?$/.test(first)
  const head = sequence ? first : /^(?:flowchart|graph)(?:\s+(?:TB|TD|BT|RL|LR))?(?=;|$)/.exec(first)?.[0]
  if (head === undefined) return undefined
  // A flowchart's lines for colours and links are left out. In a sequence diagram such a line can be a message.
  const lines = [first.slice(head.length), ...sequence ? rest : rest.filter((line) => !/^(?:style|classDef|class|linkStyle|click)\s[^;]*;?$/.test(line))]
  // Each part can be one more node, message or box; a long line costs more than its length.
  if (lines.some((line) => line.length > 400 || line.includes('%%')) || lines.join('\n').split(/[\n;&]|--|==|-\.|~~~/).length > 200) return undefined
  const plain = lines.map((line) => sequence ? !line || SEQUENCE_LINE.test(line) ? line : undefined : flowLine(line))
  return plain.includes(undefined) ? undefined : head + plain.join('\n')
}
