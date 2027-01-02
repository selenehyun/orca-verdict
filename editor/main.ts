// The review editor's entry: session state, actions, render() and the Orca wiring. editor/diff.ts, cards.ts
// and walk.ts import what they read from here and assign through its setters (setMode, setDraft, setCurrentLine).
import { pictureOf, type ScreenChoice, type ScreensState, syncScreens } from './screens'
import { type Came, type CodeRef, countsOf, type Decision, DISMISS_REASONS, fileStatus, type Finding, isOneSided, MAX_REVIEW_BYTES, parseReview, selectionMarkKey, readHead, type ParseResult, type Review, type ReviewFile, type SelectionExplanation, serializeReview, textTag, inferLevel, isPrForm, levelOf, welcomeWorkspace, isCommitTab } from '../src/format'
import { type CitationPlace, verifyPlace, walkStops } from '../src/explain'
import { type Action, needsDecision, newMarks, orderFindings, progress, reasonLabel, reduce, sameDecision, type Undo } from '../src/decisions'
import { asMode, asScroll, type DiffMode, isSplit as splitIn, modelLine, type Place, placeLine, type Scroll, stillness, toggleAll, toggleFile, type ViewState } from '../src/diff-model'
import type { Candidate } from '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { behaviorAnchor, BEHAVIOR_SETTING, FORMS, isCheckSource, MARKS, type PrCheck, type CursorApi, mountCursor, newCodeSection } from './cursor/index'
import { type Quote, selectionHead, withQuote } from '../src/cursor/interact'
import type { CodeView } from './cursor/anchors'
import type { AnchorRef } from '../src/cursor/cue'
import { invite } from './invite'
import { mountReviewOrder } from './order'
import type { FeatureGuide } from '../src/guide'
import { mountGuide, movedGuideRect, type GuideChoice, type GuideTarget } from './guide'
import { drawDecisionMotion, inviteRoom, mountPanel, moveDecision, moveRows } from './panel/panel'
import { announce, announceDrawn, awayDue, behaviorId, type BehaviorPlace, closeCodeQuestion, closeOpenForm, focusAnchor, focusSoon, keepOn, mountGithub, tickCommentTimes, refreshWelcomeKeys } from './github'
import { mountSkills } from './skills'
import { openKeys } from './keys'
import { openCursorSettings } from './cursor-settings'
import { MODES, openEditorSettings } from './editor-settings'
import type { DefaultFileView, FileView } from './file-views'
import { createElement as jsx } from '../vendor/react/react.js'
import { ReviewLoadError } from './launcher'
import { drawWindow, dropWindow, windowDialog } from './window'
import { onFrame, onFull, PIECE, bindSettles, frameRequest, ofTab, openWait, paced, pendingActions, sent, tab, tabIdentity, tabView, unreadNotice, waits, whole, why, within, store, stored } from './pending'
import { lookAgain } from './make-screens'
import { endsIn, labelId as moveLabelId, showMoves } from './moved'
import { css, featureGuideCss, reviewOrderCss } from './style'
import { type Action as KeyAction, actionOf, coded, codeOf, isKeySetting, type Key, locale, mac, setKeys, setLocale, t, text as textOf } from '../src/i18n'
import { acceptDiskUpdate, adoptKept, diskTags, draftSlot, readDrafts, giveBack, held, merged as mergedWith, mergedHere, mergesFor, recallSubmission, revertToDisk, sameAsShown, start, submitting, withSubmission } from './sync'
import { fillHunks, mergeReview, nameOf, type Named, sameFinding, sameReview, spotOf, type Tags } from '../src/merge'
import { dropObsoleteEntries } from './conversation'
import { anchorLine, diffKey, type DiffSide, diffSource, fitted, jsonSize, oldAnchor } from '../src/gh-model'
import { ledgerKey } from '../src/cost'
import { NOTED_MS } from '../src/storage'
import { type ReviewOrder, latestAgentAnswer } from '../src/panel-model'
import { clearBehaviorRows, colourTo, lineHeight, refreshBehaviorWidgets, updateBehaviorPositions, applyTheme, backToBox, colour, DIFF_PAD, DIFF_ZONE_WAIT, fileFolded, filesShown, fitHeight, focusUnseen, h, inView, layOut, newId, now, offPlace, outOfView, refitCards, renderDiff, scrollDiffTo, scrollFor, scrollIntoDiffView, scrollToZone, showFirst, showOpened, type Section, sections, selHere, snippet, snipsShown, sweepSnips, syncScroll, wireDiff, zoneIsDrawn } from './diff'
import { type FormKind, KINDS } from '../src/form-spans'
import { foldAgain, hiddenLines, hiddenMoves, openForm, shownFile, standIns } from './forms'
import { addLive, askLive, cachedFileText, fixPending, focusCurrent, costKey, keepRemovedAgentQuestions, hasStop, layoutWalk, leaveReview, leaveWalk, delta, pendingAgentRequests, questionOf, dropFailedChecks, gh, listenExplain, live, type Live, loadCost, loadSeen, lookAt, refreshChanges, refreshChecks, renderWalk, requestMore, scrollToCurrent, sendMore, setLive, stopKey, stopNow, trailFile, waitingHere, walk, openAnswerWalk, readCitation, walkAtShownStop, walkFinding, walkEditor, walkHost, walkStop, wireIndicators } from './walk'
import { drawAround, drawRest, drawSeen, redrawFile, scrollForOpened, undrawn, undrawnBefore, unmade } from './diff'
import { gapsOf } from '../src/gaps'
import { ofEdge, showGaps } from './gaps'
import { fileViews, previewReview, showFileCode } from './preview'
import { modKey } from '../src/cursor/geometry'
import { commitTab, drawTab, wireCommitTab } from './commit-tab'
import { followHistory, type LeftHistory, reopenHistory, wireHistory } from './line-history'
import { hideNote } from './line-note'
import { definitionGuideRect, definitionGuideSpot, requestDefinitionGuide, hideTypeHover, jumpToMoved, seedSharedEnabled, wireSymbols } from './symbols'
import { appearDialog, endAside, endCardMotion, endFold, pressFold, slideAside, slideFold, takePress } from './appear'
import { wireTips } from './tip'
import { orcaCss } from '../vendor/orca-ui/orca-ui.js'
import { clearBar, clearWorkspaceToasts, dismissToast, showBar, showWorkspaceToast, toast, workspaceToastSlot } from './bar'
import { drawLayers, drawSlot } from './review-root'
import { mountReviewSlots, Own } from './ui'
import { clearHeader, showHeader } from './header'
import { drawAway, type LostText, showHint } from './hint'
import { againBusy, bindKeys, carryCardHeights, lastHandoff, listenHandoff, openFinish, offersAgain, updateQuestionFeedback } from './cards'
import { questionAnswer } from './finding-card'
import { finishDialog } from './finish'


const style = document.createElement('style')
style.textContent = css + reviewOrderCss + featureGuideCss + orcaCss
document.head.append(style)
// Monaco's stylesheet and Verdict's icon overrides, from the plugin folder (no network).
const monacoCss = document.createElement('link')
monacoCss.rel = 'stylesheet'
monacoCss.href = new URL('../vendor/monaco/monaco.css', import.meta.url).href
const cssLoaded = new Promise((done) => ((monacoCss.onload = done), (monacoCss.onerror = done)))
document.head.append(monacoCss)
// Diff computation runs in Monaco's editor worker, loaded from the plugin folder. The first one starts now, not at the
// first editor, so it is up when that editor asks for its diff.
const newWorker = (name = 'editorWorkerService') => new Worker(new URL('../vendor/monaco/editor.worker.js', import.meta.url), { type: 'module', name })
let firstWorker: Worker | undefined = newWorker()
;(self as unknown as { MonacoEnvironment: object }).MonacoEnvironment = {
  getWorker: (_id: string, label: string) => {
    const worker = firstWorker ?? newWorker(label)
    firstWorker = undefined
    return worker
  }
}
// Monaco focuses its input element (Chromium: the EditContext div) on mousedown; that element sits at the
// last caret, often outside the sticky editor's visible part, so the focus scrolled the page under the
// pointer and the click or drag selected nothing. Measured with real input (CDP): .diff jumped 489 px.
const focusEl = HTMLElement.prototype.focus
HTMLElement.prototype.focus = function (this: HTMLElement, o?: FocusOptions) {
  return focusEl.call(this, this.closest('.monaco-editor') ? { ...o, preventScroll: true } : o)
}

// ---- per-person view state, kept in orca.storage (never in the shared document) ----
// Per review: per-file layout overrides, list collapsed, last focus, opened files, the list tab and where the
// diff and list were scrolled. Across reviews: the diff layout (DIFF_MODE_KEY); the defaultDiffMode setting
// only seeds it until the person picks one.
type Prefs = { overrides: Record<string, DiffMode>; history?: LeftHistory; listCollapsed: boolean; lastFocused?: string; /** No card was open when the tab was left: none opens by itself. */ closed?: boolean; /** The waiting fixes that were shown (fixKey): a return goes to each once. With the file open for it, whatever `folds` says, until it is judged; '' once the person folds that. */ fixShown?: Record<string, string>; opened: string[]; folds?: Record<string, string>; orderSeen?: string[]; readingOrder?: { head: string; order: ReviewOrder }; orderExpanded?: Record<string, boolean>; orderMap?: { open: boolean; scroll: number }; /** The boxes of before and after pictures, by file (screens.tsx). */ screens?: Record<string, ScreensState>; screenHighlight?: Partial<Record<'base' | 'head', boolean>>; /** Which pictures show: the changed ones unless `all`. */ screenChoice?: ScreenChoice; tab?: 'findings' | 'files'; /** The conversation shows in the list, over that tab: what is open in the diff goes by that one. */ conversation?: true; scroll?: Scroll }
const FILES_VIEW_KEY = 'filesView'
const DIFF_MODE_KEY = 'diffMode'
const DEFAULT_FILE_VIEW_KEY = 'defaultFileView'
const LAST_FILE_VIEW_KEY = 'lastFileView'
export function rememberFileView(view: FileView) {
  fileViews.last = view
  void store(LAST_FILE_VIEW_KEY, view).catch((e: unknown) => console.warn('last file view not saved', e))
}
function setDefaultFileView(view: DefaultFileView) {
  fileViews.setDefault(view)
  showCurrentFileCode()
  void store(DEFAULT_FILE_VIEW_KEY, view).catch((e: unknown) => console.warn('default file view not saved', e))
  render()
}
const MARKS_KEY = 'selectionExplanationMarks'
export let explanationMarks: typeof MARKS[number] = 'dot'
function setMarks(next: typeof MARKS[number]) {
  explanationMarks = next
  void store(MARKS_KEY, explanationMarks).catch((e: unknown) => console.warn('explanation marks mode not saved', e))
  render()
}
const FOCUS_KEY = 'focusMode'
export let focusMode = false // F: dim what is not under review and fold quiet context
const FORMS_KEY = 'foldForms'
/** Changed lines that differ only in form show as one row (forms.tsx). */
export let foldForms: (typeof FORMS)[number] = 'lines'
/** They show as unchanged lines instead, whatever `foldForms` says. A key of its own: a version without it goes on by that one. */
const HIDE_FORMS_KEY = 'hideForms'
export let hideForms = false
/** Moved code as it is, folded to its title, or left out (forms.tsx). */
const MOVES_KEY = 'foldMoves'
export let foldMoves: (typeof MODES)[number] = 'off'
/** The kinds that stay a normal change, folded or hidden with none of the others. */
const FORM_KINDS_KEY = 'formKindsOff'
export let formKindsOff: ReadonlySet<FormKind> = new Set()
/** The ones changed here, which alone are saved over what is kept. */
const kindsChosen = new Map<FormKind, boolean>()
let kindsSaving = Promise.resolve()
const NOTES_KEY = 'lineNotes'
/** Who last changed the line the caret is on shows at its end (line-note.tsx). */
export let lineNotes = true
let prefsKey = ''
export let prefs: Prefs = { overrides: {}, listCollapsed: false, opened: [] }
let diffMode: DiffMode = 'unified'
let filesTree = false
/** By the review's id (a new round is another review; a changed file list is not), as its cost and seen state are. */
const viewKey = (r: Review) => `view:${ledgerKey(r).slice('cost:'.length)}`
// Orca allows a plugin 600 frame messages per 10 s across all its editors: J/K held down would spend them here.
// Short, because Orca drops this frame the moment another file tab is shown: a scroll must be in by then.
let prefsTimer = 0
/** Paths as tags (loadPrefs), as in `folds`: of 1,000 files with long paths one list alone fills a frame message, and Orca refuses all of it.
 *  Still too much: without what is made again, the reading order (the worker keeps the agent's) and the files it holds in place. */
function storedPrefs() {
  const folds = Object.entries(prefs.folds ?? {})
  const recent = folds.length > FOLDS_MAX ? [...folds.filter(([, v]) => v[1] === ':'), ...folds.filter(([, v]) => v[1] !== ':')].slice(-FOLDS_MAX) : folds
  const kept = { ...prefs, ...(prefs.folds && { folds: Object.fromEntries(recent) }), opened: prefs.opened.map(textTag), ...(prefs.orderSeen ? { orderSeen: prefs.orderSeen.map(textTag) } : {}) }
  for (const key of ['readingOrder', 'orderSeen'] as const) if (jsonSize(kept).bytes > PIECE) delete kept[key]
  return kept
}
const writePrefs = () => {
  clearTimeout(prefsTimer)
  prefsTimer = 0
  if (!prefsKey) return // this review's own is still being read, or could not be
  void store(prefsKey, storedPrefs()).catch((e: unknown) => console.warn('view state not saved', e))
}
let handed = ''
/** The place goes to Orca at once, as the frame can go before it is stored. Without the files' heights: those of 1,000 files can pass Orca's limit. */
const handPlace = () => {
  const tab = tabView()
  if (!prefsKey || !tab?.setViewState) return
  const view = { tab: tabIdentity().tab, review: prefsKey, scroll: prefs.scroll && { ...prefs.scroll, tall: undefined } }
  const text = JSON.stringify(view)
  if (text === handed) return
  handed = text
  try {
    tab.setViewState(view)
  } catch (e) {
    console.warn('place not kept for this tab', e)
    tab.setViewState(view.tab ? { tab: view.tab } : null) // the stored place counts, not the last one Orca took
  }
}
/** The history box a commit's tab was opened from: it is open again when the review comes back. None: it closed. */
export function keepHistory(left?: LeftHistory) {
  if (!left && !prefs.history) return
  delete prefs.history
  if (!left) return savePrefs()
  prefs.history = left
  takePlace(Date.now()) // the review is left now, however long ago it was scrolled
  handPlace() // Orca's own view goes before the stored place
  writePrefs()
}
const savePrefs = () => {
  handPlace()
  clearTimeout(prefsTimer)
  prefsTimer = window.setTimeout(flushPrefs, 300)
}
/** What is read may have moved without a scroll, as when a file opens above it: its place is taken again. Not before the draw: nothing is there yet. */
const flushPrefs = () => {
  if (drawn && prefs.scroll && !diffEl.hidden) takePlace(prefs.scroll.at)
  handPlace()
  writePrefs()
}
// Best effort: a frame being torn down may not get the write out, hence the short wait above too.
function saveOnHide() {
  if (finishFarTravel?.() || prefsTimer) flushPrefs()
}
addEventListener('pagehide', saveOnHide)
export let visibilityChanged = 0
document.addEventListener('visibilitychange', () => {
  visibilityChanged = performance.now()
  if (document.hidden) saveOnHide(), released() // the release may go to another tab
  else sayUnread()
})
let viewUnread = false
const sayUnread = unreadNotice(() => !document.hidden && innerWidth > 0,
  () => ({ view: drawn && viewUnread, cursor: drawn && !!cursor?.levelUnread() }),
  (text) => toast(() => t(text), undefined, { sticky: true }))
async function loadPrefs(r: Review, still: () => boolean, wait: AbortSignal) {
  const get = (key: string) => stored(key, wait).catch(() => null)
  const [view, focus, layout, marks, forms, notes, hide, kindsOff, moves, fileView, lastFileView, filesView] = (await Promise.all([keptView(r, wait), get(FOCUS_KEY), get(DIFF_MODE_KEY), get(MARKS_KEY), get(FORMS_KEY), get(NOTES_KEY), get(HIDE_FORMS_KEY), get(FORM_KINDS_KEY), get(MOVES_KEY), get(DEFAULT_FILE_VIEW_KEY), get(LAST_FILE_VIEW_KEY), get(FILES_VIEW_KEY)])) as [Awaited<ReturnType<typeof keptView>>, ...unknown[]]
  const split = asMode(layout) ?? asMode(await within(wait, () => orca.settings.get('defaultDiffMode')).catch(() => null)) ?? 'unified'
  if (!still()) return
  prefsKey = view ? viewKey(r) : '' // what was not read is never saved over
  viewUnread = !view
  setPrefs(viewOf(r, view?.saved))
  focusMode = focus === true
  foldForms = FORMS.find((x) => x === forms) ?? 'lines'
  hideForms = hide === true
  foldMoves = MODES.find((x) => x === moves) ?? 'off'
  formKindsOff = new Set(KINDS.filter((x) => Array.isArray(kindsOff) && kindsOff.includes(x)))
  lineNotes = notes !== false
  diffMode = split
  filesTree = filesView === 'tree'
  fileViews.restore(fileView, lastFileView)
  explanationMarks = MARKS.find((m) => m === marks) ?? 'dot'
}
/** What is kept of a review's view (`saved`), or undefined when it could not be read. */
async function keptView(r: Review, wait: AbortSignal): Promise<{ saved: unknown } | undefined> {
  try {
    await within(wait, () => naming)
    return { saved: (await stored(viewKey(r), wait)) ?? (r.id ? await stored(`view-migrated:${r.id}`, wait) : null) }
  } catch (e) {
    console.warn('view state not read: what is folded and where it is read is not kept until the tab opens again', e)
  }
}
function setPrefs(next: Prefs) {
  prefs = next
  tabPicked = next.tab === 'files' || next.tab === 'findings' ? next.tab : undefined
}
function viewOf(r: Review, saved: unknown): Prefs {
  const key = viewKey(r)
  const { split: _v2, scroll: kept, orderMap, ...rest } = (saved && typeof saved === 'object' ? saved : {}) as Partial<Prefs> & { split?: unknown }
  const last = asScroll(kept)
  // This pane's own place, also when the stored one is newer: that is another pane's, as this one hands over each change before it stores it.
  const own = tabView()?.getViewState?.() as { review?: unknown; scroll?: unknown } | null | undefined
  const place = own?.review === key ? asScroll(own.scroll) : last
  const scroll = place && { ...place, ...(last?.tall ? { tall: last.tall } : {}) }
  // Whole paths in a value from before they were tags.
  const paths = (list: unknown) => { const kept = new Set(Array.isArray(list) ? list : []); return r.files.map((f) => f.path).filter((path) => kept.has(textTag(path)) || kept.has(path)) }
  // Never `scroll: undefined`: Orca refuses a stored value that holds an undefined key, and the prefs would never save.
  return {
    overrides: {}, listCollapsed: false, ...rest, opened: paths(rest.opened), ...(rest.orderSeen ? { orderSeen: paths(rest.orderSeen) } : {}), ...(scroll ? { scroll } : {}),
    ...(typeof orderMap?.open === 'boolean' && Number.isFinite(orderMap.scroll) && orderMap.scroll >= 0 ? { orderMap } : {})
  }
}
export const viewState = (): ViewState => ({ mode: diffMode, overrides: prefs.overrides })
export function setView(next: ViewState) {
  if (next.mode !== diffMode) void store(DIFF_MODE_KEY, next.mode).catch((e: unknown) => console.warn('diff layout not saved', e))
  diffMode = next.mode
  prefs.overrides = next.overrides
  savePrefs()
  holdDiff()
  render()
}
/** `say`: by its key, with the menu that shows it closed. */
export function toggleLayout(say = false) {
  const next = toggleAll(viewState())
  if (say) toast(`${t('aria.changes')}: ${t(`diff.${next.mode}`)}`) // a walkthrough or one-sided files look the same in both
  setView(next)
}

// ---- session state ----
type Mode =
  | { kind: 'none' }
  | { kind: 'dismiss'; ids: string[]; reason: number; review?: string; /** The targets' decisions when it opened. */ seen?: (Decision | undefined)[] }
  /** `review`: the one a box was written in (reviewKey; openMode fills it in): another review can have the same finding ids. */
  | { kind: 'comment'; id: string; review?: string }
  | { kind: 'more'; id: string; review?: string; stepId?: string; /** Which step (stopKey): a step without an id of its own takes the next one's when one before it goes. */ stop?: string; quote?: Quote }
  | { kind: 'finish' }
export let review: Review | undefined
/** Its view state is read (open); until then nothing draws it. */
export let drawn = false
export let currentId: string | undefined
export let currentLine: { file: string; line: number } | undefined
export let selected = new Set<string>()
let undoStack: Undo[] = []
const undoToasts = new WeakMap<Undo, number>()
export let mode: Mode = { kind: 'none' }
export let draft = ''
export let expanded = new Set<string>()
export let openTexts = new Set<string>() // cards whose long text the person expanded
/** A function where the words name a key: it can change while they show. */
export let message: string | (() => string) = ''
/** It goes by itself after a moment; the others stay until the next one. */
export let briefMessage = false
/** Whether the last bind that settled gave this tab its file. */
export let bound = false
/** Why it did not (a remote workspace, a file moved or gone, several files that hold it, a write it has not shown yet, no
 *  answer), with what to do, shown above the list until a bind succeeds. Coded text (src/i18n.ts). */
export let refusal = ''
/** The files that may all be this tab's, for the person to pick one (review.bind `choose`), until a bind succeeds. */
export let choices: Candidate[] = []
/** The one just picked, for the next bind. */
let chosen: string | undefined
let messageTimer = 0
export let settleUntil = 0
export let typography: monaco.editor.IEditorOptions = { fontSize: 13, wordWrap: 'off' }
let checksSeenAt: string | undefined
/** The workspace that holds this editor's file (review.bind). Never the focus at request time: the person may have moved it
 *  to a bot chat or another worktree since. Kept until another bind succeeds. */
let home: string | undefined
/** The worker generation that bound this tab: another one starting has no binding for it. */
let boundGen: string | undefined
/** The file the tab was last bound to, kept until a bind succeeds: a rebind binds that file or none (never a search). */
export let boundFile: string | undefined
/** What of the bound file came with the branch, for the hint line. The numbers stay until the next ones are there. */
export let came: Came | undefined
let cameAsks = 0
function askCame() {
  const ask = ++cameAsks
  if (bound) void frameRequest('review.came', {}).then((x) => {
    if (ask !== cameAsks) return
    const had = came
    came = x?.came
    if (had || came) render()
  }, (e: unknown) => console.warn('what came with the branch is not known', e))
}
export const keptFile = () => bound && boundFile && home ? JSON.stringify([home, boundFile]) : undefined
/** The bind in flight: every caller waits for this one; a rebind asked meanwhile runs once after it. */
export let binding: Promise<void> | undefined
let bindingDisk: Promise<boolean> | undefined
let rebindAfter = false
/** Bound again (the worker lost the binding, or answered that the file is lost): to that same file, so it never lands on another copy. */
export const rebind = () => (review ? bindHome(review, true) : Promise.resolve())
export const bindTo = (file: string) => ((chosen = file), void rebind())
/** The review's workspace for a worker request. Orca rejects an input with an undefined field
 *  ("input: Invalid input"), so with neither a bound workspace nor `repo.workspacePath` it sends none. */
