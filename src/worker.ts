// The plugin's worker: answers the review editor (open a file, status bar, git diff), runs the
// palette commands, and hosts the agent cursor's director. Stateless except the director processes
// (one per open review editor); everything else is in the request, Orca or the review file.
import type { OrcaWorkerApi } from 'orca/worker'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join, relative } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { summarize } from './cursor/screen'
import { DEFAULT_MODEL, Director, findCli, type PlanResult } from './director'
import { prKey, validateWarm, type PrWarm } from './pr-prompt'
import { Explainer } from './explainer'
import { Investigator } from './investigator'
import { migrateModel, resolveAgent, resolveModel, type Role } from './agents'
import { ghPrChecks, gitChangedSince, gitDiff, gitHead, gitShow, gitSnapshot } from './git'
import { ghChecks } from './checks'
import { AGAIN_PROMPT, CONVERT_PROMPT, deliver, type DeliverOptions, findReviewFile, handOff, newestReviewFile, submissionKey, writeSubmitted, type HandoffResult } from './handoff'
import type { DirectorStatus } from './protocol'
import type { ReviewFile } from './format'
import './protocol'
import { codeOf, coded, locale, setLocale, t, text as textOf } from './i18n'
import { addCall, asLedger, usageOf, type CallUsage, type Source } from './cost'
import { parseReview } from './format'
import { roundDone } from './decisions'
import { excludeReviews, recordDecisions } from './ledger-io'
import { importId } from './import'
import { callTool } from '../mcp/tools'
import { autoOpened, branchPrOf, githubRequests, openCreatedPr, openPullRequest, resolvePrInput } from './gh-worker'
import { sessionRequests } from './agent-session'
import { agentWaiter, inWorkspace, tailOf } from './agent-wait'
import { marksOf, newsSince, type Marks } from './notify'
import { execFile } from 'node:child_process'
import { listArgs, parseListOutput } from './skills'

const STATUS_ITEM = 'review'
/** A review editor's status report counts this long; its editor re-sends every 30 s while visible. */
export const STATUS_TTL_MS = 75_000
/** A report this recent means its editor is on screen: a visible editor reports every 30 s. */
const LOOK_MS = 40_000
const REVIEWS = join('.orca', 'reviews')
type Workspace = { id: string; name: string; path: string; kind?: 'worktree' | 'folder' }
const trimSlash = (p: string) => p.replace(/[\\/]+$/, '')
const isLocal = (w: { hostId: string | null }) => w.hostId === 'local' || w.hostId === null
/** This machine's row first: a remote workspace can share a path with a local one. */
const pick = <W extends { hostId: string | null }>(rows: W[]) => rows.find(isLocal) ?? rows[0]

/** The workspace a review names by path, or else the focused one. Only workspaces Orca lists on this
 *  machine: the editor never gets to pick an arbitrary folder for git or editor.open. A remote (SSH,
 *  runtime) one is refused by name: git and the review files are read with this machine's node:fs and git,
 *  and the host API has no file or process call that reaches another host. */
async function resolveWorkspace(orca: OrcaWorkerApi, workspacePath?: string): Promise<Workspace> {
  const { workspaces } = await orca.host.call('workspace.list')
  const here = <W extends { name: string; hostId: string | null }>(w: W) => {
    if (!isLocal(w)) throw new Error(coded('workspace.remote', { name: w.name, host: w.hostId ?? '' }))
    return w
  }
  if (workspacePath) {
    const hit = pick(workspaces.filter((w) => trimSlash(w.path) === trimSlash(workspacePath)))
    if (!hit) throw new Error(`no local Orca workspace at ${workspacePath}`)
    return here(hit)
  }
  const ctx = await orca.host.call('workspace.readContext')
  if (!ctx) throw new Error('no workspace is focused')
  // readContext's id is not always workspace.list's id; fall back to name + branch.
  const hit =
    pick(workspaces.filter((w) => w.id === ctx.workspaceId)) ??
    pick(workspaces.filter((w) => w.name === ctx.displayName && (w.branch ?? '') === ctx.branch))
  if (!hit) throw new Error(`cannot find the focused workspace "${ctx.displayName}"`)
  return here(hit)
}

/** Orca refuses a panel answer over 1 MiB. A huge working-tree change (a lockfile, a generated bundle) keeps
 *  its files but loses hunks past this budget: 마지막으로 본 이후 shows the files, not every line. */
export const DELTA_BUDGET = 700_000
export function capFiles(files: ReviewFile[], budget = DELTA_BUDGET): ReviewFile[] {
  let left = budget
  return files.map((f) => {
    const hunks = (f.hunks ?? []).filter((hk) => (left -= JSON.stringify(hk).length) >= 0)
    return { ...f, hunks }
  })
}

const isInside = (rel: string) => !isAbsolute(rel) && !rel.split(/[\\/]/).includes('..') && rel.trim() !== ''

async function openInEditor(orca: OrcaWorkerApi, ws: Workspace, rel: string) {
  if (rel.startsWith(REVIEWS)) await excludeReviews(ws.path, (m) => orca.log(m))
  // editor.open alone does not show another workspace (a bot chat may have the focus): show it first.
  await orca.host.call('workspace.open', { workspaceId: ws.id })
  // shortcut: editor.open has no line/column, so the file opens at its top; add one when Orca does.
  await orca.host.call('editor.open', { workspaceId: ws.id, path: rel })
}

// ---- the agent cursor's director ----
/** Per-call latency, newest last, for tuning: `orca.storage` key, last 200 calls. */
export const LATENCY_KEY = 'director.latency'
const LATENCY_KEEP = 200
const IDLE_CLOSE_MS = 10 * 60_000
/** The cursor's own trace (what it showed, how long, what replaced it) keeps this many recent entries. */
const CURSOR_TRACE_KEEP = 2000
/** PR mode: the warm-up's start order and summaries by `url@headSha` (`orca.storage`), the newest heads kept. */
export const PR_WARM_KEY = 'director.prWarm'
const PR_WARM_KEEP = 30
type Session = { director: Director; status: DirectorStatus; used: number; /** PR mode: `url@headSha` of the brief it started with. */ head?: string; /** PR mode: the structured warm-up still running. */ warming?: Promise<void>; trace?: { path: string; doc: { startedAt: string; model: string; effort: string; review: string; calls: unknown[]; cursor?: unknown[] } } }
const sessions = new Map<string, Session>()
/** The on-the-spot explainer, per review editor (its own process and model). */
const explainers = new Map<string, { explainer: Explainer; used: number }>()
/** Investigations in flight, by request id. */
const checks = new Map<string, Investigator>()
let reaper: ReturnType<typeof setInterval> | undefined
/** Ends the worker's background waits (a self-review hand-over, the status expiry) on deactivate. */
let life = new AbortController()

