// The ES modules of an HTML page under review. A frame in Orca may run no script but what is in its page, not even by an import map of `data:`
// addresses. So each module becomes a script in the page: TypeScript writes it as a function that names what it imports and exports
// (`System.register`), and `runtime` gives those to each other in the order and with the live values the language asks for.

/** `names`: the fixed names it imports. `running`: it imports one that is made while it runs. No `code`: it is no module, by its syntax. */
export type Compiled = { code?: string; names: string[]; running?: true }

/** The thread TypeScript runs in, given to it as text. */
function serve(ts: any) {
  const write = ({ at, text, jsx }: { at: string; text: string; jsx: boolean }) => {
    const names = new Set<string>()
    let running = false
    const look = (context: any) => (file: any) => {
      const visit = (node: any): any => {
        const from = node.moduleSpecifier ?? (node.kind === ts.SyntaxKind.CallExpression && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : undefined)
        if (from && ts.isStringLiteralLike(from)) names.add(from.text)
        else if (from) running = true
        ts.forEachChild(node, visit)
      }
      visit(file)
      return file
    }
    const { outputText, diagnostics } = ts.transpileModule(text, {
      fileName: jsx ? 'm.jsx' : 'm.js', moduleName: at, reportDiagnostics: true, transformers: { before: [look] },
      compilerOptions: { module: ts.ModuleKind.System, target: ts.ScriptTarget.ESNext, allowJs: true, verbatimModuleSyntax: true, jsx: ts.JsxEmit.React }
    })
    const wrong = diagnostics.some((x: any) => x.file && x.category === ts.DiagnosticCategory.Error)
    postMessage({ ...(wrong ? {} : { code: outputText }), names: [...names], ...(running ? { running } : {}) } satisfies Compiled)
  }
  onmessage = (e) => write(e.data)
  write({ at: '', text: '', jsx: false }) // ready
}

/** Turns modules into scripts, off this thread. It starts with the first module and ends when none came for a while, or with `signal`. */
export function compiler(signal: AbortSignal) {
  const done = new Map<string, { text: string; made: Promise<Compiled> }>()
  let worker: Promise<Worker> | undefined, last: Promise<unknown> = Promise.resolve(), timer = 0
  const end = () => {
    void worker?.then((x) => x.terminate(), () => {})
    worker = undefined
  }
  signal.addEventListener('abort', end)
  const next = (on: Worker) => new Promise<Compiled>((ok, no) => {
    on.onmessage = (e) => ok(e.data as Compiled)
    on.onerror = (e) => no(new Error(e.message))
  })
  async function start() {
    const typescript = await (await fetch(new URL('../vendor/typescript/typescript.cjs', import.meta.url))).text()
    // As Node would load it, with none of Node's own parts. `__name`: what a compiler may put around a function in `serve`.
    const url = URL.createObjectURL(new Blob([`const module = { exports: {} }, require = () => ({}), __filename = '', __name = (f) => f\n`, typescript, `\n;(${serve})(module.exports)`], { type: 'text/javascript' }))
    try {
      const on = new Worker(url)
      await next(on)
      return on
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  /** `stop`: the page that asks is not waited for any more. Its module may be one that takes for ever, so the thread ends with it. */
  return (at: string, text: string, jsx: boolean, stop: AbortSignal): Promise<Compiled> => {
    const was = done.get(at)
    if (was?.text === text) return was.made
    const made = last.then(async () => {
      stop.throwIfAborted()
      clearTimeout(timer)
      const on = await (worker ??= start())
      const answer = next(on)
      on.postMessage({ at, text, jsx })
      return Promise.race([answer, new Promise<never>((_, no) => stop.addEventListener('abort', () => no(stop.reason)))])
    })
    last = made.catch(end).then(() => { timer = window.setTimeout(end, 10_000) })
    done.set(at, { text, made })
    made.catch(() => done.delete(at))
    return made
  }
}

/** What the modules of a page run by, given to it as text. `table`: of each module, by its address, what each name it imports means. */
export function runtime(table: Record<string, Record<string, string>>) {
  type Values = Record<string, unknown>
  type Module = { at: string; names: string[]; declare: (give: (name: string | Values, value?: unknown) => unknown, context: object) => { setters: ((from: Values) => void)[]; execute: () => unknown }; values: Values; told: ((from: Values) => void)[]; needs: Module[]; execute?: () => unknown; wrong?: { why: unknown }; done?: Promise<void> }
  const modules: Record<string, Module> = Object.create(null)
  const find = (at: string, name: string) => {
    const module = modules[table[at]?.[name] ?? name]
    if (!module) throw new TypeError(`Failed to load the module "${name}"`)
    return module
  }
  /** Joins what it imports, and has its functions, before any of them runs: so modules can import each other. */
  function link(m: Module) {
    if (m.wrong) throw m.wrong.why
    if (m.execute) return
    const { setters, execute } = m.declare((name, value) => {
      if (typeof name === 'string') m.values[name] = value
      else Object.assign(m.values, name)
      for (const tell of m.told) tell(m.values)
      return value
    }, { id: m.at, meta: { url: m.at.split('#')[0] }, import: async (name: unknown) => start(find(m.at, `${name}`)) })
    m.execute = execute
    try {
      m.needs = m.names.map((name) => find(m.at, name))
      m.needs.forEach((from, i) => {
        link(from)
        from.told.push(setters[i]!)
        setters[i]!(from.values)
      })
    } catch (why) {
      m.wrong = { why }
      throw why
    }
  }
  // shortcut: two modules that import each other, are both scripts of the page and need one that waits at its top wait for ever. Follow the language's
  // own order (cycle roots) if a page needs it.
  const run = (m: Module, within: Module[]): Promise<void> => m.done ??= (async () => {
    for (const from of m.needs) if (!within.includes(from) && from !== m) await run(from, [...within, m])
    await m.execute!.call(undefined)
  })()
  async function start(m: Module) {
    link(m)
    await run(m, [])
    return m.values
  }
  return {
    register: (at: string, names: string[], declare: Module['declare']) => void (modules[at] = { at, names, declare, values: Object.create(null, { [Symbol.toStringTag]: { value: 'Module' } }), told: [], needs: [] }),
    start: (at: string) => void Promise.resolve().then(() => start(find(at, at))).catch(reportError)
  }
}