export const inWorkspace = (r: Review | undefined) => {
  const at = home ?? r?.repo?.workspacePath
  return at ? { workspacePath: at } : {}
}
/** The workspace the tab's file is known to be in: bound there once. Until then `repo.workspacePath` is only the file's word. */
export const boundIn = (r: Review) => home ?? (bound ? r.repo?.workspacePath : undefined)
// For the editor's other modules, which cannot assign these.
export function setMode(next: Mode) {
  const before = mode
  mode = next
  if (next !== before && next.kind === before.kind) {
    carryBoxState(before, next)
    recoveredScope.delete(next)
    keepBox(next, draft)
  }
}
export function setDraft(next: string) {
  if (leftBox) {
    leftBox.draft = next
    recoveredScope.delete(leftBox.mode)
    keepBox(leftBox.mode, next)
    return
  }
  draft = next
  recoveredScope.delete(mode)
  keepBox(mode, next)
  cameBack = false // the person typed in it
}
/** The file the list and the reading order stand on. A jump to a definition leaves them where they were. */
export const listFile = () => (walk?.answer?.trail ? walk.answer.trail.listed : walk ? walkStop?.path : currentLine?.file)
export function setCurrentLine(next: { file: string; line: number }) {
  const fileChanged = currentLine?.file !== next.file
  currentLine = next
  if (fileChanged) queueMicrotask(() => {
    if (!review || !drawn || walk || currentLine?.file !== next.file) return
    readingOrder.redraw()
    if (listTab() === 'files') panel.render(review, lastHandoff(review))
    drawBar()
    cursor?.refresh()
  })
}
/** The last action's result in the bar, for 2 s (errors stay until the next one). */
export function flash(text: string | (() => string), ms = 0, draw = true) {
  message = text
  briefMessage = ms > 0
  announce(typeof text === 'string' ? text : text())
  clearTimeout(messageTimer)
  if (ms) messageTimer = window.setTimeout(() => ((message = ''), render()), ms)
  if (draw) render()
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
/** When and where the last smooth jump started. */
let jumpedAt = -Infinity
let jumpedFrom = 0
export const scrollBehavior = (): ScrollBehavior => {
  leaveReadingPlace()
  cancelFarTravel()
  if (reduceMotion.matches) return 'auto'
  jumpedAt = performance.now()
  jumpedFrom = diffEl.scrollTop
  return 'smooth'
}
/** Ends the travel that is under way. */
let travelling: (() => void) | undefined
let reviewMoved: (() => void) | undefined
let pendingMoved: { path: string; side: 'old' | 'new'; line: number; label: string; expires: number; origin: MovedTravel['origin'] } | undefined
let finishFarTravel: (() => boolean) | undefined
let resumeFarTravel: (() => void) | undefined
export const farTravelActive = () => !!finishFarTravel
export const cancelFarTravel = () => { if (farTravelActive()) travelling?.() }
export const jumping = () => !!travelling || performance.now() - jumpedAt < 1600
const TRAVEL_MS = 420
export type MovedTravel = {
  label: string
  pressed: number
  origin: { diffTop: number; label: string }
  picture?(): {
    screenTop: number
    cover(): void
    prepare(section: Section): ((part: number) => void) | undefined
    cleanup(): void
  } | undefined
  done(): void
}
/** Takes the page to `place` so that a person sees which way it goes: from afar only the last part of the way is travelled. It starts once the
 *  place holds still, as a file just opened has not its heights yet. Input takes over at once, except that a key that does not scroll
 *  the diff finishes a far jump. `arriving`: the page is near, or there with reduced motion. */
export function glideTo(place: () => number | undefined, arriving: () => void, done?: () => void, far = false) {
  leaveReadingPlace()
  travelling?.()
  if (!far || restore) endRestore()
  const taken = new AbortController()
  const end = () => {
    taken.abort()
    travelling = undefined
    finishFarTravel = undefined
    resumeFarTravel = undefined
    diffEl.style.overflowAnchor = ''
  }
  travelling = end
  diffEl.style.overflowAnchor = 'none' // it would correct for a growth on the way a second time
  const still = stillness(80, 3000)
  const pressed = performance.now()
  const until = pressed + 5000
  let begun: number | undefined
  let left = 0
  let hidden = false
  const land = (to: number) => {
    if (begun === undefined) arriving()
    diffEl.scrollTop = to
    end()
    done?.()
  }
  const target = () => {
    if (walk || diffEl.hidden || (far && !diffEl.clientHeight)) return
    const want = place()
    if (want !== undefined) return Math.max(0, Math.min(want, diffEl.scrollHeight - diffEl.clientHeight))
  }
  const finish = () => {
    const to = target()
    hidden = true
    if (to === undefined) return false
    if (far) settleUntil = 0
    land(to)
    return true
  }
  if (far) finishFarTravel = finish
  for (const type of ['keydown', 'pointerdown', 'wheel'] as const) {
    addEventListener(type, (e) => {
      // A wheel can still be running out from before the press.
      if (e.type === 'wheel' && begun === undefined && performance.now() - pressed <= 300) return
      if (!far || scrollsDiff(e) || (e.type === 'pointerdown' && diffEl.contains(e.target as Node))) end()
      else if (e.type === 'keydown') finish()
    }, { capture: true, passive: true, signal: taken.signal })
  }
  const step = () => {
    if (taken.signal.aborted) return
    if (far && !diffEl.clientHeight) {
      hidden = true
      resumeFarTravel = step
      return
    }
    const now = performance.now()
    const to = target()
    if (to === undefined) return now < until && !walk ? void requestAnimationFrame(step) : end()
    if (hidden) return land(to)
    if (begun === undefined) {
      if (!still(String(Math.round(to)), now)) return void requestAnimationFrame(step)
      begun = now
      const way = to - diffEl.scrollTop
      left = reduceMotion.matches ? 0 : Math.sign(way) * Math.min(Math.abs(way), diffEl.clientHeight * 0.75)
      arriving()
    }
    const part = left ? Math.min(1, (now - begun) / TRAVEL_MS) : 1
    diffEl.scrollTop = to - left * (1 - part) ** 3
    if (part < 1) requestAnimationFrame(step)
    else {
      end()
      done?.()
    }
  }
  requestAnimationFrame(step)
  return { signal: taken.signal, cancel: () => { if (!taken.signal.aborted) end() } }
}
/** A regular jump keeps its existing behavior within one diff pane or with reduced motion. */
export function glideFar(place: () => number | undefined, mark?: () => void, done?: () => void, estimate = place) {
  if (walk || diffEl.hidden || reduceMotion.matches) return false
  const want = estimate()
  if (want === undefined) return false
  const top = Math.max(0, Math.min(want, diffEl.scrollHeight - diffEl.clientHeight))
  if (Math.abs(top - diffEl.scrollTop) <= diffEl.clientHeight) return false
  const source = review
  const head = source?.github?.headSha ?? readHead(source?.repo)
  jumpedAt = -Infinity
  glideTo(() => review && source && sameReview(source, review) && (review.github?.headSha ?? readHead(review.repo)) === head ? place() : undefined, () => mark?.(), done, true)
  return true
}
function markPlace(el: Element) {
  const backgroundColor = 'color-mix(in srgb, var(--focus) 28%, var(--surface))'
  el.animate([{ backgroundColor }, { backgroundColor, offset: 0.95 }, {}], 3000)
}
export function toggleFocus(say = false) {
  focusMode = !focusMode
  if (say) toast(t(focusMode ? 'focus.on' : 'focus.off'))
  void store(FOCUS_KEY, focusMode).catch((e: unknown) => console.warn('focus mode not saved', e))
  render()
  scrollToCurrent()
}

/** Several choices in one value, which is read at each press. */
async function storeKinds() {
  if (!kindsChosen.size) return
  const saved = await orca.storage.get(FORM_KINDS_KEY)
  const edits = new Map(kindsChosen)
  await store(FORM_KINDS_KEY, KINDS.filter((x) => edits.get(x) ?? (Array.isArray(saved) && saved.includes(x))))
  for (const [kind, off] of edits) if (kindsChosen.get(kind) === off) kindsChosen.delete(kind)
}
function toggleNotes() {
  lineNotes = !lineNotes
  if (!lineNotes) hideNote()
  void store(NOTES_KEY, lineNotes).catch((e: unknown) => console.warn('line notes not saved', e))
  render()
}
/** Saves only what the person changed: another one may show its default because it could not be read. */
function setForms(next: { forms?: typeof foldForms; hide?: boolean; kindsOff?: typeof formKindsOff; moves?: typeof foldMoves }) {
  const { forms = foldForms, hide = hideForms, kindsOff = formKindsOff, moves = foldMoves } = next
  for (const x of KINDS) if (kindsOff.has(x) !== formKindsOff.has(x)) kindsChosen.set(x, kindsOff.has(x))
  foldForms = forms
  hideForms = hide
  formKindsOff = kindsOff
  foldMoves = moves
  foldAgain()
  void Promise.all([
    next.forms && store(FORMS_KEY, forms), next.hide !== undefined && store(HIDE_FORMS_KEY, hide), next.moves && store(MOVES_KEY, moves), next.kindsOff && (kindsSaving = kindsSaving.then(storeKinds, storeKinds))
  ]).catch((e: unknown) => console.warn('changed lines setting not saved', e))
  holdDiff()
  render()
}

// Orca's UI language: set before the first render; Orca updates orca.locale on its hello, so it is
// read again on every theme event, on focus and every few seconds, and a change redraws everything.
setLocale(orca.locale)
function checkLocale() {
  if (setLocale(orca.locale)) {
    if (review) pushStatus(review)
    document.documentElement.lang = locale()
    render()
  }
}
document.documentElement.lang = locale()
// The keys people chose (src/i18n.ts): read before the first render, and again when one changes in Orca's settings.
// Orca can refuse the read (its message limit): it is asked again until it answers, and setKeys says which keys work meanwhile.
let keysTimer = 0
let keysAsked = 0
let keysRead: Record<string, unknown> | undefined
const behaviorCountEnabled = () => keysRead?.[BEHAVIOR_SETTING] === true
export const reserveBehaviorCount = (path: string) => behaviorCountEnabled() && isCheckSource(path)
/** On their way to Orca: over what was read until it answers, so two quick changes never undo each other. */
const keysSaving: Record<string, string> = {}
// A refused first settings read can render before the module finishes loading.
export let showing: ((own?: boolean) => boolean) | undefined
let correcting = false
function applyKeys() {
  if (setKeys(keysRead && { ...keysRead, ...keysSaving })) (cursor?.keysChanged(), refreshWelcomeKeys(), render())
}
async function readKeys() {
  const asked = ++keysAsked
  const settings = await orca.settings.get().catch((e: { retryAfterMs?: number }) => {
    console.warn('keys not read', e)
    clearTimeout(keysTimer)
    keysTimer = window.setTimeout(readKeys, e.retryAfterMs ?? 1000)
  })
  if (asked !== keysAsked) return // a later read knows more
  const behaviorWasEnabled = behaviorCountEnabled()
  if (settings) {
    keysRead = settings
    seedSharedEnabled(settings.symbolServerBeta)
  }
  applyKeys()
  if (behaviorCountEnabled() !== behaviorWasEnabled) render()
}
/** Saves key settings, in force at once; one Orca refuses goes back. Returns those that were not saved. */
export async function saveKeys(values: Record<string, string>): Promise<string[]> {
  if (!keysRead) return Object.keys(values) // what they would take the place of is not known
  Object.assign(keysSaving, values)
  applyKeys()
  const failed: string[] = []
  await Promise.all(Object.entries(values).map(async ([key, value]) => {
    try {
      await orca.settings.set(key, value)
      keysRead = { ...keysRead, [key]: value }
    } catch (e) {
      console.warn('key not saved', e)
      if (keysSaving[key] === value) failed.push(key) // else a newer key took its place
    }
    if (keysSaving[key] === value) delete keysSaving[key]
  }))
  applyKeys()
  void readKeys()
  return failed
}
/** The agent cursor; mounted once the page skeleton exists (bottom of this file). */
export let cursor: CursorApi | undefined
// Settings, the document and the typography do not need each other: asked together, one answer's time instead of three.
const firstKeys = readKeys()
/** A change that comes while the answer or the document is still on its way is newer than the answer. */
let firstTypography: Typography | undefined
orca.on('editor.typography.changed', (t) => (firstTypography = t))
const typographyRead = orca.host.has('editor.readTypography') ? orca.host.call('editor.readTypography').then((t) => (firstTypography ??= t)).catch((e: unknown) => console.warn('editor typography unavailable', e)) : undefined
orca.settings.onDidChange(({ key }) => {
  if (isKeySetting(key) || key === BEHAVIOR_SETTING) void readKeys()
})
export let diskChanged = false
const markDiskChanged = () => {
  diskChanged = true
  queueMicrotask(() => review && render())
}
export const docApi = await start(markDiskChanged)
await firstKeys

/** `own`: what the person just made theirs in it (newMarks); none for an undo, which can put back what came with the branch. */
export function setReview(next: Review, own: string[] = [], redraw = render) {
  const was = review
  if (own.length) void sent('review.own', { marks: own }).then(() => came && askCame()).catch((e: unknown) => console.warn('not remembered as decided here', e))
  review = next
  pendingMoved = undefined
  reviewMoved?.()
  if (was) followReview(was, next)
  docApi.change({ ok: true, review: next })
  redraw()
}

export function openSelectionAnswer(entry: SelectionExplanation) {
  hub.closeWide()
  if (entry.question && walk) leaveWalk()
  const opened = cursor?.reopenExplanation(entry)
  if (opened && entry.unread && review?.selectionExplanations && !docApi.readOnly) {
    setReview({ ...review, selectionExplanations: review.selectionExplanations.map((item) => {
      if (item.id !== entry.id) return item
      const { unread: _, ...read } = item
      return read
    }) })
  }
}

let pieceTimer = 0
function saveExplanation(entry: SelectionExplanation, source: Review, streamed = false) {
  if (!review || !sameReview(source, review) || docApi.readOnly) return false
  const entries = review.selectionExplanations ?? []
  const previous = entries.find((x) => selectionMarkKey(x) === selectionMarkKey(entry))
  if (previous?.text === entry.text && previous.baseRevision === entry.baseRevision) return true
  const next = { ...review, selectionExplanations: previous ? entries.map((x) => x.id === previous.id ? { ...entry, id: previous.id } : x) : [...entries, entry] }
  if (new TextEncoder().encode(serializeReview(next)).length > MAX_REVIEW_BYTES) {
    flash(t('error.tooBig'), 4000)
    return false
  }
  // Each piece goes to the document at once. Only the first draws the review, for its dot, whose words follow once no more pieces come,
  // however the answer ended. All of it is drawn then: another file's dot, or one in a hidden tab, can wait for its words too.
  clearTimeout(pieceTimer)
  setReview(next, [], streamed && previous ? () => void (pieceTimer = window.setTimeout(render, 500)) : render)
  return true
}
/** Whether the document is read-only, and says so: Orca would drop a change to it without a word. */
export const notKept = () => docApi.readOnly && (flash(t('sync.readOnly'), 4000), true)
/** Whether the action was taken: what the person wrote for it is cleared only then. */
export function act(action: Action): boolean {
  if (!review || !drawn) return false // not on screen yet: the person saw the review before it
  if (notKept()) return false
  // Nor for findings that went, while the redraw that says so waits for a composed text.
  const on = 'ids' in action ? action.ids : 'id' in action ? [action.id] : []
  if (on.length && !review.findings.some((f) => on.includes(f.id))) return false
  const { review: next, undo } = reduce(review, action)
  if (undo) undoStack.push(undo)
  if (undo && (action.type === 'accept' || action.type === 'dismiss' || action.type === 'choose') && action.ids.length === 1) moveDecision(action.ids[0]!)
  // Any decision ends the X picks, also the ones that waited behind a walkthrough: the next key is for the card it moves to.
  if (['accept', 'dismiss', 'choose', 'fixVerdict'].includes(action.type)) selected = new Set()
  setReview(next, newMarks(review, next, action))
  return true
}
/** The tab shows review `of` (a text of it), so what came for it can land. */
export const shows = (of: Review) => !!review && drawn && sameReview(of, review)
/** What came for a review while the tab showed another one, or none. */
const later: Late[] = []
export const heldQuestion = (id: string) => later.some((x) => x.held && x.asked?.request === id)
/** `asked`: the person's question (record in editor/walk.ts) when that is what came: with its finding gone too it waits, and shows as unsent meanwhile (lostBoxes). */
type Late = { of: Review; write: () => unknown; held?: boolean; unknown?: boolean; asked?: { id: string; request: string; text: string } }
/** How everything that arrives on its own (an answer, a check's verdict, a question nobody answered) goes into the review it is
 *  of: now when the tab shows that one, else once it does again (open). Never into another: that one can have the same finding ids.
 *  Nothing of a question the person discarded, before or while it waits. `unsent`: the question itself, shown while it waits. */
export function intoReview(l: Live, write: () => void, unsent = false, held = false, unknown = false) {
  if (discarded.has(l.requestId) || heldQuestion(l.requestId)) return
  const asked = unsent ? { id: l.id, request: l.requestId, text: questionOf(l) || l.request.text || t('agent.explainFinding') } : undefined
  const x: Late = { of: l.asked, held, unknown, write: () => discarded.has(l.requestId) || heldQuestion(l.requestId) || write(), ...(asked ? { asked } : {}) }
  if (lands(x)) x.write()
  else {
    const prior = asked && later.find((y) => y.asked?.request === asked.request)
    if (!prior) later.push(x)
    else if (held) (prior.held = true, prior.unknown ||= unknown)
  }
}
/** Questions the person discarded, by request id: nothing that still comes for one is written. */
export const discarded = new Set<string>()
const lands = ({ of, asked, held }: Late) => !held && shows(of) && (!asked || review!.findings.some((f) => f.id === asked.id))
/** A submission that did not go is the tab's unsaved edit again, shown again if a text that does not parse took its place. */
export function submissionBack() {
  const back = giveBack(docApi, review)
  if (back) {
    const conflict = diskChanged
    show({ ok: true, review: back })
    if (conflict) markDiskChanged()
  }
}
export const current = () => review?.findings.find((f) => f.id === currentId)
/** A/D act on the X selection, else the current finding's whole same-cause group (the panel's ×N row).
 *  A decide finding is left out: only picking one of its options decides it. So is one seen outside the change: it is never decided. */
export const targets = () =>
  // In a walkthrough only the finding it shows, and on a file without a current one none: the picks wait.
  (walk ? [walk.id] : !currentId ? [] : selected.size ? [...selected] : panel.targets(currentId)).filter((id) => {
    const f = review?.findings.find((x) => x.id === id)
    return !!f && canDismiss(f)
  })
const canDismiss = (f: Finding) => !f.options?.length && needsDecision(f)

// ---- actions ----
let answerJump = 0
/** Keeps the thread the person went to in place when the layout changes, until their next input or another jump. `was`: the scroll before
 *  that change, as a file that gets shorter can cut it at the page's end. */
export let holdZone: ((was: number) => void) | undefined
export const cancelAnswerJump = () => {
  answerJump++
  holdZone = undefined
  if (!travelling) diffEl.style.overflowAnchor = ''
}
export function focusFinding(id: string | undefined, scroll = true, far = false, afterDecision = false) {
  if (!id || !review) return
  cancelAnswerJump()
  hub.closeWide()
  if (walk?.answer) leaveWalk()
  // The reason buttons are drawn on the open card: a dismiss begun on other findings ends when J/K or a click moves on.
  if (mode.kind === 'dismiss' && id !== currentId && !mode.ids.includes(id)) putAside()
  if (id !== currentId) justDecided = undefined
  onFile = returned = false
  currentId = id
  chosenBoxes = []
  pickedBehavior = undefined
  const f = current()
  if (f) {
    showFileCode(f.file)
    if (fixPending(f)) openForFix(f)
    else unfold(f.file)
    currentLine = { file: f.file, line: f.endLine ?? f.line }
    announce(`${panel.place(id)}${lvl(f).label}, ${f.title}`, 'finding')
  }
  prefs.lastFocused = id
  prefs.closed = false
  savePrefs()
  if (delta().fixed.includes(id) || delta().answered.includes(id)) lookAt({ kind: 'finding', id })
  if (afterDecision) drawDecisionMotion()
  render()
  if (scroll) {
    if (restore) endRestore()
    settleUntil = performance.now() + 400 // the new card's height lands a frame or two later
    scrollToCurrent(undefined, false, far)
  }
  cursor?.signal({ kind: 'finding-focused', id })
}
// ---- the box to look at now ----
/** What the person chose instead of the current finding, the last first: one that closes gives way to the one before it. */
let chosenBoxes: string[] = []
const cardBox = (id: string | undefined) => id && `card:${id}`
/** The one box with the outline. Boxes name themselves with `data-now`; nothing else decides which one it is. */
const nowBox = () =>
  slots.overlay.firstElementChild ? undefined // the dialog is
    : !hub.wideEl.hidden ? 'wide' // over all of these
    : walk ? 'step'
    : chosenBoxes.find((box) => document.querySelector(`[data-now="${CSS.escape(box)}"]`)) ?? cardBox(currentId)
/** Only for what the person does: news, an approval or a failure never calls it. */
function chooseBox(box: string) {
  chosenBoxes = box.startsWith('card:') ? [] : [box, ...chosenBoxes.filter((x) => x !== box)]
  showNow()
}
const nowStyle = document.head.appendChild(document.createElement('style'))
/** A rule for its name, not a mark on its element: a redrawn box has the outline from its first frame. Over any focus rule, Monaco's too. */
function showNow() {
  const box = nowBox()
  const target = box && `[data-now="${CSS.escape(box)}"]`
  const css = target ? `${target} { outline: 2px solid var(--now) !important; outline-offset: -2px !important; --box-current-rail: var(--now); }` : ''
  if (nowStyle.textContent !== css) nowStyle.textContent = css
  const row = box === 'step' ? cardBox(currentId) : box
  for (const el of slots.list.querySelectorAll<HTMLElement>('[data-now-row]')) el.setAttribute('aria-current', String(el.dataset.nowRow === row))
}
// Pressing or writing in a box chooses it; the keyboard only passing through does not.
const chooseAround = (e: Event) => {
  const box = (e.target as Element).closest<HTMLElement>('[data-now]')?.dataset.now
  if (box && box !== 'step' && box !== 'wide') chooseBox(box) // these have it only while they are open
}
document.addEventListener('click', chooseAround, true)
document.addEventListener('focusin', (e) => (e.target as Element).matches('textarea:not(.inputarea), input') && chooseAround(e))
/** The keys that decide, and E, act on a finding the person looks at: from another box the first press only goes back to it. False: it is
 *  there already, also in its own walkthrough, which names it. After a return to the tab only when its card is on screen. `again`: whether the key then does something there; with `only`, no going back where it does not. */
export function backToFinding(again: (f: Finding) => boolean, only = false): boolean {
  const f = review?.findings.find((x) => x.id === lastId())
  if (!f || walk?.id === f.id || (nowBox() === cardBox(f.id) && (!returned || cardOnScreen(f))) || (only && !again(f))) return false
  leaveWalk()
  focusFinding(f.id)
  toast(t('toast.backToFinding', { again: String(again(f)) }))
  return true
}
/** A file is shown that has nothing undecided (showFile): no finding is current, so no key decides or undoes one out of sight. */
let onFile = false
/** The tab was come back to, and the person has gone to no finding since: the open card may be off screen. */
let returned = false
/** Where J, K and the next one go on from: on such a file, the finding shown before it. */
const lastId = () => currentId ?? prefs.lastFocused
type Behavior = Omit<BehaviorPlace, 'open'>
let behavior: { review: Review; checks: PrCheck[]; reason?: string } | undefined
export let pickedBehavior: Behavior | undefined
const currentBehavior = () => review && behavior && sameReview(review, behavior.review) && review.github?.headSha === behavior.review.github?.headSha ? behavior : undefined
export function changedPlaces(): Behavior[] {
  return (currentBehavior()?.checks ?? []).flatMap((check) => {
    const at = behaviorAnchor(review!.files, check)
    if (!at || (at.side === 'new' && review!.findings.some((x) => x.file === at.path && at.line >= x.line && at.line <= (x.endLine ?? x.line)))) return []
    const { text, before, after, old, now } = check
    return [{ ...at, text, before, after, old, now }]
  })
}
const sameBehavior = (a: Behavior | undefined, b: Behavior) => a?.path === b.path && a.line === b.line && a.side === b.side
const behaviorIsOpen = (place: Behavior) => sameBehavior(pickedBehavior, place) && !sections.get(place.path)?.host.hidden
const behaviors = () => changedPlaces().map((p) => ({ ...p, open: sameBehavior(pickedBehavior, p), id: behaviorId(p) }))
export function closeBehavior() {
  if (!pickedBehavior) return false
  const { path, side } = pickedBehavior
  const id = behaviorId(pickedBehavior)
  const active = document.activeElement
  const inline = document.querySelector(`.changed-behavior-inline[data-anchor="${CSS.escape(id)}"]`)
  const name = inline?.getBoundingClientRect(), view = diffEl.getBoundingClientRect(), s = sections.get(path)
  const inlineShown = inline?.checkVisibility({ visibilityProperty: true }) && !!name!.width
  const onScreen = inlineShown && name!.top >= view.top + (s?.head.offsetHeight ?? 0) && name!.bottom <= view.bottom
  const back = !onScreen && openedFrom !== undefined
  // Monaco takes a name of a deleted line away as the page leaves it, and its focus goes to the body.
  const returnFocus = !lastOn?.pointer && (active?.closest('.behavior-lines, .changed-behavior-inline, .behavior-under') || back && active === document.body)
  pickedBehavior = undefined
  render()
  if (back) {
    diffEl.scrollTo({ top: openedFrom, behavior: 'instant' })
    if (s) syncScroll(s)
  }
  if (returnFocus) {
    const count = `behavior-count:${path}`
    // Monaco draws the deleted lines it goes back to some frames later, and can draw a name again that has the focus.
    const give = (tries: number) => {
      if (pickedBehavior) return // opened again: its name is out of view, not lost
      const now = document.activeElement
      if (now === document.body) focusAnchor(...(tries ? [id, `under:${id}`] : [count]))
      else if (!now?.matches('.changed-behavior-inline, .behavior-under')) return // the person went on
      if (tries) requestAnimationFrame(() => requestAnimationFrame(() => give(tries - 1)))
    }
    if (back) return give(15), true
    // A deferred row is gone while its note is open. Behind a deleted run the name can be far above the note.
    if (!inlineShown || side === 'old' && !s?.split && !onScreen) focusAnchor(count, `under:${id}`)
    else focusAnchor(id, `under:${id}`, count)
  }
  return true
}
/** Where the page was when a name on the line opened what was out of view: closing goes back there. */
let openedFrom: number | undefined
/** `inPlace`: from its name on the line, so the code stays where it is read, unless what opens is out of view. */
export function focusBehavior(place: Behavior, toggle = true, inPlace = false) {
  if (!review) return
  if (behaviorIsOpen(place)) {
    if (toggle) closeBehavior()
    return
  }
  showFile(place.path, true, place)
  announce(place.text, 'finding')
  openedFrom = undefined
  const opened = () => document.querySelector(`[data-now="${CSS.escape(behaviorId(place))}"]`)
  if (!inPlace) return revealTarget({ kind: 'lines', path: place.path, side: place.side, line: place.line, endLine: place.line }, false, false, false, opened)
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const s = sections.get(place.path), el = opened()
    if (!s || !el) return
    const from = diffEl.scrollTop, to = scrollForOpened(s, el, from)
    if (to === from) return
    openedFrom = from
    cancelFarTravel()
    diffEl.scrollTo({ top: to, behavior: 'instant' })
  }))
}
export function focusFileBehavior(path: string) {
  const places = changedPlaces().filter((p) => p.path === path)
  if (!places.length) return
  const section = sections.get(path)
  const fromCount = document.activeElement === section?.head.querySelector('.behavior-count')
  const at = section?.host.hidden ? -1 : places.findIndex((p) => sameBehavior(pickedBehavior, p))
  focusBehavior(places[(at + 1) % places.length]!, places.length === 1)
  if (fromCount) section?.head.querySelector<HTMLElement>('.behavior-count')?.focus({ preventScroll: true })
}
export function stepFinding(by: 1 | -1) {
  const places = changedPlaces()
  const at = places.findIndex((p) => sameBehavior(pickedBehavior, p))
  const id = panel.step(at < 0 ? lastId() : undefined, by)
  if (at >= 0) {
    const next = places[at + by]
    if (next) return focusBehavior(next, false)
    if (!id) return focusBehavior(places[by > 0 ? 0 : places.length - 1], false)
  } else if (places.length && (!id || (currentId && id === panel.step(undefined, by)))) {
    return focusBehavior(places[by > 0 ? 0 : places.length - 1], false)
  }
  if (id) focusFinding(id)
}
export function stepFile(delta: number) {
  if (!review) return
  const files = filesShown(review).map((f) => f.path)
  const chosen = currentLine?.file ?? current()?.file
  // Files to read first can land above the screen while nothing is chosen: they come next, unless their name can be read (its middle: a narrow title has rows below it).
  const name = sections.get(files[0])?.head.querySelector('.name')?.getBoundingClientRect()
  if (delta > 0 && !chosen && !diffEl.hidden && name && name.top + name.height / 2 < diffEl.getBoundingClientRect().top) return showFile(files[0], false, undefined, false)
  const cur = chosen ?? files[0]
  showFile(files[(files.indexOf(cur) + delta + files.length) % files.length], false, undefined, false)
}
/** A file's first finding, or the file itself (opened) when it has none. */
export function showFile(path: string, header = false, place?: Behavior, far = true) {
  if (!review) return
  cancelAnswerJump()
  hub.closeWide()
  const first = header ? undefined : orderFindings(review).filter((f) => f.file === path && !f.decision).sort((a, b) => a.line - b.line)[0]
  unfold(path)
  openFileSection(path)
  if (first) return focusFinding(first.id, true, far)
  if (mode.kind === 'dismiss') putAside() // its reason buttons were on a card this file does not show
  leaveWalk() // it covers the file
  onFile = true
  if (currentId) prefs.lastFocused = currentId // also the one the tab opened on (lastId)
  prefs.closed = true
  savePrefs()
  currentId = justDecided = undefined
  chosenBoxes = place ? [behaviorId(place)] : []
  pickedBehavior = place
  currentLine = { file: path, line: place?.line ?? 1 }
  render()
  if (place) return
  if (header) scrollMapFile(path)
  else scrollFile(path, far)
}
/** Decides and says so (`said`), then moves on to the next undecided row of the list as it was drawn. False: not taken, nothing changed. */
function decide(action: Extract<Action, { type: 'accept' | 'dismiss' | 'choose' }>, said: () => string): boolean {
  const finding = action.ids.length === 1 ? review?.findings.find((f) => f.id === action.ids[0])?.title : undefined
  const rows = panel.after(currentId)
  const before = review ? undecided() : 0
  const prior = undoStack.at(-1)
  if (!act(action)) return false
  const decision = undoStack.at(-1)
  if (decision && decision !== prior) undoToasts.set(decision, toast(said, {
    available: () => undoStack.at(-1) === decision,
    run: () => undo(decision)
  }, { finding }))
  else toast(said, undefined, { finding })
  if (action.type === 'dismiss') (discardBox(mode), mode = { kind: 'none' }) // its note went with it
  putAside()
  justDecided = currentId
  const next = rows.find((x) => !review?.findings.find((f) => f.id === x.id)?.decision)
  if (next) focusFinding(next.id, true, false, true)
  else if (before && !undecided()) closeLast()
  else (drawDecisionMotion(), render())
  return true
}
export function accept() {
  const ids = targets()
  if (!ids.length) return
  if (decide({ type: 'accept', ids, at: now() }, () => t('toast.accepted', { n: ids.length }))) decided(ids, 'accepted')
}
/** A decide finding: the option the person picked is its decision, handed over like any other. */
export function choose(id: string, choice: string) {
  if (decide({ type: 'choose', ids: [id], choice, at: now() }, () => t('toast.chosen', { choice }))) decided([id], 'accepted')
}
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id))
/** A dismiss begun on other findings than the keys act on now ends (a walkthrough opened over it). */
export function endBatch() {
  if (mode.kind === 'dismiss' && !sameIds(mode.ids, targets())) putAside()
}
/** Tells the cursor (after the next card is focused, so its cue is about the new screen). */
function decided(ids: string[], state: 'accepted' | 'dismissed') {
  if (!review) return
  const p = progress(review)
  cursor?.signal({ kind: 'decision', id: ids[0], state, decided: p.decided, remaining: p.total - p.decided })
}
/** The decisions of `ids` as they are now: a dismiss acts only if none changed since it opened (another tab may have saved one). */
const decisionsOf = (ids: string[]) => ids.map((id) => review?.findings.find((x) => x.id === id)?.decision)
export function dismiss(reasonIndex: number, text: string) {
  if (mode.kind !== 'dismiss') return
  const seen = mode.seen
  // Not dismissed: the note waits for the next D there (openMode).
  const stop = () => (putAside(), render(), focusBox())
  if (!seen || decisionsOf(mode.ids).some((d, i) => !sameDecision(d, seen[i]))) return stop()
  // Only what is still on the screen it was opened on and still undecided: an outside update may have decided or removed some.
  const ids = mode.ids.filter((id) => { const f = review?.findings.find((x) => x.id === id); return !!f && canDismiss(f) })
  // A note was written for all of them: with one gone it is not used for the rest.
  if (!ids.length || (text.trim() && ids.length < mode.ids.length)) return stop()
  const n = ids.length
  const said = () => t('toast.dismissed', { n, reason: reasonLabel(DISMISS_REASONS[reasonIndex]) })
  if (decide({ type: 'dismiss', ids, reason: DISMISS_REASONS[reasonIndex], text: text.trim() || undefined, at: now() }, said)) decided(ids, 'dismissed')
}
function cardOnScreen(f: Finding) {
  const section = sections.get(f.file)
  const card = (section?.host.hidden ? section.loose : section?.host)?.querySelector(`#card-${CSS.escape(f.id)}`)
  if (!card?.matches('.card')) return false
  const { top, bottom, left, right } = card.getBoundingClientRect()
  const viewport = diffEl.getBoundingClientRect()
  const headerBottom = card.closest('.file')?.querySelector(':scope > .file-head')?.getBoundingClientRect().bottom ?? 0
  const clip = card.closest('.host')?.getBoundingClientRect() ?? viewport
  return Math.max(top, viewport.top, clip.top, headerBottom, 0) < Math.min(bottom, viewport.bottom, clip.bottom, innerHeight)
    && Math.max(left, viewport.left, clip.left, 0) < Math.min(right, viewport.right, clip.right, innerWidth)
}
export function undo(decision?: Undo) {
  if (!review || !drawn) return
  const last = undoStack.at(-1)
  if (!last || (decision && decision !== last) || notKept()) return
  // Open a hidden finding before undoing its decision.
  const ids = last.type === 'restore' ? last.entries.map((x) => x.id) : [last.id]
  const findings = ids.flatMap((id) => review!.findings.filter((f) => f.id === id))
  const visible = (f: Finding) => {
    if (walk) return walk.id === f.id
    if (f.id === justDecided && (!currentId || fileFolded(review!, f.file))) return true // just closed by its decision (closeLast, or its file was open for the fix only)
    return cardOnScreen(f)
  }
  const shown = new Set(findings.filter((f) => decision || visible(f)).map((f) => f.id))
  if (!decision && findings.length && ((!currentId && !justDecided) || !shown.size)) {
    const f = findings[0]
    focusFinding(f.id, false)
    return scrollToCard(f.id)
  }
  const hidden = last.type === 'restore' ? last.entries.filter((e) => findings.some((f) => f.id === e.id) && !shown.has(e.id)) : []
  const action = last.type === 'restore' ? { ...last, entries: last.entries.filter((e) => shown.has(e.id)) } : last
  if (last.type === 'restore' && hidden.length) last.entries = hidden
  else {
    undoStack.pop()
    const notice = undoToasts.get(last)
    if (notice !== undefined) dismissToast(notice)
  }
  const { review: next } = reduce(review, { ...action, at: now() })
  // Decided again in another tab, or answered by the agent since: that stays.
  if (next === review) return toast(t('toast.undoStale'))
  const undone = next.findings.filter((f) => !review!.findings.includes(f)).map((f) => f.id)
  if (undone.length === 1) moveDecision(undone[0]!)
  setReview(next)
  if (decision) {
    leaveWalk()
    focusFinding(ids.find((id) => undone.includes(id)), true, false, true)
  } else if (walk ? !undone.includes(walk.id) : !current() || fileFolded(review!, current()!.file)) focusFinding(undone[0], true, false, true) // what was undone is shown, not another finding's walkthrough
  toast(t('toast.undone'))
}
const undecided = () => {
  const p = progress(review!)
  return p.total - p.decided
}
/** The last undecided finding was decided: its card closes, and the keyboard is on the finish button. */
function closeLast() {
  leaveWalk()
  prefs.lastFocused = currentId
  prefs.closed = onFile = true
  savePrefs()
  currentId = undefined
  chosenBoxes = []
  drawDecisionMotion()
  render()
  byPointer = false // also after a click the focus is there to stay: redraws keep it (backOn)
  document.querySelector<HTMLElement>('[data-anchor="bar.send"]')?.focus({ preventScroll: true })
}
function scrollToCard(id: string) {
  requestAnimationFrame(() => {
    if (currentId !== id || walk) return
    settleUntil = 0
    scrollToCurrent('auto', true)
  })
}
/** Which review: its id, else its title (as the ledger names one without an id). */
const reviewKey = (r: Review) => r.id ?? r.title
const draftScope = (r: Review) => {
  const file = keptFile()
  return file && JSON.stringify([file, reviewKey(r)])
}
const draftFailed = (error: unknown) => flash(t('draft.failed', { detail: textOf(why(error)) }))
type DraftOrigin = { of: Named; targets: { id: string; spot: Tags }[] }
type BoxDraft = { mode: Mode; draft: string; origin?: DraftOrigin }
const origins = new WeakMap<Mode, DraftOrigin | null>()
const savedBoxes = new WeakMap<Mode, ReturnType<typeof draftSlot<BoxDraft>>>()
const recoveredScope = new WeakMap<Mode, string>()
const waitingFile = new WeakMap<Mode, { file: string | undefined }>()
const recoveredBoxes = new Set<string>()
function keepBox(m: Mode, text: string) {
  if (!('review' in m) || m.review === undefined) return
  const r = review && m.review === reviewKey(review) ? review : undefined
  const scope = r && draftScope(r)
  if (text.trim() && r && !origins.has(m)) {
    const ids = m.kind === 'dismiss' ? m.ids : [m.id]
    const targets = ids.flatMap((id) => {
      const f = r.findings.find((f) => f.id === id)
      return f ? [{ id, spot: spotOf(f) }] : []
    })
    if (targets.length === ids.length) origins.set(m, { of: nameOf(r), targets })
  }
  const origin = origins.get(m)
  const value = text.trim() && origin ? { mode: m, draft: text, origin } : undefined
  if (!value) waitingFile.delete(m)
  let slot = savedBoxes.get(m)
  if (!slot && value) {
    if (!scope) {
      if (!waitingFile.has(m)) waitingFile.set(m, { file: boundFile })
      return
    }
    waitingFile.delete(m)
    savedBoxes.set(m, slot = draftSlot(`box:${scope}`, draftFailed))
  }
  slot?.change(value)
}
export function discardBox(m: Mode) {
  waitingFile.delete(m)
  const slot = savedBoxes.get(m)
  slot?.change()
  void slot?.flush()
  savedBoxes.delete(m)
  origins.delete(m)
  recoveredScope.delete(m)
}
const draftHere = (m: Mode, r: Review) => {
  const scope = recoveredScope.get(m)
  return !scope || scope === draftScope(r)
}
const draftFits = (m: Mode, r: Review) => {
  if (!recoveredScope.has(m)) return true
  const origin = origins.get(m)
  if (origin === undefined) return true
  const ids = m.kind === 'dismiss' ? m.ids : 'id' in m ? [m.id] : []
  return !!origin && sameReview(origin.of, r) && ids.length === origin.targets.length &&
    ids.every((id) => {
      const f = r.findings.find((f) => f.id === id)
      return f && origin.targets.some((target) => target.id === id && target.spot && sameFinding(target.spot, f))
    })
}
async function recoverBoxes(r: Review) {
  const scope = draftScope(r)
  if (!scope || recoveredBoxes.has(scope)) return
  recoveredBoxes.add(scope)
  try {
    const key = `box:${scope}`
    const entries = await readDrafts<BoxDraft>(key)
    if (!review || draftScope(review) !== scope || !sameReview(r, review)) {
      recoveredBoxes.delete(scope)
      if (review && draftScope(review) === scope) void recoverBoxes(review)
      return
    }
    const here = review
    const open: (typeof asideBoxes)[number] = { mode, draft }
    const active = [open, ...asideBoxes].filter((x) => draftHere(x.mode, here))
    for (const entry of entries) {
      if (active.some((x) => savedBoxes.get(x.mode)?.owns(entry.key))) continue
      const { value } = entry
      const slot = draftSlot(key, draftFailed, entry)
      origins.set(value.mode, value.origin ?? null)
      recoveredScope.set(value.mode, scope)
      const fits = draftFits(value.mode, here)
      const box = keyOfBox(value.mode)
      const equal = active.some((x) => keyOfBox(x.mode) === box && x.draft === value.draft &&
        (fits ? draftFits(x.mode, here) : JSON.stringify(origins.get(x.mode)) === JSON.stringify(value.origin ?? null)))
      if (equal) {
        slot.change()
        void slot.flush()
        continue
      }
      const occupied = fits && active.find((x) => !x.copyOnly && keyOfBox(x.mode) === box && draftFits(x.mode, here))
      if (occupied && !occupied.draft.trim()) {
        discardBox(occupied.mode)
        savedBoxes.set(occupied.mode, slot)
        origins.set(occupied.mode, value.origin!)
        recoveredScope.set(occupied.mode, scope)
        occupied.draft = value.draft
        if (occupied === open) {
          if (typed?.dataset.box === box && !typed.value.trim()) typed.value = value.draft
          draft = value.draft
        }
        continue
      }
      savedBoxes.set(value.mode, slot)
      const recovered = { ...value, copyOnly: !!occupied }
      asideBoxes.push(recovered)
      active.push(recovered)
    }
    render()
  } catch (error) {
    recoveredBoxes.delete(scope)
    if (review && draftScope(review) === scope && sameReview(r, review)) draftFailed(error)
  }
}
/** The tab goes from one text to another. The same review under another key (retitled without an id, or given one): its boxes go
 *  along. Another review: all the tab holds for the person belongs to the one before, so its boxes and notes wait for it, and what was
 *  begun on it ends (the finding in view, the X picks, undo, a finish, the scroll being put back; the walkthrough, the question being
 *  answered, the seen state and GitHub's checks: leaveReview in editor/walk.ts). The one place for that: `show` and `setReview` call it. */