function directorRequests(orca: OrcaWorkerApi) {
  const writeTrace = (t: NonNullable<Session['trace']>) =>
    mkdir(join(t.path, '..'), { recursive: true }).then(() => writeFile(t.path, JSON.stringify(t.doc, null, 2) + '\n')).catch((e: unknown) => orca.log(`trace not written: ${String(e)}`))
  const str = async (key: string, fallback: string) => {
    const v = await orca.settings.get(key).catch(() => undefined)
    return typeof v === 'string' && v.trim() ? v.trim() : fallback
  }
  /** Each editor's review author (its brief), for the runner setting's `auto`. */
  const authors = new Map<string, string | undefined>()
  /** The agent, model, effort and CLI that run one role for this editor (src/agents.ts). The claude CLI
   *  path keeps its old key (directorCliPath); codex has its own. */
  const runnerFor = async (panel: string, role: Role) => {
    const { agent, note } = resolveAgent(await orca.settings.get('agentRunner').catch(() => undefined), role, authors.get(panel))
    if (note) orca.log(note)
    const stored = await orca.settings.get(`${role}Model`).catch(() => undefined)
    const { model = '', effort } = resolveModel(agent, role, migrateModel(role, stored), await orca.settings.get(`${role}Effort`).catch(() => undefined))
    const cli = await findCli(await str(agent === 'codex' ? 'codexCliPath' : 'directorCliPath', ''), undefined, agent)
    const missing = coded('cli.notFound', { agent, where: 'PATH, ~/.local/bin, /opt/homebrew/bin' })
    return { agent, model, effort, cli, missing }
  }
  const prWarms = async (): Promise<Record<string, PrWarm>> => {
    const v = await orca.storage.get(PR_WARM_KEY).catch(() => null)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, PrWarm>) : {}
  }
  let prWarmChain = Promise.resolve()
  // Serial: two editors warming at once must not each write the map over the other's entry.
  const storePrWarm = (head: string, w: PrWarm) =>
    (prWarmChain = prWarmChain
      .then(() => prWarms())
      .then((m) => {
        delete m[head]
        const next = Object.entries({ ...m, [head]: w }).slice(-PR_WARM_KEEP)
        return orca.storage.set(PR_WARM_KEY, Object.fromEntries(next))
      })
      .catch((e: unknown) => orca.log(`pr warm-up not saved: ${String(e)}`)))
  let logChain = Promise.resolve()
  const logLatency = (r: PlanResult, prefetch: boolean, model: string) => {
    const entry = { at: new Date().toISOString(), ms: r.ms, ...(r.firstCueMs !== undefined ? { firstCueMs: r.firstCueMs } : {}), source: r.source, cues: r.cues.length, prefetch, model }
    logChain = logChain.then(async () => {
      const prev = await orca.storage.get(LATENCY_KEY).catch(() => null)
      const list = Array.isArray(prev) ? prev : []
      await orca.storage.set(LATENCY_KEY, [...list, entry].slice(-LATENCY_KEEP))
    }).catch((e: unknown) => orca.log(`director latency not saved: ${String(e)}`))
  }

  orca.panels.handle('director.open', async ({ brief, workspacePath }, { panel }) => {
    authors.set(panel.id, brief.agent)
    const run = await runnerFor(panel.id, 'director')
    const model = run.model || DEFAULT_MODEL
    const effort = run.effort
    let s = sessions.get(panel.id)
    const head = brief.pr ? prKey(brief.pr) : undefined
    // A new head is a new prompt and a new warm-up: a fresh process, not setBrief.
    if (s && s.status.model === model && s.status.effort === effort && s.head === head) {
      s.director.setBrief(brief)
      s.used = Date.now()
      // The editor asks again for the PR warm-up's answer: it waits here, not on its first open.
      await s.warming
      return s.status
    }
    s?.director.close()
    const cli = run.cli
    const stored = head ? await prWarms().then((m) => m[head]) : undefined
    if (!cli) {
      const status = { available: false, model, effort, reason: run.missing, ...(brief.pr ? { prWarm: stored ?? validateWarm(undefined, brief.pr) } : {}) }
      sessions.delete(panel.id)
      return status
    }
    const director = new Director({ command: [cli], model, effort, brief, onUsage: costTo(orca, panel.id, brief.pr ? 'cursor·pr' : 'cursor'), ...(stored ? { prWarm: stored } : {}) })
    s = { director, status: { available: true, cli, model, effort }, used: Date.now(), ...(head ? { head } : {}) }
    sessions.set(panel.id, s)
    if ((await orca.settings.get('directorTrace').catch(() => false)) === true) {
      const ws = await resolveWorkspace(orca, workspacePath).catch(() => null)
      if (ws) {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        s.trace = { path: join(ws.path, '.orca', 'traces', `director-${stamp}.json`), doc: { startedAt: new Date().toISOString(), model, effort, review: brief.title, calls: [] } }
        s.status.trace = s.trace.path
      }
    }
    startReaper()
    const t0 = performance.now()
    await director.start()
    orca.log(`director warm in ${Math.round(performance.now() - t0)} ms (${model}, ${effort}, ${cli})`)
    if (director.unavailable) s.status = { ...s.status, available: false, reason: director.unavailable }
    if (head && brief.pr) {
      const pr = brief.pr
      const sess = s
      // No answer (signed out, crashed): the static order now, not stored, so the next open asks again.
      const settle = () => {
        const { warming: _w, ...status } = sess.status
        sess.status = { ...status, prWarm: director.prWarm ?? validateWarm(undefined, pr), ...(director.unavailable ? { available: false, reason: director.unavailable } : {}) }
        if (!stored && director.prWarm) void storePrWarm(head, director.prWarm)
      }
      settle()
      // Still answering: the cursor starts now with the static order and asks again for the model's.
      if (director.prReady && !director.prWarm && !director.unavailable) {
        sess.status = { ...sess.status, warming: true }
        sess.warming = director.prReady.then(() => {
          delete sess.warming
          settle()
        })
      }
    }
    return s.status
  })

  orca.panels.handle('director.plan', async ({ screen, key, prefetch }, { panel }) => {
    const s = sessions.get(panel.id)
    if (!s) return { cues: [], dropped: [], source: 'fallback' as const, ms: 0, reason: 'director not open' }
    s.used = Date.now()
    const r = await s.director.plan(screen, key, prefetch === true)
    if (r.dropped.length) orca.log(`director cues dropped (${key}): ${r.dropped.join('; ')}`)
    if (r.reason && r.source === 'fallback' && r.reason !== 'superseded') orca.log(`director fallback (${key}): ${r.reason}`)
    logLatency(r, prefetch === true, s.status.model)
    if (s.trace) {
      s.trace.doc.calls.push({ at: new Date().toISOString(), key, prefetch: prefetch === true, event: screen.event, in: summarize(screen), out: r.raw ?? null, cues: r.cues, dropped: r.dropped, source: r.source, ms: r.ms, firstCueMs: r.firstCueMs ?? null, reason: r.reason ?? null })
      await writeTrace(s.trace)
    }
    if (r.source === 'fallback' && s.director.unavailable) s.status = { ...s.status, available: false, reason: s.director.unavailable }
    const { raw: _raw, ...out } = r
    return s.director.unavailable ? { ...out, reason: s.director.unavailable } : out
  })

  orca.panels.handle('cursor.trace', async ({ entries }, { panel }) => {
    const t = sessions.get(panel.id)?.trace
    if (!t) return { ok: false }
    t.doc.cursor = [...(t.doc.cursor ?? []), ...entries].slice(-CURSOR_TRACE_KEEP)
    await writeTrace(t)
    return { ok: true }
  })

  orca.panels.handle('director.close', (_input, { panel }) => {
    sessions.get(panel.id)?.director.close()
    sessions.delete(panel.id)
    explainers.get(panel.id)?.explainer.close()
    explainers.delete(panel.id)
    authors.delete(panel.id)
    return { ok: true as const }
  })

  /** This editor's explainer for the current settings, or why there is none. */
  const explainerFor = async (panel: string): Promise<Explainer | string> => {
    const { agent, model, effort, cli, missing } = await runnerFor(panel, 'explain')
    const had = explainers.get(panel)
    const o = had?.explainer.opts
    if (had && o?.agent === agent && o.model === model && o.effort === effort && o.command[0] === cli) {
      had.used = Date.now()
      return had.explainer
    }
    had?.explainer.close()
    if (!cli) return missing
    const explainer = new Explainer({ command: [cli], agent, model, effort, onUsage: costTo(orca, panel, 'explain') })
    explainers.set(panel, { explainer, used: Date.now() })
    startReaper()
    return explainer
  }

  orca.panels.handle('explain.warm', async (_input, { panel }) => {
    const e = await explainerFor(panel.id)
    if (typeof e === 'string') return { ok: false, reason: e }
    e.warm()
    return { ok: true }
  })

  orca.panels.handle('explain.investigate', async ({ ask, workspacePath }, { panel }) => {
    const ws = await resolveWorkspace(orca, workspacePath).catch(() => undefined)
    if (!ws) return { started: false, error: coded('worker.noWorkspace') }
    const { agent, model, effort, cli, missing } = await runnerFor(panel.id, 'investigate')
    if (!cli) return { started: false, error: missing }
    const inv = new Investigator({ command: [cli], agent, model, effort, onUsage: costTo(orca, panel.id, 'investigate') })
    checks.set(ask.requestId, inv)
    const to = { panel: panel.id }
    void inv.run(ask, ws.path, (progress) => orca.panels.post('explain.live', { requestId: ask.requestId, progress }, to)).then((result) => {
      checks.delete(ask.requestId)
      orca.log(`investigate ${ask.requestId} (${inv.opts.model}, ${ws.name}): ${result.verdict ?? '-'} in ${result.ms} ms${result.error ? `, ${result.error}` : ''}`)
      orca.panels.post('explain.done', { requestId: ask.requestId, result }, to)
    })
    return { started: true }
  })

  orca.panels.handle('cost.bind', ({ key }, { panel }) => {
    if (!/^cost:[A-Za-z0-9_-]{1,90}$/.test(key)) throw new Error('bad ledger key')
    costKeys.set(panel.id, key)
    for (const c of costEarly.get(panel.id) ?? []) addCost(orca, panel.id, c)
    costEarly.delete(panel.id)
    return { ok: true }
  })

  orca.panels.handle('explain.cancel', ({ requestId }, { panel }) => {
    const hit = checks.get(requestId)?.cancel(requestId) ?? false
    if (!hit) explainers.get(panel.id)?.explainer.cancel()
    return { ok: true }
  })

  // 리뷰 스킬 before a session reports: one claude -p in the review's workspace lists what it can invoke.
  orca.panels.handle('skills.list', async ({ workspacePath, locale }, { panel }) => {
    const { model, effort, cli, missing } = await runnerFor(panel.id, 'director')
    if (!cli) throw new Error(missing)
    if (!isAbsolute(workspacePath)) throw new Error('workspacePath: expected an absolute path')
    const stdout = await new Promise<string>((resolve, fail) => {
      const child = execFile(cli, listArgs(model || DEFAULT_MODEL, effort ?? 'low', locale.slice(0, 20)), { cwd: workspacePath, timeout: 90_000, maxBuffer: 4 * 1024 * 1024 }, (e, out) => (!e || /^\s*\{[\s\S]*\}\s*$/.test(String(out)) ? resolve(String(out)) : fail(e)))
      child.stdin?.end() // the CLI otherwise waits for stdin before it starts
    })
    const out = parseListOutput(stdout)
    if (typeof out === 'string') throw new Error(out)
    const usage = usageOf(out.result)
    if (usage) costTo(orca, panel.id, 'skills')(usage, false)
    orca.log(`skills list (${model}): ${out.list.length} skills, ${usage ? `$${usage.models.reduce((a, m) => a + m.costUsd, 0).toFixed(4)}, ${usage.ms} ms` : 'no usage'}`)
    return { list: out.list, agent: 'claude' }
  })

  orca.panels.handle('explain.ask', async ({ ask }, { panel }) => {
    const e = await explainerFor(panel.id)
    if (typeof e === 'string') return { steps: [], dropped: [], ms: 0, error: e, model: '' }
    const r = await e.ask(ask, (live) => orca.panels.post('explain.live', { requestId: ask.requestId, ...live }, { panel: panel.id }))
    orca.log(`explain ${ask.requestId} (${e.opts.model}, ${ask.choice}): ${r.steps.length} steps, sent ${r.sentMs ?? '-'} ms, first text ${r.firstPieceMs ?? '-'} ms, first step ${r.firstStepMs ?? '-'} ms, all ${r.ms} ms${r.error ? `, ${r.error}` : ''}${r.dropped.length ? `; dropped ${r.dropped.join('; ')}` : ''}`)
    return { ...r, model: e.opts.model || `${e.opts.agent ?? 'claude'} default` }
  })
}

