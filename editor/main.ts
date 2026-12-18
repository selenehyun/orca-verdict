import { DISMISS_REASONS, fileStatus, isOneSided, serializeReview, type Answer, type CodeRef, type FileStatus, type Finding, type Hunk, type ExplainRequest, type Note, type ParseResult, type Review, type ReviewFile, type Step } from '../src/format'
import { answerOf, answersOf, CHOICES, choiceLabel, claimOf, fileWindows, liftLiveSteps, openRequests, questionLabel, routeMode, verdictLabel, verifyPlace, walkStops, type Check, type ExplainAsk, type ExplainChoice, type ExplainFile, type Stop } from '../src/explain'
import {
  finishSummary,
  nextUndecided,
  orderFindings,
  progress,
  reduce,
  reasonLabel,
  resend,
  roundDone,
  sendBlocked,
  statusLine,
  type Action
} from '../src/decisions'
import { asMode, asScroll, isSplit as splitIn, stillness, toggleAll, toggleFile, type DiffMode, type Scroll, type ViewState } from '../src/diff-view'
import { buildSides, splitAnchor, splitRow, findingLines, hunkOf, hunkRanges, modelLine, zoneAnchors, type Sides } from '../src/diff-model'
import type { HandoffResult } from '../src/format'
import type { InvestigateResult } from '../src/investigator'
import '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { mountCursor, type CursorApi } from './cursor'
import { withQuote, type Quote } from '../src/cursor/interact'
import type { CodeView } from './cursor/anchors'
import type { AnchorRef } from '../src/cursor/cue'
import { mountPanel } from './panel/panel'
import { mountGithub, type HubHost } from './github'
import { mountSkills } from './skills'
import { dragLines, rangeAnchor, type DiffSide, type LineAnchor } from '../src/gh-model'
import { isStructured, looseHunks } from '../src/finding-rules'
import { listTitle } from '../src/panel-model'
import { css } from './style'
import { inferLevel, levelOf } from '../src/scale'
import { codeOf, coded, locale, setLocale, t, text as textOf, type Key } from '../src/i18n'
import { asLedger, breakdown, emptyLedger, ledgerKey, usd, type Ledger } from '../src/cost'
import { revertToDisk, sameAsShown, start } from './sync'
import { checkSummary, type CheckStatus, type ProjectCheck } from '../src/checks'
import { deltaItems, deltaOf, isEmpty, markSeen, snapshot, type Delta, type DeltaItem, type OutsideChange, type Seen } from '../src/delta'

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

type Child = Node | string | false | undefined | null
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k === 'class') el.className = String(v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children) if (c !== false && c !== undefined && c !== null) el.append(c)
  return el
}
function button(label: Child | Child[], attrs: Record<string, string | boolean | undefined>, onClick: () => void) {
  const b = h('button', { type: 'button', ...attrs }, ...(Array.isArray(label) ? label : [label]))
  b.addEventListener('click', onClick)
  return b
}
const now = () => new Date().toISOString()
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

// ---- per-person view state, kept in orca.storage (never in the shared document) ----
// Per review: per-file layout overrides, list collapsed, last focus, opened files, the list tab and where the
// diff and list were scrolled. Across reviews: the diff layout (DIFF_MODE_KEY); the defaultDiffMode setting
// only seeds it until the person picks one.
type Prefs = { overrides: Record<string, DiffMode>; listCollapsed: boolean; lastFocused?: string; opened: string[]; tab?: 'findings' | 'files'; scroll?: Scroll }
const DIFF_MODE_KEY = 'diffMode'
const FOCUS_KEY = 'focusMode'
let focusMode = true // F: dim what is not under review and fold quiet context
let prefsKey = ''
let prefs: Prefs = { overrides: {}, listCollapsed: false, opened: [] }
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
  const { split: _v2, ...rest } = (saved && typeof saved === 'object' ? saved : {}) as Partial<Prefs> & { split?: unknown }
  prefs = { overrides: {}, listCollapsed: false, opened: [], ...rest, scroll: asScroll(rest.scroll) }
  tabPicked = rest.tab === 'files' || rest.tab === 'findings' ? rest.tab : undefined
  focusMode = (await orca.storage.get(FOCUS_KEY).catch(() => null)) !== false
  diffMode = asMode(await orca.storage.get(DIFF_MODE_KEY).catch(() => null)) ?? asMode(await orca.settings.get('defaultDiffMode').catch(() => null)) ?? 'unified'
}
const viewState = (): ViewState => ({ mode: diffMode, overrides: prefs.overrides })
function setView(next: ViewState) {
  if (next.mode !== diffMode) void orca.storage.set(DIFF_MODE_KEY, next.mode).catch((e: unknown) => console.warn('diff layout not saved', e))
  diffMode = next.mode
  prefs.overrides = next.overrides
  savePrefs()
  render()
}

// ---- session state ----
type Mode =
  | { kind: 'none' }
  | { kind: 'dismiss'; ids: string[]; reason: number }
  | { kind: 'comment'; id: string }
  | { kind: 'more'; id: string; stepId?: string; quote?: Quote }
  | { kind: 'finish' }
