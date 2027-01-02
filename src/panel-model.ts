/** The left panel as data: sections, same-cause groups, counts, the bulk line of `batch` levels and the finding-free files.
 *  Pure: no DOM, no `orca`. The editor's panel (editor/panel/) only draws this. */
import { findingState, orderFindings, byAction, needsDecision, sectionOf, workOwed, type ActionSection } from './decisions'
import { fileStatus, label, type ExplainRequest, type Finding, type Review, type ReviewFile, type Severity, scaleOf, type Level } from './format'
import { coded, type Locale, t } from './i18n'

/** A question no session got (its answer here failed, or an older editor saved it) has nobody known to work on it: it ends after this. */
const NO_SESSION_S = 60
export const agentQuestionError = (q: ExplainRequest) =>
  q.error?.includes('text: Too big: expected string to have <=4096 characters') ? coded('handoff.notTyped')
    : q.error ?? (!q.agent && q.kind === 'question' && Date.now() >= Date.parse(q.at) + NO_SESSION_S * 1000 ? coded('live.timeout', { s: NO_SESSION_S }) : undefined)

export const latestAgentAnswer = (f: Finding) => f.thread.at(-1)?.from === 'agent' && f.thread.at(-1)
export const waitingForAgent = (q: ExplainRequest) => !q.answeredAt && !q.answeredLive && !agentQuestionError(q)

/** Whose turn a finding is: `todo`/`verify` are mine, `agent` waits on the agent, `draft`/`closed` are decided. */
export type Turn = 'todo' | 'verify' | 'agent' | 'draft' | 'closed'
export function turnOf(f: Finding, handedQuestion = false, waiting = waitingForAgent): Turn {
  if (handedQuestion || f.explain?.requests.some((q) => q.agent && waitingForAgent(q))) return 'agent'
  if (f.decision) return f.decision.submitted ? 'closed' : 'draft'
  if (f.explain?.requests.some(waiting)) return 'agent'
  return f.fix ? 'verify' : 'todo'
}
export const TURN_GLYPH: Record<Turn, string> = { todo: '○', verify: '◐', agent: '⋯', draft: '●', closed: '✓' }
export function panelTurns(r: Review, last = r.handoff, waiting = waitingForAgent): (f: Finding) => Turn {
  const questions = new Set(last && workOwed(r, last).questions)
  return (f) => turnOf(f, f.thread.some((e) => questions.has(e)), waiting)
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
  /** Undecided (handed-over ones included: they are not decided), waiting on the agent (decided findings included), decided. */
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

/** The waiting part of review progress, with the same scope as the panel. */
export function waitingCount(r: Review, turn: (f: Finding) => Turn = turnOf) {
  const action = byAction(r)
  return r.findings.filter((f) => (!action || needsDecision(f)) && turn(f) === 'agent').length
}

export function panelModel(r: Review, turn = panelTurns(r)): PanelModel {
  if (byAction(r)) return actionModel(r, turn)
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
    counts: { open: open.length, agent: waitingCount(r, turn), done: decided.length, total: order.length, left },
    first: scale.filter((l) => !l.batch).map(section),
    batch: scale.filter((l) => l.batch).map(section),
    decided,
    mode: 'severity',
    outside: []
  }
}