/** Each model call's usage goes to the editor that caused it, which keeps the review's running cost. */
/** Each editor's review ledger key (`cost.bind`), and the calls that landed before it said. */
const costKeys = new Map<string, string>()
const costEarly = new Map<string, { source: Source; usage: CallUsage; warm: boolean }[]>()
let costChain = Promise.resolve()
/** Each model call is added to its editor's review ledger here, in one queue, so two editors on one
 *  review never lose a call and a call that ends after its editor closed still counts. The editors
 *  see it through storage's onDidChange. */
function addCost(orca: OrcaWorkerApi, panel: string, c: { source: Source; usage: CallUsage; warm: boolean }) {
  const key = costKeys.get(panel)
  if (!key) return void costEarly.set(panel, [...(costEarly.get(panel) ?? []), c].slice(-50))
  costChain = costChain
    .then(async () => orca.storage.set(key, addCall(asLedger(await orca.storage.get(key)), c.source, c.usage, c.warm)))
    .catch((e: unknown) => orca.log(`cost not saved: ${String(e)}`))
}
const costTo = (orca: OrcaWorkerApi, panel: string, source: Source) => (usage: CallUsage, warm: boolean) => addCost(orca, panel, { source, usage, warm })

function startReaper() {
  reaper ??= setInterval(() => {
    const idle = (used: number) => Date.now() - used > IDLE_CLOSE_MS
    for (const [id, x] of sessions) if (idle(x.used)) (x.director.close(), sessions.delete(id))
    for (const [id, x] of explainers) if (idle(x.used)) (x.explainer.close(), explainers.delete(id))
  }, 60_000)
}

