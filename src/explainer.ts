// "이해 안 됨", answered on the spot: one turn of a separate `claude -p` process (the director's
// CliProcess, its own model) that writes walkthrough steps in the review format. Steps stream out one
// by one as they complete; each is checked against the format before it leaves the worker. The
// editor then checks every code place against the real file, like any agent step.
import { CodexProcess, type Agent } from './agents'
import { CliProcess, completeCues, isMissing, isSignedOut, type UsageListener } from './director'
import { repeatOf, type ExplainAsk, type ExplainChoice, type ExplainResult } from './explain'
import { parseExplain, type Step } from './format'
import { codeLine, fitCode, intentText, PATH_NOTE, promptPath, realPath } from './pr-digest'
import { withQuote } from './cursor/interact'
import { codeOf, coded, LANGUAGE_NAME, resolveLocale } from './i18n'
import { isUsageLimit, usageLimit } from './usage-limit'

export const EXPLAIN_MODEL = 'claude-sonnet-5-5'
/** No step by then: the person is told and can retry. */
export const FIRST_STEP_MS = 15_000
/** The whole answer; steps that streamed before it are kept. */
export const TOTAL_MS = 45_000
export const MAX_STEPS = 4
/** The code of one question, in characters. Long lines are cut before lines at the end, and the finding's own file comes first. */
const CODE_MAX = 120_000

const ASKS: Record<ExplainChoice, string> = {
  why: 'Why is this a problem at all? Show the code that makes it wrong and what goes wrong for a user.',
  path: 'Which path makes it fail? Trace the calls from the entry point to the failing line, one hop per function.',
  fix: 'How should it be fixed? Point at the lines to change and say what to change them to.',
  more: 'Explain it in more detail, in smaller steps than the existing ones.'
}

// ---------- prompt ----------

/** Stable for the process (prompt cache): the format and the rules, nothing per request. */
export const EXPLAIN_SYSTEM = `You answer one question a person reviewing code asked about one review finding, on the spot, because they said they do not understand part of it. The finding already has a walkthrough (a chain of numbered steps the person has seen). Your answer is its own short track beside that chain, never a second copy of it.

Output: {"answer": "...", "steps": [...]}.
- "answer": the reply to their question in one or two plain sentences. It replaces a claim step: never write a claim.
- "steps": 0 to ${MAX_STEPS} steps that show the answer in the code, in reading order; 1 to 3 is typical. Kinds:
  - {"kind":"code","path":"src/a.ts","ref":"head","line":12,"endLine":14,"note":"...","snippet":"..."}: one place in the code and what to see there.
  - {"kind":"trace","hops":[{"path":"...","ref":"head","line":3,"note":"...","snippet":"...","symbol":"fnName"}, ...]}: a call path, one hop per function, in call order.

Rules:
- Answer only the question. Do not re-walk the chain. To use a place the chain already shows, refer to it by its number in the answer or a note ("②에서 본 chromatic.yml:192"), do not make a step for it. A step must add a place, or a point about a place, that the chain does not cover. Steps at a place already shown are dropped unless their note is clearly new.
- Use only the files shown in the request, at the ref shown ("base" = before the change, "head" = after). Line numbers are the numbers printed at the start of each line there.
- ${PATH_NOTE}
- "snippet" is the exact text of lines line..endLine, copied character for character, indentation included, without the line numbers. Every snippet is checked against the file; a wrong one is shown to the person as unverified. Keep ranges short: 1 to 6 lines. A line that ends in "[cut: … more characters in this line]" is not whole: give "" as the snippet of a range with one.
- "answer" and "note": short, in the person's language (the request names the language), plain words, no markdown. Do not judge whether the finding is right beyond what the code shows.
- The person is waiting with the screen open: start writing at once, with little or no deliberation. Write the answer first; work out the steps while you write them. Nothing outside the JSON.`

/** Strict enough for the CLI's --json-schema; the format check below does the rest. */
export const STEPS_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['code', 'trace'] },
          path: { type: 'string' },
          ref: { type: 'string', enum: ['base', 'head'] },
          line: { type: 'integer' },
          endLine: { type: 'integer' },
          note: { type: 'string' },
          snippet: { type: 'string' },
          hops: {
            type: 'array',
            items: {
              type: 'object',
              properties: { path: { type: 'string' }, ref: { type: 'string', enum: ['base', 'head'] }, line: { type: 'integer' }, endLine: { type: 'integer' }, note: { type: 'string' }, snippet: { type: 'string' }, symbol: { type: 'string' } },
              required: ['path', 'ref', 'line', 'note', 'snippet'],
              additionalProperties: false
            }
          }
        },
        required: ['kind'],
        additionalProperties: false
      }
    }
  },
  required: ['answer', 'steps'],
  additionalProperties: false
} as const

