// Explanations (whole-file text, checks, the walkthrough E, 묻기 ?) and the indicators: 예상 비용, 검사 and
// 마지막으로 본 이후.
import type { Answer, CodeRef, ExplainRequest, Finding, Review, ReviewFile, Step } from '../src/format'
import { readHead } from '../src/format'
import { answerOf, answersOf, type Check, choiceLabel, claimOf, type ExplainAsk, type ExplainChoice, type ExplainFile, fileWindows, questionLabel, routeMode, type Stop, verifyPlace, walkStops } from '../src/explain'
import { fixAnswers, orderFindings } from '../src/decisions'
import { findingLines, zoneAnchors } from '../src/diff-model'
import type { InvestigateResult } from '../src/investigator'
import * as monaco from '../vendor/monaco/monaco.js'
import { withQuote } from '../src/cursor/interact'
import { promptPath } from '../src/pr-digest'
import { coded, locale, t, text as textOf } from '../src/i18n'
import { onFrame, frameRequest, ofTab, sent, tab, waits, whole, why } from './pending'
import { asLedger, breakdown, emptyLedger, type Ledger, ledgerKey, usd } from '../src/cost'
import { agentItems, type CheckStatus, checkSummary, type ProjectCheck } from '../src/checks'
import { type Delta, type DeltaItem, deltaItems, deltaOf, isEmpty, markSeen, newReply, type OutsideChange, type Seen, snapshot } from '../src/decisions'
import { act, current, currentId, cursor, diffEl, draft, flash, focusBox, focusFinding, hub, inWorkspace, keepPopupFocus, mode, openMode, render, review, selectWalkFile, scrollBehavior, setDraft, setMode, setReview, sevVar, slots, typography, walkEl } from './main'
import { addZone, button, h, newId, now, sections } from './diff'
import { hunksDiff, kbtn, renderBar, stepAsk } from './cards'
import { sameReview } from '../src/merge'
import { LONG } from './github'

// ---- explanations: whole files, checks, the walkthrough ----
type FileText = { text?: string; error?: string }
/** Whole-file text read from git per (workspace, actual ref, path), for this editor session only; a failed
 *  read is not kept, so the next look asks again. Embedded content is read from the review each time. */
const fileCache = new Map<string, Promise<FileText>>()
/** Where `fileText` reads one side of `path` for the review shown: its embedded text, or git (workspace, commit, path). */
function sourceOf(ref: CodeRef, path: string, r = review!) {
  const file = r.files.find((f) => f.path === path)
  if (file?.content?.[ref] !== undefined) return { content: file.content, text: file.content[ref]! }
  if (!r.repo) return {}
  // The base side is read at the merge base (`base...head`), as the diff is; the head at the commit the diff was read at.
  const head = readHead(r.repo) ?? r.repo.head
  // A renamed file's base side is under its old path.
  const at = ref === 'base' ? (file?.previousPath ?? path) : path
  return { where: { ...inWorkspace(r), ref: ref === 'base' ? `${r.repo.mergeBase ?? r.repo.base}...${head}` : head, path: at } }
}
const contentIds = new WeakMap<object, number>()
let contentCount = 0
/** `sourceOf` as a key: embedded text by its object (a review written again gets new ones: checked again, never stale). */
function sourceKey(ref: CodeRef, path: string): string {
  const { content, where } = sourceOf(ref, path)
  if (!content) return JSON.stringify(where ?? null)
  if (!contentIds.has(content)) contentIds.set(content, ++contentCount)
  return `embedded ${contentIds.get(content)} ${ref}`
}
function fileText(ref: CodeRef, path: string): Promise<FileText> {
  const { text, where } = sourceOf(ref, path)
  if (text !== undefined) return Promise.resolve({ text })
  if (!where) return Promise.resolve({ error: coded('error.noSource') })
  const key = JSON.stringify(where)
  let got = fileCache.get(key)
  if (!got) {
    got = whole('file.read', { ref: where.ref, path: where.path }).then(
      ({ text }) => ({ text }),
      (e: Error) => (fileCache.delete(key), { error: why(e) })
    )
    fileCache.set(key, got)
  }
  return got
}
/** Each code step and hop, checked against the real file, by the text it was read from, its finding and its place: a step
 *  the agent moved (same id), or a file read elsewhere now (other commit, old path, embedded text), is checked again. A read
 *  that ends after its source changed stores nothing (each completion takes the key again and compares). */
export const checks = new Map<string, Check | 'pending'>()
// Cleared when the workspace or commits change, so old keys do not pile up.
let checksFor = ''
const checkKey = (f: Finding, s: Stop) => JSON.stringify([sourceKey(s.ref, s.path), f.id, s.key, s.path, s.ref, s.line, s.endLine, s.snippet, s.unconfirmed])
export const checkOf = (f: Finding, s: Stop) => (s.kind === 'claim' ? undefined : checks.get(checkKey(f, s)))
const stopsOf = (f: Finding) => [walkStops(f), ...answersOf(f).map((a) => walkStops(f, a.id))].flat()
/** A card's step checks as they stand, for its redraw key (editor/diff.ts sectionSig). */
export const checksOf = (f: Finding) => stopsOf(f).map((s) => checkOf(f, s))
/** One redraw for a burst of checks landing together (a card's stops resolve in the same few ms on open). */
let soonFrame = 0
function renderSoon() {
  cancelAnimationFrame(soonFrame)
  soonFrame = requestAnimationFrame(() => render())
}
export function checkStops(f: Finding) {
  const src = JSON.stringify([inWorkspace(review), review?.repo])
  if (src !== checksFor) ((checksFor = src), checks.clear())
  for (const s of stopsOf(f)) {
    const key = checkKey(f, s)
    if (s.kind === 'claim' || checks.has(key)) continue
    checks.set(key, 'pending')
    void fileText(s.ref, s.path).then((ft) => {
      // Read from a source the review no longer has, or cleared since: dropped.
      if (checks.get(key) !== 'pending' || !review || checkKey(f, s) !== key) return
      checks.set(key, verifyPlace(s, ft.text))
      renderSoon()
    })
  }
}
export const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'
const stopLabel = (s: Stop) => (s.kind === 'claim' ? t('step.claim') : `${s.path.split('/').pop()}:${s.line}`)
/** `① 주장 → ② client.ts:20 → …`; every stop opens the walkthrough there. */
export function stopStrip(f: Finding, stops: Stop[], at?: number, track?: string) {
  return h(
    'ol',
    { class: 'steps', 'aria-label': t('steps.aria') },
    ...stops.map((s, i) => {
      const c = checkOf(f, s)
      const bad = c && c !== 'pending' && !c.ok
      return h(
        'li',
        {},
        i ? h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→') : null,
        button([`${CIRCLED[i] ?? `${i + 1}.`} `, stopLabel(s)], { class: `step${bad ? ' unverified' : ''}`, 'aria-current': String(i === at), title: bad ? t('check.failed', { reason: textOf(c.reason) }) : s.note }, () => openWalk(f.id, i, track))
      )
    })
  )
}

