// Whether changed lines differ only in form, proven over the two whole files. TypeScript and JavaScript: by TypeScript's own syntax tree, of
// the lines and of everything they stand in. A few languages where white space means nothing: only when all of both files is the same line by
// line. A wrong yes hides a real change, so whatever is not proven is a no. Plain JavaScript, as src/symbols-thread.mjs runs it.

const SCRIPT = /\.[cm]?[jt]sx?$/i
const COMMENT = String.raw`\/\*[^]*?\*\/|\/\/[^\n]*`
const LINE_TEXT = String.raw`"(?:\\[^]|[^"\\\n])*"`
const CHAR = String.raw`'(?:\\.[^'\n]*|[^'\\\n])'`
/** By extension: the texts and comments of the language, and what this reader cannot follow. */
const OTHERS = [
  [/\.jsonc?$/i, `${COMMENT}|${LINE_TEXT}`],
  [/\.(?:css|scss|less)$/i, String.raw`${COMMENT}|${LINE_TEXT}|'(?:\\[^]|[^'\\\n])*'`],
  [/\.go$/i, `${COMMENT}|${LINE_TEXT}|\`[^\`]*\`|${CHAR}`],
  [/\.(?:java|kts?|swift)$/i, `${COMMENT}|${LINE_TEXT}|${CHAR}`, /#"|"""/],
  [/\.cs$/i, `${COMMENT}|${LINE_TEXT}|${CHAR}`, /@\$?"|"""/],
  [/\.(?:c|cc|cpp|cxx|h|hh|hpp|m|mm)$/i, `${COMMENT}|${LINE_TEXT}|${CHAR}`, /\b(?:u8|[uUL])?R"/],
  [/\.rs$/i, String.raw`${COMMENT}|"(?:\\[^]|[^"\\])*"|${CHAR}`, /\b[bc]?r#*"/]
]

/** The lines that start inside a text or a comment, from 0; nothing when the file cannot be read for sure. */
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
    return ''
  })
  // A quote or a comment's end that is left over: read out of step somewhere.
  if (sure && !/["`]|\/\*|\*\//.test(rest)) return inside
}

const linesOf = (text) => text.split('\n')
/** A line without its indentation. Any other white space, such as a no-break space, is a letter: in CSS it is part of a name. */
const bare = (line) => line.replace(/^[ \t]+|[ \t\r]+$/g, '')

/** All or nothing: where one line changed otherwise, the others may stand under another condition. */
function sameLines(language, was, now) {
  const [a, b] = [insides(was, language), insides(now, language)]
  const [before, after] = [linesOf(was), linesOf(now)]
  if (!a || !b || before.length !== after.length) return false
  // White space at the end of a line is in a text too when the next line starts inside one. A comment at the very start of a line can be
  // a directive (`//go:generate`), further in it is none.
  return before.every((line, n) => line === after[n] || (bare(line) === bare(after[n]) && ![a, b].some((x) => x.has(n) || x.has(n + 1)) &&
    ![line, after[n], before[n - 1]].some((x) => /\\[ \t\r]*$/.test(x)) && ![line, after[n]].some((x) => x.startsWith('//'))))
}

/** JSX shows a text without the line breaks and the white space around them. */
const jsxText = (text) => {
  const lines = text.split(/\r?\n/)
  return lines.map((line, i) => line.replace(i ? /^[ \t]+/ : /^$/, '').replace(i < lines.length - 1 ? /[ \t]+$/ : /^$/, '')).filter(Boolean).join(' ')
}
/** A quoted text without its quotes, and without the backslash that only a quote needs. */
const unquoted = (text, jsx) => (jsx ? text.slice(1, -1) : text.slice(1, -1).replace(/\\([^])/g, (all, c) => (c === '"' || c === "'" ? c : all)))

/** The syntax tree in reading order: where each node starts and ends, and its words, each as a number of `ids`. What only gives form is left
 *  out. `tree`: the same as nodes, each with its part of that list. `loose`: a list whose members don't decide about each other, but for those
 *  that can leave it (`exits`). */
function outline(ts, path, text, ids) {
  const { SyntaxKind: K } = ts
  const EXITS = new Set([K.ReturnStatement, K.ThrowStatement, K.BreakStatement, K.ContinueStatement])
  const jsx = /x$/i.test(path) || /\.[cm]?js$/i.test(path)
  const file = ts.createSourceFile(path, text, { languageVersion: ts.ScriptTarget.Latest, jsDocParsingMode: ts.JSDocParsingMode.ParseNone }, true,
    jsx ? (/\.[cm]?js/i.test(path) ? ts.ScriptKind.JSX : ts.ScriptKind.TSX) : ts.ScriptKind.TS)
  if (file.parseDiagnostics.length) return
  const out = []
  const comments = []
  const put = (at, end, what) => {
    if (!ids.has(what)) ids.set(what, ids.size)
    out.push({ at, end, id: ids.get(what) })
  }
  let read = 0
  const leaf = (node, at, siblings) => {
    const { kind, parent } = node
    const start = kind === K.JsxText ? node.pos : node.getStart(file)
    const between = text.slice(read, start)
    if (/\S/.test(between)) {
      const from = read + between.search(/\S/)
      comments.push({ at: from, end: from + between.trim().length, what: between.trim(), next: out.length })
    }
    read = Math.max(read, node.end)
    const last = at === siblings.length - 1
    if (kind === K.EndOfFileToken) return
    if (kind === K.CommaToken && last && parent.kind !== K.SyntaxList && siblings.list) return
    if (kind === K.SemicolonToken && last && ![K.EmptyStatement, K.SemicolonClassElement, K.ForStatement].includes(parent.kind)) return
    if ((kind === K.OpenParenToken || kind === K.CloseParenToken) && parent.kind === K.ArrowFunction) return
    const word = text.slice(start, node.end)
    if (kind === K.JsxText) {
      const shown = jsxText(word)
      if (shown) put(start, node.end, `text ${shown}`)
    } else put(start, node.end, `${kind} ${kind === K.StringLiteral ? unquoted(word, parent.kind === K.JsxAttribute) : word}`)
  }
  const visit = (node, at, siblings) => {
    const { kind, parent } = node
    const children = node.getChildren(file)
    const own = { i: out.length, j: 0, loose: false, kids: [], inner: ts.isFunctionLike(node), loop: ts.isIterationStatement(node, false), exits: false }
    if (!children.length && kind !== K.SyntaxList) leaf(node, at, siblings)
    else {
      // Statements, the members of a class and the children of an element: what surrounds them all decides, one another they don't.
      own.loose = kind === K.SyntaxList && [parent.statements, ts.isClassLike(parent) && parent.members, parent.children].some((x) => x && x.pos === node.pos && x.end === node.end)
      // ("use strict") is no directive, and (a) = function () {} gives the function no name.
      const plain = kind === K.ParenthesizedExpression && node.expression.kind !== K.StringLiteral && !(ts.isBinaryExpression(parent) && parent.left === node && ts.isAssignmentOperator(parent.operatorToken.kind))
      const marked = !plain && !own.loose && kind !== K.SourceFile
      const start = node.getStart(file)
      const inner = Object.assign(children, { list: kind === K.SyntaxList })
      if (marked) put(start, start, `<${kind}${node.flags & ts.NodeFlags.OptionalChain ? '?' : ''}`)
      inner.forEach((child, i) => {
        const from = out.length
        const kid = visit(child, i, inner)
        if (plain && (i === 0 || i === inner.length - 1)) out.length = from
        else if (kid.i < kid.j) own.kids.push(kid)
      })
      if (marked) put(node.end, node.end, '>')
    }
    own.j = out.length
    own.exits = !own.inner && (EXITS.has(kind) || own.kids.some((x) => x.exits))
    return own
  }
  const tree = visit(file, 0, [])
  return { file, out, comments, tree, starts: file.getLineStarts() }
}

/** The part of a list in reading order that touches these lines: the first one and the one after the last. */
function touching({ starts, file }, all, [from, to]) {
  const before = (at) => {
    let [low, high] = [0, all.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (all[middle].at < at) low = middle + 1
      else high = middle
    }
    return low
  }
  const start = starts[from - 1]
  const first = before(start)
  return [first && all[first - 1].end > start ? first - 1 : first, before(starts[to] ?? file.end + 1)]
}

/** Everything the part `from` to `to` stands in: all of each node around it, itself left out. Of a loose list only what the part reaches
 *  into counts, and what can leave the list before it (in a loop, after it too: it decides about the next turn). */
function around({ tree }, from, to) {
  const parts = []
  const visit = (node, turns) => {
    if (node.i >= to || node.j <= from) return void (node.loose || parts.push([node.i, node.j]))
    if (node.i >= from && node.j <= to) return
    const again = node.loop || (turns && !node.inner)
    let read = node.i
    for (const kid of node.loose ? node.kids.filter((x) => (x.i < to && x.j > from) || (x.exits && (again || x.j <= from))) : node.kids) {
      if (!node.loose) parts.push([read, kid.i])
      visit(kid, again)
      read = kid.j
    }
    if (!node.loose) parts.push([read, node.j])
  }
  visit(tree, false)
  return parts
}

function sameTree(ts, path, was, now, spans) {
  const ids = new Map()
  const [a, b] = [outline(ts, path, was, ids), outline(ts, path, now, ids)]
  if (!a || !b) return spans.map(() => false)
  const [before, after] = [linesOf(was), linesOf(now)]
  const equal = ([i, j], [k, l]) => {
    if (j - i !== l - k) return false
    for (; i < j; i++, k++) if (a.out[i].id !== b.out[k].id) return false
    return true
  }
  const words = (all) => all.map((x) => linesOf(x.what).map(bare).join('\n')).join('\n')
  /** A comment that may be about these lines: nothing but white space stands between, or a number in it reaches as far (`ignore next 3`). */
  const about = ({ comments, file }, first, [from]) => comments.some((c) => {
    const line = file.getLineAndCharacterOfPosition(c.end).line + 1
    return line <= from && (c.next >= first || (c.what.match(/\b\d{1,3}\b/g) ?? []).some((n) => line + Number(n) >= from))
  })
  return spans.map((span) => {
    const [old, here] = [touching(a, a.out, span.old), touching(b, b.out, span.new)]
    if (old[0] >= old[1] || !equal(old, here)) return false
    const [outer, outerNow] = [around(a, ...old), around(b, ...here)]
    if (outer.length !== outerNow.length || !outer.every((part, i) => equal(part, outerNow[i]))) return false
    const [lines, linesNow] = [before.slice(span.old[0] - 1, span.old[1]), after.slice(span.new[0] - 1, span.new[1])]
    if ([...lines, ...linesNow].some((line) => /[^\S \t\r]/.test(line))) return false
    const [x, y] = [a.comments.slice(...touching(a, a.comments, span.old)), b.comments.slice(...touching(b, b.comments, span.new))]
    // The lines of one comment over several lines are its text.
    if (lines.length === linesNow.length && lines.every((line, i) => bare(line) === bare(linesNow[i]))) return words(x) === words(y) && ![...x, ...y].some((c) => /\/\*[^]*?\n/.test(c.what.replace(/\/\*.*?\*\/|\/\/.*/g, '')))
    // Lines were broken or joined: a comment may stand for another part now.
    return !x.length && !y.length && !about(a, old[0], span.old) && !about(b, here[0], span.new)
  })
}

/** For each span of lines ({ old: [first, last], new: [first, last] }): the old ones and the new ones differ only in form. `ts`: gives TypeScript. */
export function sameForm(ts, path, was, now, spans) {
  if (SCRIPT.test(path)) return sameTree(ts(), path, was, now, spans)
  const language = OTHERS.find(([ending]) => ending.test(path))
  const same = !!language && sameLines(language, was, now)
  return spans.map((x) => same && x.old[0] === x.new[0] && x.old[1] === x.new[1])
}
