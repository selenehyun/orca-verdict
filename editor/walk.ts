// Explanations (whole-file text, checks, the walkthrough E, 묻기 ?) and the indicators: 예상 비용, 검사 and
// 마지막으로 본 이후.
import { type Answer, type CodeRef, type ExplainRequest, type Finding, type Review, type ReviewFile, type Step, answerAgentId, fileStatus, hopOrigin, hopStopKey, readHead, agentItems, type CheckStatus, checkSummary, type ProjectCheck, textTag } from '../src/format'
import { answerOf, answersOf, type Check, type CitationPlace, citationRef, type CitationRead, choiceLabel, claimOf, type ExplainAsk, type ExplainChoice, type ExplainFile, fileWindows, questionLabel, questionOrigin, rankMatches, routeMode, type Stop, verifyPlace, walkStops } from '../src/explain'
import { fixAnswers, orderFindings, type Delta, type DeltaItem, deltaItems, deltaOf, isEmpty, markSeen, newReply, type OutsideChange, type Seen, snapshot } from '../src/decisions'
import { zoneAnchors } from '../src/diff-model'
import { diffSource } from '../src/gh-model'
import type { InvestigateResult } from '../src/investigator'
import * as monaco from '../vendor/monaco/monaco.js'
import { type Quote, withQuote } from '../src/cursor/interact'
import { promptPath } from '../src/pr-digest'
import { ariaKey, coded, codeOf, locale, t, text as textOf } from '../src/i18n'
import { backKey } from '../src/cursor/geometry'
import { onFrame, frameRequest, ofTab, sent, tab, waits, whole, why, store } from './pending'
import { asLedger, breakdown, emptyLedger, type Ledger, ledgerKey, usd } from '../src/cost'
import { act, bound, boundIn, cancelAnswerJump, endBatch, endRestore, current, currentId, cursor, diffEl, discardBox, discarded, draft, drawBar, drawn, flash, focusBox, focusFinding, heldQuestion, hub, intoReview, inWorkspace, listFile, mode, openMode, openSelectionAnswer, render, review, selectWalkFile, scrollBehavior, setDraft, setMode, setReview, sevVar, shows, slots, syncDisk, typography, walkEl } from './main'
import { addZone, button, exposeZones, fitHeight, h, keyTag, measureAgain, measureZones, newId, now, openFileButton, overflow, scrollDiffTo, sections, syncScroll } from './diff'
import { hunksDiff, keyBtn, renderBar, stepAsk } from './cards'

import { sameReview } from '../src/merge'
import { LONG, announce, answerMarkdown } from './github'

// ---- explanations: whole files, checks, the walkthrough ----
/** `matches`: every file the citation can mean, the likeliest first; `path` is the one read. */
type FileText = { text?: string; error?: string; path?: string; ref?: CodeRef; preferred?: true; matches?: string[]; partial?: true }
/** Whole-file text read from git per (workspace, actual ref, path), for this editor session only; a failed
 *  read is not kept, so the next look asks again. Embedded content is read from the review each time. */
const fileCache = new Map<string, { pending: Promise<FileText>; text?: string }>()
/** Where `fileText` reads one side of `path`: embedded text, a checkout ref, or a pinned PR commit. */
type Where = { workspacePath?: string; ref: string; path: string; github?: Pick<NonNullable<Review['github']>, 'owner' | 'repo' | 'number'> }
function sourceOf(ref: CodeRef, path: string, r = review!): { content?: ReviewFile['content']; text?: string; where?: Where } {
  const file = r.files.find((f) => f.path === path)
  if (file?.content?.[ref] !== undefined) return { content: file.content, text: file.content[ref]! }
  return whereOf(ref, path, r)
}
/** Where git or GitHub has it, whatever text the review embeds. */
export function whereOf(ref: CodeRef, path: string, r: Review): { where?: Where } {
  const file = r.files.find((f) => f.path === path)
  // A renamed file's base side is under its old path.
  const at = ref === 'base' ? (file?.previousPath ?? path) : path
  if (!r.repo) {
    if (!r.github) return {}
    const { owner, repo, number, headSha, baseSha, mergeBase } = r.github
    return { where: { ...inWorkspace(r), ref: ref === 'base' ? mergeBase ?? `${baseSha}...${headSha}` : headSha, path: at, github: { owner, repo, number } } }
  }
  // The checkout diff's base side is read at the merge base and its head at the recorded commit.
  const head = readHead(r.repo) ?? r.repo.head
  return { where: { ...inWorkspace(r), ref: ref === 'base' ? `${r.repo.mergeBase ?? r.repo.base}...${head}` : head, path: at } }
}
const contentIds = new WeakMap<object, number>()
let contentCount = 0
export function cachedFileText(ref: CodeRef, path: string, source: Review): string | undefined {
  const { text, where } = sourceOf(ref, path, source)
  const at = citationRef(source, ref)
  return text ?? (where && at ? fileCache.get(JSON.stringify([{ ...where, ref: at }, false]))?.text : undefined)
}
/** `sourceOf` as a key: embedded text by its object (a review written again gets new ones: checked again, never stale). */
function sourceKey(ref: CodeRef, path: string, source?: Review): string {
  const { content, where } = sourceOf(ref, path, source)
  if (!content) return JSON.stringify(where ?? [path, ref])
  if (!contentIds.has(content)) contentIds.set(content, ++contentCount)
  return `embedded ${contentIds.get(content)} ${ref}`
}
function fileText(ref: CodeRef, path: string, resolveSuffix = false, source?: Review): Promise<FileText> {
  const { text, where } = sourceOf(ref, path, source)
  if (text !== undefined) return Promise.resolve({ text })
  const at = source ? citationRef(source, ref) : where?.ref
  if (!where || !at) {
    const files = source?.files ?? []
    const matches = resolveSuffix && !files.some((file) => file.path === path) ? files.filter((file) => file.path.endsWith('/' + path)) : []
    if (matches.length > 1) return Promise.resolve({ matches: matches.map((file) => file.path) })
    const match = matches.length === 1 ? matches[0] : undefined
    const embedded = match?.content?.[ref]
    return Promise.resolve(match && embedded !== undefined ? { path: match.path, text: embedded } : { error: coded('error.noSource') })
  }
  const key = JSON.stringify([{ ...where, ref: at }, resolveSuffix])
  const cached = fileCache.get(key)
  if (cached) return cached.pending
  const limit = new AbortController()
  let timer = 0
  // Cover waiting for the tab to bind as well as the worker request.
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      reject(new Error(coded('error.host.timeout')))
      limit.abort()
    }, 30_000)
  })
  const pending = Promise.race([whole('file.read', { ref: at, path: where.path, ...(resolveSuffix ? { resolveSuffix } : {}), ...('github' in where && where.github ? { github: where.github } : {}) }, { signal: limit.signal }), deadline])
    .then((file) => {
      entry.text = file.text
      return file
    }, (e: unknown) => (fileCache.delete(key), { error: why(e) }))
    .finally(() => clearTimeout(timer))
  const entry: { pending: Promise<FileText>; text?: string } = { pending }
  fileCache.set(key, entry)
  return pending
}
/** Reuse the same pinned source and in-flight reads as the walkthrough. */
export function diffText(ref: CodeRef, path: string, source: Review) {
  return {
    key: JSON.stringify([sourceKey(ref, path, source), citationRef(source, ref)]),
    read: () => fileText(ref, path, false, source).then((file) => file.text)
  }
}

/** Each code step and hop, checked against the real file, by the text it was read from, its finding and its place: a step
 *  the agent moved (same id), or a file read elsewhere now (other commit, old path, embedded text), is checked again. A read
 *  that ends after its source changed stores nothing (each completion takes the key again and compares). */
