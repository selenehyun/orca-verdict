// 리뷰 스킬: review skills the person runs from the review screen. The agent session reports which skills it
// can invoke (review_skills_report), and runs the chosen ones one at a time in that session: each finishes
// with review_skill_done, whose result names the next one. Both live in the review file, written only by
// the MCP tools and the worker, so every open editor sees them through its outside-write merge.

import { MCP_NAME } from './build.mjs'
import { coded, codeOf } from './i18n'
import { QUOTED, quoted } from './pr-digest'
/** `userOnly`: found in a skill folder with disable-model-invocation (scanSkills in src/agent-session.ts): the model cannot
 *  call it, so Verdict types /name into the session as a person would. */
export type Skill = { name: string; description: string; userOnly?: true }
/** What the session reported; `session` is the terminal Verdict asked, so another session asks again. */
export type SkillList = { session: string; at: string; list: Skill[] }
export type SkillStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
/** `typed`: a user-only skill, started by typing /name (the worker's driver, driveRun below).
 *  `id`: this run's, in its review_skill_done calls, so a late report from a cancelled run of the same skill ends nothing. */
export type SkillRun = { session: string; id?: string; items: SkillItem[] }
/** `note`: why it failed, or, while it runs, what it waits for.
 *  `verdict`, `notChecked`: what the agent said at its end (review_skill_done), apart from the review's own lines.
 *  `had`: the findings in the review when it started, while nothing the agent sent makes the count doubtful.
 *  `none`: it is done and certainly added no finding. Absent: it did, or nobody can tell (an older Verdict drops both). */
type SkillItem = { name: string; status: SkillStatus; typed?: true; note?: string; had?: number; none?: true } & SkillSaid
export type SkillSaid = { verdict?: string; notChecked?: string }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const STATUSES: readonly SkillStatus[] = ['queued', 'running', 'done', 'failed', 'cancelled']
const NAME_MAX = 120
const DESC_MAX = 300
export const SAID_MAX = 500
/** Text as it may reach an agent's terminal, where a control character is a key press: prompts quote diff lines,
 *  paths and names from the repo. Line breaks stay (as \n, never Enter), a tab becomes spaces, the rest shows as �. */
export const typable = (text: string) => text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '�')

/** The agent's closing lines, each on one line and cut to SAID_MAX; anything else is left out, never refused. */
function saidOf(raw: { verdict?: unknown; notChecked?: unknown }): SkillSaid {
  const out: SkillSaid = {}
  for (const k of ['verdict', 'notChecked'] as const) {
    const v = raw[k]
    const chars = typeof v === 'string' ? [...typable(v).replace(/\s+/g, ' ').trim()] : []
    if (chars.length) out[k] = chars.length > SAID_MAX ? `${chars.slice(0, SAID_MAX - 1).join('')}…` : chars.join('')
  }
  return out
}

