/** Walkthrough of a finding's explanation, and the check that keeps it honest. Pure: shared by the
 *  editor and its tests. */
import { type Answer, type AnswerChoice, type CitationOrigin, type CodePlace, type CodeRef, type ExplainRequest, type Finding, fileStatus, isRepoPath, placeRef, type Review, type ReviewFile, type Step } from './format'
import type { Block, Inline } from './markdown'
import { coded, t } from './i18n'
import { codeLine, type PrIntent, realPath } from './pr-digest'

/** One stop of the walkthrough: a claim, a code step, or one hop of a trace. */
export type Stop = {
  key: string
  stepId: string
  kind: 'claim' | 'code' | 'hop'
  /** Hop index inside its trace. */
  hop?: number
  id?: string
  path: string
  ref: CodeRef
  line: number
  endLine?: number
  note: string
  snippet?: string
  unconfirmed?: true
  symbol?: string
} & CitationRead & Pick<CitationPlace, 'verification'>

/** The stops in order: the claim points at the finding's own lines, on the old side for a deleted
 *  `file` (its findings sit on its old lines), else the new side.
 *  `track`: an on-the-spot answer's id; its walkthrough is that answer's steps only. */
export function walkStops(f: Finding, track?: string, file?: Pick<ReviewFile, 'status' | 'hunks'>): Stop[] {
  const claimRef: CodeRef = file && fileStatus(file) === 'deleted' ? 'base' : 'head'
  const stops: Stop[] = []
  const steps = track ? (answerOf(f, track)?.steps ?? []) : (f.explain?.steps ?? [])
  for (const s of steps) {
    if (s.kind === 'claim') stops.push({ key: s.id, stepId: s.id, kind: 'claim', path: f.file, ref: claimRef, line: f.line, ...(f.endLine ? { endLine: f.endLine } : {}), note: s.text })
    else if (s.kind === 'code') stops.push({ ...s, key: s.id, stepId: s.id })
    else s.hops.forEach((h, i) => stops.push({ ...h, key: `${s.id}#${i}`, stepId: s.id, kind: 'hop', hop: i }))
  }
  return stops
}

export function answerRefs(text: string, code = false, paths?: ReadonlySet<string>) {
  const quoted = code && /^([^:\r\n]+?):(\d+)(?=\s*$|[-–]\d+$)/u.exec(text)
  const matches = quoted ? [quoted] : [...text.matchAll(/(?<![\p{L}\p{N}_./:-])(?:\.\/)?((?:[\p{L}\p{N}_.-]|\[[\p{L}\p{N}_.-]+\])+(?:\/(?:[\p{L}\p{N}_.-]|\[[\p{L}\p{N}_.-]+\])+)*):(\d+)(?![\p{L}\p{N}_])/gu)]
  return matches
    .filter((m) => isRepoPath(m[1]) && Number(m[2]) > 0 && Number.isSafeInteger(Number(m[2])) &&
      (code || !/^\d+$/.test(m[1]) || m[0].startsWith('./') || paths?.has(m[1])))
    .map((m) => ({ text: m[0], at: m.index!, path: m[0].startsWith('./') && !m[1].startsWith('./') ? './' + m[1] : m[1], line: Number(m[2]) }))
}

/** A label can contain prose and citations. A path-shaped label keeps spaces inside the path. */
export function diagramRefs(label: string, paths?: ReadonlySet<string>): (ReturnType<typeof answerRefs>[number] & { pathHint?: string })[] {
  let offset = 0
  return label.split(/(<br\s*\/?\s*>|\r?\n)/gi).flatMap((row, i) => {
    const start = offset
    offset += row.length
    if (i % 2) return []
    const [whole] = answerRefs(row.trim(), true)
    const refs = answerRefs(row, false, paths)
    if (whole && refs.length === 1 && refs[0].path !== whole.path) {
      return [{ ...refs[0], text: whole.text, at: start + row.indexOf(whole.text), pathHint: whole.path }]
    }
    return refs.map((ref) => ({ ...ref, at: start + ref.at }))
  })
}