function followReview(was: Review, now: Review) {
  followHistory(now)
  const [from, to] = [reviewKey(was), reviewKey(now)]
  if (sameReview(was, now)) {
    carryCardHeights(was, now)
    keepRemovedAgentQuestions(was, now)
    // In place: the open box on screen is kept by its `mode` (renderWalk).
    const scope = draftScope(now)
    for (const m of [mode, ...asideBoxes.map((x) => x.mode)]) {
      if (!('review' in m) || m.review !== from) continue
      m.review = to
      if (scope) {
        savedBoxes.get(m)?.move(`box:${scope}`)
        if (recoveredScope.has(m)) recoveredScope.set(m, scope)
      }
    }
    for (const id of selected) if (!now.findings.some((f) => f.id === id)) selected.delete(id) // a pick that went is none
    // Judged: a file open only for that fix folds in this redraw, which keeps the reading place, not on a later load.
    for (const f of was.findings) {
      if (!fixPending(f) || prefs.fixShown?.[fixKey(f)] === undefined || now.findings.some((x) => fixPending(x) && fixKey(x) === fixKey(f))) continue
      delete prefs.fixShown[fixKey(f)]
      savePrefs()
      if (f.id === currentId) justDecided = f.id
    }
    return
  }
  leftBox ??= { mode, draft }
  mode = { kind: 'none' }
  draft = ''
  currentId = currentLine = justDecided = undefined
  chosenBoxes = []
  onFile = false
  selected = new Set()
  undoStack = []
  clearWorkspaceToasts()
  if (restore) endRestore()
  cancelAnswerJump()
  shownAt = lineLate = undefined
  hub.closeWide()
  leaveReview(was)
}
/** Whether a dismiss, comment or ask box is drawn now: on the open card (its file not folded), or on the walkthrough's step it was opened at. */
function boxShown(m: Mode) {
  if (review && !draftFits(m, review)) return false
  if (m.kind === 'dismiss' && review && !walk) return !(current() && fileFolded(review, current()!.file))
  if (m.kind !== 'comment' && m.kind !== 'more') return true
  if (!review || m.review !== reviewKey(review)) return false
  const stop = m.kind === 'more' ? m.stop : undefined
  const f = current() // in a walkthrough its finding (render)
  if (walk) return m.kind === 'more' && m.id === walk.id && !!stop && !!f && stop === stopKey(f, stopNow(), walk.track)
  return m.id === currentId && !stop && !(f && fileFolded(review, f.file))
}
/** Boxes the person left with text or quoted code in them, the last first: moved on to another finding or step, opened another box, or decided. */
const asideBoxes: { mode: Mode; draft: string; copyOnly?: boolean }[] = []
/** The box open when another review took the tab: still on screen, and typed in, until that one is drawn (open), then put aside. */
let leftBox: (typeof asideBoxes)[number] | undefined
/** The card just decided while it stays open: its box waits for its key or for the person's return, so ⌘↵ there finishes the review. */
let justDecided: string | undefined
/** The open box came back by itself and the person has not gone to it yet. */
let cameBack = false
/** The open box as its element names it: an empty one on another finding is not the same box (keepTyping). */
const keyOfBox = (mode: Mode) => JSON.stringify([mode.kind, 'review' in mode && mode.review, 'ids' in mode ? mode.ids : 'id' in mode ? mode.id : '', mode.kind === 'more' && [mode.stop, mode.quote]])
export const boxKey = () => keyOfBox(mode)
/** A key that sends the open box, pressed elsewhere: out of view, the box is only shown and gets the focus. */
export function showUnseen() {
  const box = [...document.querySelectorAll<HTMLElement>('textarea')].find((x) => x.dataset.box === boxKey())
  if (!box || !showFirst(box)) return false
  focusUnseen(box)
  return true
}
export const inBox = (el: Element | null) => !!el?.closest('.ask-more, .compose.in-card') // its buttons too
document.addEventListener('focusin', (e) => void (inBox(e.target as Element) && (cameBack = false)))
/** The mode as keys see it: a box that came back by itself takes none until the person is in it, so Esc does not drop it and ⌘↵ does not send it. */
export const keyMode = (): Mode['kind'] => (cameBack && !inBox(document.activeElement) ? 'none' : mode.kind)
/** Ends the mode; a question, comment or dismiss note neither sent nor cancelled (those clear `mode` themselves) is kept, its text with its quote. */
function putAside() {
  if (((mode.kind === 'comment' || mode.kind === 'dismiss') && draft.trim()) || (mode.kind === 'more' && (draft.trim() || mode.quote))) asideBoxes.unshift({ mode, draft })
  else discardBox(mode)
  mode = { kind: 'none' }
  draft = ''
}
/** The last box put aside that belongs on screen now, if `fits`. A dismiss never opens by itself: D there has its note (openMode). */
function bringBack(fits: (m: Mode) => boolean = () => true) {
  const at = asideBoxes.findIndex((x) => !x.copyOnly && x.mode.kind !== 'dismiss' && review && draftHere(x.mode, review) && boxShown(x.mode) && fits(x.mode))
  if (at >= 0) ({ mode, draft } = asideBoxes.splice(at, 1)[0])
  return at >= 0
}
/** A question at a walkthrough step that is gone (the agent rewrote the steps) is about the finding: in its card, where it can be reached. */
function onStep(m: Mode): Mode {
  if (m.kind !== 'more' || !m.stop || !review || m.review !== reviewKey(review)) return m
  const f = review.findings.find((x) => x.id === m.id)
  if (!f || hasStop(f, m.stop)) return m
  const { stepId: _step, stop: _stop, ...rest } = m
  return rest
}
function carryBoxState(from: Mode, to: Mode) {
  transferBoxEntry(savedBoxes, from, to)
  transferBoxEntry(recoveredScope, from, to)
  transferBoxEntry(waitingFile, from, to)
  transferBoxEntry(origins, from, to)
}
function transferBoxEntry<T>(map: WeakMap<Mode, T>, from: Mode, to: Mode) {
  const value = map.get(from)
  if (value === undefined) return
  map.set(to, value)
  map.delete(from)
}
function carriedBox(m: Mode) {
  const next = onStep(m)
  if (next !== m) carryBoxState(m, next)
  return next
}
/** Texts no key opens here, to copy or discard: their finding is gone, a note's findings are not the ones D acts on, or they are of another
 *  review, where they go once it is back. With them the questions that are sent nowhere yet (`later`). */
function lostBoxes(r: Review): LostText[] {
  const takes = (m: Mode) => (m.kind === 'dismiss' ? m.ids.every((id) => r.findings.some((f) => f.id === id && canDismiss(f))) : 'id' in m && r.findings.some((f) => f.id === m.id))
  /** A note D just passed over: it was written for other findings than these together. */
  const passed = (m: Mode) => m.kind === 'dismiss' && mode.kind === 'dismiss' && mode.ids.some((id) => m.ids.includes(id))
  const drop = <T>(list: T[], x: T) => list.includes(x) && list.splice(list.indexOf(x), 1)
  const lost = (text: string, why: Key, drop: () => unknown): LostText => ({ text, why, discard: () => (drop(), render()) })
  return [
    ...asideBoxes.flatMap((x) => {
      if (!draftHere(x.mode, r)) return []
      const here = 'review' in x.mode && x.mode.review === reviewKey(r)
      if (x.copyOnly || !draftFits(x.mode, r)) return [lost(withQuote(x.draft, x.mode.kind === 'more' ? x.mode.quote : undefined), 'box.lostHint', () => (discardBox(x.mode), drop(asideBoxes, x)))]
      if (here ? takes(x.mode) && !passed(x.mode) : !x.draft.trim()) return []
      return [lost(withQuote(x.draft.trim(), x.mode.kind === 'more' ? x.mode.quote : undefined), !here ? 'box.otherHint' : takes(x.mode) ? 'box.noteHint' : 'box.lostHint', () => (discardBox(x.mode), drop(asideBoxes, x)))]
    }),
    ...later.flatMap((x) => (x.asked?.text ? [lost(x.asked.text, x.unknown ? 'box.unknownHint' : sameReview(x.of, r) ? 'box.lostHint' : 'box.otherHint', () => (discarded.add(x.asked!.request), drop(later, x)))] : []))
  ]
}
/** Keys act on `mode`, so a box that is not on screen is not the mode: it is put aside with its text, and is back when the
 *  person is, or when the box opened over it closes. Every move ends in render(), which calls this first. */
function settleBox() {
  if (composing?.isConnected) return // what is still composed goes into the open box: settled by the redraw after it
  const before = mode
  mode = carriedBox(mode)
  if (before !== mode && mode.kind === 'more' && currentId === mode.id) {
    leaveWalk()
    const f = current()
    if (f) unfold(f.file)
    if (typed?.isConnected && inBox(typed)) typed.dataset.box = boxKey()
    scrollToCard(mode.id)
  }
  for (const x of asideBoxes) if (!x.copyOnly) x.mode = carriedBox(x.mode)
  // One question box on screen: the one about code, opened over the finding's.
  const asking = !walk && hub.box()?.action === 'ask'
  if (!boxShown(mode) || (asking && mode.kind === 'more')) putAside()
  if (mode.kind === 'none' && (!currentId || justDecided !== currentId) && bringBack((m) => !asking || m.kind !== 'more')) cameBack = true
}
export function openMode(next: Mode) {
  if (!drawn) return // pressed on the review before (act)
  const box = review && (next.kind === 'comment' || next.kind === 'more') ? { ...next, review: reviewKey(review) } : undefined
  const f = box && current()
  const at = next.kind !== 'finish' && !walk && current()
  if (at) unfold(at.file) // the box, or the reasons, are in the card: its file opens
  if (currentId) justDecided = undefined
  const quote = next.kind === 'more' && next.quote ? JSON.stringify(next.quote) : undefined
  if (quote && !draft.trim() && mode.kind === 'more') (discardBox(mode), mode = { kind: 'none' }) // only another quote was picked: nothing typed to keep
  if (next.kind === 'more' && !walk) closeCodeQuestion()
  putAside()
  // The same kind of box put aside here comes back as it was. A new quote is a new question: never under another one's text.
  if (next.kind === 'dismiss') {
    // On the targets as they are now; only a note typed for exactly these comes back (else it shows as unsent: lostBoxes).
    mode = { ...next, seen: decisionsOf(next.ids), ...(review ? { review: reviewKey(review) } : {}) }
    const of = mode.review
    const at = asideBoxes.findIndex(({ mode: m, copyOnly }) => !copyOnly && review && draftHere(m, review) && draftFits(m, review) && m.kind === 'dismiss' && m.review === of && sameIds(m.ids, next.ids))
    if (at >= 0) {
      const prior = asideBoxes.splice(at, 1)[0]
      carryBoxState(prior.mode, mode)
      draft = prior.draft
    }
  } else if (!f || !bringBack((m) => m.kind === next.kind && (!quote || (m.kind === 'more' && JSON.stringify(m.quote) === quote)))) mode = box ?? next
  cameBack = false
  // Asking or noting counts as acting on the card.
  if (next.kind === 'comment') cursor?.user('decision')
  render()
  if (next.kind !== 'finish') focusBox(true)
}
/** The keyboard goes to the open box, also to one that is back because the box over it closed. */
export function focusBox(opening = false) {
  const box = [...document.querySelectorAll<HTMLElement>('[data-autofocus]')].find((x) => x.offsetParent)
  if (!box) return
  const of = review
  const focus = () => {
    if (review !== of || !box.isConnected) return
    const was = cameBack // this is not the person going to it
    box.focus()
    cameBack = was
  }
  if (opening && box.matches('textarea') && document.hasFocus()) focus()
  if (document.activeElement !== box) focusSoon(focus)
}
/** `handoff`: hand the finding to the agent (it waits on the agent's reply); else the comment is left for the agent to read. */
export function send(handoff = false) {
  if (mode.kind === 'more') return sendMore()
  if (mode.kind === 'comment' && !act({ type: 'ask', id: mode.id, entryId: newId(), text: draft, at: now(), handoff })) return // not taken: the text stays
  discardBox(mode)
  mode = { kind: 'none' }
  draft = ''
  render()
  focusBox()
}
export function cancel() {
  if (leftBox) return void (discardBox(leftBox.mode), leftBox = { mode: { kind: 'none' }, draft: '' })
  if (mode.kind === 'none') return clearSelected()
  discardBox(mode)
  mode = { kind: 'none' }
  draft = ''
  render()
  focusBox()
}
export function clearSelected() {
  selected = new Set()
  render()
}
export function toggleFileSplit(path = currentLine?.file ?? current()?.file) {
  if (path) setView(toggleFile(viewState(), path))
}
/** New and deleted files have one side only: always one full-width editor, whatever Unified/Split says. */
// Use the outer width so a scrollbar appearing in split view cannot flip the layout back.
// Hidden it has no width: what fits is what did.
let roomy = false
export const splitRoom = () => (diffEl.offsetWidth ? (roomy = diffEl.offsetWidth >= 720) : roomy)
/** What the person chose, whether or not the file has two sides. */
export const prefersSplit = (path: string) => splitIn(viewState(), path)
export const isSplit = (path: string) => prefersSplit(path) && !oneSided(path)
const oneSided = (path: string) => { const f = review?.files.find((x) => x.path === path); return !!f && isOneSided(f) }
// Split needs ~480px a side: with the list open on a narrow window, fold it (not saved) and say so.
let listForced = false
const SIDE_MIN = 480
/** At 320px (400% zoom) an open list leaves the code no room: it is folded until opened there, and the saved fold is left alone. 0: Orca hid the tab. */
const tiny = () => innerWidth > 0 && innerWidth <= 520
function listState() {
  const anySplit = review?.files.some((f) => isSplit(f.path)) ?? false
  const narrow = anySplit && innerWidth - 280 - 40 < SIDE_MIN * 2
  const auto = !listForced && (tiny() || (narrow && !prefs.listCollapsed))
  return { collapsed: auto || (prefs.listCollapsed && !tiny()), auto, cramped: narrow && listForced && !prefs.listCollapsed }
}
type Spot = { s: Section; line: number; under?: boolean; y: () => number }
/** The first file head or line whole on screen under the sticky head, else the last one above (a tall card fills the screen).
 *  By position, not by what is at a point: Monaco's shadow, a card or the gap between files can be there.
 *  `cards`: also a card, as what comes `under` its line: with other widths it moves against the lines after it. One partly behind the head counts while
 *  most of it still shows; with less, the code after it is what is read.
 *  Deleted lines and the room that lines up both sides are zones too, but no cards. */
function topSpot(cards = false) {
  const top = (x: Element) => x.getBoundingClientRect().top
  const { top: edge, bottom } = diffEl.getBoundingClientRect()
  let spot: Spot | undefined
  for (const s of [...sections.values()].sort((a, b) => top(a.section) - top(b.section))) {
    const ed = s.host.hidden ? undefined : s.editor?.getModifiedEditor()
    const lines = ed?.getModel()?.getLineCount() ?? 0
    for (let line = 0; line <= lines; line++) {
      for (const under of cards && ed && line && s.cardZones.some(({ zone }) => zone.at === line) ? [false, true] : [false]) {
        const y = () => (ed && line ? top(s.track) + (under ? ed.getBottomForLineNumber(line) : ed.getTopForLineNumber(line)) : top(s.section))
        if (y() >= bottom) return spot
        spot = { s, line, under, y }
        const half = under ? (ed!.getBottomForLineNumber(line, true) - ed!.getBottomForLineNumber(line)) / 2 : 0
        if (y() + half >= edge + (line ? s.head.offsetHeight : 0) - 1) return spot
      }
    }
  }
  return spot
}
/** What the last press of the list's button held, and where it was before that press: its place in that width. `hid`: how much of it the head of its file covered there.
 *  `left`: where the press put it. `scrolled`: in all since it is held. `moved`: the scroll since the press, if the hold still fits. */
let listHeld: Spot & { no?: number; was: number; headWas: number; hid: number; left: () => number; scrolled: number; moved: () => number | undefined } | undefined
/** Keeps the top of the diff (or `place`, a line of a file) where it is on screen while a new width wraps the lines and cards again.
 *  `list`: for the list's button. In the other width another line can be the first one, so the next press holds the same one again, where it was in this one.
 *  A scroll of less than a row from where it began moves that place along. Reaching a row ends the hold. */