/** `track`: an on-the-spot answer's id; the walkthrough then runs on that answer's steps only. */
export let walk: { id: string; at: number; track?: string } | undefined
export let walkStop: Stop | undefined // the stop the walk editor shows (for the cursor)
export let walkEditor: (monaco.editor.ICodeEditor & monaco.IDisposable) | undefined
let walkDeco: monaco.editor.IEditorDecorationsCollection | undefined
let walkMotion: monaco.editor.IEditorDecorationsCollection | undefined
let motionTimer = 0
let trailLine: number | undefined
let lineMotion: Animation[] = []
let chipTimer = 0
let fileMotion: Animation | undefined
let rowMotion: Animation | undefined
let shownAt = 0
let walkZone: { id: string; zone: monaco.editor.IViewZone } | undefined
/** Each step file's text as it was read: Monaco's own has one kind of line end. */
const walkTexts = new WeakMap<monaco.editor.ITextModel, string>()
/** What the ask box in the walkthrough was drawn for. */
let askDrawn: { mode: unknown; locale: string } | undefined
/** The step last brought into view and announced: a redraw of the same one moves nothing. */
let walkPlace = ''
let walkToken = 0
const walkViews = new Map<string, unknown>() // view state per file, so returning to a file keeps its place
export const walkHost = h('div', { class: 'walk-host' })
const fileFrom = h('span', { class: 'walk-file-name' })
const fileTo = h('span', { class: 'walk-file-name' })
const fileCount = h('span', {})
const fileChip = h('span', { class: 'walk-file-chip', 'aria-hidden': 'true', hidden: true }, fileFrom, ' → ', fileTo, ' · ', fileCount)

function clearLineMotion() {
  clearTimeout(motionTimer)
  walkMotion?.clear()
  trailLine = undefined
  for (const animation of lineMotion) animation.cancel()
  lineMotion = []
}

function clearWalkMotion() {
  clearLineMotion()
  fileMotion?.cancel()
  rowMotion?.cancel()
}

export function openWalk(id: string, at = 0, track?: string) {
  const f = review?.findings.find((x) => x.id === id)
  if (!f || !walkStops(f, track).length) return
  if (currentId !== id) focusFinding(id, false)
  walk = { id, at, ...(track ? { track } : {}) }
  render()
}
export function closeWalk(understood = false) {
  walk = undefined
  walkStop = undefined
  walkPlace = ''
  cursor?.signal({ kind: 'walk-closed' })
  if (understood) flash(t('walk.done'), 2000, false)
  render()
  requestAnimationFrame(() => scrollToCurrent('auto'))
}
/** The step on screen now, by the walkthrough's state (walkStop follows once its file is read). */
export const stopNow = (): Stop | undefined => {
  const f = walk && review?.findings.find((x) => x.id === walk!.id)
  const stops = f ? walkStops(f, walk!.track, review!.files.find((x) => x.path === f.file)) : []
  return stops[Math.min(walk?.at ?? 0, stops.length - 1)]
}
export function walkStep(delta: number) {
  const f = walk && review?.findings.find((x) => x.id === walk!.id)
  if (!f) return
  const n = walkStops(f, walk!.track).length
  if (walk!.at + delta >= n) return closeWalk(true)
  walk = { ...walk!, at: Math.max(0, walk!.at + delta) }
  render()
}

// ---- 묻기 (?): asked in the card or at a walkthrough step, answered on the spot (explained, or checked) ----
// The answer is its own track (explain.answers): the finding's chain is never changed by it.
/** `asked`: the review as the question was sent: the code the model reads is that one's (sourceOf). */
export type Live = { id: string; asked: Review; requestId: string; answerId: string; choice: ExplainChoice; text: string; request: ExplainRequest; state: 'thinking' | 'error' | 'partial'; error?: string; got: number; stepId?: string; investigate?: boolean; progress?: string[]; cancelled?: boolean }
/** The one answer being written (or that failed), for its card. */
export let live: Live | undefined
export function setLive(next: Live | undefined) {
  live = next
}
/** Explanations another question replaced on the card, by request id: what still arrives lands on their own finding. */
const replaced = new Map<string, Live>()
let liveChain = Promise.resolve()

/** Opens the one ask box: in the walkthrough it asks about the step on screen, else about the finding.
 *  A selection the person just made comes quoted in it (its ask offer, or ? while the offer shows). */