const oneLine = (v: string) => typable(v) === v && !v.includes('\n')
const isName = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= NAME_MAX && oneLine(v) && !/[`"]/.test(v)
export const isSession = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 200 && oneLine(v) && !v.includes('"')

/** The reported skills, checked; a string says what is wrong. Duplicate names keep the first. */
export function skillsOf(raw: unknown): Skill[] | string {
  if (!Array.isArray(raw) || raw.length > 100) return 'expected an array of at most 100 { name, description }'
  const out: Skill[] = []
  for (const [i, s] of raw.entries()) {
    const name = isObj(s) && typeof s.name === 'string' ? s.name.trim() : undefined
    if (!isName(name)) return `[${i}].name: a skill name (at most ${NAME_MAX} characters, no quotes or control characters)`
    const description = typeof (s as Obj).description === 'string' ? ((s as Obj).description as string).trim().split('\n')[0].slice(0, DESC_MAX) : ''
    if (!out.some((x) => x.name === name)) out.push({ name, description })
  }
  return out
}

export function parseSkillList(raw: unknown): SkillList | string {
  if (!isObj(raw) || !isSession(raw.session) || typeof raw.at !== 'string') return 'expected { session, at, list }'
  const list = skillsOf(raw.list)
  return typeof list === 'string' ? `list${list}` : { session: raw.session, at: raw.at, list }
}

export function parseSkillRun(raw: unknown): SkillRun | string {
  if (!isObj(raw) || !isSession(raw.session) || !Array.isArray(raw.items)) return 'expected { session, items: [{ name, status }] }'
  const items: SkillRun['items'] = []
  for (const [i, x] of raw.items.entries()) {
    if (!isObj(x) || !isName(x.name) || !STATUSES.includes(x.status as SkillStatus)) return `items[${i}]: expected { name, status: ${STATUSES.join('|')} }`
    items.push({ name: x.name, status: x.status as SkillStatus, ...(x.typed === true ? { typed: true as const } : {}), ...(typeof x.note === 'string' && x.note.trim() ? { note: x.note.slice(0, 300) } : {}), ...(x.status === 'done' ? saidOf(x) : {}), ...(Number.isInteger(x.had) ? { had: x.had as number } : {}), ...(x.status === 'done' && x.none === true ? { none: true as const } : {}) })
  }
  return { session: raw.session, ...(typeof raw.id === 'string' && /^[a-z0-9]{1,20}$/.test(raw.id) ? { id: raw.id } : {}), items }
}

type WithRun = { skillRun?: SkillRun; findings?: { skill?: string }[] }
export const runningSkill = (r: WithRun) => r.skillRun?.items.find((x) => x.status === 'running')
/** Still going: one running, or some queued. */
export const runActive = (r: WithRun) => !!r.skillRun?.items.some((x) => x.status === 'running' || x.status === 'queued')

/** A run's id: chosen before the run is written, so the driver's saved record and the file name the same run. */
export const newRunId = () => Math.random().toString(36).slice(2).padEnd(8, '0').slice(0, 8)
/** The findings a skill starts with. */
const had = (r: WithRun) => (r.findings ? { had: r.findings.length } : {})
/** A new run: the first skill runs now, the rest wait. Refused while one is still going. */
export function startRun<R extends WithRun>(r: R, session: string, names: string[], typed: string[] = [], id = newRunId()): R | string {
  if (runActive(r)) return 'a skill run is still going; cancel it first'
  if (!isSession(session)) return 'session: the terminal the skills run in'
  const uniq = [...new Set(names)]
  // Not in isName: a saved review with such a name still opens.
  if (!uniq.length || uniq.some((n) => !isName(n) || /[\p{Cf}\p{Zl}\p{Zp}]/u.test(n))) return 'names: one or more skill names'
  return { ...r, skillRun: { session, id, items: uniq.map((name, i) => ({ name, status: i ? 'queued' : 'running', ...(i ? {} : had(r)), ...(typed.includes(name) ? { typed: true as const } : {}) })) } }
}

const noted = ({ note: _was, ...x }: SkillItem, note?: string): SkillItem => ({ ...x, ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}) })
/** Says on the running skill `name` what it waits for (undefined: it goes on). */
export const holdSkill = <R extends WithRun>(r: R, name: string, note?: string, run?: string): R =>
  !r.skillRun || (run && run !== r.skillRun.id) ? r : { ...r, skillRun: { ...r.skillRun, items: r.skillRun.items.map((x) => (x.name === name && x.status === 'running' ? noted(x, note) : x)) } }

/** The agent sent findings (or a report that failed) under the name `skill`, or none: whatever became of them (added,
 *  dropped, refused), the skill they may be of can no longer be said to have found nothing. */
export function sentFindings<R extends WithRun>(r: R, skill: unknown): R {
  const items = r.skillRun?.items ?? []
  const nobody = !items.some((x) => x.name === skill)
  const doubted = (x: SkillItem) => (x.had !== undefined || x.none) && (nobody || x.status === 'running' || x.name === skill)
  return items.some(doubted) ? { ...r, skillRun: { ...r.skillRun!, items: items.map((x) => (doubted(x) ? { ...x, had: undefined, none: undefined } : x)) } } : r
}

/** Everything not finished is dropped, the running one too (a stuck agent must not keep the run open);
 *  its findings still come in, and its review_skill_done just ends the chain. */
export function cancelRun<R extends WithRun>(r: R): R {
  if (!r.skillRun) return r
  return { ...r, skillRun: { ...r.skillRun, items: r.skillRun.items.map((x) => (x.status === 'queued' || x.status === 'running' ? { ...noted(x), status: 'cancelled' as const } : x)) } }
}

/** Run `run`, which no saved record says what was sent of (the driver's record is lost): it ends here and is never sent
 *  again, its running skill failed with why, the queued ones cancelled. The person runs it again. */
export function endLostRun<R extends WithRun>(r: R, run: string | undefined, note: string): R {
  if (!r.skillRun || (r.skillRun.id ?? '') !== (run ?? '')) return r
  return { ...r, skillRun: { ...r.skillRun, items: r.skillRun.items.map((x) => (x.status === 'running' ? { ...noted(x, note), status: 'failed' as const } : x.status === 'queued' ? { ...noted(x), status: 'cancelled' as const } : x)) } }
}

/** `name` finished: marked, and the next queued one starts.
 *  `note`: why it failed (the agent's reason, or what the driver saw), shown on its chip.
 *  `said`: the agent's closing lines, kept when it is done.
 *  `run` left out ends only a run that has no id (started by an older build): with one, the report may be an earlier run's.
 *  The refusal never names the id, or a stale report would be sent again with it. */
export function finishSkill<R extends WithRun>(r: R, name: string, status: 'done' | 'failed', note?: string, run?: string, said: { verdict?: unknown; notChecked?: unknown } = {}): { review: R; next?: string; nextTyped?: true } | string {
  if (run && run !== r.skillRun?.id) return { review: r }
  const items = r.skillRun?.items ?? []
  const at = items.findIndex((x) => x.name === name && x.status === 'running')
  if (at < 0 && items.some((x) => x.name === name && x.status === 'cancelled')) return { review: r }
  if (at < 0) return `${name} is not running in this review (running: ${runningSkill(r)?.name ?? 'none'})`
  if (!run && r.skillRun?.id) return `run: required for ${name}; pass the run id from the prompt that asked for this skill. If that prompt named none, it was for an earlier run: stop here`
  const nextAt = items.findIndex((x) => x.status === 'queued')
  const { had: before, ...ended } = items[at]
  // An import still on its way may bring findings yet.
  const none = status === 'done' && before !== undefined && before === r.findings?.length && !r.findings.some((f) => f.skill === name) && codeOf(ended.note) !== 'skills.importing'
  const next = items.map((x, i) => (i === at ? { ...noted(ended, note), status, ...(status === 'done' ? saidOf(said) : {}), ...(none ? { none: true as const } : {}) } : i === nextAt ? { ...x, status: 'running' as const, ...had(r) } : x))
  return { review: { ...r, skillRun: { ...r.skillRun!, items: next } }, ...(nextAt >= 0 ? { next: items[nextAt].name, ...(items[nextAt].typed ? { nextTyped: true as const } : {}) } : {}) }
}

/** The agent's report (its descriptions win), then the skill folders' review skills it did not report.
 *  User-only comes from the SKILL.md alone: an agent may name a skill it cannot invoke. */
export function mergeSkills(reported: Skill[] | undefined, scanned: Skill[]): Skill[] {
  const userOnly = new Set(scanned.filter((s) => s.userOnly).map((s) => s.name))
  const base: Skill[] = (reported ?? []).map(({ name, description }) => ({ name, description, ...(userOnly.has(name) ? { userOnly: true as const } : {}) }))
  return [...base, ...scanned.filter((s) => !base.some((x) => x.name === s.name))]
}

/** The review's place as the MCP tools take it, and its id, which they refuse another review by; `workspace` when the review is not in the agent's own. */
const at = (path: string, review?: string, workspace?: string, key = 'path') => `${workspace ? `workspace: ${quoted(workspace)}, ` : ''}${key}: ${quoted(path)}${review ? `, review: "${review}"` : ''}`
const doneCall = (path: string, name: string, review?: string, workspace?: string, run?: string) => `review_skill_done { ${at(path, review, workspace)}, name: ${quoted(name)}${run ? `, run: "${run}"` : ''}, status: "done", verdict, notChecked }`
/** What those two are for; without them the skill still ends well. */
export const SAID_HOW = 'verdict is the skill\'s conclusion and notChecked what it could not check, each one or two sentences in the user\'s language (leave out one that has nothing to say); Verdict shows both on the review. Anything worth knowing that is not a finding belongs in verdict.'

/** Asks the session for its review skills (sent through deliver()). */
export const askSkillsPrompt = (path: string, session: string, review?: string, workspace?: string) =>
  [
    '[Verdict] List the review skills you can invoke in this session: built-in, user, project and plugin skills that review code (code review, security review, simplify, ...), only ones you can actually run.',
    `Report them with the ${MCP_NAME} MCP tool review_skills_report { ${at(path, review, workspace)}, session: "${session}", skills: [{ name, description }] } (name as you invoke it; description one line, in the user's language). ${QUOTED}`,
    `If review_skills_report is missing, tell the user in their language: In Orca Settings → MCP Servers, enable ${MCP_NAME} for this agent and workspace. Start a fresh agent terminal from this Orca workspace. In Claude Code, confirm ${MCP_NAME} is connected with /mcp. Then return to Review skills and click Refresh. Use only the server named here for this file.`,
    'Do not run any skills. If the report succeeds, no chat reply is needed.'
  ].join(' ')

/** After a typed /name finished: its report goes into the review, then review_skill_done. */
export const importPrompt = (path: string, name: string, review?: string, workspace?: string, run?: string) =>
  [
    `[Verdict] The skill ${quoted(name)} you just ran has finished. ${QUOTED} Put the findings it reported into the review at ${quoted(path)}:`,
    `review_import { ${at(path, review, workspace, 'into')}, skill: ${quoted(name)}, data (its findings or report), repo } or review_create { ${at(path, review, workspace, 'into')}, skill: ${quoted(name)}, findings }.`,
    `Then call ${doneCall(path, name, review, workspace, run)}. ${SAID_HOW} If it produced no report (it refused or stopped early), call it with the same name and run, status "failed" and a reason; never import an earlier report instead. Do not change code.`
  ].join(' ')

/** Runs one skill and says how to report it; review_skill_done returns the next one's prompt. */
export const runSkillPrompt = (path: string, name: string, review?: string, workspace?: string, run?: string) =>
  [
    `[Verdict] Run the review skill ${quoted(name)} on the change of the review at ${quoted(path)} (its repo base...head, or its files), reviewing only, without changing code. ${QUOTED}`,
    `Put its findings into that review: review_import { ${at(path, review, workspace, 'into')}, skill: ${quoted(name)}, data, repo } for a code-review findings array or report, or review_create { ${at(path, review, workspace, 'into')}, skill: ${quoted(name)}, title, findings } (into keeps the review's diff; repo and files are not needed).`,
    `When it has finished, also with no findings, call ${doneCall(path, name, review, workspace, run)}. ${SAID_HOW}`,
    `If you cannot invoke ${quoted(name)} (not in your skill list, or it refuses to run), call review_skill_done with the same name and run, status "failed" and a reason saying why. Never put an earlier report or other results in its place.`,
    'Its result names the next skill to run, if any; run nothing else.'
  ].join(' ')

// ---- no session yet: a one-shot `claude -p` in the review's workspace reports the skills it can invoke.
// The director cannot: it runs with --setting-sources '' and --disable-slash-commands, so it sees no skills.
const LIST_SCHEMA = { type: 'object', properties: { skills: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' } }, required: ['name', 'description'] } } }, required: ['skills'] }
/** Only the Skill tool (its listing carries the user and plugin skills), no MCP, nothing persisted, no hooks and
 *  only the user's settings: it runs when a review opens, and a checkout's own settings (hooks, env, apiKeyHelper,
 *  permissions) must not apply without the person. Its project skills come from skills.scan instead. */
export const listArgs = (model: string, effort: string, locale: string) => [
  '-p',
  '--model', model,
  '--effort', effort,
  '--output-format', 'json',
  '--tools', 'Skill',
  '--strict-mcp-config',
  '--no-session-persistence',
  '--settings', '{"disableAllHooks":true}',
  '--setting-sources', 'user',
  '--json-schema', JSON.stringify(LIST_SCHEMA),
  `List the review skills you can invoke: skills in your Skill tool list that review code (code review, security review, simplify, quality or PR review). Do not invoke any. description: one line in the language of the locale ${locale}.`
]
/** The CLI's json result: the skills, or why there are none, and the call's raw result (a failed one costs too). */
export function parseListOutput(stdout: string): { list: Skill[] | string; result?: Record<string, unknown> } {
  let result: unknown
  try {
    result = JSON.parse(stdout)
  } catch {
    // not JSON: said below
  }
  if (!isObj(result)) return { list: `not JSON: ${stdout.slice(0, 120)}` }
  if (result.is_error) return { list: String(result.result ?? 'the call failed').slice(0, 200), result }
  const out = result.structured_output
  const list = skillsOf(isObj(out) ? out.skills : undefined)
  return { list: typeof list === 'string' ? `skills${list}` : list, result }
}

// ---------- skill-driver ----------
// Drives a skill run, one driver per run, until none is running. A typed (user-only) skill: wait until the session is idle,
// type /name as a person would, wait for the agent to work and finish (its status, polled), then ask it to import the report
// and call review_skill_done. A skill the agent invokes itself gets its prompt here when nothing else gives it (the run's
// first, or after one that failed); else review_skill_done named it and the driver only watches.
// Nothing here moves Orca's focus: a text waits until the session's workspace is in focus, and the chip says so.
// Any step that cannot go on (the session is gone, it never starts, time is up, a host call fails) marks
// that skill failed, so the run never stays running with nobody driving it.
/** The last text the driver sent: a typed skill's /name, the import request after it, or an untyped skill's prompt. */
export type Sent = { name: string; run?: string; what: 'name' | 'import' | 'prompt'; /** When (ms). */ at: number }
export type DriverDeps = {
  /** The review's run as it is on disk now (undefined: the file is gone or unreadable). */
  run(): Promise<SkillRun | undefined>
  /** The session's agent state (working, blocked, waiting, done), `starting` until it has one, undefined when it is gone. */
  state(session: string): Promise<string | undefined>
  /** The session's workspace is Orca's focused one: Orca types only there. */
  focused(): Promise<boolean>
  /** Shows on the chip that the skill waits for that focus, or no longer does. */
  hold(name: string, on: boolean, run?: string): Promise<void>
  /** The three texts. Each reads the session's state again right before typing (typeInto in src/handoff.ts) and rejects with
   *  handoff.agentBusy, nothing typed, when the agent no longer takes it or `still` (asked after that read) says no. An error
   *  known to have typed nothing carries `untyped`. */
  type(session: string, text: string, still: () => Promise<boolean>): Promise<void>
  followUp(session: string, name: string, run: string | undefined, still: () => Promise<boolean>): Promise<void>
  prompt(session: string, name: string, run: string | undefined, still: () => Promise<boolean>): Promise<void>
  /** The untyped skill whose prompt is the driver's to send (`sent` says whether it went). */
  owes(name: string, run?: string): boolean
  /** Kept outside the worker, so a driver that takes a run over never sends a text twice. `mark` comes before the text, and
   *  takes it back (the one before, if any) when Orca refused it. */
  sent(): Sent | undefined
  mark(sent: Sent | undefined): Promise<void>
  /** When the session's agent entered its state (ms): after `sent.at`, it worked on that text. */
  stateAt(session: string): Promise<number | undefined>
  /** Marks `name` of run `run` failed with why (a coded text, shown on its chip), and starts the next one as review_skill_done would. */
  fail(name: string, why: string, run?: string): Promise<void>
  sleep(ms: number): Promise<void>
  /** A wait nothing cuts short (sleep may end early on an agent event). */
  pause(ms: number): Promise<void>
  now(): number
}
/** maxMs: per skill, from when it starts running (waiting for the person to open its workspace does not count). */
export const DRIVE = { pollMs: 2000, startMs: 60_000, maxMs: 2 * 60 * 60_000 }
/** Ready for a prompt. Orca's `waiting` is a permission, question or elicitation prompt on screen, like `blocked`
 *  (which of the two shows depends on the agent): typing there would answer it. */
export const IDLE = new Set(['done'])
export const ASKS = new Set(['blocked', 'waiting'])

export async function driveRun(d: DriverDeps, o = DRIVE): Promise<void> {
  const running = async () => {
    const run = await d.run()
    const item = run && runningSkill({ skillRun: run })
    return item && run ? { ...item, session: run.session, run: run.id } : undefined
  }
  /** Still the same skill of the same run (a new run of the same skill is another). */
  const same = (x: { name: string; run?: string } | undefined, item: { name: string; run?: string }) => x?.name === item.name && x.run === item.run
  for (;;) {
    const item = await running()
    if (!item) return
    let t0 = d.now()
    /** Until `name` is no longer the running skill (true from `also` ends it early); throws when time is up. */
    const until = async (also: () => Promise<boolean>) => {
      for (;;) {
        if (!same(await running(), item)) return false
        if (await also()) return true
        if (d.now() - t0 > o.maxMs) throw new Error(coded('skills.fail.timeout'))
        await d.sleep(o.pollMs)
      }
    }
    const look = async () => {
      const s = await d.state(item.session)
      if (s === undefined) throw new Error(coded('skills.fail.gone'))
      return s
    }
    /** The next text can go: the agent takes it (`ok`) and its workspace is in focus. Said on the chip from the second look:
     *  Orca may still be showing the workspace the person just ran this in. */
    let away = 0
    const clear = async (ok: boolean) => {
      if (!ok && away < 2) return false
      const here = await d.focused()
      if (here ? away > 1 : away === 1) await d.hold(item.name, !here, item.run)
      away = here ? 0 : away + 1
      if (ok && !here) t0 = d.now()
      return ok && here
    }
    /** Sends once `when` agrees; undefined when another skill runs by then. Refused because the agent does not take it any more
     *  (it asks the person, say) or the person just left the workspace: it waits for `when` again. */
    const send = async (what: Sent['what'], when: () => Promise<boolean>, go: (still: () => Promise<boolean>) => Promise<void>) => {
      for (;;) {
        if (!(await when())) return undefined
        const was = d.sent()
        const at = d.now()
        await d.mark({ name: item.name, ...(item.run ? { run: item.run } : {}), what, at })
        // Cancelled (or ended) while the mark was saved: nothing goes, and the mark is taken back.
        // A take-back that is not saved leaves a mark of a text never sent: it is never sent again, nothing more.
        const takeBack = () => d.mark(was).catch(() => undefined)
        const still = async () => same(await running(), item)
        if (!(await still())) return void (await takeBack())
        try {
          await go(still)
          return at
        } catch (e) {
          // Nobody knows whether it was typed: the mark stays, so it is never sent again, and the skill ends with why.
          if (!(e as { untyped?: true }).untyped) throw e
          await takeBack()
          if (codeOf((e as Error).message) !== 'handoff.agentBusy' && (await d.focused())) throw e
        }
      }
    }
    /** Until the agent worked on the text sent at `at`, is idle again, and `done` agrees. */
    const turn = (at: number, done: () => Promise<boolean>) => {
      const began = d.now()
      let worked = false
      return until(async () => {
        const s = await look()
        // A prompt on screen (a permission for the skill) means it started too.
        if (s === 'working' || ASKS.has(s) || (IDLE.has(s) && ((await d.stateAt(item.session)) ?? 0) > at)) worked = true
        else if (!worked && d.now() - began > o.startMs) throw new Error(coded('skills.fail.notStarted'))
        return worked && IDLE.has(s) && done()
      })
    }
    try {
      if (item.note) await d.hold(item.name, false, item.run) // left by a worker that is gone
      // Sent by a worker that is gone: this one goes on from there instead of sending it again.
      const before = d.sent()
      const last = same(before, item) ? before : undefined
      if (!item.typed) {
        let at = last?.at
        if (at === undefined && d.owes(item.name, item.run)) {
          // A working agent queues it.
          at = await send('prompt', () => until(async () => look().then((s) => clear(IDLE.has(s) || s === 'working'))), (still) => d.prompt(item.session, item.name, item.run, still))
          if (at === undefined) continue
        }
        // Until review_skill_done ends it, or the session closes.
        await (at === undefined ? until(async () => (await look(), false)) : turn(at, async () => false))
        continue
      }
      let at = last?.at
      if (at === undefined) {
        // Typed into a working agent it would queue as text; it starts once the session is idle.
        at = await send('name', () => until(async () => look().then((s) => clear(IDLE.has(s)))), (still) => d.type(item.session, `/${item.name}`, still))
        if (at === undefined) continue
      }
      if (last?.what !== 'import') {
        const typedAt = at
        at = await send('import', () => turn(typedAt, () => clear(true)), (still) => d.followUp(item.session, item.name, item.run, still))
        if (at === undefined) continue
      }
      // Only done ends the import turn (waiting may be a permission prompt for review_import itself).
      // Done without review_skill_done: the skill refused to run, say.
      if (!(await turn(at, async () => true))) continue
      // A grace for review_skill_done, which lands after the turn ends: a status event says nothing about it.
      await d.pause(o.pollMs)
      if (same(await running(), item)) throw new Error(coded('skills.fail.noDone'))
    } catch (e) {
      await d.fail(item.name, (e as Error).message, item.run)
    }
  }
}