let review: Review | undefined
let currentId: string | undefined
let currentLine: { file: string; line: number } | undefined
let selected = new Set<string>()
let undoStack: Action[] = []
let mode: Mode = { kind: 'none' }
let draft = ''
let expanded = new Set<string>()
let refreshed = false
let openTexts = new Set<string>() // cards whose long text the person expanded
let message = ''
/** Why this review's workspace can't be reached (a remote one), shown above the list while the tab is open. */
let unreachable = ''
let messageTimer = 0
/** The last action's result in the bar, for 2 s (errors stay until the next one). */
function flash(text: string, ms = 0, draw = true) {
  message = text
  clearTimeout(messageTimer)
  if (ms) messageTimer = window.setTimeout(() => ((message = ''), render()), ms)
  if (draw) render()
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
const scrollBehavior = (): ScrollBehavior => (reduceMotion.matches ? 'auto' : 'smooth')
function toggleFocus() {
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
const docApi = await start()
/** The agent cursor; mounted once the page skeleton exists (bottom of this file). */
let cursor: CursorApi | undefined

function setReview(next: Review) {
  review = next
  docApi.change({ ok: true, review: next })
  render()
}
function act(action: Action) {
  if (!review) return
  const { review: next, undo } = reduce(review, action)
  if (undo) undoStack.push(undo)
  setReview(next)
}
const current = () => review?.findings.find((f) => f.id === currentId)
/** A/D act on the X selection, else the current finding's whole same-cause group (the panel's ×N row). */
const targets = () => (selected.size ? [...selected] : currentId ? panel.targets(currentId) : [])

// ---- actions ----
function focusFinding(id: string | undefined, scroll = true) {
  if (!id || !review) return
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
function stepFinding(delta: number) {
  if (!review) return
  const order = orderFindings(review)
  if (!order.length) return
  const i = order.findIndex((f) => f.id === currentId)
  focusFinding(order[(i + delta + order.length) % order.length].id)
}
function stepFile(delta: number) {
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
  currentLine = { file: path, line: 1 }
  folded.delete(path)
  openFileSection(path)
  render()
  sections.get(path)?.section.scrollIntoView({ block: 'start', behavior: scrollBehavior() })
}
function afterDecision() {
  selected = new Set()
  mode = { kind: 'none' }
  const next = review && nextUndecided(review, currentId)
  if (next) focusFinding(next.id)
  else render()
}
function accept() {
  const ids = targets()
  if (!ids.length) return
  flash(t('toast.accepted', { n: ids.length }), 2000, false)
  act({ type: 'accept', ids, at: now() })
  afterDecision()
  decided(ids, 'accepted')
}
/** A decide finding: the option the person picked is its decision, handed over like any other. */
function choose(id: string, choice: string) {
  flash(t('toast.chosen', { choice }), 2000, false)
  act({ type: 'choose', ids: [id], choice, at: now() })
  afterDecision()
  decided([id], 'accepted')
}
/** Tells the cursor (after the next card is focused, so its cue is about the new screen). */
function decided(ids: string[], state: 'accepted' | 'dismissed') {
  if (!review) return
  const p = progress(review)
  cursor?.signal({ kind: 'decision', id: ids[0], state, decided: p.decided, remaining: p.total - p.decided })
}
function dismiss(reasonIndex: number, text: string) {
  if (mode.kind !== 'dismiss') return
  const n = mode.ids.length
  flash(t('toast.dismissed', { n, reason: reasonLabel(DISMISS_REASONS[reasonIndex]) }), 2000, false)
  const ids = mode.ids
  act({ type: 'dismiss', ids, reason: DISMISS_REASONS[reasonIndex], text: text.trim() || undefined, at: now() })
  afterDecision()
  decided(ids, 'dismissed')
}
function undo() {
  const last = undoStack.pop()
  if (!last || !review) return
  setReview(reduce(review, last).review)
  flash(t('toast.undone'), 2000)
}
function openMode(next: Mode, text = '') {
  mode = next
  draft = text
  // Asking or noting counts as acting on the card (the tutorial's "press one now" step passes).
  if (next.kind === 'comment') cursor?.user('decision')
  render()
  requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-autofocus]')?.focus())
}
/** `handoff`: hand the finding to the agent (it waits on the agent's reply); else the comment is left for the agent to read. */
function send(handoff = false) {
  if (mode.kind === 'more') return sendMore()
  if (mode.kind === 'comment') act({ type: 'ask', id: mode.id, entryId: newId(), text: draft, at: now(), handoff })
  mode = { kind: 'none' }
  draft = ''
  render()
}
function cancel() {
  if (mode.kind !== 'none') mode = { kind: 'none' }
  else selected = new Set()
  render()
}
function toggleFileSplit(path = currentLine?.file ?? current()?.file) {
  if (path) setView(toggleFile(viewState(), path))
}
/** New and deleted files have one side only: always one full-width editor, whatever Unified/Split says. */
const isSplit = (path: string) => splitIn(viewState(), path) && !oneSided(path)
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
function openFileSection(path: string) {
  expanded.add(path)
  if (!prefs.opened.includes(path)) {
    prefs.opened = [...prefs.opened, path]
    savePrefs()
  }
}
function openInOrca(path = currentLine?.file ?? current()?.file) {
  if (!path || !review) return
  orca.plugin
    .request('review.openFile', { ...inWorkspace(review), path })
    .catch((e: Error) => flash(t('error.openFile', { error: textOf(e.message) })))
}
// 에이전트에게 고치게 하기: what the worker says while it waits for the save, then who took the fix.
let handoff: { text?: string; result?: HandoffResult; error?: string } | undefined
const handoffBusy = () => !!handoff && !handoff.result && !handoff.error
/** The last hand-off: this session's, else the one the file records. Its key is the set of decisions it sent. */
const lastHandoff = () => handoff?.result ?? review?.handoff
/** Send is refused while one is in flight and for the same decisions again (double click, ⌘↵ repeat). */
const blocked = () => (review ? sendBlocked(review, lastHandoff()?.key, handoffBusy()) : 'busy')
/** ⌘↵, the finish command: nothing new to send says so instead of opening the dialog again. */
function openFinish() {
  if (blocked() === 'same') return flash(t('handoff.duplicate'), 2500, false)
  openMode({ kind: 'finish' })
}
function finish(handOff: boolean) {
  if (!handOff) {
    mode = { kind: 'none' }
    return render()
  }
  const why = blocked()
  if (why === 'same') flash(t('handoff.duplicate'), 2500, false)
  if (why || !review) return
  act({ type: 'submit', at: now() })
  const r = review
  handoff = { text: coded('handoff.sending') }
  render()
  const where = { title: r.title, findingIds: r.findings.map((f) => f.id), ...inWorkspace(r) }
  // The worker writes the file; the tab goes back to the file's text first so Orca shows no unsaved dot.
  // A failure puts the review back into the tab (a refused revert: the submitted one), so nothing is lost.
  orca.plugin
    .request('review.diskText', where)
    .then(async ({ text: base }) => {
      await revertToDisk(docApi, base).catch(() => setReview(r))
      return orca.plugin.request('review.handoff', { ...where, submitted: { text: serializeReview(r), base } })
    })
    .catch((e: Error) => {
      if (review) docApi.change({ ok: true, review })
      handoffEnded({ error: e.message })
    })
}
function handoffEnded(done: { result?: HandoffResult; error?: string }) {
  // The worker refused a duplicate: a short note, nothing else changes.
  if (codeOf(done.error) === 'handoff.duplicate') {
    handoff = undefined
    flash(t('handoff.duplicate'), 2500, false)
  } else handoff = done
  // Sent: the dialog closes; the header says who has it.
  if (done.result && mode.kind === 'finish') mode = { kind: 'none' }
  render()
}
const sentText = (last: { agent: string; at: string }) => t('handoff.sentChip', { agent: last.agent, time: new Date(last.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) })
/** The review's state in words: after a hand-off, who has it and since when (unless sentChip already says so). */
function statusPill(r: Review) {
  if (r.status === 'open') return null
  const last = lastHandoff()
  if (r.status === 'submitted' && last && !resend(r, last.key).changed) return null
  const label = r.status === 'submitted' && last ? sentText(last) : t(`reviewStatus.${r.status}`)
  return h('span', { class: 'st', 'aria-label': t('header.status', { status: label }) }, h('span', { class: 'dot', style: 'background: var(--add)', 'aria-hidden': 'true' }), label)
}
// ---- 다시 리뷰 요청: a finished round asks the same agent session for the next one ----
let againBusy = false
function againButton(r: Review) {
  if (!roundDone(r) && !againBusy) return null
  return button(againBusy ? t('again.busy') : t('again.offer'), { class: 'btn cta', title: t(againBusy ? 'again.busyHow' : 'again.offerHow'), disabled: againBusy, 'data-anchor': 'header.again' }, () => {
    againBusy = true
    render()
    orca.plugin
      .request('review.again', { title: r.title, findingIds: r.findings.map((f) => f.id), ...inWorkspace(r) })
      .then(() => flash(t('again.busyHow'), 4000, false))
      .catch((e: Error) => ((againBusy = false), flash(textOf(e.message)), render()))
  })
}
/** The header's hand-off state: sent and unchanged (who has it, since when), or how many decisions changed since. */
function sentChip(r: Review) {
  const last = lastHandoff()
  if (!last || handoffBusy()) return null
  const { changed } = resend(r, last.key)
  if (changed) return button([t('handoff.resend', { n: changed }), h('kbd', {}, '⌘↵')], { class: 'btn primary cta', 'aria-keyshortcuts': 'Meta+Enter', 'data-anchor': 'header.status' }, () => openMode({ kind: 'finish' }))
  return h('span', { class: 'progress', role: 'status', 'data-anchor': 'header.status' }, sentText(last))
}
orca.plugin.on('handoff.progress', ({ text }) => {
  if (handoffBusy()) (handoff = { text }), render()
})
orca.plugin.on('handoff.done', handoffEnded)
function renderHandoff(r: Review) {
  const done = handoff?.result ?? (r.status === 'submitted' ? r.handoff : undefined)
  if (done)
    return h(
      'div',
      { class: 'handoff', role: 'status' },
      h('span', {}, t('handoff.where', { path: t(done.queued ? 'handoff.queued' : `handoff.path.${done.path}`), workspace: done.workspace })),
      h('span', { class: 'who' }, `${done.agent}${done.sessionId ? ` · ${t('handoff.session', { id: done.sessionId.slice(0, 8) })}` : ''} · ${new Date(done.at).toLocaleTimeString(locale())}`),
      button(t('handoff.showTerminal'), { class: 'btn' }, () => {
        orca.plugin.request('review.focusTerminal', { terminalId: done.terminalId }).catch((e: Error) => flash(t('error.openTerminal', { error: textOf(e.message) })))
      }),
      // The worker wrote the file and the tab reloaded it: nothing to save.
      h('span', { class: 'who' }, t('handoff.noSave'))
    )
  const code = codeOf(handoff?.error)
  if (code && RETRY_IN_WORKSPACE.includes(code)) return h('div', { class: 'warn', role: 'alert' }, textOf(handoff!.error)) // only the focus was wrong
  if (handoff?.error) return h('div', { class: 'warn', role: 'alert' }, t('handoff.failed', { error: textOf(handoff.error).replace(/[.。．]\s*$/, '') || 'none' }))
  if (handoff?.text) return h('p', { class: 'hint', role: 'status' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), textOf(handoff.text))
  return h('p', { class: 'hint' }, t('handoff.savedNote'))
}

// ---- rendering ----
/** A finding's level in the open review's scale (its label and tone colour). */
const lvl = (f: { severity: string }) => (review ? levelOf(review, f.severity) : inferLevel(f.severity))
const sevVar = (f: { severity: string }) => `--sev: var(--tone-${lvl(f).tone})`

// The page keeps one skeleton; render() refills its slots so the Monaco editors inside `.diff` are never
// detached (a detached editor loses its layout and scroll position).
const slots = { top: h('div', { class: 'slot' }), hint: h('div', { class: 'slot' }), list: h('div', { class: 'slot list-slot' }), bar: h('div', { class: 'slot' }), overlay: h('div', { class: 'slot' }) }
const diffEl = h('main', { class: 'diff' })
// The walkthrough takes the diff's place while it is open (E).
const walkEl = h('section', { class: 'walk', hidden: true })
document.body.replaceChildren(slots.top, slots.hint, h('div', { class: 'body' }, slots.list, diffEl, walkEl), slots.bar, slots.overlay)

// ---- coming back to the tab ----
// Orca mounts only the shown file tab's editor, so switching tabs drops this frame and coming back is a fresh
// load; only orca.storage is kept. Where the diff and the list were scrolled goes into prefs as the person
// scrolls; on the next load it is put back while the editors settle (in place of scrolling to the current
// finding), and the diff stays hidden until its layout holds still, so it shows once, in place.
/** The scroll being put back, from the load until the person's first input. */
let restore: Scroll | undefined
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
function putBack() {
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
function listTab(): 'findings' | 'files' {
  return tabPicked ?? (review && !review.findings.some((f) => !f.decision) ? 'files' : 'findings')
}
/** The files tab opens every file, so the diffs scroll file by file; past this many they open on demand.
 *  shortcut: one Monaco editor per open file; a lazier list is needed before raising this much. */
const FILES_OPEN_MAX = 60
/** Files the person folded in the files tab. */
const folded = new Set<string>()
const autoOpen = (r: Review) => listTab() === 'files' && r.files.length <= FILES_OPEN_MAX
function lineCounts(file: ReviewFile) {
  let plus = 0
  let minus = 0
  for (const l of (file.hunks ?? []).flatMap((x) => x.lines)) l.type === 'add' ? plus++ : l.type === 'del' ? minus++ : 0
  return { plus, minus }
}
// GitHub PR sync (editor/github.ts): the PR's threads, Viewed and pending review, beside the findings.
const hub = mountGithub({
  sessionLooked: () => skills.sessionLooked(),
  viewed: () => cursor?.viewed(),
  review: () => review,
  where: () => inWorkspace(review),
  render: () => render(),
  flash: (text) => flash(text, 4000),
  replace: (next, changed) => {
    // The view state follows the new file list (its key hashes the paths); a changed file is not seen any more.
    prefs.opened = prefs.opened.filter((p) => !changed.includes(p))
    prefsKey = viewKey(next)
    savePrefs()
    setReview(next)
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
  session: () => hub.sessionAgent(),
  openAgent: () => hub.openSession(),
  opening: () => hub.opening(),
  where: () => ({ ...hub.sessionWhere(), ...(inWorkspace(review).workspacePath ? { home: inWorkspace(review).workspacePath } : {}) }),
  render: () => render(),
  flash: (text) => flash(text, 4000)
})

/** Handoff error codes that only mean "open the review's workspace and press again". */
const RETRY_IN_WORKSPACE: readonly Key[] = ['handoff.retryInWorkspace', 'handoff.notFocused']
/** How often the screen was drawn and editors made: read by the shots harness (scene tabswitch); plain counts. */
const counts = ((globalThis as unknown as { __verdict: { renders: number; editors: number } }).__verdict = { renders: 0, editors: 0 })
function render() {
  if (!review) return
  counts.renders++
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
        ? button([t('finish'), h('kbd', {}, '⌘↵')], { class: 'btn primary cta', 'aria-keyshortcuts': 'Meta+Enter', 'data-anchor': 'header.status' }, () => openMode({ kind: 'finish' }))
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
  slots.hint.replaceChildren(...renderBrief(r), ...banners, ...[unreachable, hint].filter(Boolean).map((x) => h('div', { class: 'hintbar', role: 'status' }, x)), ...renderDelta())
  const side = panel.render(r, skills.filtered(r))
  if (slots.list.firstElementChild !== side) slots.list.replaceChildren(side) // kept attached: its scroll stays
  renderDiff(r)
  renderWalk()
  slots.bar.replaceChildren(renderBar())
  slots.overlay.replaceChildren(...(mode.kind === 'finish' ? [renderSummary(r)] : []), ...[hub.overlay()].filter((x): x is HTMLElement => !!x))
  pushStatus(r)
  cursor?.refresh()
}

/** The review's header lines, each only when the agent wrote it: what the change does, the verdict, what it could not check. */
function renderBrief(r: Review): HTMLElement[] {
  const line = (cls: string, k: Key, v?: string) => (v ? h('p', { class: cls }, h('b', {}, t(k)), h('span', {}, v)) : null)
  const lines = [line('does', 'head.whatItDoes', r.whatItDoes), line('verdict', 'head.verdict', r.verdict), line('nc', 'head.notChecked', r.notChecked)].filter((x): x is HTMLParagraphElement => !!x)
  return lines.length ? [h('section', { class: 'brief', 'data-anchor': 'header.brief', 'aria-label': t('head.aria') }, ...lines)] : []
}

// ---- the diff: one Monaco diff editor per file, stacked ----
// Each file's `track` is as tall as its content, so the page scrolls as before; the editor inside is
// at most one screen tall and sticks to the top while its track passes, scrolled in step with the page
// (syncScroll). Monaco then draws only the lines on screen instead of every line of every file.
type Section = {
  section: HTMLElement
  head: HTMLElement
  track: HTMLElement
  host: HTMLElement
  /** Cards for a file whose diff is not read yet, shown as plain DOM. */
  loose: HTMLElement
  /** GitHub file-level threads (and a file comment being written), under the header. */
  top: HTMLElement
  /** Split view: cards sit here, across both columns, over empty zones that hold their place. */
  layer: HTMLElement
  editor?: monaco.editor.IStandaloneDiffEditor
  models?: { original: monaco.editor.ITextModel; modified: monaco.editor.ITextModel }
  sides: Sides
  key: string
  zones: string[]
  /** Split view: the empty zones on the original side that keep each card's place there. Monaco's diff editor
   *  lines the two sides up itself, counting these zones and wrapped lines; padding of our own on top made it
   *  pad back, and the space grew with every layout (a file thousands of pixels tall, mostly blank). */
  twins: string[]
  deco?: { original: monaco.editor.IEditorDecorationsCollection; modified: monaco.editor.IEditorDecorationsCollection }
  split: boolean
  /** Monaco has computed this editor's diff once (its height is final until something changes). */
  diffed?: boolean
  /** What the editor last drew (sectionSig); render() skips files whose signature is the same. */
  sig?: string
  drawn?: Hunk[]
}
const sections = new Map<string, Section>()
let settleUntil = 0

function renderDiff(r: Review) {
  diffEl.classList.toggle('focus', focusMode)
  const cur = current()
  r.files.forEach((file, i) => {
    let s = sections.get(file.path)
    if (!s) {
      s = { section: h('section', { class: 'file', 'aria-label': file.path }), head: h('header'), track: h('div', { class: 'track' }), host: h('div', { class: 'host' }), loose: h('div', { class: 'loose' }), top: h('div', { class: 'gh-top' }), layer: h('div', { class: 'zone-layer' }), sides: buildSides(file), key: '', zones: [], twins: [], split: false }
      s.track.append(s.host)
      s.section.append(s.head, s.top, s.track, s.loose)
      sections.set(file.path, s)
    }
    if (diffEl.children[i] !== s.section) diffEl.insertBefore(s.section, diffEl.children[i] ?? null)
    const findings = r.findings.filter((f) => f.file === file.path)
    const collapsed = autoOpen(r) ? folded.has(file.path) : findings.length === 0 && !expanded.has(file.path)
    const status = fileStatus(file)
    s.section.className = `file${collapsed ? ' collapsed' : ''}${cur?.file === file.path ? ' current' : ''}${status === 'modified' ? '' : ` one-sided ${status === 'deleted' ? 'deleted' : 'added'}`}`
    const head = fileHead(file, collapsed)
    s.section.replaceChild(head, s.head)
    s.head = head
    // A file GitHub gave no lines for (binary, no patch, a pure rename) says so instead of an empty editor.
    const noted = !!file.note && file.note !== 'rebuilt' && !file.hunks?.length
    s.track.hidden = s.host.hidden = collapsed || !file.hunks || noted
    s.top.replaceChildren(...(collapsed ? [] : [hub.fileThreads(file.path)].filter((x): x is HTMLElement => !!x)))
    s.loose.replaceChildren(
      ...(collapsed ? [] : noted ? [h('div', { class: 'hunk-head file-note' }, t(`file.note.${file.note!}`)), ...findings.map(renderCard)] : !file.hunks ? [h('div', { class: 'hunk-head' }, t('diff.loading')), ...findings.map(renderCard)] : [])
    )
    if (!collapsed && file.hunks && !noted) {
      // A file's editor is only redone when something it shows changed (each redo relays its zones).
      const sig = sectionSig(file, r)
      if (s.sig !== sig || !s.editor || s.drawn !== file.hunks) updateEditor(s, file, r)
      s.sig = sig
      s.drawn = file.hunks
    }
  })
  for (const [path, s] of sections)
    if (!r.files.some((f) => f.path === path)) {
      s.editor?.dispose()
      s.models?.original.dispose()
      s.models?.modified.dispose()
      s.section.remove()
      sections.delete(path)
    }
}

/** Everything a file's editor, cards and notes depend on. The current card also depends on the open
 *  mode, its expanded parts and its step checks. */
function sectionSig(file: ReviewFile, r: Review): string {
  const cur = current()
  const mine = cur?.file === file.path
  return JSON.stringify([
    r.findings.filter((f) => f.file === file.path),
    r.notes.filter((n) => n.file === file.path),
    hub.sig(file.path),
    isSplit(file.path),
    focusMode,
    typography,
    locale(),
    mine && [cur.id, mode, openTexts.has(cur.id), openSuggestions.has(cur.id), [...checks].filter(([k]) => k.startsWith(`${cur.id}/`))],
    // Live answer state and the "이전 답" fold are not in the document: without them here the card keeps its last frame.
    r.findings.filter((f) => f.file === file.path && (f.id === live?.id || earlierOpen.has(f.id))).map((f) => [f.id, earlierOpen.has(f.id), f.id === live?.id && [live.state, live.got, live.error]])
  ])
}

const statusLabel = (st: Exclude<FileStatus, 'modified'>) => t(`file.${st}`)
function fileHead(file: ReviewFile, collapsed: boolean) {
  const status = fileStatus(file)
  const { plus, minus } = lineCounts(file)
  return h(
    'header',
    { class: 'file-head' },
    button(file.path, { class: 'name', 'aria-expanded': String(!collapsed), 'aria-label': collapsed ? t('file.expand', { path: file.path }) : t('file.collapse', { path: file.path }) }, () => {
      if (review && autoOpen(review)) collapsed ? folded.delete(file.path) : folded.add(file.path)
      if (collapsed) openFileSection(file.path)
      else expanded.delete(file.path)
      render()
    }),
    file.previousPath ? h('span', { class: 'file-status renamed', title: file.previousPath }, t('file.renamedFrom', { path: file.previousPath })) : null,
    status === 'modified' ? null : h('span', { class: `file-status ${status}` }, statusLabel(status)),
    file.note === 'rebuilt' ? h('span', { class: 'file-status', title: t('file.note.rebuiltTitle') }, t('file.note.rebuilt')) : null,
    h('span', { class: 'plus' }, `+${plus}`),
    h('span', { class: 'minus' }, `−${minus}`),
    ...hub.fileHeadExtras(file.path),
    button([t('file.open'), h('kbd', {}, 'O')], { class: 'btn', 'aria-label': t('file.openAria', { path: file.path }), 'aria-keyshortcuts': 'O' }, () => openInOrca(file.path))
  )
}

let typography: monaco.editor.IEditorOptions = { fontSize: 13, wordWrap: 'off' }
const editorOptions = (): monaco.editor.IDiffEditorOptions => ({
  ...typography,
  readOnly: true,
  domReadOnly: true,
  originalEditable: false,
  glyphMargin: true,
  folding: false,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  // The page scrolls, not each editor: the wheel passes through (sideways scrolling: see the host's wheel handler).
  scrollbar: { vertical: 'hidden', horizontal: 'auto', alwaysConsumeMouseWheel: false, handleMouseWheel: false },
  overviewRulerLanes: 0,
  renderOverviewRuler: false,
  renderLineHighlight: 'none',
  contextmenu: false,
  stickyScroll: { enabled: false },
  occurrencesHighlight: 'off',
  selectionHighlight: false,
  matchBrackets: 'never',
  renderMarginRevertIcon: false,
  enableSplitViewResizing: false,
  lineDecorationsWidth: 8,
  diffWordWrap: 'inherit',
  // Focus view folds quiet context; lines with a finding stay (see revealAnchors).
  hideUnchangedRegions: { enabled: focusMode, contextLineCount: 2, minimumLineCount: 3, revealLineCount: 20 }
})

function updateEditor(s: Section, file: ReviewFile, r: Review) {
  const key = JSON.stringify(file.hunks)
  const split = isSplit(file.path)
  if (!s.editor) {
    const uri = (side: string) => monaco.Uri.parse(`review-${side}:/${encodeURI(file.path)}`)
    s.key = key
    s.sides = buildSides(file)
    // Models start with their text, so the first diff Monaco computes is the real one.
    s.models = { original: monaco.editor.createModel(s.sides.original, undefined, uri('original')), modified: monaco.editor.createModel(s.sides.modified, undefined, uri('modified')) }
    s.editor = monaco.editor.createDiffEditor(s.host, { ...editorOptions(), renderSideBySide: split, theme: 'orca' })
    counts.editors++
    s.editor.setModel(s.models)
    s.host.append(s.layer)
    const sideways = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      for (const side of [s.editor!.getModifiedEditor(), s.editor!.getOriginalEditor()]) side.setScrollLeft(side.getScrollLeft() + e.deltaX)
    }
    s.host.addEventListener('wheel', sideways, { passive: false })
    const ed = s.editor
    const mod = ed.getModifiedEditor()
    s.deco = { original: ed.getOriginalEditor().createDecorationsCollection(), modified: mod.createDecorationsCollection() }
    const fit = () => fitHeight(s)
    ed.getOriginalEditor().onDidContentSizeChange(fit)
    mod.onDidContentSizeChange(fit)
    ed.onDidUpdateDiff(() => {
      s.diffed = true
      revealAnchors(s, file.path)
      fit()
    })
    mod.onMouseDown((e) => {
      const line = e.target.position?.lineNumber
      if (!line) return
      const no = s.sides.newNos[line - 1]
      if (e.target.type === 2 || e.target.type === 3) {
        const hit = review?.findings.find((f) => f.file === file.path && f.line === no)
        if (hit) return focusFinding(hit.id, false)
      }
      if (no) currentLine = { file: file.path, line: no }
    })
    commentWidget(s, file.path, mod, 'new')
    commentWidget(s, file.path, ed.getOriginalEditor(), 'old')
    plusGutter(s, file.path, mod, 'new')
    plusGutter(s, file.path, ed.getOriginalEditor(), 'old')
  }
  const ed = s.editor
  if (s.key !== key) {
    s.key = key
    s.sides = buildSides(file)
    s.models!.original.setValue(s.sides.original)
    s.models!.modified.setValue(s.sides.modified)
  }
  const sides = s.sides
  ed.updateOptions({ ...editorOptions(), renderSideBySide: split })
  ed.getOriginalEditor().updateOptions({ lineNumbers: (n) => String(sides.oldNos[n - 1] ?? '') })
  ed.getModifiedEditor().updateOptions({ lineNumbers: (n) => String(sides.newNos[n - 1] ?? '') })
  s.split = split
  decorate(s, file.path, r)
  placeZones(s, file.path, r)
  fitHeight(s)
}

// ---- Outdated threads' own hunks ("no current line" panel): one small read-only diff editor each ----
type Snip = { el: HTMLElement; view: Parameters<HubHost['snippet']>[1]; editor?: monaco.editor.IStandaloneDiffEditor; models?: { original: monaco.editor.ITextModel; modified: monaco.editor.ITextModel }; opts?: string; split?: boolean }
/** By thread id: the element (and its editor) is the same node across renders, so it is not rebuilt each time. */
const snips = new Map<string, Snip>()
const snipsShown = new Set<string>()
// Made when first in view (the list clips it): a PR with many outdated threads does not build every editor up front.
const snipSeen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    snipSeen.unobserve(e.target)
    const id = (e.target as HTMLElement).dataset.snip!
    const sn = snips.get(id)
    if (sn) drawSnip(id, sn)
  }
})

