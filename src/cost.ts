// What the plugin's model calls cost, per review. Every call is one `claude -p` turn; its stream-json
// `result` event carries the numbers. Measured on the real CLI (2.x, a two-turn process):
// `total_cost_usd` and `modelUsage` add up over the whole process, `usage` and
// `model_usage_since_last_result` are this turn's, `duration_ms` is this turn's.
// On a Claude subscription the CLI still reports the API list price: an estimate, not a bill.

import { t } from './i18n'

/** `cursor·pr`: the cursor's director in PR mode (its warm-up writes the start order and hunk summaries).
 *  `skills`: the one-shot call that lists the review skills before an agent session reports them. */
export type Source = 'cursor' | 'cursor·pr' | 'explain' | 'investigate' | 'skills' | 'other'
export const SOURCES: readonly Source[] = ['cursor', 'cursor·pr', 'explain', 'investigate', 'skills', 'other']
export const sourceLabel = (s: Source | 'review' | 'fix') => t(`source.${s}`)

/** One model's share of one turn. */
export type ModelUse = { model: string; costUsd?: number; input: number; output: number; cacheRead: number; cacheCreation: number }
/** One turn: per model, and the turn's time. */
export type CallUsage = { models: ModelUse[]; ms: number }

const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined
const num = (v: unknown) => amount(v) ?? 0

/** This turn's usage from a `result` event, or nothing when it carries none. `prevTotal` is the
 *  process's `total_cost_usd` at the turn before, for a CLI without the per-turn field. */
export function usageOf(msg: Record<string, unknown>, prevTotal = 0): CallUsage | undefined {
  const total = amount(msg.total_cost_usd)
  const costUsd = total === undefined ? undefined : Math.max(0, total - prevTotal)
  const per = msg.model_usage_since_last_result
  const ms = num(msg.duration_ms)
  if (per && typeof per === 'object') {
    const models = Object.entries(per as Record<string, Record<string, unknown>>).map(([model, u]) => ({
      model,
      costUsd: amount(u.costUSD),
      input: num(u.inputTokens),
      output: num(u.outputTokens),
      cacheRead: num(u.cacheReadInputTokens),
      cacheCreation: num(u.cacheCreationInputTokens)
    }))
    if (models.length) {
      if (costUsd !== undefined && models.every((m) => m.costUsd === undefined)) {
        if (models.length === 1) models[0].costUsd = costUsd
        // The empty model is a total row, with no price assigned to any of the reported models.
        else models.push({ model: '', costUsd, input: 0, output: 0, cacheRead: 0, cacheCreation: 0 })
      }
      return { models, ms }
    }
  }
  const u = (msg.usage ?? {}) as Record<string, unknown>
  if (total === undefined && !u.output_tokens) return undefined
  const model = Object.keys((msg.modelUsage as object | undefined) ?? {})[0] ?? 'unknown'
  return { models: [{ model, costUsd, input: num(u.input_tokens), output: num(u.output_tokens), cacheRead: num(u.cache_read_input_tokens), cacheCreation: num(u.cache_creation_input_tokens) }], ms }
}

/** Running totals of one (source, model): calls and warm-up calls, cost, tokens, time. */
export type Agg = { calls: number; warm: number; costUsd?: number; warmUsd?: number; input: number; output: number; cacheRead: number; cacheCreation: number; ms: number }
/** One review's running cost for this person, kept in `orca.storage`. */
export type Ledger = { v: 1; by: Partial<Record<Source, Record<string, Agg>>> }
export const emptyLedger = (): Ledger => ({ v: 1, by: {} })
const zero = (): Agg => ({ calls: 0, warm: 0, input: 0, output: 0, cacheRead: 0, cacheCreation: 0, ms: 0 })

/** The ledger after one call. A warm-up turn counts in the totals and is also counted apart. */
export function addCall(l: Ledger, source: Source, u: CallUsage, warm = false): Ledger {
  const by = { ...l.by, [source]: { ...(l.by[source] ?? {}) } }
  u.models.forEach((m, i) => {
    const a = { ...(by[source]![m.model] ?? zero()) }
    if (i === 0) (a.calls++, (a.ms += u.ms), warm && a.warm++)
    if (m.costUsd !== undefined) {
      a.costUsd = (a.costUsd ?? 0) + m.costUsd
      if (warm) a.warmUsd = (a.warmUsd ?? 0) + m.costUsd
    }
    a.input += m.input
    a.output += m.output
    a.cacheRead += m.cacheRead
    a.cacheCreation += m.cacheCreation
    by[source]![m.model] = a
  })
  return { v: 1, by }
}

