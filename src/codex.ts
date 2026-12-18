// The codex runner: the same surface as CliProcess (director.ts) for the explainer and the investigator,
// over `codex exec --json`. Codex has no long-lived stream-json mode, so each turn is its own process;
// it reports whole messages (no text deltas), so the explainer's steps arrive together at the end. The
// warm-up turn is skipped (it would only spend a turn). It has no system-prompt flag: the prompt leads.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallUsage } from './cost'
import { completeCues, type UsageListener } from './director'

export type CodexOptions = { system: string; schema: object; model?: string; effort: string; cwd?: string; onUsage?: UsageListener }
type Done = (r: { raw?: unknown; error?: string; firstCueMs?: number; resultMs: number; partial: unknown[] }) => void

/** Codex's `--output-schema` is OpenAI's strict mode: every property listed in `required`. An optional
 *  one becomes required but nullable, and the answer's nulls are dropped again (`dropNulls`). */
export function strictSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(strictSchema)
  if (typeof s !== 'object' || s === null) return s
  const o = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, strictSchema(v)])) as Record<string, unknown>
  const props = o.properties as Record<string, Record<string, unknown>> | undefined
  if (o.type === 'object' && props) {
    const req = new Set((o.required as string[] | undefined) ?? [])
    for (const [k, p] of Object.entries(props)) {
      if (req.has(k) || typeof p.type !== 'string') continue
      props[k] = { ...p, type: [p.type, 'null'], ...(Array.isArray(p.enum) ? { enum: [...p.enum, null] } : {}) }
    }
    o.required = Object.keys(props)
    o.additionalProperties = false
  }
  return o
}
export function dropNulls(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(dropNulls)
  if (typeof v !== 'object' || v === null) return v
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNulls(x)]))
}

let schemaDir: string | undefined
/** `--output-schema` takes a file: one per schema, written once per worker. */
const schemaFile = (schema: object) => {
  schemaDir ??= mkdtempSync(join(tmpdir(), 'review-codex-'))
  const f = join(schemaDir, `${Math.abs([...JSON.stringify(schema)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}.json`)
  writeFileSync(f, JSON.stringify(strictSchema(schema)))
  return f
}

/** The `codex exec` arguments for one turn (the prompt comes on stdin: `-`). */
export function codexArgs(o: Pick<CodexOptions, 'model' | 'effort' | 'cwd'>, schemaPath: string): string[] {
  return [
    'exec',
    '--json',
    '--ephemeral',
    '--skip-git-repo-check',
    '--sandbox', 'read-only',
    ...(o.model ? ['--model', o.model] : []),
    '-c', `model_reasoning_effort="${o.effort}"`,
    '--output-schema', schemaPath,
    ...(o.cwd ? ['--cd', o.cwd] : []),
    '-'
  ]
}

/** One codex JSONL event's usage (`turn.completed`): tokens only, codex reports no price. */
export function codexUsage(ev: { usage?: Record<string, unknown> }, model: string, ms: number): CallUsage | undefined {
  const u = ev.usage
  if (!u) return undefined
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
  const cached = n(u.cached_input_tokens)
  return { models: [{ model, costUsd: 0, input: Math.max(0, n(u.input_tokens) - cached), output: n(u.output_tokens) + n(u.reasoning_output_tokens), cacheRead: cached, cacheCreation: n(u.cache_write_input_tokens) }], ms }
}

export class CodexProcess {
  private child: ReturnType<typeof spawn> | null = null
  private done: Done | null = null
  stderr = ''
  exit: { code: number | null; error?: string } | null = null
  turns = 0

  constructor(private command: string[], private o: CodexOptions) {}

  get busy() {
    return this.done !== null
  }

  send(user: string, done: Done, onPiece?: (text: string) => void, onAssistant?: (content: unknown[]) => void, warm = false): { partial(): unknown[] } {
    if (warm) {
      done({ resultMs: 0, partial: [] })
      return { partial: () => [] }
    }
    const t0 = performance.now()
    let last = ''
    let buf = ''
    this.turns++
    this.done = done
    const child = spawn(this.command[0], [...this.command.slice(1), ...codexArgs(this.o, schemaFile(this.o.schema))], { stdio: ['pipe', 'pipe', 'pipe'], ...(this.o.cwd ? { cwd: this.o.cwd } : {}) })
    this.child = child
    child.stderr.on('data', (d) => (this.stderr = (this.stderr + d.toString()).slice(-2000)))
    child.stdout.on('data', (d) => {
      buf += d.toString()
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        let ev: { type?: string; item?: { type?: string; text?: string; command?: string }; usage?: Record<string, unknown>; error?: { message?: string }; message?: string }
        try {
          ev = JSON.parse(line)
        } catch {
          continue
        }
        if (ev.type === 'item.completed' && ev.item?.type === 'agent_message' && typeof ev.item.text === 'string') {
          last = ev.item.text
          onPiece?.(last)
          onAssistant?.([{ type: 'text', text: last }])
        } else if (ev.type === 'item.started' && ev.item?.type === 'command_execution' && ev.item.command) onAssistant?.([{ type: 'tool_use', name: 'Bash', input: { command: ev.item.command } }])
        else if (ev.type === 'turn.completed') {
          const u = codexUsage(ev, this.o.model ?? 'codex', performance.now() - t0)
          if (u) this.o.onUsage?.(u, false)
          this.finish({ raw: parse(last), resultMs: performance.now() - t0, partial: completeCues(last) })
        } else if (ev.type === 'turn.failed' || ev.type === 'error') this.finish({ error: String(ev.error?.message ?? ev.message ?? 'codex failed').slice(0, 300), resultMs: performance.now() - t0, partial: [] })
      }
    })
    const ended = (code: number | null, error?: string) => {
      // Each turn is its own process: its normal end after the answer is not a failure.
      if (!this.done || this.child !== child) return
      this.exit = { code, ...(error ? { error } : {}) }
      this.finish({ error: error ?? `codex exited ${code}${this.stderr ? `: ${this.stderr.trim().slice(-300)}` : ''}`, resultMs: performance.now() - t0, partial: completeCues(last) })
    }
    child.on('error', (e: Error) => ended(null, e.message))
    child.on('exit', (code) => ended(code))
    child.stdin.write(`${this.o.system}\n\n---\n\n${user}`)
    child.stdin.end()
    return { partial: () => completeCues(last) }
  }

  private finish(r: Parameters<Done>[0]) {
    const d = this.done
    this.done = null
    d?.(r)
  }

  kill() {
    this.finish({ error: 'killed', resultMs: 0, partial: [] })
    this.child?.kill()
  }

  close() {
    this.child?.kill()
  }
}

function parse(text: string): unknown {
  try {
    return dropNulls(JSON.parse(text))
  } catch {
    return undefined
  }
}