export function deactivate(): void {
  for (const s of sessions.values()) s.director.close()
  sessions.clear()
  for (const x of explainers.values()) x.explainer.close()
  explainers.clear()
  for (const c of checks.values()) c.close()
  checks.clear()
  if (reaper) clearInterval(reaper)
  life.abort()
  life = new AbortController()
  reaper = undefined
}

/** The newest `_workspace/code-review/<target>/10_report.json` (a self-review harness's report), skipping `<target>_prev`. */
export async function latestSelfReport(root: string): Promise<{ file: string; t: number } | undefined> {
  const dir = join(root, '_workspace', 'code-review')
  const found = await Promise.all(
    (await readdir(dir).catch(() => [] as string[])).filter((n) => !n.endsWith('_prev')).map(async (n) => {
      const file = join(dir, n, '10_report.json')
      const t = (await stat(file).catch(() => undefined))?.mtimeMs
      return t === undefined ? undefined : { file, t }
    })
  )
  return found.filter((x): x is { file: string; t: number } => !!x).sort((a, b) => b.t - a.t)[0]
}
/** The newest `_workspace/code-review/<target>/` with only Markdown (`NN_*.md`, no 10_report.json): another
 *  self-review harness, whose final report is a chat message. Its time is its newest such file. */
export async function latestSelfMarkdown(root: string): Promise<{ dir: string; target: string; files: string[]; t: number } | undefined> {
  const dir = join(root, '_workspace', 'code-review')
  const found = await Promise.all(
    (await readdir(dir).catch(() => [] as string[])).filter((n) => !n.endsWith('_prev')).map(async (target) => {
      const names = await readdir(join(dir, target)).catch(() => [] as string[])
      const files = names.filter((n) => /^\d\d_.*\.md$/.test(n)).sort()
      if (!files.length || names.includes('10_report.json')) return undefined
      const t = Math.max(...(await Promise.all(files.map((n) => stat(join(dir, target, n)).then((x) => x.mtimeMs, () => 0)))))
      return { dir: join(dir, target), target, files, t }
    })
  )
  return found.filter((x) => !!x).sort((a, b) => b!.t - a!.t)[0]
}
/** Opens the review imported from a report, importing it first unless that report and head already were. */
async function openReport(orca: OrcaWorkerApi, ws: Workspace, file: string): Promise<string | undefined> {
  const id = importId(JSON.parse(await readFile(file, 'utf8')))
  if (!id) return undefined
  const rel = join(REVIEWS, `${id}.orcareview`)
  const have = await stat(join(ws.path, rel)).then(() => true, () => false)
  if (!have) await callTool('review_import', { workspace: ws.path, path: file, id }, { cwd: ws.path })
  await openInEditor(orca, ws, rel)
  return `${have ? 'Opened' : 'Imported and opened'} ${rel}`
}

/** Orca starts the manifest's MCP server without a plugin path, so its launcher reads this file to find mcp/server.mjs. */
export const MCP_POINTER = join(homedir(), '.verdict', 'mcp-server')
async function recordMcpServer(): Promise<void> {
  await mkdir(join(homedir(), '.verdict'), { recursive: true })
  await writeFile(MCP_POINTER, fileURLToPath(new URL('../mcp/server.mjs', import.meta.url)))
}

