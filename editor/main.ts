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
import { bindSettles, ofTab, pendingActions, sent, tab, waits, whole, why } from './pending'
import { css } from './style'
import { inferLevel, levelOf } from '../src/format'
import { codeOf, coded, type Key, locale, setLocale, t, text as textOf } from '../src/i18n'
import { diskTags, mergedHere, sameAsShown, start } from './sync'
import { fillHunks, mergeReview } from '../src/merge'
import { diffSource } from '../src/gh-model'
import { applyTheme, button, fitHeight, h, newId, now, renderDiff, sections, snippet, snipsShown, sweepSnips, wireDiff } from './diff'
import { addLive, askLive, checksPill, delta, gh, listenExplain, live, loadCost, loadSeen, lookAt, refreshChanges, refreshChecks, renderDelta, renderWalk, requestMore, scrollToCurrent, sendMore, setLive, walk, walkEditor, walkHost, walkStop, wireIndicators } from './walk'
import { keyLabel, modEnter } from '../src/cursor/geometry'
import { againBusy, againButton, bindKeys, listenHandoff, openFinish, renderBar, renderSummary, sentChip, statusPill } from './cards'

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
function viewKey(r: Review): string {
  const text = r.title + '\n' + r.files.map((f) => f.path).join('\n')
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return `view:${(hash >>> 0).toString(16)}`
}
// Orca allows a plugin 120 frame messages per 10 s across all its editors: J/K held down would spend them here.
// Short, because Orca drops this frame the moment another file tab is shown: a scroll must be in by then.
let prefsTimer = 0
const writePrefs = () => {
  clearTimeout(prefsTimer)
  prefsTimer = 0
  void orca.storage.set(prefsKey, prefs).catch((e: unknown) => console.warn('view state not saved', e))
}
const savePrefs = () => {
  clearTimeout(prefsTimer)
  prefsTimer = window.setTimeout(writePrefs, 300)
}
// Best effort: a frame being torn down may not get the write out, hence the short wait above too.
addEventListener('pagehide', () => prefsTimer && writePrefs())
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && prefsTimer && writePrefs())
async function loadPrefs(r: Review) {
  prefsKey = viewKey(r)
  const saved = (await orca.storage.get(prefsKey).catch(() => null)) as Partial<Prefs> | null
  const { split: _v2, scroll: stored, ...rest } = (saved && typeof saved === 'object' ? saved : {}) as Partial<Prefs> & { split?: unknown }
  const scroll = asScroll(stored)
  // Never `scroll: undefined`: Orca refuses a stored value that holds an undefined key, and the prefs would never save.
  prefs = { overrides: {}, listCollapsed: false, opened: [], ...rest, ...(scroll ? { scroll } : {}) }
  tabPicked = rest.tab === 'files' || rest.tab === 'findings' ? rest.tab : undefined
  focusMode = (await orca.storage.get(FOCUS_KEY).catch(() => null)) !== false
  diffMode = asMode(await orca.storage.get(DIFF_MODE_KEY).catch(() => null)) ?? asMode(await orca.settings.get('defaultDiffMode').catch(() => null)) ?? 'unified'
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
  | { kind: 'comment'; id: string }
  | { kind: 'more'; id: string; stepId?: string; quote?: Quote }
  | { kind: 'finish' }
export let review: Review | undefined
export let currentId: string | undefined
export let currentLine: { file: string; line: number } | undefined
export let selected = new Set<string>()
let undoStack: Undo[] = []
export let mode: Mode = { kind: 'none' }
export let draft = ''
export let expanded = new Set<string>()
let refreshed = false
/** The review shown before an outside write that came without its lines (refs-only): its places follow once they are read in.
 *  The GitHub boxes hold per file (editor/github.ts adopted). */
let heldPlaces: Review | undefined
/** The last review shown before a file that did not parse: the boxes are on its lines. */
let lastShown: Review | undefined
export let openTexts = new Set<string>() // cards whose long text the person expanded
export let message = ''
/** Why the last bind of this tab failed (a remote workspace, a file moved or gone, several files that hold it, a write it has
 *  not shown yet), with what to do, shown above the list until a bind succeeds. */
let unreachable = ''
/** The files that all hold this review, for the person to pick this tab's (review.bind `choose`), until a bind succeeds. */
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
export const docApi = await start()
/** The agent cursor; mounted once the page skeleton exists (bottom of this file). */
export let cursor: CursorApi | undefined

export function setReview(next: Review) {
  review = next
  docApi.change({ ok: true, review: next })
  render()
}
export function act(action: Action) {
  if (!review) return
  const { review: next, undo } = reduce(review, action)
  if (undo) undoStack.push(undo)
  setReview(next)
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
  const files = review.files.map((f) => f.path)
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
  mode = { kind: 'none' }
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
  const last = undoStack.pop()
  if (!last || !review) return
  const { review: next } = reduce(review, { ...last, at: now() })
  // Decided again in another tab, or answered by the agent since: that stays.
  if (next === review) return flash(t('toast.undoStale'), 4000)
  setReview(next)
  flash(t('toast.undone'), 2000)
}
export function openMode(next: Mode, text = '') {
  mode = next.kind === 'dismiss' ? { ...next, seen: decisionsOf(next.ids) } : next
  draft = text
  // Asking or noting counts as acting on the card (the tutorial's "press one now" step passes).
  if (next.kind === 'comment') cursor?.user('decision')
  render()
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-autofocus]')?.focus())
}
/** `handoff`: hand the finding to the agent (it waits on the agent's reply); else the comment is left for the agent to read. */
export function send(handoff = false) {
  if (mode.kind === 'more') return sendMore()
  if (mode.kind === 'comment') act({ type: 'ask', id: mode.id, entryId: newId(), text: draft, at: now(), handoff })
  mode = { kind: 'none' }
  draft = ''
  render()
}
export function cancel() {
  if (mode.kind !== 'none') mode = { kind: 'none' }
  else selected = new Set()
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
orca.plugin.on('worker.started', ({ gen }) => (waits.started(gen), boundGen !== undefined && gen !== boundGen && void rebind()))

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
export function putBack() {
  if (!restore) return
  diffEl.scrollTop = restore.diff
  const l = plist()
  if (l) l.scrollTop = restore.list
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
  showFile,
  filtered: (r) => skills.filtered(r),
  opened: () => prefs.opened,
  accept,
  dismiss: () => targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 }),
  mode: () => mode.kind,
  render,
  github: () => hub.listSection(),
  viewed: () => (hub.active() ? hub.viewedPaths() : undefined),
  tab: listTab,
  setTab: (tab) => ((tabPicked = prefs.tab = tab), savePrefs(), render()),
  files: () => (review ? review.files.map((f) => ({ ...lineCounts(f), path: f.path, status: f.status, threads: hub.threadCount(f.path), viewed: hub.viewedOf(f.path), seen: prefs.opened.includes(f.path), current: currentLine?.file === f.path })) : []),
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
  where: () => inWorkspace(review),
  render: () => render(),
  flash: (text) => flash(text, 4000),
  replace: (next, changed) => {
    // The view state follows the new file list (its key hashes the paths); a changed file is not seen any more.
    prefs.opened = prefs.opened.filter((p) => !changed.includes(p))
    // 새로고침 carried the places onto lines it read (linesIn first); the boxes follow from the diff shown.
    const was = review
    heldPlaces = undefined
    prefsKey = viewKey(next)
    savePrefs()
    setReview(next)
    if (was) hub.adopted(was, next)
    void refreshChecks() // the ones shown are the old head's
  },
  linesIn: async () => {
    if (heldPlaces && review?.repo) await diffLoad.run('diff', () => refreshDiff(review!, review!.repo!))
    if (heldPlaces) throw new Error(diffLoad.error('diff') || coded('error.diffMoved', { files: review!.files.filter((f) => !f.hunks).map((f) => f.path).join(', ') }))
  },
  openFiles: (paths) => {
    for (const p of paths) if (review?.files.some((f) => f.path === p)) expanded.add(p)
    render()
  },
  // The inline box's 질문: about the finding in view (walk or current), answered in its card.
  canAsk: () => !!(walk ? review?.findings.some((x) => x.id === walk!.id) : current()),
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
  rebind,
  session: () => hub.sessionAgent(),
  openAgent: () => hub.openSession(),
  opening: () => hub.opening(),
  openFailed: () => hub.openFailed(),
  // `bound`: only as review.bind found it (cancel writes there); `home` may be the file's own repo.workspacePath, a hint for lists.
  where: () => ({ ...hub.sessionWhere(), ...(inWorkspace(review).workspacePath ? { home: inWorkspace(review).workspacePath } : {}), ...(home ? { bound: home } : {}) }),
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
  if (!review) return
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
  const refused = unreachable ? [h('div', { class: 'hintbar', role: 'status' }, unreachable, ' ', ...choices.map((c) => button(`${c.ws}: ${c.rel}`, { class: 'btn sm', title: c.file, disabled: !!binding }, () => ((chosen = c.file), void rebind().then(render)))), button(t('action.retry'), { class: 'btn sm', disabled: !!binding }, () => void rebind().then(render)))] : []
  slots.hint.replaceChildren(...renderBrief(r), ...banners, ...refused, ...(hint ? [h('div', { class: 'hintbar', role: 'status' }, hint)] : []), ...renderDelta())
  const side = panel.render(r)
  if (slots.list.firstElementChild !== side) slots.list.replaceChildren(side) // kept attached: its scroll stays
  renderDiff(r)
  renderWalk()
  slots.bar.replaceChildren(renderBar())
  slots.overlay.replaceChildren(...(mode.kind === 'finish' ? [renderSummary(r)] : []), ...[hub.overlay()].filter((x): x is HTMLElement => !!x))
  refocus()
  pushStatus(r)
  cursor?.refresh()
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
export function loadDiff(again = false) {
  const r = review
  if (!r?.repo || r.files.every((f) => f.hunks) || (refreshed && !again)) return
  refreshed = true
  void diffLoad.run('diff', () => refreshDiff(r, r.repo!)).then((ok) => ok || flash(textOf(diffLoad.error('diff'))))
}
async function refreshDiff(r: Review, repo: NonNullable<Review['repo']>): Promise<void> {
  const { files } = await whole('review.refreshDiff', { base: repo.mergeBase ?? repo.base, head: readHead(repo) ?? repo.head }).catch((e: unknown) => {
    throw new Error(coded('error.diff', { error: why(e) }))
  })
  // Read for another review (its diff or workspace changed meanwhile): read again for the one shown, never pasted onto it.
  const at = (x: Review) => JSON.stringify([inWorkspace(x), diffSource(x)])
  if (!review || at(review) !== at(r)) return review?.repo && !review.files.every((f) => f.hunks) ? refreshDiff(review, review.repo) : undefined
  // A file git did not list stays without hunks: it is reported below, with 다시 시도, not shown empty.
  const was = review
  const held = heldPlaces
  let next: Review = { ...review, files: fillHunks(review, files) }
  // The lines an outside write came without are here: its places follow them from the review shown before it (show), and
  // only then must the review open (its places are still on the old lines).
  const all = held && fillHunks(review, files, false)
  const moved = all?.every((f) => f.hunks) && mergeReview(held!, { ...review, files: all }, held!)
  // Else the checked fill: what it cannot show is reported below, and the places wait for 다시 시도.
  if (moved && parseReview(serializeReview(moved)).ok) ((next = moved), (heldPlaces = undefined))
  setReview(next)
  hub.adopted(was, next)
  const left = next.files.filter((f) => !f.hunks).map((f) => f.path)
  if (left.length) throw new Error(coded('error.diffMoved', { files: left.join(', ') }))
}

