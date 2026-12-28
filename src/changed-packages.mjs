// The packages a package.json asks for in another version than before, or no more, and the imports of a package in a file. Both from the
// syntax alone, with the TypeScript of the search (src/symbols-thread.mjs). Plain JavaScript, as that runs it.

export const PACKAGE_JSON = /(^|\/)package\.json$/
export const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']

/** As `changedExports`: `version` where another one stands at the name now, `unlisted` for a name that no section has any more. A package that
 *  is new, or in another section with its version, is no change. */
export function changedPackages(ts, [oldPath, was], [newPath, now]) {
  const files = [[oldPath, was], [newPath, now]].map(([path, text]) => ts.parseJsonText(path, text || '{}'))
  if (files.some((f) => f.parseDiagnostics.length)) return []
  const members = (n) => (n && ts.isObjectLiteralExpression(n) ? n.properties.filter((p) => ts.isPropertyAssignment(p) && ts.isStringLiteral(p.name)) : [])
  const [before, after] = files.map((file) => {
    const line = (pos) => file.getLineAndCharacterOfPosition(pos)
    return members(file.statements[0]?.expression).filter((s) => SECTIONS.includes(s.name.text)).flatMap((s) => members(s.initializer).filter((p) => ts.isStringLiteral(p.initializer)).map((p) => {
      const at = line(p.name.getStart(file))
      return { section: s.name.text, name: p.name.text, version: p.initializer.text, line: at.line + 1, col: at.character + 2, lines: [at.line + 1, line(p.end).line + 1] }
    }))
  })
  const versions = after.flatMap((x) => {
    const had = before.filter((o) => o.name === x.name)
    const from = had.find((o) => o.section === x.section) ?? had.find((o) => o.version === x.version) ?? had[0]
    return from && from.version !== x.version ? [{ side: 'new', line: x.line, col: x.col, word: x.name, what: 'version', old: from.lines, new: x.lines }] : []
  })
  const gone = before.filter((o) => !after.some((x) => x.name === o.name))
  return [...versions, ...gone.map((o) => ({ side: 'old', line: o.line, col: o.col, word: o.name, what: 'unlisted', old: o.lines }))]
}

/** The names in quotes that bring in the package or a path below it: `import`, `export … from`, `import()`, `require()`, `import x = require()`
 *  and the type `import('a').B`, in JavaScript also in its JSDoc. `text`: the name as it is read. `local`: by a `require` that the file declares itself. */
export function importsOf(ts, path, text, name) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const js = /\.[cm]?jsx?$/.test(path)
  const required = (n) => ts.isCallExpression(n.parent) && ts.isIdentifier(n.parent.expression) && n.parent.expression.text === 'require'
  const brings = (n) => {
    const by = n.parent
    if (n.flags & ts.NodeFlags.JSDoc && !js) return false
    return by.moduleSpecifier === n || ts.isExternalModuleReference(by) || (ts.isLiteralTypeNode(by) && ts.isImportTypeNode(by.parent) && by.parent.argument === by) ||
      (ts.isCallExpression(by) && by.arguments[0] === n && (by.expression.kind === ts.SyntaxKind.ImportKeyword || required(n)))
  }
  const quoted = new RegExp(`['"\`]${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=['"\`/])`, 'g')
  const found = [...text.matchAll(quoted)].map((m) => [ts.getTokenAtPosition(file, m.index), m.index])
    .filter(([n, at]) => n.getStart(file) === at && ts.isStringLiteralLike(n) && (n.text === name || n.text.startsWith(`${name}/`)) && brings(n)).map(([n]) => n)
  if (found.some(required)) ts.bindSourceFile(file, {}) // gives each scope its `locals`
  // The name of a function or class expression is in no `locals`.
  const declares = (x) => x.locals?.has('require') || ((ts.isFunctionExpression(x) || ts.isClassExpression(x)) && x.name?.text === 'require')
  return { file, found: found.map((n) => ({ start: n.getStart(file) + 1, length: n.getWidth(file) - 2, text: n.text, local: required(n) && !!ts.findAncestor(n, declares) })) }
}
