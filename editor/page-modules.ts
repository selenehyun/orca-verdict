// The ES modules of an HTML page under review. A frame in Orca may run no script but what is in its page, not even by an import map of `data:`
// addresses. So each module becomes a script in the page: TypeScript writes it as a function that is given what it imports (`System.register`), and
// `runtime` links and runs those as the language says (ECMA-262, 16.2.1.6): what is not exported stops the module, and what waits holds up no other.

/** What a module says of itself. `takes`: what it imports by name, `[from, export]`. `own`: what it exports; true: no one may read it before it is set.
 *  `on`: what it hands on, `[export, from, its name there]`, `*` for all of it as one. `stars`: from where it hands on everything. */
type Says = { takes: [string, string][]; own: [string, boolean][]; on: [string, string, string][]; stars: string[] }
/** `names`: the fixed names it imports; `json`: those it says are JSON. `running`: it imports one that is made while it runs. No `code`: its syntax is wrong. */
export type Compiled = Says & { code?: string; names: string[]; json: string[]; running?: true }
/** Of each module by its address: what it says, and which module each name it imports means. */
export type Table = Record<string, Says & { means: Record<string, string> }>

/** The thread TypeScript runs in, given to it as text. */
function serve(ts: any) {
  onmessage = ({ data: { at, text } }: MessageEvent<{ at: string; text: string }>) => {
    const names = new Set<string>(), json = new Set<string>()
    const said: Compiled = { names: [], json: [], takes: [], own: [], on: [], stars: [] }
    const look = ({ factory }: any) => (file: any) => {
      let waits = false
      const visit = (node: any, top: boolean) => {
        const called = node.kind === ts.SyntaxKind.CallExpression && node.expression.kind === ts.SyntaxKind.ImportKeyword
        const from = node.moduleSpecifier ?? (called ? node.arguments[0] : undefined)
        if (from && ts.isStringLiteralLike(from)) {
          names.add(from.text)
          if (/\btype['"]?\s*:\s*(['"])json\1/.test((called ? node.arguments[1] : node.attributes)?.getText(file) ?? '')) json.add(from.text)
        } else if (from) said.running = true
        if (top && (node.awaitModifier || (node.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.AwaitUsing)) waits = true
        ts.forEachChild(node, (x: any) => visit(x, top && !ts.isFunctionLike(x)))
      }
      visit(file, true)
      /** Its names for what others export. */
      const imported = new Map<string, [string, string]>()
      const late = new Set<string>()
      const bound = (name: any): string[] => ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((x: any) => x.name ? bound(x.name) : [])
      const declared = (x: any): string[] => x.declarationList.declarations.flatMap((y: any) => bound(y.name))
      for (const x of file.statements) {
        if (ts.isImportDeclaration(x)) {
          const from = x.moduleSpecifier.text, { name, namedBindings: more } = x.importClause ?? {}
          if (name) imported.set(name.text, [from, 'default'])
          if (more?.elements) for (const y of more.elements) imported.set(y.name.text, [from, (y.propertyName ?? y.name).text])
          else if (more) imported.set(more.name.text, [from, '*'])
        } else if (ts.isClassDeclaration(x) && x.name) late.add(x.name.text)
        else if (ts.isVariableStatement(x) && x.declarationList.flags & ts.NodeFlags.BlockScoped) for (const name of declared(x)) late.add(name)
      }
      said.takes = [...imported.values()].filter(([, what]) => what !== '*')
      const reads: any[] = []
      const own = (name: string, local = name) => {
        said.own.push([name, late.has(local)])
        reads.push(factory.createGetAccessorDeclaration(undefined, factory.createStringLiteral(name), [], undefined, factory.createBlock([factory.createReturnStatement(factory.createIdentifier(local))])))
      }
      // What is only handed on is linked by `runtime`: TypeScript would copy its value, once.
      const statements = file.statements.map((x: any) => {
        if (ts.isExportAssignment(x)) said.own.push(['default', true])
        else if (ts.isExportDeclaration(x)) {
          const from = x.moduleSpecifier?.text, all = x.exportClause
          if (!all) said.stars.push(from)
          else if (!all.elements) said.on.push([all.name.text, from, '*'])
          const left = (all?.elements ?? []).filter((y: any) => {
            const local = (y.propertyName ?? y.name).text, to = from === undefined ? imported.get(local) : [from, local]
            if (to) said.on.push([y.name.text, to[0]!, to[1]!])
            else own(y.name.text, local)
            return !to
          })
          return from === undefined ? factory.updateExportDeclaration(x, x.modifiers, false, factory.updateNamedExports(all, left), undefined, undefined) : factory.createImportDeclaration(undefined, undefined, x.moduleSpecifier)
        } else if (x.modifiers?.some((y: any) => y.kind === ts.SyntaxKind.DefaultKeyword)) x.name ? own('default', x.name.text) : said.own.push(['default', ts.isClassDeclaration(x)])
        else if (x.modifiers?.some((y: any) => y.kind === ts.SyntaxKind.ExportKeyword)) for (const name of x.declarationList ? declared(x) : [x.name.text]) own(name)
        return x
      })
      // TypeScript does not see that a module with `for await` or `await using` at its top waits.
      if (waits) statements.push(factory.createIfStatement(factory.createFalse(), factory.createExpressionStatement(factory.createAwaitExpression(factory.createNull()))))
      // Nor every way an export gets a new value. This function reads them as they are.
      statements.push(factory.createFunctionDeclaration([factory.createModifier(ts.SyntaxKind.ExportKeyword)], undefined, '__verdict', undefined, [], undefined, factory.createBlock([factory.createReturnStatement(factory.createObjectLiteralExpression(reads))])))
      return factory.updateSourceFile(file, statements)
    }
    const { outputText, diagnostics } = ts.transpileModule(text, {
      fileName: 'a name no import has.js', moduleName: at, reportDiagnostics: true, transformers: { before: [look] },
      compilerOptions: { module: ts.ModuleKind.System, target: ts.ScriptTarget.ESNext, allowJs: true, verbatimModuleSyntax: true, moduleDetection: ts.ModuleDetectionKind.Force }
    })
    const wrong = diagnostics.some((x: any) => x.file && x.category === ts.DiagnosticCategory.Error)
    postMessage({ ...said, ...(wrong ? {} : { code: outputText }), names: [...names], json: [...json] } satisfies Compiled)
  }
  postMessage('ready')
}

/** Turns modules into scripts, off this thread. It starts with the first module and ends when none came for a while, or with `signal`. */
export function compiler(signal: AbortSignal) {
  const done = new Map<string, { text: string; made: Promise<Compiled> }>()
  let worker: Worker | undefined, last: Promise<unknown> = Promise.resolve(), timer = 0
  const end = () => {
    worker?.terminate()
    worker = undefined
  }
  signal.addEventListener('abort', end)
  const next = (on: Worker, stop: AbortSignal) => new Promise<unknown>((ok, no) => {
    if (stop.aborted) no(stop.reason)
    stop.addEventListener('abort', () => no(stop.reason))
    on.onmessage = (e) => ok(e.data)
    on.onerror = (e) => no(new Error(e.message))
  })
  async function start(stop: AbortSignal) {
    const typescript = await (await fetch(new URL('../vendor/typescript/typescript.cjs', import.meta.url), { signal: stop })).text()
    // As Node would load it, with none of Node's own parts. `__name`: what a compiler may put around a function in `serve`.
    const url = URL.createObjectURL(new Blob([`const module = { exports: {} }, require = () => ({}), __filename = '', __name = (f) => f\n`, typescript, `\n;(${serve})(module.exports)`], { type: 'text/javascript' }))
    try {
      worker = new Worker(url)
      await next(worker, stop)
      return worker
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  /** `stop`: the page that asks is not waited for any more. Its module may be one that takes for ever, so the thread ends with it. */
  return (at: string, text: string, stop: AbortSignal): Promise<Compiled> => {
    const was = done.get(at)
    if (was?.text === text) return was.made
    const made = last.then(async () => {
      stop.throwIfAborted()
      clearTimeout(timer)
      const on = worker ?? await start(stop)
      const answer = next(on, stop)
      on.postMessage({ at, text })
      return await answer as Compiled
    })
    last = made.catch(end).then(() => { timer = window.setTimeout(end, 10_000) })
    done.set(at, { text, made })
    made.catch(() => done.delete(at))
    return made
  }
}

/** What the modules of a page run by, given to it as text. The names in brackets are the language's own. */
export function runtime(table: Table) {
  type Module = {
    at: string; names: string[]; declare: (give: (name: string | object, value?: unknown) => unknown, context: object) => { setters: ((from: object) => void)[]; execute: () => unknown }
    /** What it gave its exports, and how they read now. */
    values: Map<string, unknown>; now?: object; all?: object; code?: ReturnType<Module['declare']>; needs: Module[]; linked?: true
    /** [[Status]]: `on`, evaluating; `over`, evaluating-async or evaluated. `order`: [[AsyncEvaluationOrder]], 0 when done. */
    state?: 'on' | 'over'; index: number; low: number; root: Module; order?: number; pending: number; parents: Module[]; wrong?: { why: unknown }; top?: { promise: Promise<void>; resolve: () => void; reject: (why: unknown) => void }
  }
  type Bound = { of: Module; name: string }
  const modules: Record<string, Module> = Object.create(null)
  /** Errors for a module that is not in the page: the list above it says why. */
  const absent = new WeakSet<object>()
  const find = (at: string, name: string) => {
    const module = modules[table[at]?.means[name] ?? name]
    if (module) return module
    const why = new TypeError(`Failed to load the module "${name}"`)
    absent.add(why)
    throw why
  }
  /** What the export `name` is in the end. Undefined: there is none; null: two are meant. [ResolveExport] */
  function resolve(of: Module, name: string, seen = new Set<string>()): Bound | null | undefined {
    if (seen.has(`${name} ${of.at}`)) return
    seen.add(`${name} ${of.at}`)
    const { own, on, stars } = table[of.at]!
    if (own.some(([x]) => x === name)) return { of, name }
    const one = on.find(([x]) => x === name)
    if (one) return one[2] === '*' ? { of: find(of.at, one[1]), name: '*' } : resolve(find(of.at, one[1]), one[2], seen)
    let got: Bound | undefined
    for (const from of name === 'default' ? [] : stars) {
      const also = resolve(find(of.at, from), name, seen)
      if (also === null || (also && got && (also.of !== got.of || also.name !== got.name))) return null
      got ??= also
    }
    return got
  }
  const exported = (m: Module, seen = new Set<Module>()): string[] => {
    if (seen.has(m)) return []
    seen.add(m)
    const { own, on, stars } = table[m.at]!
    return [...own.map(([x]) => x), ...on.map(([x]) => x), ...stars.flatMap((from) => exported(find(m.at, from), seen).filter((x) => x !== 'default'))]
  }
  /** Its namespace: each name reads the value it has by then. */
  function all(m: Module): object {
    if (m.all) return m.all
    m.all = Object.create(null, { [Symbol.toStringTag]: { value: 'Module' } }) as object
    for (const name of [...new Set(exported(m))].sort()) {
      const to = resolve(m, name)
      if (!to) continue
      const unset = table[to.of.at]!.own.some(([x, late]) => late && x === to.name)
      Object.defineProperty(m.all, name, { enumerable: true, get: () => {
        if (to.name === '*') return all(to.of)
        if (unset && !to.of.values.has(to.name)) throw new ReferenceError(`Cannot access '${name}' before initialization`)
        const { now, values } = to.of
        return now && to.name in now ? now[to.name as never] : values.get(to.name)
      } })
    }
    return Object.preventExtensions(m.all)
  }
  /** Joins it and all it needs before any of them runs. What stops one entry of the page is looked at anew for the next. [Link] */
  function link(entry: Module) {
    const found = new Set<Module>()
    const visit = (m: Module) => {
      if (m.linked || found.has(m)) return
      found.add(m)
      m.needs = m.names.map((name) => find(m.at, name))
      m.needs.forEach(visit)
    }
    visit(entry)
    for (const { at } of found) for (const [from, name] of [...table[at]!.takes, ...table[at]!.on.map(([, from, name]) => [from, name] as const)]) {
      const got = name === '*' || resolve(find(at, from), name)
      if (!got) throw new SyntaxError(`The requested module '${from}' ${got === null ? 'contains conflicting star exports for name' : 'does not provide an export named'} '${name}'`)
    }
    for (const m of found) m.code = m.declare((name, value) => {
      for (const [x, y] of typeof name === 'string' ? [[name, value] as const] : Object.entries(name)) m.values.set(x, y)
      return value
    }, { id: m.at, meta: { url: m.at.split('#')[0] }, import: async (name: unknown) => {
      await null
      return enter(find(m.at, `${name}`))
    } })
    for (const m of found) {
      m.linked = true
      m.now = (m.values.get('__verdict') as (() => object) | undefined)?.()
      m.code!.setters.forEach((set, i) => set(all(m.needs[i]!)))
    }
  }

  let orders = 0
  const execute = (m: Module) => m.code!.execute.call(undefined)
  const waits = (m: Module) => (m.code!.execute as { [Symbol.toStringTag]?: string })[Symbol.toStringTag] === 'AsyncFunction'
  /** [InnerModuleEvaluation] */
  function evaluate(m: Module, stack: Module[], index: number): number {
    if (m.state === 'over' && m.wrong) throw m.wrong.why
    if (m.state) return index
    m.state = 'on'
    m.index = m.low = index++
    stack.push(m)
    for (let from of m.needs) {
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
    if (m.pending || waits(m)) {
      m.order = ++orders
      if (!m.pending) begin(m)
    } else execute(m)
    if (m.low === m.index) for (const x of stack.splice(stack.indexOf(m))) Object.assign(x, { state: 'over', root: m })
    return index
  }
  /** [ExecuteAsyncModule] */
  const begin = (m: Module) => void (execute(m) as Promise<void>).then(() => fulfilled(m), (why: unknown) => rejected(m, why))
  /** [AsyncModuleExecutionFulfilled] */
  function fulfilled(m: Module) {
    if (m.wrong) return
    m.order = 0
    m.top?.resolve()
    const ready: Module[] = []
    const gather = (m: Module) => {
      for (const x of m.parents) if (!ready.includes(x) && !x.root.wrong && !--x.pending) {
        ready.push(x)
        if (!waits(x)) gather(x)
      }
    }
    gather(m)
    for (const x of ready.sort((a, b) => a.order! - b.order!)) {
      if (x.wrong) continue
      if (waits(x)) {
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
    link(entry)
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
    System: { register(at: string, names: string[], declare: Module['declare']) {
      const m = modules[at] = { at, names, declare, values: new Map(), needs: [], index: 0, low: 0, pending: 0, parents: [] } as unknown as Module
      m.root = m
    } },
    /** What TypeScript writes for `{ a, ...rest }`. */
    __rest: (from: object, without: PropertyKey[]) => Object.fromEntries(Reflect.ownKeys(from).filter((x) => !without.includes(x) && Object.prototype.propertyIsEnumerable.call(from, x)).map((x) => [x, from[x as never]])),
    /** `name`: what the list calls it. */
    start: (at: string, name: string) => void (async () => enter(find(at, at)))().catch((why: unknown) => {
      if (!absent.has(why as object)) parent.postMessage({ stopped: name, why: `${why}` }, '*')
      reportError(why)
    })
  }
}