/** The one owner of the tab's binding to its file on this side (the worker's is its panel map, src/worker.ts boundFiles):
 *  unbound (`home` unset) → binding (`binding`) → bound (`home`, `boundFile`, `boundGen`), or refused (`unreachable` says why
 *  and what to do). A worker restart, or a request the worker refused for a lost binding (it posts review.rebind), binds
 *  again (`again`) to `boundFile` only; several files that hold the review are the person's to pick (`choices`); `home` stays until a bind succeeds. A dropped call is asked again a few times; a
 *  coded answer is the worker's: a tab behind a write it has not shown yet asks once more when it shows it (ofTab), any
 *  other is said on the tab. */
function bindHome(r: Review, again = false): Promise<void> {
  if (binding) return (rebindAfter ||= again), binding
  if (!again && home) return Promise.resolve()
  binding = bindOnce(r).finally(() => {
    binding = undefined
    render()
    if (rebindAfter) (rebindAfter = false), void rebind()
  })
  bindSettles(binding)
  return binding
}
async function bindOnce(r: Review) {
  const pick = chosen
  chosen = undefined
  for (let tries = 3; tries > 0; tries--) {
    try {
      const x = await ofTab((tags) => sent('review.bind', { title: r.title, findingIds: r.findings.map((f) => f.id), ...inWorkspace(r), ...(r.id ? { id: r.id } : {}), tags, ...(pick ? { chosen: pick } : boundFile ? { rebound: boundFile } : {}) }))
      if (x.choose) return void ((choices = x.choose), (unreachable = t('handoff.choose', { n: choices.length })), render())
      choices = []
      if (x.gen) waits.seen(x.gen)
      home = x.workspacePath
      boundGen = x.gen
      boundFile = x.file ?? boundFile
      if (unreachable) (unreachable = ''), render()
      return
    } catch (e) {
      if (codeOf(String(e))) return void ((unreachable = textOf(String(e))), render())
      if (tries > 1) await new Promise((ok) => setTimeout(ok, 1500))
      else console.warn('review workspace not found', e)
    }
  }
}
/** `same`: the text already on screen (a write that changed nothing): everything but the redraw. */
async function show(result: ParseResult, first = false, same = false) {
  if (!result.ok) {
    lastShown = review ?? lastShown
    review = undefined
    if (hub.isLauncher(result.text)) {
      slots.top.replaceChildren()
      slots.bar.replaceChildren()
      return slots.overlay.replaceChildren(hub.openForm())
    }
    return renderError(result.errors)
  }
  const firstLoad = !review
  // An outside write took the place of lines this tab had read in (merge.ts keeps the file's diff when the tab's cannot hold its findings): read again.
  const had = new Set(review?.files.flatMap((f) => (f.hunks ? [f.path] : [])))
  const dropped = result.review.files.some((f) => !f.hunks && had.has(f.path))
  const was = review
  let next = result.review
  // A clean tab takes the disk's review without Orca's merge: its places follow the new diff by the same merge (src/merge.ts),
  // each file once it has lines to follow (one without waits for loadDiff, which carries the rest from `heldPlaces`). A dirty
  // tab's was merged already (editor/sync.ts), on a guess in such a file: loadDiff settles it the same way.
  const source = diffSource
  const from = heldPlaces ?? was
  if (!same) heldPlaces = undefined // held only until the next outside write, which carries from it or holds it again
  if (was && from && !first && !same && source(from) !== source(next)) {
    const { files } = next
    const waits = !!next.repo && files.some((f) => !f.hunks)
    if (waits) heldPlaces = from
    // The files that wait count as unchanged meanwhile, so no place on them is moved or marked.
    if (!mergedHere.has(result) && (!waits || files.some((f) => f.hunks))) next = { ...mergeReview(from, waits ? { ...next, files: files.map((f) => (f.hunks ? f : (from.files.find((x) => x.path === f.path) ?? f))) } : next, from), files }
  }
  // Only a carry that moved something makes the tab differ from the file.
  if (next !== result.review && serializeReview(next) === serializeReview(result.review)) next = result.review
  review = next
  if (next !== result.review) docApi.change({ ok: true, review: next })
  // The places the tab alone holds (GitHub drafts, question cards) follow the new diff, as merge.ts moved the saved ones.
  // A first load after a file that did not parse too: the boxes are still on the review shown before it.
  hub.adopted(was ?? lastShown ?? review, review)
  lastShown = undefined
  // Reading repaired the file (duplicate ids merged or renamed, live steps lifted): write the repaired review back, once.
  if (result.repaired?.length) console.warn(`review-tour: repaired the review file: ${result.repaired.join('; ')}`)
  if (result.repaired?.length) docApi.change({ ok: true, review })
  // Found while the first frame draws (it can scan every workspace); the git and file requests wait for it. A refused bind
  // is tried again on the next text from disk: the write it had not shown, or the person's fix.
  const bound = firstLoad || unreachable ? bindHome(review, !firstLoad) : Promise.resolve()
  if (firstLoad) {
    await loadPrefs(review)
    await loadCost(review)
    if (first) currentId = review.findings.some((f) => f.id === prefs.lastFocused) ? prefs.lastFocused : orderFindings(review)[0]?.id
  }
  // An outside update took the current finding away: a dismiss begun on it ends, like moving on with J/K.
  if (!current()) (currentId = orderFindings(review)[0]?.id), mode.kind === 'dismiss' && (mode = { kind: 'none' })
  if (first) settleUntil = performance.now() + 1500
  if (!same) render()
  // A tab left a while ago: the agent may have moved things since, so the current finding is shown instead.
  if (first && prefs.scroll && Date.now() - prefs.scroll.at < RESTORE_MAX_MS) restoreScroll(prefs.scroll)
  // A PR opened by URL names its PR; a checkout review needs its workspace first (below).
  if (review.github) hub.sync(review)
  if (first) cursor?.signal({ kind: 'review-opened', returning: firstLoad && !!prefs.lastFocused, ...(review.github && !review.findings.length ? { pr: true } : {}) })
  await bound
  if (firstLoad) skills.sessionLooked() // the review's workspace is known now: its skill list loads
  if (firstLoad && review) (await loadSeen(review), render())
  if (!review) return
  hub.sync(review)
  loadDiff(dropped)
  void refreshChanges()
  // The agent reported checks, or the review just opened: GitHub's are read again (at most every 30 s).
  if (first || review.checks?.at !== checksSeenAt) {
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
orca.plugin.on('review.finish', () => review && openFinish())
orca.plugin.on('review.rebind', () => void rebind())
orca.plugin.on('review.focusNext', () => {
  const f = current()
  const next = f && !f.decision ? f : panel.after(currentId)[0]
  if (next) focusFinding(next.id)
})
orca.plugin.on('explain.live', ({ requestId, answer, step, progress }) => {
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
    if (wasHidden && shownAt && !restore) {
      diffEl.scrollTop = shownAt.diff
      const l = plist()
      if (l) l.scrollTop = shownAt.list
    }
    wasHidden = false
  })
}).observe(document.body)