export function requestMore(quote = cursor?.selectionQuote()) {
  const f = walk ? review?.findings.find((x) => x.id === walk!.id) : current()
  if (!f) return
  const stepId = stopNow()?.stepId
  openMode({ kind: 'more', id: f.id, ...(stepId ? { stepId } : {}), ...(quote ? { quote } : {}) })
  // The CLI starts while the person picks: the answer meets a process that is already up.
  void tab('explain.warm', { cost: costKey }).catch(() => null)
}
export function sendMore(choice: ExplainChoice = 'more') {
  if (mode.kind !== 'more') return
  const f = review?.findings.find((x) => x.id === (mode as { id: string }).id)
  const text = withQuote(draft.trim(), mode.quote)
  const stepId = mode.stepId
  setMode({ kind: 'none' })
  setDraft('')
  if (f) void askLive(f, choice, text, stepId)
  focusBox()
}
/** Investigations end as an event (they can outlast a request): their waiters, by request id. */
const investigations = new Map<string, (r: InvestigateResult) => void>()
export async function askLive(f: Finding, choice: ExplainChoice, text: string, stepId?: string, retry?: ExplainRequest) {
  // One answer shows at a time: the one still being written goes to the agent as an open request. A check runs on, and so
  // does an explanation until the next one (one process per editor): what they bring still lands on their own finding.
  if (live?.state === 'thinking') {
    if (!live.got) act({ type: 'request', id: live.id, request: live.request })
    if (!live.investigate) replaced.set(live.requestId, live)
  }
  const investigate = !retry && choice === 'more' && routeMode(text) === 'investigate'
  const requestId = newId()
  const cost = costKey // of the review asked about, also once another is on screen
  const answerId = `answer-${requestId}` // its own id: answers and requests are different lists
  // The review agent still gets the request, as before: with the answer (answeredLive, so the finding
  // stays the person's), or alone when no answer came. shortcut: closing the editor mid-answer drops
  // it; write it up front with a pending mark if that matters.
  const said = [choice === 'more' ? undefined : choiceLabel(choice), text].filter(Boolean).join(': ')
  const request: ExplainRequest = { id: requestId, kind: retry?.kind ?? (choice === 'path' ? 'trace' : text ? 'question' : 'more'), ...(retry ? { retryOf: retry.id } : {}), ...(said ? { text: said } : {}), at: now() }
  live = { id: f.id, asked: review!, requestId, answerId, choice, text, request, state: 'thinking', got: 0, ...(stepId ? { stepId } : {}), ...(investigate ? { investigate, progress: [] } : {}) }
  render()
  cursor?.thinking(true, investigate ? t('ask.checking') : choice === 'more' ? undefined : choiceLabel(choice))

  // The code the model sees: the finding's file on both sides and every file its steps point at.
  const places = new Map<string, { ref: CodeRef; path: string; focus: { line: number; endLine?: number }[] }>()
  const add = (ref: CodeRef, path: string, line: number, endLine?: number) => {
    const p = places.get(`${ref}:${path}`) ?? { ref, path, focus: [] }
    p.focus.push({ line, ...(endLine ? { endLine } : {}) })
    places.set(`${ref}:${path}`, p)
  }
  add('head', f.file, f.line, f.endLine)
  add('base', f.file, f.line, f.endLine)
  for (const s of walkStops(f)) if (s.kind !== 'claim') add(s.ref, s.path, s.line, s.endLine)
  // A check reads the workspace itself, and an attached session is told only the finding's own lines.
  const session = !investigate && hub.sessionReady()
  const read = [...places.values()].filter((p) => !investigate && (!session || (p.ref === 'head' && p.path === f.file)))
  const files: ExplainFile[] = (
    await Promise.all(read.map(async (p) => ((text) => (text === undefined ? [] : fileWindows(text, p.focus).map((w) => ({ path: p.path, ref: p.ref, ...w }))))((await fileText(p.ref, p.path)).text)))
  ).flat()
  // Cancelled (or replaced) while the code was read: nothing was sent yet, so nothing starts.
  if (live?.requestId !== requestId) return void replaced.delete(requestId)
  if (live.cancelled) {
    cursor?.thinking(false)
    act({ type: 'request', id: live.id, request: live.request })
    live = { ...live, state: 'error', error: coded('live.cancelled') }
    return render()
  }
  const earlier = answersOf(f).flatMap((a) => a.steps)
  const ask: ExplainAsk = {
    requestId,
    choice,
    ...(text ? { text } : {}),
    finding: { id: f.id, title: f.title, severity: f.severity, file: f.file, line: f.line, ...(f.endLine ? { endLine: f.endLine } : {}), message: f.message, ...(f.suggestion ? { suggestion: f.suggestion } : {}), claim: claimOf(f)?.text ?? f.message },
    steps: f.explain?.steps ?? [],
    ...(earlier.length ? { earlier } : {}),
    files,
    ...(stepId ? { stepId } : {}),
    mode: investigate ? 'investigate' : 'explain',
    locale: locale()
  }
  if (investigate) return investigateLive(live, ask, cost)
  // An agent session is attached: the question goes to it, with the finding and the code; it answers in
  // the finding's thread (review_answer). The on-the-spot CLI answer stays the fallback without one.
  if (session) {
    live = undefined
    cursor?.thinking(false)
    const asked = review!
    const agentRequest = { ...request, agent: true as const, at: now() }
    act({ type: 'request', id: f.id, request: agentRequest })
    const where = `${promptPath(f.file)}:${f.line}${f.endLine ? `-${f.endLine}` : ''}`
    const context = [`Finding "${f.title}" (id ${f.id}) at ${where}: ${f.message}`, ...files.map((x) => `\`\`\` (from line ${x.from})\n${x.text}\n\`\`\``)].join('\n')
    void hub.askAgent([choice === 'more' ? undefined : choiceLabel(choice), text].filter(Boolean).join(': ') || t('agent.explainFinding'), context, {
      id: f.id,
      request: agentRequest,
      failed: (error) => {
        if (review && sameReview(asked, review) && !review.findings.find((x) => x.id === f.id)?.explain?.requests.find((q) => q.id === requestId)?.error)
          act({ type: 'requestError', id: f.id, requestId, error })
      }
    })
    return render()
  }
  const r: { answer?: string; steps: Step[]; error?: string } = await sent('explain.ask', { ask, cost }, { timeoutMs: 60_000 })
    .catch((e: Error) => ({ steps: [] as Step[], error: /timeout/i.test(e.message) ? coded('live.timeout', { s: 60 }) : e.message }))
  // What a lost event did not bring still lands, once.
  if (r.answer) addLive(requestId, { answer: r.answer })
  for (const step of r.steps) addLive(requestId, { step })
  await liveChain
  if (live?.requestId !== requestId) return void replaced.delete(requestId)
  cursor?.thinking(false)
  if (!live.got) {
    act({ type: 'request', id: live.id, request: live.request })
    live = { ...live, state: 'error', error: r.error ?? coded('live.noAnswer') }
    return render()
  }
  // Stopped after some steps: the row says how far it got and offers a retry; else it is simply done.
  live = r.error ? { ...live, state: 'partial', error: r.error } : undefined
  render()
}
const newAnswer = (l: Live): Answer => ({ id: l.answerId, requestId: l.requestId, choice: l.choice, ...(l.text ? { question: l.text } : {}), at: now(), steps: [], ...(l.stepId ? { stepId: l.stepId } : {}), ...(l.investigate ? { mode: 'investigate' as const } : {}) })

/** 확인을 맡기기: the worker checks in the review's workspace; progress lines show in the answer row
 *  until the verdict lands in the answer track. */
async function investigateLive(asked: Live, ask: ExplainAsk, cost: string) {
  const { requestId } = ask
  const done = new Promise<InvestigateResult>((resolve) => investigations.set(requestId, resolve))
  const started = await sent('explain.investigate', { ask, cost })
    .catch((e: Error): { started: boolean; error?: string; gen?: string } => ({ started: false, error: why(e) }))
  // Done, cancelled or its worker restarted: each resolves the one waiter, so the check ends once.
  const stop = started.started ? waits.watch(started.gen, () => investigations.get(requestId)?.({ evidence: [], ms: 0, error: coded('worker.restarted') })) : undefined
  const r = started.started ? await done : { evidence: [], ms: 0, error: started.error ?? coded('live.notStarted') }
  stop?.()
  investigations.delete(requestId)
  if (!review) return
  // Another question took its place on the card: its request is recorded already (askLive), a verdict still lands.
  const shown = live?.requestId === requestId
  if (shown) cursor?.thinking(false)
  const l = shown ? live! : asked
  if (!r.verdict) {
    if (!shown) return
    act({ type: 'request', id: l.id, request: l.request })
    live = { ...l, state: 'error', error: r.error ?? coded('live.noVerdict') }
    return render()
  }
  const answer: Answer = { ...newAnswer(l), answer: r.answer, verdict: r.verdict, ...(r.evidence.length ? { evidence: r.evidence } : {}) }
  const request = { ...l.request, answeredLive: now() }
  if (shown) live = undefined // before setReview, which draws
  setReview({
    ...review,
    findings: review.findings.map((x) =>
      x.id === l.id ? { ...x, explain: { steps: x.explain?.steps ?? [], requests: [...(x.explain?.requests ?? []).filter((q) => q.id !== requestId), request], answers: [...answersOf(x), answer] } } : x
    )
  })
}
export function cancelAgentQuestion(id: string, requestId: string) {
  act({ type: 'requestError', id, requestId, error: coded('live.cancelled') })
  void ofTab((tags) => frameRequest('explain.cancel', { requestId, finding: { id, tags } }))
    .catch((e) => flash(textOf(why(e))))
}
export function cancelLive() {
  const l = live
  if (!l || l.state !== 'thinking') return
  live = { ...l, cancelled: true } // askLive reads it once the code is read, before anything is sent
  void frameRequest('explain.cancel', { requestId: l.requestId }).catch(() => null)
  // A check ends here: its explain.done may never come (a restarted worker does not know it), and a later one finds no waiter.
  investigations.get(l.requestId)?.({ evidence: [], ms: 0, error: coded('live.cancelled') })
}
export function listenExplain() {
  onFrame('explain.done', ({ requestId, result }) => investigations.get(requestId)?.(result))
}

