// Which agent CLI runs the plugin's own model calls (the cursor's director, explain on the spot, check on
// the spot), and with which model and effort. One table, so "recommended" means one thing per agent.
// Pure: the worker reads the settings and asks here.
//
// Codex (`codex exec --json`, 0.177) answers in one piece at the end of a turn (no text deltas) and a
// fresh process per turn carries its own ~16k-token prompt: the first message came after ~5 s on a
// one-line ask, against the director's ~1 s budget. So the director always runs on claude; codex runs
// explain and check, which already allow seconds.
import type { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { CallUsage } from './cost'
import { completeCues, type UsageListener } from './director'
import { onEnd, spawnCli } from './git'
import { coded } from './i18n'
import { noteUsageLimit } from './usage-limit'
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
    try {
      writeFileSync(f, JSON.stringify(strictSchema(schema)))
    } catch (e) {
      rmSync(f, { force: true }) // a half-written one would be taken for whole by the next turn
      throw e
    }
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
const tomlKey = (s: string) => JSON.stringify(s).replaceAll('\x7f', '\\u007f') // a JSON string is a TOML one, but for DEL, which TOML wants escaped
function distrust(cwd: string): string[] {
  const folders = [cwd]
  for (let d = dirname(cwd); d !== folders.at(-1); d = dirname(d)) folders.push(d)
  const projects = folders.flatMap(trustKeys).map((d) => `${tomlKey(d)}={trust_level="untrusted"}`)
  return ['-c', `projects={${projects.join(',')}}`, '-c', 'approval_policy="never"', '-c', 'skills.include_instructions=false']
}

/** What else runs outside codex's sandbox or reaches the network, with the person's own setup: an injected line in what the
 *  model reads must find none of it. ChatGPT's app connectors, plugins (their MCP servers), hooks and `notify` programs,
 *  subagents (in 0.145 a role's file still adds servers), image generation, and memories (a tool writes them). A switch a
 *  codex does not know is ignored. The second line holds older names of the same features: one left on in the person's
 *  config wins over the new name turned off. */
const CLOSED = ['apps', 'plugins', 'hooks', 'multi_agent', 'multi_agent_v2', 'image_generation', 'memories', 'standalone_web_search',
  'connectors', 'codex_hooks', 'collab', 'imagegenext', 'memory_tool']
  .map((f) => `features.${f}=false`)
  .concat('agents.enabled=false', 'notify=[]') // agents: most models ask for subagents themselves, whatever the features say
  .flatMap((c) => ['-c', c])

/** The first codex where all of this holds: before 0.145 `agents.enabled` is a config error, and before 0.134 a `profile` in
 *  the config wins over `-c` for features and web search. */
const CODEX_MIN = 145
// First version verified to leave commands and file tools out of a folderless turn.
const CODEX_TOOLLESS_MIN = 180
/** The version `codex --version` printed, past what a wrapper may print before it. */
const versionIn = (out: string) => /^codex-cli (\S+)/m.exec(out)?.[1] ?? ''
/** At least CODEX_MIN (its own pre-releases are older). */
function isNewEnough(version: string, minimum: number): boolean {
  const v = /^(\d+)\.(\d+)\.(\d+)(-)?/.exec(version)
  const [major, minor, patch] = v ? v.slice(1, 4).map(Number) : [0, 0, 0]
  return major > 0 || minor > minimum || (minor === minimum && (patch > 0 || !v?.[4]))
}
/** The CLIs found new enough, so each is asked once per folder (a version manager's shim picks by folder). An older one is
 *  asked again: the person may update it. */
const newEnough = new Set<string>()

const ASK_MS = 8000 // for a listing: codex gives a server that does not answer 5 s
/** The `codex mcp list` arguments that name the MCP servers a turn in `cwd` would start. Codex has no switch for all of them
 *  (`mcp_servers={}` is merged), so each is turned off by name; the listing takes the turn's own settings, or it would name
 *  servers of plugins and of the checkout, which cannot be turned off this way. */
const listArgs = (cwd: string) => ['mcp', 'list', '--json', ...distrust(cwd), ...CLOSED]
/** The names in its answer, or undefined when it is not a list of named servers. */
function serverNames(json: string): string[] | undefined {
  try {
    const list = JSON.parse(json) as { name?: unknown }[]
    const names = Array.isArray(list) ? list.map((s) => s.name) : [undefined]
    return names.every((n) => typeof n === 'string') ? (names as string[]) : undefined
  } catch {
    return undefined
  }
}

/** The `codex exec` arguments for one turn (the prompt comes on stdin: `-`), with the MCP `servers` turned off. Throws when
 *  its folder cannot be resolved. `--ignore-rules`: a command the person once allowed for good runs outside the sandbox. A
 *  check, which has a folder, may search the web's index (`cached`: no page is fetched, but the query goes to the search
 *  provider); an explanation needs no web. `web_search` wins over every other search setting of the person. */
export function codexArgs(o: Pick<CodexOptions, 'model' | 'effort' | 'cwd'>, schemaPath: string, servers: string[]): string[] {
  const cwd = realpathSync.native(o.cwd ?? '.')
  return [
    'exec',
    '--json',
    '--ephemeral',
    '--skip-git-repo-check',
    '--sandbox', 'read-only',
    '--ignore-rules',
    ...(o.model ? ['--model', o.model] : []),
    '-c', `model_reasoning_effort="${o.effort}"`,
    ...distrust(cwd),
    ...CLOSED,
    ...(o.cwd ? [] : ['-c', 'features.shell_tool=false', '-c', 'features.view_image=false', '-c', 'features.apply_patch_freeform=false', '-c', 'features.js_repl=false', '-c', 'features.code_mode=false']),
    '-c', `web_search="${o.cwd ? 'cached' : 'disabled'}"`,
    '-c', `mcp_servers={${servers.map((n) => `${tomlKey(n)}={enabled=false}`).join(',')}}`,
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
  private asking = new Set<ReturnType<typeof spawn>>()

  constructor(private command: string[], private o: CodexOptions) {}

  send(user: string, done: Done, onPiece?: (text: string) => void, onAssistant?: (content: unknown[]) => void, warm = false, onUsage = this.o.onUsage, onActivity?: () => void): { partial(): unknown[] } {
    if (warm) {
      done({ resultMs: 0, partial: [] })
      return { partial: () => [] }
    }
    const t0 = performance.now()
    let shown = ''
    const piece = (text: string) => ((shown = text), onPiece?.(text))
    this.stderr = ''
    this.done = (r) => done(r) // its own function each time: it tells this turn from the next one
    this.child = null
    // A turn that cannot start ends here, with its own reason.
    const refuse = (error: string) => this.finish({ error, resultMs: performance.now() - t0, partial: [] })
    let list: string[]
    try {
      list = listArgs(realpathSync.native(this.o.cwd ?? '.'))
    } catch {
      refuse(coded('worker.noWorkspace')) // not resolved: its folders cannot be named untrusted, so codex does not start
      return { partial: () => [] }
    }
    this.checkVersion(() => {
      this.listServers(list, (servers) => {
        let schema: string
        let args: string[]
        try {
          schema = schemaFile(this.o.schema)
        } catch (e) {
          return refuse(coded('cli.tempFile', { error: (e as Error).message }))
        }
        try {
          args = codexArgs(this.o, schema, servers)
        } catch {
          return refuse(coded('worker.noWorkspace')) // the folder went while the servers were read
        }
        this.start(args, list, servers, user, t0, piece, onAssistant, onUsage, onActivity)
      }, refuse)
    }, refuse)
    return { partial: () => completeCues(shown) }
  }

  private checkVersion(then: () => void, refuse: (error: string) => void) {
    const key = [this.o.cwd ?? '', ...this.command].join('\0')
    if (newEnough.has(key)) return then()
    this.ask(['--version'], (code, out) => {
      const version = versionIn(out)
      if (code !== 0 || !version) return refuse(`codex --version: ${code === null ? 'no answer' : `exit ${code}${code === 0 ? ', no version' : ''}`}`)
      const minimum = this.o.cwd ? CODEX_MIN : CODEX_TOOLLESS_MIN
      if (!isNewEnough(version, minimum)) return refuse(coded('cli.codexOld', { min: `0.${minimum}.0`, version: version.slice(0, 40) }))
      newEnough.add(key)
      then()
    }, refuse)
  }

  /** The MCP servers codex would start, read anew for each turn: the person may add one at any time. Not read: no turn. */
  private listServers(list: string[], then: (names: string[]) => void, refuse: (error: string) => void) {
    this.ask(list, (code, out) => {
      const names = code === 0 ? serverNames(out) : undefined
      if (names) then(names)
      else refuse(coded('cli.mcpList', { error: `codex mcp list: ${code === null ? 'no answer' : `exit ${code}${code === 0 ? ', not a list' : ''}`}` }))
    }, refuse)
  }

  /** One short codex command of this turn; `then` gets its exit code (null: none in time) and stdout. It ends with the turn. */
  private ask(args: string[], then: (code: number | null, out: string) => void, refuse: (error: string) => void) {
    const turn = this.done
    const child = spawnCli(this.command, args, this.o)
    this.asking.add(child)
    let out = ''
    const over = (next: () => void) => {
      clearTimeout(timer)
      if (!this.asking.delete(child)) return // answered before
      child.kill()
      if (this.done === turn) next()
    }
    const timer = setTimeout(() => over(() => then(null, '')), ASK_MS)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (d) => (out += d.toString()))
    child.stderr.on('data', () => {}) // read, so it never blocks, and never shown: a config error quotes the config, tokens included
    child.on('error', (e: Error) => over(() => refuse(e.message)))
    child.stdin.on('error', () => {}) // EPIPE: its end says why
    child.stdin.end()
    // 127: a wrapper found no codex to run (isMissing).
    onEnd(child, (code) => over(() => (code === 127 ? refuse('codex exited 127') : then(code, out))))
  }

  private start(args: string[], list: string[], servers: string[], user: string, t0: number, onPiece: (text: string) => void, onAssistant?: (content: unknown[]) => void, onUsage?: UsageListener, onActivity?: () => void) {
    const turn = this.done
    const since = () => performance.now() - t0
    let problem = ''
    let problemInfo: unknown
    let buf = ''
    let last = ''
    let over = false
    // Codex has read its config by its first event, so a server added since the first listing shows in a second one. What the
    // turn says, its end too, waits in `held` for that: the answer may come first, and may come from the new server.
    // shortcut: codex itself goes on meanwhile (the listing takes ~40 ms, up to 5 s with a server that does not answer), so
    // the new server starts and may be called; closed only once codex can turn all servers off with one switch.
    let looking = false
    let held: (() => void)[] | null = []
    const show = (f: () => void) => void (held ? held.push(f) : f())
    const look = () => {
      if (looking) return
      looking = true
      const stop = () => (this.finish({ error: coded('cli.mcpChanged'), resultMs: since(), partial: [] }), child.kill())
      this.listServers(list, (now) => {
        if (now.some((n) => !servers.includes(n))) return stop()
        const said = held ?? []
        held = null
        for (const f of said) if (this.done === turn) f()
      }, stop) // not read: also when the turn failed by itself, since its reason may quote a new server
    }
    /** The turn's end, once. What codex left behind ends here, not after the wait. With no event from codex
     *  it is a failure to begin: nothing to wait for, and it keeps its reason. */
    const end = (r: Parameters<Done>[0]) => {
      if (over) return
      over = true
      child.kill()
      if (!looking) return this.finish(r)
      show(() => this.finish(r))
    }
    const child = spawnCli(this.command, args, this.o)
    this.child = child
    // Decoded across chunks: a character split between two reads stays whole.
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (d) => this.done === turn && (this.stderr = (this.stderr + d.toString()).slice(-2000)))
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
      let ev: { type?: string; item?: { type?: string; text?: string; command?: string }; usage?: Record<string, unknown>; error?: { message?: string; codexErrorInfo?: unknown }; message?: string; codexErrorInfo?: unknown }
      try {
        ev = JSON.parse(line) ?? {} // `null` is JSON too
      } catch {
        return
      }
      if (ev.type === 'turn.completed') {
        const u = codexUsage(ev, this.o.model ?? 'codex', since())
        if (u) onUsage?.(u, false) // also when the turn was stopped meanwhile: the tokens are spent
      }
      if (this.done !== turn) return // cancelled or stopped: what it still says is not the next turn's
      if (ev.type) {
        onActivity?.()
        look()
      }
      if (ev.type === 'item.completed' && ev.item?.type === 'agent_message' && typeof ev.item.text === 'string') {
        const text = (last = ev.item.text)
        show(() => {
          onPiece(text)
          onAssistant?.([{ type: 'text', text }])
        })
      } else if (ev.type === 'item.started' && ev.item?.type === 'command_execution' && ev.item.command) {
        const command = ev.item.command
        show(() => onAssistant?.([{ type: 'tool_use', name: 'Bash', input: { command } }]))
      } else if (ev.type === 'turn.completed') end({ raw: parse(last), resultMs: since(), partial: completeCues(last) })
      else if (ev.type === 'error') {
        problem = String(ev.message ?? '') // "Reconnecting... 1/5" may precede a successful turn
        problemInfo = ev.codexErrorInfo
      } else if (ev.type === 'turn.failed') {
        const error = String(ev.error?.message ?? (problem || 'codex failed'))
        end({ error: noteUsageLimit('codex', error, ev.error?.codexErrorInfo ?? problemInfo) ?? error.slice(0, 300), resultMs: since(), partial: [] })
      }
    }
    const ended = (code: number | null, error?: string) => {
      const rest = buf
      buf = '' // an `error` and a `close` may both come: read once
      read(rest) // a last line that came without its line break
      // Each turn is its own process: its normal end after the answer is not a failure.
      if (over || this.done !== turn) return
      this.exit = { code, ...(error ? { error } : {}) }
      const limit = noteUsageLimit('codex', problem || this.stderr, problemInfo)
      end({ error: limit ?? error ?? `codex exited ${code}${problem || this.stderr ? `: ${(problem || this.stderr).trim().slice(-300)}` : ''}`, resultMs: since(), partial: [] })
    }
    child.on('error', (e: Error) => ended(null, e.message))
    child.stdin.on('error', () => child.kill()) // EPIPE: uncaught it would end the worker; its end says why
    onEnd(child, ended)
    child.stdin.write(`${this.o.system}\n\n---\n\n${user}`)
    child.stdin.end()
  }

  private finish(r: Parameters<Done>[0]) {
    const d = this.done
    this.done = null
    for (const child of this.asking) child.kill()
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