export const checks = new Map<string, Check | 'pending'>()
// Cleared when the workspace or commits change, so old keys do not pile up.
let checksFor = ''
function missingFile(found: FileText) {
  const key = codeOf(found.error)
  return key === 'cited.none' || key === 'cited.truncated' || key === 'git.noPath' || key === 'gh.err.notFound' || key === 'git.notFile' || key === 'error.noSource'
}
/** The file a shortened path most likely means (rankMatches), or the one the person chose. */
async function bestMatch({ path, ref, line, near, pick }: CitationPlace, found: FileText, source: Review): Promise<FileText> {
  const gone = ref === 'base' ? 'added' : 'deleted'
  const listed = found.partial ? source.files.filter((f) => f.path.endsWith('/' + path) && fileStatus(f) !== gone).map((f) => f.path) : []
  const matches = rankMatches([...new Set([...found.matches!, ...listed])], source.files, near)
  if (!matches.length) return { error: coded('cited.truncated', { path }) }
  let first: FileText | undefined
  // shortcut: a file without the cited line gives way to the next, five reads at most; more if the right one is often further down.
  for (const at of pick && matches.includes(pick) ? [pick] : matches.slice(0, 5)) {
    const file: FileText = { ...await fileText(ref, at, false, source), path: at, matches, ...(found.partial ? { partial: true } : {}) }
    if (file.text === undefined || verifyPlace({ path: at, ref, line }, file.text).ok) return file
    first ??= file
  }
  return first!
}
export async function readCitation(place: CitationPlace, source: Review): Promise<FileText> {
  const { path, ref, resolveSuffix, deletedFallback, preferred } = place
  for (const exact of preferred ?? []) {
    const found = await fileText(exact.ref, exact.path, false, source)
    if (found.text !== undefined) return { ...found, ...exact, preferred: true }
    if (!missingFile(found)) return found
  }
  const read = await fileText(ref, path, resolveSuffix, source)
  const found = read.matches ? await bestMatch(place, read, source) : read
  if (!deletedFallback || !missingFile(found)) return found
  const deleted = await fileText('base', deletedFallback, false, source)
  return deleted.text === undefined ? found : { ...deleted, path: deletedFallback, ref: 'base' }
}
const sourceOfWalk = (f: Finding) => walk?.answer?.finding === f ? walk.answer.review : undefined
const checkKey = (f: Finding, s: Stop) => JSON.stringify([sourceKey(s.ref, s.path, sourceOfWalk(f)), f.id, s.key, s.path, s.ref, s.line, s.endLine, s.snippet, s.unconfirmed, s.resolveSuffix, s.pick, s.deletedFallback, s.verification, s.preferred])
const verifyStop = (s: Stop, found: FileText) => verifyPlace(found.preferred ? { path: found.path ?? s.path, ref: found.ref ?? s.ref, line: s.line } : { ...s, ...s.verification }, found.text)
export const checkOf = (f: Finding, s: Stop) => (s.kind === 'claim' ? undefined : checks.get(checkKey(f, s)))
const stopsOf = (f: Finding) => [walkStops(f), ...answersOf(f).map((a) => walkStops(f, a.id))].flat()
/** A step or hop by its answer, its id and what it says where: written again by the agent, it is another one (its line may move with the diff).
 *  Indistinguishable stops have no key: the question belongs on the card. */
export const stopKey = (f: Finding, s: Stop | undefined, track?: string) => {
  if (!s) return
  if (s.kind === 'hop') return hopOrigin(s, walkStops(f, track).filter((x) => x.stepId === s.stepId), s.stepId, track)
  const says = (x: Stop) => JSON.stringify([x.kind === 'claim' ? '' : x.ref, x.path, x.symbol, x.note])
  if (walkStops(f, track).filter((x) => says(x) === says(s)).length === 1) return JSON.stringify([track ?? '', s.key, says(s)])
}
/** The step or hop that owns a submitted question, even when a later step repeats its note. */
export function questionStop(f: Finding, s: Stop | undefined, track?: string) {
  if (!s) return
  if (s.kind !== 'hop') return JSON.stringify([track ?? '', s.stepId])
  const peers = walkStops(f, track).filter((x) => x.stepId === s.stepId)
  const key = hopStopKey(s, s.stepId, track)
  if (!key) return hopOrigin(s, peers, s.stepId, track)
  if (peers.filter((x) => hopStopKey(x, s.stepId, track) === key).length === 1) return key
}
/** Whether the finding still has that step, in its own chain or an answer's. */
export const hasStop = (f: Finding, key: string) => [undefined, ...answersOf(f).map((a) => a.id)].some((track) => walkStops(f, track).some((s) => stopKey(f, s, track) === key))
/** A card's step checks as they stand, for its redraw key (editor/diff.ts sectionSig). */
export const checksOf = (f: Finding) => stopsOf(f).map((s) => checkOf(f, s))
/** One redraw for a burst of checks landing together (a card's stops resolve in the same few ms on open). */
let soonFrame = 0
function renderSoon() {
  cancelAnimationFrame(soonFrame)
  soonFrame = requestAnimationFrame(() => render())
}
export function checkStops(f: Finding) {
  const src = JSON.stringify([inWorkspace(review), review?.repo, review?.github])
  if (src !== checksFor) ((checksFor = src), checks.clear())
  for (const s of stopsOf(f)) {
    const key = checkKey(f, s)
    if (s.kind === 'claim' || checks.has(key)) continue
    checks.set(key, 'pending')
    const source = sourceOfWalk(f)
    void (source ? readCitation(s, source) : fileText(s.ref, s.path)).then((ft) => {
      // Read from a source the review no longer has, or cleared since: dropped.
      if (checks.get(key) !== 'pending' || !review || checkKey(f, s) !== key) return
      checks.set(key, verifyStop(s, ft))
      renderSoon()
    })
  }
}
export const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'
const stopLabel = (s: Stop) => (s.kind === 'claim' ? t('step.claim') : `${s.path.split('/').pop()}:${s.line}`)
const stopWhere = (at: number, n: number, s: Stop, path = s.path) => t('walk.where', { at: at + 1, n, place: `${path}:${s.line}${s.endLine && s.endLine !== s.line ? `–${s.endLine}` : ''}` })
/** `① 주장 → ② client.ts:20 → …`; every stop opens the walkthrough there. */
export function stopStrip(f: Finding, stops: Stop[], at?: number, track?: string, select = (i: number) => openWalk(f.id, i, track)) {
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
        button([`${CIRCLED[i] ?? `${i + 1}.`} `, stopLabel(s)], { class: `step${bad ? ' unverified' : ''}`, 'aria-current': String(i === at), title: bad ? t('check.failed', { reason: textOf(c.reason) }) : s.note }, () => select(i))
      )
    })
  )
}

/** `track`: an on-the-spot answer's id; the walkthrough then runs on that answer's steps only. */
export let walk: { id: string; at: number; track?: string; answer?: { finding: Finding; review: Review; scrollTop: number; trail?: Trail } } | undefined
/** The reader after a jump to a definition or a usage (editor/symbols.ts): what its header and Esc do. */
export type Trail = { back(): void; leave(): void; /** The file the list stood on (listFile). */ listed?: string }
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
/** The file a jump shows, and the tag of its text: none while it is read, nor when that `failed`. */
export function trailFile(): { path: string; shown?: string; failed?: boolean } | undefined {
  const model = walkStop && walkEditor?.getModel()
  if (model) return { path: walkStop!.path, shown: textTag(walkTexts.get(model)!.replace(/\r\n/g, '\n')) }
  const stop = stopNow()
  return stop && { path: stop.path, failed: !!walkFailed }
}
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

const walkWait = h('p', { class: 'hintbar', role: 'status' })
const walkMatches = h('div', { class: 'hintbar', hidden: true })
const walkPatch = h('div', { class: 'walk-patch', hidden: true })
/** The step whose code the editor shows. */
let walkShown: { track?: string; at: number; key: string } | undefined
let walkSource = ''
let walkResolved: Omit<FileText, 'text' | 'error'> = {}
let walkFailed: FileText & { key: string; error: string } | undefined
let lastWalkStop: Stop | undefined