/** One streamed piece of the answer (its sentence or a step): code checked against the real files,
 *  saved into the answer's own track, and on the first step the walkthrough starts on that track.
 *  In arrival order. */
export function addLive(requestId: string, piece: { answer?: string; step?: Step }) {
  liveChain = liveChain.then(async () => {
    const asked = () => (live?.requestId === requestId ? live : replaced.get(requestId))
    const to = asked()
    const f = to && review?.findings.find((x) => x.id === to.id)
    if (!f || !review) return
    const had = answerOf(f, to.answerId)
    let { step } = piece
    if (step && had?.steps.some((s) => s.id === step!.id)) return
    if (!step && (!piece.answer || had?.answer)) return
    if (step) {
      // Checked before it shows, like the agent's steps: an unverified one says so from the first frame.
      const probe: Finding = { ...f, explain: { steps: [], requests: [], answers: [{ id: to.answerId, choice: to.choice, at: now(), steps: [step] }] } }
      let moved = false
      const stops = walkStops(probe, to.answerId).filter((s) => s.kind !== 'claim')
      for (const s of stops) {
        const key = checkKey(f, s)
        const { text } = await fileText(s.ref, s.path)
        if (!review) return
        if (checkKey(f, s) === key) checks.set(key, verifyPlace(s, text))
        else moved = true
      }
      if (!review) return
      // Right before it is stored, every hop against the code the question was asked about: a source that changed since (새로고침,
      // a new diff, other embedded text) makes its lines the old code's, so it says so.
      const sourceText = (s: Stop, r: Review) => ((x) => x.text ?? JSON.stringify(x.where ?? null))(sourceOf(s.ref, s.path, r))
      if (stops.some((s) => sourceText(s, to.asked) !== sourceText(s, review!))) moved = true
      const unsure = <T extends object>(x: T) => ({ ...x, unconfirmed: true as const })
      if (moved) step = step.kind === 'code' ? unsure(step) : step.kind === 'trace' ? { ...step, hops: step.hops.map(unsure) } : step
    }
    const l = asked()
    if (!l || !review) return
    const shown = l === live
    const first = !l.got
    const firstStep = !!step && !had?.steps.length
    if (shown) live = { ...l, got: l.got + 1 }
    const update = (x: Finding): Finding => {
      const answers = answersOf(x)
      const cur = answers.find((a) => a.id === l.answerId) ?? newAnswer(l)
      const next = { ...cur, ...(piece.answer ? { answer: piece.answer } : {}), steps: step ? [...cur.steps, step] : cur.steps }
      // The person got an answer: the finding stays theirs (the agent still sees the request).
      const request = { ...l.request, answeredLive: now() }
      const requests = x.explain?.requests.some((q) => q.id === requestId) ? x.explain.requests.map((q) => (q.id === requestId ? { ...q, answeredLive: request.answeredLive } : q)) : [...(x.explain?.requests ?? []), request]
      return { ...x, explain: { steps: x.explain?.steps ?? [], requests, answers: answers.some((a) => a.id === l.answerId) ? answers.map((a) => (a.id === l.answerId ? next : a)) : [...answers, next] } }
    }
    setReview({ ...review, findings: review.findings.map((x) => (x.id === f.id ? update(x) : x)) })
    // Content is arriving: it is the answer now, so the cursor's busy label goes.
    if (shown && first) cursor?.thinking(false)
    // Only when the person is still on that card and not already walking: never move them.
    if (shown && firstStep && currentId === f.id && mode.kind === 'none' && !walk) openWalk(f.id, 0, l.answerId)
  })
}

/** The walkthrough's first line: the finding's claim, or on an answer track the question and its answer. */
function walkHeadline(f: Finding, track?: string) {
  const a = track ? answerOf(f, track) : undefined
  return h(
    'div',
    { class: 'claim-line', 'data-anchor': 'walk.claim' },
    h('span', { class: 'dot', 'aria-hidden': 'true' }),
    ...(a ? [h('span', { class: 'track-q' }, questionLabel(a)), ' ', a.answer ?? ''] : [claimOf(f)?.text ?? f.title])
  )
}

export function renderWalk() {
  const f = walk && review?.findings.find((x) => x.id === walk!.id)
  const stops = f ? walkStops(f, walk!.track, review!.files.find((x) => x.path === f.file)) : []
  if (!f || !stops.length) {
    if (!walkEl.hidden) {
      walkToken++
      clearWalkMotion()
      clearTimeout(chipTimer)
      fileChip.hidden = true
      walkStop = undefined
    }
    walk = undefined
    walkPlace = ''
    walkEl.hidden = true
    diffEl.hidden = false
    return
  }
  diffEl.hidden = true
  walkEl.hidden = false
  checkStops(f)
  const at = Math.min(walk!.at, stops.length - 1)
  const stop = stops[at]
  const last = at === stops.length - 1
  // A redraw makes new buttons: the one the keyboard is on keeps the focus (Space would step forward from the page).
  const buttons = () => [...walkEl.querySelectorAll<HTMLElement>('.narration button')]
  const nameOf = (b: HTMLElement) => b.getAttribute('aria-keyshortcuts')?.split(' ')[0] ?? b.textContent // not its place: a streamed step adds one
  const held = buttons().find((b) => b === document.activeElement && b.matches(':focus-visible'))
  const parts = [
    walkHeadline(f, walk!.track),
    stopStrip(f, stops, at, walk!.track),
    h(
      'div',
      { class: 'nav', 'data-anchor': 'walk.nav' },
      h('span', { class: 'walk-location' },
        h('span', { class: 'where', role: 'status', 'aria-live': 'polite' }, t('walk.where', { at: at + 1, n: stops.length, place: `${stop.path}:${stop.line}${stop.endLine && stop.endLine !== stop.line ? `–${stop.endLine}` : ''}` })),
        fileChip
      ),
      h('span', { class: 'spacer' }),
      button(t('walk.prev'), { class: 'btn', disabled: at === 0, 'aria-keyshortcuts': 'ArrowLeft' }, () => walkStep(-1)),
      last
        ? button(t('walk.close'), { class: 'btn primary', 'aria-keyshortcuts': 'Space' }, () => closeWalk(true))
        : button(t('walk.next'), { class: 'btn primary', 'aria-keyshortcuts': 'Space ArrowRight', 'data-anchor': 'walk.next' }, () => walkStep(1)),
      button([h('kbd', {}, '?'), ` ${t('ask.button')}`], { class: 'btn', 'aria-keyshortcuts': '?' }, () => requestMore()),
      button([h('kbd', {}, 'Esc'), ` ${t('walk.back')}`], { class: 'btn', 'aria-keyshortcuts': 'Escape' }, () => closeWalk())
    ),
    ...stepAsk(f, stop)
  ]
  // The code and an open ask box stay where they are: taken out of the page, even to be put back, they lose the focus and
  // what is being composed.
  let head = walkEl.querySelector<HTMLElement>('.narration')
  if (!head) walkEl.replaceChildren((head = h('header', { class: 'narration' })), walkHost)
  head.setAttribute('style', sevVar(f))
  const box = askDrawn?.mode === mode && askDrawn.locale === locale() ? head.querySelector('.ask-more') : null
  const boxAt = box ? parts.findIndex((p) => p.matches('.ask-more')) : -1
  if (box && boxAt >= 0) {
    for (const c of [...head.children]) if (c !== box) c.remove()
    box.before(...parts.slice(0, boxAt))
    box.after(...parts.slice(boxAt + 1))
  } else head.replaceChildren(...parts)
  askDrawn = { mode, locale: locale() }
  if (held) buttons().find((b) => nameOf(b) === nameOf(held))?.focus()
  void showStop(f, stop, at, stops.length)
}