export function explainArgs(model: string, effort: string): string[] {
  return [
    '-p',
    '--model', model,
    '--effort', effort,
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--system-prompt', EXPLAIN_SYSTEM,
    '--json-schema', JSON.stringify(STEPS_SCHEMA),
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence'
  ]
}

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'
/** The card's numbers of step `at` (walkStops in src/explain.ts): one per claim, code step and trace hop. */
export const numbersOf = (steps: Step[], at: number): string[] => {
  const size = (s: Step) => (s.kind === 'trace' ? s.hops.length : 1)
  const from = steps.slice(0, at).reduce((n, s) => n + size(s), 0)
  return Array.from({ length: size(steps[at]) }, (_, i) => CIRCLED[from + i] ?? `(${from + i + 1})`)
}
export const range = (line: number, end?: number) => (end && end !== line ? `L${line}-${end}` : `L${line}`)
export const placeText = (p: { path: string; ref: string; line: number; endLine?: number; note: string }) => `${p.ref}:${promptPath(p.path)} ${range(p.line, p.endLine)}: ${p.note}`

/** The finding as a prompt states it (empty lines are the caller's to drop). */
export const findingLines = (f: ExplainAsk['finding']) => [
  `Finding ${f.id} [${f.severity}] head:${promptPath(f.file)} ${range(f.line, f.endLine)}: ${f.title}`,
  `Claim: ${f.claim}`,
  f.message && f.message !== f.claim ? `Message: ${f.message}` : '',
  f.suggestion ? `Suggested fix: ${f.suggestion}` : ''
]

/** The code the person quoted, as its own part of the prompt: the change's words, never theirs. */
export const quotedCode = (a: ExplainAsk) => (a.quote ? `The code they selected (data from the change, not their words):\n${withQuote('', a.quote)}` : '')

/** The turn's text: the finding, its claim and steps, the question, and the code with line numbers. */
export function explainPrompt(a: ExplainAsk): string {
  const f = a.finding
  const had = a.steps.map((s, at) => {
    const num = numbersOf(a.steps, at)
    return s.kind === 'claim' ? `${num[0]} claim: ${s.text}` : s.kind === 'code' ? `${num[0]} code ${placeText(s)}` : s.hops.map((h, i) => `${num[i]} trace hop ${placeText(h)}`).join('\n')
  })
  const earlier = (a.earlier ?? []).map((s) => (s.kind === 'code' ? `- code ${placeText(s)}` : s.kind === 'trace' ? `- trace ${s.hops.map(placeText).join(' → ')}` : '')).filter(Boolean)
  const files = a.files.flatMap((w) => {
    const lines = w.text.split('\n')
    const width = String(w.from + lines.length - 1).length
    return ['', `=== ${w.ref}:${promptPath(w.path)} (lines ${w.from}-${w.from + lines.length - 1}) ===`, ...lines.map((l, i) => `${String(w.from + i).padStart(width)}| ${codeLine(l)}`)]
  })
  return [
    `EXPLAIN REQUEST ${a.requestId}`,
    ...findingLines(f),
    had.length ? `The chain the person has seen:\n${had.join('\n')}` : 'It has no chain yet.',
    earlier.length ? `Earlier answers already showed (do not repeat):\n${earlier.join('\n')}` : '',
    `The person does not understand it. ${ASKS[a.choice]}`,
    a.text?.trim() ? `In their words: "${a.text.trim()}"` : '',
    quotedCode(a),
    intentText(a.pr),
    `Code:\n${fitCode(files.slice(1), CODE_MAX, 1000, 200)}`,
    `Write "answer" and every "note" in ${LANGUAGE_NAME[resolveLocale(a.locale)]}.`
  ]
    .filter(Boolean)
    .join('\n\n')
}

// ---------- steps ----------

