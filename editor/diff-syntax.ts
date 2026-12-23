import type { editor } from '../vendor/monaco/monaco.js'

type State = { clone(): State; equals(other: State): boolean }
type Support = {
  getInitialState(): State
  tokenizeEncoded(text: string, hasEOL: boolean, state: State): { tokens: Uint32Array; endState: State }
  getLoadStatus?(): { loaded: true } | { loaded: false; promise: Promise<void> }
}
type Grammar = {
  _tokenizer: { tokenizationSupport: Support; initialState: State; guessStartState(line: number): State } | null
  refreshAllVisibleLineTokens(): void
}
type DiffModel = editor.ITextModel & { isDisposed(): boolean; tokenization: Tokenization }
type Tokenization = { tokens: { get(): Grammar }; resetTokenization(): void }

class DiffState implements State {
  constructor(readonly line: number, readonly inner: State) {}
  clone() { return new DiffState(this.line, this.inner.clone()) }
  equals(other: State) { return other instanceof DiffState && other.line === this.line && this.inner.equals(other.inner) }
}

const configure = new WeakMap<editor.ITextModel, (nos: Nos, key: string, read: Read) => void>()
type Nos = (number | undefined)[]
type Read = () => Promise<string | undefined>

export function diffSyntax(textModel: editor.ITextModel, nos: Nos, key: string, read: Read) {
  const model = textModel as DiffModel
  if (!configure.has(model)) {
    const { tokenization } = model
    const grammar = tokenization.tokens.get()
    const refresh = grammar.refreshAllVisibleLineTokens
    if (!refresh) return
    let current: { nos: Nos; key: string } | undefined
    let starts: number[] = []
    let source: string | undefined
    let seeds = new Map<number, State>()
    let actual: Support | undefined
    let scan = 0

    function seed(support: Support, text: string, input: Nos) {
      const run = ++scan
      // shortcut: replay at most 512 Ki UTF-16 code units or 20,000 lines per side; later hunks start fresh.
      const lines = text.slice(0, 512 * 1024).split(/\r\n|\r|\n/, 20_001)
      if (lines.length === 20_001 || text.length > 512 * 1024) lines.pop()
      const targets = new Map<number, number[]>()
      let last = 0
      for (let i = 0; i < input.length; ) {
        const no = input[i]
        if (no === undefined) { i++; continue }
        const start = i
        let matches = true
        do {
          matches &&= lines[input[i]! - 1] === model.getLineContent(i + 1)
          i++
        } while (i < input.length && starts[i] === start)
        if (matches && no > 1) {
          const at = targets.get(no) ?? []
          at.push(start)
          targets.set(no, at)
          last = Math.max(last, no)
        }
      }
      if (!last) return
      const found = new Map<number, State>()
      let state = support.getInitialState()
      let line = 1
      const step = (idle: IdleDeadline) => {
        if (scan !== run || model.isDisposed()) return
        const stop = Math.min(line + 1000, last)
        const until = performance.now() + 4
        do {
          for (const row of targets.get(line) ?? []) found.set(row, state)
          try {
            state = support.tokenizeEncoded(lines[line - 1]!, true, state.clone()).endState
          } catch {
            return // Monaco's live tokenizer handles failures on the visible lines.
          }
          line++
        } while (line < stop && performance.now() < until && (idle.didTimeout || idle.timeRemaining() > 1))
        if (line < last) {
          requestIdleCallback(step, { timeout: 100 })
          return
        }
        for (const row of targets.get(last) ?? []) found.set(row, state)
        const load = support.getLoadStatus?.()
        if (load && !load.loaded) {
          void load.promise.then(() => { if (scan === run && !model.isDisposed()) seed(support, text, input) }, () => {})
          return
        }
        seeds = found
        tokenization.resetTokenization()
      }
      requestIdleCallback(step, { timeout: 100 })
    }

    // The bundled Monaco exposes providers per language only. Wrap the model's own grammar
    // tokenizer after each reset (lazy language load, theme change, and model content flush).
    grammar.refreshAllVisibleLineTokens = () => {
      const tokenizer = grammar._tokenizer
      if (tokenizer && !(tokenizer.initialState instanceof DiffState)) {
        const support = tokenizer.tokenizationSupport
        if (actual !== support) {
          actual = support
          seeds.clear()
          if (source !== undefined && current) seed(support, source, current.nos)
        }
        const initial = () => support.getInitialState()
        const tokenize = (text: string, eol: boolean, { line, inner }: DiffState) => {
          if (current?.nos[line] === undefined) return { tokens: new Uint32Array(), endState: new DiffState(line + 1, inner) }
          const state = starts[line] === line ? seeds.get(line)?.clone() ?? initial() : inner
          const out = support.tokenizeEncoded(text, eol, state)
          return { tokens: out.tokens, endState: new DiffState(line + 1, out.endState) }
        }
        tokenizer.initialState = new DiffState(0, initial())
        tokenizer.tokenizationSupport = { getInitialState: () => new DiffState(0, initial()), tokenizeEncoded: (text, eol, state) => tokenize(text, eol, state as DiffState) }
        // Monaco guesses when a viewport jumps ahead of background tokenization.
        tokenizer.guessStartState = (line) => {
          const row = line - 1
          const first = Math.max(starts[row] ?? row, row - 128)
          let state = new DiffState(first, initial())
          for (let i = first; i < row; i++) state = tokenize(model.getLineContent(i + 1), true, state).endState
          return state
        }
      }
      refresh.call(grammar)
    }

    configure.set(model, (lineNos, sourceKey, load) => {
      if (current?.nos === lineNos && current.key === sourceKey) return
      const input = current = { nos: lineNos, key: sourceKey }
      source = undefined
      seeds.clear()
      scan++
      let start = 0
      starts = lineNos.map((no, i) => {
        if (no === undefined || no - 1 !== lineNos[i - 1]) start = i
        return start
      })
      tokenization.resetTokenization()
      if (!lineNos.some((no, i) => starts[i] === i && no !== undefined && no > 1 && no <= 20_000)) return
      requestAnimationFrame(() => setTimeout(() => {
        if (model.isDisposed() || current !== input) return
        void load().then((text) => {
          if (text === undefined || model.isDisposed() || current !== input) return
          source = text
          if (actual) seed(actual, text, lineNos)
        })
      }))
    })
  }
  configure.get(model)?.(nos, key, read)
}
