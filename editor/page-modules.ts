// The ES modules of an HTML page under review. A frame in Orca may run no script but what is in its page, not even by an import map of `data:`
// addresses. So each module becomes a function in the page: TypeScript reads what it imports by the values of other modules, and the rest stays as it
// was written. `runtime` links and runs them as the language says (ECMA-262, 16.2.1.6): what is not exported stops the module, and what waits holds
// up no other.

/** An import by its type and its name in the text: `js ./a.js`, `json ./a.json`. One file may be both. */
type Key = string
/** What a module says of itself. `needs`: what it imports before it runs, in order. `takes`: what of it by name, `[from, export]`. `own`: what it
 *  exports, `[export, its variable]`. `on`: what it hands on, `[export, from, its name there]`, `*` for all of it as one. `stars`: from where it hands
 *  on everything. `waits`: it has an `await` at its top. */
export type Says = { needs: Key[]; takes: [Key, string][]; own: [string, string][]; on: [string, Key, string][]; stars: Key[]; waits?: true }
/** `names`: all it imports by a fixed name. `running`: it imports one that is made while it runs. No `code`: its syntax is wrong. */
export type Compiled = Says & { code?: string; names: Key[]; running?: true }
/** Where it is, and which module each import means. */
type Placed = Says & { url: string; means: Record<Key, string> }

