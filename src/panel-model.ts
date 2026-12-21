/** The left panel as data: sections, same-cause groups, counts, the bulk line of `batch` levels and the finding-free files.
 *  Pure: no DOM, no `orca`. The editor's panel (editor/panel/) only draws this. */
import { findingState, orderFindings } from './decisions'
import { fileStatus, type ExplainRequest, type Finding, type Review, type ReviewFile, type Severity } from './format'
import { scaleOf, type Level } from './format'
import { byAction, needsDecision, sectionOf, type ActionSection } from './decisions'
import { coded, t } from './i18n'
import { AGENT_WAIT_S } from './explain'

export const agentQuestionError = (q: ExplainRequest) =>
  q.error?.includes('text: Too big: expected string to have <=4096 characters') ? coded('handoff.notTyped')
    : q.error ?? ((q.agent || q.kind === 'question') && Date.now() >= Date.parse(q.at) + AGENT_WAIT_S * 1000 ? coded('live.timeout', { s: AGENT_WAIT_S }) : undefined)
export const latestAgentAnswer = (f: Finding) => f.thread.at(-1)?.from === 'agent' && f.thread.at(-1)
export const waitingForAgent = (q: ExplainRequest) => !q.answeredAt && !q.answeredLive && !agentQuestionError(q)

/** Whose turn a finding is: `todo`/`verify` are mine, `agent` waits on the agent, `draft`/`closed` are decided. */
export type Turn = 'todo' | 'verify' | 'agent' | 'draft' | 'closed'
export function turnOf(f: Finding): Turn {
  if (f.explain?.requests.some((q) => q.agent && waitingForAgent(q))) return 'agent'
  if (f.decision) return f.decision.submitted ? 'closed' : 'draft'
  if (findingState(f) === 'question' || f.explain?.requests.some(waitingForAgent)) return 'agent'
  return f.fix ? 'verify' : 'todo'
}
export const TURN_GLYPH: Record<Turn, string> = { todo: '○', verify: '◐', agent: '⋯', draft: '●', closed: '✓' }
export const isMine = (f: Finding) => {
  const t = turnOf(f)
  return t === 'todo' || t === 'verify'
}
/** The list's title: the agent's short title in the person's language, else the full one. */
export const listTitle = (f: Finding) => f.shortTitle?.trim() || f.title

/** Findings with the same cause, shown as one row `×N`, within a severity: the agent's `groupId` first,
 *  else an identical title (a finding with a groupId never joins a title group). */
export type Group = { key: string; lead: Finding; members: Finding[] }
export function groupFindings(list: Finding[]): Group[] {
  const by = new Map<string, Group>()
  for (const f of list) {
    const key = f.groupId ? `${f.severity}\u0000g\u0000${f.groupId}` : `${f.severity}\u0000t\u0000${f.title}`
    const g = by.get(key)
    if (g) g.members.push(f)
    else by.set(key, { key, lead: f, members: [f] })
  }
  return [...by.values()]
}

/** One level's rows: its undecided findings (`open`, handed-over ones included, in place), answered first. */
export type SevSection = { sev: Severity; level: Level; groups: Group[]; open: number; total: number; decided: number }
export type PanelModel = {
  /** Undecided (handed-over ones included: they are not decided), of them waiting on the agent, decided. */
  counts: { open: number; agent: number; done: number; total: number; left: Record<Severity, number> }
  /** The scale's levels without `batch`, in rank order, one row per group. */
  first: SevSection[]
  /** The `batch` levels (e.g. nit, info): ordinary sections after the others, each with one line that
   *  accepts or dismisses its remaining findings at once (bulkIds). */
  batch: SevSection[]
  /** One collapsed 판단 완료 line. */
  decided: Finding[]
  /** A v4 review lists by action (고쳐야 할 것 / 결정이 필요한 것 / 참고, then the hypothetical ones together);
   *  older reviews by severity level. */
  mode: 'severity' | 'action'
  /** Found outside the change: one line each, not decided (범위 밖에서 본 것). */
  outside: Finding[]
}
/** A finding the agent answered and the person has not decided yet: it goes to the top of its section. */
const answered = (f: Finding) => !f.decision && findingState(f) === 'answered'

/** The action sections as levels, so the panel draws them like any section. */
const ACTION_LEVELS: Record<Exclude<ActionSection, 'outside'> | 'together', Omit<Level, 'label'>> = {
  fix: { id: 'fix', rank: 0, tone: 'critical' },
  decide: { id: 'decide', rank: 1, tone: 'caution' },
  note: { id: 'note', rank: 2, tone: 'info' },
  together: { id: 'together', rank: 3, tone: 'minor', batch: true }
}
const actionLevel = (k: keyof typeof ACTION_LEVELS): Level => ({ ...ACTION_LEVELS[k], label: t(`section.${k}`) })
/** Which action section a finding is listed in: a hypothetical one goes with those the person may decide together. */
export const actionOf = (f: Finding): keyof typeof ACTION_LEVELS | 'outside' => {
  const s = sectionOf(f)
  return s === 'fix' && f.reach === 'hypothetical' ? 'together' : s
}