export function mermaidSourceRefs(source: string, paths?: ReadonlySet<string>) {
  const sequence = /^\s*sequenceDiagram\b/.test(source)
  let offset = 0
  return source.split('\n').flatMap((row) => {
    const start = offset
    offset += row.length + 1
    const label = sequence && /^(?:\s*(?:Note\s+(?:over|left of|right of)\s+[^:]+|[^:\s]+\s*[-=.]+[<>x)]+[^:]+):\s*|\s*(?:actor|participant)\s+\S+\s+as\s+)/i.exec(row)
    if (label) return diagramRefs(row.slice(label[0].length), paths).map((ref) => ({ ...ref, at: start + label[0].length + ref.at }))
    let partStart = start
    return row.split('"').flatMap((part, i) => {
      const at = partStart
      partStart += part.length + 1
      return (i % 2 ? diagramRefs(part, paths) : answerRefs(part, false, paths)).map((ref) => ({ ...ref, at: at + ref.at }))
    })
  })
}

export type { CitationOrigin }
export function questionOrigin(q?: Pick<ExplainRequest, 'origin' | 'text'>, files: readonly ReviewFile[] = []): CitationOrigin | undefined {
  if (q?.origin) return q.origin
  const text = q?.text ?? ''
  const fence = text.indexOf('\n```')
  const line = fence >= 0 ? text.slice(0, fence).split('\n').at(-1) : undefined
  const base = line?.match(/^(.*) (?:base|\(base\))$/)?.[1]
  const location = placeRef(base?.replace(/:(\d+) to (\d+)$/, ':$1-$2'))
  if (!location) return
  const path = files.some((file) => file.path === location.path) ? location.path : realPath(location.path)
  return isRepoPath(path) ? { ...location, path, ref: 'base' } : undefined
}
export type CitationRead = { resolveSuffix?: true; /** The file of the thread the citation is in (rankMatches). */ near?: string; /** The file the person chose among several matches. */ pick?: string; deletedFallback?: string; preferred?: Pick<CodePlace, 'path' | 'ref'>[] }
export type CitationPlace = CodePlace & CitationRead & { verification?: Pick<CodePlace, 'line' | 'endLine' | 'snippet'> }

/** The pinned source of line numbers in an answer. A ref pair fixes its merge base too. */
export function citationRef(r: Review, ref: CodeRef): string | undefined {
  const sha = (name?: string) => name && /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(name) ? name : undefined
  const head = r.github?.headSha ?? r.repo?.headSha ?? (r.repo?.readAt ? undefined : sha(r.repo?.head))
  if (ref === 'head') return head
  const merge = r.github?.mergeBase ?? r.repo?.mergeBase
  const base = r.github?.baseSha ?? sha(r.repo?.base)
  const before = head ?? r.repo?.readAt
  return merge ?? (base && before ? `${base}...${before}` : undefined)
}

export function citationRevision(r: Review, ref: CodeRef): string | undefined {
  const at = citationRef(r, ref)
  if (!at) return
  const [base, head] = at.split('...')
  return head ? `the merge base of ${base} and ${head}` : `commit ${base}`
}