function snippet(id: string, view: Snip['view']): HTMLElement {
  snipsShown.add(id)
  let sn = snips.get(id)
  if (sn && JSON.stringify(sn.view) !== JSON.stringify(view)) {
    disposeSnip(id, sn)
    sn = undefined
  }
  if (!sn) {
    const rows = view.file.hunks![0].lines.length + 1
    sn = { el: h('div', { class: 'host gh-snip', 'data-snip': id, role: 'group', 'aria-label': t('gh.originalHunk') }), view }
    const lh = (typography.lineHeight ?? 0) >= 8 ? typography.lineHeight! : Math.round((typography.fontSize ?? 13) * 1.5)
    sn.el.style.height = `${rows * lh}px` // a placeholder until it is drawn
    snips.set(id, sn)
    snipSeen.observe(sn.el)
  }
  sn.view = view
  sn.el.setAttribute('aria-label', t('gh.originalHunk'))
  if (sn.editor) drawSnip(id, sn)
  return sn.el
}

function drawSnip(id: string, sn: Snip) {
  const split = splitIn(viewState(), sn.view.file.path) && !isOneSided({ hunks: sn.view.file.hunks }) // by its lines: the file is marked modified (hunkView)
  const sides = buildSides(sn.view.file)
  if (!sn.editor) {
    const uri = (side: string) => monaco.Uri.parse(`snip-${side}:/${encodeURIComponent(id)}/${encodeURI(sn.view.file.path)}`)
    sn.models = { original: monaco.editor.createModel(sides.original, undefined, uri('original')), modified: monaco.editor.createModel(sides.modified, undefined, uri('modified')) }
    sn.editor = monaco.editor.createDiffEditor(sn.el, { ...editorOptions(), glyphMargin: false, hideUnchangedRegions: { enabled: false }, automaticLayout: true, theme: 'orca' })
    sn.editor.setModel(sn.models)
    const ed = sn.editor
    // The panel scrolls, not the editor; a sideways wheel scrolls its long lines (as the file diffs do).
    sn.el.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      for (const side of [ed.getModifiedEditor(), ed.getOriginalEditor()]) side.setScrollLeft(side.getScrollLeft() + e.deltaX)
    }, { passive: false })
    const fit = () => (sn.el.style.height = `${Math.max(ed.getModifiedEditor().getContentHeight(), sn.split ? ed.getOriginalEditor().getContentHeight() : 0)}px`)
    ed.getOriginalEditor().onDidContentSizeChange(fit)
    ed.getModifiedEditor().onDidContentSizeChange(fit)
    ed.onDidUpdateDiff(fit)
    ed.getOriginalEditor().updateOptions({ lineNumbers: (n) => String(sides.oldNos[n - 1] ?? '') })
    ed.getModifiedEditor().updateOptions({ lineNumbers: (n) => String(sides.newNos[n - 1] ?? '') })
    const mark = (lines: number[]) => [
      { range: new monaco.Range(1, 1, 1, 1), options: { isWholeLine: true, className: 'hunk-line', inlineClassName: 'hunk-text' } },
      ...lines.map((n) => ({ range: new monaco.Range(n, 1, n, 1), options: { isWholeLine: true, className: 'gh-range', marginClassName: 'gh-range gh-range-edge' } }))
    ]
    ed.getOriginalEditor().createDecorationsCollection(mark(sn.view.original))
    ed.getModifiedEditor().createDecorationsCollection(mark(sn.view.modified))
  }
  const opts = JSON.stringify([typography, split])
  if (sn.opts !== opts) {
    sn.opts = opts
    sn.split = split
    sn.editor.updateOptions({ ...editorOptions(), glyphMargin: false, hideUnchangedRegions: { enabled: false }, renderSideBySide: split })
  }
}

function disposeSnip(id: string, sn: Snip) {
  snipSeen.unobserve(sn.el)
  sn.editor?.dispose()
  sn.models?.original.dispose()
  sn.models?.modified.dispose()
  snips.delete(id)
}
/** After a render: editors of threads it no longer shows (panel folded, thread resolved or gone) go. */
function sweepSnips() {
  for (const [id, sn] of snips) if (!snipsShown.has(id)) disposeSnip(id, sn)
}

/** A selection of lines gets a Comment button at its end: a GitHub comment on those lines (pending review).
 *  The modified side is RIGHT (a deleted file's one editor shows the old side: LEFT); split's left is LEFT. */
function commentWidget(s: Section, path: string, ed: monaco.editor.ICodeEditor, view: 'new' | 'old') {
  const node = h('div', { class: 'gh-sel' })
  let shown = false
  const widget: monaco.editor.IContentWidget = { getId: () => `gh-sel-${view}-${path}`, getDomNode: () => node, getPosition: () => null }
  let pos: monaco.editor.IContentWidgetPosition | null = null
  widget.getPosition = () => pos
  ed.onDidChangeCursorSelection((e) => {
    const sel = e.selection
    const ok = (hub.active() || hub_canAsk()) && !sel.isEmpty() && e.source !== 'api'
    if (!ok) {
      if (shown) (ed.removeContentWidget(widget), (shown = false))
      if (codeSel?.ed === ed) codeSel = undefined
      return
    }
    const nos = view === 'new' ? s.sides.newNos : s.sides.oldNos
    const end = sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber
    const side: DiffSide = view === 'old' || s.section.classList.contains('deleted') ? 'LEFT' : 'RIGHT'
    const anchor = rangeAnchor(nos.slice(sel.startLineNumber - 1, end), side)
    codeSel = typeof anchor === 'string' ? undefined : { ed, open: () => openBox(s, path, view, sel.startLineNumber, end, anchor) }
    node.replaceChildren(
      typeof anchor === 'string'
        ? h('span', { class: 'gh-sel-why' }, t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff'))
        : button(hub.active() ? t('gh.comment') : t('agent.ask'), { class: 'btn primary sm', title: t('gh.commentTitle') }, () => {
            ed.removeContentWidget(widget)
            shown = false
            openBox(s, path, view, sel.startLineNumber, end, anchor)
          })
    )
    // On the last selected line, right of its text: below it a thread card (a view zone) would cover the button.
    pos = { position: { lineNumber: end, column: ed.getModel()?.getLineMaxColumn(end) ?? 1 }, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] }
    if (shown) ed.layoutContentWidget(widget)
    else (ed.addContentWidget(widget), (shown = true))
  })
}

/** The code selection the inline box would open on (? opens it, like the selection's button). */
let codeSel: { ed: monaco.editor.ICodeEditor; open: () => void } | undefined
const hub_canAsk = () => !!(walk ? review?.findings.some((x) => x.id === walk!.id) : current())
/** The inline box under the last selected line: GitHub comment / review comment, or 질문 about these lines. */
function openBox(s: Section, path: string, view: 'new' | 'old', from: number, to: number, anchor: LineAnchor) {
  const model = view === 'new' ? s.models!.modified : s.models!.original
  const text = Array.from({ length: to - from + 1 }, (_, i) => model.getLineContent(from + i)).join('\n')
  const ends = [anchor.startLine ?? anchor.line, anchor.line]
  const quote = { text, where: `${path.split('/').pop()}:${ends[0]}${ends[1] !== ends[0] ? `-${ends[1]}` : ''}${anchor.side === 'LEFT' ? ' base' : ''}` }
  hub.compose(path, anchor, undefined, quote)
}

/** GitHub's gutter "+": hover a line for the button, press and drag over lines of one side and one hunk,
 *  release to open the inline box under the last one; shift-press another "+" extends from the last start. */
let lastPlus: { path: string; view: 'new' | 'old'; line: number } | undefined
function plusGutter(s: Section, path: string, ed: monaco.editor.ICodeEditor, view: 'new' | 'old') {
  const hover = ed.createDecorationsCollection()
  const drag = ed.createDecorationsCollection()
  const nos = () => (view === 'new' ? s.sides.newNos : s.sides.oldNos)
  const usable = () => (hub.active() || hub_canAsk()) && (view === 'new' || s.split)
  let hovered = 0
  let dragging = false
  ed.onMouseMove((e) => {
    if (dragging) return
    const l = e.target.position?.lineNumber ?? 0
    const ok = l && usable() && nos()[l - 1] !== undefined ? l : 0
    if (ok === hovered) return
    hovered = ok
    hover.set(ok ? [{ range: new monaco.Range(ok, 1, ok, 1), options: { linesDecorationsClassName: 'gh-plus' } }] : [])
  })
  ed.onMouseLeave(() => {
    if (dragging) return
    hovered = 0
    hover.clear()
  })
  const lineAt = (e: MouseEvent) => ed.getTargetAtClientPoint(e.clientX, e.clientY)?.position?.lineNumber
  const side = (): DiffSide => (view === 'old' || s.section.classList.contains('deleted') ? 'LEFT' : 'RIGHT')
  const paint = (a: number, b: number) => {
    const [lo, hi] = dragLines(nos(), a, b)
    drag.set([{ range: new monaco.Range(lo, 1, hi, 1), options: { isWholeLine: true, className: 'gh-range ghr-composer', marginClassName: 'gh-range gh-range-edge ghr-composer' } }])
  }
  const finish = (a: number, b: number) => {
    const [lo, hi] = dragLines(nos(), a, b)
    const anchor = rangeAnchor(nos().slice(lo - 1, hi), side())
    if (typeof anchor === 'string') return flash(t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff'), 3000)
    lastPlus = { path, view, line: a }
    openBox(s, path, view, lo, hi, anchor)
  }
  const press = (e: PointerEvent | MouseEvent) => {
    if (e.button !== 0 || !(e.target as Element | null)?.closest?.('.gh-plus')) return
    e.preventDefault()
    e.stopPropagation()
    if (e.type !== 'pointerdown') return
    const at = lineAt(e) ?? hovered
    if (!at) return
    const a = e.shiftKey && lastPlus?.path === path && lastPlus.view === view ? lastPlus.line : at
    let b = at
    dragging = true
    paint(a, b)
    const move = (m: PointerEvent) => {
      const l = lineAt(m)
      if (l && l !== b) paint(a, (b = l))
    }
    const up = () => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      dragging = false
      drag.clear()
      finish(a, b)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
  }
  // Capture, so Monaco's own gutter press (a line selection) never starts.
  for (const type of ['pointerdown', 'mousedown'] as const) ed.getDomNode()!.addEventListener(type, press, true)
}

function fitHeight(s: Section) {
  const ed = s.editor
  if (!ed || !innerWidth) return // 0 wide: Orca hides the tab (display:none); laid out again when shown
  const mod = ed.getModifiedEditor().getContentHeight()
  const content = s.split ? Math.max(mod, ed.getOriginalEditor().getContentHeight()) : mod
  const stick = Math.max(0, s.head.offsetHeight - DIFF_PAD)
  const height = Math.min(content, Math.max(200, diffEl.clientHeight - stick))
  if (s.track.style.height !== `${content}px`) s.track.style.height = `${content}px`
  if (s.host.style.height !== `${height}px`) s.host.style.height = `${height}px`
  s.host.style.top = `${stick}px`
  ed.layout({ width: s.host.clientWidth, height })
  syncScroll(s)
  // Right after opening, card heights settle over a few frames: keep the current card (or, on a return, the
  // place the person left) in view meanwhile.
  if (restore) putBack()
  else if (performance.now() < settleUntil && current()?.file && sections.get(current()!.file) === s) requestAnimationFrame(() => scrollToCurrent('auto'))
}

const DIFF_PAD = 16 // .diff's top padding; the sticky file head sits that far above the visible top
/** The editor shows the part of its track that is under the sticky line, like the page had scrolled it. */
function syncScroll(s: Section, top = diffEl.getBoundingClientRect().top) {
  if (!s.editor || s.track.hidden) return
  const ed = s.editor.getModifiedEditor()
  const max = ed.getContentHeight() - s.host.offsetHeight
  const want = max <= 0 ? 0 : Math.min(max, Math.max(0, top - DIFF_PAD + s.head.offsetHeight - s.track.getBoundingClientRect().top))
  if (ed.getScrollTop() !== want) ed.setScrollTop(want)
}
diffEl.addEventListener('scroll', () => {
  const top = diffEl.getBoundingClientRect().top
  for (const s of sections.values()) syncScroll(s, top)
}, { passive: true })

const wholeLines = (model: monaco.editor.ITextModel, from: number, to: number) => new monaco.Range(from, 1, to, model.getLineMaxColumn(to))
function decorate(s: Section, path: string, r: Review) {
  const { sides, deco, models } = s
  if (!deco || !models) return
  const cur = current()
  const mod: monaco.editor.IModelDeltaDecoration[] = []
  const orig: monaco.editor.IModelDeltaDecoration[] = []
  for (const line of sides.headers) {
    mod.push({ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'hunk-line', inlineClassName: 'hunk-text' } })
  }
  // A new or deleted file is all one colour, drawn here: Monaco's diff of a whole file comes late (or not at all in a shot).
  const one = s.section.classList.contains('deleted') ? 'one-del' : s.section.classList.contains('one-sided') ? 'one-add' : ''
  if (one) sides.newNos.forEach((n, i) => n !== undefined && mod.push({ range: new monaco.Range(i + 1, 1, i + 1, 1), options: { isWholeLine: true, className: one } }))
  sides.oldNos.forEach((n, i) => n === undefined && orig.push({ range: new monaco.Range(i + 1, 1, i + 1, 1), options: { isWholeLine: true, className: 'hunk-line', inlineClassName: 'hunk-text' } }))
  // Gutter marker where each finding starts.
  for (const f of r.findings.filter((x) => x.file === path)) {
    const at = modelLine(sides, f.line)
    if (!at) continue
    const cls = `gm tone-${lvl(f).tone}${f.id === currentId ? ' current' : ''}${f.decision ? ' decided' : ''}`
    mod.push({ range: new monaco.Range(at, 1, at, 1), options: { glyphMarginClassName: cls, glyphMarginHoverMessage: { value: `${lvl(f).label}: ${f.title}` } } })
  }
  // The current finding's lines, and (focus view) every other hunk dimmed.
  const lines = cur?.file === path ? findingLines(sides, cur) : undefined
  if (lines) mod.push({ range: new monaco.Range(lines[0], 1, lines[1], 1), options: { isWholeLine: true, className: `hot-line tone-${lvl(cur!).tone}`, linesDecorationsClassName: `hot-edge tone-${lvl(cur!).tone}` } })
  if (focusMode && sides.newNos.length) {
    const live = lines ? hunkOf(sides, lines[0]) : -1
    hunkRanges(sides).forEach((hr, k) => {
      if (k === live) return
      mod.push({ range: wholeLines(models.modified, hr.new[0], hr.new[1]), options: { inlineClassName: 'dim' } })
      orig.push({ range: wholeLines(models.original, hr.old[0], hr.old[1]), options: { inlineClassName: 'dim' } })
    })
  }
  // GitHub line threads: the lines each comment covers, on the side it was made on.
  const ghFile = r.files.find((f) => f.path === path)
  for (const m of ghFile ? hub.marks(ghFile) : []) {
    const opts = { isWholeLine: true, className: `gh-range ${m.cls}`, marginClassName: `gh-range gh-range-edge ${m.cls}` }
    for (const n of m.modified) mod.push({ range: new monaco.Range(n, 1, n, 1), options: opts })
    for (const n of m.original) orig.push({ range: new monaco.Range(n, 1, n, 1), options: opts })
  }
  deco.modified.set(mod)
  deco.original.set(orig)
}

