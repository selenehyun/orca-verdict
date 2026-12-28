// Which exports of a file changed for the code that uses them: gone, under another name, with other parameters or of another type. Read from
// the syntax of both sides alone, so what is said (`what`) is only what the syntax proves; the rest is a change without a word for it.
// A body, a value of the same kind and a comment are no change. Plain JavaScript, as src/symbols-thread.mjs runs it.

/** @returns {{ side: 'old' | 'new', line: number, col: number, word: string, what?: string, old?: number[], new?: number[] }[]} `side`,
 *  `line`, `col`: where its name is; `old`, `new`: the first and last line of what differs, on each side. */
export function changedExports(ts, [oldPath, was], [newPath, now]) {
  const { SyntaxKind: K } = ts
  const newPrinter = () => ts.createPrinter({ removeComments: true })
  let printer = newPrinter()
  /** None for code nested deeper than the call stack reaches: that one is left out. */
  const attempt = (look) => {
    try {
      return look()
    } catch (e) {
      if (!(e instanceof RangeError)) throw e
      printer = newPrinter() // the last one still holds half a text
    }
  }
  const parse = (path, text) => {
    const js = /\.[cm]?jsx?$/i.test(path)
    return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, js ? ts.ScriptKind.JSX : /x$/i.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  }
  const bound = (path, text) => {
    const file = parse(path, text)
    ts.bindSourceFile(file, { allowJs: true })
    return file
  }
  /** The words of the statements that TypeScript cannot bind for their depth. The file is read without them. */
  const cut = new Set()
  const read = (path, text) => attempt(() => bound(path, text)) ?? bound(path, parse(path, text).statements.reduce((rest, one) => {
    const [from, own] = [one.getStart(), one.getText()]
    if (attempt(() => bound(path, own))) return rest
    for (const word of own.match(/[\p{ID_Continue}$]+/gu) ?? []) cut.add(word)
    return rest.slice(0, from) + own.replace(/\S/g, ' ') + rest.slice(one.end)
  }, text))
  const files = attempt(() => [read(oldPath, was), read(newPath, now)])
  if (!files || files.some((f) => f.parseDiagnostics.length)) return []
  const printed = new Map()
  /** Its text whatever its form. */
  const print = (n) => {
    if (!n) return ''
    if (!printed.has(n)) printed.set(n, printer.printNode(ts.EmitHint.Unspecified, n, n.getSourceFile()).replace(/\s+/g, ' ').replace(/,(?= ?[\])}>])/g, '').replaceAll("'", '"'))
    return printed.get(n)
  }
  /** Only for what is not looked into: a print for each level of nested code takes minutes. */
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
    if (!a || !b) return a || b ? maybe(a, b) : undefined
    if (ts.isArrayTypeNode(a) && ts.isArrayTypeNode(b)) return types(a.elementType, b.elementType)
    if (ts.isTypeLiteralNode(a) && ts.isTypeLiteralNode(b)) return members(a, b)
    if (ts.isFunctionTypeNode(a) && ts.isFunctionTypeNode(b)) return typed(signature(a, b, false))
    if (same(a, b)) return
    const plain = (n) => ts.isLiteralTypeNode(n) || (n.kind >= K.FirstKeyword && n.kind <= K.LastKeyword && n.kind !== K.IntrinsicKeyword)
    return plain(a) && plain(b) ? surely(a, b) : maybe(a, b)
  }
  /** Other parameters of a part are another type of the whole. */
  const typed = (x) => x && { ...x, what: x.what && 'type' }

  function members(a, b) {
    const seen = (n) => (n.members ?? n.properties).filter((m) => !(flags(m) & Private || (m.name && ts.isPrivateIdentifier(m.name))))
    const keyOf = (m) => (ts.isConstructorDeclaration(m) ? 'new' : m.name && !ts.isComputedPropertyName(m.name) ? `${ts.isAccessor(m) ? m.kind : ''}.${m.name.text}${flags(m) & Static ? '^' : ''}` : `[${print(m.name ?? m)}`)
    const of = (n) => new Map(seen(n).map((m) => [keyOf(m), m]))
    const [x, y] = [of(a), of(b)]
    if (x.size !== seen(a).length || y.size !== seen(b).length) return same(a, b) ? undefined : maybe(a, b) // overloads
    // A spread or a computed name may be any of the others.
    const loose = [...x.keys(), ...y.keys()].some((k) => k.startsWith('['))
    const open = !same({ ...a.heritageClauses }[0], { ...b.heritageClauses }[0]) || a.heritageClauses?.length !== b.heritageClauses?.length
    // What one takes from another may be inherited there.
    // A getter that is a property now is still there.
    const named = [a, b].map((n) => new Set(seen(n).map((m) => m.name && print(m.name))))
    const lone = (m, n) => (loose || named[m ? 1 : 0].has(print((m ?? n).name)) || a.heritageClauses?.length || b.heritageClauses?.length ? maybe(m, n) : surely(m, n))
    const found = [...new Set([...x.keys(), ...y.keys()])].map((key) => {
      const [m, n] = [x.get(key), y.get(key)]
      if (!m || !n) return key === 'new' ? maybe(m, n) : lone(m, n)
      if (!m.questionToken !== !n.questionToken || (flags(m) ^ flags(n)) & (Readonly | Static | Abstract | Protected)) return surely(m, n)
      return typed(declared(m, n, false))
    })
    return all([open && maybe(a.heritageClauses?.[0] ?? a.name, b.heritageClauses?.[0] ?? b.name), ...found])
  }

  /** `names`: whether the parameters' names count. They do for who reads a call, and are no part of a type. */
  function signature(a, b, names = true) {
    const isThis = (p) => ts.isIdentifier(p.name) && p.name.text === 'this'
    const [p, q] = [a, b].map((n) => n.parameters.filter((x) => !isThis(x)))
    if (print(a.parameters.find(isThis)) !== print(b.parameters.find(isThis))) return maybe(a, b)
    /** A parameter as a call sees it: `_a` is `a` that the body leaves alone, and the pattern of a typed one is the body's own. */
    const nameOf = (x) => (!ts.isIdentifier(x.name) ? (typeOf(x) ? undefined : print(x.name)) : names || (ts.isParameterPropertyDeclaration(x, x.parent) && !(flags(x) & Private)) ? x.name.text.replace(/^_+/, '') || undefined : undefined)
    const say = (what) => surely(a, b, what)
    const within = (few, many) => {
      let at = 0
      for (const x of many) if (at < few.length && nameOf(x) !== undefined && nameOf(few[at]) === nameOf(x)) at++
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
  /** How many elements of arrays are still compared one with another: past that they count as the same. */
  let pairs = 20_000
  /** A value without a written type: another one of the same kind is no change. */
  function values(a, b) {
    ;[a, b] = [inner(a), inner(b)]
    if (!a || !b) return a || b ? maybe(a, b) : undefined
    if (ts.isFunctionLike(a) && ts.isFunctionLike(b)) return typed(signature(a, b, false))
    if ((ts.isObjectLiteralExpression(a) && ts.isObjectLiteralExpression(b)) || (ts.isClassExpression(a) && ts.isClassExpression(b))) return members(a, b)
    const [x, y] = [LITERAL.get(a.kind), LITERAL.get(b.kind)]
    if (x && y) return x === y ? undefined : surely(a, b)
    if (ts.isAsExpression(a) && ts.isAsExpression(b)) return types(a.type, b.type)
    if (ts.isArrayLiteralExpression(a) && ts.isArrayLiteralExpression(b)) {
      // The one at the same place first, without a print.
      const differs = Array.from({ length: Math.max(a.elements.length, b.elements.length) }, (_, i) => !!values(a.elements[i], b.elements[i]))
      const has = (list) => {
        let texts
        return (one, i) => !differs[i] || (texts ??= new Set(list.map(print))).has(print(one)) || list.some((z, j) => j !== i && (--pairs < 0 || !values(z, one)))
      }
      return a.elements.every(has(b.elements)) && b.elements.every(has(a.elements)) ? undefined : maybe(a, b)
    }
    const parts = (n) => {
      const out = []
      ts.forEachChild(n, (z) => void out.push(z))
      return out
    }
    const [p, q] = [parts(a), parts(b)]
    // The same call with other values in it, or another function to run.
    return a.kind === b.kind && p.length === q.length && (p.length ? !p.some((z, i) => values(z, q[i])) : same(a, b)) ? undefined : maybe(a, b)
  }

  /** The value a declaration gives its name; `exports.a = …` is one too. */
  const valueOf = (n) => inner(n.initializer ?? (ts.isPropertyAccessExpression(n) && ts.isBinaryExpression(n.parent) ? n.parent.right : undefined))
  const callable = (n) => (ts.isFunctionLike(n) ? n : !typeOf(n) && valueOf(n) && ts.isFunctionLike(valueOf(n)) ? valueOf(n) : undefined)
  /** Two declarations of one name. */
  function declared(a, b, names) {
    if (callable(a) && callable(b)) return signature(callable(a), callable(b), names)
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
  /** Whether the new side may export more than it names: `export *`, or a CommonJS export given as a whole that is no plain object. */
  const open = (file) => {
    const all = file.symbol?.exports
    if (all?.has('__export') || all?.get('export=')?.declarations?.some(ts.isExportAssignment)) return true
    if (!/\.[cm]?jsx?$/i.test(file.fileName)) return false
    const plain = (n) => {
      const { parent } = n
      if (ts.isPropertyAccessExpression(parent) && parent.expression === n) return true
      return ts.isBinaryExpression(parent) && parent.left === n && ts.isObjectLiteralExpression(parent.right) && !parent.right.properties.some((x) => ts.isSpreadAssignment(x) || ts.isComputedPropertyName(x.name))
    }
    const seek = (n) => {
      const whole = ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'module' && n.name.text === 'exports'
      if (whole || (ts.isIdentifier(n) && n.text === 'exports' && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n))) return !plain(n)
      return ts.forEachChild(n, seek)
    }
    return !!seek(file)
  }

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
  const kept = attempt(() => new Set([...after.values()].flat().map(print)))
  for (const [name, a] of before) attempt(() => {
    const b = after.get(name)
    if (cut.has(name) || [...a, ...(b ?? [])].some((d) => cut.has(d.name.text))) return
    if (!b) {
      // One without a name of its own is still there: `export default () => …`.
      if (!files[1].symbol?.exports.has(name) && !a.some((d) => kept?.has(print(d)))) gone.push(a)
      return
    }
    // Overloads: the last one is only for the body.
    const seen = (list) => (list.length > 1 && list.every(ts.isFunctionDeclaration) ? list.filter((d) => !d.body) : list)
    const [x, y] = [seen(a), seen(b)]
    const kinds = (list) => list.map((d) => d.kind).join()
    const single = x.length === 1 || !x.every((d) => ts.isFunctionLike(d))
    // Declarations that merge are one, whichever has the member.
    const merged = x.length + y.length > 2 && [...x, ...y].every(ts.isInterfaceDeclaration)
    const parts = (list) => list.flatMap((d) => [...(d.typeParameters ?? []), ...(d.heritageClauses ?? []), ...d.members]).map(print).sort().join()
    if (merged && parts(x) === parts(y)) return
    const found = x.length === y.length && kinds(x) === kinds(y) || (x.length === 1 && y.length === 1) ? all(x.map((d, i) => declared(d, y[i]))) : maybe(x[0], y[0])
    if (found) out.set(b[0], { ...spot(b[0], 'new'), what: single && !merged ? found.what : undefined, old: linesOf(found.a), new: linesOf(found.b) })
  })
  const added = [...after].filter(([name]) => !before.has(name)).map(([, d]) => d)
  /** What it says but for its name, where that is enough not to be another one's by chance: a body or members, no `= 3`. */
  const OWN = 30
  const nameless = (list) => attempt(() => {
    const inside = list.flatMap((d) => [callable(d)?.body, ...((ts.isTypeAliasDeclaration(d) ? d.type : d).members ?? [])]).map(print).join('')
    return inside.length < OWN ? undefined : list.map((d) => print(d).replace(new RegExp(`(?<![\\w$])${d.name.text.replaceAll('$', '\\$')}(?![\\w$])`, 'g'), '\0')).join('\n')
  })
  const by = (lists) => Map.groupBy(lists, nameless)
  const [lost, found] = [by(gone), by(added)]
  const more = gone.length > 0 && (!kept || (attempt(() => open(files[1])) ?? true))
  for (const a of gone) {
    const key = nameless(a)
    const [d] = a
    out.set(d, { ...spot(d, 'old'), what: more ? undefined : key && lost.get(key).length === 1 && found.get(key)?.length === 1 ? 'renamed' : 'gone', old: linesOf(d) })
  }
  return [...out.values()].map(({ what, old, new: at, ...rest }) => ({ ...rest, ...(what ? { what } : {}), ...(old ? { old } : {}), ...(at ? { new: at } : {}) }))
}