export function citationPlace(path: string, line: number, files: ReviewFile[], steps: Step[] = [], origin?: CitationOrigin, pathHint?: string): CitationPlace {
  const covered = steps.flatMap((s) => s.kind === 'trace' ? s.hops : s.kind === 'code' ? [s] : [])
    .filter((s) => s.line <= line && line <= (s.endLine ?? s.line))
  const hinted = pathHint?.replace(/^\.\//, '')
  const ref = origin?.ref ?? 'head'
  const hintSteps = covered.filter((s) => s.path === hinted)
  const hintStep = hintSteps.find((s) => s.ref === ref) ?? hintSteps[0]
  if (hintStep && !hintStep.unconfirmed) {
    path = hintStep.path
    pathHint = undefined
  }
  const exactPath = path.startsWith('./')
  path = path.replace(/^\.\//, '')
  const prefer = (place: CitationPlace) => {
    const exact = [
      ...(pathHint ? [{ path: pathHint, ref: hintStep?.ref ?? ref }] : []),
      ...(!file && !exactPath && place.path.endsWith('/' + path) ? [{ path, ref }] : [])
    ]
    return exact.length ? { ...place, preferred: exact } : place
  }
  const file = files.find((f) => f.path === path)
  const exact = covered.filter((s) => s.path === path)
  const matches = exact.length || file || exactPath ? exact : covered.filter((s) => s.path.endsWith('/' + path))
  const oneFile = new Set(matches.map((s) => s.path)).size === 1
  const oneSide = new Set(matches.map((s) => s.ref)).size === 1
  const place = oneFile ? (origin && matches.find((s) => s.ref === origin.ref)) ?? (oneSide ? matches[0] : undefined) : undefined
  if (place) return prefer({
    path: place.path, line, ref: place.ref, note: place.note,
    ...(place.unconfirmed ? { unconfirmed: true } : {}),
    ...(place.snippet !== undefined || place.endLine !== undefined ? { verification: { line: place.line, endLine: place.endLine, snippet: place.snippet } } : {})
  })
  const previousPath = origin?.ref === 'base' ? files.find((f) => f.path === origin.path)?.previousPath : undefined
  if (origin && (origin.path === path || previousPath === path || (!file && !exactPath && origin.path.endsWith('/' + path))) &&
      origin.line <= line && line <= (origin.endLine ?? origin.line)) {
    return prefer({ path: origin.path, ref: origin.ref, line, note: `${path}:${line}` })
  }
  const suffix = file || exactPath ? [] : files.filter((f) => f.path.endsWith('/' + path))
  if (file && fileStatus(file) === 'deleted') return prefer({ path, line, ref: 'base', note: `${path}:${line}` })
  const deleted = suffix.length === 1 && fileStatus(suffix[0]) === 'deleted' ? suffix[0].path : undefined
  return prefer({ path, line, ref, note: `${path}:${line}`, ...(oneFile && !oneSide ? { unconfirmed: true } : {}), ...(!file && !exactPath ? { resolveSuffix: true, ...(origin ? { near: origin.path } : {}) } : {}), ...(deleted && ref === 'head' ? { deletedFallback: deleted } : {}) })
}

/** The files a shortened path can mean, the likeliest first: one this PR changes, then the one that shares the most leading
 *  folders with `near`, or without it with a changed file. */
export function rankMatches(matches: string[], files: ReviewFile[], near?: string): string[] {
  const changed = new Set(files.flatMap((f) => f.previousPath ? [f.path, f.previousPath] : [f.path]))
  const folders = [...new Set((near ? [near] : [...changed]).map((path) => path.slice(0, path.lastIndexOf('/') + 1)))].map((folder) => folder.split('/').slice(0, -1))
  const shared = (path: string) => {
    const parts = path.split('/').slice(0, -1)
    return folders.reduce((most, folder) => {
      const apart = folder.findIndex((name, i) => name !== parts[i])
      return Math.max(most, apart < 0 ? folder.length : apart)
    }, 0)
  }
  return matches.map((path) => ({ path, changed: Number(changed.has(path)), shared: shared(path) }))
    .sort((a, b) => b.changed - a.changed || b.shared - a.shared).map((x) => x.path)
}

export function answerPlaces(blocks: Block[], files: ReviewFile[], steps: Step[] = [], origin?: CitationOrigin): (Step & CitationRead)[] {
  if (steps.length) return steps
  const places = new Map<string, Step & CitationRead>()
  const paths = new Set(files.map((file) => file.path))
  const inlineRefs = (parts: Inline[]): ReturnType<typeof diagramRefs> => parts.flatMap(p =>
    p.t === 'link' ? [] : 'children' in p ? inlineRefs(p.children) : p.file && isRepoPath(p.file.path) ? [{ ...p.file, text: p.text, at: 0 }] : answerRefs(p.text, p.t === 'code', paths))
  const blockRefs = (block: Block): ReturnType<typeof diagramRefs> => {
    if (block.kind === 'code') return block.lang.toLowerCase() === 'mermaid'
      ? mermaidSourceRefs(block.text, paths)
      : answerRefs(block.text, false, paths)
    if (block.kind === 'list') return block.items.flatMap(item => item.blocks.flatMap(blockRefs))
    if ('blocks' in block) return [...(block.kind === 'details' ? inlineRefs(block.summary ?? []) : []), ...block.blocks.flatMap(blockRefs)]
    return inlineRefs(block.kind === 'table' ? [block.header, ...block.rows].flat(2) : 'inline' in block ? block.inline : [])
  }
  for (const ref of blocks.flatMap(blockRefs)) {
    const place = citationPlace(ref.path, ref.line, files, [], origin, ref.pathHint)
    const id = `${place.ref}:${ref.pathHint ?? (place.preferred ? ref.path : place.path)}:${place.line}`
    if (!places.has(id)) places.set(id, { ...place, id, kind: 'code' })
  }
  return [...places.values()]
}

export const answersOf = (f: Finding): Answer[] => f.explain?.answers ?? []
export const answerOf = (f: Finding, id: string) => answersOf(f).find((a) => a.id === id)

export const claimOf = (f: Finding) => f.explain?.steps.find((s) => s.kind === 'claim')
export const AGENT_WAIT_S = 60

/** Requests the agent has not answered yet. */
export const openRequests = (f: Finding) => (f.explain?.requests ?? []).filter((r) => !r.answeredAt && !r.error)

/** Earlier failed deliveries stay in the review history. Older retries only recorded their text. */
export function visibleRequests(f: Finding, keep?: (q: ExplainRequest) => boolean): ExplainRequest[] {
  const requests = f.explain?.requests ?? []
  return requests.filter((q) => keep?.(q) || !requests.some((r) => r.retryOf === q.id ||
    (q.error && r.at > q.at && r.walkStop === q.walkStop && r.text === q.text && r.agent === q.agent && (q.text || r.kind === q.kind))))
}

export function requestSteps(f: Finding, q: ExplainRequest): Step[] {
  const steps = f.explain?.steps ?? []
  const ids = q.stepIds
  if (ids) return steps.filter((s) => ids.includes(s.id))
  if (!q.answeredAt || q.answeredLive) return []
  // shortcut: old writes had no step ids, so use a lone unclaimed trace for a lone unpaired answer.
  const unpaired = visibleRequests(f).filter((r) => r.answeredAt && !r.answeredLive && !r.stepIds &&
    !f.thread.some((m) => m.from === 'agent' && m.requestId === r.id))
  const claimed = new Set(f.explain?.requests.flatMap((r) => r.stepIds ?? []))
  const traces = steps.filter((s) => s.kind === 'trace' && !claimed.has(s.id))
  return unpaired.length === 1 && unpaired[0].id === q.id && traces.length === 1 ? traces : []
}

/** `reason` is coded text (src/i18n): show it with `text`. */
export type Check = { ok: true } | { ok: false; reason: string }

/** Does the code say what the agent claims? The file must exist at the ref, the lines must be in it,
 *  and `snippet` (when given) must equal those lines as written: only line endings (\\r) are set aside, since indentation is code
 *  (src/gh-model.ts follows lines by the same rule). `text` undefined = file missing. */
export function verifyPlace(p: Pick<CodePlace, 'path' | 'ref' | 'line' | 'endLine' | 'snippet' | 'unconfirmed'>, text: string | undefined, missing = coded('check.noFile')): Check {
  if (text === undefined) return { ok: false, reason: coded('check.missingAt', { what: missing, ref: p.ref, path: p.path }) }
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  const end = p.endLine ?? p.line
  if (end > lines.length) return { ok: false, reason: coded('check.noLines', { range: `${p.line}${end !== p.line ? `–${end}` : ''}`, n: lines.length }) }
  // Matching text at a guessed line may be another function's (src/gh-model.ts place).
  const matched: Check = p.unconfirmed ? { ok: false, reason: coded('check.unconfirmed') } : { ok: true }
  if (p.snippet === undefined) return matched
  const bare = (l: string) => l.replace(/\r$/, '')
  // Every line of it counts, a blank or whitespace-only one too; only the line ending after its last line is not one.
  const want = p.snippet.replace(/\r?\n$/, '').split('\n').map(bare)
  const got = lines.slice(p.line - 1, p.line - 1 + Math.max(want.length, end - p.line + 1))
  // As written, or with a control character as the prompt showed it, which a quote may copy; never a real one for the file's own `\u001b`.
  return want.length === got.length && got.every((l, i) => want[i] === bare(l) || want[i] === codeLine(l)) ? matched : { ok: false, reason: coded('check.mismatch', { line: p.line }) }
}

// ---- "이해 안 됨", answered on the spot (src/explainer.ts runs the model in the worker) ----

export type ExplainChoice = AnswerChoice
export const CHOICES: { choice: Exclude<ExplainChoice, 'more'> }[] = [{ choice: 'why' }, { choice: 'path' }, { choice: 'fix' }]
export const choiceLabel = (c: Exclude<ExplainChoice, 'more'>) => t(`choice.${c}`)
/** How files written before answers existed spelled the choices in request text (data, read by liftLiveSteps only). */
const LEGACY_CHOICE_TEXT: Record<Exclude<ExplainChoice, 'more'>, string> = { why: '왜 문제인지', path: '어떤 경로로 터지는지', fix: '어떻게 고치는지' } // i18n-exempt: old file data
/** A window of one file at one ref, with its first line number. */
export type ExplainFile = { path: string; ref: CodeRef; from: number; text: string }
export type ExplainAsk = {
  requestId: string
  choice: ExplainChoice
  /** The person's own words, if any. Only these say what they ask for (routeMode, the investigator's fetchRules): the code they
   *  quoted is the change's, so it stays in `quote` until the prompt is written (src/explainer.ts quotedCode). */
  text?: string
  quote?: { text: string; where?: string }
  finding: { id: string; title: string; severity: string; file: string; line: number; endLine?: number; message: string; suggestion?: string; claim: string }
  /** The finding's chain (numbered ①… in the prompt, as on the card) and earlier answers' steps: the
   *  answer refers to these instead of repeating them. */
  steps: Step[]
  earlier?: Step[]
  files: ExplainFile[]
  /** The PR the code is from, when it is loaded. */
  pr?: PrIntent
  /** The walkthrough step it was asked at; the answer attaches there. */
  stepId?: string
  /** `investigate`: run a read-only check in the review's workspace instead of explaining from the files. */
  mode?: 'explain' | 'investigate'
  /** Orca's UI language (BCP-47): the answer, notes and progress lines are written in it. */
  locale?: string
}

/** A request that asks to check something (run, search, fetch, look at what is deployed) is investigated;
 *  anything else is explained from the review's files. The three quick choices always explain. `text`: the person's words only. */
const CHECK = /確認して|調べて|検索して|実行して|检查|确认|搜索|运行|查一下|verifica|comprueba|busca|ejecuta|vérifie|cherche|exécute|confere|procura|executa|roda|확인해|확인 ?좀|체크|검사해|찾아|검색|조회|실행|돌려|열어 ?봐|가져와|받아 ?봐|배포된|실제로|들어 ?있는지|있는지 ?봐|맞는지 ?봐|\b(check|verify|search|look ?up|run|fetch|grep|find out|confirm)\b/i // i18n-exempt: words people type
export const routeMode = (text: string | undefined): 'explain' | 'investigate' => (text && CHECK.test(text) ? 'investigate' : 'explain')
export const verdictLabel = (v: 'confirmed' | 'refuted' | 'unknown') => t(`verdict.${v}`)
/** `sentMs`: when the question went to the CLI (after its warm-up); `firstPieceMs`: the first streamed text. */
export type ExplainResult = { answer?: string; steps: Step[]; dropped: string[]; ms: number; sentMs?: number; firstPieceMs?: number; firstStepMs?: number; error?: string }

/** The lines worth showing: whole small files, else windows around the places that matter, merged. */
export function fileWindows(text: string, focus: { line: number; endLine?: number }[], pad = 60, whole = 400): { from: number; text: string }[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  if (lines.length <= whole || !focus.length) return [{ from: 1, text: lines.slice(0, whole).join('\n') }]
  const spans = focus.map((p) => [Math.max(1, p.line - pad), Math.min(lines.length, (p.endLine ?? p.line) + pad)] as [number, number]).sort((x, y) => x[0] - y[0])
  const merged: [number, number][] = []
  for (const s of spans) {
    const last = merged.at(-1)
    if (last && s[0] <= last[1] + 1) last[1] = Math.max(last[1], s[1])
    else merged.push([...s])
  }
  return merged.map(([a, b]) => ({ from: a, text: lines.slice(a - 1, b).join('\n') }))
}


/** What the person asked, as the answer row's heading: "어떤 경로로 터지는지에 대한 답". */
export function questionLabel(a: Pick<Answer, 'choice' | 'question'>): string {
  if (a.question) return t('answer.to', { q: a.question })
  return a.choice === 'more' ? t('answer.more') : t('answer.choice', { choice: choiceLabel(a.choice) })
}

// ---- no repeats: an answer step must add a place or a point the chain did not cover ----

type Place = Pick<CodePlace, 'path' | 'ref' | 'line' | 'endLine' | 'note'>
const placesOf = (s: Step): Place[] => (s.kind === 'code' ? [s] : s.kind === 'trace' ? s.hops : [])
const sameSpot = (a: Place, b: Place) => a.path === b.path && a.ref === b.ref && a.line === b.line && (a.endLine ?? a.line) === (b.endLine ?? b.line)
/** Character bigrams (whitespace dropped): close enough for short Korean or English notes. */
const bigrams = (t: string) => {
  const c = t.replace(/\s+/g, '').toLowerCase()
  return new Set(Array.from({ length: Math.max(0, c.length - 1) }, (_, i) => c.slice(i, i + 2)))
}
/** Overlap of two notes, 0..1 (Jaccard on bigrams). */
export function noteOverlap(a: string, b: string): number {
  const x = bigrams(a)
  const y = bigrams(b)
  if (!x.size || !y.size) return 1
  let both = 0
  for (const g of x) if (y.has(g)) both++
  return both / (x.size + y.size - both)
}
/** Below this overlap a note at an already-shown place counts as a new point. */
export const NEW_POINT = 0.3

/** Why an answer step repeats `existing` (claim steps never belong in an answer), or null to keep it.
 *  A code step at a place already shown is kept only when its note says something clearly new; a trace
 *  is dropped only when every hop repeats. */
export function repeatOf(step: Step, existing: Step[]): string | null {
  if (step.kind === 'claim') return 'a claim step in an answer (the answer text replaces it)'
  const shown = existing.flatMap(placesOf)
  const repeats = (p: Place) => shown.find((e) => sameSpot(e, p) && noteOverlap(e.note, p.note) >= NEW_POINT)
  const hits = placesOf(step).map(repeats)
  if (hits.every(Boolean)) return `same place as an existing step (${hits.map((h) => `${h!.path}:${h!.line}`).join(', ')})`
  return null
}

// ---- migration: live steps appended to the chain (before answers existed) become answers ----

const LIVE_ID = /^live-(.+)-\d+$/
/** The finding with its appended live steps moved into answers (content kept), or the same object. */
export function liftLiveSteps(f: Finding): Finding {
  const steps = f.explain?.steps ?? []
  if (!steps.some((s) => s.live)) return f
  const groups = new Map<string, Step[]>()
  for (const s of steps.filter((x) => x.live)) {
    const key = LIVE_ID.exec(s.id)?.[1] ?? 'live'
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  const requests = f.explain?.requests ?? []
  const lifted: Answer[] = [...groups].map(([key, group]) => {
    const q: ExplainRequest | undefined = requests.find((r) => r.id.startsWith(key))
    const label = CHOICES.map((c) => ({ choice: c.choice, label: LEGACY_CHOICE_TEXT[c.choice] })).find((c) => q?.text?.startsWith(c.label))
    const choice: AnswerChoice = label?.choice ?? (q?.kind === 'trace' ? 'path' : 'more')
    const question = (label ? q!.text!.slice(label.label.length).replace(/^:\s*/, '') : q?.kind === 'question' ? q.text : '') || undefined
    const answer = group.filter((s) => s.kind === 'claim').map((s) => (s.kind === 'claim' ? s.text : '')).join(' ') || undefined
    return {
      id: `answer-${q?.id ?? key}`,
      ...(q ? { requestId: q.id } : {}),
      choice,
      ...(question ? { question } : {}),
      at: q?.answeredLive ?? q?.at ?? new Date(0).toISOString(),
      ...(answer ? { answer } : {}),
      steps: group.filter((s) => s.kind !== 'claim')
    }
  })
  const explain = f.explain!
  return { ...f, explain: { ...explain, steps: steps.filter((s) => !s.live), answers: [...(explain.answers ?? []), ...lifted] } }
}
