// The review editor's entry: session state, actions, render() and the Orca wiring. editor/diff.ts, cards.ts
// and walk.ts import what they read from here and assign through its setters (setMode, setDraft, setCurrentLine).
import { type Decision, DISMISS_REASONS, isOneSided, parseReview, readHead, type ParseResult, type Review, type ReviewFile, serializeReview } from '../src/format'
import { walkStops } from '../src/explain'
import { type Action, needsDecision, orderFindings, progress, reasonLabel, reduce, roundDone, sameDecision, type Undo } from '../src/decisions'
import { asMode, asScroll, type DiffMode, isSplit as splitIn, modelLine, type Scroll, stillness, toggleAll, toggleFile, type ViewState } from '../src/diff-model'
import type { Candidate } from '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { type CursorApi, mountCursor } from './cursor/index'
import { type Quote, withQuote } from '../src/cursor/interact'
import type { CodeView } from './cursor/anchors'
import type { AnchorRef } from '../src/cursor/cue'
import { mountPanel } from './panel/panel'
import { mountGithub } from './github'
import { mountSkills } from './skills'
import { onFrame, bindSettles, ofTab, pendingActions, sent, tab, waits, whole, why } from './pending'
import { css } from './style'
import { inferLevel, levelOf } from '../src/format'
import { codeOf, coded, type Key, locale, setLocale, t, text as textOf } from '../src/i18n'
import { acceptDiskUpdate, diskTags, giveBack, held, mergedHere, revertToDisk, sameAsShown, start, submitting, withSubmission } from './sync'
import { fillHunks, mergeReview, sameReview } from '../src/merge'
import { diffSource } from '../src/gh-model'
import { ledgerKey } from '../src/cost'
import { applyTheme, button, fileFolded, filesShown, fitHeight, h, newId, now, renderDiff, sections, snippet, snipsShown, sweepSnips, wireDiff } from './diff'
import { latestAgentAnswer } from '../src/panel-model'
import { addLive, askLive, checksPill, costKey, delta, dropFailedChecks, gh, listenExplain, live, loadCost, loadSeen, lookAt, refreshChanges, refreshChecks, renderDelta, renderWalk, requestMore, scrollToCurrent, sendMore, setLive, stopNow, walk, walkEditor, walkHost, walkStop, wireIndicators } from './walk'
import { keyLabel, modEnter } from '../src/cursor/geometry'
import { againBusy, againButton, bindKeys, listenHandoff, openFinish, renderBar, renderSummary, sentChip, statusPill, updateQuestionFeedback } from './cards'

const style = document.createElement('style')
style.textContent = css
document.head.append(style)
// Monaco's own stylesheet and codicon font, from the plugin folder (no network).
const monacoCss = document.createElement('link')
monacoCss.rel = 'stylesheet'
monacoCss.href = new URL('../vendor/monaco/monaco.css', import.meta.url).href
const cssLoaded = new Promise((done) => ((monacoCss.onload = done), (monacoCss.onerror = done)))
document.head.append(monacoCss)
// Diff computation runs in Monaco's editor worker, loaded from the plugin folder.
;(self as unknown as { MonacoEnvironment: object }).MonacoEnvironment = {
  getWorker: (_id: string, label: string) => new Worker(new URL('../vendor/monaco/editor.worker.js', import.meta.url), { type: 'module', name: label })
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
type Prefs = { overrides: Record<string, DiffMode>; listCollapsed: boolean; lastFocused?: string; opened: string[]; tab?: 'findings' | 'files'; scroll?: Scroll }
const DIFF_MODE_KEY = 'diffMode'
const FOCUS_KEY = 'focusMode'
export let focusMode = true // F: dim what is not under review and fold quiet context
let prefsKey = ''
export let prefs: Prefs = { overrides: {}, listCollapsed: false, opened: [] }
let diffMode: DiffMode = 'unified'
/** By the review's id (a new round is another review; a changed file list is not), as its cost and seen state are. */
const viewKey = (r: Review) => `view:${ledgerKey(r).slice('cost:'.length)}`
// Orca allows a plugin 120 frame messages per 10 s across all its editors: J/K held down would spend them here.
// Short, because Orca drops this frame the moment another file tab is shown: a scroll must be in by then.
let prefsTimer = 0
const writePrefs = () => {
  clearTimeout(prefsTimer)
  prefsTimer = 0
  if (!prefsKey) return // this review's own is still being read
  void orca.storage.set(prefsKey, prefs).catch((e: unknown) => console.warn('view state not saved', e))
}
const savePrefs = () => {
  clearTimeout(prefsTimer)
  prefsTimer = window.setTimeout(writePrefs, 300)
}
// Best effort: a frame being torn down may not get the write out, hence the short wait above too.
addEventListener('pagehide', () => prefsTimer && writePrefs())
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && prefsTimer && writePrefs())
async function loadPrefs(r: Review, still: () => boolean) {
  const key = viewKey(r)
  const get = (key: string) => orca.storage.get(key).catch(() => null)
  const [saved, focus, layout] = (await Promise.all([get(key), get(FOCUS_KEY), get(DIFF_MODE_KEY)])) as [Partial<Prefs> | null, unknown, unknown]
  const split = asMode(layout) ?? asMode(await orca.settings.get('defaultDiffMode').catch(() => null)) ?? 'unified'
  if (!still()) return
  prefsKey = key
  const { split: _v2, scroll: stored, ...rest } = (saved && typeof saved === 'object' ? saved : {}) as Partial<Prefs> & { split?: unknown }
  const scroll = asScroll(stored)
  // Never `scroll: undefined`: Orca refuses a stored value that holds an undefined key, and the prefs would never save.
  prefs = { overrides: {}, listCollapsed: false, opened: [], ...rest, ...(scroll ? { scroll } : {}) }
  tabPicked = rest.tab === 'files' || rest.tab === 'findings' ? rest.tab : undefined
  focusMode = focus !== false
  diffMode = split
}
export const viewState = (): ViewState => ({ mode: diffMode, overrides: prefs.overrides })
export function setView(next: ViewState) {
  if (next.mode !== diffMode) void orca.storage.set(DIFF_MODE_KEY, next.mode).catch((e: unknown) => console.warn('diff layout not saved', e))
  diffMode = next.mode
  prefs.overrides = next.overrides
  savePrefs()
  render()
}

// ---- session state ----
type Mode =
  | { kind: 'none' }
  | { kind: 'dismiss'; ids: string[]; reason: number; /** The targets' decisions when it opened. */ seen?: (Decision | undefined)[] }
  /** `review`: the one a box was written in (reviewKey; openMode fills it in): another review can have the same finding ids. */
  | { kind: 'comment'; id: string; review?: string }
  | { kind: 'more'; id: string; review?: string; stepId?: string; quote?: Quote }
  | { kind: 'finish' }