/** The thread TypeScript runs in, given to it as text. */
function serve(ts: any) {
  onmessage = ({ data: text }: MessageEvent<string>) => {
    const names = new Set<Key>(), needs = new Set<Key>()
    const said: Compiled = { names: [], needs: [], takes: [], own: [], on: [], stars: [] }
    /** What `runtime` gives it, by a name that is nowhere in the module. */
    let it = '__verdict'
    /** It exports a name it has not: no browser takes it. */
    let undeclared = false
    const keyOf = (name: string, given?: any[]): Key => `${given?.some((x) => x.name?.text === 'type' && (x.value ?? x.initializer)?.text === 'json') ? 'json' : 'js'} ${name}`
    const before = (context: any) => (file: any) => {
      const { factory } = context, { SyntaxKind } = ts
      while (file.identifiers.has(it)) it += '_'
      const its = (what: string) => factory.createPropertyAccessExpression(factory.createIdentifier(it), what)
      const constant = (name: any, value: any) => factory.createVariableStatement(undefined, factory.createVariableDeclarationList([factory.createVariableDeclaration(name, undefined, undefined, value)], ts.NodeFlags.Const))
      const isArguments = (x: any) => ts.isIdentifier(x) && x.text === 'arguments'
      /** What the page means by `arguments`, not the function the module becomes. */
      const page = (what: 'arguments' | 'typeofArguments') => factory.createCallExpression(its(what), undefined, [])
      /** `top`: an `await` here is the module's own. `out`: no function around it has `arguments`. */
      const visit = (top: boolean, out: boolean) => (node: any): any => {
        if (top && (node.kind === SyntaxKind.AwaitExpression || node.awaitModifier || (node.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.AwaitUsing)) said.waits = true
        if (node.kind === SyntaxKind.MetaProperty && node.keywordToken === SyntaxKind.ImportKeyword) return its('meta')
        if (out && isArguments(node)) return page('arguments')
        if (out && ts.isTypeOfExpression(node) && isArguments(ts.skipParentheses(node.expression))) return page('typeofArguments')
        if (out && ts.isShorthandPropertyAssignment(node) && isArguments(node.name)) return factory.createPropertyAssignment('arguments', page('arguments'))
        const here = visit(top, out), within = ts.isFunctionLike(node) ? visit(false, out && ts.isArrowFunction(node)) : here
        // A name that is worked out is so outside its function; any other says nothing by itself.
        const inside = ts.visitEachChild(node, (x: any) => ![node.name, node.propertyName, node.label].includes(x) ? within(x) : ts.isIdentifier(x) ? x : here(x), context)
        if (node.kind !== SyntaxKind.CallExpression || node.expression.kind !== SyntaxKind.ImportKeyword) return inside
        const [name, how] = node.arguments
        if (name && ts.isStringLiteralLike(name)) names.add(keyOf(name.text, how?.properties?.find((x: any) => x.name?.text === 'with')?.initializer?.properties))
        else said.running = true
        return factory.createCallExpression(its('import'), undefined, inside.arguments)
      }
      /** Its names for what others export. */
      const imported = new Map<string, [Key, string]>()
      const from = (x: any) => keyOf(x.moduleSpecifier.text, x.attributes?.elements)
      // Imports hold from the start, wherever they stand. TypeScript writes `x` of them as `<the name for the declaration>.x`.
      const head: any[] = []
      for (const x of file.statements) {
        if (x.moduleSpecifier) needs.add(from(x)).forEach((key) => names.add(key))
        if (!ts.isImportDeclaration(x) || !x.importClause) continue
        const { name, namedBindings: more } = x.importClause
        const all = factory.createCallExpression(its('from'), undefined, [factory.createStringLiteral(from(x))])
        head.push(constant(factory.getGeneratedNameForNode(x), all))
        if (name) imported.set(name.text, [from(x), 'default'])
        for (const y of more?.elements ?? []) imported.set(y.name.text, [from(x), (y.propertyName ?? y.name).text])
        if (more && !more.elements) {
          imported.set(more.name.text, [from(x), '*'])
          head.push(constant(more.name, all))
        }
      }
      said.takes = [...imported.values()].filter(([, what]) => what !== '*')
      const reads = new Map<string, any>()
      const own = (name: string, local: string, value?: any) => {
        if (!value && !file.locals.has(ts.escapeLeadingUnderscores(local))) undeclared = true
        said.own.push([name, local])
        reads.set(local, factory.createGetAccessorDeclaration(undefined, factory.createStringLiteral(local), [], undefined, factory.createBlock([factory.createReturnStatement(value ?? factory.createIdentifier(local))])))
      }
      const bound = (name: any): string[] => ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((x: any) => x.name ? bound(x.name) : [])
      const unnamed = factory.createUniqueName('default')
      let isFunction = false
      const body = file.statements.flatMap((x: any) => {
        if (ts.isImportDeclaration(x)) return []
        if (ts.isExportDeclaration(x)) {
          const all = x.exportClause
          if (!all) said.stars.push(from(x))
          else if (!all.elements) said.on.push([all.name.text, from(x), '*'])
          for (const y of all?.elements ?? []) {
            const local = (y.propertyName ?? y.name).text, to = x.moduleSpecifier ? [from(x), local] as const : imported.get(local)
            if (to) said.on.push([y.name.text, ...to])
            else own(y.name.text, local)
          }
          return []
        }
        const now = visit(true, true)(x), is = (kind: number) => x.modifiers?.some((y: any) => y.kind === kind)
        const isDefault = ts.isExportAssignment(x) || is(SyntaxKind.DefaultKeyword)
        const modifiers = now.modifiers?.filter((y: any) => y.kind !== SyntaxKind.ExportKeyword && y.kind !== SyntaxKind.DefaultKeyword)
        if (isDefault && !x.name) {
          if (ts.isFunctionDeclaration(x)) {
            isFunction = true
            own('default', '*default*', unnamed)
            return factory.updateFunctionDeclaration(now, modifiers, now.asteriskToken, unnamed, undefined, now.parameters, undefined, now.body)
          }
          // As a property it gets the name the language gives it: `default`.
          own('default', '*default*', factory.createPropertyAccessExpression(unnamed, 'default'))
          return constant(unnamed, factory.createObjectLiteralExpression([factory.createPropertyAssignment('default', now.expression ?? factory.createClassExpression(modifiers, undefined, undefined, now.heritageClauses, now.members))]))
        }
        if (!is(SyntaxKind.ExportKeyword)) return now
        if (isDefault) own('default', x.name.text)
        else for (const name of x.declarationList ? x.declarationList.declarations.flatMap((y: any) => bound(y.name)) : [x.name.text]) own(name, name)
        return factory.replaceModifiers(now, modifiers)
      })
      // Up to the `yield` it is linked: its functions are there, and its variables not yet, as in a module.
      return factory.updateSourceFile(file, [...head,
        factory.createExpressionStatement(factory.createCallExpression(its('give'), undefined, [factory.createObjectLiteralExpression([...reads.values()]), ...(isFunction ? [unnamed] : [])])),
        factory.createExpressionStatement(factory.createYieldExpression()), ...body])
    }
    const after = (context: any) => (context.onSubstituteNode = own(context.onSubstituteNode), (file: any) =>
      // TypeScript's own first line, which marks `exports`.
      context.factory.updateSourceFile(file, file.statements.filter((x: any) => !(x.pos < 0 && x.expression?.arguments?.[0]?.text === 'exports'))))
    /** Its own variable, which TypeScript would write as `exports.x`, stays `x`. */
    const own = (write: (how: any, node: any) => any) => (how: any, node: any) => {
      const now = write(how, node)
      const read = node.kind === ts.SyntaxKind.ShorthandPropertyAssignment ? now.initializer?.left ?? now.initializer : now // `{ x }`, `{ x = 1 }`
      return read?.expression?.text === 'exports' ? node : now
    }
    const { outputText, diagnostics } = ts.transpileModule(text, {
      fileName: 'a name no import has.js', reportDiagnostics: true, transformers: { before: [before], after: [after] },
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, allowJs: true, verbatimModuleSyntax: true, moduleDetection: ts.ModuleDetectionKind.Force }
    })
    const wrong = undeclared || diagnostics.some((x: any) => x.file && x.category === ts.DiagnosticCategory.Error)
    postMessage({ ...said, ...(wrong ? {} : { code: `${said.waits ? 'async ' : ''}function* (${it}) {${outputText}\n}` }), names: [...names], needs: [...needs] } satisfies Compiled)
  }
  postMessage('ready')
}