export function holdDiff(place?: { s: Section; view: 'old' | 'new'; line: number; column?: number; no?: number; lineAfter?: () => number | undefined }, list = false) {
  if (!place && restore?.chosen) return // the redraw it was held for
  const old = place?.view === 'old'
  const topOf = (s: Section, line: number): number => {
    const ed = s.editor![old ? 'getOriginalEditor' : 'getModifiedEditor']()
    return s.track.getBoundingClientRect().top + (under ? ed.getBottomForLineNumber(line) : place?.column === undefined ? ed.getTopForLineNumber(line) : ed.getTopForPosition(line, place.column))
  }
  // A jump goes on to its place (a far one takes 1.5 s), an opening to its finding, and a saved line stays until its file's lines are in.
  const spot = diffEl.hidden || lineLate || jumping() || (performance.now() < settleUntil && current()) ? undefined : place ? { ...place, y: () => topOf(place.s, place.line) } : topSpot(list)
  if (!spot) return
  const moved = list ? listHeld?.moved() : undefined
  const again = moved === undefined ? undefined : listHeld
  const { s, line, under, y }: Spot = again ?? spot
  const head = () => s.head.getBoundingClientRect().top
  const [was, headWas] = again && moved !== undefined ? [again.was + moved, again.headWas + moved] : [y(), head()]
  // Rows of formatting changes can open or close above it meanwhile: the line is told by its own number.
  const nos = () => (old ? s.sides.oldNos : s.sides.newNos)
  const no = again ? again.no : place?.no ?? (line && nos()[line - 1] || undefined)
  const at = () => {
    const next = place?.lineAfter?.()
    return next && s.editor ? topOf(s, next) : no === undefined || !s.editor ? y() : topOf(s, nos().indexOf(no) + 1 || line)
  }
  // A narrower file head can wrap and get taller: it covers no more of what is read than it does now, or did in that width.
  const headEnd = () => diffEl.getBoundingClientRect().top + s.head.offsetHeight
  const now = again && moved !== undefined ? again.left() + moved : was
  const hid = Math.max(0, headEnd() - now)
  const covered = () => (list && line ? Math.max(0, headEnd() - Math.max(hid, again?.hid ?? 0) - was) : 0)
  let left = NaN
  restoreScroll({ diff: diffEl.scrollTop, list: listPlace(), at: Date.now(), chosen: !!place, anchor: () => {
    if (!s.section.isConnected || diffEl.hidden) return
    const folded = line && s.host.hidden // the file folded meanwhile: its head stays instead, as in keepTopFile
    const top = diffEl.scrollTop + (folded ? head() - headWas : at() - was - covered())
    // Only where there is too little: asked on every frame, a page that fits would get and lose a scrollbar in turn.
    const last = diffEl.scrollHeight - diffEl.clientHeight
    // The room made before the files had their new heights goes again with the list.
    if (folded || top > last || (list && top < last - 1 && Number.parseFloat(roomNow()) > 0)) roomBelow(top)
    left = at() + diffEl.scrollTop - Math.max(0, top) // the top of the page can be too near
    return { scroller: diffEl, top, draw: place?.lineAfter && (() => {
      syncScroll(s)
      s.editor?.getModifiedEditor().render(true)
      if (s.split) s.editor?.getOriginalEditor().render(true)
    }) }
  } })
  const mine = restore
  if (list) {
    const scrolled = (again?.scrolled ?? 0) + (moved ?? 0)
    listHeld = { s, line, under, y, no, was: now, headWas, hid, left: () => left, scrolled, moved: () => {
      if (!s.section.isConnected || (line && s.host.hidden)) return
      const by = restore === mine ? 0 : at() - left
      const shift = Math.abs(by) < 1 ? 0 : by // the scroll is rounded
      if (Math.abs(scrolled + shift) < lineHeight()) return shift
    } }
  }
}
/** With the change of the list itself: what the draw reads before it would lay the page out once more. */
let startAside: ReturnType<typeof slideAside>
let placeAside: (() => void) | undefined
/** A screen of each open file is drawn at once. In lines, as these are the same with the list there and gone: elements are not, as lines wrap. */
const linesDrawn = () => Array.from(sections.values(), ({ host, sides }) => host.hidden ? 0 : Math.min(60, Math.max(sides.oldNos.length, sides.newNos.length))).reduce((n, x) => n + x, 0)
/** The header's list button and B. */
export function toggleList() {
  const was = document.activeElement
  const box = was?.closest<HTMLElement>('.slot, .file')
  const buttons = (x: HTMLElement) => [...x.querySelectorAll<HTMLElement>('button, a, summary')]
  const at = box ? buttons(box).indexOf(was as HTMLElement) : -1
  const open = listState().collapsed
  finishFarTravel?.()
  if (!tiny()) prefs.listCollapsed = !open
  listForced = false
  listForced = open && listState().auto // only where the narrow window would fold it again at once
  savePrefs()
  holdDiff(undefined, true)
  // At 320px it takes nearly all of the window: there at once.
  // shortcut: at once above 900 lines (15 long files, more short ones), where the first frame would come more than 15 ms later: all of them are painted again.
  // Revisit when the diff has a layer of its own.
  startAside = tiny() || linesDrawn() > 900 ? undefined : slideAside(slots.list.querySelector<HTMLElement>('.panel')!, [diffEl, walkEl, hub.wideEl], open, (e) => !!restore || ownScroll(e), () => (updateBehaviorPositions(), cursor?.moved(true)))
  render()
  placeAside?.()
  startAside = placeAside = undefined
  if (box === slots.list) buttons(slots.top)[0].focus({ preventScroll: true })
  // render() draws the headers' and bars' buttons anew: the same one gets the focus back.
  else if (box && document.activeElement === document.body) buttons(box)[at]?.focus({ preventScroll: true })
}
/** The file that is gone to from the list, while the draws for it run. */
let goingTo: string | undefined
/** Lay out the destination at the reading width before the navigation scrolls to it. */
function readFromList(path: string, go: (closing: boolean) => void) {
  if (!tiny() || !listForced) return go(false)
  listForced = false
  listHeld = undefined
  cancelFarTravel()
  // The second press of a double click meets the code here: it would stop the jump, or press what lies there.
  const signal = AbortSignal.timeout(500)
  for (const type of ['pointerdown', 'mousedown', 'click'] as const) addEventListener(type, (e) => void (diffEl.contains(e.target as Node) && (e.preventDefault(), e.stopImmediatePropagation())), { capture: true, signal })
  if (restore) endRestore()
  leaveReadingPlace()
  leaveWalk()
  goingTo = path
  try { go(true) } finally { goingTo = undefined }
  const target = sections.get(path)?.section ?? diffEl
  target.tabIndex = -1
  target.focus({ preventScroll: true })
}
const hasSection = (path: string) => !!review && filesShown(review).some((f) => f.path === path)
export function openFileSection(path: string) {
  expanded.add(path)
  if (!prefs.opened.includes(path)) {
    prefs.opened = [...prefs.opened, path]
    savePrefs()
  }
}
export function keepScreens(path: string, next: ScreensState) {
  settleUntil = 0
  prefs.screens = { ...prefs.screens, [path]: { ...prefs.screens?.[path], ...next } }
  savePrefs()
}
export function keepScreenHighlight(side: 'base' | 'head', on: boolean) {
  prefs.screenHighlight = { ...prefs.screenHighlight, [side]: on }
  savePrefs()
}
export function keepScreenChoice(choice: ScreenChoice) {
  prefs.screenChoice = choice
  savePrefs()
}
// ---- folded files ----
// prefs.folds, by the path's textTag (a frame message holds 64 KiB, and prefs is one): whether the file was Viewed (v/u), what the
// person chose over that (o open, f folded), and the diff both were about. Known at the first draw, before GitHub answers.
// shortcut: the newest 1,000 files, raise it when a PR with more Viewed files opens with some unfolded.
const FOLDS_MAX = 1000
type Fold = { viewed: boolean; open?: boolean; diff: string }
const diffTags = new WeakMap<object, string>()
/** '' while the file's lines are not read: that says nothing about a change. */
function diffTag(file?: ReviewFile) {
  if (!file?.hunks) return ''
  const known = diffTags.get(file.hunks) ?? textTag(diffKey([file]))
  diffTags.set(file.hunks, known)
  return known
}
const fileOf = (r: Review, path: string) => r.files.find((f) => f.path === path)
function foldAt(path: string): Fold | undefined {
  const [state, diff = ''] = prefs.folds?.[textTag(path)]?.split(':') ?? []
  return state ? { viewed: state[0] === 'v', ...(state[1] ? { open: state[1] === 'o' } : {}), diff } : undefined
}
function putFold(path: string, fold: Fold | undefined) {
  const folds = (prefs.folds ??= {})
  const key = textTag(path)
  delete folds[key]
  if (fold) {
    folds[key] = `${fold.viewed ? 'v' : 'u'}${fold.open === undefined ? '' : fold.open ? 'o' : 'f'}:${fold.diff}`
  }
  savePrefs()
}
const sameDiff = (fold: Fold, file?: ReviewFile) => !fold.diff || !file?.hunks || fold.diff === diffTag(file)
/** The Viewed state on GitHub, or the last one read while GitHub has not answered. */
function viewedNow(r: Review, path: string) {
  const state = hub.viewedOf(path)
  const fold = state ? undefined : foldAt(path)
  return state ? state === 'VIEWED' : !!fold?.viewed && sameDiff(fold, fileOf(r, path))
}
/** Folded or open by the person's choice, kept while the file's diff and Viewed state are the ones it was made on, else by the
 *  Viewed state. Undefined: neither says. */
export function foldKept(r: Review, path: string) {
  if (Object.values(prefs.fixShown ?? {}).includes(path)) return false
  const fold = foldAt(path)
  const viewed = viewedNow(r, path)
  const same = fold && sameDiff(fold, fileOf(r, path))
  if (same && fold.open !== undefined && fold.viewed === viewed) return fold.open ? false : 'manual'
  if (viewed) return 'viewed'
  const changed = hub.viewedOf(path) ? hub.viewedOf(path) === 'DISMISSED' : !!fold?.viewed && !same
  return changed && r.files.length <= FILES_OPEN_MAX ? false : undefined
}
/** Before a Viewed press: what a refused write goes back to, unless the person folds or opens the file meanwhile. */
const beforeViewed = new Map<string, Fold | undefined>()
/** Files the person opened or went to (true), or folded (false), before GitHub's answer: it does not undo that. */
const early = new Map<string, boolean>()
const answered = () => hub.answered()
export function foldFile(path: string, fold: boolean) {
  if (!review) return
  if (fold && restore?.waiting) endRestore()
  if (!answered()) early.set(path, !fold)
  settleUntil = 0 // the person acts here: the opening's settling is over
  beforeViewed.delete(path)
  endFixFile(path)
  putFold(path, { viewed: viewedNow(review, path), open: !fold, diff: diffTag(fileOf(review, path)) })
}
/** The next redraw opens a file the person goes to: the jump scrolls, so nothing holds the place they leave (keepTopFile). */
let leaving = false
/** The person goes to something in the file. False: it was open. */
function unfold(path: string) {
  if (!answered()) early.set(path, true)
  if (!review || !fileFolded(review, path)) return false
  foldFile(path, false)
  return leaving = true
}
const fixKey = (f: Finding) => `${f.id} ${f.fix?.at ?? ''}`
/** The person goes to a fix that waits: its file is open until it is judged, and what they chose in `folds` stays. */
function openForFix(f: Finding) {
  if (fileFolded(review!, f.file)) leaving = true
  prefs.fixShown = { ...prefs.fixShown, [fixKey(f)]: f.file }
}
/** The person folds the file or presses Viewed: that counts from now on. */
function endFixFile(path: string) {
  for (const [key, file] of Object.entries(prefs.fixShown ?? {})) if (file === path) prefs.fixShown![key] = ''
}
/** Viewed was pressed: folds the file, or opens it. `queued`: an earlier press is still on its way. */
function foldViewed(path: string, viewed: boolean, queued: boolean) {
  if (!review) return
  pressFold(path)
  settleUntil = 0
  if (!queued) beforeViewed.set(path, foldAt(path))
  endFixFile(path)
  putFold(path, { viewed, ...(viewed ? {} : { open: true }), diff: diffTag(fileOf(review, path)) })
}
function viewedRefused(path: string, viewed: boolean) {
  if (!review) return
  const chosen = !beforeViewed.has(path)
  const before = beforeViewed.get(path)
  beforeViewed.delete(path)
  const now = foldAt(path)
  if (chosen) return now && putFold(path, { ...now, viewed })
  putFold(path, before?.viewed === viewed ? before : viewed ? { viewed, diff: diffTag(fileOf(review, path)) } : undefined)
}
/** Keeps what GitHub says is Viewed for the next first draw, and drops choices made on another diff or Viewed state. */
function noteViewed(r: Review) {
  const known = hub.active()
  if (!known && !prefs.folds) return
  let left = FOLDS_MAX - Object.keys(prefs.folds ?? {}).length
  const boxes = new Set([...hub.boxPaths(), ...(mode.kind !== 'none' && mode.kind !== 'finish' ? [current()?.file] : [])])
  for (const file of r.files) {
    let fold = foldAt(file.path)
    // Chosen before the lines were read: about these lines from now on, so that a later change drops it.
    if (fold && !fold.diff && file.hunks) putFold(file.path, fold = { ...fold, diff: diffTag(file) })
    if (!known) continue
    const viewed = hub.viewedOf(file.path) === 'VIEWED'
    if (fold ? fold.viewed === viewed && sameDiff(fold, file) : !viewed) continue
    // Folded by hand before the answer: only while the lines are the ones it was folded on. A changed file opens.
    if (fold?.open === false && early.get(file.path) === false && sameDiff(fold, file)) {
      putFold(file.path, { ...fold, viewed })
      continue
    }
    // Marked elsewhere while something is being written in the file: it stays open.
    const open = early.get(file.path) || boxes.has(file.path)
    if (viewed && !fold && !open && left-- <= 0) continue
    putFold(file.path, viewed ? { viewed, ...(open ? { open } : {}), diff: diffTag(file) } : undefined)
  }
  if (answered()) early.clear()
}
/** The jump whose file on disk is another version, or could not be compared, once the person was told. */
let toldApart = ''
/** `path`: without one, the file in view. After a jump that is the jump's file, as it is at the reviewed commit: when the disk
 *  has another version, that opens only when asked again, knowing it. */
export function openInOrca(path = currentLine?.file ?? current()?.file) {
  const trail = !!walk?.answer?.trail
  const jump = trail ? trailFile() : undefined
  const at = trail ? jump?.path : path
  if (!at || !review) return
  const apart = JSON.stringify([walk?.id, jump])
  const told = toldApart === apart
  toldApart = ''
  if (jump && !jump.shown && !told) {
    // No text on screen to compare: still read, or it could not be.
    if (!jump.failed) return flash(t('diff.loading'), 2000)
    toldApart = apart
    return flash(t('file.unread', { path: at }))
  }
  const shown = told ? undefined : jump?.shown
  tab('review.openFile', { path: at, ...(shown ? { shown } : {}) }).then((done) => {
    if (done.opened) return
    if (done.disk === 'differs') toldApart = apart
    flash(t(`file.${done.disk}`, { path: at }))
  }).catch((e: Error) => flash(t('error.openFile', { error: textOf(why(e)) })))
}
listenHandoff()
let saidFull = false
const storageFull = () => void (saidFull || ((saidFull = true), flash(t('storage.full'))))
onFull(storageFull)
onFrame('storage.full', storageFull)
// A restarted worker has no binding for this tab: bound again at once, where it was bound before.
onFrame('worker.started', ({ gen }) => (waits.started(gen), (refusal || (boundGen !== undefined && gen !== boundGen)) && void rebind()))

// ---- rendering ----
/** A finding's level in the open review's scale (its label and tone colour). */
export const lvl = (f: { severity: string }) => (review ? levelOf(review, f.severity) : inferLevel(f.severity))
export const sevVar = (f: { severity: string }) => `--sev: var(--tone-${lvl(f).tone})`

// The page keeps one skeleton; render() refills its slots so the Monaco editors inside `.diff` are never
// detached (a detached editor loses its layout and scroll position).
export const slots = { top: h('div', { class: 'slot' }), hint: h('div', { class: 'slot' }), list: h('div', { class: 'slot list-slot' }), bar: h('div', { class: 'slot' }), overlay: h('div', { class: 'slot' }) }
// A document-wide focus selector makes each update to Monaco restyle the page.
for (const type of ['focus', 'blur'] as const) document.addEventListener(type, (event) => {
  const target = type === 'focus' ? event.target : event.relatedTarget
  slots.bar.classList.toggle('gh-field-focused', target instanceof Element && target.matches('.gh :is(textarea, input)'))
}, true)

export const diffEl = h('main', { class: 'diff' })
// The walkthrough takes the diff's place while it is open (E).
export const walkEl = h('main', { class: 'walk', hidden: true })
let orderDiff: { files: ReviewFile[]; fingerprint: string } | undefined
const orderSlot = h('div', { class: 'slot' })
export const readingOrder = mountReviewOrder(orderSlot, {
  show: showFile,
  filesTree: () => filesTree,
  showFiles: () => {
    tabPicked = prefs.tab = 'files'
    delete prefs.conversation
    if (!tiny()) prefs.listCollapsed = false
    listForced = true
    savePrefs()
  },
  draw: render,
  waits: (draw) => orderSlot.matches(':active') && waitsForText(draw),
  seen: () => hub.active() ? hub.viewedPaths() : prefs.opened,
  historicallySeen: () => prefs.orderSeen ?? [],
  restored: (head) => prefs.readingOrder?.head === head ? prefs.readingOrder.order : undefined,
  store: (head, order) => {
    prefs.readingOrder = { head, order }
    writePrefs()
  },
  current: () => listFile() ?? current()?.file,
  map: () => prefs.orderMap,
  storeMap: (open, scroll) => {
    prefs.orderMap = { open, scroll }
    savePrefs()
  },
  usedMap: () => guide.used(),
  expanded: () => prefs.orderExpanded ?? {},
  expand: (key, open) => {
    prefs.orderExpanded = { ...prefs.orderExpanded, [key]: open }
    savePrefs()
  }
})
export const canOfferDefinitionGuide = (rect?: DOMRect) => guide.canOfferDefinition(rect)
export const offerFeatureGuide = (id: FeatureGuide, rect: () => DOMRect | undefined) => guide.offer(id, rect)
export const usedFeatureGuide = (id: FeatureGuide) => guide.used(id)
const guideSlot = h('div', { class: 'feature-guide-slot' })
mountReviewSlots([slots.top, orderSlot, slots.hint], [slots.list, diffEl, walkEl], [workspaceToastSlot, slots.bar, guideSlot, slots.overlay])
const guide = mountGuide(guideSlot, {
  diff: diffEl,
  file: listFile,
  overlaysChanged: updateBehaviorPositions,
  target: () => review && !diffEl.hidden ? readingOrder.guideTarget() : null,
  scope: () => review ? viewKey(review) : '',
  off: () => cursor?.automaticGuides() !== true,
  first(step) {
    const pr = !!review?.github
    const anchor = (id: string) => document.querySelector<HTMLElement>(`[data-anchor="${id}"]`)?.getBoundingClientRect()
    if (step === 1) return {
      rect: anchor(document.body.classList.contains('list-collapsed') ? 'header.list' : pr ? 'tab.files' : 'tab.findings') ?? anchor('header.list'),
      title: t(pr ? 'first.files' : 'first.findings'),
      text: t(pr ? 'first.filesBody' : 'first.findingsBody')
    }
    if (step === 2) {
      const view = diffEl.getBoundingClientRect()
      const rect = Array.from(diffEl.querySelectorAll('.monaco-editor .view-overlays :is(.line-insert, .line-delete), .monaco-editor .view-zones .line-delete'))
        .map((line) => line.getBoundingClientRect())
        .filter((r) => r.width && r.height && r.top >= view.top && r.bottom <= view.bottom && r.right > view.left && r.left < view.right)
        .sort((a, b) => a.top - b.top)[0]
      const left = Math.max(view.left, rect?.left ?? 0)
      return { rect: rect && new DOMRect(left, rect.y, Math.min(view.right, rect.right) - left, rect.height), title: t('first.drag'), text: [cursor?.dragEnabled() && t('first.dragExplain'), t('first.dragBody')].filter(Boolean).join(' ') }
    }
    return {
      rect: pr ? anchor('btn.ghSubmit') : anchor('header.status') ?? anchor('bar.send'),
      title: t(pr ? 'first.submit' : 'first.finish'),
      text: t(pr ? 'first.submitBody' : 'first.finishBody')
    }
  },
  resumed: () => cursor?.resumeHints(),
  other: () => cursor?.guideBlocked() ?? false,
  // The review shell can be drawn while the cursor and its writing controls are still being set up.
  writing: () => !!cursor && (keyMode() !== 'none' || writing() || !!composing || hub.composing() || !!document.activeElement?.matches('input:not(.inputarea), [contenteditable="true"]')),
  selection: () => selHere() || !!document.getSelection()?.toString()
})