/** Sections by what the person does. Inside one: verified first, then severity, then file and line. */
function actionModel(r: Review, turn: (f: Finding) => Turn): PanelModel {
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
    counts: { open: open.length, agent: waitingCount(r, turn), done: own.length - open.length, total: own.length, left },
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

/** The rows J and K go through, and which of them `id` is in (-1: none). */
export function rowAt(m: PanelModel, id: string | undefined) {
  const open = navOrder(m)
  const order = open.length ? open : [...m.outside, ...m.decided].map((f) => f.id)
  return { order, at: order.findIndex((x) => x === id || (!!id && groupTargets(m, x).includes(id))) }
}

/** J (1) and K (-1) from finding `id`: the next row as drawn, wrapping. From one that is in no open row (decided,
 *  filtered out) they start at the list's ends; with every finding decided they go through the rest. */
export function stepRow(m: PanelModel, id: string | undefined, by: 1 | -1): string | undefined {
  const { order, at } = rowAt(m, id)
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
export function bulkIds(s: SevSection, turn = (f: Finding) => turnOf(f)): string[] {
  return s.groups.flatMap((g) => g.members).filter((f) => { const t = turn(f); return t === 'todo' || t === 'verify' }).map((f) => f.id)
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
export type ReviewOrder = {
  steps: OrderStep[]; features: Record<string, string>; relations: [string, string][]
  /** The files REVIEW.md placed, each with the project's own reason. */
  guided: Record<string, string>
  /** The REVIEW.md content applied (its hash, '' for none). */
  review?: string
  /** Kept before a model refined it: the next open still asks. */
  unrefined?: true
}

const skim = labels.length - 1
/** The step before all others. Only a REVIEW.md rule puts a file there. */
const FIRST = -1
const basename = (path: string) => path.split('/').at(-1)!
const folder = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const patch = (file: ReviewFile) => file.hunks?.flatMap((hunk) => hunk.lines) ?? []
/** Nothing to read as code, whatever word is in the name. A binary file without one of these endings has the note 'binary' on a PR. */
const media = /\.(?:png|jpe?g|gif|webp|avif|bmp|ico|icns|tiff?|heic|svg|woff2?|ttf|otf|eot|mp[34]|mov|webm|wav|ogg|pdf|zip|t?gz|jar|wasm)$/
const imports = /^\s*(?:import\s|from\s+\S+\s+import\s|#include\s|using\s|use\s+\S+::)/

/** The built-in step. A file of `keep` (it has a finding or the like) is never for skimming. */
function category(file: ReviewFile, keep: ReadonlySet<string>) {
  const kept = keep.has(file.path)
  const path = file.path.toLowerCase()
  const name = basename(path)
  const changes = patch(file).filter((line) => line.type !== 'ctx')
  const lines = changes.filter((line) => line.text.trim())
  if (file.note === 'binary' || media.test(name)) return kept ? 2 : skim
  if (!kept && (
    file.note === 'renamed' || (file.previousPath && file.hunks && !changes.length) ||
    /(?:^|\/)(?:__generated__|generated|dist|vendor)\//.test(path) ||
    /(?:^|[.-])(?:generated|gen)\.|_pb2\.py$|\.lock(?:\.json)?$|^pnpm-lock\.yaml$|^bun\.lockb$|^package-lock\.json$|^go\.sum$|^npm-shrinkwrap\.json$/.test(name) ||
    // A bare `story` or `stories/` can be the product's own word, so a story counts only by Storybook's ending.
    /\.(?:stories|story)\.[^.]+$/.test(name) ||
    // `mock` alone can be the product's word too (a mock exam), and a test of or among mocks is still a test.
    (!/^test_|[._-](?:test|spec)\./.test(name) && /(?:^|\/)(?:__mocks__|mocks)\/|\.mocks?\.[^./]+$|(?:^|\/)(?:mock_[^/]+|[^/]+_mock)\.go$/.test(path)) ||
    (lines.length && lines.every((line) => imports.test(line.text)))
  )) return skim
  if (/(?:^|\/)(?:tests?|__tests__|spec|fixtures)\/|[._-](?:test|spec)\.|(?:^|\/)test_[^/]+|_test\.go$/.test(path)) return 3
  // A folder counts only by its whole name (`src/api/`, `__types__/`), a file by any part of its own (`order.schema.ts`).
  const named = (words: string) => new RegExp(`(?:^|/)_*(?:${words})_*/|(?:^|[/._-])(?:${words})(?:[._-][^/]*)?$`).test(path)
  if (named('types?|schemas?|api|contracts?|migrations?') || /\.(?:proto|graphql|gql)$/.test(path)) return 0
  if (named('views?|pages?|screens?|components?|routes?|controllers?|handlers?|editor|ui') || /\.[jt]sx$/.test(path)) return 2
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

const emptySteps = (language: Locale): OrderStep[] => [
  { id: FIRST, name: t('order.first', {}, language), reason: '', paths: [] },
  ...labels.map((key, id) => ({ id, name: t(`order.${key}`, {}, language), reason: t(`order.${key}Reason`, {}, language), paths: [] }))
]

export function ruleOrder(files: ReviewFile[], language: Locale, keep: ReadonlySet<string> = new Set()): ReviewOrder {
  const steps = emptySteps(language)
  for (const file of files) steps[category(file, keep) - FIRST]!.paths.push(file.path)
  return { steps: steps.filter((step) => step.paths.length), features: {}, relations: relationsOf(files), guided: Object.create(null), unrefined: true }
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []

// ---- REVIEW.md: the project's own order ----

export const RULE_TARGETS = ['first', ...labels] as const
/** One rule an agent read out of REVIEW.md. The first that matches a path decides. */
export type ReviewRule = { pattern: string; target: (typeof RULE_TARGETS)[number]; reason: string }
const MAX_RULES = 40

/** `{a,b}` spelled out. */
function alternatives(pattern: string): string[] {
  const group = /\{([^{}]*,[^{}]*)\}/.exec(pattern)
  return group ? group[1]!.split(',').flatMap((part) => alternatives(pattern.replace(group[0], () => part))) : [pattern]
}

/** A path or glob from the repository's top. A bare name (`yarn.lock`) counts in any folder, a folder with all it holds.
 *  Undefined when it can match nothing, or everything. */
function usablePattern(raw: string): string | undefined {
  const text = raw.trim()
  let pattern = text.replace(/^(?:\.?\/)+/, '').replace(/\/+$/, '')
  if (!/[\p{L}\p{N}]/u.test(pattern) || /[\p{Cc}\p{Cf}\\]|^!/u.test(pattern) || pattern.split('/').some((part) => ['', '.', '..'].includes(part))) return
  if (!pattern.includes('/') && !/^\.?\//.test(text)) pattern = `**/${pattern}`
  if (text.endsWith('/') || !/[*?][^/]*$/.test(pattern)) pattern += '/**'
  return pattern
}

/** An agent's answer, or what was stored of one, as rules. What cannot be used is left out. Undefined when it is no answer at all. */
export function reviewRules(raw: unknown): ReviewRule[] | undefined {
  const { rules } = record(raw)
  if (!Array.isArray(rules)) return
  return rules.slice(0, MAX_RULES).flatMap((item) => {
    const { pattern, target, reason } = record(item)
    const step = RULE_TARGETS.find((name) => name === target)
    // At most three `{a,b}` and 20 commas: they multiply what is spelled out.
    if (!step || typeof pattern !== 'string' || pattern.length > 200 || pattern.split('{').length > 4 || pattern.split(',').length > 21) return []
    return alternatives(pattern).flatMap((one) => {
      const usable = usablePattern(one)
      return usable ? [{ pattern: usable, target: step, reason: label(reason, 140).replace(/^REVIEW\.md:\s*/i, '') || label(one, 140) }] : []
    })
  }).slice(0, MAX_RULES)
}

/** A wildcard match that only goes back to the last `star`: no pattern takes more than pattern × text steps. */
function wild(pattern: ArrayLike<string>, text: ArrayLike<string>, star: string, same: (a: string, b: string) => boolean) {
  let p = 0
  let back = -1
  let from = 0
  for (let i = 0; i < text.length;) {
    if (pattern[p] === star) {
      back = p++
      from = i
    } else if (p < pattern.length && same(pattern[p]!, text[i]!)) {
      p++
      i++
    } else if (back >= 0) {
      p = back + 1
      i = ++from
    } else return false
  }
  while (pattern[p] === star) p++
  return p === pattern.length
}
const matches = (pattern: string[], path: string[]) =>
  wild(pattern, path, '**', (part, name) => part === name || wild(part, name, '*', (a, b) => a === '?' || a === b))

/** `order` with the files REVIEW.md speaks of in the steps it names. As with a late model answer, every row up to the last pinned
 *  one stays where it is, except that a file to read first goes there unless it is pinned itself. A file of `keep` is never in
 *  skim. With `only`, just these files move. */
export function guideOrder(order: ReviewOrder, files: ReviewFile[], language: Locale, { rules, keep, pinned, only }: {
  rules: ReviewRule[]; keep: ReadonlySet<string>; pinned: ReadonlySet<string>; only?: ReadonlySet<string>
}): ReviewOrder {
  const rows = order.steps.flatMap(({ id, paths }) => paths.map((path) => ({ id, path })))
  const last = rows.map(({ path }) => pinned.has(path)).lastIndexOf(true)
  const fixed = new Set(rows.slice(0, last + 1).map(({ path }) => path))
  const floor = rows[last]?.id ?? FIRST
  const owners = new Map(rows.map(({ id, path }) => [path, id]))
  const guided = Object.assign(Object.create(null), order.guided) as Record<string, string>
  const steps = emptySteps(language).map((step) => {
    const shown = order.steps.find(({ id }) => id === step.id)
    return shown ? { ...shown, paths: [...shown.paths] } : step
  })
  const compiled = rules.map(({ pattern, target, reason }) => ({ parts: pattern.split('/'), id: RULE_TARGETS.indexOf(target) + FIRST, reason }))
  const moves = files.flatMap((file) => {
    const { path } = file
    if (pinned.has(path) || !owners.has(path) || (only && !only.has(path))) return []
    const names = path.split('/')
    const at = compiled.findIndex(({ parts, id }) => !(id === skim && keep.has(path)) && matches(parts, names))
    if (at < 0 && guided[path] === undefined && !(owners.get(path) === skim && keep.has(path))) return []
    return [{ path, at: at < 0 ? compiled.length : at, id: compiled[at]?.id ?? category(file, keep), reason: compiled[at]?.reason }]
  }).filter(({ path, id }) => id === FIRST || (!fixed.has(path) && id >= floor)).sort((a, b) => a.at - b.at)
  for (const { path, id, reason } of moves) {
    const from = steps[owners.get(path)! - FIRST]!.paths
    from.splice(from.indexOf(path), 1)
    delete guided[path]
    const { paths } = steps[id - FIRST]!
    if (reason === undefined) {
      paths.push(path)
      continue
    }
    // Files with one reason stay together, before those no rule is about.
    const together = paths.map((other) => guided[other]).lastIndexOf(reason) + 1
    const free = paths.findIndex((other) => !fixed.has(other) && guided[other] === undefined)
    paths.splice(Math.max(together || (free < 0 ? paths.length : free), paths.filter((other) => fixed.has(other)).length), 0, path)
    guided[path] = reason
  }
  return { ...order, steps: steps.filter(({ paths }) => paths.length), guided }
}

export const skimmed = (order: ReviewOrder) => order.steps.find(({ id }) => id === skim)?.paths ?? []

/** The files REVIEW.md wants read before all others. */
export const readFirst = (order: ReviewOrder) => order.steps.find(({ id }) => id === FIRST)?.paths ?? []
/** The unseen file to go to from `after`. Rules that come late put files to read first above it: those are next, not last. */
export function nextUnseen(files: string[], first: string[], unseen: string[], after = '') {
  const left = new Set(unseen)
  return [...first, ...files.slice(files.indexOf(after) + 1), ...files].find((path) => left.has(path))
}

/** The files a rule put in skim that the model lists in an earlier step: REVIEW.md's own exception holds for this change. */
export function raisedBy(order: ReviewOrder, raw: unknown): Set<string> {
  const listed = new Set(list(record(raw).steps).flatMap((item) => {
    const { id, paths, bundles } = record(item)
    return typeof id === 'number' && id >= 0 && id < skim ? [...list(paths), ...list(bundles).flatMap((bundle) => list(record(bundle).paths))] : []
  }))
  return new Set(skimmed(order).filter((path) => order.guided[path] !== undefined && listed.has(path)))
}

/** The project's reason, when it is about every one of `paths`. */
export const guidedReason = (order: ReviewOrder, paths: string[]) => {
  const reason = order.guided[paths[0] ?? '']
  return reason !== undefined && paths.every((path) => order.guided[path] === reason) ? `REVIEW.md: ${reason}` : undefined
}

/** Neighbours with the same reason (none where no rule is about them), so a reason stands only over its own files. */
export function byReason<T>(order: ReviewOrder, items: T[], pathOf: (item: T) => string) {
  const runs: { reason?: string; items: T[] }[] = []
  for (const item of items) {
    const reason = guidedReason(order, [pathOf(item)])
    if (runs.length && runs.at(-1)!.reason === reason) runs.at(-1)!.items.push(item)
    else runs.push({ reason, items: [item] })
  }
  return runs
}

export function refineOrder(base: ReviewOrder, raw: unknown, pinned: ReadonlySet<string>): ReviewOrder {
  const candidate = record(raw)
  const steps = base.steps.map((step) => ({ ...step, paths: [] as string[] }))
  const owners = new Map(base.steps.flatMap(({ id, paths }) => paths.map((path) => [path, id] as const)))
  // Keep the prefix intact so a pinned row keeps its step and its position.
  const originalPaths = base.steps.flatMap(({ paths }) => paths)
  const lastPinned = originalPaths.reduce((last, path, i) => pinned.has(path) ? i : last, -1)
  const fixed = new Set(originalPaths.slice(0, lastPinned + 1))
  const lastFixedStep = owners.get(originalPaths[lastPinned] ?? '') ?? FIRST
  const claimed = new Set<string>()
  const restoredFeatures = record(candidate.features)
  const features = Object.create(null) as Record<string, string>
  for (const item of list(candidate.steps).slice(0, labels.length)) {
    const { id, name, reason, bundles, paths } = record(item)
    const step = steps.find((step) => step.id === id)
    if (!step || id === skim || id === FIRST) continue
    const add = (path: unknown, feature = '') => {
      if (step.id < lastFixedStep || typeof path !== 'string' || !owners.has(path) || owners.get(path) === skim || base.guided[path] !== undefined || claimed.has(path) || fixed.has(path)) return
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
  const { unrefined: _, ...kept } = base
  return { ...kept, steps: steps.filter(({ paths }) => paths.length), features, relations }
}

/** The order as it was last shown. A file it cannot place is where `base` has it. */
export function restoreReviewOrder(base: ReviewOrder, value: unknown, language: Locale): ReviewOrder | undefined {
  const saved = record(value)
  if (!Array.isArray(saved.steps)) return
  const relations = new Set(list(saved.relations).map((pair) => JSON.stringify(pair)))
  const owners = new Map(base.steps.flatMap(({ id, paths }) => paths.map((path) => [path, id] as const)))
  const reasons = record(saved.guided)
  const savedFeatures = record(saved.features)
  const guided = Object.create(null) as Record<string, string>
  const features = Object.create(null) as Record<string, string>
  const steps = emptySteps(language)
  for (const item of saved.steps) {
    const { id, name, reason, paths } = record(item)
    const step = steps.find((step) => step.id === id)
    if (!step) continue
    step.name = label(name, 48) || step.name
    step.reason = label(reason, 140) || step.reason
    for (const path of list(paths)) {
      const own = typeof path === 'string' ? owners.get(path) : undefined
      if (typeof path !== 'string' || own === undefined) continue
      const why = label(reasons[path], 140)
      // Only a rule puts a file first or in skim, or takes a generated file out of it.
      if (!why && id !== own && (id === FIRST || id === skim || (own === skim && base.guided[path] === undefined))) continue
      owners.delete(path)
      step.paths.push(path)
      if (why) guided[path] = why
      const feature = label(savedFeatures[path], 48)
      if (feature) features[path] = feature
    }
  }
  for (const { id, paths } of base.steps) for (const path of paths) {
    if (!owners.has(path)) continue
    steps[id - FIRST]!.paths.push(path)
    if (base.guided[path] !== undefined) guided[path] = base.guided[path]
  }
  return {
    steps: steps.filter(({ paths }) => paths.length), features, guided,
    relations: base.relations.filter((pair) => relations.has(JSON.stringify(pair))),
    ...(typeof saved.review === 'string' ? { review: saved.review } : {}), ...(saved.unrefined === true ? { unrefined: true } : {})
  }
}

export function bundlesOf(step: OrderStep, order: ReviewOrder, tree = false) {
  if (step.paths.length <= FILES_PER_COLUMN) return []
  const folders = new Set(step.paths.map(folder))
  if (tree && (folders.size > 1 || !step.paths.some((path) => order.features[path]))) return []
  const bundles = new Map<string, { name: string; paths: string[] }>()
  let previous: { key: string; group: { name: string; paths: string[] } } | undefined
  for (const path of step.paths) {
    const name = (folders.size > 1 ? folder(path) : order.features[path] || folder(path)) || './'
    // Files REVIEW.md speaks of never share a bundle with others.
    const key = JSON.stringify([name, order.guided[path]])
    if (tree) {
      if (previous?.key !== key) {
        previous = { key, group: { name, paths: [] } }
        bundles.set(path, previous.group)
      }
      previous.group.paths.push(path)
    } else {
      const bundle = bundles.get(key) ?? { name, paths: [] }
      bundle.paths.push(path)
      bundles.set(key, bundle)
    }
  }
  return [...bundles.values()]
}

export type FileTreeNode = string | { name: string; folder: string; paths: string[]; children: FileTreeNode[] }

/** Consecutive runs keep the order in the diff, even when a folder recurs. */
export function fileTreeOf(paths: string[], parent = ''): FileTreeNode[] {
  const nodes: FileTreeNode[] = []
  for (let i = 0; i < paths.length;) {
    const path = paths[i]!
    const slash = path.indexOf('/', parent.length)
    if (slash < 0) {
      nodes.push(path)
      i++
      continue
    }
    const folder = path.slice(0, slash + 1)
    let end = i + 1
    while (paths[end]?.startsWith(folder)) end++
    const own = paths.slice(i, end)
    const name = folder.slice(parent.length, -1)
    const children = fileTreeOf(own, folder)
    const only = children.length === 1 ? children[0] : undefined
    nodes.push(only && typeof only !== 'string' ? { ...only, name: `${name}/${only.name}` } : { name, folder, paths: own, children })
    i = end
  }
  return nodes
}

/** `raise` puts the files the model lifted out of REVIEW.md's skim (raisedBy) in their own steps first. */
export async function requestOrder(base: ReviewOrder, call: () => Promise<unknown>, pinned: () => ReadonlySet<string>, raise?: (paths: ReadonlySet<string>, pinned: ReadonlySet<string>) => ReviewOrder) {
  try {
    const raw = await call()
    if (!raw) return base
    const rows = pinned()
    const raised = raisedBy(base, raw)
    return refineOrder(raise && raised.size ? raise(raised, rows) : base, raw, rows)
  } catch {
    return base
  }
}