async function showStop(f: Finding, stop: Stop, at: number, total: number) {
  const token = ++walkToken
  const key = checkKey(f, stop)
  const ft = await fileText(stop.ref, stop.path)
  if (token !== walkToken) return
  if (!walkEditor) {
    walkEditor = monaco.editor.create(walkHost, { ...typography, readOnly: true, domReadOnly: true, minimap: { enabled: false }, glyphMargin: false, folding: false, scrollBeyondLastLine: false, renderLineHighlight: 'none', contextmenu: false, stickyScroll: { enabled: false }, occurrencesHighlight: 'off', lineDecorationsWidth: 8, padding: { top: 8, bottom: 8 } })
    walkDeco = walkEditor.createDecorationsCollection()
    walkMotion = walkEditor.createDecorationsCollection()
  }
  const ed = walkEditor
  const uri = monaco.Uri.parse(`walk-${stop.ref}:/${encodeURI(stop.path)}`)
  const text = ft.text ?? t('walk.unreadable', { ref: stop.ref, path: stop.path, error: textOf(ft.error) })
  const ext = stop.path.slice(stop.path.lastIndexOf('.'))
  const language = monaco.languages.getLanguages().find((l) => l.extensions?.includes(ext))?.id
  const had = monaco.editor.getModel(uri)
  const model = had ?? monaco.editor.createModel(text, language, uri)
  // The same file at another ref, or read again after a failure.
  const reread = !!had && walkTexts.get(had) !== text
  if (reread) model.setValue(text)
  walkTexts.set(model, text)
  // Read again after a failed check: the strip drawn before this read shows the new verdict too.
  const check = stop.kind !== 'claim' && ft.text !== undefined ? verifyPlace(stop, ft.text) : undefined
  if (check && review && checkKey(f, stop) === key && JSON.stringify(check) !== JSON.stringify(checks.get(key))) (checks.set(key, check), renderSoon())
  const prev = ed.getModel()
  const left = walkStop
  if (prev !== model) {
    if (walkZone) {
      const { id } = walkZone
      ed.changeViewZones((acc) => acc.removeZone(id))
      walkZone = undefined
    }
    if (prev) walkViews.set(prev.uri.toString(), ed.saveViewState())
    ed.setModel(model)
    const saved = walkViews.get(uri.toString())
    if (saved) ed.restoreViewState(saved)
  }
  ed.layout()
  const count = model.getLineCount()
  const from = Math.min(stop.line, count)
  const to = Math.min(stop.endLine ?? stop.line, count)
  const c = checkOf(f, stop)
  walkDeco!.set([{ range: new monaco.Range(from, 1, to, 1), options: { isWholeLine: true, className: c && c !== 'pending' && !c.ok ? 'walk-line unverified' : 'walk-line', linesDecorationsClassName: 'hot-edge' } }])
  const kind = t(stop.kind === 'claim' ? 'step.claim' : stop.kind === 'code' ? 'step.code' : 'step.path')
  const isLive = [...(f.explain?.steps ?? []), ...answersOf(f).flatMap((a) => a.steps)].find((x) => x.id === stop.stepId)?.live
  const note = h(
    'div',
    { class: `walk-note${c && c !== 'pending' && !c.ok ? ' unverified' : ''}`, style: sevVar(f), 'data-anchor': 'walk.note' },
    h('div', { class: 'walk-note-head' }, h('span', { class: 'sev' }, `${CIRCLED[at] ?? at + 1} ${kind}`), isLive ? h('span', { class: 'live-tag', title: t('walk.liveTagTitle') }, t('walk.liveTag')) : null, stop.symbol ? h('code', {}, stop.symbol) : null, h('span', { class: 'loc' }, `${t(stop.ref === 'base' ? 'side.base' : 'side.head')} · ${at + 1}/${total}`)),
    h('p', {}, stop.note),
    c && c !== 'pending' && !c.ok ? h('div', { class: 'unverified-why' }, t('check.failed', { reason: textOf(c.reason) })) : null,
    stop.kind === 'claim' && claimOf(f)?.suggestion ? h('p', { class: 'suggestion' }, claimOf(f)!.suggestion!) : null
  )
  const place = JSON.stringify([f.id, walk?.track, stop.key, uri.toString()])
  // Keep the zone the viewport is rendering. Step and answer updates replace its contents in place.
  if (walkZone) {
    const { id, zone } = walkZone
    zone.domNode.firstElementChild?.replaceChildren(note)
    if (zone.afterLineNumber !== to) {
      zone.afterLineNumber = to
      ed.changeViewZones((acc) => acc.layoutZone(id))
    }
  } else ed.changeViewZones((acc) => { walkZone = addZone(ed, acc, to, [note], 96) })
  walkStop = stop
  fileCount.textContent = `${at + 1}/${total}`
  const paintMotion = (leftLine: number) => {
    const line = Math.min(leftLine, count)
    walkMotion!.set([
      ...(line === from ? [] : [{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'walk-trail' } }]),
      { range: new monaco.Range(from, 1, to, 1), options: { isWholeLine: true, className: 'walk-sweep' } }
    ])
  }
  // Replacing the model text drops its decorations. Keep the clock on the host, including during a reload.
  if (place === walkPlace) {
    if (reread && trailLine !== undefined) paintMotion(trailLine)
    if (left?.line !== stop.line || left?.endLine !== stop.endLine) {
      cursor?.signal({ kind: 'walk-step', findingId: f.id, at, total, swept: true })
    } else cursor?.refresh()
    return
  }
  walkPlace = place
  const smooth = scrollBehavior() === 'smooth'
  ed.updateOptions({ smoothScrolling: smooth })
  clearWalkMotion()
  ed.setScrollTop(ed.getScrollTop())
  // The walkthrough shows the whole file, including lines collapsed in a saved view.
  ed.setHiddenAreas([])
  ed.setPosition({ lineNumber: from, column: 1 })
  const swept = !!left && prev === model
  if (swept) {
    trailLine = left.line
    paintMotion(trailLine)
    if (smooth) {
      if (Math.min(trailLine, count) !== from) {
        lineMotion.push(walkHost.animate([{ '--walk-trail-opacity': '1' }, { '--walk-trail-opacity': '0' }], { id: 'walk-trail', duration: 1000, easing: 'ease-out', fill: 'forwards' }))
      }
      lineMotion.push(walkHost.animate([{ '--walk-sweep-inset': '100%', '--walk-sweep-opacity': '1' }, { '--walk-sweep-inset': '0%', '--walk-sweep-opacity': '0' }], { id: 'walk-sweep', duration: 340, easing: 'ease-out', fill: 'forwards' }))
    }
    motionTimer = window.setTimeout(clearLineMotion, 1000)
    ed.revealLineInCenterIfOutsideViewport(from, smooth ? 0 : 1)
  } else {
    ed.revealLinesInCenter(from, to, 1)
  }
  if (left?.path !== stop.path) {
    const row = selectWalkFile(stop.path)
    if (left) {
      clearTimeout(chipTimer)
      const name = (path: string) => path.split('/').at(-1)
      const ambiguous = name(left.path) === name(stop.path)
      fileFrom.textContent = ambiguous ? left.path : name(left.path) ?? left.path
      fileTo.textContent = ambiguous ? stop.path : name(stop.path) ?? stop.path
      fileChip.title = `${left.path} → ${stop.path}`
      fileChip.hidden = false
      chipTimer = window.setTimeout(() => (fileChip.hidden = true), 1500)
      if (smooth) {
        const offset = at < shownAt ? '-8px' : '8px'
        fileMotion = walkHost.animate([{ opacity: 0.65, translate: `${offset} 0` }, { opacity: 1, translate: '0 0' }], { duration: 170, easing: 'ease-out' })
        void fileMotion.finished.then(() => cursor?.refresh(), () => {})
        rowMotion = row?.animate([{ boxShadow: 'inset 3px 0 var(--focus)' }, { boxShadow: 'inset 0 0 transparent' }], { duration: 450, easing: 'ease-out' })
      }
    }
  }
  shownAt = at
  cursor?.signal({ kind: 'walk-step', findingId: f.id, at, total, swept })
}

