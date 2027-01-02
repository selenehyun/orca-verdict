// Explanations (whole-file text, checks, the walkthrough E, 묻기 ?) and the indicators: 예상 비용, 검사 and
// 마지막으로 본 이후.
import { type Answer, type CodeRef, type ExplainRequest, type Finding, type Review, type ReviewFile, type Step, answerAgentId, fileStatus, hopOrigin, hopStopKey, readHead, sidesOf, agentItems, checkSummary, type ProjectCheck, textTag } from '../src/format'
import { answerOf, answersOf, type Check, type CitationPlace, citationRef, type CitationRead, choiceLabel, claimOf, type ExplainAsk, type ExplainChoice, type ExplainFile, fileWindows, questionOrigin, rankMatches, routeMode, type Stop, verifyPlace, walkStops } from '../src/explain'
import { fixAnswers, orderFindings, type Delta, type DeltaItem, deltaItems, deltaOf, isEmpty, markSeen, newMarks, newReply, type OutsideChange, type Seen, snapshot } from '../src/decisions'
import { modelLine, zoneAnchors } from '../src/diff-model'
import { diffSource } from '../src/gh-model'
import type { InvestigateResult } from '../src/investigator'
import * as monaco from '../vendor/monaco/monaco.js'
import { type Quote, withQuote } from '../src/cursor/interact'
import { promptPath } from '../src/pr-digest'
import type { PluginRequestInput } from 'orca'
import { coded, codeOf, locale, t, text as textOf } from '../src/i18n'
import { onFrame, frameRequest, ofTab, question, tab, waits, whole, why, store, stored } from './pending'
import { asLedger, emptyLedger, type Ledger, ledgerKey } from '../src/cost'
import { toast } from './bar'
import { act, bound, boundIn, cancelAnswerJump, cancelFarTravel, endBatch, endRestore, current, currentId, cursor, diffEl, discardBox, discarded, docApi, draft, drawBar, drawn, flash, focusBox, focusFinding, glideFar, heldQuestion, hub, intoReview, inWorkspace, listFile, markLine, mode, notKept, openMode, openSelectionAnswer, render, review, selectWalkFile, scrollBehavior, setDraft, setMode, setReview, sevVar, shows, syncDisk, typography, walkEl } from './main'
import { addZone, drawAround, exposeZones, fitHeight, h, measureAgain, measureZones, newId, now, overflow, scrollDiffTo, scrollFor, sections, syncScroll, undrawnBefore } from './diff'
import { drawAnew, drawSlot, dropSlot } from './review-root'
import { previewStop, showMatches, showNarration, showNote, showUnreadable } from './walkthrough'
import { liveAnswerLock } from './partial-answer'
import type { AnswerOrigin } from '../src/protocol'
import { waitingForAgent } from '../src/panel-model'

import { sameReview } from '../src/merge'
import { LONG } from './github'

// ---- explanations: whole files, checks, the walkthrough ----
/** `matches`: every file the citation can mean, the likeliest first; `path` is the one read. */
export type FileText = { text?: string; error?: string; path?: string; ref?: CodeRef; preferred?: true; matches?: string[]; partial?: true }
/** Whole-file text read from git per (workspace, actual ref, path), for this editor session only; a failed
 *  read is not kept, so the next look asks again. Embedded content is read from the review each time. */
const fileCache = new Map<string, { pending: Promise<FileText>; file?: FileText }>()
/** Where `fileText` reads one side of `path`: embedded text, a checkout ref, or a pinned PR commit. */
type Where = { workspacePath?: string; ref: string; path: string; github?: Pick<NonNullable<Review['github']>, 'owner' | 'repo' | 'number'> }
function sourceOf(ref: CodeRef, path: string, r = review!): { content?: ReviewFile['content']; text?: string; where?: Where } {
  const file = r.files.find((f) => f.path === path)
  if (file?.content?.[ref] !== undefined) return { content: file.content, text: file.content[ref]! }
  return whereOf(ref, path, r)
}
/** Where git or GitHub has it, whatever text the review embeds. */
export function whereOf(ref: CodeRef, path: string, r: Review, file = r.files.find((f) => f.path === path)): { where?: Where } {
  // A renamed file's base side is under its old path.
  const at = ref === 'base' ? (file?.previousPath ?? path) : path
  const sides = sidesOf(r)
  return sides ? { where: { ...inWorkspace(r), ref: sides[ref], path: at, ...(sides.github ? { github: sides.github } : {}) } } : {}
}
const contentIds = new WeakMap<object, number>()
let contentCount = 0
export function cachedFileText(ref: CodeRef, path: string, source: Review): string | undefined {
  const { text, where } = sourceOf(ref, path, source)
  const at = citationRef(source, ref)
  return text ?? (where && at ? fileCache.get(JSON.stringify([{ ...where, ref: at }, false]))?.file?.text : undefined)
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
      if (file.text !== undefined && !file.partial) entry.file = file
      else if (fileCache.get(key) === entry) fileCache.delete(key)
      return file
    }, (e: unknown) => {
      if (fileCache.get(key) === entry) fileCache.delete(key)
      return { error: why(e) }
    })
    .finally(() => clearTimeout(timer))
  const entry: { pending: Promise<FileText>; file?: FileText } = { pending }
  fileCache.set(key, entry)
  return pending
}
/** Reuse the same pinned source and in-flight reads as the walkthrough. */
export function diffText(ref: CodeRef, path: string, source: Review) {
  const load = () => fileText(ref, path, false, source)
  return {
    key: JSON.stringify([sourceKey(ref, path, source), citationRef(source, ref)]),
    load,
    forget(got: FileText) {
      const { where } = sourceOf(ref, path, source)
      const at = citationRef(source, ref)
      if (!where || !at) return
      const key = JSON.stringify([{ ...where, ref: at }, false])
      if (fileCache.get(key)?.file === got) fileCache.delete(key)
    },
    read: () => load().then((file) => file.text)
  }
}

