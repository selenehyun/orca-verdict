// Which agent CLI runs the plugin's own model calls (the cursor's director, explain on the spot, check on
// the spot), and with which model and effort. One table, so "recommended" means one thing per agent.
// Pure: the worker reads the settings and asks here.
//
// Codex (`codex exec --json`, 0.177) answers in one piece at the end of a turn (no text deltas) and a
// fresh process per turn carries its own ~16k-token prompt: the first message came after ~5 s on a
// one-line ask, against the director's ~1 s budget. So the director always runs on claude; codex runs
// explain and check, which already allow seconds.
import type { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { CallUsage } from './cost'
import { completeCues, type UsageListener } from './director'
import { onEnd, spawnCli } from './git'
import { coded } from './i18n'
export const AGENTS = ['claude', 'codex'] as const
export type Agent = (typeof AGENTS)[number]
export type Role = 'director' | 'explain' | 'investigate'
/** A model setting left at this (or empty) takes the agent's recommended model. */
export const RECOMMENDED = 'recommended'

/** Per agent and role: the model (none = the CLI's own default) and the effort. */
export const RECOMMENDED_MODELS: Record<Agent, Record<Role, { model?: string; effort: string }>> = {
  claude: {
    director: { model: 'claude-haiku-5-5', effort: 'low' },
    explain: { model: 'claude-sonnet-5-5', effort: 'low' },
    investigate: { model: 'claude-sonnet-5-5', effort: 'medium' }
  },
  // No small model is documented for codex: its own default model (config.toml) at our effort.
  codex: {
    director: { effort: 'low' },
    explain: { effort: 'low' },
    investigate: { effort: 'medium' }
  }
}
/** The roles an agent can run within their latency (see the top). */
export const CAN_RUN: Record<Agent, readonly Role[]> = { claude: ['director', 'explain', 'investigate'], codex: ['explain', 'investigate'] }

/** The CLI name of the agent a review was written by (`createdBy.agent`: "claude", "Claude Code", "codex-cli"...). */
export const agentOf = (name: string | undefined): Agent | undefined => AGENTS.find((a) => name?.toLowerCase().includes(a))

/** Which agent runs `role`: `auto` takes the review's author when it is one we run, else claude; an
 *  agent that cannot run the role (codex for the director) hands it to claude. */
export function resolveAgent(runner: unknown, role: Role, reviewAgent?: string): { agent: Agent; note?: string } {
  const want: Agent = runner === 'claude' || runner === 'codex' ? runner : (agentOf(reviewAgent) ?? 'claude')
  if (CAN_RUN[want].includes(role)) return { agent: want }
  return { agent: 'claude', note: `${want} cannot run the ${role} within its latency; claude runs it` }
}

/** The model to pass (undefined: let the CLI choose) for a model setting: empty or "recommended" takes
 *  the table, anything else is what the person typed. Effort: the setting when valid, else the table. */
export function resolveModel(agent: Agent, role: Role, modelSetting: unknown, effortSetting?: unknown): { model?: string; effort: string } {
  const rec = RECOMMENDED_MODELS[agent][role]
  const typed = typeof modelSetting === 'string' ? modelSetting.trim() : ''
  const effort = effortSetting === 'low' || effortSetting === 'medium' || effortSetting === 'high' ? effortSetting : rec.effort
  return { ...(typed && typed !== RECOMMENDED ? { model: typed } : rec.model ? { model: rec.model } : {}), effort }
}

/** The models we used to write as the settings' defaults: a stored one of these was never chosen by the
 *  person (Orca stores a default it showed), so it reads as "recommended". */
export const OLD_DEFAULTS: Record<Role, string> = { director: 'claude-haiku-5-5', explain: 'claude-sonnet-5-5', investigate: 'claude-sonnet-5-5' }
export const migrateModel = (role: Role, stored: unknown): string => (typeof stored !== 'string' || !stored.trim() || stored.trim() === OLD_DEFAULTS[role] ? RECOMMENDED : stored.trim())

// ---------- codex ----------
// The codex runner: the same surface as CliProcess (director.ts) for the explainer and the investigator,
// over `codex exec --json`. Codex has no long-lived stream-json mode, so each turn is its own process;
// it reports whole messages (no text deltas), so the explainer's steps arrive together at the end. The
// warm-up turn is skipped (it would only spend a turn). It has no system-prompt flag: the prompt leads.
export type CodexOptions = { system: string; schema: object; model?: string; effort: string; cwd?: string; checkout?: string; onUsage?: UsageListener }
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
/** `--output-schema` takes a file: one per schema, written once per worker (another turn's CLI may be reading it). */
const schemaFile = (schema: object) => {
  schemaDir ??= mkdtempSync(join(tmpdir(), 'review-codex-'))
  const f = join(schemaDir, `${Math.abs([...JSON.stringify(schema)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}.json`)
  if (!existsSync(f)) {
    mkdirSync(schemaDir, { recursive: true }) // a temp folder the system cleaned while the worker ran
    writeFileSync(f, JSON.stringify(strictSchema(schema)))
  }
  return f
}

/** The spellings codex may look a folder's trust up by. On Windows it folds A-Z (from 0.122 on; as spelled before) and
 *  tries the real path first, which keeps its \\?\ prefix for a share, a long path or a reserved name; Node drops it. */
function trustKeys(folder: string): string[] {
  if (process.platform !== 'win32') return [folder]
  const full = folder.startsWith('\\\\') ? `\\\\?\\UNC${folder.slice(1)}` : `\\\\?\\${folder}`
  return [...new Set([folder, full].flatMap((k) => [k, k.replace(/[A-Z]/g, (c) => c.toLowerCase())]))]
}
/** Keeps codex from loading the `.codex` folders (MCP servers, hooks, rules) of the checkout `cwd` is in: it starts those
 *  servers outside its sandbox, and a linked worktree inherits its main checkout's trust. Codex asks each folder from cwd up
 *  to the project's root for its own trust first, by real path, so each one up to the disk's root is named; the table is
 *  merged over the person's own. It asks approval for every command in an untrusted folder, which exec refuses: never ask,
 *  the read-only sandbox holds. Trust does not cover skills, so their list is left out of the model's instructions; one the
 *  prompt itself names as `$name` is still read (codex can only turn those off one by one, by name or path). */
function distrust(cwd: string): string[] {
  const folders = [cwd]
  for (let d = dirname(cwd); d !== folders.at(-1); d = dirname(d)) folders.push(d)
  // A JSON string is a TOML one, but for DEL, which TOML wants escaped.
  const key = (d: string) => JSON.stringify(d).replaceAll('\x7f', '\\u007f')
  const projects = folders.flatMap(trustKeys).map((d) => `${key(d)}={trust_level="untrusted"}`)
  return ['-c', `projects={${projects.join(',')}}`, '-c', 'approval_policy="never"', '-c', 'skills.include_instructions=false']
}

/** The `codex exec` arguments for one turn (the prompt comes on stdin: `-`). Throws when its folder cannot be resolved. */
export function codexArgs(o: Pick<CodexOptions, 'model' | 'effort' | 'cwd'>, schemaPath: string): string[] {
  const cwd = realpathSync.native(o.cwd ?? '.')
  return [
    'exec',
    '--json',
    '--ephemeral',
    '--skip-git-repo-check',
    '--sandbox', 'read-only',
    ...(o.model ? ['--model', o.model] : []),
    '-c', `model_reasoning_effort="${o.effort}"`,
    ...distrust(cwd),
    '--output-schema', schemaPath,
    '--cd', cwd,
    '-'
  ]
}

/** One codex JSONL event's usage (`turn.completed`): tokens only, codex reports no price. Its `output_tokens` hold the
 *  reasoning ones already (0.179: a turn's total is input + output). */
export function codexUsage(ev: { usage?: Record<string, unknown> }, model: string, ms: number): CallUsage | undefined {
  const u = ev.usage
  if (!u) return undefined
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
  const cached = n(u.cached_input_tokens)
  return { models: [{ model, costUsd: 0, input: Math.max(0, n(u.input_tokens) - cached), output: n(u.output_tokens), cacheRead: cached, cacheCreation: n(u.cache_write_input_tokens) }], ms }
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
    let problem = ''
    let buf = ''
    this.turns++
    this.done = done
    const schema = schemaFile(this.o.schema)
    let args: string[]
    try {
      args = codexArgs(this.o, schema)
    } catch {
      // Not resolved: its folders cannot be named untrusted, so codex does not start.
      this.finish({ error: coded('worker.noWorkspace'), resultMs: 0, partial: [] })
      return { partial: () => [] }
    }
    const child = spawnCli(this.command, args, this.o)
    this.child = child
    // Decoded across chunks: a character split between two reads stays whole.
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (d) => (this.stderr = (this.stderr + d.toString()).slice(-2000)))
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (d) => {
      buf += d.toString()
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        read(line)
      }
    })
    const read = (line: string) => {
      let ev: { type?: string; item?: { type?: string; text?: string; command?: string }; usage?: Record<string, unknown>; error?: { message?: string }; message?: string }
      try {
        ev = JSON.parse(line)
      } catch {
        return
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
      } else if (ev.type === 'error') problem = String(ev.message ?? '') // not the end: "Reconnecting... 1/5" is one, and the turn goes on
      else if (ev.type === 'turn.failed') this.finish({ error: String(ev.error?.message ?? (problem || 'codex failed')).slice(0, 300), resultMs: performance.now() - t0, partial: [] })
    }
    const ended = (code: number | null, error?: string) => {
      // Each turn is its own process: its normal end after the answer is not a failure.
      if (this.child !== child) return
      read(buf) // a last line that came without its line break
      if (!this.done) return
      this.exit = { code, ...(error ? { error } : {}) }
      this.finish({ error: error ?? `codex exited ${code}${problem || this.stderr ? `: ${(problem || this.stderr).trim().slice(-300)}` : ''}`, resultMs: performance.now() - t0, partial: completeCues(last) })
    }
    child.on('error', (e: Error) => ended(null, e.message))
    child.stdin.on('error', () => child.kill()) // EPIPE: uncaught it would end the worker; its end says why
    onEnd(child, ended)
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
