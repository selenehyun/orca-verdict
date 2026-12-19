// "에이전트 열기" and "질문" through a real agent session: the Orca workspace for this review (checkout:
// the review's own; a PR opened by URL: a local workspace of that repo, on the PR's branch when there is
// one), its live agent focused, else a new one launched. Questions go through deliver() (src/handoff.ts):
// the live session first (queued while it works, held while it is blocked), then resume, then launch.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { sessionHasReply, sweep, takeReplies } from './ask-reply'
import { deliver, findReviewFile } from './handoff'
import { agentWaiter, inWorkspace } from './agent-wait'
import { askSkillsPrompt, cancelRun, finishSkill, importPrompt, runSkillPrompt, startRun } from './skills'
import { driveRun, DRIVE } from './skill-driver'
import { scanSkills } from './skill-scan'
import { readFile } from 'node:fs/promises'
import { parseReview } from './format'
import { updateReview } from '../mcp/tools'
import type { SkillsWhere } from './protocol'
import { resolveAgent } from './agents'
import { coded, codeOf } from './i18n'

type Ws = { id: string; name: string; path: string; branch?: string | null }
type Deps = { resolveWorkspace: (path?: string) => Promise<Ws> }
export type SessionAgent = { terminalId: string; agent: string; state: string }

/** Every remote of the folder as [name, url] (a fork checkout has the PR's repo as upstream, not origin). */
const remotesOf = (cwd: string) =>
  new Promise<string[][]>((resolve) => execFile('git', ['-C', cwd, 'remote', '-v'], (e, out) => resolve(e ? [] : String(out).split('\n').map((l) => l.split(/\s+/)).filter((r) => r[1]))))
/** `git@github.com:o/r.git`, `https://github.com/o/r(.git)` → `o/r` (lower case). */
export const repoOfRemote = (url: string) => /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(url)?.[1].toLowerCase()