/** What the cursor may point at in code: each file's diff sides, or the walkthrough's file. */
function codeViews(): CodeView[] {
  const views: CodeView[] = []
  if (walk && walkEditor && walkStop) {
    const id = (n: number) => n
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
  current,
  walk: () => {
    const f = walk && review?.findings.find((x) => x.id === walk!.id)
    return f && walkStop ? { finding: f, at: walk!.at, total: walkStops(f, walk!.track).length, stop: walkStop } : undefined
  },
  blocked: () => mode.kind === 'finish',
  // A key mode (dismiss, comment, ask) or the inline GitHub box: the person is writing, not reading.
  // A focused text box counts too: a thread reply or any box the person is writing in.
  composing: () => (mode.kind !== 'none' && mode.kind !== 'finish') || hub.composing() || !!document.activeElement?.matches('textarea:not(.inputarea), input[type="text"]'),
  pr: () => (hub.active() ? { body: hub.prBody(), viewed: (p) => hub.viewedOf(p) === 'VIEWED', threads: hub.threadCount } : undefined),
  ensure: ensureTarget,
  reveal: revealTarget,
  ask: (text) => requestMore(text),
  flash: (text) => flash(text, 3000),
  codeViews,
  viewport: () => (walk ? walkHost : diffEl)
})

await show(docApi.value, true)
// Orca may send the same text again (a write that changed nothing): what is on screen already shows it.
docApi.onReplace((value) => void show(value, false, sameAsShown(value, review)))