export function openWalk(id: string, at = 0, track?: string) {
  const f = review?.findings.find((x) => x.id === id)
  if (!f || !walkStops(f, track).length) return
  cancelAnswerJump()
  hub.closeWide()
  if (currentId !== id) focusFinding(id, false)
  walk = { id, at, ...(track ? { track } : {}) }
  endBatch()
  render()
}
/** The file the person chose for a link's shortened path at one commit, kept for the next press of the same link. */
const picks = new Map<string, string>()
const pickKey = (id: string, { path, ref, near }: Pick<Stop, 'path' | 'ref' | 'near'>, source: Review) => JSON.stringify([id, citationRef(source, ref), path, near])
const withPicks = (id: string, steps: (Step & CitationRead)[], source: Review): Step[] => steps.map((s) => {
  const pick = s.kind === 'code' ? picks.get(pickKey(id, s, source)) : undefined
  return pick ? { ...s, pick } : s
})
/** The line-question track lives in this frame and never becomes a review finding. */
export function openAnswerWalk(id: string, title: string, steps: Step[], source = review, error?: string, trail?: Trail) {
  if (!source || !shows(source) || !steps.length) return
  cancelAnswerJump()
  hub.closeWide()
  const first = steps[0]
  const path = first.kind === 'trace' ? first.hops[0].path : first.kind === 'code' ? first.path : ''
  const finding: Finding = { id, file: path, line: 1, severity: 'info', title, message: '', thread: [], explain: { steps: withPicks(id, steps, source), requests: [] } }
  walk = { id, at: 0, answer: { finding, review: source, scrollTop: walk?.answer?.scrollTop ?? diffEl.scrollTop, ...(trail ? { trail: { ...trail, listed: listFile() } } : {}) } }
  if (error !== undefined) {
    const key = checkKey(finding, walkStops(finding)[0])
    walkFailed = { key: JSON.stringify({ at: 0, key }), error }
  }
  endBatch()
  render()
}
/** The same reader, on the line a jump leads to. `source`: the review, with the file's text when no commit has it. */
export function openTrail(place: { path: string; ref: CodeRef; line: number }, source: Review, trail: Trail) {
  const id = `symbol:${newId()}`
  openAnswerWalk(id, `${place.path}:${place.line}`, [{ ...place, id, kind: 'code', note: '' }], source, undefined, trail)
}
/** What the reader or walkthrough showed before a jump, or the diff. */
export function resumeWalk(at: typeof walk) {
  if (!at) return leaveWalk(), render()
  walk = at
  render()
}
let shownNext: (() => void) | undefined
/** Runs once, when the reader has the next file on screen. */
export const onceWalkShown = (then?: () => void) => void (shownNext = then)
const tellShown = () => {
  const then = shownNext
  shownNext = undefined
  then?.()
}
export function walkFinding() {
  if (walk?.answer) return shows(walk.answer.review) ? walk.answer.finding : undefined
  return walk && review?.findings.find((x) => x.id === walk!.id)
}
/** Another step, or none: what was selected in this one's code or text is not on screen any more, so no question quotes it. */
function dropSelection() {
  const at = walkEditor?.getSelection()
  if (at) walkEditor!.setPosition({ lineNumber: at.startLineNumber, column: at.startColumn })
  cursor?.dropSelection()
}
function endWalk() {
  if (walk) dropSelection()
  clearWalkMotion()
  clearTimeout(chipTimer)
  fileChip.hidden = true
  walk = undefined
  walkStop = lastWalkStop = undefined
  walkPlace = walkSource = ''
  walkShown = undefined
  walkResolved = {}
  walkFailed = undefined
  walkMatches.hidden = true
  walkToken++ // a step whose file is still being read is not shown any more
}
/** The person goes elsewhere: the walkthrough ends, the cursor's word on it too. */
export function leaveWalk() {
  if (!walk) return
  endWalk()
  cursor?.signal({ kind: 'walk-closed' })
}
export function closeWalk(understood = false) {
  const from = walk?.answer
  if (from?.trail) return from.trail.leave()
  leaveWalk()
  if (understood) flash(t('walk.done'), 2000, false)
  render()
  requestAnimationFrame(() => {
    if (from) {
      if (shows(from.review) && !walk) diffEl.scrollTop = from.scrollTop
    } else scrollToCurrent('auto')
  })
}
/** The step on screen now, by the walkthrough's state (walkStop follows once its file is read). */
export const stopNow = (): Stop | undefined => {
  const f = walkFinding()
  const stops = f ? walkStops(f, walk!.track, review!.files.find((x) => x.path === f.file)) : []
  return stops[Math.min(walk?.at ?? 0, stops.length - 1)]
}

/** Compare the requested stop with the one displayed, before path resolution. */
export function walkAtShownStop() {
  const f = walkFinding(), stop = stopNow()
  return !!f && !!stop && walkShown?.track === walk!.track && walkShown?.key === checkKey(f, stop)
}
export function walkStep(delta: number) {
  const f = walkFinding()
  if (!f) return
  const n = walkStops(f, walk!.track).length
  if (walk!.at + delta >= n) return closeWalk(true)
  walk = { ...walk!, at: Math.max(0, walk!.at + delta) }
  render()
}

// ---- 묻기 (?): asked in the card or at a walkthrough step, answered on the spot (explained, or checked) ----
// The answer is its own track (explain.answers): the finding's chain is never changed by it.
/** `asked`: the review as the question was sent: the code the model reads is that one's (sourceOf). */
export type Live = { id: string; asked: Review; requestId: string; answerId: string; choice: ExplainChoice; /** The person's words; the code they quoted apart (routeMode). */ text: string; quote?: Quote; request: ExplainRequest; state: 'thinking' | 'error' | 'partial'; error?: string; got: number; stepId?: string; investigate?: boolean; progress?: string[]; cancelled?: boolean; delivered?: true }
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
  const at = stopNow()
  const stop = stopKey(f, at, walk?.track)
  if (at && !stop) closeWalk()
  openMode({ kind: 'more', id: f.id, ...(stop && at ? { stepId: at.stepId, stop } : {}), ...(quote ? { quote } : {}) })
  // The CLI starts while the person picks: the answer meets a process that is already up.
  void tab('explain.warm', { cost: costKey }).catch(() => null)
}
export function sendMore(choice: ExplainChoice = 'more') {
  if (mode.kind !== 'more' || !drawn) return // not on screen yet (act): the text stays
  const f = review?.findings.find((x) => x.id === (mode as { id: string }).id)
  if (!f) return
  // A quick choice is its own question: the guide's example goes only with a plain send.
  const text = (draft || (choice === 'more' && mode.example) || '').trim()
  const quote = mode.quote
  const { stepId } = mode
  const origin = mode.stop ? stopNow() : undefined
  discardBox(mode)
  setMode({ kind: 'none' })
  setDraft('')
  void askLive(f, choice, text, stepId, quote, origin)
  focusBox()
}
/** A failed question again, while the card it is pressed on is its review's: another one may have the tab already, not drawn yet. */
export function retryLive(f: Finding, l: Live) {
  if (discarded.has(l.requestId) || !shows(l.asked)) return
  const source = f.explain?.requests.find((q) => q.id === l.requestId) ?? l.request
  void askLive(f, l.choice, l.text, l.stepId, l.quote, { walkStop: source.walkStop, walkOrigin: source.walkOrigin, origin: source.origin })
}
/** Investigations end as an event (they can outlast a request): their waiters, by request id. */
const investigations = new Map<string, (r: InvestigateResult) => void>()
/** The question without an answer, for the review agent: an open request on its finding, once. */
const record = (l: Live, held = false) =>
  intoReview(l, () => {
    if (!openOrAnswered(l)) act({ type: 'request', id: l.id, request: l.request })
  }, true, held)
const openOrAnswered = (l: Live, of = review) => of && sameReview(of, l.asked) && of.findings.some((f) => f.id === l.id && f.explain?.requests.some((q) => q.id === l.request.id))
export const pendingAgentRequests = (f: Finding) => [...replaced.values()]
  .filter((l) => l.id === f.id && l.request.agent && shows(l.asked) && !heldQuestion(l.requestId) && (!l.delivered || !openOrAnswered(l)))
  .map((l) => ({ request: l.request, sending: !l.delivered && !l.cancelled }))
export function keepRemovedAgentQuestions(was: Review, next: Review) {
  for (const l of replaced.values()) {
    if (!l.request.agent || !sameReview(l.asked, was)) continue
    const retained = next.findings.some((f) => f.id === l.id)
    if (l.delivered) {
      if (!retained || openOrAnswered(l, next)) replaced.delete(l.requestId)
      continue
    }
    if (retained) continue
    record(l, true)
    void frameRequest('explain.cancel', { requestId: l.requestId }).catch(() => null)
  }
}
/** The answer being written leaves the card (another question, another review): the question goes to the agent as an open request. A
 *  check runs on, and so does an explanation until the next one (one process per editor): what they bring still lands on their own finding. */