/** A stored ledger, or an empty one for anything else. */
export function asLedger(v: unknown): Ledger {
  return v && typeof v === 'object' && (v as Ledger).v === 1 && typeof (v as Ledger).by === 'object' ? (v as Ledger) : emptyLedger()
}

/** What an agent reports through MCP (review_create, review_attach_fix): all optional. */
export type AgentUsage = { costUsd?: number; inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheCreationTokens?: number; model?: string; durationMs?: number }
const AGENT_KEYS = ['costUsd', 'inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheCreationTokens', 'durationMs'] as const

/** The numbers of an MCP `usage` argument, or why it is not one. */
export function agentUsageOf(v: unknown): AgentUsage | string {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return 'usage: expected an object'
  const o = v as Record<string, unknown>
  const out: AgentUsage = {}
  for (const k of AGENT_KEYS) {
    if (o[k] === undefined) continue
    if (typeof o[k] !== 'number' || !Number.isFinite(o[k]) || (o[k] as number) < 0) return `usage.${k}: expected a number >= 0`
    out[k] = o[k] as number
  }
  if (o.model !== undefined) {
    if (typeof o.model !== 'string') return 'usage.model: expected a string'
    out.model = o.model.slice(0, 80)
  }
  return out
}
/** Two reports added up (the fix agent may attach several times). */
export function addAgentUsage(a: AgentUsage | undefined, b: AgentUsage): AgentUsage {
  const out: AgentUsage = { ...a }
  for (const k of AGENT_KEYS) if (b[k] !== undefined) out[k] = (out[k] ?? 0) + b[k]!
  if (b.model) out.model = b.model
  return out
}

export type Row = { label: string; model?: string; calls: number; warm: number; costUsd?: number; warmUsd?: number; tokens: number; cacheShare: number; ms: number }
/** The breakdown: one row per (source, model) with calls, then the agents' reports. */
export function breakdown(l: Ledger, agents: { review?: AgentUsage; fix?: AgentUsage } = {}): { total: number; rows: Row[] } {
  const rows: Row[] = []
  for (const s of SOURCES)
    for (const [model, a] of Object.entries(l.by[s] ?? {})) {
      const input = a.input + a.cacheRead + a.cacheCreation
      rows.push({ label: sourceLabel(s), model: model || undefined, calls: a.calls, warm: a.warm, costUsd: a.costUsd, warmUsd: a.warmUsd, tokens: input + a.output, cacheShare: input ? a.cacheRead / input : 0, ms: a.ms })
    }
  for (const k of ['review', 'fix'] as const) {
    const u = agents[k]
    if (!u) continue
    const input = (u.inputTokens ?? 0) + (u.cacheReadTokens ?? 0) + (u.cacheCreationTokens ?? 0)
    rows.push({ label: sourceLabel(k), ...(u.model ? { model: u.model } : {}), calls: 0, warm: 0, costUsd: u.costUsd, tokens: input + (u.outputTokens ?? 0), cacheShare: input ? (u.cacheReadTokens ?? 0) / input : 0, ms: u.durationMs ?? 0 })
  }
  return { total: rows.reduce((t, r) => t + (r.costUsd ?? 0), 0), rows }
}

/** `$0.123`: three decimals, as the bar shows it. */
export const usd = (v: number) => `$${v.toFixed(3)}`

/** The storage key of a review's ledger: its id, else its title and finding ids (stable across saves and moves). */
export function ledgerKey(r: { id?: string; title: string; findings: { id: string }[] }): string {
  if (r.id) return `cost:${r.id}`
  let h = 0x811c9dc5 // FNV-1a
  for (const c of `${r.title}\n${r.findings.map((f) => f.id).sort().join('\n')}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  return `cost:t-${h.toString(36)}`
}