export default function activate(orca: OrcaWorkerApi): void {
  recordMcpServer().catch((e: Error) => console.warn(`verdict: could not write ${MCP_POINTER}: ${e.message}`))
  // Until an editor reports Orca's language: the system's (unless already set, as tests do).
  if (locale() === 'en') setLocale(Intl.DateTimeFormat().resolvedOptions().locale)
  directorRequests(orca)
  const ghDeps = { resolveWorkspace: (p?: string) => resolveWorkspace(orca, p), openInEditor: (ws: Workspace, rel: string) => openInEditor(orca, ws, rel) }
  githubRequests(orca, ghDeps)
  sessionRequests(orca, ghDeps)

  orca.panels.handle('review.openFile', async ({ workspacePath, path }) => {
    if (!isInside(path)) throw new Error('path must be relative to the workspace')
    await openInEditor(orca, await resolveWorkspace(orca, workspacePath), path)
    return { opened: true as const }
  })

  // Each review editor's last report, by panel. Orca sends no "editor closed" and keeps restored tabs of
  // hidden workspaces mounted, so a report counts only while its editor keeps sending (a heartbeat every
  // 30 s while visible) and only for the focused workspace: another workspace's review never shows or wins.
  type Report = { panel: string; at: number; review: { title: string; findingIds: string[]; workspacePath?: string } }
  const reports = new Map<string, Report>()
  const fresh = () => [...reports.values()].filter((r) => Date.now() - r.at < STATUS_TTL_MS).sort((a, b) => b.at - a.at)
  let expiry: ReturnType<typeof setTimeout> | undefined
  const inside = (path: string | undefined, ws: Workspace) => !!path && trimSlash(path) === trimSlash(ws.path)
  const plain = () => orca.host.call('statusBar.update', { id: STATUS_ITEM, text: 'Review', icon: 'check', tone: 'neutral', tooltip: 'Verdict: open the latest review', visible: true }).catch(() => null)
  /** An agent terminal that needs the person (waiting for input, or stopped without its review): the item
   *  says so, editors' reports don't cover it, and its next click opens that terminal. */
  let attention: string | undefined
  const release = (terminalId?: string) => {
    if (attention && attention === terminalId) (attention = undefined), void plain()
  }
  orca.panels.handle('review.status', async ({ text, tone, tooltip, locale, review }, { panel }) => {
    if (locale) setLocale(locale)
    if (review) {
      reports.set(panel.id, { panel: panel.id, at: Date.now(), review })
      void watch(review)
      const ws = await resolveWorkspace(orca).catch(() => undefined)
      if (!ws || !inside(review.workspacePath, ws)) return { ok: true as const }
    }
    if (attention) return { ok: true as const }
    await orca.host.call('statusBar.update', { id: STATUS_ITEM, text, tone, tooltip: tooltip ?? text, visible: true })
    // Its editor stops reporting (closed, hidden, worker reloaded): the item goes back to its plain self.
    if (expiry) clearTimeout(expiry)
    expiry = setTimeout(() => void (attention || plain()), STATUS_TTL_MS)
    life.signal.addEventListener('abort', () => clearTimeout(expiry), { once: true })
    return { ok: true as const }
  })

  // Notifications while the person is elsewhere: every review an editor reported this session, by file,
  // with the answers and fixes already seen (or told), read again on each agent status change in its workspace.
  type Watched = { key: string; ws: Workspace; title: string; marks: Marks; busy: Promise<void> }
  const watched = new Map<string, Watched>()
  /** Report keys being resolved or watched (a report repeats every 30 s; the file is looked up once). */
  const watching = new Set<string>()
  const keyOf = (r: Report['review']) => [r.workspacePath ?? '', r.title, ...[...r.findingIds].sort()].join('\n')
  async function watch(review: Report['review']) {
    const key = keyOf(review)
    if (watching.has(key)) return
    watching.add(key)
    const ws = await resolveWorkspace(orca, review.workspacePath).catch(() => undefined)
    const file = ws && (await findReviewFile([ws.path], review.title, review.findingIds).catch(() => undefined))
    const r = file && parseReview(await readFile(file, 'utf8').catch(() => ''))
    if (!ws || !file || !r || !r.ok) return void watching.delete(key)
    const had = watched.get(file)
    if (had) watching.delete(had.key), watched.delete(file)
    // Already watched under another key: its marks stay, so news not yet told is not taken as seen.
    watched.set(file, { key, ws, title: review.title, marks: had?.marks ?? marksOf(r.review), busy: had?.busy ?? Promise.resolve() })
    // shortcut: keeps the 20 most recently registered reviews; raise it if people juggle more.
    if (watched.size > 20) {
      const [old, w] = watched.entries().next().value!
      watched.delete(old)
      watching.delete(w.key)
    }
  }
  /** Whether the person is on this review now: its workspace is focused and its editor is the one that reported
   *  last (a visible editor reports every 30 s; a tab switched away stops). Without a key, the workspace is enough. */
  const looking = async (ws: Workspace, key?: string) => {
    const focused = await resolveWorkspace(orca).catch(() => undefined)
    if (focused?.id !== ws.id) return false
    if (key === undefined) return true
    const last = [...reports.values()].sort((a, b) => b.at - a.at)[0]
    return !!last && Date.now() - last.at < LOOK_MS && keyOf(last.review) === key
  }
  /** One desktop notification. notifications.show takes only a title and body: no click action. */
  const show = (ws: Workspace, head: string, review: string) =>
    orca.host.call('notifications.show', { title: head, body: t('notify.body', { review, workspace: ws.name }) }).catch((e: Error) => orca.log(`notification not shown: ${e.message}`))
  const recheck = (file: string, w: Watched) =>
    (w.busy = w.busy.then(async () => {
      const r = parseReview(await readFile(file, 'utf8').catch(() => ''))
      if (!r.ok) return
      const now = marksOf(r.review)
      const news = newsSince(w.marks, now)
      w.marks = now
      // One per change, naming both when a fix and answers land together.
      const head = [news.fixes ? t('notify.fixed', { n: news.fixes }) : '', news.answers ? t('notify.answered', { n: news.answers }) : ''].filter(Boolean).join(' · ')
      if (head && !(await looking(w.ws, w.key))) await show(w.ws, head, w.title)
    }).catch((e: unknown) => orca.log(`notify ${file}: ${String(e)}`)))
  const statusSub = orca.events.on('agent.status.changed', (e) => {
    for (const [file, w] of watched) if (inWorkspace(w.ws.id)(e)) void recheck(file, w)
  })
  life.signal.addEventListener('abort', () => statusSub.dispose(), { once: true })

  orca.panels.handle('review.refreshDiff', async ({ workspacePath, base, head }) => {
    const ws = await resolveWorkspace(orca, workspacePath)
    return { files: await gitDiff(ws.path, base, head) }
  })

  orca.panels.handle('delta.snap', async ({ workspacePath }) => ({ snap: await gitSnapshot((await resolveWorkspace(orca, workspacePath)).path) }))
  orca.panels.handle('delta.changes', async ({ workspacePath, snap }) => ({ files: capFiles(await gitChangedSince((await resolveWorkspace(orca, workspacePath)).path, snap)) }))
  orca.panels.handle('checks.pr', async ({ workspacePath, head }) => {
    const r = await ghPrChecks((await resolveWorkspace(orca, workspacePath)).path, head)
    return { available: r.available, ...(r.reason ? { reason: r.reason } : {}), items: r.json ? ghChecks(r.json) : [] }
  })

  orca.panels.handle('file.read', async ({ workspacePath, ref, path }) => {
    const ws = await resolveWorkspace(orca, workspacePath)
    return { text: await gitShow(ws.path, ref, path) }
  })

  // One handoff per review file at a time: a second press joins the first. It ends as `handoff.done`, since
  // waiting for the save can outlast a request.
  const handoffs = new Map<string, Promise<HandoffResult>>()
  const claimed = new Set<string>()
  /** The review file (found by its title and finding ids) and the workspace that holds it. */
  async function reviewFile(title: string, findingIds: string[], workspacePath?: string) {
    const { workspaces } = await orca.host.call('workspace.list')
    const local = workspaces.filter(isLocal)
    const named = workspacePath ? local.filter((w) => trimSlash(w.path) === trimSlash(workspacePath)) : []
    const focused = await resolveWorkspace(orca).then((w) => [w], () => [])
    // The review's own workspace first, then the focused one, then any: the file is found by its title and finding ids.
    const order = [...named, ...focused, ...local]
    const file = await findReviewFile(order.map((w) => w.path), title, findingIds)
    // Not found on this machine: a remote workspace says so instead of "no file".
    if (!file) throw await resolveWorkspace(orca, workspacePath).then(() => new Error(coded('handoff.noFile')), (e: Error) => (codeOf(e.message) === 'workspace.remote' ? e : new Error(coded('handoff.noFile'))))
    const ws = order.filter((w) => file.startsWith(trimSlash(w.path) + '/')).sort((a, b) => b.path.length - a.path.length)[0]
    if (!ws) throw new Error(`no workspace contains ${file}`)
    return { file, ws }
  }
  // Where the editor's file lives, found once when it opens: every later request names this workspace, so
  // moving the focus (to a bot chat, another worktree) never moves the review's git, checks or files.
  orca.panels.handle('review.bind', async ({ title, findingIds, workspacePath }) => {
    const { file, ws } = await reviewFile(title, findingIds, workspacePath)
    if (relative(ws.path, file).startsWith(REVIEWS)) await excludeReviews(ws.path, (m) => orca.log(m))
    return { workspacePath: ws.path }
  })
  // The file's text as it is on disk: the editor puts its tab back to it before the hand-off writes.
  orca.panels.handle('review.diskText', async ({ title, findingIds, workspacePath }) => ({ text: await readFile((await reviewFile(title, findingIds, workspacePath)).file, 'utf8') }))
  orca.panels.handle('review.handoff', async ({ title, findingIds, workspacePath, submitted }, { panel }) => {
    const { file, ws } = await reviewFile(title, findingIds, workspacePath)
    // Idempotent: a double click, a key repeat or a second window never sends twice. Checked and claimed in
    // one tick (no await between), then the same decisions as the recorded hand-off are refused too.
    if (handoffs.has(file) || claimed.has(file)) throw new Error(coded('handoff.duplicate'))
    claimed.add(file)
    try {
      const sub = submitted ? parseReview(submitted.text) : undefined
      const disk = parseReview(await readFile(file, 'utf8').catch(() => ''))
      if (sub?.ok && disk.ok && disk.review.handoff?.key === submissionKey(sub.review)) throw new Error(coded('handoff.duplicate'))
      // Written here, so the agent reads the decisions without ⌘S; always, since the editor already put its tab back.
      if (submitted) {
        await writeSubmitted(file, submitted.text, submitted.base)
        // The dismissals and choices go to the branch's decision ledger now, with HEAD as the decision commit.
        if (sub?.ok) await recordDecisions(ws.path, sub.review).catch((e: Error) => orca.log(`ledger not written: ${e.message}`))
      }
      const fixAgent = await orca.settings.get('fixAgent').then((v) => (typeof v === 'string' && v.trim() ? v.trim() : 'claude'), () => 'claude')
      const to = { panel: panel.id }
      const inFocus = () => resolveWorkspace(orca).then((w) => w.id === ws.id, () => false)
      let waitingOn: string | undefined
      const say = (text: string, wait?: { terminalId: string; agent: string }) => {
        orca.panels.post('handoff.progress', { text, ...(wait ? { terminalId: wait.terminalId } : {}) }, to)
        if (wait) void callFor(ws, (waitingOn = wait.terminalId), t('agent.blocked', { agent: wait.agent }), t('agent.blockedHow'))
      }
      const job = handOff(orca, ws, file, { fixAgent, focused: inFocus, say })
      handoffs.set(file, job)
      void job.catch(() => null).finally(() => release(waitingOn))
      job.then(
        (result) => (orca.log(`handoff ${result.path} → ${result.agent} ${result.terminalId}${result.already ? ' (already)' : ''}`), orca.panels.post('handoff.done', { result }, to)),
        (e: Error) => (orca.log(`handoff failed: ${e.message}`), orca.panels.post('handoff.done', { error: e.message }, to))
      ).finally(() => handoffs.delete(file))
    } finally {
      // From here the in-flight job guards it.
      claimed.delete(file)
    }
    return { file }
  })

  orca.panels.handle('review.focusTerminal', ({ terminalId }) => orca.host.call('terminal.focus', { terminalId }))

  /** Says it on the status item: the command's return text is not shown to the person. */
  const notice = async (text: string, tooltip: string, icon: 'info' | 'bot' | 'warning' | 'refresh', tone: 'neutral' | 'warning' = 'warning') => {
    await orca.host.call('statusBar.update', { id: STATUS_ITEM, text, icon, tone, tooltip, visible: true }).catch((e: Error) => orca.log(`status item not updated: ${e.message}`))
    return `${text}. ${tooltip}`
  }
  /** An agent needs the person: the item says so until its click opens the terminal, and a desktop
   *  notification when they are elsewhere (it can't carry a click action, so it says where to go). */
  async function callFor(ws: Workspace, terminalId: string, head: string, how: string) {
    attention = terminalId
    await notice(head, how, 'warning')
    if (!(await looking(ws))) await orca.host.call('notifications.show', { title: head, body: `${how} (${ws.name})` }).catch((e: Error) => orca.log(`notification not shown: ${e.message}`))
  }

  /** Agent jobs that end in a new review file (a Markdown self-review turned into one, a re-review), by the review id asked for. */
  const jobs = new Map<string, Promise<void>>()
  const exists = (path: string) => stat(path).then(() => true, () => false)
  const fixAgentSetting = () => orca.settings.get('fixAgent').then((v) => (typeof v === 'string' && v.trim() ? v.trim() : 'claude'), () => 'claude')
  /** Gets `prompt` to the agent (deliver's rules), then opens `rel` once the agent has written it. Once per id. */
  async function agentJob(ws: Workspace, id: string, prompt: string, who: Pick<DeliverOptions, 'sessionId' | 'agent' | 'anyLive'>, what: string, o: { busy: () => Promise<string>; opened?: { head: string; review: string }; ended?: (error?: string) => void }) {
    const rel = join(REVIEWS, `${id}.orcareview`)
    const focused = () => resolveWorkspace(orca).then((w) => w.id === ws.id, () => false)
    const fixAgent = await fixAgentSetting()
    let term: string | undefined
    /** Set once the person has been told why it ended (with the way to its terminal). */
    let told = false
    const job = (async () => {
      // An agent writes the review with review_create and then ends its turn: each status change of an
      // agent in the workspace looks at once (the 15 s fallback: see agent-wait.ts).
      // The agent's own terminal too: Orca may not tie its pane to a workspace.
      const waiter = agentWaiter(orca, (e) => inWorkspace(ws.id, term)(e))
      const signal = life.signal
      signal.addEventListener('abort', waiter.dispose)
      try {
        // The session waits for an answer before it can take the prompt: said at once, not after 15 minutes.
        let waitedOn: string | undefined
        const say = (_: string, w?: { terminalId: string; agent: string }) => void (w && callFor(ws, (waitedOn = w.terminalId), t('agent.blocked', { agent: w.agent }), t('agent.blockedHow')))
        const sent = await deliver(orca, ws, prompt, { fixAgent, focused, say, ...who })
        if (waitedOn) release(waitedOn), await o.busy()
        term = sent.terminalId
        const agent = sent.agent
        orca.log(`${what} → ${agent} ${term} (${sent.path}), waiting for ${rel}`)
        /** Says why there is no review yet: the agent's last lines, and its terminal on the item's next click. */
        const tell = async (key: 'agent.stopped' | 'agent.exited' | 'agent.timeout') => {
          const tail = (await tailOf(orca, term!)) || 'none'
          await callFor(ws, term!, t(key, { agent }), t('agent.stoppedHow', { tail }))
          return coded('agent.gaveUp', { what: coded(key, { agent }), how: coded('agent.stoppedHow', { tail }) })
        }
        const giveUp = async (key: 'agent.exited' | 'agent.timeout') => {
          const why = await tell(key)
          told = true
          throw new Error(why)
        }
        // Its state as Orca sees it: seen once (so a missing row means it exited), working since the prompt, idle
        // since when (a queued prompt starts within seconds of the turn before it ending), and what the item says.
        let seen = false
        let worked = false
        let idleAt = 0
        let said: 'blocked' | 'stopped' | undefined
        const unsay = async () => {
          said = undefined
          release(term)
          await o.busy()
        }
        for (const end = Date.now() + 30 * 60_000; Date.now() < end && !signal.aborted; await waiter.next(idleAt && !said ? 5_000 : 15_000)) {
          if (await exists(join(ws.path, rel))) {
            release(term)
            // Asked before the open, which shows the workspace and so would always count as looking.
            const away = o.opened && !(await looking(ws))
            await openInEditor(orca, ws, rel)
            if (away && o.opened) await show(ws, o.opened.head, o.opened.review)
            return
          }
          // A failed look says nothing about the agent.
          const list = await orca.host.call('agents.list', { workspaceId: ws.id }).catch(() => undefined)
          if (!list) continue
          const a = list.agents.find((x) => x.terminalId === term)
          seen ||= !!a
          if (seen && !a) await giveUp('agent.exited')
          if (a?.state === 'blocked') {
            if (said !== 'blocked') await callFor(ws, term, t('agent.blocked', { agent }), t('agent.blockedHow'))
            said = 'blocked'
            continue
          }
          if (a?.state === 'working') {
            worked = true
            idleAt = 0
            if (said) await unsay()
            continue
          }
          if (said === 'blocked') await unsay()
          // Its turn ended without the file: said once, and the wait goes on (the file may still come).
          if (a && worked && !said) {
            idleAt ||= Date.now()
            if (Date.now() - idleAt >= 10_000) (said = 'stopped'), await tell('agent.stopped')
          }
        }
        if (!signal.aborted) await giveUp('agent.timeout')
      } finally {
        signal.removeEventListener('abort', waiter.dispose)
        waiter.dispose()
      }
    })()
    jobs.set(id, job)
    job.then(
      () => o.ended?.(),
      async (e: Error) => {
        orca.log(`${what} failed: ${e.message}`)
        o.ended?.(e.message)
        if (!told) await notice(t('statusbar.failed'), textOf(e.message), 'warning')
      }
    ).finally(() => jobs.delete(id))
  }

  /** Hands a Markdown-only self-review to an agent in `ws` (once per target and head) and opens the review it creates. */
  async function convert(ws: Workspace, md: NonNullable<Awaited<ReturnType<typeof latestSelfMarkdown>>>): Promise<string> {
    const head = (await gitHead(ws.path)).slice(0, 12)
    const id = `self-review-${md.target.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 50)}${head ? `-${head}` : ''}`
    const rel = join(REVIEWS, `${id}.orcareview`)
    const busy = () => notice(t('statusbar.converting'), t('statusbar.convertingHow', { target: md.target }), 'bot', 'neutral')
    if (jobs.has(id)) return busy()
    if (await exists(join(ws.path, rel))) {
      await openInEditor(orca, ws, rel)
      return `Opened ${rel}`
    }
    await agentJob(ws, id, CONVERT_PROMPT(relative(ws.path, md.dir), md.files, id), { anyLive: true }, `self-review ${md.target}`, { busy })
    return busy()
  }

  /** Re-reviews in flight, by the earlier round's file: its editor and the status item say so meanwhile. */
  const again = new Map<string, string>()
  const reviewingNotice = () => notice(t('again.busy'), t('again.busyHow'), 'bot', 'neutral')
  /** 다시 리뷰 요청: the agent session that made `file` reviews HEAD again as a new round (once at a time). */
  async function reviewAgain(ws: Workspace, file: string, panel?: string): Promise<string> {
    const pending = again.get(file)
    if (pending && jobs.has(pending)) return reviewingNotice()
    const parsed = parseReview(await readFile(file, 'utf8'))
    if (!parsed.ok) throw new Error(parsed.errors[0])
    const prev = parsed.review
    const previous = prev.id ?? basename(file).replace(/\.orcareview$/, '')
    // Same base name, the new head: self-review-pr-2042-0118077b9695 → self-review-pr-2042-81dbea94f…, -2, -3 on the same head.
    const stem = previous.replace(/-r\d+$/, '').replace(/-[0-9a-f]{12}$/, '').slice(0, 60)
    const head = (await gitHead(ws.path)).slice(0, 12)
    let id = head ? `${stem}-${head}` : `${stem}-r2`
    for (let n = 2; id === previous || (await exists(join(ws.path, REVIEWS, `${id}.orcareview`))); n++) id = `${stem}-${head || 'r'}-${n}`
    const by = prev.createdBy
    await agentJob(ws, id, AGAIN_PROMPT(file, id, previous), { ...(by?.sessionId ? { sessionId: by.sessionId } : { anyLive: true }), ...(by?.agent ? { agent: by.agent } : {}) }, `re-review ${previous}`, {
      busy: reviewingNotice,
      opened: { head: t('notify.again'), review: prev.title },
      // The editor that asked shows "reviewing again" until told.
      ended: panel ? (error) => orca.panels.post('review.againEnded', error ? { error } : {}, { panel }) : undefined
    })
    again.set(file, id)
    return reviewingNotice()
  }
  orca.panels.handle('review.again', async ({ title, findingIds, workspacePath }, { panel }) => {
    const { file, ws } = await reviewFile(title, findingIds, workspacePath)
    await reviewAgain(ws, file, panel.id)
    return { ok: true as const }
  })
  /** The file's round is over: the next click asks for a new one. */
  const doneRound = async (file: string) => {
    const r = parseReview(await readFile(file, 'utf8').catch(() => ''))
    return r.ok && roundDone(r.review)
  }

  // The status item: back to the open review (its tab, the next finding to decide), else the focused
  // workspace's newest review anywhere in it, else a visible notice. Every outcome shows on the item.
  async function openLatest(): Promise<string> {
    // An agent that needs the person (it waits for input, or stopped without its review): its terminal first.
    if (attention) {
      const terminalId = attention
      release(terminalId)
      if (await orca.host.call('terminal.focus', { terminalId }).then(() => true, () => false)) return 'Showing the agent terminal'
    }
    // A bot chat or nothing has the focus: no workspace to look in. Nothing below leaves the focused one.
    const ws = await resolveWorkspace(orca).catch((e: Error) => e)
    if (ws instanceof Error) return codeOf(ws.message) === 'workspace.remote' ? notice(t('statusbar.remote'), textOf(ws.message), 'info') : notice(t('statusbar.noWorkspace'), t('statusbar.noWorkspaceHow'), 'info')
    // An open review editor whose file is in the focused workspace: back to it and its next finding.
    for (const r of fresh()) {
      if (r.review.workspacePath && !inside(r.review.workspacePath, ws)) continue
      const file = await findReviewFile([ws.path], r.review.title, r.review.findingIds)
      if (!file) continue
      if (await doneRound(file)) return reviewAgain(ws, file)
      await openInEditor(orca, ws, relative(ws.path, file))
      orca.panels.post('review.focusNext', {}, { panel: r.panel })
      return `Showing ${relative(ws.path, file)}`
    }
    const newest = await newestReviewFile(ws.path)
    const newestAt = newest ? (await stat(newest)).mtimeMs : 0
    // A self-review newer than every review: a report is imported once per report and head; Markdown only goes to an agent.
    const report = await latestSelfReport(ws.path)
    const md = await latestSelfMarkdown(ws.path)
    if (md && md.t > newestAt && md.t > (report?.t ?? 0)) return convert(ws, md)
    if (report && report.t > newestAt) {
      const opened = await openReport(orca, ws, report.file).catch((e: Error) => (orca.log(`self-review import failed: ${e.message}`), undefined))
      if (opened) return opened
    }
    if (newest) {
      await openInEditor(orca, ws, relative(ws.path, newest))
      // Nothing newer than a finished round: it opens, and the item offers the next round (its next click).
      if (await doneRound(newest)) return notice(t('again.offer'), t('again.offerHow'), 'refresh', 'neutral')
      return `Opened ${relative(ws.path, newest)}`
    }
    // No review of its own: the branch's GitHub PR opens as a GitHub-only review.
    const pr = await branchPrOf(ws.path)
    if (pr) return `Opened ${await openPullRequest(orca, ghDeps, pr, ws.path)}`
    return notice(t('statusbar.none'), t(ws.kind === 'folder' ? 'statusbar.noneFolder' : 'statusbar.noneHow'), 'info')
  }
  // Orca's own create (its worktree palette's smart create from a PR, the CLI, a plugin): the PR's review opens.
  orca.hooks.on('workspace.create.after', (e) => {
    void openCreatedPr(orca, ghDeps, e, autoOpened).then(
      (rel) => rel && orca.log(`opened ${rel} for the new workspace ${e.path}`),
      (x: Error) => orca.log(`auto-open for ${e.path} failed: ${x.message}`)
    )
  })

  orca.commands.register('review.openLatest', () =>
    openLatest().catch((e: Error) => (orca.log(`open latest failed: ${e.message}`), notice(t('statusbar.failed'), textOf(e.message), 'warning')))
  )

  // Verdict: open pull request…: a URL argument opens it at once; from the palette (no argument) a small
  // form opens in the review editor, where the URL is pasted.
  orca.commands.register('review.openPr', async (args) => {
    const url = typeof args === 'string' ? args : typeof (args as { url?: unknown } | null)?.url === 'string' ? (args as { url: string }).url : ''
    try {
      const ws = await resolveWorkspace(orca)
      const ref = url ? await resolvePrInput(url, async () => ws.path).catch((e: Error) => e) : undefined
      if (ref instanceof Error) return notice(textOf(ref.message), url, 'warning')
      if (ref) return `Opened ${await openPullRequest(orca, ghDeps, ref, ws.path)}`
      const rel = join(REVIEWS, 'open-pull-request.orcareview')
      await mkdir(join(ws.path, REVIEWS), { recursive: true })
      await writeFile(join(ws.path, rel), JSON.stringify({ verdict: 'open-pull-request' }) + '\n')
      await openInEditor(orca, ws, rel)
      return `Opened ${rel}`
    } catch (e) {
      orca.log(`open pull request failed: ${(e as Error).message}`)
      return notice(t('statusbar.failed'), textOf((e as Error).message), 'warning')
    }
  })

  orca.commands.register('review.finish', () => {
    orca.panels.post('review.finish', {})
    return 'Showing the finish screen in the open review'
  })
}
