// Whether changed lines differ only in form, proven over the two whole files: by TypeScript's own syntax tree for TypeScript and
// JavaScript, by equal lines outside any text or comment for a few languages where white space means nothing.
// A wrong yes hides a real change, so whatever is not proven is a no. Plain JavaScript, as src/symbols-thread.mjs runs it.

const SCRIPT = /\.[cm]?[jt]sx?$/i
const COMMENT = String.raw`\/\*[^]*?\*\/|\/\/[^\n]*`
const LINE_TEXT = String.raw`"(?:\\[^]|[^"\\\n])*"`
const CHAR = String.raw`'(?:\\.[^'\n]*|[^'\\\n])'`
/** By extension: the texts and comments of the language, and what this reader cannot follow. */
const OTHERS = [
  [/\.jsonc?$/i, `${COMMENT}|${LINE_TEXT}`],
  [/\.(?:css|scss|less)$/i, String.raw`${COMMENT}|${LINE_TEXT}|'(?:\\[^]|[^'\\\n])*'`],
  [/\.go$/i, `${COMMENT}|${LINE_TEXT}|\`[^\`]*\`|${CHAR}`],
  [/\.(?:java|kts?|swift)$/i, `${COMMENT}|"""[^]*?"""|${LINE_TEXT}|${CHAR}`, /#"/],
  [/\.cs$/i, `${COMMENT}|${LINE_TEXT}|${CHAR}`, /@\$?"|"""/],
  [/\.(?:c|cc|cpp|cxx|h|hh|hpp|m|mm)$/i, `${COMMENT}|${LINE_TEXT}|${CHAR}`, /R"/],
  [/\.rs$/i, String.raw`${COMMENT}|"(?:\\[^]|[^"\\])*"|${CHAR}`, /r#*"/]
]

/** The lines that start inside a text or a comment, from 0, and the code without those; nothing when the file cannot be read for sure. */
function insides(text, [, source, unsure]) {
  if (unsure?.test(text)) return
  const inside = new Set()
  let line = 0
  let last = 0
  let sure = true
  const rest = text.replace(new RegExp(source, 'g'), (found, at) => {
    for (; last < at; last++) if (text[last] === '\n') line++
    if (found.startsWith('//') && /\\\r?$/.test(found)) sure = false // C goes on with the comment on the next line
    for (const c of found) if (c === '\n') inside.add(++line)
    last = at + found.length
    return found.replace(/[^\n]+/g, '')
  })
  // A quote or a comment's end that is left over: read out of step somewhere.
  if (sure && !/["`]|\/\*|\*\//.test(rest)) return { inside, code: rest.split('\n') }
}

/** What decides whether a line runs: the lines that open the brackets and the `#if`s it is in, and an `if (a)` without brackets just above. */
function around(code, lines, line) {
  const open = []
  let above = ''
  for (let n = 0; n < line - 1; n++) {
    const text = lines[n].trim()
    if (/^#\s*(?:endif|elif|else)\b/.test(text)) open.splice(open.findLastIndex((x) => x[0] === '#'))
    if (/^#\s*(?:if|elif|else)/.test(text)) open.push(text)
    for (const c of code[n]) {
      // `{` on a line of its own belongs to the one above.
      if ('([{'.includes(c)) open.push(/^[{\s]*$/.test(code[n]) ? above : text)
      else if (')]}'.includes(c)) open.splice(open.findLastIndex((x) => x[0] !== '#'), 1)
    }
    if (code[n].trim()) above = text
  }
  return JSON.stringify([open, /[;{},]$/.test(above) ? '' : above])
}

const linesOf = (text) => text.split('\n')
/** The same lines one by one, but for the white space around each. */
const lineByLine = (was, now, { old, new: here }) =>
  old[1] - old[0] === here[1] - here[0] && was.slice(old[0] - 1, old[1]).every((line, i) => line.trim() === now[here[0] - 1 + i].trim())

function sameLines(language, was, now, spans) {
  const [a, b] = [insides(was, language), insides(now, language)]
  if (!a || !b) return spans.map(() => false)
  const [before, after] = [linesOf(was), linesOf(now)]
  // Nor may the line after it start inside one: white space at the end of a line is then in the text too.
  const clear = (inside, [from, to]) => { for (let n = from - 1; n <= to; n++) if (inside.has(n)) return false; return true }
  return spans.map((span) => lineByLine(before, after, span) && clear(a.inside, span.old) && clear(b.inside, span.new) &&
    around(a.code, before, span.old[0]) === around(b.code, after, span.new[0]) && !before.slice(span.old[0] - 1, span.old[1]).some((line) => /\\\s*$/.test(line)))
}

/** JSX shows a text without the line breaks and the white space around them. */
const jsxText = (text) => {
  const lines = text.split(/\r?\n/)
  return lines.map((line, i) => line.replace(i ? /^[ \t]+/ : /^$/, '').replace(i < lines.length - 1 ? /[ \t]+$/ : /^$/, '')).filter(Boolean).join(' ')
}
/** A quoted text without its quotes, and without the backslash that only a quote needs. */
const unquoted = (text, jsx) => (jsx ? text.slice(1, -1) : text.slice(1, -1).replace(/\\([^])/g, (all, c) => (c === '"' || c === "'" ? c : all)))

/** The syntax tree in reading order: where each node starts and ends, and its words. What only gives form is left out. */
function outline(ts, path, text) {
  const { SyntaxKind: K } = ts
  const jsx = /x$/i.test(path) || /\.[cm]?js$/i.test(path)
  const file = ts.createSourceFile(path, text, { languageVersion: ts.ScriptTarget.Latest, jsDocParsingMode: ts.JSDocParsingMode.ParseNone }, true,
    jsx ? (/\.[cm]?js/i.test(path) ? ts.ScriptKind.JSX : ts.ScriptKind.TSX) : ts.ScriptKind.TS)
  if (file.parseDiagnostics.length) return
  const out = []
  const comments = []
  const first = []
  let read = 0
  const visit = (node, at, siblings) => {
    const { kind, parent } = node
    const children = node.getChildren(file)
    const start = kind === K.JsxText ? node.pos : node.getStart(file)
    if (!children.length && kind !== K.SyntaxList) {
      const between = text.slice(read, start)
      if (/\S/.test(between)) {
        const from = read + between.search(/\S/)
        comments.push({ at: from, end: from + between.trim().length, what: between.trim() })
      }
      read = Math.max(read, node.end)
      if (kind !== K.EndOfFileToken) first.push(node)
      const last = at === siblings.length - 1
      if (kind === K.EndOfFileToken) return
      if (kind === K.CommaToken && last && parent.kind !== K.SyntaxList && siblings.list) return
      if (kind === K.SemicolonToken && last && ![K.EmptyStatement, K.SemicolonClassElement, K.ForStatement].includes(parent.kind)) return
      if ((kind === K.OpenParenToken || kind === K.CloseParenToken) && parent.kind === K.ArrowFunction) return
      const word = text.slice(start, node.end)
      if (kind === K.JsxText) {
        const shown = jsxText(word)
        if (shown) out.push({ at: start, end: node.end, what: `text ${shown}` })
      } else out.push({ at: start, end: node.end, what: `${kind} ${kind === K.StringLiteral ? unquoted(word, parent.kind === K.JsxAttribute) : word}` })
      return
    }
    // ("use strict") is no directive.
    const plain = kind === K.ParenthesizedExpression && node.expression.kind !== K.StringLiteral
    const inner = Object.assign(children, { list: kind === K.SyntaxList })
    if (!plain) out.push({ at: start, end: start, what: `<${kind}${node.flags & ts.NodeFlags.OptionalChain ? '?' : ''}` })
    inner.forEach((child, i) => {
      if (plain && (i === 0 || i === inner.length - 1)) {
        const from = out.length
        visit(child, i, inner)
        out.length = from
      } else visit(child, i, inner)
    })
    if (!plain) out.push({ at: node.end, end: node.end, what: '>' })
  }
  visit(file, 0, [])
  return { file, out, comments, first, starts: file.getLineStarts() }
}

/** What decides whether the code at these lines runs: each node it is in that began above, which part of it that is, and its other parts, such as a condition. */
function within(ts, { file, first, starts }, [from]) {
  const start = starts[from - 1]
  const chain = []
  for (let node = first.find((x) => x.end > start); node?.parent; node = node.parent) {
    const { parent } = node
    if (parent.kind === ts.SyntaxKind.ParenthesizedExpression || parent.getStart(file) >= start) continue
    const parts = ['expression', 'condition', 'initializer', 'incrementor', 'name', 'thenStatement', 'elseStatement', 'statement', 'tryBlock', 'catchClause', 'finallyBlock', 'whenTrue', 'whenFalse', 'left', 'right', 'operatorToken']
    chain.push(parent.kind, ...parts.map((part) => (parent[part] === node ? part : /Statement|Block|when|Clause/.test(part) || !parent[part]?.getText ? '' : parent[part].getText(file).replace(/\s+/g, ''))))
  }
  return JSON.stringify(chain)
}

/** Comments that say something about the next line. */
const NEXT_LINE = /ignore|disable|expect-error/

function sameTree(ts, path, was, now, spans) {
  const [a, b] = [outline(ts, path, was), outline(ts, path, now)]
  if (!a || !b) return spans.map(() => false)
  const [before, after] = [linesOf(was), linesOf(now)]
  /** What touches these lines, by their first and last. */
  const touching = ({ starts, file }, all, [from, to]) => {
    const [start, end] = [starts[from - 1], starts[to] ?? file.end + 1]
    return all.filter((x) => (x.at === x.end ? x.at >= start && x.at < end : x.at < end && x.end > start))
  }
  const words = (all) => all.map((x) => x.what.split('\n').map((line) => line.trim()).join('\n')).join('\n')
  const what = (all) => all.map((x) => x.what).join('\0')
  return spans.map((span) => {
    if (what(touching(a, a.out, span.old)) !== what(touching(b, b.out, span.new)) || within(ts, a, span.old) !== within(ts, b, span.new)) return false
    if (lineByLine(before, after, span)) {
      const [x, y] = [touching(a, a.comments, span.old), touching(b, b.comments, span.new)]
      // The lines of one comment over several lines are its text.
      return words(x) === words(y) && ![...x, ...y].some((c) => /\/\*[^]*?\n/.test(c.what.replace(/\/\*.*?\*\/|\/\/.*/g, '')))
    }
    // Lines were broken or joined: a comment may stand for another part now, also one just above.
    const above = (tree, [from]) => touching(tree, tree.comments, [Math.max(1, from - 1), from]).some((c) => NEXT_LINE.test(c.what))
    return !touching(a, a.comments, span.old).length && !touching(b, b.comments, span.new).length && !above(a, span.old) && !above(b, span.new)
  })
}

/** For each span of lines ({ old: [first, last], new: [first, last] }): the old ones and the new ones differ only in form. `ts`: gives TypeScript. */
export function sameForm(ts, path, was, now, spans) {
  if (SCRIPT.test(path)) return sameTree(ts(), path, was, now, spans)
  const language = OTHERS.find(([ending]) => ending.test(path))
  return language ? sameLines(language, was, now, spans) : spans.map(() => false)
}
