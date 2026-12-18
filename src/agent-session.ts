// "에이전트 열기" and "질문" through a real agent session: the Orca workspace for this review (checkout:
// the review's own; a PR opened by URL: a local workspace of that repo, on the PR's branch when there is
// one), its live agent focused, else a new one launched. Questions go through deliver() (src/handoff.ts):
// the live session first (queued while it works, held while it is blocked), then resume, then launch.
import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { sessionHasReply, sweep, takeReplies } from './ask-reply'
import { deliver, findReviewFile } from './handoff'
import { askSkillsPrompt, cancelRun, runSkillPrompt, startRun } from './skills'
import { updateReview } from '../mcp/tools'
import type { SkillsWhere } from './protocol'
import { resolveAgent } from './agents'
import { coded } from './i18n'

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
  const same: (Ws & { origin: boolean })[] = []
  for (const w of local) {
    const hits = (await remotesOf(w.path)).filter(([, u]) => repoOfRemote(u) === repo.toLowerCase())
    if (hits.length) same.push({ ...w, origin: hits.some(([n]) => n === 'origin') })
  }
  return same.find((w) => branch && w.branch?.replace(/^refs\/heads\//, '') === branch) ?? same.find((w) => w.origin) ?? same[0]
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
    if (!ws) throw new Error(coded('agent.noWorkspace', { repo: `${github.owner}/${github.repo}` }))
    return ws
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
    let text = prompt
    if (review && findingId) {
      const file = await findReviewFile([ws.path, ...(workspacePath ? [workspacePath] : [])], review.title, review.findingIds)
      if (file) text += ` Then record your answer in Verdict with the verdict MCP tool review_answer { path: "${file}", findingId: "${findingId}", text }.`
    }
    // Orca types into terminals of the focused workspace only: show it first (the person pressed 질문).
    await orca.host.call('workspace.open', { workspaceId: ws.id })
    const fixAgent = resolveAgent(await orca.settings.get('agentRunner').catch(() => undefined), 'explain').agent
    const sent = await deliver(orca, ws, text, { anyLive: true, fixAgent, focused: async () => true, idleWaitMs: 0 })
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
    await orca.host.call('workspace.open', { workspaceId: ws.id })
    const fixAgent = resolveAgent(await orca.settings.get('agentRunner').catch(() => undefined), 'explain').agent
    const named = (await orca.host.call('agents.list', { workspaceId: ws.id })).agents.find((a) => a.terminalId === terminalId)
    const to = named?.sessionId ? { sessionId: named.sessionId, ...(named.agent ? { agent: named.agent } : {}) } : { anyLive: true }
    const sent = await deliver(orca, ws, text, { ...to, fixAgent, focused: async () => true, idleWaitMs: 0 })
    return { agent: sent.agent, terminalId: sent.terminalId }
  }
  orca.panels.handle('skills.ask', async (where) => {
    const { ws, file, workspace } = await reviewOf(where)
    return send(ws, askSkillsPrompt(file, where.session, workspace), where.session)
  })
  orca.panels.handle('skills.run', async (where) => {
    const { ws, file, workspace } = await reviewOf(where)
    await updateReview(file, (r) => startRun(r, where.session, where.names))
    // Not delivered: the run is dropped again, so it does not wait for an agent that never got it.
    return send(ws, runSkillPrompt(file, where.names[0], workspace), where.session).catch(async (e: unknown) => {
      await updateReview(file, cancelRun).catch(() => undefined)
      throw e
    })
  })
  orca.panels.handle('skills.cancel', async (where) => {
    const { file } = await reviewOf(where)
    await updateReview(file, cancelRun)
    return { ok: true as const }
  })
}
