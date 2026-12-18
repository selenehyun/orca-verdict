// Which agent CLI runs the plugin's own model calls (the cursor's director, explain on the spot, check on
// the spot), and with which model and effort. One table, so "recommended" means one thing per agent.
// Pure: the worker reads the settings and asks here.
//
// Codex (`codex exec --json`, 0.177) answers in one piece at the end of a turn (no text deltas) and a
// fresh process per turn carries its own ~16k-token prompt: the first message came after ~5 s on a
// one-line ask, against the director's ~1 s budget. So the director always runs on claude; codex runs
// explain and check, which already allow seconds.

export const AGENTS = ['claude', 'codex'] as const
export type Agent = (typeof AGENTS)[number]
export const RUNNERS = ['auto', ...AGENTS] as const
export type Runner = (typeof RUNNERS)[number]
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

export const isAgent = (v: unknown): v is Agent => (AGENTS as readonly unknown[]).includes(v)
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