export function scrollToCurrent(behavior: ScrollBehavior = scrollBehavior()) {
  const f = current()
  const s = f && sections.get(f.file)
  if (!f || !s) return
  if (!s.editor || s.host.hidden) return s.loose.querySelector(`#card-${CSS.escape(f.id)}`)?.scrollIntoView({ block: 'center', behavior })
  const line = findingLines(s.sides, f)?.[1] ?? zoneAnchors(s.sides, [f])[0].afterLine
  const y = s.track.getBoundingClientRect().top - diffEl.getBoundingClientRect().top + diffEl.scrollTop + s.editor.getModifiedEditor().getTopForLineNumber(line)
  diffEl.scrollTo({ top: Math.max(0, y - diffEl.clientHeight / 3), behavior })
}

// ---- 예상 비용: what this review's model calls cost, per person, kept in orca.storage by review ----
/** The ledger of the review on screen: each model call is asked with it. */
export let costKey = ''
let ledger: Ledger = emptyLedger()
let costOpen = false
let costTick = 0
/** The worker adds each call to the ledger in storage; this editor shows what is there. */
export async function loadCost(r: Review) {
  costKey = ledgerKey(r)
  ledger = asLedger(await orca.storage.get(costKey).catch(() => null))
}

const drawBar = () => {
  const refocus = keepPopupFocus()
  slots.bar.replaceChildren(renderBar())
  refocus()
}
export function wireIndicators() {
  orca.storage.onDidChange(({ key }) => {
    if (key !== costKey) return
    void orca.storage.get(key).then((v) => {
      ledger = asLedger(v)
      costTick = Date.now()
      drawBar()
    })
  })
  addEventListener('focus', () => void refreshChanges())
  // A click elsewhere closes these two, as it does the skills popover and the cursor's menu: an open one keeps the review's keys.
  addEventListener('click', (e) => {
    if ((!costOpen && !checksOpen) || (e.target as Element | null)?.closest?.('.cost-wrap, .checks-wrap')) return
    costOpen = checksOpen = false
    render()
  })
}

const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
export function costButton() {
  const b = breakdown(ledger, review?.agentUsage)
  const toggle = () => ((costOpen = !costOpen), drawBar())
  return h(
    'span',
    { class: 'cost-wrap', 'data-anchor': 'bar.cost' },
    button([h('span', { class: 'cost-label' }, t('cost.label')), ' ', usd(b.total)], { class: `cost${Date.now() - costTick < 1500 ? ' tick' : ''}`, title: t('cost.estimate'), 'aria-expanded': String(costOpen), 'aria-haspopup': 'dialog' }, toggle),
    costOpen
      ? h(
          'div',
          { class: 'cost-pop', role: 'dialog', tabindex: '-1', 'aria-label': t('cost.aria') },
          h('div', { class: 'cost-head' }, h('b', {}, t('cost.head', { usd: usd(b.total) })), button(t('action.close'), { class: 'link' }, toggle)),
          b.rows.length
            ? h(
                'table',
                {},
                h('thead', {}, h('tr', {}, h('th', {}), ...(['model', 'calls', 'tokens', 'cache', 'time', 'cost'] as const).map((c) => h('th', {}, t(`cost.col.${c}`))))),
                h(
                  'tbody',
                  {},
                  ...b.rows.map((r) =>
                    h(
                      'tr',
                      {},
                      h('td', {}, r.label, r.warm ? h('div', { class: 'warm' }, t('cost.warm', { n: r.warm, usd: usd(r.warmUsd) })) : null),
                      h('td', { class: 'model' }, r.model ?? '—'),
                      h('td', {}, r.calls ? String(r.calls) : '—'),
                      h('td', {}, r.tokens ? kTokens(r.tokens) : '—'),
                      h('td', {}, r.tokens ? `${Math.round(r.cacheShare * 100)}%` : '—'),
                      h('td', {}, r.ms ? t('cost.seconds', { s: (r.ms / 1000).toFixed(1) }) : '—'),
                      h('td', { class: 'usd' }, usd(r.costUsd))
                    )
                  )
                )
              )
            : h('p', { class: 'hint' }, t('cost.none')),
          h('p', { class: 'hint' }, t('cost.where', { estimate: t('cost.estimate') }))
        )
      : null
  )
}

