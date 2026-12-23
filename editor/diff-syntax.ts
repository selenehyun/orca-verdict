import type { editor } from '../vendor/monaco/monaco.js'

type State = { clone(): State; equals(other: State): boolean }
type Support = {
  getInitialState(): State
  tokenizeEncoded(text: string, hasEOL: boolean, state: State): { tokens: Uint32Array; endState: State }
  getLoadStatus?(): { loaded: true } | { loaded: false; promise: Promise<void> }
}
type TokenChange = { semanticTokensApplied: boolean; ranges: unknown[] }
type Grammar = {
  _tokenizer: { tokenizationSupport: Support; initialState: State; guessStartState(line: number): State } | null
  refreshAllVisibleLineTokens(): void
  todo_resetTokenization(): void
  _onDidChangeTokens?: { fire(change: TokenChange): void }
  setTokens(tokens: unknown): { changes: unknown[] }
}
type DiffModel = editor.ITextModel & {
  onWillDispose(listener: () => void): void
  isDisposed(): boolean
  tokenization: { tokens: { get(): Grammar }; resetTokenization(): void; hasAccurateTokensForLine?(line: number): boolean }
}
type Nos = (number | undefined)[]
type Source = { host: HTMLElement; key: string; read(): Promise<string | undefined> }

type Job = () => Promise<void>
const pending = new Map<HTMLElement, Set<Job>>()
const visible = new Set<HTMLElement>()
const reading = new Set<Job>()
const observer = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const host = target as HTMLElement
    if (isIntersecting && pending.has(host)) visible.add(host)
    else visible.delete(host)
  }
  drain()
})

function drain() {
  for (const host of visible) {
    const box = host.getBoundingClientRect()
    const clip = host.closest('.diff')?.getBoundingClientRect()
    if (!host.isConnected || !box.height || box.bottom <= Math.max(0, clip?.top ?? 0) ||
      box.top >= Math.min(innerHeight, clip?.bottom ?? innerHeight)) continue
    for (const job of pending.get(host)!) {
      if (reading.size === 3) return
      release(host, job)
      reading.add(job)
      void job().finally(() => release(host, job))
    }
  }
}

// An abandoned read keeps running for the shared cache, so it may finish beside three new ones.
function release(host: HTMLElement, job: Job) {
  const jobs = pending.get(host)
  if (jobs?.delete(job) && !jobs.size) {
    pending.delete(host)
    visible.delete(host)
    observer.unobserve(host)
  }
  if (reading.delete(job)) setTimeout(drain)
}

type Guard = <T>(call: () => T, fallback: T) => T
class DiffState implements State {
  constructor(readonly line: number, readonly inner: State, readonly guard: Guard) {}
  clone() { return this.guard(() => new DiffState(this.line, this.inner.clone(), this.guard), this) }
  equals(other: State) {
    return other instanceof DiffState && other.line === this.line && this.guard(() => this.inner.equals(other.inner), false)
  }
}

const MAX_LINES = 20_000
const configure = new WeakMap<editor.ITextModel, (nos: Nos, source?: Source) => void>()
const stateOK = (state: State) => typeof state?.clone === 'function' && typeof state.equals === 'function'
const noop = () => {}

export function diffSyntax(model: editor.ITextModel, nos: Nos, source?: Source) {
  if (!configure.has(model)) configure.set(model, install(model as DiffModel))
  configure.get(model)!(nos, source)
}

/** A unified view's deleted lines are copies of the old side's tokens, which Monaco draws again at most once. Draw them
 *  again when the last tokens are in: any zone change on the old side makes Monaco lay out its own zones again. */