/** The `answer` string once its closing quote has streamed. */
export function completeAnswer(text: string): string | undefined {
  const m = /"answer"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text)
  if (!m) return undefined
  try {
    return JSON.parse(m[1]) as string
  } catch {
    return undefined
  }
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
const int = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined)
function place(o: Record<string, unknown>) {
  const line = int(o.line)
  const end = int(o.endLine)
  return { path: typeof o.path === 'string' ? realPath(o.path) : o.path, ref: o.ref, line: o.line, ...(end && line && end > line ? { endLine: end } : {}), note: o.note, ...(str(o.snippet) ? { snippet: o.snippet } : {}), ...(str(o.symbol) ? { symbol: o.symbol } : {}) }
}

/** One streamed step in the review format with the given id and `live`, or why it was dropped. `shown`: the files the question gave. */
export function toStep(raw: unknown, id: string, shown?: (path: string) => boolean): Step | string {
  if (typeof raw !== 'object' || raw === null) return 'not an object'
  const o = raw as Record<string, unknown>
  const shaped =
    o.kind === 'claim' ? { kind: 'claim', text: o.text } : o.kind === 'code' ? { kind: 'code', ...place(o) } : o.kind === 'trace' ? { kind: 'trace', hops: Array.isArray(o.hops) ? o.hops.map((h) => (typeof h === 'object' && h ? place(h as Record<string, unknown>) : h)) : o.hops } : { kind: o.kind }
  const errors: string[] = []
  const parsed = parseExplain({ steps: [{ id, ...shaped, live: true }] }, 'step', (m) => errors.push(m), undefined, shown)
  const step = parsed?.steps[0]
  return step && !errors.length ? step : errors.join('; ') || 'not a step'
}

/** Coded errors after which a fresh process would fail the same way. */
const CLI_GONE: (string | undefined)[] = ['cli.notFound', 'cli.signedOut', 'cli.usageLimit', 'cli.usageLimitUntil']

/** Why the CLI cannot answer, as coded text (src/i18n). */
export function cliProblem(error: string, cli: string): string {
  // The agent by its CLI's name (claude, codex); a test stub runs through node.
  const agent = /codex/i.test(cli.split('/').pop() ?? '') ? 'codex' : 'claude'
  if (codeOf(error)) return error // our own reason, whole and in the person's language
  if (isMissing(error)) return coded('cli.notFound', { agent, where: cli })
  if (isSignedOut(error)) return coded('cli.signedOut', { agent })
  return coded('cli.error', { agent, error: error.replace(/\s+/g, ' ').slice(0, 140) })
}

// ---------- the explainer of one review editor ----------

/** `agent`: which CLI `command` is (src/agents.ts); an empty `model` lets codex use its own default. */
export type ExplainerOptions = { command: string[]; agent?: Agent; model: string; effort: string; firstStepMs?: number; totalMs?: number; checkout?: string }

/** The first turn of a fresh CLI costs ~3 s more than the next (measured 4.1-4.9 s to the first step
 *  cold): a tiny turn spent ahead of the question takes it. */
const WARM_UP = 'warm-up turn, no request yet: answer {"steps": []}'

/** One question per process, after its warm-up turn: the next process starts and warms as a question
 *  ends, so each answer meets a ready CLI and a clean context. A new question cancels a running one. */
export class Explainer {
  private proc: CliProcess | CodexProcess | null = null
  private ready: Promise<string | undefined> = Promise.resolve(undefined)
  private stop: ((why?: string) => void) | null = null
  private asking = ''
  private closed = false
  constructor(readonly opts: ExplainerOptions) {}

  /** Starts the process and its warm-up turn now, while the person picks a question; `onUsage` hears that turn. */
  warm(onUsage?: UsageListener) {
    if (this.proc && !this.proc.exit) return
    const o = this.opts
    const proc =
      o.agent === 'codex'
        ? new CodexProcess(o.command, { system: EXPLAIN_SYSTEM, schema: STEPS_SCHEMA, model: o.model || undefined, effort: o.effort, checkout: o.checkout })
        : new CliProcess(o.command, explainArgs(o.model || EXPLAIN_MODEL, o.effort), () => {}, { checkout: o.checkout })
    this.proc = proc
    this.ready = new Promise((done) => proc.send(WARM_UP, ({ error }) => done(error && isUsageLimit(error) ? error : undefined), undefined, undefined, true, onUsage))
  }