// ---- 검사: the project's checks in the header (src/checks.ts) ----
// What the fix agent reported (review.checks) and, when the review names a branch, GitHub's checks on its
// PR (worker: gh pr checks) while the PR's head is the commit the review is pinned to. Read again every 30 s while any still runs, never faster; stops when all ended.
export let gh: { head: string; /** The commit they ran on. */ sha?: string; items: ProjectCheck[]; reason?: 'noGh' | 'noPr'; at: number } | undefined
let checksOpen = false
let checksTimer = 0
/** GitHub's checks while they are this code's: the PR may be past the commit the review is pinned to, and 새로고침 moves the pin. */
const ghItems = (r?: Review): ProjectCheck[] => (gh && !(gh.sha && readHead(r?.repo) && gh.sha !== readHead(r?.repo)) ? gh.items : [])
export async function refreshChecks() {
  const r = review
  if (!r?.repo?.head) return
  clearTimeout(checksTimer)
  const out = await tab('checks.pr', { head: r.repo.head, ...(r.github ? { github: r.github } : {}) }, LONG).catch((e: unknown) => (console.warn('checks not read', e), undefined))
  if (review?.repo?.head !== r.repo.head) return
  // A failed read (offline, a rate limit) keeps the last checks and reads again in 30 s, as while they still run.
  if (out) {
    gh = { head: r.repo.head, ...(out.sha ? { sha: out.sha } : {}), items: out.items, ...(out.reason ? { reason: out.reason } : {}), at: Date.now() }
    render()
  }
  if (!out || [...ghItems(review), ...agentItems(review?.checks)].some((c) => c.status === 'pending')) checksTimer = window.setTimeout(() => void refreshChecks(), 30_000)
}
const CHECK_GLYPH: Record<CheckStatus, string> = { pass: '✓', fail: '✕', pending: '◌', skipped: '–' }
export function checksPill(r: Review) {
  const own = agentItems(r.checks)
  const earlier = r.checks?.earlier ? r.checks.items : []
  const s = checkSummary([...own, ...ghItems(r)])
  if (s.state === 'none' && !earlier.length) return null
  const label = s.state === 'none' ? t('checks.earlier') : s.state === 'fail' ? t('checks.fail', { n: s.failed }) : s.state === 'pending' ? t('checks.pending') : s.state === 'skipped' ? t('checks.skipped') : t('checks.pass')
  const toggle = () => ((checksOpen = !checksOpen), render())
  const list = (title: string, items: ProjectCheck[]) =>
    items.length
      ? h(
          'div',
          { class: 'ck-group' },
          h('div', { class: 'ck-title' }, title),
          h(
            'ul',
            {},
            ...items.map((c) =>
              h(
                'li',
                { class: `ck ${c.status}` },
                h('span', { class: 'g', 'aria-hidden': 'true' }, CHECK_GLYPH[c.status]),
                c.url ? button(c.name, { class: 'link', title: c.url }, () => void orca.shell?.openExternal(c.url!)) : h('span', {}, c.name),
                h('span', { class: 'st' }, t(`checks.st.${c.status}`))
              )
            )
          )
        )
      : null
  return h(
    'span',
    { class: 'checks-wrap', 'data-anchor': 'header.checks' },
    button([h('span', { class: `cdot ${s.state}`, 'aria-hidden': 'true' }), label], { class: `checks ${s.state}`, 'aria-expanded': String(checksOpen), 'aria-haspopup': 'dialog', title: t('checks.aria') }, toggle),
    checksOpen
      ? h(
          'div',
          { class: 'checks-pop', role: 'dialog', tabindex: '-1', 'aria-label': t('checks.aria') },
          h('div', { class: 'cost-head' }, h('b', {}, label), button(t('action.close'), { class: 'link' }, toggle)),
          list(t('checks.agent', { time: r.checks ? new Date(r.checks.at).toLocaleTimeString(locale()) : '' }), own),
          list(t('checks.agentEarlier', { time: r.checks ? new Date(r.checks.at).toLocaleTimeString(locale()) : '' }), earlier),
          list(t('checks.github', { head: gh?.head ?? '' }), ghItems(r)),
          gh?.reason === 'noGh' ? h('p', { class: 'hint' }, t('checks.noGh')) : null
        )
      : null
  )
}

// ---- 마지막으로 본 이후: what changed since the person last looked (src/decisions.ts) ----
// Per person in orca.storage (`seen:<review>`): the findings' fixes and answers then, and the working tree
// as a commit (worker: git stash create). The document arrives again on every outside write
// (orca.document session onReplace), and the working tree is read again on focus, so both stay current.
let seen: Seen | undefined
let seenKey = ''
/** The workspace the seen state is of: its snapshot is that working tree. */
let seenAt: string | undefined
const wsNow = (r: Review) => inWorkspace(r).workspacePath
/** Whether the seen state is of the workspace the tab is bound to now. Not (bound to another since): nothing reads, marks or
 *  clears it, and the one of that workspace is loaded. */
const seenHere = () => !!review && wsNow(review) === seenAt
let changed: ReviewFile[] = []
let outsideOpen: OutsideChange | undefined
// One request generation for the seen snapshot and the changes list (load, the focus read, the last item, 지우기): only the
// newest sets either, or the failure back-off. A focus read waits while 지우기 is settling.
let gen = 0
let renewing = 0
const isSeen = (v: unknown): v is Seen => !!v && typeof v === 'object' && typeof (v as Seen).findings === 'object' && Array.isArray((v as Seen).hunks)
export async function loadSeen(r: Review) {
  // A read that failed before (the tab had no file yet) holds nothing back.
  clearTimeout(changesTimer)
  changesTimer = changesAt = 0
  const ws = wsNow(r)
  const at = (id: string) => `seen:${id}${ws ? `@${ws}` : ''}`
  const id = ledgerKey(r).slice('cost:'.length)
  // Bound again to the same file: the state stays, with the outside change the person is reading.
  if (seen && seenKey === at(id)) return
  const g = ++gen
  // Nothing read for the state before this one may land on it, nor start while it loads (refreshChanges needs `seen`).
  seen = undefined
  changed = []
  outsideOpen = undefined
  seenAt = ws
  seenKey = at(id)
  // A state kept without its workspace (an older version) may hold another checkout's snapshot: only its findings count.
  const load = async (id: string): Promise<Seen | undefined> => {
    const v = await orca.storage.get(at(id)).catch(() => null)
    if (isSeen(v)) return v
    const old = seenAt ? await orca.storage.get(`seen:${id}`).catch(() => null) : null
    return isSeen(old) ? { at: old.at, findings: old.findings, hunks: [] } : undefined
  }
  // A new round starts from what the person last saw of the earlier one, so the bar shows what changed between rounds.
  const got = (await load(id)) ?? (r.previous ? await load(r.previous) : undefined)
  if (g !== gen || !seenHere()) return
  seen = got
  if (!seen) await renewSeen(r)
}
/** Everything shown counts as looked at. The candidate snapshot is taken first, then what changed from the old one up to
 *  it: the same as shown, and the candidate is the new snapshot; else (a change came after the list was read, or git
 *  failed) the old one stays, the shown changes count as seen and the new list shows. A change after the candidate shows
 *  on the next read. */