export let review: Review | undefined
/** Its view state is read (open); until then nothing draws it. */
let drawn = false
export let currentId: string | undefined
export let currentLine: { file: string; line: number } | undefined
export let selected = new Set<string>()
let undoStack: Undo[] = []
export let mode: Mode = { kind: 'none' }
export let draft = ''
export let expanded = new Set<string>()
export let openTexts = new Set<string>() // cards whose long text the person expanded
export let message = ''
/** Whether the last bind that settled gave this tab its file. */
let bound = false
/** Why it did not (a remote workspace, a file moved or gone, several files that hold it, a write it has not shown yet, no
 *  answer), with what to do, shown above the list until a bind succeeds. Coded text (src/i18n.ts). */
let refusal = ''
/** The files that may all be this tab's, for the person to pick one (review.bind `choose`), until a bind succeeds. */
let choices: Candidate[] = []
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
let boundFile: string | undefined
/** The bind in flight: every caller waits for this one; a rebind asked meanwhile runs once after it. */
let binding: Promise<void> | undefined
let rebindAfter = false
/** Bound again (the worker lost the binding, or answered that the file is lost): to that same file, so it never lands on another copy. */
const rebind = () => (review ? bindHome(review, true) : Promise.resolve())
/** The review's workspace for a worker request. Orca rejects an input with an undefined field
 *  ("input: Invalid input"), so with neither a bound workspace nor `repo.workspacePath` it sends none. */