/** Turns the modules of one page into functions, off this thread, until `stop`. The thread starts with the first that is not in `done`, where each is
 *  put by its text once it is made: pages share that, and never wait for each other. */
export function compiler(done: Map<string, Compiled>, stop: AbortSignal) {
  let worker: Worker | undefined, last: Promise<unknown> = Promise.resolve()
  const end = () => {
    worker?.terminate()
    worker = undefined
  }
  stop.addEventListener('abort', end)
  const next = (on: Worker) => new Promise<unknown>((ok, no) => {
    if (stop.aborted) no(stop.reason)
    stop.addEventListener('abort', () => no(stop.reason))
    on.onmessage = (e) => ok(e.data)
    on.onerror = (e) => no(new Error(e.message))
  })
  async function start() {
    const typescript = await (await fetch(new URL('../vendor/typescript/typescript.cjs', import.meta.url), { signal: stop })).text()
    // As Node would load it, with none of Node's own parts. `__name`: what a compiler may put around a function in `serve`.
    const url = URL.createObjectURL(new Blob([`const module = { exports: {} }, require = () => ({}), __filename = '', __name = (f) => f\n`, typescript, `\n;(${serve})(module.exports)`], { type: 'text/javascript' }))
    try {
      worker = new Worker(url)
      await next(worker)
      return worker
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return (text: string): Promise<Compiled> => {
    const made = last.then(async () => {
      stop.throwIfAborted()
      const was = done.get(text)
      if (was) return was
      const on = worker ?? await start()
      const answer = next(on)
      on.postMessage(text)
      const now = await answer as Compiled
      done.set(text, now)
      return now
    })
    last = made.catch(end)
    return made
  }
}

/** What the modules of a page run by, given to it as text. The names in brackets are the language's own. `args`, `typeofArguments`: what
 *  `arguments` is outside all functions of the page, and its `typeof`. */
export function runtime(args: () => unknown, typeofArguments: () => string) {
  /** `unnamed`: its default function without a name, whose name is `default`. */
  type It = { give(now: object, unnamed?: Function): void; arguments: () => unknown; typeofArguments: () => string; from(key: Key): object; meta: object; import(name: unknown, how?: { with?: { type?: string } }): Promise<object> }
  type Module = Placed & {
    /** `now`: reads its variables. `steps`: it, stopped before its first line. */
    run: (it: It) => Generator | AsyncGenerator; now: Record<string, unknown>; steps?: Generator | AsyncGenerator; all?: object; deps: Module[]
    /** [[Status]]: `on`, evaluating; `over`, evaluating-async or evaluated. `order`: [[AsyncEvaluationOrder]], 0 when done. */
    state?: 'on' | 'over'; index: number; low: number; root: Module; order?: number; pending: number; parents: Module[]; wrong?: { why: unknown }; top?: { promise: Promise<void>; resolve: () => void; reject: (why: unknown) => void }
  }
  /** A variable of a module; `*`: all it exports. */
  type Bound = { of: Module; name: string }
  const modules: Record<string, Module> = Object.create(null)
  /** Errors for a module that is not in the page: the list above it says why. */
  const absent = new WeakSet<object>()
  const nameOf = (key: Key) => key.slice(key.indexOf(' ') + 1)
  const find = (key: Key, means: Module['means'] = {}) => {
    const module = modules[means[key] ?? key]
    if (module) return module
    const why = new TypeError(`Failed to load the module "${nameOf(key)}"`)
    absent.add(why)
    throw why
  }
  /** What the export `name` is in the end. Undefined: there is none; null: two are meant. [ResolveExport] */
  function resolve(of: Module, name: string, seen = new Map<Module, Set<string>>()): Bound | null | undefined {
    const before = seen.get(of) ?? new Set()
    if (before.has(name)) return
    seen.set(of, before.add(name))
    const mine = of.own.find(([x]) => x === name)
    if (mine) return { of, name: mine[1] }
    const one = of.on.find(([x]) => x === name)
    if (one) return one[2] === '*' ? { of: find(one[1], of.means), name: '*' } : resolve(find(one[1], of.means), one[2], seen)
    let got: Bound | undefined
    for (const from of name === 'default' ? [] : of.stars) {
      const also = resolve(find(from, of.means), name, seen)
      if (also === null || (also && got && (also.of !== got.of || also.name !== got.name))) return null
      got ??= also
    }
    return got
  }
  const exported = (m: Module, seen = new Set<Module>()): string[] => {
    if (seen.has(m)) return []
    seen.add(m)
    return [...m.own.map(([x]) => x), ...m.on.map(([x]) => x), ...m.stars.flatMap((from) => exported(find(from, m.means), seen).filter((x) => x !== 'default'))]
  }
  /** Its namespace: each name reads the variable as it is by then. */
  function all(m: Module): object {
    if (m.all) return m.all
    m.all = Object.create(null, { [Symbol.toStringTag]: { value: 'Module' } }) as object
    for (const name of [...new Set(exported(m))].sort()) {
      const to = resolve(m, name)
      if (to) Object.defineProperty(m.all, name, { enumerable: true, get: () => to.name === '*' ? all(to.of) : to.of.now[to.name] })
    }
    return Object.preventExtensions(m.all)
  }
  /** Joins it and all it needs before any of them runs. What stops one entry of the page is looked at anew for the next. [Link] */
  async function link(entry: Module) {
    const found = new Set<Module>()
    const visit = (m: Module) => {
      if (m.steps || found.has(m)) return
      found.add(m)
      m.deps = m.needs.map((key) => find(key, m.means))
      m.deps.forEach(visit)
    }
    visit(entry)
    for (const { takes, on, means } of found) for (const [from, name] of [...takes, ...on.map(([, from, name]) => [from, name] as const)]) {
      const got = name === '*' || resolve(find(from, means), name)
      if (!got) throw new SyntaxError(`The requested module '${nameOf(from)}' ${got === null ? 'contains conflicting star exports for name' : 'does not provide an export named'} '${name}'`)
    }
    await Promise.all([...found].map((m) => {
      m.steps = m.run.call(undefined, {
        give: (now, unnamed) => {
          m.now = now as Module['now']
          if (unnamed) Object.defineProperty(unnamed, 'name', { value: 'default' })
        },
        arguments: args, typeofArguments,
        from: (key) => all(find(key, m.means)),
        meta: { url: m.url },
        import: async (name, how) => {
          await null
          return enter(find(`${how?.with?.type === 'json' ? 'json' : 'js'} ${name}`, m.means))
        }
      })
      return m.steps.next()
    }))
  }

  let orders = 0
  /** From where it stands since `link`. */
  const execute = (m: Module) => m.steps!.next()
  /** [InnerModuleEvaluation] */
  function evaluate(m: Module, stack: Module[], index: number): number {
    if (m.state === 'over' && m.wrong) throw m.wrong.why
    if (m.state) return index
    m.state = 'on'
    m.index = m.low = index++
    stack.push(m)
    for (let from of m.deps) {
      index = evaluate(from, stack, index)
      if (from.state === 'on') m.low = Math.min(m.low, from.low)
      else {
        from = from.root
        if (from.wrong) throw from.wrong.why
      }
      if (from.order) {
        m.pending++
        from.parents.push(m)
      }
    }
    if (m.pending || m.waits) {
      m.order = ++orders
      if (!m.pending) begin(m)
    } else execute(m)
    if (m.low === m.index) for (const x of stack.splice(stack.indexOf(m))) Object.assign(x, { state: 'over', root: m })
    return index
  }
  /** [ExecuteAsyncModule] */
  const begin = (m: Module) => void (execute(m) as Promise<unknown>).then(() => fulfilled(m), (why: unknown) => rejected(m, why))
  /** [AsyncModuleExecutionFulfilled] */
  function fulfilled(m: Module) {
    if (m.wrong) return
    m.order = 0
    m.top?.resolve()
    const ready: Module[] = []
    const gather = (m: Module) => {
      for (const x of m.parents) if (!ready.includes(x) && !x.root.wrong && !--x.pending) {
        ready.push(x)
        if (!x.waits) gather(x)
      }
    }
    gather(m)
    for (const x of ready.sort((a, b) => a.order! - b.order!)) {
      if (x.wrong) continue
      if (x.waits) {
        begin(x)
        continue
      }
      try {
        execute(x)
        x.order = 0
        x.top?.resolve()
      } catch (why) {
        rejected(x, why)
      }
    }
  }
  /** [AsyncModuleExecutionRejected] */
  function rejected(m: Module, why: unknown) {
    if (m.wrong) return
    m.wrong = { why }
    m.order = 0
    for (const x of m.parents) rejected(x, why)
    m.top?.reject(why)
  }
  /** Runs it once, however often it is asked for. [Evaluate] */
  async function enter(entry: Module) {
    await link(entry)
    const m = entry.state === 'over' ? entry.root : entry
    if (!m.top) {
      let resolve = () => {}, reject = (_: unknown) => {}
      const promise = new Promise<void>((ok, no) => { [resolve, reject] = [ok, no] })
      const top = m.top = { promise, resolve, reject }
      const stack: Module[] = []
      try {
        evaluate(m, stack, 0)
        if (!m.order) top.resolve()
      } catch (why) {
        for (const x of stack) Object.assign(x, { state: 'over', wrong: { why } })
        top.reject(why)
      }
    }
    await m.top.promise
    return all(entry)
  }
  return {
    register(id: string, says: Placed, run: Module['run']) {
      const m = modules[id] = { ...says, run, now: {}, deps: [], index: 0, low: 0, pending: 0, parents: [] } as unknown as Module
      m.root = m
    },
    /** `name`: what the list calls it. */
    start: (id: string, name: string) => void (async () => enter(find(id)))().catch((why: unknown) => {
      if (!absent.has(why as object)) parent.postMessage({ stopped: name, why: `${why}` }, '*')
      reportError(why)
    })
  }
}
