// Which exports of a file changed for the code that uses them: gone, under another name, with other parameters or of another type. Read from
// the syntax of both sides alone, so what is said (`what`) is only what the syntax proves; the rest is a change without a word for it.
// A body, a value of the same kind and a comment are no change. Plain JavaScript, as src/symbols-thread.mjs runs it.

/** @returns {{ side: 'old' | 'new', line: number, col: number, word: string, what?: string, old?: number[], new?: number[] }[]} `side`,
 *  `line`, `col`: where its name is; `old`, `new`: the first and last line of what differs, on each side. */
export function changedExports(ts, [oldPath, was], [newPath, now]) {
  const { SyntaxKind: K } = ts
  const printer = ts.createPrinter({ removeComments: true })
  const parse = (path, text) => {
    const js = /\.[cm]?jsx?$/i.test(path)
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, js ? ts.ScriptKind.JSX : /x$/i.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    ts.bindSourceFile(file, { allowJs: true })
    return file
  }
  const files = [parse(oldPath, was), parse(newPath, now)]
  if (files.some((f) => f.parseDiagnostics.length)) return []
  /** Its text whatever its form. */
  const print = (n) => (n ? printer.printNode(ts.EmitHint.Unspecified, n, n.getSourceFile()).replace(/\s+/g, ' ').replace(/,(?= ?[\])}>])/g, '').replaceAll("'", '"') : '')
  const same = (a, b) => print(a) === print(b)

  /** Each differs with `a` and `b`, the nodes it is seen at, and `sure`: whether another type is certain. */
  const maybe = (a, b) => ({ a, b })
  const surely = (a, b, what = 'type') => ({ a, b, what })
  /** The first place of all, and the word of the first that is certain. */
  const all = (found) => {
    const some = found.filter(Boolean)
    return some.length ? { ...some[0], what: some.find((x) => x.what)?.what } : undefined
  }
  const typeOf = (n) => ts.getEffectiveTypeAnnotationNode(n)
  const flags = (n) => ts.getCombinedModifierFlags(n)
  const { Private, Readonly, Static, Abstract, Protected } = ts.ModifierFlags

  function types(a, b) {
    while (a && ts.isParenthesizedTypeNode(a)) a = a.type
    while (b && ts.isParenthesizedTypeNode(b)) b = b.type
    if (same(a, b)) return
    if (!a || !b) return maybe(a, b)
    const plain = (n) => ts.isLiteralTypeNode(n) || (n.kind >= K.FirstKeyword && n.kind <= K.LastKeyword && n.kind !== K.IntrinsicKeyword)
    if (plain(a) && plain(b)) return surely(a, b)
    if (ts.isArrayTypeNode(a) && ts.isArrayTypeNode(b)) return types(a.elementType, b.elementType)
    if (ts.isTypeLiteralNode(a) && ts.isTypeLiteralNode(b)) return members(a, b)
    if (ts.isFunctionTypeNode(a) && ts.isFunctionTypeNode(b)) return typed(signature(a, b))
    return maybe(a, b)
  }
  /** Other parameters of a part are another type of the whole. */
  const typed = (x) => x && { ...x, what: x.what && 'type' }

  function members(a, b) {
    const seen = (n) => (n.members ?? n.properties).filter((m) => !(flags(m) & Private || (m.name && ts.isPrivateIdentifier(m.name))))
    const keyOf = (m) => (ts.isConstructorDeclaration(m) ? 'new' : m.name && !ts.isComputedPropertyName(m.name) ? `${ts.isAccessor(m) ? m.kind : ''}.${m.name.text}${flags(m) & Static ? '^' : ''}` : `[${print(m.name ?? m)}`)
    const of = (n) => new Map(seen(n).map((m) => [keyOf(m), m]))
    const [x, y] = [of(a), of(b)]
    if (x.size !== seen(a).length || y.size !== seen(b).length) return maybe(a, b) // overloads
    // A spread or a computed name may be any of the others.
    const loose = [...x.keys(), ...y.keys()].some((k) => k.startsWith('['))
    const open = !same({ ...a.heritageClauses }[0], { ...b.heritageClauses }[0]) || a.heritageClauses?.length !== b.heritageClauses?.length
    // What one takes from another may be inherited there.
    const lone = (m, n) => (loose || a.heritageClauses?.length || b.heritageClauses?.length ? maybe(m, n) : surely(m, n))
    const found = [...new Set([...x.keys(), ...y.keys()])].map((key) => {
      const [m, n] = [x.get(key), y.get(key)]
      if (!m || !n) return key === 'new' ? maybe(m, n) : lone(m, n)
      if (!m.questionToken !== !n.questionToken || (flags(m) ^ flags(n)) & (Readonly | Static | Abstract | Protected)) return surely(m, n)
      return typed(declared(m, n))
    })
    return all([open && maybe(a.heritageClauses?.[0] ?? a.name, b.heritageClauses?.[0] ?? b.name), ...found])
  }

  /** A parameter as a call sees it; the pattern of a typed one is the body's own. */
  const nameOf = (p) => (ts.isIdentifier(p.name) ? p.name.text : typeOf(p) ? undefined : print(p.name))
  function signature(a, b) {
    const [p, q] = [a.parameters, b.parameters]
    const say = (what) => surely(a, b, what)
    const within = (few, many) => {
      let at = 0
      for (const x of many) if (at < few.length && (nameOf(few[at]) === undefined || nameOf(x) === undefined || nameOf(few[at]) === nameOf(x))) at++
      return at === few.length
    }
    if (p.length !== q.length) return say(p.length < q.length && within(p, q) ? 'added' : p.length > q.length && within(q, p) ? 'dropped' : 'params')
    const optional = (x) => !!(x.questionToken || x.initializer)
    const found = p.map((x, i) => {
      const y = q[i]
      if ((nameOf(x) !== nameOf(y) && nameOf(x) !== undefined && nameOf(y) !== undefined) || optional(x) !== optional(y) || !x.dotDotDotToken !== !y.dotDotDotToken) return say('params')
      const differs = typeOf(x) || typeOf(y) ? types(typeOf(x), typeOf(y)) : values(x.initializer, y.initializer)
      return differs && { a, b, what: differs.what && 'params' }
    })
    const returned = types(ts.getEffectiveReturnTypeNode(a), ts.getEffectiveReturnTypeNode(b))
    const bare = (n) => !ts.getEffectiveReturnTypeNode(n) && !!(n.asteriskToken || flags(n) & ts.ModifierFlags.Async)
    const generic = (n) => (n.typeParameters ?? []).map(print).join()
    return all([...found, returned && { ...returned, a, b }, (bare(a) !== bare(b) || generic(a) !== generic(b)) && maybe(a, b)])
  }

  const LITERAL = new Map([[K.StringLiteral, 's'], [K.NoSubstitutionTemplateLiteral, 's'], [K.TemplateExpression, 's'], [K.NumericLiteral, 'n'], [K.BigIntLiteral, 'i'], [K.TrueKeyword, 'b'], [K.FalseKeyword, 'b'], [K.RegularExpressionLiteral, 'r']])
  const inner = (n) => (n && (ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression(n) || (ts.isAsExpression(n) && ts.isConstTypeReference(n.type))) ? inner(n.expression) : n)
  /** A value without a written type: another one of the same kind is no change. */
  function values(a, b) {
    ;[a, b] = [inner(a), inner(b)]
    if (same(a, b)) return
    if (!a || !b) return maybe(a, b)
    if (ts.isFunctionLike(a) && ts.isFunctionLike(b)) return typed(signature(a, b))
    if ((ts.isObjectLiteralExpression(a) && ts.isObjectLiteralExpression(b)) || (ts.isClassExpression(a) && ts.isClassExpression(b))) return members(a, b)
    const [x, y] = [LITERAL.get(a.kind), LITERAL.get(b.kind)]
    if (x && y) return x === y ? undefined : surely(a, b)
    if (ts.isAsExpression(a) && ts.isAsExpression(b)) return types(a.type, b.type)
    if (ts.isArrayLiteralExpression(a) && ts.isArrayLiteralExpression(b)) {
      const has = (list, one) => list.some((z) => !values(z, one))
      return a.elements.every((z) => has(b.elements, z)) && b.elements.every((z) => has(a.elements, z)) ? undefined : maybe(a, b)
    }
    const parts = (n) => {
      const out = []
      ts.forEachChild(n, (z) => void out.push(z))
      return out
    }
    const [p, q] = [parts(a), parts(b)]
    // The same call with other values in it, or another function to run.
    return a.kind === b.kind && p.length && p.length === q.length && !p.some((z, i) => values(z, q[i])) ? undefined : maybe(a, b)
  }

  /** The value a declaration gives its name; `exports.a = …` is one too. */
  const valueOf = (n) => inner(n.initializer ?? (ts.isPropertyAccessExpression(n) && ts.isBinaryExpression(n.parent) ? n.parent.right : undefined))
  const callable = (n) => (ts.isFunctionLike(n) ? n : !typeOf(n) && valueOf(n) && ts.isFunctionLike(valueOf(n)) ? valueOf(n) : undefined)
  /** Two declarations of one name. */
  function declared(a, b) {
    if (callable(a) && callable(b)) return signature(callable(a), callable(b))
    if (ts.isTypeAliasDeclaration(a) && ts.isTypeAliasDeclaration(b)) return all([print(a.typeParameters?.[0]) !== print(b.typeParameters?.[0]) && maybe(a, b), types(a.type, b.type)])
    if (ts.isEnumDeclaration(a) && ts.isEnumDeclaration(b)) {
      const of = (n) => n.members.map((m) => print(m.name)).sort().join()
      return of(a) === of(b) ? undefined : members(a, b)
    }
    const listed = (n) => (ts.isTypeAliasDeclaration(n) ? n.type : n)
    const [x, y] = [listed(a), listed(b)]
    if ([x, y].every((n) => ts.isInterfaceDeclaration(n) || ts.isTypeLiteralNode(n)) || [x, y].every(ts.isClassLike)) return all([[x, y].map((n) => (n.typeParameters ?? []).map(print).join()).reduce((m, n) => m !== n) && maybe(x.name ?? x, y.name ?? y), members(x, y)])
    if (a.kind !== b.kind) return maybe(a, b)
    if (typeOf(a) || typeOf(b)) return types(typeOf(a), typeOf(b))
    if (valueOf(a) || valueOf(b)) return values(valueOf(a), valueOf(b))
    return same(a, b) ? undefined : maybe(a, b)
  }

  /** The exports with a name in the file, each with the declarations behind it. */
  const exported = (file) => {
    const out = new Map()
    const add = (name, symbol) => {
      let own = symbol
      const [d] = symbol?.declarations ?? []
      const local = d && ts.isShorthandPropertyAssignment(d) ? d.name.text : d && ts.isExportSpecifier(d) && !d.parent.parent.moduleSpecifier ? (d.propertyName ?? d.name).text : d && ts.isExportAssignment(d) && ts.isIdentifier(d.expression) ? d.expression.text : undefined
      if (local) own = file.locals?.get(local) ?? own
      const declarations = (own?.declarations ?? []).filter((x) => x.name && ts.isIdentifier(x.name))
      if (declarations.length) out.set(name, declarations)
    }
    for (const [name, symbol] of file.symbol?.exports ?? []) {
      const object = String(name) === 'export=' && symbol.declarations?.[0]
      const whole = object && ts.isBinaryExpression(object) && ts.isIdentifier(object.right) ? file.locals?.get(object.right.text) : undefined
      add(String(name), whole ?? symbol)
    }
    return out
  }
  const [before, after] = files.map(exported)

  const spot = (d, side) => {
    const file = files[side === 'old' ? 0 : 1]
    const { line, character } = file.getLineAndCharacterOfPosition(d.name.getStart(file))
    return { side, line: line + 1, col: character + 1, word: d.name.text }
  }
  /** Without the body: its lines are not what differs. */
  const linesOf = (n) => {
    if (!n) return
    const file = n.getSourceFile()
    const fn = callable(n)
    const line = (pos) => file.getLineAndCharacterOfPosition(pos).line + 1
    const end = fn?.body ? file.text.slice(0, fn.body.getStart(file)).trimEnd().length : ts.isClassLike(n) ? (n.heritageClauses?.end ?? n.name?.end ?? n.getStart(file)) : n.getEnd()
    const from = fn === n && ts.isVariableDeclaration(n.parent) ? n.parent : n
    return [line((from.name ?? from).getStart(file)), line(end)]
  }
  const out = new Map()
  const gone = []
  for (const [name, a] of before) {
    const b = after.get(name)
    if (!b) {
      if (![...after.values()].some((x) => a.some((d) => x.some((e) => e.name.text === d.name.text && same(d, e))))) gone.push(a)
      continue
    }
    // Overloads: the last one is only for the body.
    const seen = (list) => (list.length > 1 && list.every(ts.isFunctionDeclaration) ? list.filter((d) => !d.body) : list)
    const [x, y] = [seen(a), seen(b)]
    const kinds = (list) => list.map((d) => d.kind).join()
    const single = x.length === 1 || !x.every((d) => ts.isFunctionLike(d))
    const found = x.length === y.length && kinds(x) === kinds(y) || (x.length === 1 && y.length === 1) ? all(x.map((d, i) => declared(d, y[i]))) : maybe(x[0], y[0])
    if (found) out.set(b[0], { ...spot(b[0], 'new'), what: single ? found.what : undefined, old: linesOf(found.a), new: linesOf(found.b) })
  }
  const added = [...after].filter(([name]) => !before.has(name)).map(([, d]) => d)
  const renamed = (a, b) => a.length === b.length && a.every((d, i) => print(d).replace(new RegExp(`(?<![\\w$])${d.name.text.replaceAll('$', '\\$')}(?![\\w$])`, 'g'), b[i].name.text) === print(b[i]))
  for (const a of gone) {
    const to = added.filter((b) => renamed(a, b))
    const [d] = a
    out.set(d, { ...spot(d, 'old'), what: to.length === 1 && gone.filter((x) => renamed(x, to[0])).length === 1 ? 'renamed' : 'gone', old: linesOf(d) })
  }
  return [...out.values()].map(({ what, old, new: at, ...rest }) => ({ ...rest, ...(what ? { what } : {}), ...(old ? { old } : {}), ...(at ? { new: at } : {}) }))
}