export function repaintDeleted(ed: editor.IStandaloneDiffEditor, original: editor.ITextModel, isSplit: () => boolean) {
  const model = original as DiffModel
  try {
    const grammar = model.tokenization.tokens.get()
    const setTokens = grammar.setTokens
    if (typeof setTokens !== 'function') return
    let stale = false
    // Not onDidChangeTokens: it says nothing when the last lines already had the right tokens from Monaco's first guess.
    grammar.setTokens = (tokens) => {
      const result = setTokens.call(grammar, tokens)
      stale ||= result.changes.length > 0
      if (stale) queueMicrotask(() => {
        if (!stale || model.isDisposed() || !model.tokenization.hasAccurateTokensForLine?.(model.getLineCount())) return
        stale = false
        if (isSplit()) return
        ed.getOriginalEditor().changeViewZones((zones) => {
          zones.removeZone(zones.addZone({ afterLineNumber: 0, heightInPx: 0, domNode: document.createElement('div') }))
        })
      })
      return result
    }
  } catch {}
}

function install(model: DiffModel): (nos: Nos, source?: Source) => void {
  try {
    const t = model.tokenization
    if (typeof t?.tokens?.get !== 'function' || typeof t.resetTokenization !== 'function' ||
      typeof model.onWillDispose !== 'function') return noop
    const grammar = t.tokens.get()
    const refresh = grammar?.refreshAllVisibleLineTokens
    const reset = grammar?.todo_resetTokenization
    if (typeof refresh !== 'function' || typeof reset !== 'function' || !('_tokenizer' in grammar)) return noop

    let current: { nos: Nos; source?: Source } | undefined
    let starts: number[] = []
    let text: string | undefined
    let seeds = new Map<number, State>()
    let support: Support | undefined
    let scan = 0
    let undo = noop
    let cancel = noop
    let active = true
    const disable = () => {
      if (!active) return
      active = false
      cancel()
      grammar.refreshAllVisibleLineTokens = refresh
      try { undo() } catch {}
      // Leave an in-flight Monaco tokenization call before discarding its wrapped states.
      queueMicrotask(() => { if (current) try { reset.call(grammar) } catch {} })
    }
    const guard: Guard = (call, fallback) => {
      try { return call() } catch { disable(); return fallback }
    }

    function* checkpoints(actual: Support, raw: string, input: Nos) {
      // shortcut: replay at most 512 Ki UTF-16 code units or 20,000 lines per side; later hunks start fresh.
      const lines = raw.slice(0, 512 * 1024).split(/\r\n|\r|\n/, MAX_LINES + 1)
      if (lines.length > MAX_LINES || raw.length > 512 * 1024) lines.pop()
      const targets: [number, number][] = []
      for (let row = 0; row < input.length; ) {
        const no = input[row]
        const start = row++
        if (no === undefined || no <= 1 || no > lines.length) { yield; continue }
        let matches = lines[no - 1] === model.getLineContent(start + 1)
        while (starts[row] === start) {
          matches &&= lines[input[row]! - 1] === model.getLineContent(row + 1)
          row++
          yield
        }
        if (matches) targets.push([no, start])
        yield
      }
      const found = new Map<number, State>()
      let state = actual.getInitialState()
      let line = 1
      for (const [no, row] of targets.sort(([a], [b]) => a - b)) {
        while (line < no) {
          state = actual.tokenizeEncoded(lines[line++ - 1]!, true, state.clone()).endState
          yield
        }
        found.set(row, state)
      }
      return found
    }

    function seed(actual: Support, raw: string, input: Nos) {
      const run = ++scan
      const work = checkpoints(actual, raw, input)
      const step = (idle: IdleDeadline) => guard(() => {
        if (!active || scan !== run) return
        const until = performance.now() + 4
        for (let i = 0; i < 1000; i++) {
          const result = work.next()
          if (result.done) {
            const load = actual.getLoadStatus?.()
            if (load && !load.loaded) {
              void load.promise.then(() => {
                if (active && scan === run) seed(actual, raw, input)
              }, () => {
                if (active && scan === run) disable()
              })
            } else {
              const fresh = actual.getInitialState()
              if ([...result.value.values()].every((state) => state.equals(fresh))) return
              seeds = result.value
              // Use up Monaco's own single redraw of the deleted lines now: during the reset it would copy blank ones.
              grammar._onDidChangeTokens?.fire({ semanticTokensApplied: false, ranges: [] })
              t.resetTokenization()
            }
            return
          }
          if (performance.now() >= until || (!idle.didTimeout && idle.timeRemaining() <= 1)) break
        }
        requestIdleCallback(step, { timeout: 100 })
      }, undefined)
      requestIdleCallback(step, { timeout: 100 })
    }

    const usable = (tokenizer: Grammar['_tokenizer']) => {
      if (tokenizer === null) return true // A lazy language may not have loaded yet.
      const actual = tokenizer?.tokenizationSupport
      return typeof tokenizer?.guessStartState === 'function' && stateOK(tokenizer.initialState) &&
        typeof actual?.getInitialState === 'function' && typeof actual.tokenizeEncoded === 'function' &&
        (actual.getLoadStatus === undefined || typeof actual.getLoadStatus === 'function')
    }
    if (!usable(grammar._tokenizer)) return noop
    model.onWillDispose(() => { active = false; cancel(); current = undefined })
    // The bundled provider registry is per language. Hook the model's grammar after each reset.
    grammar.refreshAllVisibleLineTokens = () => {
      guard(() => {
        const tokenizer = grammar._tokenizer
        if (tokenizer === null || tokenizer?.initialState instanceof DiffState) return
        if (!usable(tokenizer)) { disable(); return }
        const actual = tokenizer.tokenizationSupport
        const original = { initialState: tokenizer.initialState, tokenizationSupport: actual, guessStartState: tokenizer.guessStartState }
        undo = () => Object.assign(tokenizer, original)
        const initial = actual.getInitialState()
        if (!stateOK(initial)) { disable(); return }
        const at = (row: number) => new DiffState(row, seeds.get(row) ?? initial, guard)
        tokenizer.initialState = at(0)
        tokenizer.guessStartState = (line) => at(line - 1)
        tokenizer.tokenizationSupport = {
          getInitialState: () => at(0),
          tokenizeEncoded: (code, eol, state) => {
            const { line, inner } = state as DiffState
            const empty = () => ({ tokens: new Uint32Array(), endState: at(line + 1) })
            return guard(() => {
              if (current?.nos[line] === undefined) return empty()
              const out = actual.tokenizeEncoded(code, eol, starts[line] === line ? at(line).inner.clone() : inner)
              if (!stateOK(out.endState) || !(out.tokens instanceof Uint32Array)) throw new Error('Invalid Monaco tokens')
              return { tokens: out.tokens, endState: new DiffState(line + 1, out.endState, guard) }
            }, undefined) ?? empty()
          }
        }
        if (support !== actual) {
          support = actual
          seeds.clear()
          if (text !== undefined && current) seed(actual, text, current.nos)
        }
      }, undefined)
      guard(() => refresh.call(grammar), undefined)
    }

    return (nos, source) => guard(() => {
      if (!active || (current?.nos === nos && current.source?.key === source?.key)) return
      const input = current = { nos, source }
      cancel()
      text = undefined
      seeds.clear()
      scan++
      let start = 0
      starts = nos.map((no, i) => {
        if (no === undefined || no - 1 !== nos[i - 1]) start = i
        return start
      })
      t.resetTokenization()
      if (!active || !source || !nos.some((no, i) => starts[i] === i && no !== undefined && no > 1 && no <= MAX_LINES)) return
      const job = async () => {
        try {
          const raw = await source.read()
          if (active && current === input && raw !== undefined) {
            text = raw
            if (support) seed(support, raw, nos)
          }
        } catch {}
      }
      const jobs = pending.get(source.host) ?? new Set<Job>()
      jobs.add(job)
      pending.set(source.host, jobs)
      cancel = () => release(source.host, job)
      observer.observe(source.host)
      // A new revision can queue work on a host that is already intersecting.
      setTimeout(drain)
    }, undefined)
  } catch {
    return noop
  }
}
