/** What Mermaid gets of a source, if anything. `comment`: a stranger wrote it, and Mermaid cannot be stopped once it runs. */
export function diagramSource(source: string, comment: boolean) {
  const given = comment ? plainDiagram(source) : source
  return given && outsideFree(given) ? given : undefined
}

/** One `key: value` of a shape's data, with no name for a value (`&a`) and no key spelled another way. */
const PAIR = String.raw`(["']?)(?!img\b)[a-z]+\1\s*:\s+(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'&*!|>{}[\]:,](?:[^\n"{}[\]:]|:(?!\s))*)(?=[\s,}])`
const PLAIN_DATA = new RegExp(String.raw`^(?:[\s,]*${PAIR})*[\s,]*\}`, 'i')

/** Mermaid's config is the editor's to decide, and nothing may be loaded: in any diagram, an answer's too. */
function outsideFree(source: string) {
  if (/^\s*---|%%\s*\{|\burl\s*\(|\bimg\s*[:=]|<\s*img\b/i.test(source)) return false
  // A shape's data is YAML, which can spell `img` in many ways and repeat a value without end.
  if (source.split(/@\s*\{/).slice(1).some((data) => !PLAIN_DATA.test(data))) return false
  // The icon an actor's properties name is loaded (`details` reads them from the page), and a `rect` takes any paint, escaped too.
  return !/\bsequenceDiagram\b/i.test(source) || !/(?:^|;)[^\n:;]*\b(?:(?:properties|details)\b[^\n]*:|rect\b[^\n]*(?:\\|#\w+;))/im.test(source)
}

// What is drawn from a comment. All else is not: each list of what to refuse had a way around it.
// No part may match a text in two ways: a line of a few hundred characters would take forever.
/** `<` only as a tag without attributes, or before no letter. */
const TAG = String.raw`<(?:/?[a-z]+ ?/?>|(?![a-z/!?]))`
const QUOTED = `"(?:[^"<]|${TAG})*"`
const LABEL = String.raw`(?:[\s/\\]*${QUOTED}[\s/\\]*|(?:[^"<()[\]{}|]|${TAG})*)`
const BOX = String.raw`(?:[[({]{1,3}|>)${LABEL}[\])}]{1,3}`
const WORD = String.raw`[\p{L}\p{M}\p{N}_]+`
const NAME = `${WORD}(?:[.-]${WORD})*`
const LINK = String.raw`[<xo]?(?:-{2,6}[->xo]|={2,6}[=>xo]|-\.{1,6}-[>xo]?|~{3,6})(?:\s*\|${LABEL}\|)?|(?:--|==|-\.)(?:\s*${QUOTED}\s*|[\p{L}\p{M}\p{N}_ ,.?!/:']+)(?:-{2,6}[->xo]|={2,6}[=>xo]|\.{1,6}-[>xo]?)`
const FLOW_PART = new RegExp(`(${LINK})|(${BOX})|(:::${NAME})|${NAME}`, 'giu')
const FLOW_BLOCK = new RegExp(String.raw`^(?:end|direction\s+(?:TB|TD|BT|RL|LR)|subgraph(?:\s+(?:${NAME}\s*${BOX}|${QUOTED}|[\p{L}\p{M}\p{N}_ .-]+))?);?$`, 'iu')
/** Nodes with links between them. */
const flowLine = (line: string) => FLOW_BLOCK.test(line) ||
  /^(?:;|nb?c?(?:[&l;]|$))*$/.test(line.replace(FLOW_PART, (_, link, box, style) => link ? 'l' : box ? 'b' : style ? 'c' : 'n').replace(/\s/g, ''))

/** A `;` ends a statement, but for the one of a character's code (`#35;`). */
const TEXT = String.raw`(?:[^;<#]|#\w+;|#(?!\w+;)|${TAG})*`
const ACTOR = `${WORD}(?:[ .-]${WORD})*`
const SEQUENCE_LINE = new RegExp(String.raw`^(?:end|autonumber|(?:create\s+)?(?:participant|actor)\s+${ACTOR}(?:\s+as\s${TEXT})?|(?:destroy|activate|deactivate)\s+${ACTOR}|${ACTOR}\s*(?:<<)?--?(?:>>?|x|\))\s*[+-]?\s*${ACTOR}\s*:${TEXT}|note\s+(?:left of|right of|over)\s+${ACTOR}(?:\s*,\s*${ACTOR})?\s*:${TEXT}|(?:loop|alt|else|opt|par|and|critical|option|break|box)(?:\s${TEXT})?|rect\s+(?:rgba?\([\d\s.,%]+\)|[a-z]+));?$`, 'iu')

/** The source without its colours, if it is a flowchart or a sequence diagram of plain statements, small enough to be drawn at once. */
function plainDiagram(source: string) {
  if (source.length > 4096) return undefined
  // Comments, and the lines for a node's colours and link, are left out.
  const [first = '', ...lines] = source.split(/\r?\n/).map((line) => line.trim())
    .filter((line) => line && !/^(?:%%|(?:style|classDef|class|linkStyle|click)\s[^;]*;?$)/.test(line))
  const [head, form] = /^sequenceDiagram;?$/.test(first) ? [first, (line: string) => SEQUENCE_LINE.test(line)] as const
    : [/^(?:flowchart|graph)(?:\s+(?:TB|TD|BT|RL|LR))?(?=;|$)/.exec(first)?.[0], flowLine] as const
  if (head === undefined) return undefined
  const plain = [first, ...lines].join('\n')
  // Each part can be one more node, message or box; a long line costs more than its length.
  if (plain.includes('%%') || plain.split(/[\n;&]|--|==|-\.|~~~/).length > 200) return undefined
  return [first.slice(head.length), ...lines].every((line) => line.length <= 400 && (!line || form(line))) ? plain : undefined
}
