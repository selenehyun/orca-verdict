/** The left panel as data: sections, same-cause groups, counts, the bulk line of `batch` levels and the finding-free files.
 *  Pure: no DOM, no `orca`. The editor's panel (editor/panel/) only draws this. */
import { findingState, orderFindings } from './decisions'
import { fileStatus, type ExplainRequest, type Finding, type Review, type ReviewFile, type Severity } from './format'
import { scaleOf, type Level } from './format'
import { byAction, needsDecision, sectionOf, type ActionSection } from './decisions'
import { coded, type Locale, t } from './i18n'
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

const FILES_PER_COLUMN = 6

const labels = ['types', 'core', 'callers', 'tests', 'skim'] as const

export type OrderStep = { id: number; name: string; reason: string; paths: string[] }
export type ReviewOrder = { steps: OrderStep[]; features: Record<string, string>; relations: [string, string][] }

const skim = labels.length - 1
const basename = (path: string) => path.split('/').at(-1)!
const folder = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const patch = (file: ReviewFile) => file.hunks?.flatMap((hunk) => hunk.lines) ?? []
const imports = /^\s*(?:import\s|from\s+\S+\s+import\s|#include\s|using\s|use\s+\S+::)/

function category(file: ReviewFile) {
  const path = file.path.toLowerCase()
  const name = basename(path)
  const changes = patch(file).filter((line) => line.type !== 'ctx')
  const lines = changes.filter((line) => line.text.trim())
  if (
    file.note === 'renamed' || (file.previousPath && file.hunks && !changes.length) ||
    /(?:^|\/)(?:__generated__|generated|dist|vendor)\//.test(path) ||
    /(?:^|[.-])(?:generated|gen)\.|_pb2\.py$|\.lock(?:\.json)?$|^pnpm-lock\.yaml$|^bun\.lockb$|^package-lock\.json$|^go\.sum$|^npm-shrinkwrap\.json$/.test(name) ||
    (lines.length && lines.every((line) => imports.test(line.text)))
  ) return skim
  if (/(?:^|\/)(?:tests?|__tests__|spec|fixtures)\/|[._-](?:test|spec)\.|(?:^|\/)test_[^/]+|_test\.go$/.test(path)) return 3
  if (/(?:^|[\/._-])(?:types?|schemas?|api|contracts?|migrations?)(?:[\/._-]|$)|\.(?:proto|graphql|gql)$/.test(path)) return 0
  if (/(?:^|[\/._-])(?:views?|pages?|screens?|components?|routes?|controllers?|handlers?|editor|ui)(?:[\/._-]|$)|\.[jt]sx$/.test(path)) return 2
  return 1
}

function relationsOf(files: ReviewFile[]): [string, string][] {
  const modules = new Map<string, string | null>()
  for (const { path } of files) {
    const stem = path.replace(/\.[^/.]+$/, '')
    for (const key of new Set([path, stem, stem.replace(/\/index$/, '')])) {
      modules.set(key, modules.has(key) ? null : path)
    }
  }
  const edges = new Map<string, [string, string]>()
  for (const file of files) {
    for (const { type, text } of patch(file)) {
      if (type === 'del') continue
      const spec = text.match(/^\s*(?:(?:import|export)\b.*?\bfrom\s*|import\s*|(?:const|let|var)\b.*?\brequire\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/)?.[1]
      if (!spec) continue
      const parts = folder(file.path).split('/').filter(Boolean)
      for (const part of spec.split('/')) {
        if (part === '..' && parts.length && parts.at(-1) !== '..') parts.pop()
        else if (part && part !== '.') parts.push(part)
      }
      if (parts[0] === '..') continue
      const source = modules.get(parts.join('/'))
      if (source && source !== file.path) edges.set(JSON.stringify([source, file.path]), [source, file.path])
    }
  }
  return [...edges.values()]
}

export function ruleOrder(files: ReviewFile[], language: Locale): ReviewOrder {
  const steps = labels.map((key, id) => ({ id, name: t(`order.${key}`, {}, language), reason: t(`order.${key}Reason`, {}, language), paths: [] as string[] }))
  for (const file of files) steps[category(file)]!.paths.push(file.path)
  return { steps: steps.filter((step) => step.paths.length), features: {}, relations: relationsOf(files) }
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const label = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : ''

export function refineOrder(base: ReviewOrder, raw: unknown, pinned: ReadonlySet<string>): ReviewOrder {
  const candidate = record(raw)
  const steps = base.steps.map((step) => ({ ...step, paths: [] as string[] }))
  const owners = new Map(base.steps.flatMap(({ id, paths }) => paths.map((path) => [path, id] as const)))
  // Keep the prefix intact so a pinned row keeps its step and its position.
  const originalPaths = base.steps.flatMap(({ paths }) => paths)
  const lastPinned = originalPaths.reduce((last, path, i) => pinned.has(path) ? i : last, -1)
  const fixed = new Set(originalPaths.slice(0, lastPinned + 1))
  const lastFixedStep = owners.get(originalPaths[lastPinned] ?? '') ?? -1
  const claimed = new Set<string>()
  const restoredFeatures = record(candidate.features)
  const features = Object.create(null) as Record<string, string>
  for (const item of list(candidate.steps).slice(0, labels.length)) {
    const { id, name, reason, bundles, paths } = record(item)
    const step = steps.find((step) => step.id === id)
    if (!step || id === skim) continue
    const add = (path: unknown, feature = '') => {
      if (step.id < lastFixedStep || typeof path !== 'string' || !owners.has(path) || owners.get(path) === skim || claimed.has(path) || fixed.has(path)) return
      claimed.add(path)
      step.paths.push(path)
      if (feature) features[path] = feature
    }
    step.name = label(name, 48) || step.name
    step.reason = label(reason, 140) || step.reason
    for (const bundle of list(bundles)) {
      const { name, paths } = record(bundle)
      for (const path of list(paths)) add(path, label(name, 48))
    }
    for (const path of list(paths)) add(path, typeof path === 'string' ? label(restoredFeatures[path], 48) : '')
  }
  for (const original of base.steps) {
    const step = steps.find(({ id }) => id === original.id)!
    original.paths.forEach((path, index) => {
      if (fixed.has(path)) step.paths.splice(index, 0, path)
      else if (!claimed.has(path)) step.paths.splice(Math.min(index, step.paths.length), 0, path)
    })
  }
  const suggested = new Set(list(candidate.relations).map((item) => {
    const { from, to } = record(item)
    return JSON.stringify([from, to])
  }))
  const relations = suggested.size ? base.relations.filter((edge) => suggested.has(JSON.stringify(edge))) : base.relations
  return { steps: steps.filter(({ paths }) => paths.length), features, relations }
}

export function restoreReviewOrder(base: ReviewOrder, value: unknown): ReviewOrder | undefined {
  const saved = record(value)
  if (!Array.isArray(saved.steps)) return
  const relations = new Set(list(saved.relations).map((pair) => JSON.stringify(pair)))
  return refineOrder({ ...base, relations: base.relations.filter((pair) => relations.has(JSON.stringify(pair))) }, {
    steps: saved.steps, features: saved.features
  }, new Set())
}

export function bundlesOf(step: OrderStep, order: ReviewOrder) {
  if (step.paths.length <= FILES_PER_COLUMN) return []
  const bundles = new Map<string, string[]>()
  const folders = new Set(step.paths.map(folder))
  for (const path of step.paths) {
    const key = (folders.size > 1 ? folder(path) : order.features[path] || folder(path)) || './'
    const paths = bundles.get(key) ?? []
    paths.push(path)
    bundles.set(key, paths)
  }
  return [...bundles].map(([name, paths]) => ({ name, paths }))
}

export async function requestOrder(base: ReviewOrder, call: () => Promise<unknown>, pinned: () => ReadonlySet<string>) {
  try {
    const raw = await call()
    return raw ? refineOrder(base, raw, pinned()) : base
  } catch {
    return base
  }
}