export const inWorkspace = (r: Review | undefined) => {
  const at = home ?? r?.repo?.workspacePath
  return at ? { workspacePath: at } : {}
}
// For the editor's other modules, which cannot assign these.
export function setMode(next: Mode) {
  mode = next
}
export function setDraft(next: string) {
  draft = next
  cameBack = false // the person typed in it
}
export function setCurrentLine(next: { file: string; line: number }) {
  currentLine = next
}
/** The last action's result in the bar, for 2 s (errors stay until the next one). */
export function flash(text: string, ms = 0, draw = true) {
  message = text
  clearTimeout(messageTimer)
  if (ms) messageTimer = window.setTimeout(() => ((message = ''), render()), ms)
  if (draw) render()
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
export const scrollBehavior = (): ScrollBehavior => (reduceMotion.matches ? 'auto' : 'smooth')
export function toggleFocus() {
  focusMode = !focusMode
  void orca.storage.set(FOCUS_KEY, focusMode).catch((e: unknown) => console.warn('focus mode not saved', e))
  render()
  scrollToCurrent()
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
let diskChanged = false
const markDiskChanged = () => {
  diskChanged = true
  queueMicrotask(() => review && render())
}
export const docApi = await start(markDiskChanged)
/** The agent cursor; mounted once the page skeleton exists (bottom of this file). */
export let cursor: CursorApi | undefined

export function setReview(next: Review) {
  if (review) followReview(review, next)
  review = next
  docApi.change({ ok: true, review: next })
  render()
}
export function act(action: Action) {
  if (!review || !drawn) return // not on screen yet: the person saw the review before it
  const { review: next, undo } = reduce(review, action)
  if (undo) undoStack.push(undo)
  setReview(next)
}
/** A submission that did not go is the tab's unsaved edit again, shown again if a text that does not parse took its place. */
export function submissionBack() {
  const shown = review
  const back = giveBack(docApi, shown)
  if (!shown && back) show({ ok: true, review: back })
}
export const current = () => review?.findings.find((f) => f.id === currentId)
/** A/D act on the X selection, else the current finding's whole same-cause group (the panel's ×N row).
 *  A decide finding is left out: only picking one of its options decides it. So is one seen outside the change: it is never decided. */
export const targets = () =>
  (selected.size ? [...selected] : currentId ? panel.targets(currentId) : []).filter((id) => {
    const f = review?.findings.find((x) => x.id === id)
    return !f?.options?.length && (!f || needsDecision(f))
  })

// ---- actions ----
export function focusFinding(id: string | undefined, scroll = true) {
  if (!id || !review) return
  // The reason buttons are drawn on the open card: a dismiss begun on other findings ends when J/K or a click moves on.
  if (mode.kind === 'dismiss' && !mode.ids.includes(id)) mode = { kind: 'none' }
  if (id !== currentId) justDecided = undefined
  currentId = id
  const f = current()
  if (f) currentLine = { file: f.file, line: f.endLine ?? f.line }
  prefs.lastFocused = id
  savePrefs()
  if (delta().fixed.includes(id) || delta().answered.includes(id)) lookAt({ kind: 'finding', id })
  render()
  if (scroll) {
    if (restore) endRestore()
    settleUntil = performance.now() + 400 // the new card's height lands a frame or two later
    scrollToCurrent()
  }
  cursor?.signal({ kind: 'finding-focused', id })
}
export function stepFinding(by: 1 | -1) {
  const id = panel.step(currentId, by)
  if (id) focusFinding(id)
}
export function stepFile(delta: number) {
  if (!review) return
  const files = filesShown(review).map((f) => f.path)
  const cur = currentLine?.file ?? current()?.file ?? files[0]
  showFile(files[(files.indexOf(cur) + delta + files.length) % files.length])
}
/** A file's first finding, or the file itself (opened) when it has none. */
function showFile(path: string) {
  if (!review) return
  const first = orderFindings(review).filter((f) => f.file === path && !f.decision).sort((a, b) => a.line - b.line)[0]
  if (first) return focusFinding(first.id)
  if (mode.kind === 'dismiss') mode = { kind: 'none' } // its reason buttons were on a card this file does not show
  currentLine = { file: path, line: 1 }
  folded.delete(path)
  openFileSection(path)
  render()
  sections.get(path)?.section.scrollIntoView({ block: 'start', behavior: scrollBehavior() })
}
/** Decides, then moves on to the next undecided row of the list as it was drawn. */
function decide(action: Action) {
  const rows = panel.after(currentId)
  act(action)
  selected = new Set()
  putAside()
  justDecided = currentId
  const next = rows.find((x) => !review?.findings.find((f) => f.id === x.id)?.decision)
  if (next) focusFinding(next.id)
  else render()
}
export function accept() {
  const ids = targets()
  if (!ids.length) return
  flash(t('toast.accepted', { n: ids.length }), 2000, false)
  decide({ type: 'accept', ids, at: now() })
  decided(ids, 'accepted')
}
/** A decide finding: the option the person picked is its decision, handed over like any other. */
export function choose(id: string, choice: string) {
  flash(t('toast.chosen', { choice }), 2000, false)
  decide({ type: 'choose', ids: [id], choice, at: now() })
  decided([id], 'accepted')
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
  if (!seen || decisionsOf(mode.ids).some((d, i) => !sameDecision(d, seen[i]))) return cancel()
  // Only what is still on the screen it was opened on and still undecided: an outside update may have decided or removed some.
  const ids = mode.ids.filter((id) => { const f = review?.findings.find((x) => x.id === id); return !!f && !f.options?.length && needsDecision(f) })
  if (!ids.length) return cancel()
  const n = ids.length
  flash(t('toast.dismissed', { n, reason: reasonLabel(DISMISS_REASONS[reasonIndex]) }), 2000, false)
  decide({ type: 'dismiss', ids, reason: DISMISS_REASONS[reasonIndex], text: text.trim() || undefined, at: now() })
  decided(ids, 'dismissed')
}
export function undo() {
  if (!review || !drawn) return
  const last = undoStack.pop()
  if (!last) return
  const { review: next } = reduce(review, { ...last, at: now() })
  // Decided again in another tab, or answered by the agent since: that stays.
  if (next === review) return flash(t('toast.undoStale'), 4000)
  setReview(next)
  flash(t('toast.undone'), 2000)
}
/** Which review: its id, else its title (as the ledger names one without an id). */
const reviewKey = (r: Review) => r.id ?? r.title
/** The tab goes from one text to another. The same review under another key (retitled without an id, or given one): its boxes go
 *  along. Another review: what was begun on the one before (a dismiss, a finish, the X picks, undo) ends, and its boxes wait for it. */
function followReview(was: Review, now: Review) {
  const [from, to] = [reviewKey(was), reviewKey(now)]
  if (sameReview(was, now)) {
    const moved = (m: Mode): Mode => ((m.kind === 'comment' || m.kind === 'more') && m.review === from ? { ...m, review: to } : m)
    mode = moved(mode)
    for (const x of asideBoxes) x.mode = moved(x.mode)
    return
  }
  if (mode.kind === 'dismiss' || mode.kind === 'finish') mode = { kind: 'none' }
  selected = new Set()
  undoStack = []
  justDecided = undefined
}
/** Whether a comment or ask box is drawn now: on the open card (its file not folded), or on the walkthrough's step it was opened at. */
function boxShown(m: Mode) {
  if (m.kind !== 'comment' && m.kind !== 'more') return true
  if (!review || m.review !== reviewKey(review)) return false
  const stepId = m.kind === 'more' ? m.stepId : undefined
  if (walk) return m.kind === 'more' && m.id === walk.id && stepId === stopNow()?.stepId
  const f = current()
  return m.id === currentId && !stepId && !(f && fileFolded(review, f.file))
}
/** Boxes the person left with text or quoted code in them, the last first: moved on to another finding or step, opened another box, or decided. */
const asideBoxes: { mode: Mode; draft: string }[] = []
/** The card just decided while it stays open: its box waits for its key or for the person's return, so ⌘↵ there finishes the review. */
let justDecided: string | undefined
/** The open box came back by itself and the person has not gone to it yet. */
let cameBack = false
export const inBox = (el: Element | null) => !!el?.closest('.ask-more, .compose.in-card') // its buttons too
document.addEventListener('focusin', (e) => void (inBox(e.target as Element) && (cameBack = false)))
/** The mode as keys see it: a box that came back by itself takes none until the person is in it, so Esc does not drop it and ⌘↵ does not send it. */
export const keyMode = (): Mode['kind'] => (cameBack && !inBox(document.activeElement) ? 'none' : mode.kind)
/** Ends the mode; a question or comment neither sent nor cancelled (those clear `mode` themselves) is kept, its text with its quote. */
function putAside() {
  if ((mode.kind === 'comment' && draft.trim()) || (mode.kind === 'more' && (draft.trim() || mode.quote))) asideBoxes.unshift({ mode, draft })
  mode = { kind: 'none' }
  draft = ''
}
/** The last box put aside that belongs on screen now, if `fits`. */
function bringBack(fits: (m: Mode) => boolean = () => true) {
  const at = asideBoxes.findIndex((x) => boxShown(x.mode) && fits(x.mode))
  if (at >= 0) ({ mode, draft } = asideBoxes.splice(at, 1)[0])
  return at >= 0
}
/** Keys act on `mode`, so a box that is not on screen is not the mode: it is put aside with its text, and is back when the
 *  person is, or when the box opened over it closes. Every move ends in render(), which calls this first. */
function settleBox() {
  if (!boxShown(mode)) putAside()
  if (mode.kind === 'none' && (!currentId || justDecided !== currentId) && bringBack()) cameBack = true
}
export function openMode(next: Mode) {
  const box = review && (next.kind === 'comment' || next.kind === 'more') ? { ...next, review: reviewKey(review) } : undefined
  const f = box && current()
  if (f && !walk) folded.delete(f.file) // the box is in the card: its file opens
  justDecided = undefined
  const quote = next.kind === 'more' && next.quote ? JSON.stringify(next.quote) : undefined
  if (quote && !draft.trim() && mode.kind === 'more') mode = { kind: 'none' } // only another quote was picked: nothing typed to keep
  putAside()
  // The same kind of box put aside here comes back as it was. A new quote is a new question: never under another one's text.
  if (!f || !bringBack((m) => m.kind === next.kind && (!quote || (m.kind === 'more' && JSON.stringify(m.quote) === quote))))
    mode = next.kind === 'dismiss' ? { ...next, seen: decisionsOf(next.ids) } : (box ?? next)
  cameBack = false
  // Asking or noting counts as acting on the card (the tutorial's "press one now" step passes).
  if (next.kind === 'comment') cursor?.user('decision')
  render()
  focusBox()
}
/** The keyboard goes to the open box, also to one that is back because the box over it closed. */
export const focusBox = () =>
  void requestAnimationFrame(() => {
    if (mode.kind === 'none') return
    const was = cameBack // this is not the person going to it
    ;[...document.querySelectorAll<HTMLElement>('[data-autofocus]')].find((x) => x.offsetParent)?.focus()
    cameBack = was
  })
/** `handoff`: hand the finding to the agent (it waits on the agent's reply); else the comment is left for the agent to read. */
export function send(handoff = false) {
  if (mode.kind === 'more') return sendMore()
  if (mode.kind === 'comment') act({ type: 'ask', id: mode.id, entryId: newId(), text: draft, at: now(), handoff })
  mode = { kind: 'none' }
  draft = ''
  render()
  focusBox()
}
export function cancel() {
  if (mode.kind === 'none') return clearSelected()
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
export const isSplit = (path: string) => splitIn(viewState(), path) && !oneSided(path)
const oneSided = (path: string) => { const f = review?.files.find((x) => x.path === path); return !!f && isOneSided(f) }
// Split needs ~480px a side: with the list open on a narrow window, fold it (not saved) and say so.
let listForced = false
const SIDE_MIN = 480
function listState() {
  const anySplit = review?.files.some((f) => isSplit(f.path)) ?? false
  const narrow = anySplit && innerWidth - 280 - 40 < SIDE_MIN * 2
  const auto = narrow && !prefs.listCollapsed && !listForced
  return { collapsed: prefs.listCollapsed || auto, auto, cramped: narrow && listForced && !prefs.listCollapsed }
}
export function openFileSection(path: string) {
  expanded.add(path)
  if (!prefs.opened.includes(path)) {
    prefs.opened = [...prefs.opened, path]
    savePrefs()
  }
}
export function openInOrca(path = currentLine?.file ?? current()?.file) {
  if (!path || !review) return
  tab('review.openFile', { path }).catch((e: Error) => flash(t('error.openFile', { error: textOf(why(e)) })))
}
listenHandoff()
// A restarted worker has no binding for this tab: bound again at once, where it was bound before.
onFrame('worker.started', ({ gen }) => (waits.started(gen), (refusal || (boundGen !== undefined && gen !== boundGen)) && void rebind()))

// ---- rendering ----
/** A finding's level in the open review's scale (its label and tone colour). */
export const lvl = (f: { severity: string }) => (review ? levelOf(review, f.severity) : inferLevel(f.severity))
export const sevVar = (f: { severity: string }) => `--sev: var(--tone-${lvl(f).tone})`

// The page keeps one skeleton; render() refills its slots so the Monaco editors inside `.diff` are never
// detached (a detached editor loses its layout and scroll position).
export const slots = { top: h('div', { class: 'slot' }), hint: h('div', { class: 'slot' }), list: h('div', { class: 'slot list-slot' }), bar: h('div', { class: 'slot' }), overlay: h('div', { class: 'slot' }) }
export const diffEl = h('main', { class: 'diff' })
// The walkthrough takes the diff's place while it is open (E).
export const walkEl = h('section', { class: 'walk', hidden: true })
document.body.replaceChildren(slots.top, slots.hint, h('div', { class: 'body' }, slots.list, diffEl, walkEl), slots.bar, slots.overlay)

// ---- coming back to the tab ----
// Orca mounts only the shown file tab's editor, so switching tabs drops this frame and coming back is a fresh
// load; only orca.storage is kept. Where the diff and the list were scrolled goes into prefs as the person
// scrolls; on the next load it is put back while the editors settle (in place of scrolling to the current
// finding), and the diff stays hidden until its layout holds still, so it shows once, in place.
/** The scroll being put back, from the load until the person's first input. */
export let restore: Scroll | undefined
/** The last scroll seen in this frame while it was drawn (not one from an earlier visit). */
let shownAt: Scroll | undefined
const plist = () => slots.list.querySelector<HTMLElement>('.plist')
function keepScroll() {
  // Not while restoring (those are our own scrolls), and not while Orca hides the tab (0 wide: all reflowed).
  if (restore || !prefsKey || !innerWidth) return
  prefs.scroll = shownAt = { diff: Math.round(diffEl.scrollTop), list: Math.round(plist()?.scrollTop ?? 0), at: Date.now() }
  savePrefs()
}
diffEl.addEventListener('scroll', keepScroll, { passive: true })
slots.list.addEventListener('scroll', keepScroll, { capture: true, passive: true })
export function putBack(at = restore) {
  if (!at) return
  diffEl.scrollTop = at.diff
  const l = plist()
  if (l) l.scrollTop = at.list
}
function endRestore() {
  restore = undefined
  settleUntil = 0 // the opening's settling is over too: it must not scroll to the current finding after all
  diffEl.style.opacity = ''
}
for (const type of ['wheel', 'pointerdown', 'keydown'] as const) addEventListener(type, () => restore && endRestore(), { capture: true, passive: true })
const RESTORE_MAX_MS = 60 * 60_000
/** Every file's lines are in (refreshDiff) and every open editor has computed its diff (heights are final). */
const diffsIn = () => !!review && (!review.repo || review.files.every((f) => f.hunks)) && [...sections.values()].every((s) => !s.editor || s.host.hidden || s.diffed)
function restoreScroll(saved: Scroll) {
  restore = saved
  diffEl.style.opacity = '0' // not visibility: Monaco's layers set their own
  putBack()
  const begun = performance.now()
  let still = stillness(150, 1500)
  let ready = diffsIn()
  const tick = () => {
    if (!restore) return
    putBack()
    const now = performance.now()
    // Lines still loading: shown after the cap anyway (with their placeholders), and put back again once in.
    if (!ready && diffsIn()) ((ready = true), (still = stillness(150, 1500)))
    const quiet = still(`${diffEl.scrollHeight}:${diffEl.scrollTop}:${diffEl.clientHeight}`, now)
    if (quiet) diffEl.style.opacity = ''
    if ((quiet && ready) || now - begun > 10_000) return endRestore()
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

// The left panel (editor/panel/): it reads the review and calls back here; it never writes the document.
const panel = mountPanel({
  review: () => review,
  currentId: () => currentId,
  selected: () => selected,
  setSelected: (ids) => ((selected = ids), render()),
  focus: (id) => focusFinding(id),
  newAnswer: (id) => delta().answered.includes(id),
  showFile,
  filtered: (r) => skills.filtered(r),
  opened: () => prefs.opened,
  accept,
  dismiss: () => targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 }),
  mode: keyMode,
  render,
  github: () => hub.listSection(),
  viewed: () => (hub.active() ? hub.viewedPaths() : undefined),
  tab: listTab,
  setTab: (tab) => ((tabPicked = prefs.tab = tab), savePrefs(), render()),
  files: () => (review ? review.files.map((f) => ({ ...lineCounts(f), path: f.path, status: f.status, threads: hub.threadCount(f.path), viewed: hub.viewedOf(f.path), seen: prefs.opened.includes(f.path), current: (walk ? walkStop?.path : currentLine?.file) === f.path })) : []),
  toggleViewed: (path) => hub.toggleViewed(path)
})
/** 지적 / 파일. Files (like GitHub's "Files changed") while there is nothing to decide, until the person picks. */
let tabPicked: 'findings' | 'files' | undefined
export function listTab(): 'findings' | 'files' {
  return tabPicked ?? (review && !review.findings.some((f) => !f.decision) ? 'files' : 'findings')
}
/** The files tab opens every file, so the diffs scroll file by file; past this many they open on demand.
 *  shortcut: one Monaco editor per open file; a lazier list is needed before raising this much. */
const FILES_OPEN_MAX = 60
/** Files the person folded in the files tab. */
export const folded = new Set<string>()
export const autoOpen = (r: Review) => listTab() === 'files' && r.files.length <= FILES_OPEN_MAX
export function lineCounts(file: ReviewFile) {
  let plus = 0
  let minus = 0
  for (const l of (file.hunks ?? []).flatMap((x) => x.lines)) l.type === 'add' ? plus++ : l.type === 'del' ? minus++ : 0
  return { plus, minus }
}
// GitHub PR sync (editor/github.ts): the PR's threads, Viewed and pending review, beside the findings.
export const hub = mountGithub({
  sessionLooked: (pressed) => skills.sessionLooked(pressed),
  viewed: () => cursor?.viewed(),
  review: () => review,
  // Another place once a refused tab is bound: its PR and session are looked up again.
  where: () => (refusal ? {} : inWorkspace(review)),
  render: () => render(),
  flash: (text) => flash(text, 4000),
  replace: (next, changed) => {
    // The view state follows the new file list (its key hashes the paths); a changed file is not seen any more.
    prefs.opened = prefs.opened.filter((p) => !changed.includes(p))
    // 새로고침 carried the places onto lines it read (linesIn first); the boxes follow from the diff shown.
    const was = review
    prefsKey = viewKey(next)
    savePrefs()
    setReview(next)
    if (was) hub.adopted(was, next)
    void refreshChecks() // the ones shown are the old head's
  },
  linesIn: async () => {
    // Unread, they stay without lines, which each file says.
    if (review?.repo && !review.files.every((f) => f.hunks)) await diffLoad.run('diff', () => refreshDiff(review!, review!.repo!))
  },
  openFiles: (paths) => {
    for (const p of paths) if (review?.files.some((f) => f.path === p)) expanded.add(p)
    render()
  },
  // The inline box's 질문: about the finding in view (walk or current), answered in its card.
  ask: (quote, text) => {
    const f = walk ? review?.findings.find((x) => x.id === walk!.id) : current()
    if (!f) return false
    void askLive(f, 'more', withQuote(text, quote), walk && walkStop ? walkStop.stepId : undefined)
    return true
  },
  snippet
})
// 리뷰 스킬 ▾ (editor/skills.ts): the attached session's review skills, run one after another.
const skills = mountSkills({
  review: () => review,
  cost: () => costKey,
  file: () => boundFile,
  rebind,
  session: () => hub.sessionAgent(),
  openAgent: () => hub.openSession(),
  opening: () => hub.opening(),
  openFailed: () => hub.openFailed(),
  // `bound`: only as review.bind found it (cancel writes there); `home` may be the file's own repo.workspacePath, a hint for lists.
  where: () => ({ ...hub.sessionWhere(), ...(inWorkspace(review).workspacePath ? { home: inWorkspace(review).workspacePath } : {}), ...(bound && home ? { bound: home } : {}) }),
  render: () => render(),
  // What X picked may not be in the list any more: A never decides a finding the person cannot see.
  filtered: () => ((selected = new Set()), render()),
  flash: (text) => flash(text, 4000)
})

/** Handoff error codes that only mean "open the review's workspace and press again". */
export const RETRY_IN_WORKSPACE: readonly Key[] = ['handoff.retryInWorkspace', 'handoff.notFocused']
/** How often the screen was drawn and editors made: read by the shots harness (scene tabswitch); plain counts. */
export const counts = ((globalThis as unknown as { __verdict: { renders: number; editors: number } }).__verdict = { renders: 0, editors: 0 })
/** A redraw replaces an open popover and its controls: gives the focus back to the same control (by its skill, its words or
 *  its title), else to the popover itself, never to another one that Space would press. */
export function keepPopupFocus(): () => void {
  const was = document.activeElement as HTMLElement | null
  const pop = was?.closest<HTMLElement>('[role="dialog"]:not([aria-modal], .monaco-editor *), [role="menu"]:not(.monaco-editor *)')
  if (!was || !pop) return () => {}
  const name = (el: HTMLElement) => el.closest('li')?.querySelector('.skills-name')?.textContent ?? `button:${el.textContent || el.title}`
  return () => {
    const now = document.querySelector<HTMLElement>(`.${pop.classList[0]}`)
    ;(was.isConnected ? was : [...(now?.querySelectorAll<HTMLElement>('button, input') ?? [])].find((x) => name(x) === name(was)) ?? now)?.focus()
  }
}
export function render() {
  if (!review || !drawn) return
  settleBox()
  counts.renders++
  const refocus = keepPopupFocus()
  const r = review
  diffEl.setAttribute('aria-label', t('aria.changes'))
  walkEl.setAttribute('aria-label', t('aria.walk'))
  const list = listState()
  document.body.classList.toggle('list-collapsed', list.collapsed)
  const p = progress(r)
  const seg = (m: DiffMode, label: string) =>
    button(label, { class: 'seg', 'aria-pressed': String(diffMode === m), title: `${label} (S)` }, () => diffMode !== m && setView(toggleAll(viewState())))
  slots.top.replaceChildren(
    h(
      'header',
      { class: 'top', 'data-anchor': 'header' },
      button('≡', { class: 'icon-btn', 'aria-label': list.collapsed ? t('list.expand') : t('list.collapse'), 'aria-expanded': String(!list.collapsed) }, () => {
        if (list.auto) listForced = true
        else {
          prefs.listCollapsed = !prefs.listCollapsed
          listForced = false
          savePrefs()
        }
        render()
      }),
      h('h1', { title: r.summary || r.title, 'data-anchor': 'header.title' }, r.title),
      hub.header(),
      hub.sessionChip(),
      skills.button(),
      skills.chips(),
      againButton(r),
      sentChip(r) ??
      (p.total && p.decided === p.total
        ? button([t('finish'), h('kbd', {}, keyLabel('⌘↵'))], { class: 'btn primary cta', 'aria-keyshortcuts': modEnter(), 'data-anchor': 'header.status' }, () => openMode({ kind: 'finish' }))
        : h('span', { class: 'progress', role: 'status', 'aria-live': 'polite', 'data-anchor': 'header.status' }, p.text)),
      checksPill(r),
      statusPill(r),
      button(t('focus.label'), { class: 'seg solo', 'aria-pressed': String(focusMode), title: t('focus.title'), 'aria-keyshortcuts': 'F' }, toggleFocus),
      h('div', { class: 'segmented', role: 'group', 'aria-label': t('diff.modeAria'), 'aria-keyshortcuts': 'S' }, seg('unified', t('diff.unified')), seg('split', t('diff.split'))),
      cursor?.controls(),
      h('div', { class: 'meter', role: 'progressbar', 'aria-label': t('meter.aria'), 'aria-valuemin': '0', 'aria-valuemax': String(p.total), 'aria-valuenow': String(p.decided) }, h('span', { style: `width: ${p.total ? (100 * p.decided) / p.total : 0}%` }))
    )
  )
  const hint = list.auto
    ? t('narrow.folded')
    : list.cramped
      ? t('narrow.split')
      : ''
  snipsShown.clear()
  const banners = hub.banners()
  sweepSnips()
  // A refused bind says what to do, and its 다시 시도 binds again (the kept file only) once the person did it.
  const refused = refusal ? [h('div', { class: 'hintbar', role: 'status' }, textOf(refusal), ' ', ...choices.map((c) => button(`${c.ws}: ${c.rel}`, { class: 'btn sm', title: c.file, disabled: !!binding }, () => ((chosen = c.file), void rebind()))), button(t('action.retry'), { class: 'btn sm', disabled: !!binding }, () => void rebind()))] : []
  const changed = diskChanged || codeOf(refusal) === 'handoff.notThisFile'
  const recovery = changed ? [h('div', { class: 'hintbar', role: 'status' }, t('sync.changed'), ' ', boundFile ? h('code', { title: boundFile }, boundFile.split(/[/\\]/).at(-1)) : null, ' ',
    button(t('sync.reload'), { class: 'btn sm', disabled: reload.busy('disk') || submitting() }, reloadDisk),
    reload.error('disk'))] : []
  slots.hint.replaceChildren(...renderBrief(r), ...banners, ...(changed ? [...recovery, ...(choices.length ? refused : [])] : refused), ...(hint ? [h('div', { class: 'hintbar', role: 'status' }, hint)] : []), ...renderDelta())
  const side = panel.render(r)
  if (slots.list.firstElementChild !== side) slots.list.replaceChildren(side) // kept attached: its scroll stays
  renderDiff(r)
  updateQuestionFeedback()
  renderWalk()
  slots.bar.replaceChildren(renderBar())
  slots.overlay.replaceChildren(...(mode.kind === 'finish' ? [renderSummary(r)] : []), ...[hub.overlay()].filter((x): x is HTMLElement => !!x))
  // Behind a modal dialog nothing takes the focus (Tab) or the pointer.
  const modal = !!slots.overlay.querySelector('[aria-modal="true"]')
  for (const el of document.body.children) if (el !== slots.overlay) (el as HTMLElement).inert = modal
  refocus()
  pushStatus(r)
  cursor?.refresh()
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

/** The review's header lines, each only when the agent wrote it: what the change does, the verdict, what it could not check. */
function renderBrief(r: Review): HTMLElement[] {
  const line = (cls: string, k: Key, v?: string) => (v ? h('p', { class: cls }, h('b', {}, t(k)), h('span', {}, v)) : null)
  const lines = [line('does', 'head.whatItDoes', r.whatItDoes), line('verdict', 'head.verdict', r.verdict), line('nc', 'head.notChecked', r.notChecked)].filter((x): x is HTMLParagraphElement => !!x)
  return lines.length ? [h('section', { class: 'brief', 'data-anchor': 'header.brief', 'aria-label': t('head.aria') }, ...lines)] : []
}

wireDiff()
listenExplain()
wireIndicators()

let statusTimer = 0
let statusSent = ''
/** Every render lands here: only a changed status is sent (see the 120 messages per 10 s under savePrefs). */
function pushStatus(r: Review) {
  clearTimeout(statusTimer)
  statusTimer = window.setTimeout(() => {
    const p = progress(r)
    const status = { text: againBusy ? t('again.busy') : roundDone(r) ? t('again.offer') : t('statusbar.open', { progress: p.text }), tone: p.blockingLeft ? 'warning' : p.decided === p.total ? 'success' : 'neutral', tooltip: againBusy ? t('again.busyHow') : roundDone(r) ? t('again.offerHow') : t('statusbar.openTitle', { title: r.title }), locale: locale(), review: { title: r.title, findingIds: r.findings.map((f) => f.id), ...(r.id ? { id: r.id } : {}), tags: diskTags() } } as const
    const key = JSON.stringify(status)
    if (key === statusSent) return
    statusSent = key
    sent('review.status', status).catch((e: unknown) => ((statusSent = ''), console.warn('status bar not updated', e)))
  }, 300)
}

// Heartbeat: the worker drops a report after 75 s, so a closed tab or one in a hidden workspace stops
// counting. Only a tab that is drawn (not display:none in a background workspace) keeps it alive.
setInterval(() => {
  if (review && document.visibilityState === 'visible' && innerWidth > 0) ((statusSent = ''), pushStatus(review))
}, 30_000)

function renderError(errors: string[]) {
  slots.top.replaceChildren()
  slots.bar.replaceChildren()
  slots.overlay.replaceChildren(
    h('div', { class: 'error', role: 'alert' }, h('h1', {}, t('error.cantShow')), h('p', {}, t('error.fixInSource')), h('ul', {}, ...errors.map((e) => h('li', {}, e))))
  )
}

/** The files' lines when the review has none (an agent wrote it without hunks): each file head says
 *  why a failed read failed, with 다시 시도 (editor/diff.ts). */
export const diffLoad = pendingActions(() => render())
let diffAsked = false
export function loadDiff(again = false) {
  const r = review
  if (!r?.repo || r.files.every((f) => f.hunks) || (diffAsked && !again)) return
  diffAsked = true
  void diffLoad.run('diff', () => refreshDiff(r, r.repo!)).then((ok) => ok || !bound || flash(textOf(diffLoad.error('diff')))) // a refused tab's banner says it
}
async function refreshDiff(r: Review, repo: NonNullable<Review['repo']>): Promise<void> {
  const read = await whole('review.refreshDiff', { base: repo.mergeBase ?? repo.base, head: readHead(repo) ?? repo.head }).catch((e: unknown) => new Error(coded('error.diff', { error: why(e) })))
  // Read, or failed, for another review (its diff or workspace changed meanwhile): read again for the one shown, never told of it.
  const at = (x: Review) => JSON.stringify([inWorkspace(x), diffSource(x)])
  if (!review || at(review) !== at(r)) return review?.repo && !review.files.every((f) => f.hunks) ? refreshDiff(review, review.repo) : undefined
  if (read instanceof Error) throw read
  // A file git did not list stays without hunks: it is reported below, with 다시 시도, not shown empty.
  const was = review
  let next: Review = { ...was, files: fillHunks(was, read.files.filter((f) => !held.has(f.path))) }
  // A file whose places are on an earlier diff (held) comes with them moved onto these lines: all at once, else each one the
  // review still opens with; the rest wait for 다시 시도.
  const filled = (files: ReviewFile[]) => {
    const to = mergeReview(next, { ...next, files: fillHunks(next, files, false) }, next, held)
    return parseReview(serializeReview(to)).ok && (next = to)
  }
  const late = read.files.filter((f) => held.has(f.path))
  if (late.length && !filled(late)) for (const f of late) filled([f])
  setReview(next)
  hub.adopted(was, next)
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
type Bound = { workspacePath?: string; gen?: string; file?: string } | { refused: string; choices?: Candidate[] }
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
  binding = undefined
  if ('refused' in x) {
    bound = false
    refusal = x.refused
    choices = x.choices ?? (pick ? choices : []) // a refused pick leaves the others to pick from
  } else {
    bound = true
    refusal = ''
    choices = []
    if (x.gen) waits.seen(x.gen)
    home = x.workspacePath
    boundGen = x.gen
    boundFile = x.file ?? boundFile
  }
  render()
  if (!loaded || (bound && !was) || loadedFrom !== (waits.now() ?? '')) void loads()
  if (rebindAfter) (rebindAfter = false), void rebind()
}
async function bindOnce(r: Review, pick: string | undefined, turn: [string, number], over: AbortSignal): Promise<Bound> {
  for (let tries = 3; ; tries--) {
    try {
      const x = await ofTab((tags) => {
        const now = review ?? r // a text that came meanwhile may have another title or other findings
        return sent('review.bind', { title: now.title, findingIds: now.findings.map((f) => f.id), ...inWorkspace(now), ...(now.id ? { id: now.id } : {}), tags, turn, ...(pick ? { chosen: pick } : boundFile ? { rebound: boundFile } : {}) }, { signal: over })
      })
      return x.choose ? { refused: coded('handoff.choose', { n: x.choose.length }), choices: x.choose } : x
    } catch (e) {
      // A coded answer is the worker's, or a tab behind a write it has not shown yet (asked once more already, ofTab). A dropped call is asked again.
      const said = e instanceof Error ? e.message : String(e)
      if (codeOf(said) || tries <= 1 || over.aborted) return { refused: codeOf(said) ? said : why(e) }
      await new Promise((ok) => setTimeout(ok, 1500))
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
  statusSent = '' // the worker takes a report only from a bound tab
  dropFailedChecks()
  if (bound) cursor?.bound()
  skills.sessionLooked()
  if (bound || r.github) hub.sync(r, restarted ? 'all' : bound ? 'failed' : undefined) // a refused tab's banner says it once
  loadDiff(true)
  checksSeenAt = r.checks?.at
  void refreshChecks()
  await loadSeen(r)
  render()
  void refreshChanges()
}
let opens = 0
let shownOnce = false
/** The first draw (again after a text that did not parse, or when the file holds `another` review): the person's view state
 *  first, then the newest text that came. */
async function open(r: Review, another = false) {
  const no = ++opens
  await Promise.all([loadPrefs(r, () => no === opens), loadCost(r)])
  if (no !== opens || !review) return
  drawn = true
  const first = !shownOnce
  shownOnce = true
  const returning = !!prefs.lastFocused
  if (first || another) {
    if (!current() && mode.kind === 'dismiss') mode = { kind: 'none' }
    currentId = review.findings.some((f) => f.id === prefs.lastFocused) ? prefs.lastFocused : orderFindings(review)[0]?.id
    settleUntil = performance.now() + 1500
  }
  draw()
  // A tab left a while ago: the agent may have moved things since, so the current finding is shown instead.
  if ((first || another) && prefs.scroll && Date.now() - prefs.scroll.at < RESTORE_MAX_MS) restoreScroll(prefs.scroll)
  // A PR opened by URL names its PR; a checkout review needs its workspace first (loads).
  if (review.github) hub.sync(review)
  cursor?.signal({ kind: 'review-opened', returning })
  void loads() // or when the bind ends
}
function draw() {
  // An outside update took the current finding away: a dismiss begun on it ends, like moving on with J/K.
  if (!current()) (currentId = orderFindings(review!)[0]?.id), mode.kind === 'dismiss' && (mode = { kind: 'none' })
  render()
}
/** A text from Orca: the tab's first, or an outside write. Taken at once, so texts are shown in the order they came and the
 *  person's next action never goes on an older one. `same`: the text already on screen (a write that changed nothing):
 *  everything but the redraw. */
const reload = pendingActions(render)
function reloadDisk() {
  if (!review || submitting()) return
  void reload.run('disk', async () => {
    const shown = review!
    const { text, backup } = await whole('review.reload', { title: shown.title, findingIds: shown.findings.map((f) => f.id), ...(shown.id ? { id: shown.id } : {}), draft: serializeReview(shown) })
    if (review !== shown || submitting()) return
    await revertToDisk(docApi, text)
    if (review === shown) show(docApi.value)
    if (backup) flash(t('sync.backup', { path: backup }), 10000)
  })
}
function show(result: ParseResult, same = false) {
  if (!result.ok) {
    if (review) return markDiskChanged()
    cursor?.left()
    review = undefined
    drawn = loaded = false
    opens++ // a first draw on its way shows nothing
    if (hub.isLauncher(result.text)) {
      slots.top.replaceChildren()
      slots.bar.replaceChildren()
      return slots.overlay.replaceChildren(hub.openForm())
    }
    return renderError(result.errors)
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
  if (was && !same && !merged && sameReview(was, next) && !mergedHere.has(result) && diffSource(was) !== diffSource(next)) next = mergeReview(was, next, was, held)
  // Only a carry that moved something makes the tab differ from the file.
  if (next !== result.review && serializeReview(next) === serializeReview(result.review)) next = result.review
  review = next
  const before = was
  if (before) followReview(before, review)
  settleBox()
  if (next !== result.review && !(merged && submitting())) docApi.change({ ok: true, review: next })
  // The places the tab alone holds (GitHub drafts, question cards) follow the new diff, as merge.ts moved the saved ones.
  hub.adopted(before ?? review, review)
  // Reading repaired the file (duplicate ids merged or renamed, live steps lifted): write the repaired review back, once.
  if (result.repaired?.length) console.warn(`review-tour: repaired the review file: ${result.repaired.join('; ')}`)
  if (result.repaired?.length) docApi.change({ ok: true, review })
  // Another review in the file (a new round): the old one's view state is saved, its own is read.
  const another = !!before && (before.id !== review.id || !sameReview(before, review))
  if (another) {
    if (prefsTimer) writePrefs()
    prefsKey = ''
    drawn = loaded = false
    selected = new Set()
    cursor?.left()
  }
  // Found while the first frame draws (it can scan every workspace). A refused tab, or one whose bind is on its way with an
  // older text, is bound with this one: the write it had not shown, or the person's fix. After `drawn`: a refused tab draws
  // here, and another review is drawn only once its ledger and view state are (open).
  if (!bound) void bindHome(review, !!(refusal || binding))
  if (firstLoad || another) return void open(review, another)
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
if (orca.host.has('editor.readTypography')) await orca.host.call('editor.readTypography').then(applyTypography).catch((e: unknown) => console.warn('editor typography unavailable', e))
orca.on('editor.typography.changed', applyTypography)
onFrame('review.finish', () => review && openFinish())
onFrame('review.rebind', () => {
  bound = false // the worker just refused a request of this tab: `loads` again once it is bound
  void rebind()
})
let syncingAnswers = false
onFrame('review.diskChanged', async ({ tag }) => {
  if (tag && diskTags().includes(tag)) return
  if (syncingAnswers) return
  if (!boundFile || !review || submitting()) return markDiskChanged()
  syncingAnswers = true
  try {
    const shown = review
    const { text } = await whole('review.reload', { title: shown.title, findingIds: shown.findings.map((f) => f.id), ...(shown.id ? { id: shown.id } : {}) })
    if (review !== shown || submitting()) return
    const updated = await acceptDiskUpdate(docApi, text, shown)
    if (updated && review === shown) show(updated)
    else if (!tag || !diskTags().includes(tag)) markDiskChanged()
  } catch {
    markDiskChanged()
  } finally {
    syncingAnswers = false
  }
})
onFrame('review.reloadDisk', () => { markDiskChanged(); reloadDisk() })
onFrame('review.focusNext', () => {
  const f = current()
  const next = f && !f.decision ? f : panel.after(currentId)[0]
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
let wasHidden = false
new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(() => {
    // Orca hid the tab (display:none, 0 wide): keep the last layout, and the place, for when it shows again.
    if (!innerWidth) return void (wasHidden = true)
    if (review && listState().collapsed !== document.body.classList.contains('list-collapsed')) render()
    for (const s of sections.values()) fitHeight(s)
    walkEditor?.layout()
    if (wasHidden && !restore) putBack(shownAt)
    wasHidden = false
  })
}).observe(document.body)

/** The requested step can change before its file has been read into the walkthrough editor. */
function walkAtShownStop() {
  const stop = stopNow()
  return stop && walkStop && stop.key === walkStop.key && stop.path === walkStop.path && stop.ref === walkStop.ref &&
    stop.line === walkStop.line && stop.endLine === walkStop.endLine
}

/** What the cursor may point at in code: each file's diff sides, or the walkthrough's file. */
function codeViews(): CodeView[] {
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
    const whole = { path, editor: s.editor.getModifiedEditor(), toModel: (n: number) => modelLine(sides, n), fromModel: (m: number) => sides.newNos[m - 1] }
    views.push({ ...whole, side: 'new' })
    // A deleted file's one editor shows its old side (numbered by old lines): base:… places land there too.
    if (s.section.classList.contains('deleted')) views.push({ ...whole, side: 'old' })
    if (s.split) views.push({ path, side: 'old', editor: s.editor.getOriginalEditor(), toModel: (n) => sides.oldNos.indexOf(n) + 1 || undefined, fromModel: (m) => sides.oldNos[m - 1] })
  }
  return views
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
  } else if (focusMode && ref.side === 'new') {
    // Moving Monaco's caret onto a folded line makes the diff editor unfold it.
    const m = modelLine(s.sides, ref.line)
    if (m) s.editor.getModifiedEditor().setPosition({ lineNumber: m, column: 1 })
  }
  return s.section
}
function revealTarget(ref: AnchorRef) {
  const behavior = scrollBehavior()
  if (ref.kind === 'element') return void document.querySelector(`[data-anchor="${CSS.escape(ref.id)}"]`)?.scrollIntoView({ block: 'center', behavior })
  if (ref.kind !== 'lines') return
  if (walk && walkEditor) return walkEditor.revealLinesInCenter(ref.line, ref.endLine, behavior === 'smooth' ? 0 : 1)
  if (folded.delete(ref.path)) render() // the person asked to go there
  ensureTarget(ref)
  // A frame later: a file just opened has its editor, unfolded lines have their height.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const s = sections.get(ref.path)
    if (!s?.editor || s.host.hidden) return s?.section.scrollIntoView({ block: 'start', behavior })
    const old = ref.side === 'old' && s.split
    const m = old ? s.sides.oldNos.indexOf(ref.line) + 1 : modelLine(s.sides, ref.line)
    if (!m) return
    const ed = old ? s.editor.getOriginalEditor() : s.editor.getModifiedEditor()
    const y = s.track.getBoundingClientRect().top - diffEl.getBoundingClientRect().top + diffEl.scrollTop + ed.getTopForLineNumber(m)
    diffEl.scrollTo({ top: Math.max(0, y - diffEl.clientHeight / 3), behavior })
  }))
}
cursor = mountCursor({
  review: () => review,
  cost: () => costKey,
  current,
  walking: () => !!walk,
  walk: () => {
    const f = walk && review?.findings.find((x) => x.id === walk!.id)
    return f && walkStop && walkAtShownStop() ? { finding: f, at: walk!.at, total: walkStops(f, walk!.track).length, stop: walkStop } : undefined
  },
  blocked: () => mode.kind === 'finish',
  // A key mode (dismiss, comment, ask) or the inline GitHub box: the person is writing, not reading.
  // A focused text box counts too: a thread reply or any box the person is writing in.
  composing: () => (mode.kind !== 'none' && mode.kind !== 'finish') || hub.composing() || !!document.activeElement?.matches('textarea:not(.inputarea), input[type="text"]'),
  pr: hub.prFacts,
  ensure: ensureTarget,
  reveal: revealTarget,
  ask: (quote, sel) => {
    if (walk || current() || !sel?.path || !sel.line) return requestMore(quote)
    const side = sel.side === 'old' ? 'LEFT' as const : 'RIGHT' as const
    const line = sel.endLine ?? sel.line
    hub.compose(sel.path, { side, line, ...(line === sel.line ? {} : { startLine: sel.line, startSide: side }) }, undefined, quote)
  },
  flash: (text) => flash(text, 3000),
  codeViews,
  viewport: () => (walk ? walkHost : diffEl)
})

// Listening and the first text in one tick: Orca tells an outside write only to who listens then and never repeats it, so
// one missed here would be overwritten by the next decision. Writes before this are in `value` already.
// Orca may send the same text again (a write that changed nothing): what is on screen already shows it.
docApi.onReplace((value) => show(value, sameAsShown(value, review)))
show(docApi.value)