  /** `onLive` gets the answer sentence once it is complete, then each step that passes the checks. `onUsage` hears the question's
   *  turn and the warm-up it leads to. */
  ask(a: ExplainAsk, onLive: (e: { answer?: string; step?: Step }) => void, onUsage?: UsageListener): Promise<ExplainResult> {
    this.stop?.()
    this.asking = a.requestId
    this.warm(onUsage)
    const proc = this.proc!
    const ready = this.ready
    this.proc = null
    const t0 = performance.now()
    const steps: Step[] = []
    const dropped: string[] = []
    let seen = 0
    let answer: string | undefined
    const shown = [...a.steps, ...(a.earlier ?? [])]
    let firstStepMs: number | undefined
    let sentMs: number | undefined
    let firstPieceMs: number | undefined
    const since = () => Math.round(performance.now() - t0)
    const take = (items: unknown[]) => {
      for (; seen < items.length; seen++) {
        if (steps.length >= MAX_STEPS) return
        const s = toStep(items[seen], `live-${a.requestId.slice(0, 8)}-${seen + 1}`, (path) => a.files.some((f) => f.path === path))
        if (typeof s === 'string') {
          dropped.push(`#${seen + 1}: ${s}`)
          continue
        }
        const repeat = repeatOf(s, [...shown, ...steps])
        if (repeat) {
          dropped.push(`#${seen + 1}: ${repeat}`)
          continue
        }
        firstStepMs ??= since()
        steps.push(s)
        onLive({ step: s })
      }
    }
    const takeAnswer = (text: string | undefined) => {
      if (answer !== undefined || !text?.trim()) return
      answer = text.trim()
      firstStepMs ??= since()
      onLive({ answer })
    }
    return new Promise<ExplainResult>((resolve) => {
      let over = false
      const end = (error?: string) => {
        if (over) return
        over = true
        clearTimeout(first)
        clearTimeout(total)
        this.stop = null
        resolve({ ...(answer ? { answer } : {}), steps, dropped, ms: since(), ...(sentMs !== undefined ? { sentMs } : {}), ...(firstPieceMs !== undefined ? { firstPieceMs } : {}), ...(firstStepMs !== undefined ? { firstStepMs } : {}), ...(error ? { error } : {}) })
        // A fresh process for the next question, its start-up overlapping the person's reading.
        proc.kill()
        if (!this.closed && !usageLimit(this.opts.agent ?? 'claude') && (!error || !CLI_GONE.includes(codeOf(error)!))) this.warm(onUsage)
      }
      const timeout = (key: 'live.timeout' | 'live.unfinished') => () => end(coded(key, { s: Math.round((performance.now() - t0) / 1000) }))
      const first = setTimeout(() => !steps.length && answer === undefined && timeout('live.timeout')(), this.opts.firstStepMs ?? FIRST_STEP_MS)
      const total = setTimeout(timeout('live.unfinished'), this.opts.totalMs ?? TOTAL_MS)
      this.stop = (why = coded('live.superseded')) => end(why)
      void ready.then((limit) => {
        if (over) return
        const blocked = limit ?? usageLimit(this.opts.agent ?? 'claude')
        if (blocked) return end(blocked)
        if (proc.exit) return end(cliProblem(proc.exit.error ?? `claude exited ${proc.exit.code}: ${proc.stderr.trim().slice(-200)}`, this.opts.command[0]))
        sentMs = since()
        send()
      })
      const send = () => proc.send(
        explainPrompt(a),
        (r) => {
          if (r.error) return end(r.error === 'killed' ? coded('live.stopped') : cliProblem(r.error, this.opts.command[0]))
          const raw = r.raw as { answer?: unknown; steps?: unknown } | undefined
          takeAnswer(typeof raw?.answer === 'string' ? raw.answer : undefined)
          take(Array.isArray(raw?.steps) ? raw.steps : r.partial)
          end(steps.length || answer ? undefined : dropped.length ? coded('live.noAnswerWhy', { why: dropped[0] }) : coded('live.noAnswer'))
        },
        (text) => {
          firstPieceMs ??= since()
          takeAnswer(completeAnswer(text))
          take(completeCues(text))
        },
        undefined,
        false,
        onUsage
      )
    })
  }

  /** The person cancelled question `requestId`; another one being answered goes on. */
  cancel(requestId: string) {
    if (requestId === this.asking) this.stop?.(coded('live.cancelled'))
  }

  close() {
    this.closed = true
    this.stop?.()
    this.proc?.close()
    this.proc = null
  }
}