function stepBack(of = review) {
  if (live?.state !== 'thinking') return
  if (!openOrAnswered(live, of)) record(live)
  if (!live.investigate) replaced.set(live.requestId, live)
}
/** Another review took the tab (editor/main.ts followReview): what this file holds for the one before. */
export function leaveReview(was: Review) {
  endWalk()
  for (const l of replaced.values()) if (l.delivered && sameReview(l.asked, was)) replaced.delete(l.requestId)
  if (live?.state === 'thinking') cursor?.thinking(false)
  stepBack(was)
  live = undefined
  gen++
  seen = outsideOpen = undefined
  changed = []
  seenKey = ''
  clearTimeout(changesTimer)
  changesTimer = 0
  gh = undefined
  clearTimeout(checksTimer)
}
function questionTarget(f: Finding, request: ExplainRequest) {
  const place = questionOrigin(request, review?.files)
  const file = review?.files.find((item) => item.path === f.file)
  const side = place ? place.ref === 'base' ? 'old' : 'new' : file && fileStatus(file) === 'deleted' ? 'old' : 'new'
  return { kind: 'lines' as const, path: place?.path ?? f.file, side, line: place?.line ?? f.line, endLine: place ? place.endLine ?? place.line : f.endLine ?? f.line } as const
}
export async function askLive(f: Finding, choice: ExplainChoice, text: string, stepId?: string, quote?: Quote, origin?: Stop | Pick<ExplainRequest, 'walkStop' | 'walkOrigin' | 'origin'>, retry?: ExplainRequest) {
  stepBack() // one answer shows at a time
  const investigate = !retry && choice === 'more' && routeMode(text) === 'investigate'
  const requestId = newId()
  const cost = costKey // of the review asked about, also once another is on screen
  const answerId = `answer-${requestId}` // its own id: answers and requests are different lists
  // The review agent still gets the request, as before: with the answer (answeredLive, so the finding
  // stays the person's), or alone when no answer came. shortcut: closing the editor mid-answer drops
  // it; write it up front with a pending mark if that matters.
  const full = withQuote(text, quote)
  const said = [choice === 'more' ? undefined : choiceLabel(choice), full].filter(Boolean).join(': ')
  const stop = origin && 'kind' in origin ? origin : undefined
  const priorOrigin = origin && !('kind' in origin) ? origin : retry
  const key = questionStop(f, stop, walk?.track)
  const freshHop = stop?.kind === 'hop' && !stop.id && key ? stop : undefined
  const walkOrigin = priorOrigin?.walkOrigin ?? (freshHop ? key : undefined)
  const walkStop = priorOrigin?.walkStop ?? (freshHop ? hopStopKey({ ...freshHop, id: requestId }, freshHop.stepId, walk?.track) : key)
  if (walkStop && walk?.id === f.id) walkEl.querySelector('.thread')?.scrollTo(0, 0)
  const citationOrigin = quote?.origin ?? priorOrigin?.origin ?? questionOrigin(retry, review?.files) ?? (stop && stop.kind !== 'claim'
    ? { path: stop.path, ref: stop.ref, line: stop.line, ...(stop.endLine ? { endLine: stop.endLine } : {}) }
    : undefined)
  const request: ExplainRequest = { id: requestId, kind: retry?.kind ?? (choice === 'path' ? 'trace' : full ? 'question' : 'more'), ...(retry ? { retryOf: retry.id } : {}), ...(walkStop ? { walkStop } : {}), ...(walkOrigin ? { walkOrigin } : {}), ...(said ? { text: said } : {}), ...(citationOrigin ? { origin: citationOrigin } : {}), ...(retry?.citationsStale ? { citationsStale: true } : {}), at: now() }
  live = { id: f.id, asked: review!, requestId, answerId, choice, text, ...(quote ? { quote } : {}), request, state: 'thinking', got: 0, ...(stepId ? { stepId } : {}), ...(investigate ? { investigate, progress: [] } : {}) }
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
  // Cancelled, or replaced (also by another review in the tab), while the code was read: nothing was sent yet, so nothing starts.
  if (live?.requestId !== requestId) return void replaced.delete(requestId)
  if (live.cancelled) {
    cursor?.thinking(false)
    record(live)
    live = { ...live, state: 'error', error: coded('live.cancelled') }
    return render()
  }
  if (discarded.has(requestId) || !review?.findings.some((x) => x.id === f.id)) {
    record(live)
    live = undefined
    cursor?.thinking(false)
    return render()
  }
  const earlier = answersOf(f).flatMap((a) => a.steps)
  const pr = hub.loadedPr()
  const ask: ExplainAsk = {
    requestId,
    choice,
    ...(text ? { text } : {}),
    ...(quote ? { quote } : {}),
    finding: { id: f.id, title: f.title, severity: f.severity, file: f.file, line: f.line, ...(f.endLine ? { endLine: f.endLine } : {}), message: f.message, ...(f.suggestion ? { suggestion: f.suggestion } : {}), claim: claimOf(f)?.text ?? f.message },
    steps: f.explain?.steps ?? [],
    ...(earlier.length ? { earlier } : {}),
    files,
    ...(pr ? { pr: { title: pr.title, body: pr.body } } : {}),
    ...(stepId ? { stepId } : {}),
    mode: investigate ? 'investigate' : 'explain',
    locale: locale()
  }
  if (investigate) return investigateLive(live, ask, cost)
  // An agent session is attached: the question goes to it, with the finding and the code; it answers in
  // the finding's thread (review_answer). The on-the-spot CLI answer stays the fallback without one.
  if (session) {
    const l: Live = { ...live, request: { ...request, agent: true, recipientId: answerAgentId(hub.sessionAgent()?.agent), at: now() } }
    live = undefined
    cursor?.thinking(false)
    replaced.set(requestId, l)
    cursor?.question(f.id, requestId, questionTarget(f, request))
    const where = `${promptPath(f.file)}:${f.line}${f.endLine ? `-${f.endLine}` : ''}`
    const context = [`Finding "${f.title}" (id ${f.id}) at ${where}: ${f.message}`, ...files.map((x) => `\`\`\` (from line ${x.from})\n${x.text}\n\`\`\``)].join('\n')
    void hub.askAgent(said || t('agent.explainFinding'), context, {
      id: f.id,
      request: l.request,
      check: () => checkQuestion(l),
      failed: (error, dispatched) => {
        const code = codeOf(error)
        if (code === 'agent.findingGone') return record(l, true)
        if (dispatched && code === 'error.host.timeout') {
          if (!openOrAnswered(l)) intoReview(l, () => {}, true, true, true)
          return flash(textOf(error))
        }
        intoReview(l, () => {
          const finding = review?.findings.find((x) => x.id === f.id)
          if (!finding) return record(l, true)
          const pending = finding.explain?.requests.find((q) => q.id === requestId)
          if (!pending) act({ type: 'request', id: f.id, request: { ...l.request, error } })
          else if (!pending.error) act({ type: 'requestError', id: f.id, requestId, error })
        })
      }
    }).then((delivered) => {
      if (!delivered && !openOrAnswered(l)) cursor?.forgetQuestion(requestId)
      if (!delivered || l.cancelled || !shows(l.asked) || openOrAnswered(l)) replaced.delete(requestId)
      else {
        // Display the acknowledgement while reading the worker's write, without making the document dirty.
        l.delivered = true
        void syncDisk(undefined, true)
      }
      render()
    })
    render()
    if (!walk) requestAnimationFrame(() => {
      const row = document.getElementById(`card-${f.id}`)?.querySelector<HTMLElement>(`.question-response[data-question="${requestId}"]`)
      const body = row?.closest<HTMLElement>('.card-body')
      if (body) body.scrollTop = body.scrollHeight
    })
    return
  }
  const asked = live
  const r: { answer?: string; steps: Step[]; error?: string } = await sent('explain.ask', { ask, cost }, { timeoutMs: 60_000 }, undefined, () => checkQuestion(asked))
    .catch((e: Error) => ({ steps: [] as Step[], error: /timeout/i.test(e.message) ? coded('live.timeout', { s: 60 }) : e.message }))
  // What a lost event did not bring still lands, once.
  if (r.answer) addLive(requestId, { answer: r.answer })
  for (const step of r.steps) addLive(requestId, { step })
  await liveChain
  if (live?.requestId !== requestId) return void replaced.delete(requestId)
  cursor?.thinking(false)
  // An answer that came while its review was not on screen lands with it (addLive).
  if (!live.got && !r.answer && !r.steps.length) {
    record(live)
    live = { ...live, state: 'error', error: r.error ?? coded('live.noAnswer') }
    return render()
  }
  if (!openOrAnswered(live)) record(live)
  // Stopped after some steps: the row says how far it got and offers a retry; else it is simply done.
  live = r.error ? { ...live, state: 'partial', error: r.error } : undefined
  render()
}
function checkQuestion(l: Live) {
  if (l.cancelled) throw new Error(coded('live.cancelled'))
  if (discarded.has(l.requestId) || heldQuestion(l.requestId) || !review || !sameReview(review, l.asked) || !review.findings.some((f) => f.id === l.id)) {
    throw new Error(coded('agent.findingGone'))
  }
}

/** The question as the card shows it: the words with the code they quoted. */
export const questionOf = (l: Live) => withQuote(l.text, l.quote)
const staleCitations = (l: Live) => review && diffSource(l.asked) !== diffSource(review) ? { citationsStale: true as const } : {}
const newAnswer = (l: Live): Answer => ({ id: l.answerId, requestId: l.requestId, choice: l.choice, ...(questionOf(l) ? { question: questionOf(l) } : {}), at: now(), steps: [], ...(l.stepId ? { stepId: l.stepId } : {}), ...(l.investigate ? { mode: 'investigate' as const } : {}) })