function replayGuideTarget(choice: GuideChoice): GuideTarget | undefined {
  if (!review || choice === 'first') return
  const anchor = (id: string) => document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`)
  if (choice === 'map') {
    if (readingOrder.guideTarget(true)) return { rect: () => readingOrder.guideTarget(true)?.getBoundingClientRect() }
    return
  }
  if (choice === 'pending') {
    if (hub.loadedPr()?.pending?.count && anchor('btn.ghSubmit')) return { rect: () => anchor('btn.ghSubmit')?.getBoundingClientRect() }
    return
  }
  const code = (path: string, side: 'old' | 'new', line: number, rect: GuideTarget['rect']): GuideTarget => ({
    rect,
    reveal(done) {
      openLine(path, side, line)
      if (undrawn.has(path)) redrawFile(path)
      const ref = { kind: 'lines' as const, path, side, line, endLine: line }
      ensureTarget(ref)
      const flight = glideTo(() => {
        const at = rect()
        // A far gap is drawn only when its file comes near the viewport.
        const top = at?.height ? (at.top + at.bottom) / 2 : lineAt(ref, true)?.top()
        if (top !== undefined) return diffEl.scrollTop + top - (diffEl.getBoundingClientRect().top + diffEl.clientHeight / 2)
      }, () => {})
      flight.signal.addEventListener('abort', done, { once: true })
      return flight.cancel
    }
  })
  const files = filesShown(review)
  if (choice === 'definition') {
    const spot = definitionGuideSpot()
    if (spot && files.some((file) => file.path === spot.path)) {
      return code(spot.path, spot.ref === 'base' ? 'old' : 'new', spot.line, () => definitionGuideRect(spot))
    }
    return
  }
  for (const file of files) {
    if (choice === 'moved') {
      const end = endsIn(file.path).find((end) => end.side === 'new')
      if (end) return code(file.path, end.side, end.at.start, () => movedGuideRect(anchor(moveLabelId(end.side, end.at))))
    } else if (file.hunks) {
      const gaps = gapsOf(file.hunks)
      const k = gaps.findIndex(Boolean)
      const gap = gaps[k]
      if (gap) {
        const side = fileStatus(file) === 'deleted' ? 'old' : 'new'
        return code(file.path, side, gap[side] + gap.size, () => {
          const bar = anchor(`gap.${file.path}.${k}.bottom`)
          if (bar?.checkVisibility({ visibilityProperty: true })) {
            const r = bar.getBoundingClientRect()
            return new DOMRect(r.right - 20, r.top, 20, r.height)
          }
          return anchor(`gap.${file.path}.${k}.all`)?.getBoundingClientRect()
        })
      }
    }
  }
}

// ---- coming back to the tab ----
// Orca mounts only the shown file tab's editor, so switching tabs drops this frame and coming back is a fresh
// load; only orca.storage and the tab's view state are kept. Where the diff and the list were scrolled goes into prefs as the person
// scrolls, and the file or line being read, which goes first; on the next load it is put back while the editors
// settle (in place of scrolling to the current finding), and the diff stays hidden until its layout holds still, so it shows once, in place.
/** The scroll being put back, from the load until the person's first input. */
type ScrollRestore = Scroll & { waiting?: () => boolean; chosen?: boolean; anchor?: () => { scroller: HTMLElement; top: number; draw?: () => void } | undefined; /** The code is where it was: only the list is still waited for. */ placed?: true }
export let restore: ScrollRestore | undefined
/** The last scroll seen in this frame while it was drawn (not one from an earlier visit). */
let shownAt: Scroll | undefined
const plist = () => slots.list.querySelector<HTMLElement>('.plist')
/** The list's place, from below the REVIEW.md box above the files (less than 0: in it), as the box can come after them or go. 0: the top without one. */
const listPlace = () => (plist()?.scrollTop ?? 0) - inviteRoom()
function takePlace(at: number) {
  // Not while an earlier visit's place is put back (those are our own scrolls; a held line's move is the new place), and not while Orca hides the tab (0 wide: all reflowed).
  if ((restore && !restore.anchor) || !prefsKey || !innerWidth) return
  const list = Math.max(0, Math.round(listPlace()))
  // The diff's place stays as saved while its line is late, and while a walkthrough or a definition covers it (hidden, it reads 0).
  if ((lineLate || diffEl.hidden) && prefs.scroll) {
    prefs.scroll = { ...prefs.scroll, list, at }
    shownAt &&= { ...shownAt, list }
    return
  }
  const read = heldRead() ?? placeRead({ saved: true })
  const tall: Record<string, number> = {}
  review?.files.forEach((f, i) => {
    const s = sections.get(f.path)
    const px = s && !s.host.hidden && Number.parseFloat(s.track.style.height)
    if (px) tall[i] = px
  })
  prefs.scroll = shownAt = { diff: Math.round(diffEl.scrollTop), list, at, ...(read ? { read } : {}), tall }
}
const keepScroll = () => (takePlace(Date.now()), savePrefs())
/** The restore ended before the lines of the file being read were in: the saved line stays until the diff is scrolled, not the list. */
let lineLate: Place | undefined
/** A file's height changed: late lines, a card, a fold. */
export const fileSizes = new ResizeObserver(() => {
  endFold(true)
  putHeld()
  if (prefs.scroll) savePrefs()
})
/** Where a file starts on screen, or a line of it once its editor is in. Not from the diff's top: what stands above the diff can come
 *  after the code is put back, and scrolls it along (drawLine). */
function yOf({ file, line, no }: Omit<Place, 'y'>) {
  const s = sections.get(file)
  if (!s) return
  return placeTop(s, placeLine(s.sides, { line, no })) - diffEl.getBoundingClientRect().top + edgeNow()
}
const placeTop = (s: Section, line?: number) => line && s.editor && !s.host.hidden ? s.track.getBoundingClientRect().top + s.editor.getModifiedEditor().getTopForLineNumber(line) : s.section.getBoundingClientRect().top
/** Under the sticky head of a file. */
const codeTop = (s: Section) => diffEl.getBoundingClientRect().top + s.head.offsetHeight - 1
/** Whether a line of code, not a row without a number, is whole on screen. */
const wholeLine = (s: Section, line: number) => !!s.sides.newNos[line - 1] && !!s.editor && !s.host.hidden && placeTop(s, line) >= codeTop(s)
  && s.track.getBoundingClientRect().top + s.editor.getModifiedEditor().getBottomForLineNumber(line) <= diffEl.getBoundingClientRect().bottom
function placeRead({ readCode = false, adjust = readCode, saved = false }: { readCode?: boolean; adjust?: boolean; saved?: boolean } = {}): Place | undefined {
  const file = diffEl.scrollTop > 0 && readingOrder.reading()?.getAttribute('aria-label') // the top of the page stays the top
  const s = file && sections.get(file)
  if (!s) return
  if (!s.editor || s.host.hidden || (!readCode && s.section.getBoundingClientRect().top >= diffEl.getBoundingClientRect().top)) return { file, y: yOf({ file })! }
  syncScroll(s)
  // The line before the first whole one: above a card at the top, so the card stays too.
  let first = Math.max(1, (s.editor.getModifiedEditor().getVisibleRanges()[0]?.startLineNumber ?? 1) - 1)
  // For an on-screen redraw, Monaco can report more lines visible than the page shows.
  // Keep the editor's anchor for a saved place that may be restored before its lines are in.
  const top = diffEl.getBoundingClientRect().top
  while ((adjust || s.gaps?.opened.size) && first < s.sides.newNos.length && placeTop(s, first + 1) < top) first++
  // A saved place is the first line on screen, if that is a whole one with a number: a comment above it can come late after a return. Not below
  // a row of a long wrapped line or of deleted code: that is what is read, and another width gives it another height.
  if (saved) {
    let whole = first
    while (whole < s.sides.newNos.length && placeTop(s, whole) < codeTop(s)) whole++
    const cards = s.cardZones.filter(({ zone }) => zone.afterLineNumber === whole - 1).reduce((px, { zone }) => px + zone.heightInPx!, 0)
    if (wholeLine(s, whole) && placeTop(s, whole) - codeTop(s) - cards < lineHeight()) first = whole
  }
  // A row without a number of its own gives way to the next line.
  const line = s.sides.newNos.findIndex((n, i) => n && i >= first - 1) + 1 || first
  const no = s.sides.newNos[line - 1]
  return { file, y: yOf({ file, line, no })!, line, ...(no ? { no } : {}) }
}
export function leaveReadingPlace() { showing = pendingMoved = undefined }
/** A show request cannot take back a move, even after the reader returns. */
export function readingPlace(target?: () => HTMLElement | null | undefined) {
  pendingMoved = undefined
  const source = review, from = document.activeElement
  const sha = source && selectionHead(source)
  const expires = Date.now() + 30_000 // A slow file or quick tab switch can finish without keeping an old request alive.
  let top = diffEl.scrollTop, at = placeRead({ readCode: true }), edge = edgeNow()
  const here = (own = false) => {
    if (showing !== here) return false
    const now = diffEl.scrollTop, max = diffEl.scrollHeight - diffEl.clientHeight
    const y = at && yOf(at), focused = document.activeElement
    if (Date.now() >= expires || travelling || !source || !review || !sameReview(source, review)
      || sha !== selectionHead(review) || (!target && from?.matches(BOX))
      || (focused !== document.body && focused !== from && focused !== target?.())
      || (!own && !correcting && now !== top && !(top > max && Math.abs(now - max) <= 1)
        && !(at && y !== undefined && Math.abs(y - edgeNow() - (at.y - edge)) <= 0.5))) {
      showing = undefined
      return false
    }
    if (own || (!correcting && now !== top)) (top = now, at = placeRead({ readCode: true }), edge = edgeNow())
    return true
  }
  return { here: showing = here, done: () => { if (showing === here) showing = undefined } }
}
export function keepReadingScroll(change: () => void) {
  if (!showing || correcting) return change()
  showing()
  correcting = true
  try { change() } finally { correcting = false; showing?.(true) }
}
addEventListener('focusin', () => {
  if (document.activeElement !== document.body) pendingMoved = undefined
  showing?.()
})
// A return scrolls before it shows, and draws the files off screen itself after that (restoreScroll, endRestore).
// A scroll that leaves the late line's file in its place is not the person's: the browser's own, as a file above changes its height.
diffEl.addEventListener('scroll', () => (showing?.(), (lineLate &&= Math.abs(yOf(lineLate)! - lineLate.y) < 2 ? lineLate : undefined), undrawn.size && (drawSeen(), restore || drawRest()), keepScroll()), { passive: true })
// Once the reading place was left by a row, coming back cannot revive the hold.
diffEl.addEventListener('scroll', () => {
  if (!diffEl.hidden && listHeld?.moved() === undefined) listHeld = undefined
}, { passive: true })
slots.list.addEventListener('scroll', keepScroll, { capture: true, passive: true })
/** What a return put back, held (`holdZone` is putHeld) while GitHub's comments, and pictures in them, come and change the heights above it. */
let backAt: { read: Place; top: number } | undefined
/** The scroll that has `read` at its place on screen. None: its file or line is gone. A folded file counts by its head: it can open with the comments. */
function topFor(read: Place) {
  const s = sections.get(read.file)
  if (!s || (read.no && !s.sides.newNos.includes(read.no))) return
  return Math.max(0, diffEl.scrollTop + yOf(read)! - read.y)
}
/** The held place. The hold ends here once something else scrolled the diff (a screen reader sends no input), or the place cannot be put back.
 *  `was`: the scroll before a layout change. Hidden with the tab, the diff has no size and no scroll: it waits. */
function heldRead(was = diffEl.scrollTop) {
  if (!backAt || holdZone !== putHeld) return
  if (!diffEl.clientHeight) return backAt.read
  const now = diffEl.scrollTop, end = diffEl.scrollHeight - diffEl.clientHeight - 1 // a diff that got shorter cuts the scroll at its end
  if ((was === backAt.top || (now <= backAt.top && now >= Math.min(backAt.top, end))) && topFor(backAt.read) !== undefined) {
    backAt.top = now
    return backAt.read
  }
  cancelAnswerJump()
}
/** Puts the held place back after a layout change. False: none is held. */
function putHeld(was?: number) {
  const read = heldRead(was)
  if (read && diffEl.clientHeight) {
    keepReadingScroll(() => { diffEl.scrollTop = topFor(read)! })
    backAt!.top = diffEl.scrollTop
  }
  return !!read
}
/** What putBack scrolled, and where to, until that element's `scroll` event comes a frame later: that one is not the person's. */
const putAt = new WeakMap<EventTarget, { top: number; left: number }>()
function put(el: HTMLElement, top: number) {
  const was = el.scrollTop
  el.scrollTop = top
  if (el.scrollTop === was) return false
  putAt.set(el, { top: el.scrollTop, left: el.scrollLeft })
  return true
}
const ownScroll = (e: Event) => {
  const el = e.target as Element
  const at = putAt.get(el)
  return !!at && el.scrollTop === at.top && el.scrollLeft === at.left
}
// After what listens on the window (endsEarly) has seen it.
document.addEventListener('scroll', (e) => void putAt.delete(e.target!), { capture: true, passive: true })
export function putBack(at: ScrollRestore | undefined = restore) {
  if (!at) return
  const anchor = at.anchor?.()
  if (anchor) keepReadingScroll(() => { if (put(anchor.scroller, anchor.top)) anchor.draw?.() })
  else if (!at.placed) {
    const now = at.read && yOf(at.read)
    const top = now === undefined ? at.diff : Math.max(0, diffEl.scrollTop + now - at.read!.y)
    if (now !== undefined) roomBelow(top)
    keepReadingScroll(() => { put(diffEl, top) })
  }
  const l = plist()
  if (l) put(l, at.list && at.list + inviteRoom())
}
export function endRestore() {
  if (restore) {
    const { read } = restore
    lineLate = read?.line && review?.files.some((f) => f.path === read.file && !f.hunks) ? read : undefined
    savePrefs() // our own scrolls were not kept: the pixels are still those of the order it was left in
  }
  restore = undefined
  settleUntil = 0 // the opening's settling is over too: it must not scroll to the current finding after all
  diffEl.style.opacity = ''
  drawRest()
}
// Whole pixels, as the scroll is: a list opened and folded again leaves no rest.
const edgeNow = () => Math.round(diffEl.getBoundingClientRect().top)
/** Before a redraw: where the diff is, and how much higher than the line being read its cards and files get. Undefined at the top of
 *  the page, which stays the top, and during a jump, which goes on to its place. */
function readFrom() {
  if (diffEl.hidden || diffEl.scrollTop <= 0 || jumping()) return
  const read = placeRead({ adjust: true }), at = diffEl.scrollTop
  const s = read && sections.get(read.file)
  const split = s?.split, key = s?.key
  const down = (top: number) => top - diffEl.getBoundingClientRect().top + diffEl.scrollTop
  const line = () => down(placeTop(s!, read!.line)), head = () => down(s!.section.getBoundingClientRect().top)
  const was = s && { line: line(), head: head() }
  // With other code in its editor (a new head) the line says nothing, but the files above still do.
  return { top: edgeNow(), at, grown: () => (was && s.section.isConnected && s.split === split && !holdZone ? Math.round(s.key === key ? line() - was.line : head() - was.head) : 0) }
}
/** The line of unsent texts above the diff. Returns what keeps the code being read where it is on screen: over that line, and with `from`
 *  over all that changed above it since. */
function drawLine(from?: ReturnType<typeof readFrom>) {
  const { top, at } = from ?? { top: edgeNow(), at: diffEl.scrollTop }
  drawAway(unmade())
  const moved = edgeNow() - top
  // From `at`: a diff that got taller has already cut the scroll at its end, and the browser may have made up for a part.
  // Not while a restore still puts the code back itself.
  return () => {
    if (restore && (!restore.placed || restore.anchor)) return
    if (from && putHeld(at)) return
    if (from && moved && holdZone) {
      const now = diffEl.scrollTop
      holdZone(now)
      if (now !== at || diffEl.scrollTop !== now) return // held on screen there
    }
    const by = moved + (from?.grown() ?? 0)
    if (by) diffEl.scrollTop = at + by
  }
}
/** For what changes the height of something in the diff outside a redraw: the code being read stays where it is on screen. */
export function keepRead(change: () => void, anchor?: Element) {
  endFold()
  keepReadingScroll(() => {
    const from = readFrom(), was = diffEl.scrollTop
    const y = anchor?.getBoundingClientRect().top
    change()
    if (!restore) holdZone?.(was) // a file just folded, or a thread gone to, is held instead of the code being read
    drawLine(from)()
    if (anchor && y !== undefined && !restore && !jumping()) put(diffEl, diffEl.scrollTop + anchor.getBoundingClientRect().top - y)
  })
}
/** A file with unsent text was drawn, or the last waiting file is in. */
export function allDrawn() {
  if (diffEl.hidden || !awayDue(unmade()) || waitsForText(allDrawn)) return
  keepReadingScroll(() => drawLine()())
}
let mapArrival: (() => void) | undefined
/** End went to the last file, whose final height may change by the next scrollend. Any other input ends the hold. */
let toEnd = false
diffEl.addEventListener('scrollend', () => {
  if (diffEl.scrollTop !== jumpedFrom) jumpedAt = -Infinity // where the jump began, it is the end of the scroll before it
  mapArrival?.()
  if (toEnd) (toEnd = false, diffEl.scrollTop = diffEl.scrollHeight)
})
const SCROLL_KEYS = ['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']
/** Input that scrolls the diff: the wheel, a finger, the middle button or the scrollbar (a press on the scroller itself), an edge of skipped lines, and the keys for it. */
function scrollsDiff(e: WheelEvent | PointerEvent | KeyboardEvent) {
  const at = e.target as Node
  // In a text box such a key types or moves the caret.
  if (e instanceof KeyboardEvent) return SCROLL_KEYS.includes(e.key) && (at === document.body || (diffEl.contains(at) && !(at as Element).matches(BOX)))
  return diffEl.contains(at) && (e.type === 'wheel' || at === diffEl || e.button === 1 || !!(at as Element).closest?.('.gap-edge') || (e as PointerEvent).pointerType === 'touch')
}
/** The newest key or press ended a hold: lines may still be on their way in. */
export let endedHold = false
for (const type of ['wheel', 'pointerdown', 'keydown'] as const) addEventListener(type, (e) => {
  const scroll = scrollsDiff(e)
  toEnd = false
  endedHold = !!restore?.anchor && (!restore.waiting || scroll)
  if (endedHold && e.type === 'keydown') putBack() // lines may have come in since the last frame
  if (e.isTrusted && e.type === 'pointerdown' && diffEl.contains(e.target as Node)) leaveReadingPlace()
  if (e.isTrusted && scroll) pendingMoved = undefined
  cancelAnswerJump() // here, before the key handler below can stop the event
  mapArrival = undefined
  if (type === 'wheel' && scroll) putAt.delete(diffEl) // Monaco can scroll sideways without moving the diff.
  // An opening's settling goes on without a restore too, and any other input leaves it alone: B while the lines are read still opens at the finding.
  if ((restore && !restore.waiting) || scroll) endRestore()
}, { capture: true, passive: true })
/** The last press was on the diff. With the focus nowhere, Chrome scrolls what was pressed: it can be the list. */
let pressedDiff = false
addEventListener('pointerdown', (e) => void (pressedDiff = diffEl.contains(e.target as Node)), { capture: true, passive: true })
// A waiting file can move Chrome's smooth-scroll destination away from the top or the end. Once the event is through: a list in the diff has these keys too.
addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing || e.shiftKey || e.altKey || diffEl.hidden || !undrawn.size || !scrollsDiff(e)
    || (e.target === document.body && !pressedDiff) || (e.target as Element).closest('.monaco-editor') || actionOf(e)) return
  if (e.key === 'End' || mac() && modKey(e) && e.key === 'ArrowDown') {
    drawAround(filesShown(review!).at(-1)!.path)
    e.preventDefault()
    toEnd = diffEl.scrollTop + diffEl.clientHeight < diffEl.scrollHeight - 1 // there already, no scroll ends
    diffEl.scrollTo({ top: diffEl.scrollHeight, behavior: 'instant' })
    return
  }
  if (!(e.key === 'Home' && !e.ctrlKey && !e.metaKey || mac() && modKey(e) && e.key === 'ArrowUp')) return
  e.preventDefault()
  diffEl.scrollTo({ top: 0, behavior: 'instant' })
})
addEventListener('click', () => { if (holdZone === putHeld) cancelAnswerJump() }, { capture: true, passive: true })
addEventListener('keydown', (e) => {
  if (holdZone === putHeld) cancelAnswerJump()
  // Tab goes on to what is next in the page, which can be in a file without an editor. Whatever else a key or a click goes to, its jump draws (drawAround).
  if (e.key !== 'Tab' || !undrawn.size || !review) return
  const at = (e.target as Element).closest?.('.diff > .file')?.getAttribute('aria-label'), all = filesShown(review).map((f) => f.path)
  for (const path of at ? [at] : [all[0], all.at(-1)!]) drawAround(path)
}, { capture: true, passive: true })

/** The room to scroll below the files, as the style has it. */
export const roomNow = () => diffEl.style.getPropertyValue('--room')
export const setRoom = (room: string) => diffEl.style.setProperty('--room', room)
/** Makes room to scroll to `top` near the end of the diff as well. */
export function roomBelow(top: number) {
  // A diff shorter than the pane gives the pane's height as its own, but not with this much below it.
  if (diffEl.scrollHeight <= diffEl.clientHeight) setRoom(`${top + diffEl.clientHeight}px`)
  const room = Number.parseFloat(roomNow()) || 0
  const needed = Math.max(0, top + diffEl.clientHeight - diffEl.scrollHeight + room)
  if (Math.abs(needed - room) > 0.5) setRoom(`${needed}px`)
}
/** Before a redraw that folds or opens files: afterwards the first file on screen is put back where it was, by its head
 *  (which may be stuck to the top) when it is the one that folds. */
function keepTopFile(r: Review, pressedFile?: string) {
  const jumps = leaving
  leaving = false
  const files = new Set(filesShown(r).map((f) => f.path)) // the others go with this redraw
  const stay = [...sections].filter(([path]) => files.has(path))
  const turns = stay.filter(([path, s]) => s.section.classList.contains('collapsed') !== fileFolded(r, path)).map(([path]) => path)
  if (turns.length === 1 && turns[0] === pressedFile && !jumps && !restore) slideFold(sections.get(pressedFile)!, diffEl, () => (updateBehaviorPositions(), cursor?.moved()))
  const back = heldRead() // also without a turn: a scroll cut at the end is only told before the files grow again
  // An opening still settles on the current finding, until that one's file folds.
  if (jumps || restore || !turns.length || (back && !(turns.includes(back.file) && fileFolded(r, back.file))) || (performance.now() < settleUntil && current() && !turns.includes(current()!.file))) return
  const edge = () => diffEl.getBoundingClientRect().top
  const from = edge()
  const s = stay.map(([, x]) => ({ x, box: x.section.getBoundingClientRect() }))
    .filter(({ box }) => box.bottom > from).sort((a, b) => a.box.top - b.box.top)[0]
  if (!s) return
  const { x, box } = s
  const was = x.section.classList.contains('collapsed')
  const head = x.head.getBoundingClientRect().top
  return () => {
    const turned = x.section.classList.contains('collapsed') !== was
    // On screen, as the line of unsent texts may have moved the diff itself. A head stuck to the diff's top stays stuck, also when that line goes.
    const want = !turned ? box.top - edge() : head - from < 1 ? head - from : Math.max(head - edge(), 0)
    let at = 0
    const place = () => {
      if (x.section.offsetHeight + want <= 0) return // the file would end above the screen: nothing of it is left to hold
      const now = (turned ? x.head : x.section).getBoundingClientRect().top - edge()
      const top = Math.max(0, diffEl.scrollTop + now - want)
      roomBelow(top)
      keepReadingScroll(() => { diffEl.scrollTop = top })
      at = diffEl.scrollTop
    }
    const hold = (was: number) => { if (was === at) place() }
    place()
    // An opened file gets its height some frames later, and the browser would keep the file below it in place.
    diffEl.style.overflowAnchor = 'none'
    holdZone = hold
    diffEl.addEventListener('scroll', function moved() {
      if (holdZone === hold && diffEl.scrollTop === at) return
      diffEl.removeEventListener('scroll', moved)
      if (holdZone === hold) cancelAnswerJump()
    })
  }
}

function fileScrollTop(section: HTMLElement) {
  if (!section.isConnected) return
  const padding = parseFloat(getComputedStyle(diffEl).scrollPaddingTop) || 0
  return diffEl.scrollTop + section.getBoundingClientRect().top - diffEl.getBoundingClientRect().top - padding
}
function scrollFile(path: string, far: boolean) {
  const s = sections.get(path)
  if (!s) return
  if (restore?.waiting) endRestore()
  far ||= undrawnBefore(path) // past files that change their height on the way
  drawAround(path)
  if (far && glideFar(() => fileScrollTop(s.section), () => markPlace(s.head))) return
  s.section.scrollIntoView({ block: 'start', behavior: scrollBehavior() })
}
function scrollMapFile(path: string) {
  const section = sections.get(path)?.section
  if (!section) return
  endRestore()
  drawAround(path)
  const anchor = () => {
    if (currentLine?.file !== path || sections.get(path)?.section !== section || !section.isConnected || diffEl.hidden) return
    const top = Math.max(0, diffEl.scrollTop + section.getBoundingClientRect().top - diffEl.getBoundingClientRect().top - DIFF_PAD)
    roomBelow(top)
    return { scroller: diffEl, top }
  }
  const target = anchor()
  if (!target) return
  const done = () => {
    if (anchor()) restoreScroll({ diff: diffEl.scrollTop, list: listPlace(), at: Date.now(), anchor })
  }
  if (glideFar(() => anchor()?.top, () => markPlace(sections.get(path)!.head), done)) {
    mapArrival = undefined
    return
  }
  const finish = () => {
    if (mapArrival !== finish) return
    mapArrival = undefined
    done()
  }
  mapArrival = finish
  diffEl.scrollTo({ top: target.top, behavior: scrollBehavior() })
  window.setTimeout(finish, 900) // No scrollend fires when the header is already in place.
}
const RESTORE_MAX_MS = 60 * 60_000
/** The code on screen moves no more: every file's lines are in (refreshDiff), and the open files on screen have an editor with
 *  its computed diff. `all`: the ones off screen too. */
const codeIn = (all: boolean) => {
  if (!review || (review.repo && !review.files.every((f) => f.hunks))) return false
  const screen = diffEl.getBoundingClientRect()
  return [...sections].every(([path, s]) => {
    if (s.host.hidden || (s.editor ? s.diffed && !s.stale : !undrawn.has(path))) return true
    if (all) return false
    const box = s.track.getBoundingClientRect()
    return box.bottom <= screen.top || box.top >= screen.bottom
  })
}
function restoreScroll(from: ScrollRestore) {
  const saved = (restore = { ...from })
  if (!saved.anchor) diffEl.style.opacity = '0' // not visibility: Monaco's layers set their own
  putBack()
  const begun = performance.now()
  let still = stillness(150, 1500)
  let last = ''
  let same = 0
  const all = !saved.read && saved.diff > 0 // only pixels (an older build's): they count from the top through every file
  const contentIn = () => !saved.waiting?.() && codeIn(all)
  let ready = contentIn()
  // The conversation has its full length only once the PR is read and what was open in it is open again.
  const listIn = () => !!saved.anchor || !prefs.conversation || hub.settled()
  let listed = listIn()
  const tick = () => {
    if (restore !== saved) return // ended, or another review's since
    putBack()
    const now = performance.now()
    // Lines still loading: shown after the cap anyway (with their placeholders), and put back again once in.
    const inPlace = contentIn()
    if (saved.anchor && !inPlace) ready = false // a row opened since: its removed lines and its height come later
    if (!ready && inPlace) ((ready = true), (still = stillness(150, 1500)))
    if (!listed && listIn()) ((listed = true), (still = stillness(150, 1500)))
    const scroller = saved.anchor?.()?.scroller ?? diffEl
    const place = `${scroller.scrollHeight}:${scroller.scrollTop}:${scroller.clientHeight}:${plist()?.scrollHeight}`
    // Once the code is in place, only the list is waited for: the files off screen may still change the diff's height.
    const quiet = still(saved.placed && !saved.anchor ? `${plist()?.scrollHeight}` : place, now) && (!saved.anchor || inPlace)
    // Monaco lays an editor out within two frames of its diff, so the third unchanged one is the final place.
    if (place !== last || !ready || !inPlace) ((last = place), (same = 0))
    else same++
    // From when the code shows, whatever scrolls it gets there.
    if (!saved.placed && (same >= 3 || (quiet && saved.anchor))) {
      saved.placed = true
      const { read } = saved, s = read?.no && sections.get(read.file)
      // A line of code whole on screen, or in a file that is folded until the comments open it. Not a head, nor a line above the screen, as in a long comment.
      if (read && s && !saved.anchor && topFor(read) !== undefined && (s.section.classList.contains('collapsed') || wholeLine(s, placeLine(s.sides, read)!))) {
        backAt = { read, top: diffEl.scrollTop }
        holdZone = putHeld
        diffEl.style.overflowAnchor = 'none'
      }
    }
    if (diffEl.style.opacity && (saved.placed || now - begun > 1500)) (diffEl.style.opacity = ''), drawRest()
    if ((saved.placed && quiet && listed) || (now - begun > 10_000 && !saved.waiting?.())) return endRestore()
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

export function keepDiffPosition(target: () => Element | undefined | null, y: number, waiting?: () => boolean) {
  cancelFarTravel()
  cancelAnswerJump()
  restoreScroll({ diff: diffEl.scrollTop, list: listPlace(), at: Date.now(), waiting, anchor: () => {
    const el = target()
    if (el?.getClientRects().length) return { scroller: diffEl, top: diffEl.scrollTop + el.getBoundingClientRect().top - y }
  } })
}

// The left panel (editor/panel/): it reads the review and calls back here; it never writes the document.
const panel = mountPanel({
  review: () => review,
  waiting: waitingHere,
  currentId: () => currentId,
  selected: () => selected,
  setSelected: (ids) => (leaveWalk(), (selected = ids), render()), // a batch button: on all it names
  focus: (id) => focusFinding(id, true, true),
  readFromList,
  focusCurrent,
  behavior: behaviors,
  behaviorReason: () => currentBehavior()?.reason,
  newCode: () => newCodeSection(readFromList),
  focusBehavior: (place) => {
    if (behaviorIsOpen(place)) focusBehavior(place)
    else readFromList(place.path, () => focusBehavior(place))
  },
  newAnswer: (id) => delta().answered.includes(id),
  showFile,
  filtered: (r) => skills.filtered(r),
  opened: () => prefs.opened,
  accept,
  dismiss: () => targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 }),
  mode: keyMode,
  render,
  conversation: () => hub.conversation(),
  viewed: () => (hub.active() ? hub.viewedPaths() : undefined),
  tab: () => (prefs.conversation && hub.conversation() ? 'conversation' : listTab()),
  setTab: (tab) => {
    if (tab === 'conversation') prefs.conversation = true
    else (delete prefs.conversation, (tabPicked = prefs.tab = tab))
    savePrefs()
    render()
  },
  restoring: () => !!restore,
  files: () => (review ? review.files.map((f) => ({ counts: lineCounts(f), path: f.path, status: f.status, threads: hub.threadCount(f.path), viewed: hub.viewedOf(f.path), seen: prefs.opened.includes(f.path), current: listFile() === f.path })) : []),
  fileGroups: readingOrder.groups,
  filesTree: () => filesTree,
  setFilesTree: (tree) => {
    filesTree = tree
    void store(FILES_VIEW_KEY, tree ? 'tree' : 'list').catch((e: unknown) => console.warn('files view not saved', e))
  },
  invite,
  viewedToggle: (path) => hub.viewedToggle(path),
  needsPr: (el) => hub.needs('pr', el)
}, slots.list)
/** 지적 / 파일. Files (like GitHub's "Files changed") while there is nothing to decide, until the person picks. */
let tabPicked: 'findings' | 'files' | undefined
export function listTab(): 'findings' | 'files' {
  return tabPicked ?? (changedPlaces().length ? 'findings' : defaultListTab())
}
/** The files tab opens every file, so the diffs scroll file by file; past this many they open on demand.
 *  shortcut: a file keeps its Monaco editor once it came near the screen; let those far away go before raising this much. */
const FILES_OPEN_MAX = 60
const defaultListTab = () => review && !review.findings.some((f) => !f.decision) ? 'files' : 'findings'
export const autoOpen = (r: Review) => (tabPicked ?? defaultListTab()) === 'files' && r.files.length <= FILES_OPEN_MAX
/** Without the lines that are hidden as formatting or as moved code. 'form' and 'moved': that leaves none. */
export function lineCounts(file: ReviewFile, picture = review && pictureOf(review, file)): ReturnType<typeof countsOf> | 'form' | 'moved' {
  const counts = countsOf(file, typeof picture === 'object' ? picture.same : undefined)
  const hidden = typeof counts === 'object' && hiddenLines(file)
  const moves = typeof counts === 'object' && hiddenMoves(file)
  if (typeof counts !== 'object' || (!hidden && !moves)) return counts
  const form = hidden ? hidden.plus + hidden.minus : 0
  const [plus, minus] = (['plus', 'minus'] as const).map((x) => counts[x] - (hidden ? hidden[x] : 0) - (moves ? moves[x] : 0))
  return plus + minus || (form && moves && moves.hides) ? { plus, minus } : moves && moves.hides ? 'moved' : form ? 'form' : counts
}
// GitHub PR sync (editor/github.ts): the PR's threads, Viewed and pending review, beside the findings.
export const hub = mountGithub({
  sessionLooked: (pressed) => skills.sessionLooked(pressed),
  pendingStarted: () => offerFeatureGuide('pending', () => document.querySelector('[data-anchor="btn.ghSubmit"]')?.getBoundingClientRect()),
  submitted: (pr) => { usedFeatureGuide('pending'); skills.reviewed(pr) },
  behaviors,
  viewed: () => cursor?.viewed(),
  sent: (key, scope) => void (typed?.dataset.key === key && typed.dataset.boxScope === scope && (typed.dataset.sent = '')),
  review: () => review,
  // Another place once a refused tab is bound: its PR and session are looked up again.
  where: () => (refusal ? {} : inWorkspace(review)),
  render: () => render(),
  refreshing: () => dropFailedChecks(),
  opened: () => loaded,
  ordering: () => readingOrder.ordering(),
  foldViewed,
  viewedRefused,
  afterText: (draw) => { if (!waitsForText(() => { draw(); render() })) draw() },
  flash: (text) => flash(text, 4000),
  toast,
  replace: (next, changed, previouslyViewed) => {
    // The view state follows the new file list (its key hashes the paths); a changed file is not seen any more.
    const nextPaths = new Set(next.files.map(({ path }) => path))
    prefs.orderSeen = [...new Set([...(prefs.orderSeen ?? []), ...previouslyViewed, ...prefs.opened])].filter((path) => nextPaths.has(path))
    prefs.opened = prefs.opened.filter((p) => !changed.includes(p))
    for (const p of changed) delete prefs.folds?.[textTag(p)]
    // 새로고침 carried the places onto lines it read (linesIn first); the boxes follow from the diff shown.
    const was = review
    if (prefsKey) prefsKey = viewKey(next)
    savePrefs()
    setReview(next)
    if (was) hub.adopted(was, next)
    void refreshChecks() // the ones shown are the old head's
  },
  linesIn: async (still) => {
    // Unread, they stay without lines, which each file says.
    if (review?.repo && !review.files.every((f) => f.hunks)) await diffLoad.run('diff', () => refreshDiff(review!, review!.repo!, still))
    if (!still()) loadDiff(true) // a read of its own for the review shown now, which had to wait for this one
  },
  picked: () => { if (drawn) void refreshChecks('restore') }, // of the PR before
  openFiles: (paths, go, line) => {
    if (go === true) (leaveWalk(), hub.closeWide())
    for (const p of paths) if (hasSection(p)) {
      if (go === true || line) showFileCode(p)
      if (go) unfold(p)
      expanded.add(p)
    }
    render()
    // Gone to, or a box opens in it: its box is there now, also while the file waits.
    if (go && undrawn.size) (paths.forEach(drawAround), allDrawn())
  },
  hasSection,
  readFromList,
  keepReadingScroll,
  chooseBox,
  revealZone: revealDiffZone,
  showOpened,
  focusUnseen,
  scrollIntoDiffView,
  zoneIsDrawn,
  keepZonePosition: (target, y) => keepDiffPosition(() => {
    const thread = target()
    return thread && zoneIsDrawn(thread) ? thread.querySelector('.gh-th-head') : undefined
  }, y),
  // The inline box's 질문: about the finding in view, at the current stop when walking.
  finding: () => current()?.id,
  shows,
  follow: openAnswerWalk,
  jump: jumpToAnswerRef,
  showCode: (path, at) => {
    if (!at) {
      showFileCode(path)
      return showFile(path, true)
    }
    cancelAnswerJump()
    const file = review?.files.find((f) => f.path === path)
    showLine(path, at.side === 'LEFT' ? 'old' : 'new', at.line, !!file && !inDeletedZone(file, at.side, at.line))
  },
  showConversation: () => {
    hub.closeWide()
    prefs.conversation = true
    if (!tiny()) prefs.listCollapsed = false
    listForced = true
    savePrefs()
    render()
  },
  ask: (id, quote, text) => {
    const f = review?.findings.find((finding) => finding.id === id)
    if (!f) return flash(t('agent.findingGone')), false
    if (notKept()) return false
    if (currentId !== id) focusFinding(id)
    const stop = stopNow()
    void askLive(f, 'more', text, stop?.stepId, quote, stop)
    return true
  },
  selectionWaiting: (id, range) => cursor?.selectionQuestion(id, range),
  selectionCancelled: (id) => cursor?.forgetQuestion(id),
  selectionReplied: (entry, source, settled) => {
    const write = () => {
      const saved = saveExplanation(entry, source)
      settled(saved)
      render()
    }
    if (shows(source)) write()
    else later.push({ of: source, write })
  },
  snippet,
  colour
})
walkEl.after(hub.wideEl)
mergesFor({ boxes: () => hub.boxPaths(), tooBig: () => flash(t('error.mergeTooBig'), 12_000, false) })
// 리뷰 스킬 ▾ (editor/skills.ts): the attached session's review skills, run one after another.
export const skills = mountSkills({
  review: () => review,
  cost: () => costKey,
  file: () => boundFile,
  rebind,
  session: () => hub.sessionAgent(),
  openAgent: () => hub.openSession(),
  needing: () => hub.needing('agent'),
  opening: () => hub.opening(),
  openFailed: () => hub.openFailed(),
  draftable: () => readingOrder.draftable(),
  // `bound`: only as review.bind found it (cancel writes there); `home` may be the file's own repo.workspacePath, a hint for lists.
  where: () => ({ ...hub.sessionWhere(), ...(inWorkspace(review).workspacePath ? { home: inWorkspace(review).workspacePath } : {}), ...(bound && home ? { bound: home } : {}) }),
  render: () => render(),
  // What X picked may not be in the list any more: A never decides a finding the person cannot see.
  filtered: () => ((selected = new Set()), moveRows('.skill-chip'), render()),
  flash: (text) => {
    const shown = () => text
    flash(shown, 4000)
    return () => { if (message === shown) flash('', 0, false) }
  },
  toast
})

/** Handoff error codes that only mean "open the review's workspace and press again". */
export const RETRY_IN_WORKSPACE: readonly Key[] = ['handoff.retryInWorkspace', 'handoff.notFocused']
/** How often the screen was drawn and editors made: read by the shots harness (scene tabswitch); plain counts. */
export const counts = ((globalThis as unknown as { __verdict: { renders: number; editors: number } }).__verdict = { renders: 0, editors: 0 })
/** The text box the person is typing in, until they leave it: a click elsewhere, a key that can close it, the focus somewhere else. A redraw
 *  that replaces or moves it is not that: the focus goes to the same text (keepTyping), and while that is nowhere the next letters they type
 *  are no shortcuts (a would accept a finding) until a click, Esc, Tab or an arrow. One rule for every box in the page. */
let typed: HTMLTextAreaElement | HTMLInputElement | undefined
const BOX = 'textarea:not(.inputarea), input[type="text"]'
const typing = (e: Event) => void (typed = (e.target as Element).matches(BOX) ? (e.target as HTMLTextAreaElement) : undefined)
addEventListener('focusin', typing)
addEventListener('input', (e) => (typing(e), delete typed?.dataset.sent)) // written in since: not what went out
addEventListener('pointerdown', (e) => void (e.target !== typed && (typed = undefined)), true)
/** The text of a composition that a press ended (endComposing). An input method can still write it after the key (macOS): it is in the box already. */
let written = ''
for (const type of ['keydown', 'pointerdown', 'compositionstart']) addEventListener(type, (e) => { if (e.isTrusted) written = '' }, true)
addEventListener('beforeinput', (e) => {
  if (written && e.inputType === 'insertText' && e.data === written) e.preventDefault(), e.stopImmediatePropagation()
  written = ''
}, true)
const SENDS = '.ask-more, .compose.in-card, .gh'
/** When a Mod+Enter that ended a composition was pressed. Chromium on macOS gives the page that one press again right after the text, as
 *  the key it is, with the same time and a keyup between them: it would act on what the first one left. Only the browser's own: beforePress replays one too. */
let sentComposing = -Infinity
addEventListener('keydown', (e) => {
  if (!e.isTrusted || e.repeat || !modKey(e) || e.key !== 'Enter') return
  if (e.isComposing || e.keyCode === 229) return void ((e.target as Element).matches(BOX) && (e.target as Element).closest(SENDS) && (sentComposing = e.timeStamp))
  if (e.timeStamp - sentComposing < 50) e.preventDefault(), e.stopImmediatePropagation()
}, true)
// Before the text (IME, paste and undo too), the caret or the focus (Tab) changes: the browser would scroll to where the hidden box is kept.
addEventListener('beforeinput', (e) => void ((e.target as Element).matches(BOX) && backToBox(e.target as Element)), true)
addEventListener('keydown', (e) => {
  const box = e.target as HTMLTextAreaElement
  if (!box.matches(BOX)) return
  // A key that sends only shows the text it would send: the next press sends it.
  const sends = e.key === 'Enter' ? modKey(e) || (!e.shiftKey && !box.value.trim() && box.closest('.ask-more')) : /^[123]$/.test(e.key) && !box.value && box.closest('.ask-more')
  if (sends) return void (showFirst(box) && (e.preventDefault(), e.stopImmediatePropagation()))
  if (/^(Arrow.*|Home|End|Page.*)$/.test(e.key) || (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey)) backToBox(box) // outside Monaco the browser does
}, true)
// A press that keeps the focus (the cursor's buttons) leaves a box out of view all the same; the page's scrollbar does not.
addEventListener('pointerdown', (e) => {
  const box = document.activeElement
  if (e.target !== diffEl && e.target !== box && box?.matches(BOX) && outOfView(box)) (box as HTMLElement).blur()
}, true)
addEventListener('keydown', (e) => {
  const alone = ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)
  const ime = e.isComposing || e.keyCode === 229
  const target = e.target as HTMLElement
  const box = target.matches(BOX) && !target.closest('.find-widget, .gh-lost') ? target as HTMLTextAreaElement : undefined
  const send = !e.repeat && modKey(e) && e.key === 'Enter' && box && box.closest(SENDS)
  if (ime && !send) {
    if (!alone && !e.repeat) released()
    if (typed && document.activeElement !== typed) e.preventDefault(), flash(t('box.keysHeld'), 4000)
    return e.stopImmediatePropagation()
  }
  if (!alone && (send || !box || /^(Enter|Escape|Tab|[123])$/.test(e.key))) {
    if (beforePress(e, send && !box.closest('.gh-submit') ? (same, text) => {
      const next = same && onScreen(box)
      if (!next || next.value !== text || editOf(next) !== editOf(box)) return false
      next.focus()
      next.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, bubbles: true, cancelable: true }))
      return true
    } : undefined, box)) return
    if (ime) endComposing()
    if (e.repeat && heldKey === e.code) return e.preventDefault(), e.stopImmediatePropagation()
  }
  if (e.code === 'Space' && target.closest('button, summary, [type="checkbox"], [type="radio"]')) spaceDown = true
  if (!typed) return
  // One of these may send or close the box. Typed into it, it is an `input` right after.
  if (document.activeElement === typed) return void (/^(Enter|Escape|Tab|[123])$/.test(e.key) && (typed = undefined))
  if (alone || ((e.metaKey || e.ctrlKey) && e.key !== 'Enter' && !actionOf(e))) return
  if (/^(Escape|Tab|Arrow.*)$/.test(e.key)) typed = undefined
  else flash(t('box.keysHeld'), 4000)
  if (e.key === 'Escape' || typed) e.preventDefault(), e.stopImmediatePropagation()
}, true)
addEventListener('focus', keepTyping)
// Keep the DOM in place through composition and the click that can end it.
let composing: HTMLElement | undefined
export let pressed = false
/** The press began on a send button: a redraw before its release would replace the button, and the browser would send no click. */
let pressedSend = false
/** Space is down on a control: its click comes on the release, and only if the control is still there. */
let spaceDown = false
/** What waits came during a press, not a composition: the click is for the button on screen and goes through. */
let forPress = false
let documentPending = true // until the first review is drawn
let shownReview: Review | undefined
let shownPressContext = ''
let heldKey = ''
/** Findings whose answer landed during a press: seen once it is over. */
const seenInPress = new Set<string>()
function answerSeen(id: string) {
  seenInPress.delete(id)
  if (!delta().answered.includes(id)) return
  lookAt({ kind: 'finding', id })
  render()
}
const waiting = new Set<() => void>()
/** Whether `draw` waits: for a composed text, or for the release of a press, whose button or selection it would replace. What the
 *  person's own event draws (a drag over code moving the file in view) does not wait, and their click draws what waited first. The
 *  pointerdown itself waits: a popover it closes would take the button from under it. */
function waitsForText(draw: () => void) {
  if (composing && !composing.isConnected) composed()
  if (forPress && event?.type === 'click') drawWaiting()
  const held = pressed && pressedSend || (pressed || spaceDown) && (!(event instanceof UIEvent) || event.type === 'pointerdown')
  if (!composing && !held && !waiting.size) return false
  if (!waiting.size) forPress = !composing
  waiting.add(draw)
  return true
}
function composed() {
  composing = undefined
  setTimeout(drawWaiting)
}
function drawWaiting() {
  if (composing || pressed || spaceDown) return
  const draws = [...waiting]
  waiting.clear()
  for (const draw of draws) draw()
}
function released() {
  pressed = false
  setTimeout(() => {
    if (pressed) return
    drawWaiting()
    seenInPress.forEach(answerSeen)
  })
}
addEventListener('pointerdown', (e) => {
  pressed = true
  const target = e.isPrimary && e.button === 0 && e.target instanceof Element ? e.target : undefined
  pressedSend = !!target?.closest('button[data-send]')
}, true)
// A native menu can take the release.
for (const type of ['pointerup', 'pointercancel', 'contextmenu']) addEventListener(type, released, true)
addEventListener('pointermove', (e) => { if (pressed && !e.buttons) released() }, true)
addEventListener('compositionstart', (e) => void (composing = e.target as HTMLElement), true)
addEventListener('focusin', (e) => { if (composing && composing !== e.target) composed() }, true)
for (const type of ['compositionend', 'focusout']) addEventListener(type, (e) => { if (e.target === composing) composed() }, true)
addEventListener('blur', () => { spaceDown = false; sender = null; composed(); released(); heldKey = '' })
// Not released() here: the press that brings the focus back begins before this event.
addEventListener('focus', () => {
  if (composing !== document.activeElement) composed()
})
new MutationObserver(() => {
  if (composing && (!composing.isConnected || composing.closest('[hidden]'))) composed()
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
addEventListener('keyup', (e) => {
  if (e.code === heldKey) heldKey = ''
  if (spaceDown) spaceDown = false, setTimeout(drawWaiting) // any key: macOS sends none for Space once Cmd is down
}, true)
function endComposing() {
  const box = composing
  if (box) {
    box.addEventListener('compositionend', (e) => void (written = e.data), { once: true })
    box.blur()
    box.focus()
    composing = undefined
  }
}
/** Keys that only look or move. Pressed before a review is on screen they are kept until it is; any other could decide or send something in one the person has not seen. */
const LOOKS: KeyAction[] = ['nextFinding', 'previousFinding', 'nextFile', 'previousFile', 'list', 'layout', 'fileLayout', 'focusView']
const looks: KeyboardEvent[] = []
/** Any other press was made then: said with the first drawing, as nothing shows before. */
let missed = false
const forgetPresses = () => ((looks.length = 0), (missed = false))
// A press on the old DOM redraws first. Only a send to the same box can be replayed on the new DOM.
const pressContext = () => JSON.stringify([currentId, hub.pressContext()])
export function beforePress(event?: Event, replay?: (same: boolean, text?: string) => boolean, box?: HTMLTextAreaElement) {
  if (!documentPending && (!waiting.size || (forPress && !replay))) return false
  const before = shownReview
  const context = shownPressContext
  event?.preventDefault()
  event?.stopImmediatePropagation()
  if (event instanceof KeyboardEvent) heldKey = event.code
  const opening = documentPending && !shownReview
  if (opening && event instanceof KeyboardEvent && LOOKS.includes(actionOf(event)!)) {
    if (!event.repeat) looks.push(event)
    return true
  }
  endComposing()
  const text = box?.value
  if (event?.target instanceof Element && !event.target.matches(BOX)) typed = undefined
  pressed = spaceDown = false
  if (opening) missed = true // before the drawing, which may be the first one
  drawWaiting()
  if (replay?.(!documentPending && !!before && !!review && sameReview(before, review) && context === pressContext(), text)) return true
  if (!opening) flash(t('toast.pressAgain'), 4000)
  return true
}
const sendBox = (el: HTMLElement) => {
  const key = el.dataset.send
  if (key?.startsWith('reply:')) return el.closest('.gh-foot')?.querySelector<HTMLTextAreaElement>(`.gh-reply textarea[data-key="${CSS.escape(key)}"]`)
  return el.closest('.ask-more, .compose.in-card, .gh-ask, .gh-compose, .gh-edit')?.querySelector('textarea')
}
/** The comment an edit box replaces, as its Save names it. */
const editOf = (box: Element) => box.closest('.gh-edit')?.querySelector<HTMLElement>('[data-send]')?.dataset.send
/** The send button of the last click. */
let sender: HTMLElement | null = null
// The rest of a double click on a send button that its first click took away: not for what moved up to that place, such as Accept.
for (const type of ['mousedown', 'click', 'dblclick'] as const) addEventListener(type, (e) => {
  if (e.detail > 1 && sender && !sender.isConnected) e.preventDefault(), e.stopImmediatePropagation()
}, true)
addEventListener('click', (e) => {
  const button = (e.target as Element).closest<HTMLElement>('[data-send]')
  sender = button
  const key = button?.dataset.send
  const box = button && sendBox(button)
  if (!ofEdge(e)) beforePress(e, key && box ? (same, text) => {
    const next = same && [...document.querySelectorAll<HTMLButtonElement>('button[data-send]')].find((b) => b.dataset.send === key && seen(b) && !b.disabled)
    if (!next) return false
    const after = sendBox(next)
    if (!after || after !== onScreen(box) || after.value !== text) return false
    next.click()
    return true
  } : undefined, box ?? undefined)
}, true)
// Not by its size: Monaco lays out a card one frame after a redraw. Its find box is never where it went.
const seen = (x: Element) => x.isConnected && !x.closest('[hidden], [inert], .find-widget')
/** A text box as it is on the page now: itself, or the one a redraw made for the same text (emptied once it was sent: `data-sent`). */
const onScreen = (was: HTMLTextAreaElement | HTMLInputElement) =>
  seen(was) ? was : [...document.querySelectorAll<HTMLTextAreaElement>(BOX)].find((x) => seen(x) && (x.readOnly === was.readOnly || !!was.dataset.key) && (x.value === was.value || (was.dataset.sent === '' && !x.value)) && x.dataset.key === was.dataset.key && x.dataset.box === was.dataset.box && x.dataset.boxScope === was.dataset.boxScope)
function keepTyping() {
  const was = typed
  if (!was || !document.hasFocus()) return // the person is in another pane: when they are back (focus)
  if (document.activeElement === was && (seen(was) || was.closest('.find-widget'))) return // hidden just now, it still has the focus until the next frame
  const now = onScreen(was)
  if (!now) return void (was.dataset.sent === '' && (typed = undefined)) // sent and closed: nothing is missing
  const [from, to] = [was.selectionStart, was.selectionEnd]
  const give = (tries: number) => {
    if (typed !== was || !document.hasFocus()) return
    focusUnseen(now)
    if (document.activeElement === now) now.setSelectionRange(from, to)
    else if (tries) requestAnimationFrame(() => give(tries - 1)) // Monaco lays a card out some frames later, once it is scrolled to
  }
  layOut(now) // or the letters typed until the next frame are lost
  give(30)
}
/** Text selected in a card, a thread or a walkthrough step, selected again in the one a redraw put in its place. */
function keepSelection() {
  const s = getSelection()
  const from = s && !s.isCollapsed ? s.getRangeAt(0).cloneRange() : undefined
  const parent = from?.commonAncestorContainer
  const box = (parent instanceof Element ? parent : parent?.parentElement)?.closest<HTMLElement>('.card, .gh-thread, .narration, .walk-note')
  if (!from || !box) return
  const { startContainer, endContainer } = from
  const text = from.toString()
  const lead = document.createRange()
  lead.setStart(box, 0)
  lead.setEnd(startContainer, from.startOffset)
  const was = lead.toString().length
  return () => {
    if (startContainer.isConnected && endContainer.isConnected) return
    const now = box.id ? document.getElementById(box.id) : firstSeen(box.matches('.walk-note') ? '.walk-note' : '.narration')
    if (!now || !text) return
    // Something new above it moved it: the nearest place with the same words.
    let start = -1
    for (let i = now.textContent.indexOf(text); i >= 0; i = now.textContent.indexOf(text, i + 1)) if (start < 0 || Math.abs(i - was) < Math.abs(start - was)) start = i
    if (start < 0) return
    layOut(now) // Monaco shows a new card one frame later, and hidden text cannot be selected
    const range = document.createRange()
    const walker = document.createTreeWalker(now, NodeFilter.SHOW_TEXT)
    for (let at = 0, node = walker.nextNode() as Text | null; node; at += node.length, node = walker.nextNode() as Text | null) {
      if (start >= at && start < at + node.length) range.setStart(node, start - at)
      if (start + text.length <= at + node.length) {
        range.setEnd(node, start + text.length - at)
        break
      }
    }
    s!.removeAllRanges()
    s!.addRange(range)
  }
}
/** A popup drawn again, or taken off the page and put back, is scrolled to where it was. */
function keepPopupScroll() {
  const pop = document.activeElement?.closest<HTMLElement>('.summary, [role="dialog"]:not([aria-modal], .monaco-editor *), [role="menu"]:not(.monaco-editor *), .ac-ctl')
    ?? slots.overlay.querySelector<HTMLElement>('.summary, .gh-submit') // also with the focus on none of it, after a press on its text
  const top = pop?.scrollTop, said = pop?.querySelector('[role="alert"]')?.textContent
  return () => {
    const now = pop && (pop.isConnected ? pop : document.querySelector(pop.matches('.gh-submit') ? '.gh-submit' : `.${CSS.escape(pop.classList[0])}`))
    if (now) now.scrollTop = top!
    const says = now?.closest('.overlay') && now.querySelector('[role="alert"]')
    if (says && says.textContent !== said) says.scrollIntoView({ block: 'nearest' }) // why it was not sent, in a low window too
  }
}
/** The control the person is on, by names a redraw keeps; `at` is the box that has the focus while the control is gone.
 *  `from` is the one they were on before the dialog, note or text box (`layer`) it is in. `pointer`: they came to it with the mouse. */
type Held = { el: HTMLElement; own?: string; boxes: string[]; layer?: string; from?: Held; pointer: boolean; at?: HTMLElement }
let lastOn: Held | undefined
let backing = false
let byPointer = false
addEventListener('pointerdown', () => void (byPointer = true), true)
addEventListener('keydown', () => void (byPointer = false), true)
const DIALOGS = ['[aria-modal="true"]', '.summary', '[role="dialog"]', '[role="menu"]', '.comment-delete']
const LAYERS = [...DIALOGS, '.ask-more', '.compose', '.gh-edit', '.gh-ask', '.behavior-lines', '.card-foot[role="group"]', '.walk']
const labelOf = (el: Element) => el.getAttribute('aria-label') ?? (el.textContent || el.closest('label')?.textContent)
const keptName = (el: HTMLElement) =>
  el.id ? `[id="${CSS.escape(el.id)}"]` : (['anchor', 'question', 'key', 'box', 'change'] as const).filter((k) => el.dataset[k]).map((k) => `[data-${k}="${CSS.escape(el.dataset[k]!)}"]`)[0]
const usable = (x: Element) => seen(x) && !x.matches(':disabled')
const isId = (name: string) => /^\[id="(card|ght)-/.test(name) // a card or a thread
const firstSeen = (selector: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(selector)].find(seen)
addEventListener('focusin', (e) => {
  if (backing) return e.stopImmediatePropagation() // no one went there: a thread is not chosen by it
  const el = e.target as HTMLElement
  if (el.closest('.find-widget')) return void (lastOn = undefined)
  const boxes: string[] = []
  for (let x = el.parentElement; x; x = x.parentElement) if (keptName(x)) boxes.push(keptName(x)!)
  const layer = LAYERS.find((x) => el.closest(x))
  let from = layer ? lastOn : undefined
  for (let x = lastOn; x && layer; x = x.from) if (x.layer === layer) from = x.from
  // Opened with the mouse and reached with Tab: the keyboard goes back to the button that opened it.
  const opener = !byPointer && (!from || from.pointer) && firstSeen(`[aria-controls="${el.closest('[role="dialog"]')?.id}"]`)
  if (opener) from = { el: opener, boxes: [], pointer: false }
  lastOn = { el, own: keptName(el), boxes, layer, from, pointer: byPointer }
}, true)
/** Before a redraw. Nothing has the focus though its control is there: the person left it. */
function leftFocus() {
  // The bar's elements stay, and those of a file's head: a button pressed there with the mouse gives the focus up here, as one that is drawn away does.
  if (lastOn?.pointer && lastOn.el === document.activeElement && lastOn.el.matches('.bar button, .file-head button')) return lastOn.el.blur()
  if (lastOn && document.activeElement === document.body && (lastOn.at ?? lastOn.el).checkVisibility() && usable(lastOn.at ?? lastOn.el)) lastOn = undefined
}
function sameControl({ el, own, boxes }: Held) {
  if (usable(el)) return el
  // The next card has an Accept too: a control in a card or a thread is only looked for in that one.
  const id = boxes.find(isId)
  const root = id ? firstSeen(id) : document
  if (!root) return
  const at = boxes.findIndex((x) => x === id || firstSeen(x, root))
  if (at < 0 && boxes.length && !own) return
  const all = [...(at < 0 || boxes[at] === id ? root : firstSeen(boxes[at], root)!).querySelectorAll<HTMLElement>(el.localName)].filter(usable)
  const step = '.summary .primary' // the finish dialog's main button, also when the next step is another one
  if (own) return all.find((x) => x.matches(el.matches(step) ? step : own))
  if (at > 0) return
  const toggles = all.filter((x) => el.ariaExpanded && x.ariaExpanded && x.className === el.className)
  return all.find((x) => labelOf(x) === labelOf(el)) ?? (toggles.length === 1 ? toggles[0] : undefined) // its label may say the other state
}
/** Where the person goes on when the control is gone, nearest first. */
function boxesOf({ el, own, boxes, layer }: Held) {
  const near = [...(own ? [own] : []), ...boxes].filter((x, _, all) => isId(x) || !all.some(isId)).map((x) => firstSeen(x)?.closest<HTMLElement>('[tabindex], section, header, [role="group"], button'))
  const count = el.matches('.behavior-under') && sections.get(el.dataset.file!)?.head.querySelector<HTMLElement>('.behavior-count')
  const folded = !el.matches('.chip') // its finding was decided, and the card is the next one's
  // .summary, not the dialog around it: the finish dialog's keys work only in there.
  return [firstSeen('.summary') ?? firstSeen(DIALOGS.includes(layer!) ? layer! : DIALOGS[0]), count, ...near.filter((x) => !(folded && x?.matches('.chip'))), el.closest('.row') && firstSeen('.row[aria-current="true"]'), firstSeen('.narration'), document.getElementById(`card-${currentId ?? justDecided}`)]
    .filter((x): x is HTMLElement => !!x && seen(x))
}
/** After a redraw: the focus is on the same control, else on what opened the box that closed, else on the nearest box. Never a
 *  scroll, and nothing when the focus is somewhere already. */
function backOn(tries = 30) {
  const was = lastOn
  const free = () => {
    const now = document.activeElement
    // One hidden or disabled just now has the focus until the next frame.
    return lastOn === was && !typed && document.hasFocus() && (!now || now === document.body || now === was?.at || !usable(now))
  }
  if (!was || !free()) return
  const opener = was.from && !firstSeen(was.layer!) ? was.from : undefined
  const back = sameControl(was) ? was : opener && sameControl(opener) ? opener : undefined
  // After a click the next key is the review's: Space there would press the button again. Only typing, a checkbox (Space takes the click back) and an open dialog go on.
  if (opener?.pointer || (was.pointer && !(back === was && was.el.matches(`${BOX}, [type="checkbox"]`)) && !(DIALOGS.includes(was.layer!) && firstSeen(was.layer!)))) return
  const give = (el: HTMLElement) => {
    layOut(el)
    if (!el.matches('[tabindex], button, a, input, textarea, summary')) el.tabIndex = -1
    backing = true
    keepOn(el)
    backing = false
    if (document.activeElement !== el) return false
    if (el.matches(BOX)) {
      const from = back?.el as HTMLTextAreaElement
      typed = el as HTMLTextAreaElement
      typed.setSelectionRange(from.selectionStart, from.selectionEnd)
    }
    return true
  }
  if (back) {
    const el = sameControl(back)!
    if (give(el)) return void (lastOn = { ...back, el, at: undefined })
  }
  if (document.activeElement === was.at) return
  if (tries < 30 && (!back || !tries)) {
    const at = boxesOf(opener ?? was).slice(0, tries ? 1 : undefined).find(give)
    const layer = at && LAYERS.find((x) => at.closest(x))
    if (at) return void (lastOn = layer && layer !== was.layer ? { el: at, own: keptName(at), boxes: [], layer, from: was, pointer: false } : { ...(opener ?? was), at })
  }
  if (tries) requestAnimationFrame(() => free() && backOn(tries - 1)) // Monaco lays a card out some frames later
}
addEventListener('focus', () => (leftFocus(), backOn()))
/** The bottom bar alone, by render()'s rules: it holds the dismiss note. */
export function drawBar() {
  if (waitsForText(render)) return
  leftFocus()
  const rescroll = keepPopupScroll()
  showBar()
  rescroll()
  keepTyping()
  backOn()
}
/** Makes the page behind the overlay inert, or gives it back; the status a screen reader hears stays. */
function coverPage(on: boolean) {
  for (const el of document.body.children) if (el !== slots.overlay && !el.matches('.question-status')) (el as HTMLElement).inert = on
}
export function render() {
  endFold()
  endCardMotion()
  const pressedFile = takePress()
  keepReadingScroll(() => renderReview(pressedFile))
}
function renderReview(pressedFile?: string) {
  syncScreens()
  drawTab()
  if (!review || !drawn || waitsForText(render)) return
  clearTimeout(pieceTimer) // this draw includes the pieces already in the document
  // Keys act on the current finding, so a walkthrough is always that one's: whatever moved on (a decision, J/K, N, a row) leaves it. So does one whose
  // steps are gone: before the boxes settle, as its question goes to the card.
  if ((!walk?.answer && walk?.id !== currentId) || !stopNow()) leaveWalk()
  noteViewed(review) // before the box: one in a file marked Viewed elsewhere stays
  settleBox()
  counts.renders++
  leftFocus()
  const rescroll = keepPopupScroll()
  const reselect = keepSelection()
  const r = review
  const resizeHandle = document.activeElement?.closest('.card-resize')
  const same = !!shownReview && sameReview(shownReview, r)
  const resizeCard = resizeHandle && same
    ? resizeHandle.closest('.card')?.id : undefined
  shownReview = r
  document.title = r.title
  shownPressContext = pressContext()
  diffEl.setAttribute('aria-label', t('aria.changes'))
  walkEl.setAttribute('aria-label', t('aria.walk'))
  const list = listState(), wasFolded = document.body.classList.contains('list-collapsed')
  if (document.body.classList.toggle('list-collapsed', list.collapsed) !== wasFolded) placeAside = startAside ? startAside() : void endAside()
  const roomier = same && !wasFolded && list.collapsed && tiny()
  const from = same ? readFrom() : undefined
  showHeader(r, list.collapsed)
  const hint = list.auto
    ? 'narrow.folded'
    : list.cramped
      ? 'narrow.split'
      : undefined
  snipsShown.clear()
  const banners = hub.banners()
  showHint(r, banners, lostBoxes(r), hint)
  const head = r.github?.headSha ?? readHead(r.repo)
  const base = r.github?.mergeBase ?? r.repo?.mergeBase ?? r.github?.baseSha ?? r.repo?.base
  if (orderDiff?.files !== r.files) orderDiff = { files: r.files, fingerprint: textTag(JSON.stringify(r.files)) }
  const orderMode = cursor?.orderMode() ?? 'loading'
  readingOrder.update(r, JSON.stringify([viewKey(r), head, base, orderDiff.fingerprint, locale()]), orderMode, bound || !!r.github, costKey)
  dropObsoleteEntries()
  panel.render(r, lastHandoff(r))
  hub.drawWide()
  sweepSnips()
  // Covered, not hidden: its place, folds and texts stay, and nothing in it takes the keyboard.
  diffEl.inert = walkEl.inert = !hub.wideEl.hidden
  const returningFromWalk = !!diffEl.hidden
  renderWalk()
  // Before the diff: its text box is one of those drawAway asks for.
  const openingFinish = mode.kind === 'finish' && !slots.overlay.querySelector('.summary')
  if (mode.kind === 'finish') dropWindow() // Orca's command opens it over the window, which must not come back still recording
  const shown = Array.from(slots.overlay.children, (x) => x.firstElementChild?.className)
  drawLayers(slots.overlay, [mode.kind === 'finish' ? finishDialog(r) : windowDialog(), hub.overlay()])
  for (const x of slots.overlay.children) if (!shown.includes(x.firstElementChild?.className)) appearDialog(x as HTMLElement)
  // Monaco needs the visible diff width before swapping models or laying out its zones.
  if (!diffEl.hidden) {
    const settle = keepTopFile(r, pressedFile)
    const back: ScrollRestore | undefined = comingBack ?? restore
    const pixels = back && back.diff > 0 && !back.read && !back.anchor
    renderDiff(r, returningFromWalk, resizeCard, pixels ? null : comingBack && (comingBack.tall ?? {}))
    if (comingBack && !pixels) drawSeen(() => putBack(comingBack))
    else if (undrawn.size) {
      drawSeen(putBack)
      if (!diffEl.style.opacity) drawRest() // else once a return shows (restoreScroll)
    }
    // Only the files that the next frame shows: all of them would make it late. The others follow (diffResize).
    if (roomier) for (const [path, s] of sections) if (goingTo ? path === goingTo : inView(path)) refitCards(s)
    const keepRead = drawLine(from)
    if (settle) settle()
    else if (same && !returningFromWalk) keepRead()
  } else {
    showGaps()
    drawAway()
    layoutWalk() // the line takes room from the walkthrough's code too
  }
  updateQuestionFeedback()
  showBar()
  // Behind a modal dialog nothing takes the focus (Tab) or the pointer.
  const modal = !!slots.overlay.querySelector('[aria-modal="true"]')
  coverPage(modal)
  showNow()
  rescroll()
  hub.keepView()
  announceDrawn()
  if (openingFinish) slots.overlay.querySelector<HTMLElement>('.summary [data-autofocus]')?.focus()
  keepTyping()
  backOn()
  reselect?.()
  pushStatus(r)
  cursor?.refresh()
  guide.schedule()
}

/** The files tab follows the code once its model is shown. Keep the row and its focus intact. */
export function selectWalkFile(path: string) {
  const next = slots.list.querySelector<HTMLElement>(`.frow[data-anchor="file.${CSS.escape(path)}"]`)
  const old = slots.list.querySelector('.frow.cur')
  old?.classList.remove('cur')
  old?.querySelector('.fname')?.setAttribute('aria-current', 'false')
  next?.classList.add('cur')
  next?.querySelector('.fname')?.setAttribute('aria-current', 'true')
  return next
}

wireDiff()
listenExplain()
wireIndicators()

let statusTimer = 0
let statusSent = ''
/** Every render lands here: only a changed status is sent (see the 600 messages per 10 s at prefsTimer). */
function pushStatus(r: Review) {
  clearTimeout(statusTimer)
  statusTimer = window.setTimeout(() => {
    const p = progress(r)
    const next = offersAgain(r)
    const status = { text: againBusy ? t('again.busy') : next ? t('again.offer') : t('statusbar.open', { progress: p.text }), tone: p.blockingLeft ? 'warning' : p.decided === p.total ? 'success' : 'neutral', tooltip: againBusy ? t('again.busyHow') : next ? t('again.offerHow') : t('statusbar.openTitle', { title: r.title }), locale: locale(), review: { title: r.title, findingIds: r.findings.map((f) => f.id), ...(r.id ? { id: r.id } : {}), tags: diskTags() } } as const
    const key = JSON.stringify(status)
    if (key === statusSent) return
    statusSent = key
    sent('review.status', status).catch((e: unknown) => ((statusSent = ''), console.warn('status bar not updated', e)))
  }, 300)
}

// The worker keeps the records of the reviews used last. A tab left open counts as used, shown or not.
setInterval(() => { if (review && bound) void tab('review.used', {}).catch(() => {}) }, NOTED_MS)
// Heartbeat: the worker drops a report after 75 s, so a closed tab or one in a hidden workspace stops
// counting. Only a tab that is drawn (not display:none in a background workspace) keeps it alive.
setInterval(() => {
  if (review && document.visibilityState === 'visible' && innerWidth > 0) ((statusSent = ''), pushStatus(review), tickCommentTimes())
}, 30_000)
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tickCommentTimes())

let errorsShown = 0
function renderError(errors: string[], retry?: () => void) {
  closeOpenForm()
  clearHeader()
  clearBar()
  // A new alert each time: a second failure with the same words is heard again too.
  drawSlot(slots.overlay, jsx(ReviewLoadError, { key: ++errorsShown, errors, retry }))
}

/** The files' lines when the review has none (an agent wrote it without hunks): each file head says
 *  why a failed read failed, with 다시 시도 (editor/diff.ts). */
export const diffLoad = pendingActions(() => render())
let diffAsked = false
let diffRead: Review | undefined
export function loadDiff(again = false, after?: Promise<boolean>) {
  const r = review
  if (!r?.repo || r.files.every((f) => f.hunks) || (diffAsked && !again)) return
  diffAsked = true
  return diffLoad.run('diff', () => refreshDiff(r, r.repo!, undefined, after)).then((ok) => ok || !bound || flash(textOf(diffLoad.error('diff')))) // a refused tab's banner says it
}
/** `still`: the read is one press's, and is dropped once the tab shows another review than the one pressed on. */
async function refreshDiff(r: Review, repo: NonNullable<Review['repo']>, still = () => true, after?: Promise<boolean>): Promise<void> {
  const base = repo.mergeBase ?? repo.base
  const head = readHead(repo) ?? repo.head
  const pinned = [base, head].every((ref) => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(ref))
  if (after && !pinned) await after
  const read = await whole('review.refreshDiff', { base, head }).catch((e: unknown) => new Error(coded('error.diff', { error: why(e) })))
  if (after && pinned) await after
  // Read, or failed, for another review (its diff or workspace changed meanwhile): read again for the one shown, never told of it.
  const at = (x: Review) => JSON.stringify([inWorkspace(x), diffSource(x)])
  if (!still()) return
  if (!review || at(review) !== at(r)) return review?.repo && !review.files.every((f) => f.hunks) ? refreshDiff(review, review.repo, still) : undefined
  diffRead = review
  if (read instanceof Error) throw read
  // A file git did not list stays without hunks: it is reported below, with 다시 시도, not shown empty.
  const was = review
  let next: Review = { ...was, files: fillHunks(was, read.files.filter((f) => !held.has(f.path))) }
  // A file whose places are on an earlier diff (held) comes with them moved onto these lines: all at once, else each one the
  // review still opens with; the rest wait for 다시 시도.
  const filled = (files: ReviewFile[]) => {
    try {
      const to = mergeReview(next, { ...next, files: fillHunks(next, files, false) }, next, held, hub.boxPaths())
      return parseReview(serializeReview(to)).ok && (next = to)
    } catch (e) {
      if (codeOf((e as Error).message) !== 'error.tooBig') throw e
      return undefined
    }
  }
  const late = read.files.filter((f) => held.has(f.path))
  if (late.length && !filled(late)) for (const f of late) filled([f])
  // Lines read in now never push out those the review has: they come while there is room (fitted), the rest of the files stay listed.
  const room = fitted(next, [...hub.boxPaths(), ...was.files.filter((f) => f.hunks).map((f) => f.path)])
  if (!room) throw new Error(coded('error.tooBig'))
  const big = next.files.filter((f, i) => room.files[i] !== f).map((f) => f.path)
  if (big.length) next = { ...next, files: next.files.map((f) => (big.includes(f.path) ? was.files.find((x) => x.path === f.path)! : f)) }
  setReview(next)
  hub.adopted(was, next)
  if (big.length) throw new Error(coded('error.linesTooBig', { files: big.join(', ') }))
  const left = next.files.filter((f) => !f.hunks).map((f) => f.path)
  if (left.length) throw new Error(coded('error.diffMoved', { files: left.join(', ') }))
}

/** The one owner of the tab's binding to its file on this side (the worker's is its panel map, src/worker.ts boundFiles).
 *  The life of a tab, and what is loaded and listened to at each step:
 *    opened       Orca's outside writes are listened to (onReplace, at the end of this file) before anything is waited for
 *    first text   shown once its view state is read (open); bindHome looks for the file, and every request of the tab waits
 *                 for that (editor/pending.ts bound)
 *    bound        `loads` reads everything that comes from the file's workspace
 *    refused      `refusal` says why and what to do; the tab's requests end here with it, so none asks for another bind.
 *                 `loads` ran once, so each place says why it has nothing
 *    picked       the bind with the `chosen` file: bound, or refused and the person picks again
 *    rebound      a worker restart, a request the worker refused for a lost binding (review.rebind), 다시 시도, or a new text in
 *                 a refused tab: bound to `boundFile` only. Not bound before, or another worker (what the old one held for
 *                 the tab is gone): `loads` again
 *    text replaced `show` takes it at once; a bound tab reads what that text changed, a refused one binds again
 *  `home` stays until a bind succeeds. */
const BIND_MAX_MS = 60_000
/** This frame and its binds so far: the worker tells a late bind from the newest by them (a reloaded frame is another one). */
const frame = newId()
let binds = 0
function showOpenedElsewhere(note: { file: string; workspace: string; expires: number }) {
  if (note.file === boundFile && note.expires > Date.now()) showWorkspaceToast(note)
}
onFrame('gh.openedElsewhere', showOpenedElsewhere)
type Bound = { openedElsewhere?: { workspace: string; expires: number }; workspacePath?: string; gen?: string; file?: string; diskTag?: string; draftReview?: Review } | { refused: string; choices?: Candidate[] }
function bindHome(r: Review, again = false): Promise<void> {
  if (binding) return (rebindAfter ||= again), binding
  if (!again && bound) return Promise.resolve()
  const pick = chosen
  chosen = undefined
  // A call Orca never settles must not hold the tab's requests for good; what it answers after that is not taken.
  const over = new AbortController()
  const late = new Promise<Bound>((ok) => setTimeout(() => (over.abort(), ok({ refused: coded('error.host.timeout') })), BIND_MAX_MS))
  const asked = Promise.race([bindOnce(r, pick, [frame, ++binds], over.signal), late])
  bindSettles(asked.then((x) => ('refused' in x ? x.refused : undefined)))
  binding = asked.then((x) => bindEnded(x, pick))
  if (refusal) render() // its buttons wait for this bind
  return binding
}
function bindEnded(x: Bound, pick: string | undefined) {
  const was = bound
  const wasHome = home
  binding = undefined
  bindingDisk = undefined
  if ('refused' in x) {
    bound = false
    refusal = x.refused
    came = undefined
    choices = x.choices ?? (pick ? choices : []) // a refused pick leaves the others to pick from
  } else {
    bound = true
    refusal = ''
    choices = []
    if (x.gen) waits.seen(x.gen)
    home = x.workspacePath
    boundGen = x.gen
    if (boundFile && x.file && x.file !== boundFile) clearWorkspaceToasts()
    boundFile = x.file ?? boundFile
    if (x.openedElsewhere && x.file) showOpenedElsewhere({ file: x.file, ...x.openedElsewhere })
    if (x.diskTag) bindingDisk = syncDisk(x.diskTag)
    if (review && x.draftReview && reviewKey(review) === reviewKey(x.draftReview) && draftScope(review)) {
      for (const box of [{ mode, draft }, ...asideBoxes]) {
        const waiting = waitingFile.get(box.mode)
        if (waiting && (!waiting.file || waiting.file === boundFile)) keepBox(box.mode, box.draft)
      }
    }
  }
  askCame()
  render()
  if (!loaded || (bound && (!was || home !== wasHome)) || loadedFrom !== (waits.now() ?? '')) void loads()
  if (rebindAfter) (rebindAfter = false), void rebind()
}
async function bindOnce(r: Review, pick: string | undefined, turn: [string, number], over: AbortSignal): Promise<Bound> {
  for (let tries = 3; ; tries--) {
    try {
      let draftReview = r
      const x = await ofTab((tags) => {
        const now = draftReview = review ?? r // a text that came meanwhile may have another title or other findings
        return sent('review.bind', { title: now.title, findingIds: now.findings.map((f) => f.id), ...inWorkspace(now), ...(now.id ? { id: now.id } : {}), tags, turn, ...(pick ? { chosen: pick } : boundFile ? { rebound: boundFile } : {}) }, { signal: over })
      })
      return x.choose ? { refused: coded('handoff.choose', { n: x.choose.length }), choices: x.choose } : { ...x, draftReview }
    } catch (e) {
      // A coded answer is the worker's, or a tab behind a write it has not shown yet (asked once more already, ofTab). A dropped call is asked again.
      const said = e instanceof Error ? e.message : String(e)
      if (codeOf(said) || tries <= 1 || over.aborted) return { refused: codeOf(said) ? said : why(e) }
      const waitAt = performance.now()
      await new Promise((ok) => setTimeout(ok, 1500))
      void frameRequest('gh.readFailed', { request: 'review.bind', code: 'retry_wait', ms: Math.round(performance.now() - waitAt) }).catch(() => {})
      if (over.aborted) return { refused: said } // the person may have picked another file since
    }
  }
}
/** Whether `loads` ran for the review on screen, and the worker it asked ('': none had answered yet). */
let loaded = false
let loadedFrom: string | undefined
/** Everything the tab reads from its file's workspace: once when both the first draw and the bind are over, and each time the
 *  tab goes from not bound to bound, since what ran in between was refused, or to another worker. */
async function loads() {
  const r = review
  if (!r || !drawn || binding) return
  const restarted = loadedFrom !== undefined && loadedFrom !== (waits.now() ?? '')
  loaded = true
  loadedFrom = waits.now() ?? ''
  const no = opens
  const file = keptFile()
  const catchup = bindingDisk
  const filling = loadDiff(true, catchup)
  const currentFile = () => no === opens && keptFile() === file && catchup === bindingDisk
  if (file) void Promise.resolve(catchup ?? true).then((confirmed) => {
    if (confirmed && currentFile()) return recallSubmission(file, () => (currentFile() ? review : undefined), (next) => (setReview(next), flash(textOf(coded('handoff.recalled')), 8000)), filling).then(render)
  })
  statusSent = '' // the worker takes a report only from a bound tab
  dropFailedChecks()
  if (bound) {
    cursor?.bound()
    void recoverBoxes(r)
  }
  lookAgain()
  skills.sessionLooked()
  hub.confirmPicker()
  if (bound || r.github) hub.sync(r, restarted ? 'all' : bound ? 'failed' : undefined) // a refused tab's banner says it once
  checksSeenAt = r.checks?.at
  void refreshChecks('restore')
  await Promise.all([naming, r.previous && namingMoves.get(r.previous)])
  if (no !== opens) return
  await loadSeen(r)
  render()
  void refreshChanges()
}
/** What is kept of a review moving to the id it just got (adoptKept): nothing is read under that id before. */
let naming: Promise<void> = Promise.resolve()
// A successor draws at once, but loads its change list after its predecessor's seen state moves.
const namingMoves = new Map<string, Promise<void>>()
/** The review on screen got its id (`r`): its view, cost and seen state go on under it. `was`: its view then, if that is kept. */
async function keepNamed(r: Review, was: string) {
  const no = opens
  await naming
  if (no !== opens) return
  const saved = await stored(viewKey(r), openWait()).catch((e: unknown) => void console.warn('view state not read under the new id', e))
  if (no !== opens) return
  const touched = was !== JSON.stringify(prefs)
  // One that another tab keeps under this id already is taken, never written over.
  if (was && (saved === null || (saved && !touched))) {
    prefsKey = viewKey(r)
    if (saved) setPrefs(viewOf(r, saved))
    else if (touched) savePrefs()
  }
  await loadCost(r)
  if (loaded) await loadSeen(r)
  render()
  void refreshChanges()
}
let opens = 0
/** The one deadline of an opening, also when the review gets its id meanwhile. */
let opening: AbortSignal | undefined
let shownOnce = false
/** During a return's first draw: the place it goes back to. */
let comingBack: Scroll | undefined
/** The first draw (again after a text that did not parse, or when the file holds `another` review): the person's view state
 *  first, then the newest text that came. */
async function open(r: Review, another = false) {
  documentPending = true
  const no = ++opens
  const wait = (opening ??= openWait())
  let warming = true
  const current = () => no === opens && warming
  // The file still opens if Orca takes longer to bind the tab than to paint its document.
  const warm = within(AbortSignal.any([wait, AbortSignal.timeout(750)]), () => Promise.all([hub.warm(r, current).then(() => { if (current()) void refreshChecks('peek') }), hub.warmPicker(r, current)]))
    .catch(() => {}).finally(() => (warming = false))
  const cost = within(wait, () => naming).catch(() => {}).then(() => (no === opens ? loadCost(r, wait) : undefined))
  await Promise.all([loadPrefs(r, () => no === opens, wait), cost, warm])
  const ready = () => {
    if (no !== opens || !review) return
    documentPending = false
    drawOpen(another)
    sayUnread()
    if (missed) flash(t('toast.opening'), 4000)
    const kept = looks.splice(0)
    forgetPresses()
    for (const e of kept) document.body.dispatchEvent(new KeyboardEvent('keydown', e))
  }
  if (no !== opens) return
  opening = undefined // all is read: the text may take longer
  if (!waitsForText(ready)) ready()
}
function showCurrentFileCode() {
  const finding = current()
  if (!review || !finding) return
  previewReview(review)
  if (!fileViews.hasPick(finding.file)) showFileCode(finding.file)
}
function drawOpen(another: boolean) {
  if (!review) return
  drawn = true
  if (leftBox) {
    ;({ mode, draft } = leftBox)
    leftBox = undefined
    putAside()
  }
  const first = !shownOnce
  shownOnce = true
  const returning = !!prefs.lastFocused
  // A tab left a while ago: the agent may have moved things since, so the current finding is shown instead.
  const kept = !!prefs.scroll && Date.now() - prefs.scroll.at < RESTORE_MAX_MS
  if (first || another) {
    cancelFarTravel()
    returned = returning || !!prefs.scroll
    const fixes = orderFindings(review).filter(fixPending) // these still wait for the person
    if (!current() && returning && !undecided() && fixes.length && !fixes.some((f) => prefs.fixShown?.[fixKey(f)] !== undefined)) {
      // The first return goes to the fix; from then on the card and the place are as the tab was left.
      const fix = fixes.find((f) => f.id === prefs.lastFocused) ?? fixes[0]
      currentId = prefs.lastFocused = fix.id
      prefs.closed = false
      prefs.fixShown = { [fixKey(fix)]: fix.file }
      delete prefs.scroll
      savePrefs()
    } else if (!current() && prefs.closed && undecided() && prefs.scroll && !kept) {
      prefs.closed = false // the place is not put back: the last finding is shown instead
      savePrefs()
    } else if (!current() && prefs.closed) {
      onFile = true
      const last = review.findings.find((f) => f.id === prefs.lastFocused)
      if (last) currentLine = { file: last.file, line: last.endLine ?? last.line } // where ⇧J/⇧K go on from
    }
    // The same review under another id keeps the finding in view.
    if (!current() && !onFile) currentId = review.findings.some((f) => f.id === prefs.lastFocused) ? prefs.lastFocused : orderFindings(review)[0]?.id
    showCurrentFileCode()
    settleUntil = performance.now() + 1500
  }
  const back = (first || another) && kept ? prefs.scroll : undefined
  if (first && prefs.history && !(kept && reopenHistory(prefs.history))) keepHistory()
  comingBack = back
  draw()
  comingBack = undefined
  if (back) restoreScroll(back)
  // One move to the finding before the first frame: a large review can take longer to draw than the settling lasts. Not where the last review was scrolled to.
  else if (first || another) (diffEl.scrollTop = 0), scrollToCurrent('auto')
  // A PR opened by URL names its PR; a checkout review needs its workspace first (loads).
  if (review.github) hub.sync(review)
  cursor?.signal({ kind: 'review-opened', returning })
  void loads() // or when the bind ends
}
function draw() {
  if (!review || !drawn || waitsForText(draw)) return
  // An outside update took the current finding away: a dismiss begun on it ends, like moving on with J/K.
  if (!current() && !onFile) {
    currentId = orderFindings(review)[0]?.id
    showCurrentFileCode()
    if (mode.kind === 'dismiss') putAside()
  }
  const walked = walk
  render()
  // It took the walkthrough's finding or its steps: the diff is back, at the card the keys act on.
  if (walked && !walk && currentId) scrollToCard(currentId)
  // The others stay as they are: their Discard buttons are on screen.
  const now = later.filter(lands)
  for (const x of now) later.splice(later.indexOf(x), 1), x.write()
  if (now.some((x) => x.asked)) render() // no longer unsent
}
/** A text from Orca: the tab's first, or an outside write. Taken at once, so texts are shown in the order they came and the
 *  person's next action never goes on an older one. `same`: the text already on screen (a write that changed nothing):
 *  everything but the redraw. */
export const reload = pendingActions(render)
export function reloadDisk() {
  if (!review || submitting()) return
  void reload.run('disk', async () => {
    const shown = review!
    const { text, backup } = await whole('review.reload', { title: shown.title, findingIds: shown.findings.map((f) => f.id), ...(shown.id ? { id: shown.id } : {}), draft: serializeReview(shown) })
    if (review !== shown || submitting()) return
    await revertToDisk(docApi, text)
    if (review === shown) {
      const resume = bindingDisk && docApi.value.ok
      if (resume) bindingDisk = undefined
      show(docApi.value)
      if (resume) void loads()
    }
    if (backup) flash(t('sync.backup', { path: backup }), 10000)
  })
}
let prLauncher: Promise<boolean> | undefined
function show(result: ParseResult, same = false) {
  if (!result.ok) {
    if (review) return markDiskChanged()
    cursor?.left()
    review = undefined
    document.title = 'Verdict'
    drawn = loaded = false
    const no = ++opens // a first draw on its way shows nothing
    documentPending = true
    const { text, errors } = result
    const error = async () => {
      let emptyLauncher = false
      if (text === '') {
        try {
          emptyLauncher = await (prLauncher ??= frameRequest('gh.isPrLauncher', {}).catch((e: unknown) => {
            prLauncher = undefined
            throw e
          }))
        } catch (e) {
          if (no !== opens) return
          documentPending = false
          forgetPresses()
          shownReview = undefined
          return renderError([textOf(why(e))], () => show(docApi.value))
        }
      }
      if (no !== opens) return
      documentPending = false
      forgetPresses()
      shownReview = undefined
      const isCommit = isCommitTab(text)
      if (!emptyLauncher && !isCommit && !welcomeWorkspace(text) && !isPrForm(text)) return renderError(errors)
      clearHeader()
      clearBar()
      // The form covers the page, whose own <main> is still there: render() gives it back.
      coverPage(true)
      workspaceToastSlot.inert = false // these pages have no bar: a failure is said there
      closeOpenForm()
      if (isCommit) {
        const tab = commitTab(text)
        return void (tab.isConnected || drawSlot(slots.overlay, jsx(Own, { el: tab })))
      }
      const form = hub.openForm(emptyLauncher ? '{}' : text), was = slots.overlay.firstElementChild?.className
      drawSlot(slots.overlay, jsx(Own, { el: form }))
      if (form.matches('.overlay') && form.className !== was) appearDialog(form, form.querySelector<HTMLElement>('.gh-open') ?? undefined)
      return
    }
    return void (waitsForText(error) || error())
  }
  closeOpenForm()
  for (let i = later.length - 1; i >= 0; i--) {
    const x = later[i]
    if (x.unknown && sameReview(x.of, result.review) && result.review.findings.some((f) =>
      f.id === x.asked?.id && f.explain?.requests.some((q) => q.id === x.asked?.request)
    )) later.splice(i, 1)
  }
  diskChanged = false
  const firstLoad = !review
  // An outside write took the place of lines this tab had read in (merge.ts keeps the file's diff when the tab's cannot hold its findings): read again.
  const had = new Set(review?.files.flatMap((f) => (f.hunks ? [f.path] : [])))
  const dropped = result.review.files.some((f) => !f.hunks && had.has(f.path))
  const was = review
  // A submission on its way is not in Orca's buffer: it is merged in here, and goes to the buffer only if it fails (submissionBack).
  // Once the disk holds it, what the person did since goes there as any unsaved edit.
  let next = withSubmission(result.review, was)
  const merged = next !== result.review
  // A clean tab takes the disk's review without Orca's merge: its places follow the new diff by the same merge (src/merge.ts),
  // a file listed without its lines once loadDiff read them (held). A dirty tab's was merged already (editor/sync.ts).
  if (was && !same && !merged && sameReview(was, next) && !mergedHere.has(result) && diffSource(was) !== diffSource(next)) next = mergedWith(was, next, was)
  // Only a carry that moved something makes the tab differ from the file.
  if (next !== result.review && serializeReview(next) === serializeReview(result.review)) next = result.review
  review = next
  pendingMoved = undefined
  reviewMoved?.()
  const before = was
  if (before) followReview(before, review)
  if (next !== result.review && !(merged && submitting())) docApi.change({ ok: true, review: next })
  // The places the tab alone holds (GitHub drafts, question cards) follow the new diff, as merge.ts moved the saved ones.
  hub.adopted(before ?? review, review)
  // Reading repaired the file (duplicate ids merged or renamed, live steps lifted): write the repaired review back, once.
  if (result.repaired?.length) console.warn(`review-tour: repaired the review file: ${result.repaired.join('; ')}`)
  if (result.repaired?.length) docApi.change({ ok: true, review })
  // Another review in the file (a new round): the old one's view state is saved, its own is read.
  // The same one with the id our first write gave it (mcp/tools.ts updateReview): what is kept of it goes along, and it stays on screen.
  const named = !!before && !before.id && !!review.id && sameReview(before, review)
  const another = !!before && !named && (before.id !== review.id || !sameReview(before, review))
  if (another) came = undefined
  if (!same || came) askCame() // the same text is the tab's own edit, saved: a decision that came may be another one now
  if (another) {
    mapArrival = undefined
    setRoom('')
    if (prefsTimer) writePrefs()
    prefsKey = ''
    opening = undefined
    naming = Promise.resolve() // the move of the one before goes on by itself
    early.clear()
    drawn = loaded = false
    selected = new Set()
    cursor?.left()
  }
  // Found while the first frame draws (it can scan every workspace). A refused tab, or one whose bind is on its way with an
  // older text, is bound with this one: the write it had not shown, or the person's fix. After `drawn`: a refused tab draws
  // here, and another review is drawn only once its ledger and view state are (open).
  if (!bound) void bindHome(review, !!(refusal || binding))
  if (named) {
    if (prefsTimer) writePrefs()
    const was = prefsKey && JSON.stringify(prefs)
    prefsKey = '' // the old name's key goes; the new one's is read first
    const id = review.id!
    const move = naming = adoptKept(review, before).finally(() => {
      if (namingMoves.get(id) === move) namingMoves.delete(id)
    })
    namingMoves.set(id, move)
    if (drawn && !firstLoad) void keepNamed(review, was)
  }
  if (firstLoad || another || (named && !drawn)) return void open(review, another)
  if (!drawn) return // the first draw is on its way, and shows this text
  if (!same) {
    const finding = current()
    const answer = finding && latestAgentAnswer(finding)
    const row = answer && answer.requestId && document.querySelector(`.question-response[data-question="${CSS.escape(answer.requestId)}"]`)?.getBoundingClientRect()
    const viewport = diffEl.getBoundingClientRect()
    if (answer && answer.requestId && row && row.bottom > viewport.top && row.top < viewport.bottom &&
        document.visibilityState === 'visible' && document.hasFocus() && delta().answered.includes(finding.id))
      lookAt({ kind: 'finding', id: finding.id })
    draw()
  }
  if (review.github || (loaded && bound)) hub.sync(review)
  if (!loaded) return // loads reads it all, this text's too
  loadDiff(dropped)
  void refreshChanges()
  // The agent reported checks: GitHub's are read again (at most every 30 s).
  if (review.checks?.at !== checksSeenAt) {
    checksSeenAt = review.checks?.at
    if (Date.now() - (gh?.at ?? 0) >= 30_000) void refreshChecks()
  }
}

wireSymbols()
wireHistory()
wireCommitTab()
wireTips()
bindKeys()

// ---- Orca wiring ----
type Typography = { cssFontFamily: string; fontSize: number; lineHeight: number; fontLigatures: boolean; wordWrap: 'on' | 'off' }
function applyTypography(t: Typography) {
  // Orca's editor settings are Monaco's own, so they pass through as they are.
  typography = { fontFamily: t.cssFontFamily, fontSize: t.fontSize, lineHeight: t.lineHeight, fontLigatures: t.fontLigatures, wordWrap: t.wordWrap }
  const root = document.documentElement.style
  root.setProperty('--code-font', t.cssFontFamily)
  root.setProperty('--code-size', `${t.fontSize}px`)
  document.documentElement.classList.toggle('wrap', t.wordWrap === 'on')
  walkEditor?.updateOptions(typography)
  render()
}
await cssLoaded
applyTheme()
orca.on('theme', () => {
  applyTheme()
  setLocale(orca.locale)
  document.documentElement.lang = locale()
  render()
})
addEventListener('focus', checkLocale)
setInterval(checkLocale, 2000)
await typographyRead
if (firstTypography) applyTypography(firstTypography)
orca.on('editor.typography.changed', applyTypography)
onFrame('review.finish', () => {
  if (slots.overlay.querySelector('.gh-submit:not(.keys-win)')) return // GitHub's submit and merge dialogs stay over it
  if (!beforePress()) endComposing(), review && openFinish()
})
onFrame('review.rebind', () => {
  bound = false // the worker just refused a request of this tab: `loads` again once it is bound
  void rebind()
})
let syncingAnswers = false
let queuedAnswer: { file: string; tag: string } | undefined
onFrame('review.diskChanged', ({ tag }) => void syncDisk(tag))
export async function syncDisk(tag?: string, quiet = false): Promise<boolean> {
  if (tag && diskTags().includes(tag)) return true
  if (syncingAnswers) {
    if (tag && boundFile) queuedAnswer = { file: boundFile, tag }
    return false
  }
  if (!boundFile || !review || submitting()) return !quiet && markDiskChanged(), false
  const file = boundFile
  syncingAnswers = true
  try {
    const shown = review
    const before = diskTags()[0]
    const { text } = await whole('review.reload', { title: shown.title, findingIds: shown.findings.map((f) => f.id), ...(shown.id ? { id: shown.id } : {}) })
    if (!review || !sameReview(shown, review) || boundFile !== file || submitting()) return false
    if (tag && diskTags().includes(tag)) return true
    if (review !== shown || diskTags()[0] !== before) {
      if (tag) queuedAnswer ??= { file, tag }
      return false
    }
    if (queuedAnswer?.file === file && queuedAnswer.tag !== textTag(text)) return false
    const updated = await acceptDiskUpdate(docApi, text, shown, { cleanOnly: quiet, pending: (f) => pendingAgentRequests(f).map(({ request }) => request) })
    if (updated && review === shown) {
      show(updated)
      return true
    }
    if (tag && diskTags().includes(tag)) return true
    if (!quiet) markDiskChanged()
  } catch {
    if (!quiet) markDiskChanged()
  } finally {
    syncingAnswers = false
    const queued = queuedAnswer
    queuedAnswer = undefined
    if (queued && boundFile === queued.file) void syncDisk(queued.tag)
  }
  return false
}
onFrame('review.reloadDisk', () => { markDiskChanged(); reloadDisk() })
onFrame('review.focusNext', () => {
  if (beforePress()) return
  endComposing()
  typed = undefined // the person's own command
  const f = current()
  const next = f && !f.decision ? f : panel.after(lastId())[0]
  if (next) focusFinding(next.id)
})
onFrame('explain.live', ({ requestId, answer, step, progress }) => {
  if (progress) {
    if (live?.requestId === requestId) setLive({ ...live, progress: [...(live.progress ?? []), progress].slice(-4) }), render()
    return
  }
  addLive(requestId, { ...(answer ? { answer } : {}), ...(step ? { step } : {}) })
})
// Width changes (window, list toggled) re-lay the editors; done a frame later so layout never loops.
let resizeFrame = 0
let laidOutWidth = innerWidth
let laidOutDiffWidth = 0
let resizeVersion = 0
function resumeMoved() {
  const pending = pendingMoved
  if (!pending) return
  if (performance.now() >= pending.expires) {
    pendingMoved = undefined
    return
  }
  if (!innerWidth || !diffEl.clientWidth || !diffEl.clientHeight || resizeFrame
    || laidOutWidth !== innerWidth || laidOutDiffWidth !== diffEl.clientWidth) return
  pendingMoved = undefined
  jumpToMoved(pending.path, pending.side, pending.line, pending.label, undefined, { pressed: pending.expires - 6000, origin: pending.origin })
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) reviewMoved?.()
  else resumeMoved()
})
let wasHidden = false
const diffResize = new ResizeObserver(() => {
  endFold(true)
  cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0
    endCardMotion()
    // Orca hid the tab (display:none, 0 wide): keep the last layout, and the place, for when it shows again.
    if (!innerWidth) return void ((wasHidden = true), resumeMoved(), hideTypeHover(), composed(), released())
    sayUnread()
    const roomy = splitRoom()
    if (review && (listState().collapsed !== document.body.classList.contains('list-collapsed') ||
      [...sections].some(([path, s]) => s.editor && !s.host.hidden && !undrawn.has(path) && (s.split || !!s.narrow) !== (roomy && prefersSplit(path))))) render()
    for (const [path, s] of sections) if (!undrawn.has(path)) fitHeight(s) // the others get it as they are drawn
    if (undrawn.size && !diffEl.style.opacity) (drawSeen(putBack), drawRest()) // they stop while there is no width
    if (!walkEl.hidden) layoutWalk()
    if (wasHidden) {
      if (!restore) putBack(shownAt)
      hub.resume()
    }
    // Monaco draws a new scroll position a frame late. Also without wasHidden: a hidden webview keeps its width and only stops its frames.
    for (const [path, s] of sections) {
      if (!s.editor || s.host.hidden || !inView(path)) continue
      syncScroll(s)
      s.editor.getModifiedEditor().render(true)
      if (s.split) s.editor.getOriginalEditor().render(true)
    }
    wasHidden = false
    laidOutWidth = innerWidth
    laidOutDiffWidth = diffEl.clientWidth
    resizeVersion++
    resumeMoved()
    if (diffEl.clientHeight && resumeFarTravel) {
      const resume = resumeFarTravel
      resumeFarTravel = undefined
      resume()
    }
  })
})
diffResize.observe(document.body)
diffResize.observe(diffEl)

/** What the cursor may point at in code: each file's diff sides, or the walkthrough's file. */
export function codeViews(): CodeView[] {
  const views: CodeView[] = []
  if (walk) {
    if (!walkEditor || !walkStop || !walkAtShownStop()) return views
    const lines = walkEditor.getModel()?.getLineCount() ?? 0
    const id = (n: number) => (n <= lines ? n : undefined) // a file that could not be read shows a message instead of its lines
    views.push({ path: walkStop.path, side: walkStop.ref === 'base' ? 'old' : 'new', editor: walkEditor, toModel: id, fromModel: id })
    return views
  }
  for (const [path, s] of sections) {
    if (!s.editor || s.host.hidden) continue
    const sides = s.sides
    const whole = { path, editor: s.editor.getModifiedEditor(), toModel: (n: number) => modelLine(sides, n), fromModel: (m: number) => sides.newNos[m - 1] || undefined, hides: (from: number, to: number) => standIns(s, 'new', from, to).length > 0 }
    if (s.section.classList.contains('deleted')) views.push({ ...whole, side: 'old' })
    views.push({ ...whole, side: 'new' })
    if (!s.split && !s.section.classList.contains('deleted')) views.push({ ...whole, side: 'old',
      toModel: (n) => sides.pairs.find(([o]) => sides.oldNos[o - 1] === n)?.[1],
      fromModel: (m) => sides.oldNos[(sides.pairs.find(([, n]) => n === m)?.[0] ?? 0) - 1] })
    if (s.split) views.push({ path, side: 'old', editor: s.editor.getOriginalEditor(), toModel: (n) => sides.oldNos.indexOf(n) + 1 || undefined, fromModel: (m) => sides.oldNos[m - 1] || undefined, hides: (from, to) => standIns(s, 'old', from, to).length > 0 })
  }
  return views
}
function diffModelLine(section: Section, ref: Extract<AnchorRef, { kind: 'lines' }>) {
  if (ref.side === 'new') return modelLine(section.sides, ref.line)
  if (section.split && !section.section.classList.contains('deleted')) return section.sides.oldNos.indexOf(ref.line) + 1 || undefined
  const file = review?.files.find((f) => f.path === ref.path)
  return file && anchorLine(shownFile(file), 'LEFT', ref.line)
}

/** The cursor's lazy targets: a file with no findings starts collapsed (no editor) and focus mode
 *  folds unchanged lines; a guide to such lines opens or unfolds them first. Render is deferred a
 *  frame so this is safe to call while the cursor draws. Returns the file's section meanwhile. */
function ensureTarget(ref: AnchorRef): HTMLElement | null {
  if (ref.kind !== 'lines' || walk) return null
  const s = sections.get(ref.path)
  if (!s) return null
  if (!s.editor || s.host.hidden) {
    if (!expanded.has(ref.path)) {
      openFileSection(ref.path)
      requestAnimationFrame(() => render())
    }
  } else if (openForm(ref.path, ref.side, ref.line, ref.endLine)) {
    requestAnimationFrame(() => (holdDiff(), render())) // nobody pressed anything: the code being read stays
  } else if (focusMode) {
    // Moving Monaco's caret onto a folded line makes the diff editor unfold it.
    const old = ref.side === 'old' && s.split && !s.section.classList.contains('deleted')
    const m = diffModelLine(s, ref)
    if (m) (old ? s.editor.getOriginalEditor() : s.editor.getModifiedEditor()).setPosition({ lineNumber: m, column: 1 })
  }
  return s.section
}
/** A deleted row of a unified diff: its anchor is the line before the deletion, not the row. */
const inDeletedZone = (file: ReviewFile, side: DiffSide, line: number) => !(splitRoom() && isSplit(file.path)) && oldAnchor(file, side, line) !== undefined
async function jumpToAnswerRef(place: CitationPlace, source: Review) {
  if (!review || !shows(source)) return
  cancelAnswerJump()
  const jump = answerJump
  const read = (error?: string) => {
    const id = `${place.path}:${place.line}`
    openAnswerWalk(id, id, [{ ...place, id, kind: 'code' }], source, error)
  }
  if (place.preferred) {
    const exact = await readCitation(place, source)
    if (jump !== answerJump || !shows(source)) return
    if (exact.error && !exact.matches) return read(exact.error)
    if (exact.preferred && exact.path && exact.ref) place = { path: exact.path, ref: exact.ref, line: place.line, note: place.note }
  }
  if (place.unconfirmed) return read()
  const unchanged = () => review && diffSource(source) === diffSource(review)
  if (!unchanged()) return read()
  if (place.verification) {
    const { text } = await readCitation(place, source)
    if (jump !== answerJump || !shows(source)) return
    if (!unchanged() || !verifyPlace({ ...place, ...place.verification }, text).ok) return read()
  }
  let file = review.files.find((f) => f.path === place.path)
  if (!file) {
    const { path, ref, matches } = await readCitation(place, source)
    if (jump !== answerJump || !shows(source)) return
    // One of several: the reader says so and offers the others.
    if (matches || !unchanged()) return read()
    if (path) place = { ...place, path, ref: ref ?? place.ref, resolveSuffix: undefined, deletedFallback: undefined }
    file = review?.files.find((f) => f.path === path)
  }
  if (!file || !showInDiff(file, place.ref, place.line)) read()
}
/** Goes to a line in the diff; false when the diff does not show it, or not at a place of its own. */
export function showInDiff(file: ReviewFile, ref: CodeRef, line: number): boolean {
  const side = ref === 'base' ? 'LEFT' : 'RIGHT'
  if (anchorLine(file, side, line) === undefined || inDeletedZone(file, side, line)) return false
  showLine(file.path, side === 'LEFT' ? 'old' : 'new', line)
  return true
}
/** Shows a line of the diff, in front of the walkthrough; `mark`: seen for a moment; `row`: a removed line of a unified view itself, not the line it follows. */
export function showLine(path: string, side: 'old' | 'new', line: number, mark = false, row = false) {
  openLine(path, side, line)
  revealTarget({ kind: 'lines', path, side, line, endLine: line }, mark, row, true)
}
/** The same for a removed line of a unified view too, with the way there to see (glideTo). */
export function travelToLine(path: string, side: 'old' | 'new', line: number, arriving: (at: LineAt) => void, moved?: MovedTravel) {
  const ref = { kind: 'lines' as const, path, side, line, endLine: line }
  const source = review
  const head = (r?: Review) => r?.github?.headSha ?? readHead(r?.repo)
  const revision = head(source)
  const open = () => {
    const section = moved && !walk ? sections.get(path) : undefined
    if (section && !section.host.hidden && (undrawn.has(path) || (section.diffed && !section.stale))
      && !showFileCode(path) && !openForm(path, side, line)) {
      hub.closeWide()
      endRestore()
      currentLine = { file: path, line }
    } else openLine(path, side, line)
    if (moved && undrawn.has(path)) redrawFile(path)
    ensureTarget(ref)
  }
  const ready = () => {
    const at = lineAt(ref, true)
    return at?.s.diffed && !at.s.stale ? at : undefined
  }
  leaveReadingPlace()
  if (!moved) {
    open()
    return glideTo(() => {
      const at = ready()
      return at && scrollFor(at.s, at.top())
    }, () => arriving(lineAt(ref, true)!))
  }

  travelling?.()
  const taken = new AbortController()
  let picture: ReturnType<NonNullable<MovedTravel['picture']>>
  let frozen = false
  let arriveOnly = false
  let animated = false
  let rendered: { top: number; layout: number; editor: LineAt['s']['editor'] } | undefined
  let frame = 0
  const landUntil = moved.pressed + 6000
  // Reserve one frame to reveal the prepared scene.
  const revealBy = moved.pressed + 110
  const { overflowAnchor, opacity } = diffEl.style
  const clean = () => {
    picture?.cleanup()
    picture = undefined
    if (!frozen) return
    diffEl.style.overflowAnchor = overflowAnchor
    diffEl.style.opacity = opacity
    frozen = false
  }
  const cancel = () => {
    clean()
    taken.abort()
    cancelAnimationFrame(frame)
    if (travelling === cancel) travelling = undefined
    if (reviewMoved === interrupt) reviewMoved = undefined
  }
  travelling = cancel
  reviewMoved = interrupt
  const valid = () => !!review && !!source && sameReview(source, review) && revision === head(review)
  const selector = `[data-anchor="${CSS.escape(moved.label)}"]`
  const target = () => {
    const at = ready()
    if (!at || walk || diffEl.hidden || !diffEl.clientHeight) return
    let button = at.s.host.querySelector<HTMLElement>(selector)
    if (!button) {
      showMoves(path)
      button = at.s.host.querySelector(selector)
    }
    const row = button?.closest<HTMLElement>('.moved-title')
    if (!row || !button) return
    const top = at.s.track.getBoundingClientRect().top + parseFloat(row.style.top)
    const want = screenTop === undefined
      ? scrollFor(at.s, top, row.offsetHeight)
      : diffEl.scrollTop + top - Math.min(screenTop, diffEl.getBoundingClientRect().bottom - row.offsetHeight)
    return { at, button, to: Math.max(0, Math.min(Math.round(want), diffEl.scrollHeight - diffEl.clientHeight)) }
  }
  const scroll = ({ at, to }: NonNullable<ReturnType<typeof target>>) => {
    if (rendered && rendered.editor === at.s.editor && rendered.layout === resizeVersion && rendered.top === to && diffEl.scrollTop === to) return
    diffEl.scrollTop = to
    syncScroll(at.s)
    const old = at.s.editor!.getOriginalEditor()
    // A zero-width original editor contributes no visible gutter.
    if (at.s.split || old.getDomNode()?.getBoundingClientRect().width) old.render(true)
    at.s.editor!.getModifiedEditor().render(true)
    rendered = { top: diffEl.scrollTop, layout: resizeVersion, editor: at.s.editor }
  }
  const later = (fn: FrameRequestCallback) => { frame = requestAnimationFrame(fn) }
  const waitToLand = () => {
    if (!innerWidth || !diffEl.clientWidth || !diffEl.clientHeight || document.hidden) {
      cancel()
      pendingMoved = { path, side, line, label: moved.label, expires: landUntil, origin: moved.origin }
    } else later(() => finish())
  }
  const finish = (prepared?: NonNullable<ReturnType<typeof target>>) => {
    clean()
    if (!valid() || walk || performance.now() > landUntil) return cancel()
    try {
      if (resizeFrame || laidOutWidth !== innerWidth || laidOutDiffWidth !== diffEl.clientWidth) return waitToLand()
      const place = prepared ?? target()
      if (!place) return waitToLand()
      scroll(place)
      const button = place.button
      button.closest<HTMLElement>('.moved-title')!.style.visibility = ''
      const view = diffEl.getBoundingClientRect(), box = button.getBoundingClientRect()
      if (!box.height || box.top < view.top || box.bottom > view.bottom) {
        screenTop = undefined
        return waitToLand()
      }
      if (!animated) arriving(place.at)
      cancel()
      button.focus({ preventScroll: true })
      moved.done()
    } catch (error) {
      cancel()
      console.warn('Could not reach moved code', error)
    }
  }
  function interrupt() {
    if (!valid()) return cancel()
    if (travelling !== cancel) return
    arriveOnly = true
    cancelAnimationFrame(frame)
    clean()
    if (document.hidden) finish()
    else waitToLand()
  }
  let screenTop: number | undefined
  try {
    try {
      if (performance.now() <= revealBy - 17) picture = moved.picture?.()
      screenTop = picture?.screenTop
    } finally {
      open()
    }
  } catch (error) {
    console.warn('Could not prepare moved code', error)
    interrupt()
  }
  if (taken.signal.aborted) return
  for (const type of ['keydown', 'wheel', 'pointerdown', 'click', 'resize'] as const) {
    addEventListener(type, (e) => {
      interrupt()
      if (e instanceof KeyboardEvent && e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }, { capture: true, passive: type !== 'keydown', signal: taken.signal })
  }
  const cover = () => {
    picture!.cover()
    frozen = true
    diffEl.style.overflowAnchor = 'none'
    diffEl.style.opacity = '0'
  }
  const step = (now: number) => {
    if (!valid() || now - moved.pressed > 6000) return cancel()
    if (!picture || document.hidden || !innerWidth || !diffEl.clientWidth || !diffEl.clientHeight) return finish()
    try {
      const place = target()
      if (!place || resizeFrame || laidOutWidth !== innerWidth || laidOutDiffWidth !== diffEl.clientWidth) return later(step)
      if (performance.now() > revealBy - 17) return finish(place)
      const title = place.button.closest<HTMLElement>('.moved-title')!.style
      // Only with time to spare: late colours are better than no movement.
      if (performance.now() < revealBy - 60) colourTo(place.at.s, parseFloat(title.top) + parseFloat(title.getPropertyValue('--block')))
      cover()
      scroll(place)
      const paint = picture.prepare(place.at.s)
      if (!paint || performance.now() > revealBy) return finish(place)
      const start = performance.now()
      animated = true
      const move = (time: number) => {
        if (!valid()) return cancel()
        try {
          const part = Math.max(0, Math.min(1, (time - start) / TRAVEL_MS))
          paint(part)
          later(part === 1 ? () => finish() : move)
        } catch (error) {
          console.warn('Could not animate moved code', error)
          interrupt()
        }
      }
      later(() => {
        const time = performance.now()
        if (time > revealBy) {
          animated = false
          return finish()
        }
        diffEl.style.opacity = opacity
        move(time)
      })
    } catch (error) {
      console.warn('Could not prepare moved code', error)
      interrupt()
    }
  }
  if (!arriveOnly) later(step)
}
function openLine(path: string, side: 'old' | 'new', line: number) {
  showFileCode(path)
  hub.closeWide()
  leaveWalk()
  endRestore() // nor may an opening's settling scroll back from there
  unfold(path)
  openForm(path, side, line)
  openFileSection(path)
  currentLine = { file: path, line }
  render()
}
export type LineAt = NonNullable<ReturnType<typeof lineAt>>
/** Where a line is in the editor that shows it, `old` when that is the old side's. `row`: a removed line of a unified view itself, not the line it follows. */
function lineAt(ref: Extract<AnchorRef, { kind: 'lines' }>, row: boolean) {
  const s = sections.get(ref.path)
  if (!s?.editor || s.host.hidden) return
  const old = ref.side === 'old' && (s.split || row) && !s.section.classList.contains('deleted')
  const m = old && row ? s.sides.oldNos.indexOf(ref.line) + 1 : diffModelLine(s, ref)
  const ed = old ? s.editor.getOriginalEditor() : s.editor.getModifiedEditor()
  return m ? { s, ed, m, old, top: () => s.track.getBoundingClientRect().top + ed.getTopForLineNumber(m) } : undefined
}
export function markLine(ed: monaco.editor.ICodeEditor, m: number, size = 1) {
  const line = ed.createDecorationsCollection([{ range: { startLineNumber: m, startColumn: 1, endLineNumber: m + size - 1, endColumn: 1 }, options: { isWholeLine: true, className: 'shown-line' } }])
  setTimeout(() => line.clear(), 3000) // a far file takes over a second to scroll to
}
function revealDiffZone(path: string, target: () => HTMLElement | null, height: (target: HTMLElement, top: number) => number, then?: () => void) {
  leaveReadingPlace()
  cancelFarTravel()
  cancelAnswerJump()
  const jump = answerJump
  const source = review
  if (!source) return
  const deadline = performance.now() + DIFF_ZONE_WAIT
  const still = stillness(80, 1000)
  endRestore()
  // While we aim, the browser's scroll anchoring would correct for the same growth a second time.
  diffEl.style.overflowAnchor = 'none'
  let moving = true
  const anchored = () => { if (jump === answerJump && !moving) diffEl.style.overflowAnchor = '' }
  const arrived = () => { moving = false; anchored(); then?.() }
  let y: number | undefined
  let top = 0
  let placing = false
  const here = () => jump === answerJump && shows(source) && !!review && selectionHead(review) === selectionHead(source) && !walk
  const place = () => {
    if (placing || !here()) return
    const section = sections.get(path)
    const element = target()
    if (!section || !element) return
    placing = true // drawing it can change a height, which asks for this again
    const at = scrollToZone(section, element, (top) => height(element, top), y)
    placing = false
    if (at === undefined) return
    y ??= at
    top = diffEl.scrollTop
    const box = element.getBoundingClientRect()
    return `${box.top}:${box.height}:${diffEl.scrollHeight}`
  }
  const reveal = () => {
    if (jump !== answerJump) return
    if (!here() || (y !== undefined && !target())) return cancelAnswerJump()
    const now = performance.now()
    const at = place()
    if (at !== undefined) {
      // Scrolled since by something that sends no input here (a screen reader): the thread is not held any more.
      holdZone = (was) => {
        if (was !== top) return
        diffEl.style.overflowAnchor = 'none'
        place()
        requestAnimationFrame(() => requestAnimationFrame(anchored)) // once this growth is laid out
      }
      if (still(at, now)) return arrived()
    }
    if (now < deadline) requestAnimationFrame(reveal)
    else arrived()
  }
  requestAnimationFrame(reveal)
}
/** `opened`: what opens with the line. It is on screen too, behind a deleted run also where the line then is not. */
function revealTarget(ref: AnchorRef, mark = false, row = false, far = false, opened?: () => Element | null) {
  if (restore?.waiting) endRestore()
  if (ref.kind === 'element') {
    const el = document.querySelector(`[data-anchor="${CSS.escape(ref.id)}"]`)
    if (!el) return
    const behavior = scrollBehavior()
    const off = offPlace(el)
    if (!off) return el.scrollIntoView({ block: 'center', behavior })
    const [box, view] = [el.getBoundingClientRect(), diffEl.getBoundingClientRect()]
    return diffEl.scrollBy({ top: box.top + off + box.height / 2 - view.top - diffEl.clientHeight / 2, behavior })
  }
  if (ref.kind !== 'lines') return
  far ||= !opened && undrawnBefore(ref.path)
  drawAround(ref.path)
  const behavior = scrollBehavior()
  if (walk && walkEditor) return walkEditor.revealLinesInCenter(ref.line, ref.endLine, behavior === 'smooth' ? 0 : 1)
  const hidden = openForm(ref.path, ref.side, ref.line, ref.endLine)
  const wasPreview = showFileCode(ref.path)
  if (unfold(ref.path) || hidden || wasPreview) render() // the person asked to go there
  ensureTarget(ref)
  // A frame later: a file just opened has its editor, unfolded lines have their height.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const s = sections.get(ref.path)
    if (!s) return
    const place = (estimate: boolean) => {
      const latest = lineAt(ref, row)
      if (!estimate && (!s.diffed || s.stale)) return
      return latest ? scrollFor(latest.s, latest.top()) : fileScrollTop(s.section)
    }
    if (far && glideFar(() => place(false), () => {
      const latest = lineAt(ref, row)
      const file = review?.files.find((f) => f.path === ref.path)
      if (latest && file && !inDeletedZone(file, ref.side === 'old' ? 'LEFT' : 'RIGHT', ref.line)) markLine(latest.ed, latest.m)
    }, undefined, () => place(true))) return
    if (!s.editor || s.host.hidden) return scrollFile(ref.path, false)
    const at = lineAt(ref, row)
    if (!at) return
    const show = () => {
      const top = scrollFor(s, at.top()), el = opened?.()
      diffEl.scrollTo({ top: el ? scrollForOpened(s, el, top) : top, behavior: scrollBehavior() })
    }
    show()
    if (mark) markLine(at.ed, at.m)
    if (!opened || s.diffed && !s.stale) return
    // Until Monaco has the diff there is no deleted run, and the room it takes is not known.
    const jump = answerJump, deadline = performance.now() + DIFF_ZONE_WAIT
    const wait = () => {
      if (jump !== answerJump || performance.now() > deadline) return
      if (s.diffed && !s.stale) requestAnimationFrame(show)
      else requestAnimationFrame(wait)
    }
    wait()
  }))
}
const writing = () => (mode.kind !== 'none' && mode.kind !== 'finish') || !!document.activeElement?.matches('textarea:not(.inputarea), input[type="text"]')
cursor = mountCursor({
  overlaysChanged: updateBehaviorPositions,
  // refreshDiff paints its files before its pending flag clears.
  behaviorDiffReady: () => !!review && !diffLoad.busy('diff') &&
    (review.files.every((file) => file.hunks) || !!diffRead && sameReview(review, diffRead) && review.github?.headSha === diffRead.github?.headSha),
  changedBehavior: (r, checks, reason) => {
    if (!review || !r.github?.headSha || !sameReview(r, review) || r.github.headSha !== review.github?.headSha) return
    pickedBehavior = undefined
    behavior = { review: r, checks, reason }
    readingOrder.lift(review)
    render() // also an unsent question to one of them
    refreshBehaviorWidgets() // render leaves the diff alone under a walkthrough
  },
  hideChangedBehavior: () => keepReadingScroll(() => {
    if (!review || !behavior) return
    behavior = pickedBehavior = undefined
    clearBehaviorRows()
    render()
    refreshBehaviorWidgets()
  }),
  orderModeChanged: render,
  levelNotRead: sayUnread,
  guideVisible: guide.visible,
  guideChanged: guide.schedule,
  openGuide: () => guide.replay(),
  guideAvailable: (choice) => {
    if (choice === 'definition') requestDefinitionGuide()
    return choice === 'first' ? !!review : !!replayGuideTarget(choice)
  },
  reopenGuide: (choice, focus) => guide.replay(choice, replayGuideTarget(choice), focus),
  guideStep: guide.step,
  review: () => review,
  cachedFileText,
  saveExplanation,
  followSelectionAnswer: openAnswerWalk,
  selectionRange: hub.selectionRange,
  view: () => ({ layout: diffMode, marks: explanationMarks }),
  toggleLayout: () => toggleLayout(),
  toggleFocus: () => toggleFocus(),
  setMarks,
  openKeys,
  openEditor: () => openEditorSettings({ view: () => ({ forms: foldForms, hide: hideForms, kindsOff: formKindsOff, moves: foldMoves, focus: focusMode, notes: lineNotes, marks: explanationMarks, fileView: fileViews.mode }), setForms, setDefaultFileView, toggleFocus: () => toggleFocus(), toggleNotes, setMarks }),
  openSettings: openCursorSettings,
  settingsChanged: drawWindow,
  cost: () => costKey,
  current,
  walking: () => !!walk,
  walk: () => {
    const f = walkFinding()
    return f && !walk!.answer?.trail && walkStop && walkAtShownStop() ? { finding: f, at: walk!.at, total: walkStops(f, walk!.track).length, stop: walkStop, source: walk!.answer?.review } : undefined
  },
  blocked: () => !!slots.overlay.querySelector('[aria-modal="true"]') || !hub.wideEl.hidden, // every dialog, as coverPage
  // A key mode (dismiss, comment, ask) or a focused text box (a thread reply, the inline GitHub box): the person is writing, not reading.
  writing,
  composing: () => writing() || hub.composing(),
  pr: hub.prFacts,
  loadedPr: hub.loadedPr,
  questionAnswer,
  showQuestionFinding: (id) => {
    if (walk) leaveWalk()
    focusFinding(id, false)
  },
  answerSeen: (id) => {
    if (!document.hasFocus()) return
    if (pressed) seenInPress.add(id)
    else answerSeen(id)
  },
  ensure: ensureTarget,
  reveal: revealTarget,
  ask: (quote, sel) => {
    if (walk || !sel) return requestMore(quote)
    const f = current()
    const file = review?.files.find((item) => item.path === sel.path)
    const found = f?.file === sel.path && !f.unconfirmed && sel.line >= f.line && sel.endLine <= (f.endLine ?? f.line) &&
      sel.side === (file && fileStatus(file) === 'deleted' ? 'old' : 'new')
    if (found || (f && !hub.sessionReady())) return requestMore(quote)
    const side = sel.side === 'old' ? 'LEFT' as const : 'RIGHT' as const
    const line = sel.endLine
    hub.compose(sel.path, { side, line, ...(line === sel.line ? {} : { startLine: sel.line, startSide: side }) }, undefined, quote, 'ask', false, sel)
  },
  toast,
  codeViews,
  viewport: () => (walk ? walkHost : diffEl)
})

// Listening and the first text in one tick: Orca tells an outside write only to who listens then and never repeats it, so
// one missed here would be overwritten by the next decision. Writes before this are in `value` already.
// Orca may send the same text again (a write that changed nothing): what is on screen already shows it.
docApi.onReplace((value) => show(value, sameAsShown(value, review)))
show(docApi.value)