/** The workspace a PR belongs to: same repo (any remote), the PR's head branch preferred. */
export async function workspaceForPr(orca: OrcaWorkerApi, repo: string, branch?: string): Promise<Ws | undefined> {
  const { workspaces } = await orca.host.call('workspace.list')
  const local = workspaces.filter((w) => w.hostId === 'local' || w.hostId === null)
  // Every folder's remotes at once: one git call per workspace, in sequence, held up each 질문 and 실행.
  // shortcut: one git process per workspace at once, unbounded; cap it if people keep dozens of workspaces.
  const remotes = await Promise.all(local.map((w) => remotesOf(w.path)))
  const same: (Ws & { origin: boolean })[] = []
  local.forEach((w, i) => {
    const hits = remotes[i].filter(([, u]) => repoOfRemote(u) === repo.toLowerCase())
    if (hits.length) same.push({ ...w, origin: hits.some(([n]) => n === 'origin') })
  })
  return same.find((w) => branch && w.branch?.replace(/^refs\/heads\//, '') === branch) ?? same.find((w) => w.origin) ?? same[0]
}

/** A remote (SSH, runtime) workspace that looks like the repo's (its project or its folder named after it): Verdict can't read its git from here, so the refusal names it instead of saying there is none. */
async function remoteFor(orca: OrcaWorkerApi, name: string): Promise<string | undefined> {
  const n = name.toLowerCase()
  const { workspaces } = await orca.host.call('workspace.list')
  return workspaces.find((w) => w.hostId !== 'local' && w.hostId !== null && (w.project?.toLowerCase() === n || w.path.toLowerCase().split(/[\\/]/).at(-1) === n))?.name
}

const IDLE = new Set(['done', 'waiting'])
async function liveAgent(orca: OrcaWorkerApi, ws: Ws): Promise<SessionAgent | undefined> {
  const live = (await orca.host.call('agents.list', { workspaceId: ws.id })).agents.filter((a) => a.terminalId)
  const a = live.sort((x, y) => Number(IDLE.has(y.state)) - Number(IDLE.has(x.state)) || y.stateStartedAt - x.stateStartedAt)[0]
  return a ? { terminalId: a.terminalId!, agent: a.agent ?? 'agent', state: a.state } : undefined
}

export const SESSION_PROMPT = (pr: string) =>
  [
    `You are helping a person review ${pr} in Verdict (Orca).`,
    'They will send questions here, each with the code or comment they are looking at. Answer briefly, citing file:line.',
    'Do not change code, commit, push or post anything to GitHub unless they ask in this terminal.'
  ].join(' ')

export function sessionRequests(orca: OrcaWorkerApi, deps: Deps) {
  const place = async (workspacePath?: string, github?: { owner: string; repo: string; headRef?: string }): Promise<Ws> => {
    if (!github) return deps.resolveWorkspace(workspacePath)
    const ws = await workspaceForPr(orca, `${github.owner}/${github.repo}`, github.headRef)
    if (!ws) throw new Error(coded('agent.noWorkspace', { repo: `${github.owner}/${github.repo}`, remote: (await remoteFor(orca, github.repo).catch(() => undefined)) ?? 'none' }))
    return ws
  }
  // The agent waits for an answer in its terminal (typing there would answer its prompt): the person is taken there.
  const unblock = async (e: unknown): Promise<never> => {
    const b = e as Error & { terminalId?: string; agent?: string }
    if (codeOf(b.message) !== 'handoff.agentBusy' || !b.terminalId) throw e
    const agent = b.agent ?? 'agent'
    const shown = await orca.host.call('terminal.focus', { terminalId: b.terminalId }).then(() => true, () => false)
    throw new Error(shown ? coded('agent.blockedAsk', { agent }) : coded('agent.gaveUp', { what: coded('agent.blocked', { agent }), how: coded('agent.blockedHow') }))
  }

  orca.panels.handle('agent.attach', async ({ workspacePath, github, start, pr }) => {
    const ws = await place(workspacePath, github)
    const live = await liveAgent(orca, ws)
    if (live || !start) {
      if (live && start) await orca.host.call('terminal.focus', { terminalId: live.terminalId })
      return { workspace: { id: ws.id, name: ws.name }, ...(live ? { agent: live } : {}) }
    }
    const runner = resolveAgent(await orca.settings.get('agentRunner').catch(() => undefined), 'explain').agent
    const { terminalId } = await orca.host.call('agent.launch', { workspaceId: ws.id, agent: runner, prompt: SESSION_PROMPT(pr ?? ws.name) })
    return { workspace: { id: ws.id, name: ws.name }, agent: { terminalId, agent: runner, state: 'working' }, launched: true }
  })

  // A question with its context, to the session (never a second mechanism: deliver's live-first rules).
  orca.panels.handle('agent.ask', async ({ workspacePath, github, prompt, review, findingId }) => {
    const ws = await place(workspacePath, github)
    // Orca types into terminals of the focused workspace only: show it first (the person pressed 질문).
    // The review file and the runner setting are looked up meanwhile; deliver still comes after all three.
    const [file, runner] = await Promise.all([
      review && findingId ? findReviewFile([ws.path, ...(workspacePath ? [workspacePath] : [])], review.title, review.findingIds).catch(() => undefined) : undefined,
      orca.settings.get('agentRunner').catch(() => undefined),
      orca.host.call('workspace.open', { workspaceId: ws.id })
    ])
    const text = file ? `${prompt} Then record your answer in Verdict with the verdict MCP tool review_answer { path: "${file}", findingId: "${findingId}", text }.` : prompt
    const fixAgent = resolveAgent(runner, 'explain').agent
    const sent = await deliver(orca, ws, text, { anyLive: true, fixAgent, focused: async () => true, idleWaitMs: 0 }).catch(unblock)
    return { ...sent, workspace: { id: ws.id, name: ws.name } }
  })

  void sweep(homedir()).catch(() => null)
  // Only Claude Code gives its MCP servers its session id, so only a Claude session can be told apart; a
  // session with no record is called stale (the hint says "may"), one that recorded review_reply is not.
  orca.panels.handle('ask.session', async ({ terminalId }) => {
    const a = (await orca.host.call('agents.list', {})).agents.find((x) => x.terminalId === terminalId)
    if (!a?.sessionId || a.agent !== 'claude') return {}
    return { stale: (await sessionHasReply(homedir(), a.sessionId)) !== true }
  })
  orca.panels.handle('ask.replies', async ({ ids }) => ({ replies: await takeReplies(homedir(), Array.isArray(ids) ? ids.slice(0, 50) : []) }))
  // 리뷰 스킬: the review file the session reports into (the review's own workspace first, as agent.ask finds it).
  const reviewOf = async ({ workspacePath, github, home, review }: SkillsWhere) => {
    const ws = await place(workspacePath, github)
    const file = await findReviewFile([...(home ? [home] : []), ws.path, ...(workspacePath ? [workspacePath] : [])], review.title, review.findingIds)
    if (!file) throw new Error(coded('skills.noFile'))
    // Named in the prompts when it is not the agent's own workspace (the MCP tools look there by default).
    const home2 = [home, workspacePath].find((d) => d && d !== ws.path && file.startsWith(d + '/'))
    return { ws, file, workspace: home2 }
  }
  // To the session the editor names (by its agent session id), else the workspace's live one as agent.ask does.
  const send = async (ws: Ws, text: string, terminalId: string) => {
    // The setting is read while the workspace opens; agents.list waits for the open (it may restore terminals).
    const [, runner] = await Promise.all([orca.host.call('workspace.open', { workspaceId: ws.id }), orca.settings.get('agentRunner').catch(() => undefined)])
    const fixAgent = resolveAgent(runner, 'explain').agent
    const named = (await orca.host.call('agents.list', { workspaceId: ws.id })).agents.find((a) => a.terminalId === terminalId)
    const to = named?.sessionId ? { sessionId: named.sessionId, ...(named.agent ? { agent: named.agent } : {}) } : { anyLive: true }
    const sent = await deliver(orca, ws, text, { ...to, fixAgent, focused: async () => true, idleWaitMs: 0 }).catch(unblock)
    return { agent: sent.agent, terminalId: sent.terminalId }
  }
  // Each tab of a review asks on open: one ask per session and review a minute (a refresh forces one).
  const askedAt = new Map<string, number>()
  orca.panels.handle('skills.ask', async (where) => {
    const { ws, file, workspace } = await reviewOf(where)
    const key = `${where.session}\n${file}`
    if (!where.force && Date.now() - (askedAt.get(key) ?? 0) < 60_000) return { skipped: true as const }
    askedAt.set(key, Date.now())
    return send(ws, askSkillsPrompt(file, where.session, workspace), where.session).catch((e: unknown) => {
      askedAt.delete(key)
      throw e
    })
  })
  /** Review files with a run whose typed skills the driver is starting (one driver per file). */
  const driving = new Set<string>()
  const drive = (ws: Ws, file: string, workspace?: string) => {
    if (driving.has(file)) return
    driving.add(file)
    // A status change in the workspace wakes the driver at once; its 2 s tick stays for the run file,
    // which the agent's MCP calls change mid-turn without a status change.
    const waiter = agentWaiter(orca, inWorkspace(ws.id))
    void driveRun({
      run: async () => {
        const p = parseReview(await readFile(file, 'utf8').catch(() => ''))
        return p.ok ? p.review.skillRun : undefined
      },
      state: async (session) => (await orca.host.call('agents.list', { workspaceId: ws.id })).agents.find((a) => a.terminalId === session)?.state,
      // Orca types into terminals of the focused workspace only.
      type: async (session, text) => {
        await orca.host.call('workspace.open', { workspaceId: ws.id })
        await orca.host.call('terminal.sendText', { terminalId: session, text, enter: true })
      },
      followUp: async (session, name) => void (await send(ws, importPrompt(file, name, workspace), session)),
      // As review_skill_done would: marked, and a next skill the agent runs itself gets its prompt.
      fail: async (name, why) => {
        orca.log(`skill ${name} failed: ${why}`)
        let next: { name: string; typed: boolean } | undefined
        const r = await updateReview(file, (r) => {
          const out = finishSkill(r, name, 'failed', why)
          if (typeof out === 'string') return out
          if (out.next) next = { name: out.next, typed: !!out.nextTyped }
          return out.review
        }).catch(() => undefined)
        if (r?.skillRun && next && !next.typed) await send(ws, runSkillPrompt(file, next.name, workspace), r.skillRun.session).catch(() => undefined)
      },
      sleep: (ms) => waiter.next(ms),
      pause: (ms) => new Promise((ok) => setTimeout(ok, ms)),
      now: () => Date.now()
    }, DRIVE)
      .catch((e: unknown) => orca.log(`skill run ${file}: ${String(e)}`))
      .finally(() => (driving.delete(file), waiter.dispose()))
  }
  // One run at a time per file: a second press (another tab) while this file's run starts is refused.
  const starting = new Set<string>()
  orca.panels.handle('skills.run', async (where) => {
    const at = await reviewOf(where)
    if (starting.has(at.file)) throw new Error(coded('skills.running'))
    starting.add(at.file)
    try {
      return await startSkills(where, at)
    } finally {
      starting.delete(at.file)
    }
  })
  const startSkills = async (where: SkillsWhere & { session: string; names: string[]; typed?: string[] }, { ws, file, workspace }: Awaited<ReturnType<typeof reviewOf>>) => {
    const typed = where.typed ?? []
    await updateReview(file, (r) => startRun(r, where.session, where.names, typed))
    // A typed first skill is the driver's, in a session that must be there; else it goes as a prompt.
    // Not delivered: the run is dropped again.
    if (typed.includes(where.names[0])) {
      const live = (await orca.host.call('agents.list', { workspaceId: ws.id })).agents.find((a) => a.terminalId === where.session)
      if (!live) {
        await updateReview(file, cancelRun).catch(() => undefined)
        throw new Error(coded('skills.noSession'))
      }
      drive(ws, file, workspace)
      return { agent: live.agent ?? 'claude', terminalId: where.session }
    }
    if (typed.length) drive(ws, file, workspace)
    return send(ws, runSkillPrompt(file, where.names[0], workspace), where.session).catch(async (e: unknown) => {
      await updateReview(file, cancelRun).catch(() => undefined)
      throw e
    })
  }
  // The skill folders' review skills (user-only ones too), merged into the agent's report by the editor.
  orca.panels.handle('skills.scan', async ({ workspacePath, agent }) => ({ list: await scanSkills(workspacePath, agent) }))
  orca.panels.handle('skills.cancel', async (where) => {
    const { file } = await reviewOf(where)
    await updateReview(file, cancelRun)
    return { ok: true as const }
  })
}