export function panelModel(r: Review): PanelModel {
  if (byAction(r)) return actionModel(r)
  const order = orderFindings(r)
  const open = order.filter((f) => !f.decision)
  const section = (level: Level): SevSection => {
    const all = order.filter((f) => f.severity === level.id)
    const own = open.filter((f) => f.severity === level.id)
    const groups = groupFindings(own)
    // Stable: answered groups first, the rest in list order.
    groups.sort((a, b) => Number(b.members.some(answered)) - Number(a.members.some(answered)))
    return { sev: level.id, level, groups, open: own.length, total: all.length, decided: all.filter((f) => f.decision).length }
  }
  const scale = scaleOf(r)
  const left: Record<Severity, number> = Object.fromEntries(scale.map((l) => [l.id, 0]))
  for (const f of open) left[f.severity] = (left[f.severity] ?? 0) + 1
  const decided = order.filter((f) => f.decision)
  return {
    counts: { open: open.length, agent: open.filter((f) => turnOf(f) === 'agent').length, done: decided.length, total: order.length, left },
    first: scale.filter((l) => !l.batch).map(section),
    batch: scale.filter((l) => l.batch).map(section),
    decided,
    mode: 'severity',
    outside: []
  }
}

/** Sections by what the person does. Inside one: verified first, then severity, then file and line. */
function actionModel(r: Review): PanelModel {
  const rank = (f: Finding) => (f.confidence === 'plausible' ? 1 : 0)
  const order = orderFindings(r).sort((a, b) => rank(a) - rank(b))
  const own = order.filter(needsDecision)
  const open = own.filter((f) => !f.decision)
  const section = (k: keyof typeof ACTION_LEVELS): SevSection => {
    const level = actionLevel(k)
    const all = own.filter((f) => actionOf(f) === k)
    const groups = groupFindings(all.filter((f) => !f.decision))
    groups.sort((a, b) => Number(b.members.some(answered)) - Number(a.members.some(answered)))
    return { sev: level.id, level, groups, open: groups.reduce((n, g) => n + g.members.length, 0), total: all.length, decided: all.filter((f) => f.decision).length }
  }
  const left: Record<Severity, number> = {}
  for (const f of open) left[f.severity] = (left[f.severity] ?? 0) + 1
  return {
    counts: { open: open.length, agent: open.filter((f) => turnOf(f) === 'agent').length, done: own.length - open.length, total: own.length, left },
    first: [section('fix'), section('decide'), section('note')],
    batch: [section('together')],
    decided: own.filter((f) => f.decision),
    mode: 'action',
    outside: order.filter((f) => !needsDecision(f))
  }
}
/** What A/D act on for the focused finding: its whole same-cause group while it is undecided. */
export function groupTargets(m: PanelModel, id: string): string[] {
  for (const s of [...m.first, ...m.batch])
    for (const g of s.groups) if (g.members.some((f) => f.id === id)) return g.members.map((f) => f.id)
  return [id]
}

/** J/K order through the list as drawn: the group leads of every section, batch levels last. */
export function navOrder(m: PanelModel): string[] {
  return [...m.first, ...m.batch].flatMap((s) => s.groups.map((g) => g.lead.id))
}

/** J (1) and K (-1) from finding `id`: the next row as drawn, wrapping. From one that is in no open row (decided,
 *  filtered out) they start at the list's ends; with every finding decided they go through the rest. */
export function stepRow(m: PanelModel, id: string | undefined, by: 1 | -1): string | undefined {
  const open = navOrder(m)
  const order = open.length ? open : [...m.outside, ...m.decided].map((f) => f.id)
  const at = order.findIndex((x) => x === id || (!!id && groupTargets(m, x).includes(id)))
  return order[at < 0 ? (by > 0 ? 0 : order.length - 1) : (at + by + order.length) % order.length]
}

/** The undecided findings as drawn, starting after `id` and wrapping: where the focus goes once `id` is decided. */
export function undecidedAfter(m: PanelModel, id: string | undefined): Finding[] {
  const order = [...m.first, ...m.batch].flatMap((s) => s.groups.flatMap((g) => g.members)).filter(needsDecision)
  const at = order.findIndex((f) => f.id === id) + 1
  return [...order.slice(at), ...order.slice(0, at)]
}

/** What a batch level's "accept all / dismiss all" acts on: its undecided findings that are the person's
 *  turn (one handed to the agent waits for its answer), every member of each row. */
export function bulkIds(s: SevSection): string[] {
  return s.groups.flatMap((g) => g.members).filter(isMine).map((f) => f.id)
}

// ---- files without findings: the list's last section and the bottom line ----

/** Finding-free files in review order; seen = opened by the person (the editor's prefs.opened). */
export function cleanFiles(r: Review, opened: readonly string[]) {
  const withFinding = new Set(r.findings.map((f) => f.file))
  const files = r.files.filter((f) => !withFinding.has(f.path)).map((f) => ({ path: f.path, seen: opened.includes(f.path) }))
  return { files, seen: files.filter((f) => f.seen).length, total: files.length }
}