/** 확인을 맡기기: the worker checks in the review's workspace; progress lines show in the answer row
 *  until the verdict lands in the answer track. */
async function investigateLive(asked: Live, ask: ExplainAsk, cost: string) {
  const { requestId } = ask
  const done = new Promise<InvestigateResult>((resolve) => investigations.set(requestId, resolve))
  const started = await sent('explain.investigate', { ask, cost }, undefined, undefined, () => checkQuestion(asked))
    .catch((e: Error): { started: boolean; error?: string; gen?: string } => ({ started: false, error: why(e) }))
  // Done, cancelled or its worker restarted: each resolves the one waiter, so the check ends once.
  const stop = started.started ? waits.watch(started.gen, () => investigations.get(requestId)?.({ evidence: [], ms: 0, error: coded('worker.restarted') })) : undefined
  const r = started.started ? await done : { evidence: [], ms: 0, error: started.error ?? coded('live.notStarted') }
  stop?.()
  investigations.delete(requestId)
  intoReview(asked, () => {
    // Another question took its place on the card: its request is recorded already (askLive), a verdict still lands.
    const shown = live?.requestId === requestId
    if (shown) cursor?.thinking(false)
    const l = shown ? live! : asked
    if (!r.verdict) {
      if (!shown) return
      record(l)
      live = { ...l, state: 'error', error: r.error ?? coded('live.noVerdict') }
      return render()
    }
    if (!review!.findings.some((f) => f.id === l.id)) {
      if (shown) live = undefined
      record(l)
      return render()
    }
    const answer: Answer = { ...newAnswer(l), ...staleCitations(l), answer: r.answer, verdict: r.verdict, ...(r.evidence.length ? { evidence: r.evidence } : {}) }
    const request = { ...l.request, answeredLive: now() }
    if (shown) live = undefined // before setReview, which draws
    setReview({
      ...review!,
      findings: review!.findings.map((x) =>
        x.id === l.id ? { ...x, explain: { steps: x.explain?.steps ?? [], requests: [...(x.explain?.requests ?? []).filter((q) => q.id !== requestId), request], answers: [...answersOf(x), answer] } } : x
      )
    })
  })
}
export function cancelAgentQuestion(id: string, requestId: string) {
  cursor?.forgetQuestion(requestId)
  const sending = replaced.get(requestId)
  if (sending) {
    sending.cancelled = true
    sending.request = { ...sending.request, error: coded('live.cancelled') }
  }
  act({ type: 'requestError', id, requestId, error: coded('live.cancelled') })
  void ofTab((tags) => frameRequest('explain.cancel', { requestId, finding: { id, tags } }))
    .then(() => syncDisk(undefined, true))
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
 *  In arrival order. `from`: its question, for a piece that waited for its review (intoReview). */
export function addLive(requestId: string, piece: { answer?: string; step?: Step }, from?: Live) {
  liveChain = liveChain.then(async () => {
    const asked = () => (live?.requestId === requestId ? live : (replaced.get(requestId) ?? from))
    const to = asked()
    if (!to) return
    const wait = () => intoReview(to, () => addLive(requestId, piece, to))
    if (!shows(to.asked)) return wait()
    const f = review?.findings.find((x) => x.id === to.id)
    const unsaved = (l: Live) => { if (!openOrAnswered(l)) record(l), render() }
    if (!f) return unsaved(to)
    let { step } = piece
    const already = (finding: Finding) => {
      const had = answerOf(finding, to.answerId)
      return step ? had?.steps.some((s) => s.id === step!.id) : !piece.answer || had?.answer
    }
    if (already(f)) return
    if (step) {
      // Checked before it shows, like the agent's steps: an unverified one says so from the first frame.
      const probe: Finding = { ...f, explain: { steps: [], requests: [], answers: [{ id: to.answerId, choice: to.choice, at: now(), steps: [step] }] } }
      let moved = false
      const stops = walkStops(probe, to.answerId).filter((s) => s.kind !== 'claim')
      for (const s of stops) {
        const key = checkKey(f, s)
        const { text } = await fileText(s.ref, s.path)
        if (!shows(to.asked)) return wait()
        if (checkKey(f, s) === key) checks.set(key, verifyPlace(s, text))
        else moved = true
      }
      // Right before it is stored, every hop against the code the question was asked about: a source that changed since (새로고침,
      // a new diff, other embedded text) makes its lines the old code's, so it says so.
      const sourceText = (s: Stop, r: Review) => ((x) => x.text ?? JSON.stringify(x.where ?? null))(sourceOf(s.ref, s.path, r))
      if (stops.some((s) => sourceText(s, to.asked) !== sourceText(s, review!))) moved = true
      const unsure = <T extends object>(x: T) => ({ ...x, unconfirmed: true as const })
      if (moved) step = step.kind === 'code' ? unsure(step) : step.kind === 'trace' ? { ...step, hops: step.hops.map(unsure) } : step
    }
    const l = asked()
    if (!l || !review || discarded.has(requestId)) return
    const latest = review.findings.find((x) => x.id === f.id)
    if (!latest) return unsaved(l)
    if (already(latest)) return
    const had = answerOf(latest, l.answerId)
    const shown = l === live
    const first = !l.got
    const firstStep = !!step && !had?.steps.length
    const prose = piece.answer ? { answer: piece.answer, ...staleCitations(l) } : {}
    l.got++
    const update = (x: Finding): Finding => {
      const answers = answersOf(x)
      const cur = answers.find((a) => a.id === l.answerId) ?? newAnswer(l)
      const next = { ...cur, ...prose, steps: step ? [...cur.steps, step] : cur.steps }
      // The person got an answer: the finding stays theirs (the agent still sees the request).
      const request = { ...l.request, answeredLive: now() }
      const requests = x.explain?.requests.some((q) => q.id === requestId) ? x.explain.requests.map((q) => (q.id === requestId ? { ...q, answeredLive: request.answeredLive } : q)) : [...(x.explain?.requests ?? []), request]
      return { ...x, explain: { steps: x.explain?.steps ?? [], requests, answers: answers.some((a) => a.id === l.answerId) ? answers.map((a) => (a.id === l.answerId ? next : a)) : [...answers, next] } }
    }
    setReview({ ...review, findings: review.findings.map((x) => (x.id === f.id ? update(x) : x)) })
    // Content is arriving: it is the answer now, so the cursor's busy label goes.
    if (shown && first) cursor?.thinking(false)
    // Only when the person is still on that card and not already walking: never move them.
    if (shown && firstStep && currentId === f.id && mode.kind === 'none' && !walk && hub.wideEl.hidden) openWalk(f.id, 0, l.answerId)
  })
}

/** The walkthrough's first line: the finding's claim, or on an answer track the question and its answer. */
function walkHeadline(f: Finding, track?: string) {
  const a = track ? answerOf(f, track) : undefined
  const request = a?.requestId ? f.explain?.requests.find((q) => q.id === a.requestId) : undefined
  return h(
    'div',
    { class: 'claim-line', 'data-anchor': 'walk.claim' },
    h('span', { class: 'dot', 'aria-hidden': 'true' }),
    ...(a ? [h('span', { class: 'track-q' }, questionLabel(a)), ' ', a.answer ? answerMarkdown(a.answer, a.steps, a.citationsStale || request?.citationsStale ? null : review, questionOrigin(request ?? { text: a.question }, review?.files), `walk-answer:${f.id}:${a.id}`) : ''] : [claimOf(f)?.text ?? f.title])
  )
}

export function renderWalk() {
  const f = walkFinding()
  const stops = f ? walkStops(f, walk!.track, review!.files.find((x) => x.path === f.file)) : []
  if (!f || !stops.length) {
    endWalk()
    walkEl.hidden = true
    if (!diffEl.hidden) return
    diffEl.hidden = false
    for (const s of sections.values()) (fitHeight(s), measureAgain.observe(s.section)) // drawn while it was hidden (an outside write): laid out at no size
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
  const nameOf = (b: HTMLElement) => JSON.stringify([
    b.closest<HTMLElement>('[data-question]')?.dataset.question,
    b.getAttribute('aria-keyshortcuts')?.split(' ')[0] ?? b.textContent
  ])
  const active = document.activeElement
  const held = active instanceof HTMLElement && active.matches(':focus-visible') &&
    (buttons().includes(active) || active.matches('.narration [data-question][tabindex="-1"]')) ? active : undefined
  const trail = walk!.answer?.trail
  const parts = trail ? [h(
    'div',
    { class: 'nav trail' },
    h('span', { class: 'where' }, `${stop.path}:${stop.line}`),
    stop.ref === 'base' ? h('span', { class: 'side' }, t('side.base')) : null,
    h('span', { class: 'spacer' }),
    openFileButton(stop.path),
    button([h('kbd', {}, backKey()), ` ${t('symbols.back')}`], { class: 'btn', 'aria-keyshortcuts': backKey(true) }, trail.back),
    button([h('kbd', {}, 'Esc'), ` ${t('symbols.leave')}`], { class: 'btn', 'aria-keyshortcuts': 'Escape' }, trail.leave)
  )] : [
    walkHeadline(f, walk!.track),
    stopStrip(f, stops, at, walk!.track, (i) => walkStep(i - at)),
    h(
      'div',
      { class: 'nav', 'data-anchor': 'walk.nav' },
      h('span', { class: 'walk-location' },
        h('span', { class: 'where', 'data-say': true }, stopWhere(at, stops.length, stop)),
        fileChip
      ),
      h('span', { class: 'spacer' }),
      button(t('walk.prev'), { class: 'btn', disabled: at === 0, 'aria-keyshortcuts': 'ArrowLeft' }, () => walkStep(-1)),
      last
        ? button(t('walk.close'), { class: 'btn primary', 'aria-keyshortcuts': 'Space' }, () => closeWalk(true))
        : button(t('walk.next'), { class: 'btn primary', 'aria-keyshortcuts': 'Space ArrowRight', 'data-anchor': 'walk.next' }, () => walkStep(1)),
      walk!.answer ? null : button([keyTag('ask'), ` ${t('ask.button')}`], { class: 'btn', 'aria-keyshortcuts': ariaKey('ask') }, () => requestMore()),
      button([h('kbd', {}, 'Esc'), ` ${t('walk.back')}`], { class: 'btn', 'aria-keyshortcuts': 'Escape' }, () => closeWalk())
    ),
    ...(walk!.answer ? [] : stepAsk(f, stop))
  ]
  // The code and an open ask box stay where they are: taken out of the page, even to be put back, they lose the focus and
  // what is being composed.
  let head = walkEl.querySelector<HTMLElement>('.narration')
  if (!head) walkEl.replaceChildren((head = h('header', { class: 'narration', role: 'group', tabindex: '-1' })), walkWait, walkMatches, walkPatch, walkHost)
  head.setAttribute('style', sevVar(f))
  head.setAttribute('aria-label', f.title)
  const previousThread = head.querySelector<HTMLElement>('[data-walk-thread]')
  const thread = parts.find((p) => p.dataset.walkThread)
  const threadScroll = thread?.dataset.walkThread === previousThread?.dataset.walkThread ? previousThread?.scrollTop : undefined
  const threadBox = previousThread?.getBoundingClientRect()
  const threadTop = threadBox?.top ?? 0
  const heldQuestion = held?.closest<HTMLElement>('[data-question]')?.dataset.question
  const heldInThread = !!held?.closest('[data-walk-thread]')
  const heldBox = heldQuestion && heldInThread ? held?.getBoundingClientRect() : undefined
  const heldOffscreen = !!(heldBox && threadBox && (heldBox.bottom <= threadBox.top || heldBox.top >= threadBox.bottom))
  const heldId = heldQuestion && CSS.escape(heldQuestion)
  const arrived = heldId && held?.closest('.question-progress') && thread?.querySelector(`[data-question="${heldId}"] .answer-text`)
  const atBottom = previousThread && threadScroll && !arrived && previousThread.scrollHeight - previousThread.clientHeight - threadScroll < 1
  const reading = previousThread && threadScroll && !atBottom ? [...previousThread.querySelectorAll<HTMLElement>('[data-question]')]
    .find((row) => row.getBoundingClientRect().bottom > threadTop) : undefined
  const readingOffset = reading ? reading.getBoundingClientRect().top - threadTop : 0
  const box = askDrawn?.mode === mode && askDrawn.locale === locale() ? head.querySelector('.ask-more') : null
  const boxAt = box ? parts.findIndex((p) => p.matches('.ask-more')) : -1
  if (box && boxAt >= 0) {
    for (const c of [...head.children]) if (c !== box) c.remove()
    box.before(...parts.slice(0, boxAt))
    box.after(...parts.slice(boxAt + 1))
  } else head.replaceChildren(...parts)
  askDrawn = { mode, locale: locale() }
  if (thread && threadScroll) {
    const row = reading && thread.querySelector(`[data-question="${CSS.escape(reading.dataset.question!)}"]`)
    thread.scrollTop = atBottom ? thread.scrollHeight
      : row ? row.getBoundingClientRect().top - thread.getBoundingClientRect().top - readingOffset : threadScroll
  }
  if (held) {
    const same = buttons().find((b) => nameOf(b) === nameOf(held))
    const row = heldId ? head.querySelector<HTMLElement>(`[data-question="${heldId}"]`) ?? head.querySelector<HTMLElement>(`[data-retry-of="${heldId}"]`) : null
    // A newly arrived answer replaces Cancel. Focus its start without jumping to Follow.
    const focus = arrived || held.matches('[data-question]') ? row : same ?? row?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? row
    focus?.focus({ preventScroll: heldOffscreen || (!!same && (!heldQuestion || heldInThread)) || focus === row })
  }
  void showStop(f, stop, at, stops.length)
}

function showCode(on: boolean) {
  walkHost.style.visibility = on ? '' : 'hidden'
  walkHost.inert = !on
  walkHost.style.opacity = on ? '' : '0' // Monaco's layers set their own visibility
  walkWait.hidden = on
  walkWait.textContent = on ? '' : t('diff.loading')
}
/** The review already has the changed lines while git is reading the whole file. */
function previewStop(stop: Stop) {
  const file = (walk?.answer?.review ?? review)?.files.find((f) => f.path === stop.path)
  const line = stop.ref === 'base' ? 'oldNo' : 'newNo'
  for (const hunk of file?.hunks ?? []) {
    const at = hunk.lines.findIndex((row) => row[line] === stop.line)
    if (at >= 0) return hunksDiff([{ ...hunk, lines: hunk.lines.slice(Math.max(0, at - 12), at + 24) }])
  }
}
/** Fits the code to its room. If the step's line was in view, as much of its note as showed stays in view too. When both no
 *  longer fit, the line stays at the top and the end of the note is cut. */
export function layoutWalk() {
  const ed = walkEditor
  const zone = walkStop && walkZone?.zone
  if (!ed || !zone) return ed?.layout()
  const measure = () => {
    const { clientWidth: width, clientHeight: height } = ed.getDomNode()!
    const scroll = ed.getScrollTop()
    return { width, height, top: ed.getTopForLineNumber(walkStop!.line) - scroll, below: ed.getBottomForLineNumber(zone.afterLineNumber) + zone.heightInPx! - scroll - height }
  }
  const was = measure()
  ed.layout()
  const { width, height } = measure()
  if ((width === was.width && height === was.height) || was.top < 0 || was.top >= was.height) return
  const follow = () => {
    const { top, below } = measure()
    const hidden = below - Math.max(0, was.below)
    if (hidden > 0 && top > 0) ed.setScrollTop(ed.getScrollTop() + Math.min(hidden, top))
  }
  follow()
  // A narrower note wraps onto more lines. Its height is known only once it is in view and drawn: do both in this frame.
  ed.render(true)
  zone.domNode.firstElementChild?.dispatchEvent(new Event('finding-card-resize'))
  follow()
}
/** The person takes another of the files a shortened path can mean, for every step of this answer that cites it. */
function pickMatch(stop: Stop, pick: string) {
  const answer = walk?.answer
  if (!answer) return
  const { finding } = answer
  picks.set(pickKey(finding.id, stop, answer.review), pick)
  const steps = withPicks(finding.id, finding.explain!.steps, answer.review)
  walk = { ...walk!, answer: { ...answer, finding: { ...finding, explain: { ...finding.explain!, steps } } } }
  render()
}
const stepOf = (f: Finding, stop: Stop) => JSON.stringify([f.id, stop.key])
let onPick = (_: string) => {}
/** Which of several files is on screen, and the others to take instead. The list stays the same element, so it keeps the focus. */
function showMatches({ path, matches, partial }: FileText, f: Finding, stop: Stop) {
  walkMatches.dataset.step = stepOf(f, stop)
  const wasHidden = walkMatches.hidden
  walkMatches.hidden = !matches
  if (!matches) return
  onPick = (pick) => pickMatch(stop, pick)
  const says = t(partial ? 'cited.partial' : 'cited.several', { n: matches.length, path: stop.path })
  const drawn = JSON.stringify([says, matches])
  if (walkMatches.dataset.drawn !== drawn) {
    const list = h('select', { class: 'gh-pick', 'aria-label': says }, ...matches.map((at) => h('option', { value: at }, at))) as HTMLSelectElement
    list.addEventListener('change', () => onPick(list.value))
    walkMatches.dataset.drawn = drawn
    walkMatches.replaceChildren(h('span', {}, says), list)
  }
  walkMatches.querySelector('select')!.value = path!
  // Spoken here, not as `data-say`: the file is read after the redraw.
  const line = `${says} ${path}`
  if (wasHidden || walkMatches.dataset.said !== line) announce(line, 'cited')
  walkMatches.dataset.said = line
}
/** The repository's files on GitHub at the commit the step cites. */
function browseButton(ref: CodeRef, source: Review | undefined) {
  const at = source && citationRef(source, ref)?.split('...')[0]
  if (!at || !source.github) return null
  const { owner, repo } = source.github
  return button(t('cited.browse'), { class: 'btn sm' }, () => void orca.shell?.openExternal(`https://github.com/${owner}/${repo}/tree/${at}`).catch(() => null))
}
async function showStop(f: Finding, stop: Stop, at: number, total: number) {
  const token = ++walkToken
  const pinned = sourceOfWalk(f)
  const source = JSON.stringify([sourceKey(stop.ref, stop.path, pinned), !!pinned, stop.resolveSuffix, stop.pick, stop.deletedFallback, stop.preferred])
  const active = walkEditor?.getModel()
  // Among several files the line decides too, so another step asks again.
  const onScreen = active && source === walkSource && !walkResolved.matches ? walkTexts.get(active) : undefined
  const key = checkKey(f, stop)
  const step = { track: walk!.track, at, key }
  const shown = JSON.stringify(step)
  const alreadyShown = walkShown?.key === key && walkShown?.at === at && walkShown?.track === step.track
  if (walkFailed?.key !== shown) walkFailed = undefined
  if (!alreadyShown && onScreen === undefined) {
    // Another step's code, note and lines are not this one's: gone until its file is read.
    walkStop = undefined
    walkShown = undefined
    // Taking another of the files keeps the list, and the focus on it.
    if (walkMatches.dataset.step !== stepOf(f, stop)) walkMatches.hidden = true
    showCode(false)
    const patch = !stop.preferred && previewStop(stop)
    walkPatch.replaceChildren(...(patch ? [patch] : []))
    walkPatch.hidden = !patch
  }
  if (!alreadyShown) dropSelection()
  // Moving within the already displayed source keeps both the Monaco view and the cursor on screen.
  const ft: FileText = walkFailed ?? (onScreen === undefined ? await (pinned ? readCitation(stop, pinned) : fileText(stop.ref, stop.path)) : { text: onScreen, ...walkResolved })
  if (token !== walkToken) return
  if (ft.error !== undefined) {
    walkFailed = { ...ft, key: shown, error: ft.error }
    showMatches(ft, f, stop)
    const why = codeOf(ft.error)
    walkWait.replaceChildren(
      t('walk.unreadable', { ref: stop.ref, path: stop.path, error: textOf(ft.error) }),
      // The commit does not change, so reading it again finds no other file.
      why === 'cited.none' || why === 'cited.truncated' ? '' : button(t('action.retry'), { class: 'btn sm' }, () => { walkFailed = undefined; render() }),
      (missingFile(ft) && browseButton(stop.ref, pinned ?? review)) || ''
    )
    return
  }
  walkPatch.hidden = true
  walkPatch.replaceChildren()
  walkShown = step
  walkSource = source
  const { text: _, ...resolved } = ft
  walkResolved = resolved
  showMatches(ft, f, stop)
  showCode(true)
  if (!walkEditor) {
    walkEditor = monaco.editor.create(walkHost, { ...typography, ...overflow, readOnly: true, domReadOnly: true, minimap: { enabled: false }, glyphMargin: false, folding: false, scrollBeyondLastLine: false, renderLineHighlight: 'none', contextmenu: false, stickyScroll: { enabled: false }, occurrencesHighlight: 'off', lineDecorationsWidth: 8, padding: { top: 8, bottom: 8 } })
    exposeZones(walkEditor)
    walkDeco = walkEditor.createDecorationsCollection()
    walkMotion = walkEditor.createDecorationsCollection()
  }
  const ed = walkEditor
  const trail = walk?.answer?.trail
  const path = ft.path ?? stop.path
  const location = walkEl.querySelector('.walk-location .where')
  if (location && path !== stop.path) location.textContent = stopWhere(at, total, stop, path)
  const ref = ft.ref ?? stop.ref
  const uri = monaco.Uri.parse(`walk-${ref}:/${path.split('/').map(encodeURIComponent).join('/')}`)
  const text = ft.text ?? ''
  const ext = path.slice(path.lastIndexOf('.'))
  const language = monaco.languages.getLanguages().find((l) => l.extensions?.includes(ext))?.id
  const had = monaco.editor.getModel(uri)
  const model = had ?? monaco.editor.createModel(text, language, uri)
  // The same file at another ref, or read again after a failure.
  const reread = !!had && walkTexts.get(had) !== text
  if (reread) model.setValue(text)
  walkTexts.set(model, text)
  // Read again after a failed check: the strip drawn before this read shows the new verdict too.
  const check = stop.kind !== 'claim' && ft.text !== undefined ? verifyStop(stop, ft) : undefined
  if (check && review && checkKey(f, stop) === key && JSON.stringify(check) !== JSON.stringify(checks.get(key))) (checks.set(key, check), renderSoon())
  const prev = ed.getModel()
  const left = lastWalkStop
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
  const count = model.getLineCount()
  const from = Math.min(stop.line, count)
  const to = Math.min(stop.endLine ?? stop.line, count)
  const c = checkOf(f, stop)
  // A jump's target sits near the middle, the last lines of a file too.
  ed.updateOptions({ ariaLabel: `${path}, ${t(ref === 'base' ? 'side.base' : 'side.head')}`, scrollBeyondLastLine: !!trail })
  walkDeco!.set([{ range: new monaco.Range(from, 1, to, 1), options: { isWholeLine: true, className: c && c !== 'pending' && !c.ok ? 'walk-line unverified' : 'walk-line', linesDecorationsClassName: 'hot-edge' } }])
  const kind = t(stop.kind === 'claim' ? 'step.claim' : stop.kind === 'code' ? 'step.code' : 'step.path')
  const isLive = [...(f.explain?.steps ?? []), ...answersOf(f).flatMap((a) => a.steps)].find((x) => x.id === stop.stepId)?.live
  const note = h(
    'div',
    { class: `walk-note${c && c !== 'pending' && !c.ok ? ' unverified' : ''}`, style: sevVar(f), 'data-anchor': 'walk.note', 'data-now': 'step' },
    h('div', { class: 'walk-note-head' }, h('span', { class: 'sev' }, `${CIRCLED[at] ?? at + 1} ${kind}`), isLive ? h('span', { class: 'live-tag', title: t('walk.liveTagTitle') }, t('walk.liveTag')) : null, stop.symbol ? h('code', {}, stop.symbol) : null, h('span', { class: 'loc' }, `${t(ref === 'base' ? 'side.base' : 'side.head')} · ${at + 1}/${total}`)),
    h('p', {}, stop.note),
    c && c !== 'pending' && !c.ok ? h('div', { class: 'unverified-why' }, t('check.failed', { reason: textOf(c.reason) })) : null,
    stop.kind === 'claim' && claimOf(f)?.suggestion ? h('p', { class: 'suggestion' }, claimOf(f)!.suggestion!) : null
  )
  const place = JSON.stringify([f.id, walk?.track, stop.key, uri.toString()])
  // Keep the zone the viewport is rendering. Step and answer updates replace its contents in place.
  if (trail) {
    if (walkZone) {
      const { id } = walkZone
      ed.changeViewZones((acc) => acc.removeZone(id))
      walkZone = undefined
    }
  } else if (walkZone) {
    const { id, zone } = walkZone
    zone.domNode.firstElementChild?.replaceChildren(note)
    if (zone.afterLineNumber !== to) {
      zone.afterLineNumber = to
      ed.changeViewZones((acc) => acc.layoutZone(id))
    }
  } else ed.changeViewZones((acc) => measureZones(acc, [walkZone = addZone(ed, acc, to, [note], 96)]))
  walkStop = lastWalkStop = { ...stop, path, ref }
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
    layoutWalk()
    if (reread && trailLine !== undefined) paintMotion(trailLine)
    if (trail) return tellShown()
    if (left?.line !== stop.line || left?.endLine !== stop.endLine) {
      cursor?.signal({ kind: 'walk-step', findingId: f.id, at, total, swept: true })
    } else cursor?.refresh()
    return
  }
  walkPlace = place
  ed.layout()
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
  if (left?.path !== path) {
    const row = trail ? undefined : selectWalkFile(path)
    if (left) {
      clearTimeout(chipTimer)
      const name = (path: string) => path.split('/').at(-1)
      const ambiguous = name(left.path) === name(path)
      fileFrom.textContent = ambiguous ? left.path : name(left.path) ?? left.path
      fileTo.textContent = ambiguous ? path : name(path) ?? path
      fileChip.title = `${left.path} → ${path}`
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
  tellShown()
  if (!trail) cursor?.signal({ kind: 'walk-step', findingId: f.id, at, total, swept })
}

/** Tab from the page goes to the walkthrough while it is open, else to the current card, brought whole into view. */
export function focusCurrent(): boolean {
  if (walk) {
    const narration = walkEl.querySelector<HTMLElement>('.narration')
    narration?.focus()
    return !!narration
  }
  const f = current()
  const s = f && sections.get(f.file)
  const card = () => document.getElementById(`card-${f!.id}`)
  if (!s || !card()) return false
  const inView = () => {
    const box = card()!.getBoundingClientRect()
    return !!box.height && box.top >= s.head.getBoundingClientRect().bottom && box.bottom <= Math.min(diffEl.getBoundingClientRect().bottom, innerHeight)
  }
  // Monaco draws a card only near the window, and one not drawn takes no focus.
  if (!inView()) (endRestore(), scrollToCurrent('auto', true))
  card()?.focus({ preventScroll: true })
  return document.activeElement === card()
}

export function scrollToCurrent(behavior: ScrollBehavior = scrollBehavior(), card = false) {
  const f = current()
  const s = f && sections.get(f.file)
  if (!f || !s) return
  const scrollFrom = (target: number, cardHeight = 0) => scrollDiffTo(s, target, behavior, card || s.host.hidden ? cardHeight : undefined)
  if (!s.editor || s.host.hidden) {
    const box = s.loose.querySelector(`#card-${CSS.escape(f.id)}`)
    if (box) {
      const { top, height } = box.getBoundingClientRect()
      scrollFrom(top, height)
    }
    return
  }
  const after = zoneAnchors(s.sides, [f])[0].afterLine
  const ed = s.editor.getModifiedEditor()
  // A card outside Monaco's viewport has no usable DOM position. Scroll to its view zone.
  const offset = card
    ? ed.getBottomForLineNumber(after)
    : ed.getTopForLineNumber(after)
  scrollFrom(s.track.getBoundingClientRect().top + offset)
  if (card) {
    syncScroll(s)
    ed.render(true)
    const target = document.getElementById(`card-${f.id}`)
    const zone = target?.parentElement?.getBoundingClientRect()
    const host = s.host.getBoundingClientRect()
    // The view zone can hold several cards. Once Monaco draws it, use the one we opened.
    if (target && zone && zone.top < host.bottom && zone.bottom > host.top) {
      const { top, height } = target.getBoundingClientRect()
      scrollFrom(top, height)
    }
  }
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

// ---- 검사: the project's checks in the header ----
// What the fix agent reported (review.checks) and, when the review names a branch, GitHub's checks on its
// PR (worker: gh pr checks) while the PR's head is the commit the review is pinned to. Read again every 30 s while any still runs, never faster; stops when all ended.
export let gh: { head: string; source: string; /** The commit they ran on. */ sha?: string; items: ProjectCheck[]; reason?: 'noGh' | 'noPr'; at: number } | undefined
let checksOpen = false
let checksTimer = 0
const checksPr = (r: Review) => r.github ?? hub.loadedPr()
const checksSource = (r: Review) => {
  const pr = checksPr(r)
  return JSON.stringify([inWorkspace(r), pr?.owner.toLowerCase(), pr?.repo.toLowerCase(), pr?.number])
}
/** GitHub's checks while they are this code's: the PR may be past the commit the review is pinned to, and 새로고침 moves the pin. */
const ghItems = (r?: Review): ProjectCheck[] => (gh && r && gh.source === checksSource(r) && gh.head === r.repo?.head && !(gh.sha && readHead(r.repo) && gh.sha !== readHead(r.repo)) ? gh.items : [])
/** The last read begun: an older one that lands after it (of the PR before the person picked another) is dropped. */
let checksRead = 0
export async function refreshChecks(mode?: 'restore' | 'peek'): Promise<void> {
  const r = review
  if (!r?.repo?.head) return
  clearTimeout(checksTimer)
  const no = ++checksRead
  const source = checksSource(r)
  const pr = checksPr(r)
  const github = pr && { owner: pr.owner, repo: pr.repo, number: pr.number }
  const out = await tab('checks.pr', { head: r.repo.head, ...(mode ? { mode } : {}), ...(github ? (r.github ? { github } : { expected: github }) : {}) }, LONG).catch((e: unknown) => (console.warn('checks not read', e), undefined))
  if (no !== checksRead || !review || !sameReview(r, review) || review.repo?.head !== r.repo.head || source !== checksSource(review)) return
  // A failed read (offline, a rate limit) keeps the last checks and reads again in 30 s, as while they still run.
  if (out) {
    const changed = source !== gh?.source || out.sha !== gh?.sha || out.reason !== gh?.reason || JSON.stringify(out.items) !== JSON.stringify(gh?.items)
    if (mode !== 'peek' || out.available) gh = { head: r.repo.head, source, ...(out.sha ? { sha: out.sha } : {}), items: out.items, ...(out.reason ? { reason: out.reason } : {}), at: Date.now() }
    if (changed && mode !== 'peek') render()
    if (out.stale) return refreshChecks()
  }
  if (mode === 'peek') return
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
const wsNow = (r: Review) => boundIn(r) ?? (bound ? '' : undefined) // undefined: not bound yet
/** Saved only for a bound tab: until then nobody knows whose working tree it is, and it stays in this frame. */
const saveSeen = () => void (seen && seenAt !== undefined && store(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e)))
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
  if (seen && seenKey === at(id) && seenAt === ws) return
  const g = ++gen
  // Nothing read for the state before this one may land on it, nor start while it loads (refreshChanges needs `seen`).
  seen = undefined
  changed = []
  outsideOpen = undefined
  seenAt = ws
  seenKey = at(id)
  const read = async (key: string) => ((v) => (isSeen(v) ? v : undefined))(await orca.storage.get(key).catch(() => null))
  // A new round starts from what the person last saw of the earlier one, so the bar shows what changed between rounds.
  const rounds = [id, ...(r.previous ? [r.previous] : [])]
  let got: Seen | undefined
  if (ws !== undefined) for (const x of rounds) got ??= await read(at(x))
  // One kept without its workspace (a tab with no file yet, an older version) comes after both: it may be of another checkout, so
  // only its findings count.
  if (ws) for (const x of rounds) got ??= await read(`seen:${x}`).then((old) => old && { at: old.at, findings: old.findings, hunks: [] })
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
    saveSeen()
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
    return saveSeen()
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
  else saveSeen()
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
  const selections = review?.selectionExplanations?.filter((entry) => entry.unread) ?? []
  const answers = selections.length + d.answered.length
  if (isEmpty(d) && !outsideOpen && !answers) return []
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
        answers ? button(t('delta.answered', { n: answers }), { class: 'btn sm chip-n answered', 'data-anchor': 'btn.newAnswer' }, () => {
          if (selections[0]) return openSelectionAnswer(selections[0])
          const f = review?.findings.find((item) => item.id === d.answered[0])
          if (!f) return
          const answered = (f.explain?.requests ?? []).filter((q) => q.answeredAt)
          const request = answered.filter((q) => unreadReply(f.id, q)).at(-1) ?? answered.at(-1)
          leaveWalk()
          focusFinding(f.id)
          if (request) cursor?.question(f.id, request.id, questionTarget(f, request), true)
        }) : null,
        d.outside.length ? h('span', { class: 'chip-n outside' }, t('delta.outside', { n: d.lines })) : null,
        h('span', { class: 'spacer' }),
        left ? keyBtn(t('delta.next', { n: left }), 'nextNew', { 'data-anchor': 'btn.deltaNext' }, stepDelta) : null,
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
  if (!act({ type: 'fixVerdict', id, verdict, at: now() })) return
  flash(t(verdict === 'ok' ? 'fix.okToast' : 'fix.reopenToast'), 2500, false)
  if (delta().fixed.includes(id)) lookAt({ kind: 'finding', id })
  const next = review && deltaItems(delta(), orderFindings(review).map((f) => f.id)).find((x) => x.kind === 'finding')
  next ? focusFinding(next.id) : render()
}