/** Focus view hides unchanged stretches; a cursor on a line keeps it shown, so put one on every line
 *  a finding or note points at (cursors are hidden by CSS). */
function revealAnchors(s: Section, path: string) {
  if (!focusMode || !s.editor || !review) return
  const lines = [...review.findings.filter((f) => f.file === path).flatMap((f) => [f.line, f.endLine ?? f.line]), ...review.notes.filter((n) => n.file === path).map((n) => n.line)]
    .map((no) => modelLine(s.sides, no))
    .filter((x): x is number => !!x)
  if (lines.length) s.editor.getModifiedEditor().setSelections(lines.map((l) => new monaco.Selection(l, 1, l, 1)))
}

/** Last measured zone heights, so a re-render starts at the right height and nothing jumps. */
const zoneHeights = new Map<string, number>()
/** Cards and notes as view zones under their line, in the modified editor. */
function placeZones(s: Section, path: string, r: Review) {
  const mod = s.editor!.getModifiedEditor()
  const findings = orderFindings(r).filter((f) => f.file === path)
  const byLine = new Map<number, HTMLElement[]>()
  const put = (line: number, el: HTMLElement) => byLine.set(line, [...(byLine.get(line) ?? []), el])
  for (const { id, afterLine } of zoneAnchors(s.sides, findings)) put(afterLine, renderCard(findings.find((f) => f.id === id)!))
  for (const n of r.notes.filter((x) => x.file === path)) put(modelLine(s.sides, n.line) ?? Math.max(s.sides.newNos.length, 1), renderNote(n))
  const ghFile = r.files.find((f) => f.path === path)
  // Split: a thread on deleted (LEFT) rows goes under its last deleted row on the left editor, with a twin on
  // the right on the same row. Unified keeps it on the line above the deletion (see placeThread's oldLine).
  const underOld = new Map<number, { els: HTMLElement[] }>()
  const own = new Map<number, HTMLElement[]>()
  if (ghFile)
    for (const z of hub.zones(ghFile))
      if (z.oldLine && s.split) underOld.set(z.oldLine, { els: [...(underOld.get(z.oldLine)?.els ?? []), z.el] })
      else if (z.own && s.split) own.set(z.afterLine, [...(own.get(z.afterLine) ?? []), z.el])
      else put(z.afterLine, z.el)
  const cur = current()
  const lay = mod.getLayoutInfo()
  s.layer.replaceChildren()
  s.layer.style.setProperty('--code-left', `${s.editor!.getOriginalEditor().getLayoutInfo().contentLeft}px`)
  const orig = s.editor!.getOriginalEditor()
  // Split: a card goes where both sides have the same lines above it, with an empty twin on the left.
  const twins: { afterLine: number; zone: monaco.editor.IViewZone }[] = []
  const leftCards: { oldLine: number; els: HTMLElement[]; key: string; twin: () => void }[] = []
  mod.changeViewZones((acc) => {
    for (const id of s.zones) acc.removeZone(id)
    s.zones = []
    const placed = new Map<number, { orig: number; els: HTMLElement[] }>()
    for (const [afterLine, els] of byLine) {
      const at = s.split ? splitAnchor(s.sides, afterLine) : { orig: 0, mod: afterLine }
      placed.set(at.mod, { orig: at.orig, els: [...(placed.get(at.mod)?.els ?? []), ...els] })
    }
    // Split, the box being written: under its own last line, its twin on the same row on the left.
    for (const [afterLine, els] of own) placed.set(afterLine, { orig: splitRow(s.sides, afterLine, 'new'), els: [...(placed.get(afterLine)?.els ?? []), ...els] })
    for (const [afterLine, { orig: origLine, els }] of placed) {
      const key = `${path}:${s.split}:${afterLine}:${els.map((e) => e.className).join()}`
      // Unified: the evidence lines' left edge runs on down the margin into the open card's rail.
      const holdsCard = !s.split && cur && els.some((e) => e.id === `card-${cur.id}`)
      const margin = holdsCard ? h('div', { class: 'zone-link', style: `${sevVar(cur)}; --x: ${lay.decorationsLeft + 2}px; --w: ${lay.contentLeft - lay.decorationsLeft - 2}px; --y: ${els.findIndex((e) => e.id === `card-${cur.id}`) * 36 + 30}px` }) : undefined
      const twin = s.split ? { domNode: h('div', { class: 'zone' }), afterLineNumber: origLine, heightInPx: 0, ordinal: 1, showInHiddenAreas: true } : undefined
      const placedZone = addZone(mod, acc, afterLine, els, zoneHeights.get(key) ?? els.length * 40, (px) => {
        zoneHeights.set(key, px)
        if (twin) (twin.heightInPx = px), orig.changeViewZones((a) => twinIds.has(twin) && a.layoutZone(twinIds.get(twin)!))
      }, { layer: s.split ? s.layer : undefined, margin, ordinal: 1 })
      s.zones.push(placedZone.id)
      if (twin) {
        twin.heightInPx = placedZone.zone.heightInPx ?? 0
        twins.push({ afterLine: origLine, zone: twin })
      }
    }
    for (const [oldLine, { els }] of underOld) {
      const key = `${path}:${s.split}:old${oldLine}:${els.map((e) => e.className).join()}`
      const twin: monaco.editor.IViewZone = { domNode: h('div', { class: 'zone' }), afterLineNumber: splitRow(s.sides, oldLine), heightInPx: zoneHeights.get(key) ?? els.length * 40, ordinal: 1, showInHiddenAreas: true }
      const id = acc.addZone(twin)
      s.zones.push(id)
      leftCards.push({ oldLine, els, key, twin: () => ((twin.heightInPx = zoneHeights.get(key) ?? twin.heightInPx), mod.changeViewZones((a) => a.layoutZone(id))) })
    }
  })
  const twinIds = new Map<monaco.editor.IViewZone, string>()
  orig.changeViewZones((acc) => {
    for (const id of s.twins) acc.removeZone(id)
    s.twins = twins.map((t) => {
      const id = acc.addZone(t.zone)
      twinIds.set(t.zone, id)
      return id
    })
    for (const c of leftCards) s.twins.push(addZone(orig, acc, c.oldLine, c.els, zoneHeights.get(c.key) ?? c.els.length * 40, (px) => (zoneHeights.set(c.key, px), c.twin()), { layer: s.layer, ordinal: 1 }).id)
  })
}

/** A view zone holding DOM: a zone has a fixed height, so measure it once Monaco has laid it out, and
 *  again whenever it resizes. */
function addZone(
  ed: monaco.editor.ICodeEditor,
  acc: monaco.editor.IViewZoneChangeAccessor,
  afterLine: number,
  els: HTMLElement[],
  guess: number,
  measured?: (px: number) => void,
  opts: { layer?: HTMLElement; margin?: HTMLElement; ordinal?: number } = {}
): { id: string; zone: monaco.editor.IViewZone } {
  const inner = h('div', { class: 'zone-inner' }, ...els)
  // suppressMouseDown: true makes Monaco take the press (preventDefault + focus): no card click or text selection.
  const zone: monaco.editor.IViewZone = { afterLineNumber: afterLine, heightInPx: guess, domNode: h('div', { class: 'zone' }, opts.layer ? null : inner), marginDomNode: opts.margin, suppressMouseDown: false, showInHiddenAreas: true, ...(opts.ordinal !== undefined ? { ordinal: opts.ordinal } : {}) }
  if (opts.layer) {
    // The zone stays empty and only reserves the height; the content rides above both columns at its top.
    const slot = h('div', { class: 'zone layer-zone' }, inner)
    opts.layer.append(slot)
    zone.onDomNodeTop = (top) => (slot.style.top = `${top}px`)
  }
  const id = acc.addZone(zone)
  new ResizeObserver(() =>
    requestAnimationFrame(() => {
      const px = inner.offsetHeight
      if (!inner.isConnected || !px || px === zone.heightInPx) return
      zone.heightInPx = px
      ed.changeViewZones((a) => a.layoutZone(id))
      measured?.(px)
    })
  ).observe(inner)
  return { id, zone }
}

// ---- explanations: whole files, checks, the walkthrough ----
type FileText = { text?: string; error?: string }
/** Whole-file text per (ref, path), for this editor session only. Embedded content first, then git. */
const fileCache = new Map<string, Promise<FileText>>()
/** The workspace that holds this editor's file (review.bind, once when it opens). Never the focus at
 *  request time: the person may have moved it to a bot chat or another worktree since. */
let home: string | undefined
/** The review's workspace for a worker request. Orca rejects an input with an undefined field
 *  ("input: Invalid input"), so with neither a bound workspace nor `repo.workspacePath` it sends none. */