async function renewSeen(r: Review) {
  if (!seenHere()) return loadSeen(r)
  const g = (renewing = ++gen)
  try {
    const was = seen
    const shown = changed
    const snap = r.repo ? await tab('delta.snap', {}).then((x) => x.snap, () => undefined) : undefined
    if (g !== gen || !seenHere()) return
    const read = !r.repo ? [] : !snap ? undefined : !was?.snap ? [] : await whole('delta.changes', { snap: was.snap, to: snap }).then((x) => x.files, () => undefined)
    if (g !== gen || !seenHere()) return
    if (!was || (read && JSON.stringify(read) === JSON.stringify(shown))) {
      seen = snapshot(r, now(), snap)
      changed = []
    } else {
      seen = { ...snapshot(r, now(), was.snap), hunks: [...(seen?.hunks ?? []), ...deltaOf(r, was, shown).outside.map((o) => o.id)] }
      if (read) changed = read
    }
    await orca.storage.set(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e))
  } finally {
    if (renewing === g) renewing = 0
  }
}
let changesAt = 0
/** Checks and files read while the tab had no file: read again. */
export function dropFailedChecks() {
  for (const [k, c] of checks) if (c !== 'pending' && !c.ok) checks.delete(k)
}
let changesTimer = 0
const CHANGES_GAP_MS = 1500
export async function refreshChanges() {
  const r = review
  if (!r || !seenKey) return
  if (!seenHere()) return void (await loadSeen(r), render(), void refreshChanges())
  if (!r.repo || !seen) return
  // Too soon, or 지우기 still settling: read once when that is over, so a write in between is not missed.
  const wait = renewing ? CHANGES_GAP_MS : changesAt + CHANGES_GAP_MS - Date.now()
  if (wait > 0) return void (changesTimer ||= window.setTimeout(() => ((changesTimer = 0), void refreshChanges()), wait))
  changesAt = Date.now()
  const g = ++gen
  if (!seen.snap) {
    // The snapshot failed when the state was made: changes count from the first one that works.
    const snap = await tab('delta.snap', {}).then((x) => x.snap, () => undefined)
    if (g !== gen || !seen || !seenHere()) return
    if (!snap) return void (changesAt = Date.now() + 60_000)
    seen = { ...seen, snap }
    return void orca.storage.set(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e))
  }
  const got = await whole('delta.changes', { snap: seen.snap }).catch((e: Error) => void console.warn('changes not read', e))
  if (g !== gen || !seenHere()) return
  // A failure (no repository, the budget spent) waits a minute instead of failing again on every focus.
  if (!got) return void (changesAt = Date.now() + 60_000)
  if (JSON.stringify(got.files) !== JSON.stringify(changed)) ((changed = got.files), render())
}
export const delta = (): Delta => (review ? deltaOf(review, seenHere() ? seen : undefined, changed) : deltaOf({ findings: [] } as unknown as Review, undefined, []))
export const unreadReply = (id: string, q: ExplainRequest) => seenHere() && newReply(seen, id, q)
export function lookAt(item: DeltaItem) {
  if (!review || !seen || !seenHere()) return
  seen = markSeen(seen, review, item)
  if (isEmpty(delta())) void renewSeen(review).then(render)
  else void orca.storage.set(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e))
}
/** N: the next new thing. A finding opens as its card; a change outside every finding shows in the bar. */
export function stepDelta() {
  if (!review) return
  const next = deltaItems(delta(), orderFindings(review).map((f) => f.id))[0]
  if (!next) return void ((outsideOpen = undefined), render())
  if (next.kind === 'finding') {
    outsideOpen = undefined
    return focusFinding(next.id)
  }
  outsideOpen = delta().outside.find((o) => o.id === next.id)
  lookAt(next)
  render()
}
export function renderDelta(): HTMLElement[] {
  if (seenKey && !seenHere()) return void refreshChanges(), []
  const d = delta()
  if (isEmpty(d) && !outsideOpen) return []
  const left = review ? deltaItems(d, orderFindings(review).map((f) => f.id)).length : 0
  return [
    h(
      'div',
      { class: 'delta', role: 'region', 'aria-label': t('delta.since'), 'data-anchor': 'delta' },
      h(
        'div',
        { class: 'delta-row' },
        h('b', {}, t('delta.since')),
        d.fixed.length ? h('span', { class: 'chip-n fixed' }, t('delta.fixed', { n: d.fixed.length })) : null,
        d.answered.length ? h('span', { class: 'chip-n answered' }, t('delta.answered', { n: d.answered.length })) : null,
        d.outside.length ? h('span', { class: 'chip-n outside' }, t('delta.outside', { n: d.lines })) : null,
        h('span', { class: 'spacer' }),
        left ? kbtn(t('delta.next', { n: left }), 'N', { 'aria-keyshortcuts': 'N', 'data-anchor': 'btn.deltaNext' }, stepDelta) : null,
        outsideOpen || left ? button(t('delta.clear'), { class: 'link' }, () => {
          outsideOpen = undefined
          if (review) void renewSeen(review).then(render)
        }) : null
      ),
      outsideOpen
        ? outsideOpen.cut
          ? h('div', { class: 'delta-hunk' }, h('div', { class: 'label' }, t('delta.outsideCut', { path: outsideOpen.path, line: outsideOpen.line })))
          : h('div', { class: 'delta-hunk' }, h('div', { class: 'label' }, t('delta.outsideAt', { path: outsideOpen.path, line: outsideOpen.line, adds: outsideOpen.adds, dels: outsideOpen.dels })), hunksDiff([{ header: '', lines: outsideOpen.lines }]))
        : null
    )
  ]
}
/** An accepted finding whose fix, made for the decision as it is now, the person has not judged yet. */
export const fixPending = (f: Finding) => !!f.fix && f.decision?.state === 'accepted' && !!f.decision.submitted && fixAnswers(f.fix, f.decision) && !f.fix.verdict
export function fixVerdict(id: string, verdict: 'ok' | 'reopened') {
  flash(t(verdict === 'ok' ? 'fix.okToast' : 'fix.reopenToast'), 2500, false)
  act({ type: 'fixVerdict', id, verdict, at: now() })
  if (delta().fixed.includes(id)) lookAt({ kind: 'finding', id })
  const next = review && deltaItems(delta(), orderFindings(review).map((f) => f.id)).find((x) => x.kind === 'finding')
  next ? focusFinding(next.id) : render()
}