/** Each code step and hop, checked against the real file, by the text it was read from, its finding and its place: a step
 *  the agent moved (same id), or a file read elsewhere now (other commit, old path, embedded text), is checked again. A read
 *  that ends after its source changed stores nothing (each completion takes the key again and compares). */
export const checks = new Map<string, Check | 'pending'>()
/** What a check that is made again said before: shown until the new one is in, or its card would shrink for a moment and move the code below it. */
const lastFailed = new Map<string, Check>()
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
/** GitHub says the same of a file that is not there, a commit that is gone and a repository the account cannot see. */
const unseen = (found: FileText) => codeOf(found.error) === 'gh.err.notFound'
/** A read that failed says why: that is no word on whether the file exists. */
const verifyStop = (s: Stop, found: FileText): Check => found.error !== undefined && (!missingFile(found) || unseen(found)) ? { ok: false, reason: found.error } : verifyPlace(found.preferred ? { path: found.path ?? s.path, ref: found.ref ?? s.ref, line: s.line } : { ...s, ...s.verification }, found.text)
export const checkOf = (f: Finding, s: Stop) => {
  if (s.kind === 'claim') return
  const key = checkKey(f, s), check = checks.get(key)
  return check && check !== 'pending' ? check : lastFailed.get(key) ?? check
}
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
/** A card's step checks as they stand, for its redraw key (editor/diff.ts sectionSig): without what a dropped one said, as the redraw makes it again. */
export const checksOf = (f: Finding) => stopsOf(f).map((s) => checks.get(checkKey(f, s)))
/** One redraw for a burst of checks landing together (a card's stops resolve in the same few ms on open). */
let soon = 0
function renderSoon() {
  clearTimeout(soon)
  soon = window.setTimeout(() => render(), 250) // not in the middle of the motion that brought the card: a redraw ends it
}
export function checkStops(f: Finding) {
  const src = JSON.stringify([inWorkspace(review), review?.repo, review?.github])
  if (src !== checksFor) ((checksFor = src), checks.clear(), lastFailed.clear())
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
export const stopWhere = (at: number, n: number, s: Stop, path = s.path) => t('walk.where', { at: at + 1, n, place: `${path}:${s.line}${s.endLine && s.endLine !== s.line ? `–${s.endLine}` : ''}` })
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
const walkTexts = new Map<monaco.editor.ITextModel, string>()
/** The file a jump shows, and the tag of its text: none while it is read, nor when that `failed`. */
export function trailFile(): { path: string; shown?: string; failed?: boolean } | undefined {
  const model = walkStop && walkEditor?.getModel()
  if (model) return { path: walkStop!.path, shown: textTag(walkTexts.get(model)!.replace(/\r\n/g, '\n')) }
  const stop = stopNow()
  return stop && { path: stop.path, failed: !!walkFailed }
}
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
  if (understood) toast(t('walk.done'))
  render()
  requestAnimationFrame(() => {
    if (from) {
      if (shows(from.review) && !walk) {
        cancelFarTravel()
        diffEl.scrollTop = from.scrollTop
      }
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
  const at = Math.max(0, walk!.at + delta)
  if (at !== walk!.at) getSelection()?.removeAllRanges()
  walk = { ...walk!, at }
  render()
}

// ---- 묻기 (?): asked in the card or at a walkthrough step, answered on the spot (explained, or checked) ----
// The answer is its own track (explain.answers): the finding's chain is never changed by it.
/** `asked`: the review as the question was sent: the code the model reads is that one's (sourceOf). */
export type Live = { id: string; asked: Review; requestId: string; answerId: string; choice: ExplainChoice; /** The person's words; the code they quoted apart (routeMode). */ text: string; quote?: Quote; request: ExplainRequest; state: 'thinking' | 'error' | 'partial'; error?: string; got: number; stepId?: string; investigate?: boolean; progress?: string[]; quiet?: boolean; cancelled?: boolean; delivered?: true; sendingHeight?: number }
/** The one answer being written (or that failed), for its card. */
export let live: Live | undefined
export function setLive(next: Live | undefined) {
  live = next
}
const runningQuestions = new Map<string, AbortController>()
addEventListener('pagehide', () => { for (const run of runningQuestions.values()) run.abort() })

function localQuestion<K extends 'explain.ask' | 'explain.investigate'>(name: K, asked: Live, ask: ExplainAsk, cost: string) {
  const run = new AbortController()
  runningQuestions.set(asked.requestId, run)
  const wait = question(name, { ask, cost } as Exclude<PluginRequestInput<K>, { upload: string }>, asked.requestId, run.signal, () => checkQuestion(asked), quiet => {
    if (live?.requestId === asked.requestId && !!live.quiet !== quiet) {
      live = { ...live, quiet }
      render()
    }
  })
  return wait.finally(() => runningQuestions.delete(asked.requestId))
}
/** Explanations another question replaced on the card, by request id: what still arrives lands on their own finding. */
const replaced = new Map<string, Live>()
/** Answers written since the page opened, by id: someone may be reading them, so their head keeps its width. */
export const writtenHere = new Set<string>()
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
  if (mode.kind !== 'more' || !drawn || notKept()) return // not on screen yet (act), or read-only: the text stays
  const f = review?.findings.find((x) => x.id === (mode as { id: string }).id)
  if (!f) return
  const text = draft.trim()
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
  const retry = l.state === 'partial' ? source : f.explain?.requests.find((q) => q.id === source.retryOf) ?? source
  void askLive(f, l.choice, l.text, l.stepId, l.quote, source, retry)
}
/** Investigations end as an event (they can outlast a request): their waiters, by request id. */
const investigations = new Map<string, (r: InvestigateResult) => void>()
/** Still being answered here although another question took its place on the card. */
export const answering = (requestId: string) => replaced.has(requestId) || investigations.has(requestId)
export const waitingHere = (q: ExplainRequest) => waitingForAgent(q) || (!q.agent && !q.error && !q.answeredAt && !q.answeredLive && answering(q.id))
/** The question without an answer, for the review agent: an open request on its finding, once. */
const record = (l: Live, held = false, error?: string) =>
  intoReview(l, () => {
    const q = review?.findings.find((f) => f.id === l.id)?.explain?.requests.find((q) => q.id === l.requestId)
    if (!q) act({ type: 'request', id: l.id, request: error ? { ...l.request, error } : l.request })
    else if (error && !q.answeredLive && !q.error) act({ type: 'requestError', id: l.id, requestId: q.id, error })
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
  // Its whole files: nothing shows them any more.
  fileCache.clear()
  walkViews.clear()
  dropNote()
  walkEditor?.setModel(null)
  for (const model of walkTexts.keys()) model.dispose()
  walkTexts.clear()
}
function questionTarget(f: Finding, request: ExplainRequest) {
  const place = questionOrigin(request, review?.files)
  const file = review?.files.find((item) => item.path === f.file)
  const side = place ? place.ref === 'base' ? 'old' : 'new' : file && fileStatus(file) === 'deleted' ? 'old' : 'new'
  return { kind: 'lines' as const, path: place?.path ?? f.file, side, line: place?.line ?? f.line, endLine: place ? place.endLine ?? place.line : f.endLine ?? f.line } as const
}
export async function askLive(f: Finding, choice: ExplainChoice, text: string, stepId?: string, quote?: Quote, origin?: Stop | Pick<ExplainRequest, 'walkStop' | 'walkOrigin' | 'origin'>, retry?: ExplainRequest) {
  if (notKept()) return // the answer would be lost with the tab
  stepBack() // one answer shows at a time
  // A saved question includes its quoted code, which must not choose how to answer it.
  const words = retry && text === retry.text ? text.replace(/\n\n(?:[^\n]+\n)?```\n[\s\S]*\n```$/, '') : text
  const investigate = !retry?.agent && choice === 'more' && routeMode(words) === 'investigate'
  const requestId = newId()
  const cost = costKey // of the review asked about, also once another is on screen
  const answerId = `answer-${requestId}` // its own id: answers and requests are different lists
  // The review agent still gets the request: with the answer (answeredLive, so the finding stays
  // the person's), or alone when no answer came.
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
  const sendingHeight = !walk && !investigate && sections.get(f.file)?.split && hub.sessionReady()
    ? document.getElementById(`card-${f.id}`)?.querySelector('.ask-more')?.closest<HTMLElement>('.card')?.offsetHeight
    : undefined
  live = { id: f.id, asked: review!, requestId, answerId, choice, text, ...(quote ? { quote } : {}), request, state: 'thinking', got: 0, ...(stepId ? { stepId } : {}), ...(investigate ? { investigate, progress: [] } : {}), ...(sendingHeight ? { sendingHeight } : {}) }
  render()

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
  const found = await Promise.all(read.map(async (p) => ({ ...p, file: await fileText(p.ref, p.path) })))
  const files: ExplainFile[] = found.flatMap(({ path, ref, focus, file }) => (file.text === undefined ? [] : fileWindows(file.text, focus).map((w) => ({ path, ref, ...w }))))
  // Cancelled, or replaced (also by another review in the tab), while the code was read: nothing was sent yet, so nothing starts.
  if (live?.requestId !== requestId) return void replaced.delete(requestId)
  if (live.cancelled) {
    live = { ...live, state: 'error', error: coded('live.cancelled') }
    record(live, false, live.error)
    return render()
  }
  if (discarded.has(requestId) || !review?.findings.some((x) => x.id === f.id)) {
    record(live)
    live = undefined
    return render()
  }
  // The finding's own code, on the first side that has the file, else GitHub's word that it sees the file on neither: a PR's file is
  // always on one. Unread, an answer about it would be a guess. (An attached session reads the workspace itself; a step's other file says on its card that it could not be read.)
  const sides = session ? [] : found.filter(({ path }) => path === f.file)
  const own = sides.find(({ file }) => !missingFile(file)) ?? sides.find(({ file }) => unseen(file))
  if (own?.file.error !== undefined) {
    live = { ...live, state: 'error', error: own.file.error }
    record(live, false, live.error)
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
  const answer = () => answerLive(asked, ask, cost)
  return navigator.locks ? navigator.locks.request(liveAnswerLock(requestId), answer) : answer()
}

async function answerLive(asked: Live, ask: ExplainAsk, cost: string) {
  const { id, requestId } = asked
  const r: AnswerOrigin & { answer?: string; steps: Step[]; error?: string } = await localQuestion('explain.ask', asked, ask, cost)
    .catch((e: Error) => ({ steps: [] as Step[], error: live?.cancelled && live.requestId === requestId ? coded('live.cancelled') : why(e) }))
  // What a lost event did not bring still lands, once.
  if (r.answer) addLive(requestId, { answer: r.answer, agentId: r.agentId, limitNotice: r.limitNotice })
  for (const step of r.steps) addLive(requestId, { step, agentId: r.agentId, limitNotice: r.limitNotice })
  await liveChain
  const finish = (redraw: () => void) => {
    if (!shows(asked.asked) || discarded.has(requestId)) return false
    const f = review!.findings.find((x) => x.id === id)
    const q = f?.explain?.requests.find((x) => x.id === requestId)
    if (!f?.explain || !q?.answeredLive || q.error === r.error) return false
    const { error: _, ...request } = q
    const requests = f.explain.requests.map((x) => x === q ? { ...request, ...(r.error ? { error: r.error } : {}) } : x)
    const next = { ...f, explain: { ...f.explain, requests } }
    setReview({ ...review!, findings: review!.findings.map((x) => x === f ? next : x) }, [], redraw)
    return true
  }
  // Pieces waiting for their review are queued first when it comes back.
  const saved = shows(asked.asked) && finish(live?.requestId === requestId ? () => {} : render)
  if (!shows(asked.asked)) intoReview(asked, () => {
    liveChain = liveChain.then(() => { finish(render) }).catch(reportError)
  })
  const flush = async () => {
    if (saved) await docApi.flush().catch(reportError)
    // Finished: the lock stays until this frame closes, as another window can read the file before Orca saves it.
    if (!r.error) await new Promise(() => {})
  }
  if (live?.requestId !== requestId) {
    replaced.delete(requestId)
    if (!r.answer && !r.steps.length) record(asked, false, r.error ?? coded('live.noAnswer'))
    render()
    return flush()
  }
  // An answer that came while its review was not on screen lands with it (addLive).
  if (!live.got && !r.answer && !r.steps.length) {
    live = { ...live, state: 'error', error: r.error ?? coded('live.noAnswer') }
    record(live, false, live.error)
    return render()
  }
  if (!openOrAnswered(live)) record(live)
  // Stopped after some steps: the row says how far it got and offers a retry; else it is simply done.
  live = r.error ? { ...live, state: 'partial', error: r.error } : undefined
  render()
  return flush()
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
  const started = await localQuestion('explain.investigate', asked, ask, cost)
    .catch((e: Error): { started: boolean; error?: string; gen?: string; result?: InvestigateResult } => ({ started: false, error: why(e) }))
  // Done, cancelled or its worker restarted: each resolves the one waiter, so the check ends once.
  const stop = started.started ? waits.watch(started.gen, () => investigations.get(requestId)?.({ evidence: [], ms: 0, error: coded('worker.restarted') })) : undefined
  const r = started.result ?? (started.started ? await done : { evidence: [], ms: 0, error: started.error ?? coded('live.notStarted') })
  stop?.()
  investigations.delete(requestId)
  intoReview(asked, () => {
    // Another question took its place on the card: its request is recorded already (askLive), a verdict still lands.
    const shown = live?.requestId === requestId
    const l = shown ? live! : asked
    if (!r.verdict) {
      const error = r.error ?? coded('live.noVerdict')
      if (shown) live = { ...l, state: 'error', error }
      record(l, false, error)
      return render()
    }
    if (!review!.findings.some((f) => f.id === l.id)) {
      if (shown) live = undefined
      record(l)
      return render()
    }
    const answer: Answer = { ...newAnswer(l), ...staleCitations(l), answer: r.answer, verdict: r.verdict, ...(r.agentId ? { agentId: r.agentId } : {}), ...(r.limitNotice ? { limitNotice: r.limitNotice } : {}), ...(r.evidence.length ? { evidence: r.evidence } : {}) }
    const request = { ...l.request, answeredLive: now() }
    if (shown) live = undefined // before setReview, which draws
    const next = {
      ...review!,
      findings: review!.findings.map((x) =>
        x.id === l.id ? { ...x, explain: { steps: x.explain?.steps ?? [], requests: [...(x.explain?.requests ?? []).filter((q) => q.id !== requestId), request], answers: [...answersOf(x), answer] } } : x
      )
    }
    setReview(next, newMarks(review!, next))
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
  runningQuestions.get(l.requestId)?.abort(new Error(coded('live.cancelled')))
  live = { ...l, cancelled: true } // askLive reads it once the code is read, before anything is sent
  void frameRequest('explain.cancel', { requestId: l.requestId }).catch(() => null)
  // A check ends here: its explain.done may never come (a restarted worker does not know it), and a later one finds no waiter.
  investigations.get(l.requestId)?.({ evidence: [], ms: 0, error: coded('live.cancelled') })
}
export function listenExplain() {
  onFrame('explain.done', ({ requestId, result }) => investigations.get(requestId)?.(result))
}

/** One streamed piece of the answer (its sentence or a step): code checked against the real files,
 *  saved into the answer's own track. It never moves the person: the card's Follow opens the walkthrough on that track.
 *  In arrival order. `from`: its question, for a piece that waited for its review (intoReview). */
export function addLive(requestId: string, piece: { answer?: string; step?: Step; agentId?: Answer['agentId']; limitNotice?: string }, from?: Live) {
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
        const found = await fileText(s.ref, s.path)
        if (!shows(to.asked)) return wait()
        if (checkKey(f, s) === key) checks.set(key, verifyStop(s, found))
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
    const shown = l === live
    const prose = piece.answer ? { answer: piece.answer, ...staleCitations(l) } : {}
    l.got++
    writtenHere.add(l.answerId)
    const update = (x: Finding): Finding => {
      const answers = answersOf(x)
      const cur = answers.find((a) => a.id === l.answerId) ?? newAnswer(l)
      const next = { ...cur, ...prose, ...(piece.agentId ? { agentId: piece.agentId } : {}), ...(piece.limitNotice ? { limitNotice: piece.limitNotice } : {}), steps: step ? [...cur.steps, step] : cur.steps }
      // The person got an answer: the finding stays theirs (the agent still sees the request).
      const mark = { answeredLive: now(), error: coded('live.stopped') }
      const requests = x.explain?.requests ?? []
      const saved = requests.find((q) => q.id === requestId)
      const nextRequests = saved?.answeredLive ? requests : saved
        ? requests.map((q) => q === saved ? { ...q, ...mark } : q)
        : [...requests, { ...l.request, ...mark }]
      return { ...x, explain: { steps: x.explain?.steps ?? [], requests: nextRequests, answers: answers.some((a) => a.id === l.answerId) ? answers.map((a) => (a.id === l.answerId ? next : a)) : [...answers, next] } }
    }
    const next = { ...review, findings: review.findings.map((x) => (x.id === f.id ? update(x) : x)) }
    setReview(next, newMarks(review, next))
  }).catch(reportError) // the pieces after this one still land
}

export function renderWalk() {
  const f = walkFinding()
  const stops = f ? walkStops(f, walk!.track, review!.files.find((x) => x.path === f.file)) : []
  if (!f || !stops.length) {
    endWalk()
    if (!walkEl.hidden) {
      const narration = walkEl.querySelector('.narration')
      if (narration) drawSlot(narration, null)
    }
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
  // A redraw makes new buttons: the one the keyboard is on keeps the focus (Space would step forward from the page).
  const buttons = () => [...walkEl.querySelectorAll<HTMLElement>('.narration button')]
  const nameOf = (b: HTMLElement) => JSON.stringify([
    b.closest<HTMLElement>('[data-question]')?.dataset.question,
    b.getAttribute('aria-keyshortcuts')?.split(' ')[0] ?? b.textContent
  ])
  const active = document.activeElement
  const held = active instanceof HTMLElement && active.matches(':focus-visible') &&
    (buttons().includes(active) || active.matches('.narration [data-question][tabindex="-1"]')) ? active : undefined
  // The code stays where it is: taken out of the page, even to be put back, it loses the focus and its scroll.
  let head = walkEl.querySelector<HTMLElement>('.narration')
  if (!head) walkEl.replaceChildren((head = h('header', { class: 'narration', role: 'group', tabindex: '-1' })), walkWait, walkMatches, walkPatch, walkHost)
  head.setAttribute('style', sevVar(f))
  head.setAttribute('aria-label', f.title)
  // All of the page before is read here: drawing takes it apart.
  const previousThread = head.querySelector<HTMLElement>('[data-walk-thread]')
  const previousScroll = previousThread?.scrollTop
  const threadBox = previousThread?.getBoundingClientRect()
  const threadTop = threadBox?.top ?? 0
  const heldName = held && nameOf(held)
  const heldRow = !!held?.matches('[data-question]')
  const heldQuestion = held?.closest<HTMLElement>('[data-question]')?.dataset.question
  const heldInThread = !!held?.closest('[data-walk-thread]')
  const heldInProgress = !!held?.closest('.question-progress')
  const heldBox = heldQuestion && heldInThread ? held?.getBoundingClientRect() : undefined
  const heldOffscreen = !!(heldBox && threadBox && (heldBox.bottom <= threadBox.top || heldBox.top >= threadBox.bottom))
  const heldId = heldQuestion && CSS.escape(heldQuestion)
  const wasAtBottom = !!previousThread && previousThread.scrollHeight - previousThread.clientHeight - previousScroll! < 1
  const reading = previousThread && previousScroll ? [...previousThread.querySelectorAll<HTMLElement>('[data-question]')]
    .find((row) => row.getBoundingClientRect().bottom > threadTop) : undefined
  const readingOffset = reading ? reading.getBoundingClientRect().top - threadTop : 0
  showNarration(head, f, stops, at, fileChip)
  const thread = head.querySelector<HTMLElement>('[data-walk-thread]')
  const threadScroll = thread?.dataset.walkThread === previousThread?.dataset.walkThread ? previousScroll : undefined
  const arrived = heldId && heldInProgress && thread?.querySelector(`[data-question="${heldId}"] .answer-text`)
  const atBottom = wasAtBottom && !arrived
  if (thread && threadScroll) {
    const row = reading && thread.querySelector(`[data-question="${CSS.escape(reading.dataset.question!)}"]`)
    thread.scrollTop = atBottom ? thread.scrollHeight
      : row ? row.getBoundingClientRect().top - thread.getBoundingClientRect().top - readingOffset : threadScroll
  }
  if (held) {
    const same = buttons().find((b) => nameOf(b) === heldName)
    const row = heldId ? head.querySelector<HTMLElement>(`[data-question="${heldId}"]`) ?? head.querySelector<HTMLElement>(`[data-retry-of="${heldId}"]`) : null
    // A newly arrived answer replaces Cancel. Focus its start without jumping to Follow.
    const focus = arrived || heldRow ? row : same ?? row?.querySelector<HTMLButtonElement>('button:not(:disabled)') ?? row
    focus?.focus({ preventScroll: heldOffscreen || (!!same && (!heldQuestion || heldInThread)) || focus === row })
  }
  void showStop(f, stop, at, stops.length)
}

function dropNote() {
  if (!walkZone) return
  const { id, zone } = walkZone
  walkEditor!.changeViewZones((acc) => acc.removeZone(id))
  dropSlot(zone.domNode.firstElementChild!)
  walkZone = undefined
}
function showCode(on: boolean) {
  walkHost.style.visibility = on ? '' : 'hidden'
  walkHost.inert = !on
  walkHost.style.opacity = on ? '' : '0' // Monaco's layers set their own visibility
  walkWait.hidden = on
  drawAnew(walkWait, on ? null : t('diff.loading'))
}
/** Fits the code to its room. If the step's line was in view, as much of its note as showed stays in view too. When both no
 *  longer fit, the line stays at the top and the end of the note is cut. */
export function layoutWalk() {
  // "Loading" stands in its room: laid out in what is left, the code would stop on its way to a step. showStop does it once the file is read.
  if (!walkWait.hidden) return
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
export function pickMatch(stop: Stop, pick: string) {
  const answer = walk?.answer
  if (!answer) return
  const { finding } = answer
  picks.set(pickKey(finding.id, stop, answer.review), pick)
  const steps = withPicks(finding.id, finding.explain!.steps, answer.review)
  walk = { ...walk!, answer: { ...answer, finding: { ...finding, explain: { ...finding.explain!, steps } } } }
  render()
}
export const stepOf = (f: Finding, stop: Stop) => JSON.stringify([f.id, stop.key])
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
    drawAnew(walkPatch, patch || null)
    walkPatch.hidden = !patch
  }
  if (!alreadyShown) dropSelection()
  // Moving within the already displayed source keeps both the Monaco view and the cursor on screen.
  const ft: FileText = walkFailed ?? (onScreen === undefined ? await (pinned ? readCitation(stop, pinned) : fileText(stop.ref, stop.path)) : { text: onScreen, ...walkResolved })
  if (token !== walkToken) return
  if (ft.error !== undefined) {
    walkFailed = { ...ft, key: shown, error: ft.error }
    showMatches(walkMatches, ft, f, stop)
    const why = codeOf(ft.error)
    showUnreadable(walkWait, stop, ft.error, {
      // The commit does not change, so reading it again finds no other file.
      retry: why === 'cited.none' || why === 'cited.truncated' ? undefined : () => { walkFailed = undefined; render() },
      missingIn: missingFile(ft) ? pinned ?? review : undefined
    })
    return
  }
  walkPatch.hidden = true
  drawAnew(walkPatch, null)
  walkShown = step
  walkSource = source
  const { text: _, ...resolved } = ft
  walkResolved = resolved
  showMatches(walkMatches, ft, f, stop)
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
    dropNote()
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
  const drawNote = (box: Element) => showNote(box, f, stop, { at, total, ref, check: c })
  const place = JSON.stringify([f.id, walk?.track, stop.key, uri.toString()])
  // Keep the zone the viewport is rendering. Step and answer updates replace its contents in place.
  if (trail) {
    dropNote()
  } else if (walkZone) {
    const { id, zone } = walkZone
    drawNote(zone.domNode.firstElementChild!)
    if (zone.afterLineNumber !== to) {
      zone.afterLineNumber = to
      ed.changeViewZones((acc) => acc.layoutZone(id))
    }
  } else {
    const inner = h('div', { class: 'zone-inner' })
    drawNote(inner)
    ed.changeViewZones((acc) => measureZones(acc, [walkZone = addZone(ed, acc, to, inner, 96)]))
  }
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

export function scrollToCurrent(behavior?: ScrollBehavior, card = false, far = false) {
  const f = current()
  const s = f && sections.get(f.file)
  if (!f || !s) return
  far ||= behavior !== 'auto' && undrawnBefore(f.file)
  drawAround(f.file)
  const scrollFrom = (target: number, cardHeight = 0) => scrollDiffTo(s, target, behavior ?? scrollBehavior(), card || s.host.hidden ? cardHeight : undefined)
  if (!s.editor || s.host.hidden) {
    const boxAt = () => s.loose.querySelector(`#card-${CSS.escape(f.id)}`)?.getBoundingClientRect()
    const box = boxAt()
    if (box) {
      if (far && !card && glideFar(() => {
        const at = boxAt()
        if (at) return scrollFor(s, at.top, at.height)
      })) return
      const { top, height } = box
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
  const destination = () => scrollFor(s, s.track.getBoundingClientRect().top + ed.getTopForLineNumber(zoneAnchors(s.sides, [f])[0].afterLine))
  if (far && !card && glideFar(() => s.diffed && !s.stale && s.editor?.getModifiedEditor() === ed && !s.host.hidden ? destination() : undefined, () => {
    const line = modelLine(s.sides, f.endLine ?? f.line)
    if (line) markLine(ed, line)
  }, undefined, destination)) return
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
      // The scroll position rounds to a pixel, but a card's bottom can fall between pixels.
      scrollFrom(top, height + 1)
    }
  }
}

// ---- 예상 비용: what this review's model calls cost, per person, kept in orca.storage by review ----
/** The ledger of the review on screen: each model call is asked with it. */
export let costKey = ''
export let ledger: Ledger = emptyLedger()
export let costOpen = false
export let costTick = 0
export const toggleCost = () => ((costOpen = !costOpen), drawBar())
/** The worker adds each call to the ledger in storage; this editor shows what is there. */
export async function loadCost(r: Review, wait?: AbortSignal) {
  const key = (costKey = ledgerKey(r))
  const read = asLedger(await stored(key, wait).catch(() => null))
  if (key === costKey) ledger = read // else another review took the tab
}

export function wireIndicators() {
  orca.storage.onDidChange(({ key }) => {
    if (key !== costKey) return
    void stored(key).then((v) => {
      if (key !== costKey) return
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
/** The header's 검사 (header.tsx): in one line, and in its popover by who ran them. */
export function checksPill(r: Review) {
  const own = agentItems(r.checks)
  const earlier = r.checks?.earlier ? r.checks.items : []
  const s = checkSummary([...own, ...ghItems(r)])
  if (s.state === 'none' && !earlier.length) return
  const time = r.checks ? new Date(r.checks.at).toLocaleTimeString(locale()) : ''
  return {
    state: s.state, open: checksOpen, toggle: () => ((checksOpen = !checksOpen), render()),
    label: s.state === 'none' ? t('checks.earlier') : s.state === 'fail' ? t('checks.fail', { n: s.failed }) : s.state === 'pending' ? t('checks.pending') : s.state === 'skipped' ? t('checks.skipped') : t('checks.pass'),
    groups: [{ title: t('checks.agent', { time }), items: own }, { title: t('checks.agentEarlier', { time }), items: earlier }, { title: t('checks.github', { head: gh?.head ?? '' }), items: ghItems(r) }].filter((x) => x.items.length),
    noGh: gh?.reason === 'noGh'
  }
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
const saveSeen = () => void (seen && seenKey && seenAt !== undefined && store(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e)))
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
  let failed = false
  const read = async (key: string) => ((v) => (isSeen(v) ? v : undefined))(await stored(key).catch((e: unknown) => (console.warn('seen not read', e), failed = true, null)))
  // A new round starts from what the person last saw of the earlier one, so the bar shows what changed between rounds.
  const rounds = [id, ...(r.previous ? [r.previous] : [])]
  let got: Seen | undefined
  if (ws !== undefined) for (const x of rounds) got ??= await read(at(x))
  // One kept without its workspace (a tab with no file yet, an older version) comes after both: it may be of another checkout, so
  // only its findings count.
  if (ws) for (const x of rounds) got ??= await read(`seen:${x}`).then((old) => old && { at: old.at, findings: old.findings, hunks: [] })
  if (g !== gen || !seenHere()) return
  seen = got
  if (failed) return void (seenKey = '') // what was not read is never saved over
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
/** Checks that failed, perhaps only because the file could not be read then: made again. */
export function dropFailedChecks() {
  for (const [k, c] of checks) if (c !== 'pending' && !c.ok) (lastFailed.set(k, c), checks.delete(k))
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
export function deltaLine() {
  if (seenKey && !seenHere()) return void refreshChanges()
  const d = delta()
  const selections = review?.selectionExplanations?.filter((entry) => entry.unread) ?? []
  const answers = selections.length + d.answered.length
  if (isEmpty(d) && !outsideOpen && !answers) return
  return {
    fixed: d.fixed.length, answers, outside: d.outside.length ? d.lines : undefined, open: outsideOpen,
    left: review ? deltaItems(d, orderFindings(review).map((f) => f.id)).length : 0,
    openAnswer() {
      if (selections[0]) return openSelectionAnswer(selections[0])
      const f = review?.findings.find((item) => item.id === d.answered[0])
      if (!f) return
      const answered = (f.explain?.requests ?? []).filter((q) => q.answeredAt)
      const request = answered.filter((q) => unreadReply(f.id, q)).at(-1) ?? answered.at(-1)
      leaveWalk()
      focusFinding(f.id)
      if (request) cursor?.question(f.id, request.id, questionTarget(f, request), true)
    },
    clear() {
      outsideOpen = undefined
      if (review) void renewSeen(review).then(render)
    }
  }
}
/** An accepted finding whose fix, made for the decision as it is now, the person has not judged yet. */
export const fixPending = (f: Finding) => !!f.fix && f.decision?.state === 'accepted' && !!f.decision.submitted && fixAnswers(f.fix, f.decision) && !f.fix.verdict
export function fixVerdict(id: string, verdict: 'ok' | 'reopened') {
  if (!act({ type: 'fixVerdict', id, verdict, at: now() })) return
  toast(t(verdict === 'ok' ? 'fix.okToast' : 'fix.reopenToast'))
  if (delta().fixed.includes(id)) lookAt({ kind: 'finding', id })
  const next = review && deltaItems(delta(), orderFindings(review).map((f) => f.id)).find((x) => x.kind === 'finding')
  next ? focusFinding(next.id) : render()
}