const inWorkspace = (r: Review | undefined) => {
  const at = home ?? r?.repo?.workspacePath
  return at ? { workspacePath: at } : {}
}
function fileText(ref: CodeRef, path: string): Promise<FileText> {
  const key = `${ref}:${path}`
  const r = review!
  let got = fileCache.get(key)
  if (!got) {
    const embedded = r.files.find((f) => f.path === path)?.content?.[ref]
    got =
      embedded !== undefined
        ? Promise.resolve({ text: embedded })
        : r.repo
          ? orca.plugin.request('file.read', { ...inWorkspace(r), ref: r.repo[ref], path }).then(
              ({ text }) => ({ text }),
              (e: Error) => ({ error: e.message })
            )
          : Promise.resolve({ error: coded('error.noSource') })
    fileCache.set(key, got)
  }
  return got
}
/** Each code step and hop, checked against the real file: `${findingId}/${stop.key}`. */
const checks = new Map<string, Check | 'pending'>()
const checkOf = (f: Finding, s: Stop) => (s.kind === 'claim' ? undefined : checks.get(`${f.id}/${s.key}`))
/** One redraw for a burst of checks landing together (a card's stops resolve in the same few ms on open). */
let soonFrame = 0
function renderSoon() {
  cancelAnimationFrame(soonFrame)
  soonFrame = requestAnimationFrame(() => render())
}
function checkStops(f: Finding) {
  for (const s of [walkStops(f), ...answersOf(f).map((a) => walkStops(f, a.id))].flat()) {
    const key = `${f.id}/${s.key}`
    if (s.kind === 'claim' || checks.has(key)) continue
    checks.set(key, 'pending')
    void fileText(s.ref, s.path).then((ft) => {
      checks.set(key, verifyPlace(s, ft.text))
      renderSoon()
    })
  }
}
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'
const stopLabel = (s: Stop) => (s.kind === 'claim' ? t('step.claim') : `${s.path.split('/').pop()}:${s.line}`)
/** `① 주장 → ② client.ts:20 → …`; every stop opens the walkthrough there. */
function stopStrip(f: Finding, stops: Stop[], at?: number, track?: string) {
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
let walk: { id: string; at: number; track?: string } | undefined
let walkStop: Stop | undefined // the stop the walk editor shows (for the cursor)
let walkEditor: (monaco.editor.ICodeEditor & monaco.IDisposable) | undefined
let walkDeco: monaco.editor.IEditorDecorationsCollection | undefined
let walkZone: string | undefined
let walkToken = 0
const walkViews = new Map<string, unknown>() // view state per file, so returning to a file keeps its place
const walkHost = h('div', { class: 'walk-host' })

function openWalk(id: string, at = 0, track?: string) {
  const f = review?.findings.find((x) => x.id === id)
  if (!f || !walkStops(f, track).length) return
  if (currentId !== id) focusFinding(id, false)
  walk = { id, at, ...(track ? { track } : {}) }
  render()
}
function closeWalk(understood = false) {
  walk = undefined
  walkStop = undefined
  cursor?.signal({ kind: 'walk-closed' })
  if (understood) flash(t('walk.done'), 2000, false)
  render()
  requestAnimationFrame(() => scrollToCurrent('auto'))
}
function walkStep(delta: number) {
  const f = walk && review?.findings.find((x) => x.id === walk!.id)
  if (!f) return
  const n = walkStops(f, walk!.track).length
  if (walk!.at + delta >= n) return closeWalk(true)
  walk = { ...walk!, at: Math.max(0, walk!.at + delta) }
  render()
}

// ---- 묻기 (?): asked in the card or at a walkthrough step, answered on the spot (explained, or checked) ----
// The answer is its own track (explain.answers): the finding's chain is never changed by it.
/** The one answer being written (or that failed), for its card. */
type Live = { id: string; requestId: string; answerId: string; choice: ExplainChoice; text: string; request: ExplainRequest; state: 'thinking' | 'error' | 'partial'; error?: string; got: number; stepId?: string; investigate?: boolean; progress?: string[] }
let live: Live | undefined
let liveChain = Promise.resolve()

/** Opens the one ask box: in the walkthrough it asks about the step on screen, else about the finding.
 *  A selection the person just made comes quoted in it (its ask offer, or ? while the offer shows). */
function requestMore(quote = cursor?.selectionQuote()) {
  const f = walk ? review?.findings.find((x) => x.id === walk!.id) : current()
  if (!f) return
  const stepId = walk && walkStop ? walkStop.stepId : undefined
  openMode({ kind: 'more', id: f.id, ...(stepId ? { stepId } : {}), ...(quote ? { quote } : {}) })
  // The CLI starts while the person picks: the answer meets a process that is already up.
  void orca.plugin.request('explain.warm', {}).catch(() => null)
}
function sendMore(choice: ExplainChoice = 'more') {
  if (mode.kind !== 'more') return
  const f = review?.findings.find((x) => x.id === (mode as { id: string }).id)
  const text = withQuote(draft.trim(), mode.quote)
  const stepId = mode.stepId
  mode = { kind: 'none' }
  draft = ''
  if (f) void askLive(f, choice, text, stepId)
}
/** Investigations end as an event (they can outlast a request): their waiters, by request id. */
const investigations = new Map<string, (r: InvestigateResult) => void>()
async function askLive(f: Finding, choice: ExplainChoice, text: string, stepId?: string) {
  const investigate = choice === 'more' && routeMode(text) === 'investigate'
  const requestId = newId()
  const answerId = `answer-${requestId}` // its own id: answers and requests are different lists
  // The review agent still gets the request, as before: with the answer (answeredLive, so the finding
  // stays the person's), or alone when no answer came. shortcut: closing the editor mid-answer drops
  // it; write it up front with a pending mark if that matters.
  const said = [choice === 'more' ? undefined : choiceLabel(choice), text].filter(Boolean).join(': ')
  const request: ExplainRequest = { id: requestId, kind: choice === 'path' ? 'trace' : text ? 'question' : 'more', ...(said ? { text: said } : {}), at: now() }
  live = { id: f.id, requestId, answerId, choice, text, request, state: 'thinking', got: 0, ...(stepId ? { stepId } : {}), ...(investigate ? { investigate, progress: [] } : {}) }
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
  const files: ExplainFile[] = []
  for (const p of places.values()) {
    const ft = await fileText(p.ref, p.path)
    if (ft.text !== undefined) for (const w of fileWindows(ft.text, p.focus)) files.push({ path: p.path, ref: p.ref, ...w })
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
  if (investigate) return investigateLive(f, ask)
  // An agent session is attached: the question goes to it, with the finding and the code; it answers in
  // the finding's thread (review_answer). The on-the-spot CLI answer stays the fallback without one.
  if (hub.sessionReady()) {
    live = undefined
    cursor?.thinking(false)
    act({ type: 'request', id: f.id, request })
    const where = `${f.file}:${f.line}${f.endLine ? `-${f.endLine}` : ''}`
    const context = [`Finding "${f.title}" (id ${f.id}) at ${where}: ${f.message}`, ...files.filter((x) => x.ref === 'head' && x.path === f.file).map((x) => `\`\`\` (from line ${x.from})\n${x.text}\n\`\`\``)].join('\n')
    void hub.askAgent([choice === 'more' ? undefined : choiceLabel(choice), text].filter(Boolean).join(': ') || t('agent.explainFinding'), context, { id: f.id, review: { title: review!.title, findingIds: review!.findings.map((x) => x.id) } })
    return render()
  }
  const r: { answer?: string; steps: Step[]; error?: string } = await orca.plugin
    .request('explain.ask', { ask }, { timeoutMs: 60_000 })
    .catch((e: Error) => ({ steps: [] as Step[], error: /timeout/i.test(e.message) ? coded('live.timeout', { s: 60 }) : e.message }))
  // What a lost event did not bring still lands, once.
  if (r.answer) addLive(requestId, { answer: r.answer })
  for (const step of r.steps) addLive(requestId, { step })
  await liveChain
  if (live?.requestId !== requestId) return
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
async function investigateLive(f: Finding, ask: ExplainAsk) {
  const { requestId } = ask
  const done = new Promise<InvestigateResult>((resolve) => investigations.set(requestId, resolve))
  const started = await orca.plugin
    .request('explain.investigate', { ask, ...inWorkspace(review) })
    .catch((e: Error) => ({ started: false, error: e.message }))
  const r = started.started ? await done : { evidence: [], ms: 0, error: started.error ?? coded('live.notStarted') }
  investigations.delete(requestId)
  const l = live
  if (l?.requestId !== requestId || !review) return
  cursor?.thinking(false)
  if (!r.verdict) {
    act({ type: 'request', id: l.id, request: l.request })
    live = { ...l, state: 'error', error: r.error ?? coded('live.noVerdict') }
    return render()
  }
  const answer: Answer = { ...newAnswer(l), answer: r.answer, verdict: r.verdict, ...(r.evidence.length ? { evidence: r.evidence } : {}) }
  const request = { ...l.request, answeredLive: now() }
  setReview({
    ...review,
    findings: review.findings.map((x) =>
      x.id === f.id ? { ...x, explain: { steps: x.explain?.steps ?? [], requests: [...(x.explain?.requests ?? []).filter((q) => q.id !== requestId), request], answers: [...answersOf(x), answer] } } : x
    )
  })
  live = undefined
  render()
}
function cancelLive() {
  const l = live
  if (!l || l.state !== 'thinking') return
  void orca.plugin.request('explain.cancel', { requestId: l.requestId }).catch(() => null)
}
orca.plugin.on('explain.done', ({ requestId, result }) => investigations.get(requestId)?.(result))

/** One streamed piece of the answer (its sentence or a step): code checked against the real files,
 *  saved into the answer's own track, and on the first step the walkthrough starts on that track.
 *  In arrival order. */
function addLive(requestId: string, piece: { answer?: string; step?: Step }) {
  liveChain = liveChain.then(async () => {
    const f = live?.requestId === requestId ? review?.findings.find((x) => x.id === live!.id) : undefined
    if (!f || !review) return
    const had = answerOf(f, live!.answerId)
    const { step } = piece
    if (step && had?.steps.some((s) => s.id === step.id)) return
    if (!step && (!piece.answer || had?.answer)) return
    if (step) {
      // Checked before it shows, like the agent's steps: an unverified one says so from the first frame.
      const probe: Finding = { ...f, explain: { steps: [], requests: [], answers: [{ id: live!.answerId, choice: live!.choice, at: now(), steps: [step] }] } }
      for (const s of walkStops(probe, live!.answerId)) if (s.kind !== 'claim') checks.set(`${f.id}/${s.key}`, verifyPlace(s, (await fileText(s.ref, s.path)).text))
    }
    const l = live
    if (l?.requestId !== requestId || !review) return
    const first = !l.got
    const firstStep = !!step && !had?.steps.length
    live = { ...l, got: l.got + 1 }
    const update = (x: Finding): Finding => {
      const answers = answersOf(x)
      const cur = answers.find((a) => a.id === l.answerId) ?? newAnswer(l)
      const next = { ...cur, ...(piece.answer ? { answer: piece.answer } : {}), steps: step ? [...cur.steps, step] : cur.steps }
      // The person got an answer: the finding stays theirs (the agent still sees the request).
      const request = { ...l.request, answeredLive: now() }
      const requests = x.explain?.requests.some((q) => q.id === requestId) ? x.explain.requests : [...(x.explain?.requests ?? []), request]
      return { ...x, explain: { steps: x.explain?.steps ?? [], requests, answers: answers.some((a) => a.id === l.answerId) ? answers.map((a) => (a.id === l.answerId ? next : a)) : [...answers, next] } }
    }
    setReview({ ...review, findings: review.findings.map((x) => (x.id === f.id ? update(x) : x)) })
    // Content is arriving: it is the answer now, so the cursor's busy label goes.
    if (first) cursor?.thinking(false)
    // Only when the person is still on that card and not already walking: never move them.
    if (firstStep && currentId === f.id && mode.kind === 'none' && !walk) openWalk(f.id, 0, l.answerId)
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

function renderWalk() {
  const f = walk && review?.findings.find((x) => x.id === walk!.id)
  const stops = f ? walkStops(f, walk!.track) : []
  if (!f || !stops.length) {
    walk = undefined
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
  walkEl.replaceChildren(
    h(
      'header',
      { class: 'narration', style: sevVar(f) },
      walkHeadline(f, walk!.track),
      stopStrip(f, stops, at, walk!.track),
      h(
        'div',
        { class: 'nav', 'data-anchor': 'walk.nav' },
        h('span', { class: 'where', role: 'status', 'aria-live': 'polite' }, t('walk.where', { at: at + 1, n: stops.length, place: `${stop.path}:${stop.line}${stop.endLine && stop.endLine !== stop.line ? `–${stop.endLine}` : ''}` })),
        h('span', { class: 'spacer' }),
        button(t('walk.prev'), { class: 'btn', disabled: at === 0, 'aria-keyshortcuts': 'ArrowLeft' }, () => walkStep(-1)),
        last
          ? button(t('walk.close'), { class: 'btn primary', 'aria-keyshortcuts': 'Space' }, () => closeWalk(true))
          : button(t('walk.next'), { class: 'btn primary', 'aria-keyshortcuts': 'Space ArrowRight', 'data-anchor': 'walk.next' }, () => walkStep(1)),
        button([h('kbd', {}, '?'), ` ${t('ask.button')}`], { class: 'btn', 'aria-keyshortcuts': '?' }, () => requestMore()),
        button([h('kbd', {}, 'Esc'), ` ${t('walk.back')}`], { class: 'btn', 'aria-keyshortcuts': 'Escape' }, () => closeWalk())
      ),
      ...stepAsk(f, stop)
    ),
    walkHost
  )
  void showStop(f, stop, at, stops.length)
}

async function showStop(f: Finding, stop: Stop, at: number, total: number) {
  const token = ++walkToken
  const ft = await fileText(stop.ref, stop.path)
  if (token !== walkToken) return
  if (!walkEditor) {
    walkEditor = monaco.editor.create(walkHost, { ...typography, readOnly: true, domReadOnly: true, minimap: { enabled: false }, glyphMargin: false, folding: false, scrollBeyondLastLine: false, renderLineHighlight: 'none', contextmenu: false, stickyScroll: { enabled: false }, occurrencesHighlight: 'off', lineDecorationsWidth: 8, padding: { top: 8, bottom: 8 } })
    walkDeco = walkEditor.createDecorationsCollection()
  }
  const ed = walkEditor
  const uri = monaco.Uri.parse(`walk-${stop.ref}:/${encodeURI(stop.path)}`)
  const text = ft.text ?? t('walk.unreadable', { ref: stop.ref, path: stop.path, error: textOf(ft.error) })
  const ext = stop.path.slice(stop.path.lastIndexOf('.'))
  const language = monaco.languages.getLanguages().find((l) => l.extensions?.includes(ext))?.id
  const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(text, language, uri)
  const prev = ed.getModel()
  if (prev !== model) {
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
  ed.changeViewZones((acc) => {
    if (walkZone) acc.removeZone(walkZone)
    walkZone = addZone(ed, acc, to, [note], 96).id
  })
  ed.revealLinesInCenter(from, to)
  walkStop = stop
  cursor?.signal({ kind: 'walk-step', findingId: f.id, at, total })
}

function scrollToCurrent(behavior: ScrollBehavior = scrollBehavior()) {
  const f = current()
  const s = f && sections.get(f.file)
  if (!f || !s) return
  if (!s.editor || s.host.hidden) return s.loose.querySelector(`#card-${CSS.escape(f.id)}`)?.scrollIntoView({ block: 'center', behavior })
  const line = findingLines(s.sides, f)?.[1] ?? zoneAnchors(s.sides, [f])[0].afterLine
  const y = s.track.getBoundingClientRect().top - diffEl.getBoundingClientRect().top + diffEl.scrollTop + s.editor.getModifiedEditor().getTopForLineNumber(line)
  diffEl.scrollTo({ top: Math.max(0, y - diffEl.clientHeight / 3), behavior })
}

// ---- Monaco theme from Orca's --orca-* variables ----
const probe = h('span', { style: 'display:none' })
document.body.append(probe)
const ctx2d = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!
/** Any CSS colour (variables, color-mix, oklch) as #rrggbbaa, which Monaco's theme needs. */
function hex(expr: string): string {
  probe.style.color = ''
  probe.style.color = expr
  ctx2d.clearRect(0, 0, 1, 1)
  ctx2d.fillStyle = getComputedStyle(probe).color
  ctx2d.fillRect(0, 0, 1, 1)
  return '#' + [...ctx2d.getImageData(0, 0, 1, 1).data].map((v) => v.toString(16).padStart(2, '0')).join('')
}
function applyTheme() {
  const dark = document.documentElement.classList.contains('dark')
  const bg = hex('var(--orca-background)')
  monaco.editor.defineTheme('orca', {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': bg,
      'editor.foreground': hex('var(--orca-foreground)'),
      'editorGutter.background': bg,
      'editorLineNumber.foreground': hex('color-mix(in srgb, var(--orca-muted-foreground) 70%, transparent)'),
      'editorLineNumber.activeForeground': hex('color-mix(in srgb, var(--orca-muted-foreground) 70%, transparent)'),
      'editor.selectionBackground': hex('color-mix(in srgb, var(--focus) 30%, transparent)'),
      'diffEditor.insertedLineBackground': hex('color-mix(in srgb, var(--add) var(--tint), transparent)'),
      'diffEditor.removedLineBackground': hex('color-mix(in srgb, var(--del) var(--tint), transparent)'),
      // Whole added/removed lines carry both the line and the text colour, so the text one stays light.
      'diffEditor.insertedTextBackground': hex('color-mix(in srgb, var(--add) var(--tint-line), transparent)'),
      'diffEditor.removedTextBackground': hex('color-mix(in srgb, var(--del) var(--tint-line), transparent)'),
      'diffEditorGutter.insertedLineBackground': '#00000000',
      'diffEditorGutter.removedLineBackground': '#00000000',
      'diffEditor.diagonalFill': hex('color-mix(in srgb, var(--orca-muted-foreground) 12%, transparent)'),
      'diffEditor.unchangedRegionBackground': hex('var(--orca-muted)'),
      'diffEditor.unchangedRegionForeground': hex('var(--orca-muted-foreground)'),
      'diffEditor.unchangedCodeBackground': '#00000000',
      'scrollbarSlider.background': hex('color-mix(in srgb, var(--orca-muted-foreground) 20%, transparent)'),
      'editorHoverWidget.background': hex('var(--orca-popover)'),
      'editorHoverWidget.foreground': hex('var(--orca-popover-foreground)'),
      'editorHoverWidget.border': hex('var(--orca-border)')
    }
  })
  monaco.editor.setTheme('orca')
}
function miniDiff(text: string) {
  const lines = text.split('\n')
  const isDiff = lines.some((l) => /^[+-]/.test(l))
  return h(
    'div',
    { class: 'rows' },
    ...lines.map((l) => {
      const t = isDiff && l[0] === '+' ? 'add' : isDiff && l[0] === '-' ? 'del' : 'ctx'
      return h('div', { class: `row ${t}` }, h('span', { class: 'sign' }, t === 'add' ? '+' : t === 'del' ? '−' : ' '), h('span', { class: 'code' }, isDiff ? l.slice(1) : l))
    })
  )
}
function hunksDiff(hunks: Hunk[]) {
  return h(
    'div',
    { class: 'rows' },
    ...hunks.flatMap((hk) => hk.lines.map((l) => h('div', { class: `row ${l.type}` }, h('span', { class: 'sign' }, l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '), h('span', { class: 'code' }, l.text))))
  )
}

/** The fix, hunk by hunk, each under what it serves: another finding, or a reason (marked: it serves none),
 *  or nothing (marked: unexplained). Fixes attached before hunks were explained show plain. */
function fixHunks(f: Finding) {
  const fix = f.fix!
  const loose = looseHunks(fix)
  return h(
    'div',
    { class: 'fix-hunks' },
    ...fix.hunks.map((hk, i) => {
      const note = fix.notes?.[i]
      const other = note?.findingId && note.findingId !== f.id ? review?.findings.find((x) => x.id === note.findingId) : undefined
      const label = other ? t('fix.serves', { title: listTitle(other) }) : note && !note.findingId && note.reason ? t('fix.reason', { reason: note.reason }) : fix.notes && !note ? t('fix.unexplained') : ''
      const isLoose = loose.includes(i)
      return h('div', { class: `fix-hunk${isLoose ? ' loose' : ''}`, 'data-anchor': isLoose && loose[0] === i ? 'card.fix.loose' : undefined }, label ? h('div', { class: 'hunk-note' }, label) : null, hunksDiff([hk]))
    })
  )
}
/** 배경 / 무슨 일 / 결과 / 고치려면, each only when written; exact edits under 고치려면. */
function cardParts(f: Finding) {
  const part = (k: Key, v?: string | HTMLElement | null) => (v ? [h('dt', {}, t(k)), h('dd', {}, v)] : [])
  const sugg = f.suggestion ? (f.suggestion.split('\n').some((l) => /^[+-]/.test(l)) ? miniDiff(f.suggestion) : f.suggestion) : null
  const edits = (f.edits ?? []).map((e) =>
    h('div', { class: 'edit' }, h('div', { class: 'label' }, t('part.edit', { place: `${e.path.split('/').pop()}:${e.line}` })), miniDiff([...e.before.split('\n').map((l) => `-${l}`), ...e.after.split('\n').map((l) => `+${l}`)].join('\n')))
  )
  return h(
    'dl',
    { class: 'parts', 'data-anchor': 'card.parts' },
    ...part('part.background', f.background),
    ...part('part.what', f.message),
    ...part('part.result', f.consequence),
    ...part('part.fix', sugg || edits.length ? h('div', {}, sugg, ...edits) : null)
  )
}
/** The one line the finding rests on: the rule (its place opens the guide), the requirement, or the scenario. */
function basisLine(f: Finding) {
  const b = f.basis
  if (!b) return null
  const ref = b.ref
    ? b.kind === 'rule'
      ? button(b.ref, { class: 'link ref', title: t('basis.open') }, () => openInOrca(b.ref!.replace(/:\d+$/, '')))
      : h('span', { class: 'ref' }, b.ref)
    : null
  return h('div', { class: 'basis', 'data-anchor': 'card.basis' }, h('span', { class: 'k' }, t(`basis.${b.kind}`)), h('q', {}, b.quote.replace(/\s+/g, ' ').trim()), ref)
}
function revisitLine(f: Finding) {
  const v = f.revisit
  if (!v) return null
  const what = v.state === 'chosen' ? t('revisit.chose', { choice: v.choice ?? '' }) : t('revisit.dismissed', { reason: reasonLabel(v.reason ?? 'false-positive') }) + (v.text ? ` — ${v.text}` : '')
  return h('div', { class: 'revisit', role: 'note' }, h('b', {}, t('row.revisit')), h('span', {}, t('revisit.line', { decision: what, commit: v.commit.slice(0, 7) })))
}

const kbtn = (label: string, key: string, attrs: Record<string, string | boolean | undefined>, onClick: () => void) =>
  button([label, h('kbd', {}, key)], { class: 'btn', ...attrs }, onClick)
const openSuggestions = new Set<string>() // the person opened the suggestion; kept across re-renders

/** The current finding is the one open card; every other finding is a one-line row. */
function renderCard(f: Finding) {
  const where = `${f.file.split('/').pop()}:${f.line}${f.endLine && f.endLine !== f.line ? `–${f.endLine}` : ''}`
  const status = statusLine(f)
  if (f.id !== currentId) {
    const st = status.join(' · ') || t('status.undecided')
    return button(
      [h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 't' }, f.title), h('span', { class: 'st' }, st)],
      { class: `chip${f.decision ? ' muted' : ''}`, id: `card-${f.id}`, 'data-anchor': `chip.${f.id}`, style: sevVar(f), 'aria-label': t('card.openAria', { level: lvl(f).label, title: f.title, status: st }) },
      () => focusFinding(f.id, false)
    )
  }
  if (isStructured(f)) return renderPartsCard(f, where, status)
  const claim = claimOf(f)
  const lead = claim?.text ?? f.message
  const more = claim ? [f.message, claim.suggestion].filter((x): x is string => !!x && x !== claim.text) : []
  const textOpen = openTexts.has(f.id)
  const long = lead.length > 200 || more.length > 0
  const suggLines = f.suggestion?.split('\n').length ?? 0
  const sugg = f.suggestion ? h('details', { class: 'sugg', open: openSuggestions.has(f.id), 'data-anchor': 'card.suggestion' }, h('summary', {}, t('card.suggestion', { n: suggLines })), miniDiff(f.suggestion)) : null
  sugg?.addEventListener('toggle', () => ((sugg as HTMLDetailsElement).open ? openSuggestions.add(f.id) : openSuggestions.delete(f.id)))
  return h(
    'article',
    { class: `card${f.decision ? ' decided' : ''}`, id: `card-${f.id}`, style: sevVar(f), 'aria-label': t('card.aria', { level: lvl(f).label, title: f.title }), tabindex: '-1', 'data-anchor': 'card' },
    h(
      'div',
      { class: 'card-body' },
      h('h3', { 'data-anchor': 'card.title' }, f.title),
      h(
        'div',
        { class: 'meta' },
        h('span', { class: 'st' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), lvl(f).label),
        h('span', { class: 'st' }, where),
        ...status.map((x, i) => h('span', { class: `st${f.fix && i === status.length - 1 ? ' fixed' : ''}` }, x))
      ),
      h('p', { class: `claim${textOpen ? '' : ' clamp'}`, 'data-anchor': 'card.claim' }, lead),
      ...(textOpen ? more.map((x) => h('p', { class: 'claim-more' }, x)) : []),
      long
        ? button(textOpen ? t('card.less') : t('card.more'), { class: 'more', 'aria-expanded': String(textOpen) }, () => {
            textOpen ? openTexts.delete(f.id) : openTexts.add(f.id)
            render()
          })
        : null,
      ...explainParts(f),
      sugg,
      f.fix && f.fix.hunks.length
        ? h(
            'div',
            { class: `fix${delta().fixed.includes(f.id) || fixPending(f) ? ' new' : ''}`, 'data-anchor': 'card.fix' },
            h(
              'div',
              { class: 'label' },
              fixPending(f) ? h('b', { class: 'fixed-tag' }, t('fix.fixed')) : null,
              f.fix.commit ? t('card.fixCommit', { hash: f.fix.commit.slice(0, 7) }) : t('card.fixUncommitted', { base: f.fix.base?.slice(0, 7) ?? 'HEAD' }),
              f.fix.verdict ? h('span', { class: 'verdict' }, t(f.fix.verdict === 'ok' ? 'fix.okDone' : 'fix.reopenedDone')) : null
            ),
            fixHunks(f)
          )
        : null,
      f.thread.length
        ? h('div', { class: 'thread', role: 'log', 'aria-label': t('aria.comments'), 'data-anchor': 'card.thread' }, ...f.thread.map((m) => h('div', { class: `msg ${m.from}` }, h('span', { class: 'who' }, m.from === 'human' ? (m.handoff === false ? t('who.me') : t('who.meHanded')) : t('who.agent')), m.text)))
        : null
    ),
    mode.kind === 'comment' && mode.id === f.id ? renderComment() : null,
    cardFoot(f)
  )
}

/** A v4 card: the title says what happens; the basis in one line; the four parts; then as before. */
function renderPartsCard(f: Finding, where: string, status: string[]) {
  const card = renderLegacyTail(f)
  return h(
    'article',
    { class: `card parts-card${f.decision ? ' decided' : ''}`, id: `card-${f.id}`, style: sevVar(f), 'aria-label': t('card.aria', { level: lvl(f).label, title: f.title }), tabindex: '-1', 'data-anchor': 'card' },
    h(
      'div',
      { class: 'card-body' },
      h('h3', { 'data-anchor': 'card.title' }, f.title),
      h(
        'div',
        { class: 'meta' },
        h('span', { class: 'st' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), lvl(f).label),
        h('span', { class: 'st' }, where),
        f.confidence === 'plausible' ? h('span', { class: 'st unverified', title: t('conf.plausibleTitle') }, t('conf.plausible')) : null,
        f.agreedBy?.length ? h('span', { class: 'st agreed', title: t('agreed.title', { who: f.agreedBy.join(', ') }) }, t('agreed.badge', { who: f.agreedBy.join('·') })) : null,
        ...status.map((x, i) => h('span', { class: `st${f.fix && i === status.length - 1 ? ' fixed' : ''}` }, x))
      ),
      revisitLine(f),
      basisLine(f),
      cardParts(f),
      ...card
    ),
    mode.kind === 'comment' && mode.id === f.id ? renderComment() : null,
    cardFoot(f)
  )
}
/** What every card shows after its text: the step chain and ask row, the fix, the thread. */
function renderLegacyTail(f: Finding): (HTMLElement | null)[] {
  return [
    ...explainParts(f),
    f.fix && f.fix.hunks.length
      ? h(
          'div',
          { class: `fix${delta().fixed.includes(f.id) || fixPending(f) ? ' new' : ''}`, 'data-anchor': 'card.fix' },
          h(
            'div',
            { class: 'label' },
            fixPending(f) ? h('b', { class: 'fixed-tag' }, t('fix.fixed')) : null,
            f.fix.commit ? t('card.fixCommit', { hash: f.fix.commit.slice(0, 7) }) : t('card.fixUncommitted', { base: f.fix.base?.slice(0, 7) ?? 'HEAD' }),
            f.fix.verdict ? h('span', { class: 'verdict' }, t(f.fix.verdict === 'ok' ? 'fix.okDone' : 'fix.reopenedDone')) : null
          ),
          fixHunks(f)
        )
      : null,
    f.thread.length
      ? h('div', { class: 'thread', role: 'log', 'aria-label': t('aria.comments'), 'data-anchor': 'card.thread' }, ...f.thread.map((m) => h('div', { class: `msg ${m.from}` }, h('span', { class: 'who' }, m.from === 'human' ? (m.handoff === false ? t('who.me') : t('who.meHanded')) : t('who.agent')), m.text)))
      : null
  ]
}

/** The card's last row: what to do in one sentence, then the buttons, all the same weight. */
function cardFoot(f: Finding) {
  if (mode.kind === 'dismiss') {
    const m = mode
    return h(
      'div',
      { class: 'card-foot', role: 'group', 'aria-label': t('aria.dismissReason'), 'data-anchor': 'card.actions' },
      h('span', { class: 'say' }, t('card.dismissSay', { n: m.ids.length })),
      h('span', { class: 'spacer' }),
      ...DISMISS_REASONS.map((r, i) => kbtn(reasonLabel(r), String(i + 1), { 'aria-keyshortcuts': String(i + 1), 'data-autofocus': i === 0 }, () => dismiss(i, draft))),
      kbtn(t('action.cancel'), 'Esc', { 'aria-keyshortcuts': 'Escape' }, cancel)
    )
  }
  const stops = walkStops(f)
  if (fixPending(f))
    return h(
      'div',
      { class: 'card-foot', role: 'toolbar', 'aria-label': t('aria.decision'), 'data-anchor': 'card.actions' },
      h('span', { class: 'say' }, t('fix.say')),
      h('span', { class: 'spacer' }),
      kbtn(t('fix.ok'), 'A', { 'aria-keyshortcuts': 'A', 'data-anchor': 'btn.fixOk' }, () => fixVerdict(f.id, 'ok')),
      kbtn(t('fix.reopen'), 'R', { 'aria-keyshortcuts': 'R', 'data-anchor': 'btn.reopen' }, () => fixVerdict(f.id, 'reopened')),
      kbtn(t('action.comment'), 'C', { 'aria-keyshortcuts': 'C', 'data-anchor': 'btn.ask' }, startComment)
    )
  if (f.options?.length)
    return h(
      'div',
      { class: 'card-foot options', role: 'toolbar', 'aria-label': t('aria.decision'), 'data-anchor': 'card.actions' },
      h('span', { class: 'say' }, f.decision?.choice ? t('card.sayDecided') : t('decide.say')),
      h(
        'div',
        { class: 'opts', 'data-anchor': 'card.options' },
        ...f.options.slice(0, 9).map((o, i) => kbtn(o, String(i + 1), { class: 'btn opt', 'aria-keyshortcuts': String(i + 1), 'aria-pressed': String(f.decision?.choice === o) }, () => choose(f.id, o)))
      ),
      h('span', { class: 'spacer' }),
      stops.length ? kbtn(t('action.explain'), 'E', { 'aria-keyshortcuts': 'E', 'data-anchor': 'btn.explain' }, () => openWalk(f.id)) : null,
      kbtn(t('action.comment'), 'C', { 'aria-keyshortcuts': 'C', 'data-anchor': 'btn.ask' }, startComment)
    )
  return h(
    'div',
    { class: 'card-foot', role: 'toolbar', 'aria-label': t('aria.decision'), 'data-anchor': 'card.actions' },
    h('span', { class: 'say' }, f.decision ? t('card.sayDecided') : t('card.say')),
    h('span', { class: 'spacer' }),
    stops.length ? kbtn(t('action.explain'), 'E', { 'aria-keyshortcuts': 'E', 'data-anchor': 'btn.explain' }, () => openWalk(f.id)) : null,
    kbtn(t('action.accept'), 'A', { 'aria-keyshortcuts': 'A', 'data-anchor': 'btn.accept' }, accept),
    kbtn(t('action.dismiss'), 'D', { 'aria-keyshortcuts': 'D', 'aria-haspopup': 'true', 'data-anchor': 'btn.dismiss' }, () => targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 })),
    kbtn(t('action.comment'), 'C', { 'aria-keyshortcuts': 'C', 'data-anchor': 'btn.ask' }, startComment),
    hub.findingButton(f)
  )
}

/** The steps as a compact numbered chain, unverified reasons, and the way to ask for more. */
function explainParts(f: Finding): HTMLElement[] {
  const stops = walkStops(f)
  checkStops(f)
  const bad = stops.map((s) => checkOf(f, s)).filter((c): c is Extract<Check, { ok: false }> => !!c && c !== 'pending' && !c.ok)
  const asked = openRequests(f).length > 0
  const l = live?.id === f.id ? live : undefined
  const choosing = mode.kind === 'more' && mode.id === f.id && !mode.stepId
  const parts: (HTMLElement | null)[] = [
    h(
      'div',
      { class: 'explain-row', 'data-anchor': 'card.steps' },
      stops.length > 1 ? stopStrip(f, stops) : null,
      choosing || l?.state === 'thinking'
        ? null // the live row below shows the progress
        : l?.state === 'error'
          ? liveError(f, l)
          : h(
              'span',
              { class: 'more-row' },
              button([t('ask.button'), h('kbd', {}, '?')], { class: 'link', 'aria-keyshortcuts': '?', 'data-anchor': 'btn.more' }, () => requestMore()),
              asked ? h('span', { class: 'asked' }, t('ask.alsoAgent')) : null
            )
    ),
    l?.state === 'thinking' && !l.got ? liveRow(l) : null,
    ...answerRows(f),
    choosing ? askMoreRow() : null,
    bad.length ? h('div', { class: 'unverified-why' }, t('check.failed', { reason: bad.map((c) => textOf(c.reason)).join(' · ') })) : null
  ]
  return parts.filter((x): x is HTMLElement => !!x)
}

function liveError(f: Finding, l: Live) {
  return h(
    'span',
    { class: 'live-error', role: 'alert' },
    t(l.investigate ? 'live.failedCheck' : 'live.failedExplain', { error: textOf(l.error) }),
    button(t('action.retry'), { class: 'btn', 'data-autofocus': true }, () => void askLive(f, l.choice, l.text, l.stepId)),
    button(t('action.close'), { class: 'link' }, () => ((live = undefined), render()))
  )
}

/** A question still being answered, before anything landed: what it is doing now, and 취소. */
function liveRow(l: Live) {
  const doing = textOf(l.progress?.at(-1)) || t(l.investigate ? 'live.checkStart' : 'live.explaining')
  return h(
    'div',
    { class: 'answer-row live' },
    h('div', { class: 'answer-head' }, l.text ? `“${l.text}”` : l.choice === 'more' ? t('answer.more') : choiceLabel(l.choice)),
    h('div', { class: 'progress', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ' ', doing, button(t('action.cancel'), { class: 'link' }, cancelLive))
  )
}

/** The step an answer was asked at, as its number in the finding's chain: "② 단계에서". */
function stepLabel(f: Finding, stepId?: string) {
  const at = stepId ? walkStops(f).findIndex((s) => s.stepId === stepId) : -1
  return at >= 0 ? t('answer.step', { n: CIRCLED[at] ?? at + 1 }) : ''
}

function answerRow(f: Finding, a: Answer) {
  const stops = walkStops(f, a.id)
  const l = live?.answerId === a.id ? live : undefined
  const head = a.mode === 'investigate' ? t('answer.check', { q: a.question ?? '' }) : questionLabel(a)
  return h(
    'div',
    { class: 'answer-row' },
    h(
      'div',
      { class: 'answer-head', role: 'status' },
      `${stepLabel(f, a.stepId)}${head}${stops.length ? ` · ${t('answer.steps', { n: stops.length })}` : ''}`,
      l?.state === 'thinking' ? h('span', { class: 'more-coming' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ` ${t('answer.coming')}`) : null
    ),
    a.answer || a.verdict ? h('div', { class: 'answer-text' }, a.verdict ? h('span', { class: `verdict v-${a.verdict}` }, verdictLabel(a.verdict)) : null, a.verdict ? ' ' : null, a.answer ?? '') : null,
    a.evidence?.length
      ? h(
          'ul',
          { class: 'evidence', 'aria-label': t('evidence.aria') },
          ...a.evidence.map((e) =>
            h('li', {}, e.url ? button(e.url, { class: 'link', title: t('evidence.open') }, () => void orca.shell?.openExternal(e.url!).catch(() => null)) : null, e.url && e.text !== e.url ? h('span', {}, e.text) : e.url ? null : h('code', {}, e.text))
          )
        )
      : null,
    l?.state === 'partial'
      ? h(
          'div',
          { class: 'live-error', role: 'alert' },
          t('answer.partial', { n: stops.length, error: textOf(l.error) }),
          button(t('action.retry'), { class: 'btn' }, () => void askLive(f, l.choice, l.text, l.stepId)),
          button(t('action.close'), { class: 'link' }, () => ((live = undefined), render()))
        )
      : null,
    stops.length ? stopStrip(f, stops, walk?.id === f.id && walk.track === a.id ? walk.at : undefined, a.id) : null
  )
}

/** Findings whose earlier answers are unfolded. */
const earlierOpen = new Set<string>()
/** Below the chain: the latest on-the-spot answer as its own short row (question, answer, its own steps),
 *  and the earlier ones behind a "이전 답 n개" fold. */
function answerRows(f: Finding): HTMLElement[] {
  const answers = answersOf(f)
  if (!answers.length) return []
  const earlier = answers.slice(0, -1)
  const open = earlierOpen.has(f.id)
  const rows: (HTMLElement | null)[] = [
    answerRow(f, answers[answers.length - 1]),
    earlier.length
      ? h(
          'div',
          { class: 'answer-earlier' },
          button(`${open ? '▾' : '▸'} ${t('answer.earlier', { n: earlier.length })}`, { class: 'link', 'aria-expanded': String(open) }, () => (open ? earlierOpen.delete(f.id) : earlierOpen.add(f.id), render())),
          ...(open ? earlier.reverse().map((a) => answerRow(f, a)) : [])
        )
      : null
  ]
  return rows.filter((x): x is HTMLElement => !!x)
}

/** In the walkthrough, under the step on screen: its ask box, the question being answered, its answers. */
function stepAsk(f: Finding, stop: Stop): HTMLElement[] {
  const l = live?.id === f.id && live.stepId === stop.stepId ? live : undefined
  const asking = mode.kind === 'more' && mode.id === f.id && mode.stepId === stop.stepId
  return [
    asking ? askMoreRow(true) : null,
    l?.state === 'thinking' && !l.got ? liveRow(l) : l?.state === 'error' ? liveError(f, l) : null,
    ...answersOf(f).filter((a) => a.stepId === stop.stepId).slice(-2).map((a) => answerRow(f, a))
  ].filter((x): x is HTMLElement => !!x)
}

/** The one ask box: three quick choices (1/2/3) or the person's own line, which can also ask for a check
 *  ("배포된 번들에 이 값이 있는지 확인해 봐"); empty ↵ = more detail. */
function askMoreRow(atStep = false) {
  const say = atStep ? t('ask.sayStep') : t('ask.sayFinding')
  const input = h('textarea', { rows: '1', 'aria-label': say, placeholder: say, 'aria-describedby': 'ask-keys', 'data-autofocus': true })
  input.value = draft
  // Grows with its lines up to the CSS max-height, then scrolls.
  const grow = () => ((input.style.height = 'auto'), (input.style.height = `${input.scrollHeight + 2}px`))
  input.addEventListener('input', () => ((draft = input.value), grow()))
  requestAnimationFrame(grow)
  const q = mode.kind === 'more' ? mode.quote : undefined
  const dropQuote = () => {
    if (mode.kind !== 'more') return
    mode = { kind: 'more', id: mode.id, ...(mode.stepId ? { stepId: mode.stepId } : {}) }
    render()
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-autofocus]')?.focus())
  }
  return h(
    'div',
    { class: 'ask-more', role: 'group', 'aria-label': say },
    q ? h('figure', { class: 'ask-quote' }, h('figcaption', {}, q.where ?? t('ask.quoted'), button('×', { class: 'link', 'aria-label': t('ask.dropQuote'), title: t('ask.dropQuote') }, dropQuote)), h('pre', {}, q.text)) : null,
    input,
    h('div', { class: 'hint', id: 'ask-keys' }, t('ask.keys')),
    h('div', { class: 'choices' }, ...CHOICES.map((c, i) => kbtn(choiceLabel(c.choice), String(i + 1), { 'aria-keyshortcuts': String(i + 1) }, () => sendMore(c.choice))))
  )
}

function renderNote(n: Note) {
  return h('div', { class: 'note', role: 'note' }, h('b', {}, t('note.label')), n.text, n.exportToPr ? t('note.export') : '')
}

// Typing (questions, notes, dismiss reasons) happens in the bar, outside Monaco, so the editor's own
// key handling never sees it.
/** The card's one comment box: a question or a note, the agent tells which. ⌘↵ leaves it for the agent
 *  (the finding stays the person's); ⇧⌘↵ hands the finding over (it moves to 에이전트 until a reply). */
function renderComment() {
  const ta = h('textarea', { rows: '2', 'aria-label': t('aria.comments'), placeholder: t('comment.placeholder'), 'data-autofocus': true })
  ta.value = draft
  ta.addEventListener('input', () => (draft = ta.value))
  const k = (key: string) => h('kbd', {}, key)
  return h(
    'div',
    { class: 'compose in-card' },
    ta,
    h(
      'div',
      { class: 'reasons' },
      h('span', { class: 'spacer' }),
      button([t('action.cancel'), k('Esc')], { class: 'btn' }, cancel),
      button([t('comment.handOff'), k('⇧⌘↵')], { class: 'btn', title: t('comment.handOffTitle') }, () => send(true)),
      button([t('comment.post'), k('⌘↵')], { class: 'btn primary', title: t('comment.postTitle') }, () => send(false))
    )
  )
}
function renderDismiss() {
  if (mode.kind !== 'dismiss') return null
  const input = h('input', { type: 'text', 'aria-label': t('dismiss.noteAria'), placeholder: t('dismiss.notePlaceholder') })
  input.value = draft
  input.addEventListener('input', () => (draft = input.value))
  return h('div', { class: 'compose' }, input)
}

function renderBar() {
  const k = (key: string) => h('kbd', {}, key)
  const p = review ? progress(review) : undefined
  const done = !!p && p.total > 0 && p.decided === p.total
  const composer =
    mode.kind === 'dismiss'
      ? renderDismiss()
      : null
  const left = p ? p.total - p.decided : 0
  return h(
    'footer',
    { class: 'bar-wrap', 'data-anchor': 'bar' },
    composer,
    h(
      'div',
      { class: 'bar' },
      h('span', { class: 'keys', 'data-anchor': 'bar.keys' }, ...(
        [['J/K', 'keys.finding'], ['⇧J/⇧K', 'keys.file'], ['X', 'keys.select'], ['Enter', 'keys.expand'], ['E', 'keys.explain'], ['C', 'keys.comment'], ['U', 'keys.undo']] as const
      ).flatMap(([key, label], i) => [i ? ' · ' : '', k(key), ` ${t(label)}`])),
      h('span', { class: 'msg-line', role: 'status', 'aria-live': 'polite', 'data-anchor': 'bar.message' }, message),
      h('span', { class: 'spacer' }),
      costButton(),
      h('span', { class: 'st' }, t('bar.status', { selected: selected.size, decided: p?.decided ?? 0, left })),
      sendButton(done)
    )
  )
}
/** The bar's send: 마치기, or 변경 n개 다시 보내기 after a hand-off, or a disabled 전달됨 while nothing changed. */
function sendButton(done: boolean) {
  const last = review && lastHandoff()
  const changed = last ? resend(review!, last.key).changed : 0
  const label = !last ? t('finish') : changed ? t('handoff.resend', { n: changed }) : t('handoff.sent')
  const same = !!last && !changed
  return button([label, h('kbd', {}, '⌘↵')], { class: `btn send${done && !same ? ' primary' : ''}`, 'aria-keyshortcuts': 'Meta+Enter', 'data-anchor': 'bar.send', disabled: same || handoffBusy() }, () => openMode({ kind: 'finish' }))
}
// ---- 예상 비용: what this review's model calls cost, per person, kept in orca.storage by review ----
let costKey = ''
let ledger: Ledger = emptyLedger()
let costOpen = false
let costTick = 0
/** The worker adds each call to the ledger in storage (cost.bind); this editor shows what is there. */
async function loadCost(r: Review) {
  costKey = ledgerKey(r)
  ledger = asLedger(await orca.storage.get(costKey).catch(() => null))
  await orca.plugin.request('cost.bind', { key: costKey }).catch((e: unknown) => console.warn('cost not bound', e))
}
orca.storage.onDidChange(({ key }) => {
  if (key !== costKey) return
  void orca.storage.get(key).then((v) => {
    ledger = asLedger(v)
    costTick = Date.now()
    slots.bar.replaceChildren(renderBar())
  })
})

const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
function costButton() {
  const b = breakdown(ledger, review?.agentUsage)
  const toggle = () => ((costOpen = !costOpen), slots.bar.replaceChildren(renderBar()))
  return h(
    'span',
    { class: 'cost-wrap', 'data-anchor': 'bar.cost' },
    button([h('span', { class: 'cost-label' }, t('cost.label')), ' ', usd(b.total)], { class: `cost${Date.now() - costTick < 1500 ? ' tick' : ''}`, title: t('cost.estimate'), 'aria-expanded': String(costOpen), 'aria-haspopup': 'dialog' }, toggle),
    costOpen
      ? h(
          'div',
          { class: 'cost-pop', role: 'dialog', 'aria-label': t('cost.aria') },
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

function startComment() {
  if (currentId) openMode({ kind: 'comment', id: currentId })
}

function renderSummary(r: Review) {
  const s = finishSummary(r, new Set(prefs.opened))
  const reasons = DISMISS_REASONS.filter((x) => s.byReason[x]).map((x) => `${reasonLabel(x)} ${s.byReason[x]}`).join(', ')
  const last = lastHandoff()
  const changed = last ? resend(r, last.key).changed : 0
  const label = !last ? t('summary.handOff') : changed ? t('handoff.resend', { n: changed }) : t('handoff.sent')
  const handOff = button(label, { class: 'btn primary', 'data-autofocus': true, disabled: !!blocked() }, () => finish(true))
  return h(
    'div',
    { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sum-title' },
    h(
      'div',
      { class: 'summary' },
      h('h2', { id: 'sum-title' }, t('finish')),
      h(
        'dl',
        {},
        h('dt', {}, t('summary.accepted')), h('dd', {}, t('summary.acceptedN', { n: s.accepted, k: s.acceptedWithSuggestion })),
        h('dt', {}, t('summary.dismissed')), h('dd', {}, t('summary.dismissedN', { n: s.dismissed, reasons: reasons || 'none' })),
        h('dt', {}, t('summary.comments')), h('dd', {}, t('summary.commentsN', { n: s.comments, q: s.questions })),
        s.undecided ? h('dt', {}, t('summary.undecided')) : null, s.undecided ? h('dd', {}, t('summary.n', { n: s.undecided })) : null
      ),
      s.unopenedFiles.length ? h('div', { class: 'warn', role: 'note' }, t('summary.unseen', { n: s.unopenedFiles.length, list: s.unopenedFiles.join(', ') })) : null,
      renderHandoff(r),
      h('div', { class: 'actions' }, button(t('action.cancel'), { class: 'btn' }, cancel), button(t('summary.save'), { class: 'btn' }, () => finish(false)), handOff)
    )
  )
}

let statusTimer = 0
let statusSent = ''
/** Every render lands here: only a changed status is sent (see the 120 messages per 10 s under savePrefs). */
function pushStatus(r: Review) {
  clearTimeout(statusTimer)
  statusTimer = window.setTimeout(() => {
    const p = progress(r)
    const status = { text: againBusy ? t('again.busy') : roundDone(r) ? t('again.offer') : t('statusbar.open', { progress: p.text }), tone: p.blockingLeft ? 'warning' : p.decided === p.total ? 'success' : 'neutral', tooltip: againBusy ? t('again.busyHow') : roundDone(r) ? t('again.offerHow') : t('statusbar.openTitle', { title: r.title }), locale: locale(), review: { title: r.title, findingIds: r.findings.map((f) => f.id), ...inWorkspace(r) } } as const
    const key = JSON.stringify(status)
    if (key === statusSent) return
    statusSent = key
    orca.plugin.request('review.status', status).catch((e: unknown) => ((statusSent = ''), console.warn('status bar not updated', e)))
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

async function refreshDiff(r: Review) {
  if (refreshed || !r.repo || r.files.every((f) => f.hunks)) return
  refreshed = true
  const { files } = await orca.plugin.request('review.refreshDiff', { ...inWorkspace(r), base: r.repo.base, head: r.repo.head })
  const byPath = new Map(files.map((f: ReviewFile) => [f.path, f]))
  if (review) setReview({ ...review, files: review.files.map((f) => (f.hunks ? f : { ...byPath.get(f.path), ...f, hunks: byPath.get(f.path)?.hunks ?? [] })) })
}

/** The workspace that holds this file, once. A worker reload drops the call: asked again a few times
 *  before the requests go without a workspace. A remote workspace is final: it says so on a line of its own. */
async function bindHome(r: Review) {
  for (let tries = 3; !home && tries > 0; tries--) {
    home = await orca.plugin
      .request('review.bind', { title: r.title, findingIds: r.findings.map((f) => f.id), ...inWorkspace(r) })
      .then(
        (x) => x.workspacePath,
        async (e: unknown) => {
          if (codeOf(String(e)) === 'workspace.remote') return ((tries = 0), (unreachable = textOf(String(e))), render(), undefined)
          return tries === 1 ? console.warn('review workspace not found', e) : await new Promise((ok) => setTimeout(ok, 1500)), undefined
        }
      )
  }
}
/** `same`: the text already on screen (a write that changed nothing): everything but the redraw. */
async function show(result: ParseResult, first = false, same = false) {
  if (!result.ok) {
    review = undefined
    if (hub.isLauncher(result.text)) {
      slots.top.replaceChildren()
      slots.bar.replaceChildren()
      return slots.overlay.replaceChildren(hub.openForm())
    }
    return renderError(result.errors)
  }
  const firstLoad = !review
  review = result.review
  // Live steps that an older build appended to the chain move into their answer track, once, in the document.
  const lifted = review.findings.map(liftLiveSteps)
  const moved = lifted.some((f, i) => f !== review!.findings[i])
  if (moved) review = { ...review, findings: lifted }
  // Reading repaired the file (duplicate ids merged or renamed): write the repaired review back, once.
  if (result.repaired?.length) console.warn(`review-tour: repaired the review file: ${result.repaired.join('; ')}`)
  if (moved) console.warn('review-tour: moved appended live steps into answer tracks')
  if (moved || result.repaired?.length) docApi.change({ ok: true, review })
  // Found while the first frame draws (it can scan every workspace); the git and file requests wait for it.
  const bound = firstLoad ? bindHome(review) : Promise.resolve()
  if (firstLoad) {
    await loadPrefs(review)
    await loadCost(review)
    if (first) currentId = review.findings.some((f) => f.id === prefs.lastFocused) ? prefs.lastFocused : orderFindings(review)[0]?.id
  }
  if (!current()) currentId = orderFindings(review)[0]?.id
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
  refreshDiff(review).catch((e: Error) => flash(t('error.diff', { error: textOf(e.message) })))
  void refreshChanges()
  // The agent reported checks, or the review just opened: GitHub's are read again (at most every 30 s).
  if (first || review.checks?.at !== checksSeenAt) {
    checksSeenAt = review.checks?.at
    if (Date.now() - (gh?.at ?? 0) >= 30_000) void refreshChecks()
  }
}

// ---- 검사: the project's checks in the header (src/checks.ts) ----
// What the fix agent reported (review.checks) and, when the review names a branch, GitHub's checks on its
// PR (worker: gh pr checks). Read again every 30 s while any still runs, never faster; stops when all ended.
let gh: { head: string; items: ProjectCheck[]; reason?: 'noGh' | 'noPr'; at: number } | undefined
let checksSeenAt: string | undefined
let checksOpen = false
let checksTimer = 0
async function refreshChecks() {
  const r = review
  if (!r?.repo?.head) return
  clearTimeout(checksTimer)
  const out = await orca.plugin.request('checks.pr', { ...inWorkspace(r), head: r.repo.head }).catch((e: unknown) => (console.warn('checks not read', e), undefined))
  if (!out || review?.repo?.head !== r.repo.head) return
  gh = { head: r.repo.head, items: out.items, ...(out.reason ? { reason: out.reason } : {}), at: Date.now() }
  render()
  if ([...out.items, ...(review?.checks?.items ?? [])].some((c) => c.status === 'pending')) checksTimer = window.setTimeout(() => void refreshChecks(), 30_000)
}
const CHECK_GLYPH: Record<CheckStatus, string> = { pass: '✓', fail: '✕', pending: '◌', skipped: '–' }
function checksPill(r: Review) {
  const own = r.checks?.items ?? []
  const s = checkSummary([...own, ...(gh?.items ?? [])])
  if (s.state === 'none') return null
  const label = s.state === 'fail' ? t('checks.fail', { n: s.failed }) : s.state === 'pending' ? t('checks.pending') : t('checks.pass')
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
          { class: 'checks-pop', role: 'dialog', 'aria-label': t('checks.aria') },
          h('div', { class: 'cost-head' }, h('b', {}, label), button(t('action.close'), { class: 'link' }, toggle)),
          list(t('checks.agent', { time: r.checks ? new Date(r.checks.at).toLocaleTimeString(locale()) : '' }), own),
          list(t('checks.github', { head: gh?.head ?? '' }), gh?.items ?? []),
          gh?.reason === 'noGh' ? h('p', { class: 'hint' }, t('checks.noGh')) : null
        )
      : null
  )
}

// ---- 마지막으로 본 이후: what changed since the person last looked (src/delta.ts) ----
// Per person in orca.storage (`seen:<review>`): the findings' fixes and answers then, and the working tree
// as a commit (worker: git stash create). The document arrives again on every outside write
// (orca.document session onReplace), and the working tree is read again on focus, so both stay current.
let seen: Seen | undefined
let seenKey = ''
let changed: ReviewFile[] = []
let outsideOpen: OutsideChange | undefined
const isSeen = (v: unknown): v is Seen => !!v && typeof v === 'object' && typeof (v as Seen).findings === 'object' && Array.isArray((v as Seen).hunks)
async function loadSeen(r: Review) {
  seenKey = `seen:${ledgerKey(r).slice('cost:'.length)}`
  const v = await orca.storage.get(seenKey).catch(() => null)
  // A new round starts from what the person last saw of the earlier one, so the bar shows what changed between rounds.
  const was = !isSeen(v) && r.previous ? await orca.storage.get(`seen:${r.previous}`).catch(() => null) : null
  seen = isSeen(v) ? v : isSeen(was) ? was : undefined
  if (!seen) await renewSeen(r)
}
/** Everything as it is now counts as looked at: a new snapshot. */
async function renewSeen(r: Review) {
  const snap = r.repo ? await orca.plugin.request('delta.snap', inWorkspace(r)).then((x) => x.snap, () => undefined) : undefined
  seen = snapshot(r, now(), snap)
  changed = []
  await orca.storage.set(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e))
}
let changesAt = 0
async function refreshChanges() {
  const r = review
  if (!r?.repo || !seen?.snap || Date.now() - changesAt < 1500) return
  changesAt = Date.now()
  // A failure (no repository, the budget spent) waits a minute instead of failing again on every focus.
  const files = await orca.plugin.request('delta.changes', { ...inWorkspace(r), snap: seen.snap }).then((x) => x.files, (e: Error) => (console.warn('changes not read', e), (changesAt = Date.now() + 60_000), changed))
  if (JSON.stringify(files) !== JSON.stringify(changed)) ((changed = files), render())
}
addEventListener('focus', () => void refreshChanges())
const delta = (): Delta => (review ? deltaOf(review, seen, changed) : deltaOf({ findings: [] } as unknown as Review, undefined, []))
function lookAt(item: DeltaItem) {
  if (!review || !seen) return
  seen = markSeen(seen, review, item)
  if (isEmpty(delta())) void renewSeen(review).then(render)
  else void orca.storage.set(seenKey, seen).catch((e: unknown) => console.warn('seen not saved', e))
}
/** N: the next new thing. A finding opens as its card; a change outside every finding shows in the bar. */
function stepDelta() {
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
function renderDelta(): HTMLElement[] {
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
        ? h('div', { class: 'delta-hunk' }, h('div', { class: 'label' }, t('delta.outsideAt', { path: outsideOpen.path, line: outsideOpen.line, adds: outsideOpen.adds, dels: outsideOpen.dels })), hunksDiff([{ header: '', lines: outsideOpen.lines }]))
        : null
    )
  ]
}
/** An accepted finding whose fix the person has not judged yet. */
const fixPending = (f: Finding) => !!f.fix && f.decision?.state === 'accepted' && !!f.decision.submitted && !f.fix.verdict
function fixVerdict(id: string, verdict: 'ok' | 'reopened') {
  flash(t(verdict === 'ok' ? 'fix.okToast' : 'fix.reopenToast'), 2500, false)
  act({ type: 'fixVerdict', id, verdict, at: now() })
  if (delta().fixed.includes(id)) lookAt({ kind: 'finding', id })
  const next = review && deltaItems(delta(), orderFindings(review).map((f) => f.id)).find((x) => x.kind === 'finding')
  next ? focusFinding(next.id) : render()
}

// ---- keys ----
// One capturing listener on the frame, so these keys win over Monaco's bindings. Monaco's own input area
// (focused when the person clicks into code) is read-only and is not typing; its find box is.
document.addEventListener('keydown', (e) => {
  if (!review || e.defaultPrevented) return
  const t = e.target as HTMLElement
  const typing = t.matches('textarea, input') && !t.classList.contains('inputarea')
  if (typing && t.closest('.gh')) return
  const mod = e.metaKey || e.ctrlKey
  if (walk && mode.kind === 'none' && !typing && !mod && !e.altKey && [' ', 'ArrowRight', 'ArrowLeft', 'Escape'].includes(e.key)) {
    if (e.key === 'Escape') closeWalk()
    else walkStep(e.key === 'ArrowLeft' ? -1 : 1)
  } else if (e.key === 'Escape') {
    if (mode.kind === 'none' && !selected.size) return
    cancel()
  } else if (mod && e.key === 'Enter') {
    if (mode.kind === 'comment') send(e.shiftKey)
    else if (mode.kind === 'more') sendMore()
    else if (mode.kind !== 'finish') openFinish()
    else finish(true)
  } else if (typing) {
    if (mode.kind === 'dismiss' && e.key === 'Enter') dismiss(mode.reason, draft)
    else if (mode.kind === 'more' && e.key === 'Enter' && !e.isComposing && !e.shiftKey && !draft.trim()) sendMore()
    else if (mode.kind === 'more' && /^[123]$/.test(e.key) && !draft) sendMore(CHOICES[Number(e.key) - 1].choice)
    else return
  } else if (mod || e.altKey) return
  else if (mode.kind === 'dismiss' && /^[123]$/.test(e.key)) dismiss(Number(e.key) - 1, draft)
  else if (mode.kind === 'more' && /^[123]$/.test(e.key)) sendMore(CHOICES[Number(e.key) - 1].choice)
  else if (mode.kind === 'finish') return
  else {
    const key = e.key
    const files = listTab() === 'files'
    if (files && (key === 'j' || key === 'k')) stepFile(key === 'j' ? 1 : -1)
    else if ((key === 'v' || key === 'V') && hub.active()) hub.toggleViewed(currentLine?.file ?? current()?.file ?? review.files[0].path)
    else if (key === 'j') stepFinding(1)
    else if (key === 'k') stepFinding(-1)
    else if (key === 'J') stepFile(1)
    else if (key === 'K') stepFile(-1)
    else if ((key === 'a' || key === 'A') && current() && fixPending(current()!)) fixVerdict(currentId!, 'ok')
    else if ((key === 'r' || key === 'R') && current() && fixPending(current()!)) fixVerdict(currentId!, 'reopened')
    else if (key === 'n' || key === 'N') stepDelta()
    else if (/^[1-9]$/.test(key) && current()?.options?.[Number(key) - 1]) choose(currentId!, current()!.options![Number(key) - 1])
    // A decide card is decided by picking an option, not by A or D.
    else if ('aAdD'.includes(key) && current()?.options?.length) return
    else if (key === 'a' || key === 'A') accept()
    else if (key === 'd' || key === 'D') targets().length && openMode({ kind: 'dismiss', ids: targets(), reason: 0 })
    else if (key === 'c' || key === 'C') startComment()
    else if (key === 'u' || key === 'U') undo()
    else if (key === 'x' || key === 'X') {
      if (!currentId) return
      selected.has(currentId) ? selected.delete(currentId) : selected.add(currentId)
      render()
    } else if (key === 's') setView(toggleAll(viewState()))
    else if (key === 'S') toggleFileSplit()
    else if (key === 'o' || key === 'O') openInOrca()
    else if (key === 'f' || key === 'F') toggleFocus()
    else if (key === 'e' || key === 'E') (walk ? closeWalk() : currentId && openWalk(currentId))
    else if (key === '?') codeSel ? codeSel.open() : requestMore()
    else return
  }
  e.preventDefault()
  e.stopPropagation()
}, true)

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
orca.plugin.on('review.focusNext', () => {
  const f = current()
  const next = f && !f.decision ? f : review && nextUndecided(review, currentId)
  if (next) focusFinding(next.id)
})
orca.plugin.on('explain.live', ({ requestId, answer, step, progress }) => {
  if (progress) {
    if (live?.requestId === requestId) (live = { ...live, progress: [...(live.progress ?? []), progress].slice(-4) }), render()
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
  where: () => inWorkspace(review),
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
