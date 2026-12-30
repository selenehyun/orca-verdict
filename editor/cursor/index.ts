// The agent cursor, wired: signals → rules (instant) + director (a moment later) → engine → renderer.
// editor/main.ts only reports what happened (`signal`), places the header controls and calls
// `refresh` after it renders; everything else about the cursor lives here.
import { AI_FEATURES, anchorKey, BASIS_MAX, type Feature, FEATURES, featureSetting, hasMermaidFence, inHunk, isBox, PRIORITY, type AnchorRef, type Cue } from '../../src/cursor/cue'
import type { CursorSettings } from '../cursor-settings'
import { COALESCE_MS, CueEngine, RESPONSE_GAP_MS, type Planned, type UserKind } from '../../src/cursor/engine'
import { inPopup, edgeOf, followStep, keyLabel, overlaps, placeBeside, placeClear, POINTER, shapeFor, type Beside, type Rect, type Shape, guideFrame, isJumpKey, asColor, paletteOf, paletteVars, type CursorColor } from '../../src/cursor/geometry'
import { instantFor, MAX_EXPLAIN_SELECTION, nearestFinding, quoteOf, rangeCode, repeatsCard, selectionBase, selectionChanged, selectionHead, selKey, sideLines, type Place, type Quote, type Selected } from '../../src/cursor/interact'
import { atLeast, lookAt, rulesFor, tutorialCues, tutorialStep, asLevel, DEFAULT_LEVEL, describeEvent, featureOf, levelLabel, LEVELS, screenKey, type CursorEvent, type Level, type ScreenState } from '../../src/cursor/screen'
import { kindOf, passedBy, tells, type Kind, type Outcome, type Used } from '../../src/cursor/use'
import { codeKey, firstChange, HUNK_LINES, hunkAt, hunkDiff, hunkKey, startKey, startRows, StartGate, type HunkInView } from '../../src/cursor/pr-signals'
import { codeLine, prDigest, type PrDigest, prBriefOf, type PrFacts, type PrIntent, behaviorAnchor, behaviorCacheKey, behaviorIdentity, BEHAVIOR_SETTING, prChecksOf, validateChecks, type PrCheck, type StartRow } from '../../src/pr-digest'
import { ledgerKey } from '../../src/cost'
import { findingState, looseHunks, orderFindings, progress } from '../../src/decisions'
import { type CitationOrigin, citationRevision, claimOf, type Stop } from '../../src/explain'
import { waitingForAgent } from '../../src/panel-model'
import { fileStatus, isTreePath, levelOf, selectionMarkKey, textTag, type AnswerAgentId, type CodeRef, type ExplainRequest, type Finding, type GithubSource, type Review, type ReviewFile, type SelectionExplanation, type SelectionRange, type Step } from '../../src/format'
import { diffSource } from '../../src/gh-model'
import { type Action, actionOf, changedKeys, coded, codeOf, locale, t, text as textOf } from '../../src/i18n'
import type { DirectorStatus, SelectionTrace } from '../../src/protocol'
import type { DiffMode } from '../../src/diff-model'
import { drawButtons, h, keyTag, newId, scrollIntoDiffView, showInZone } from '../diff'
import { announce, answerPlaces, answerAgentName, answerMarkdown } from '../github'
import { FoldArrow, Icon } from '../icons'
import { onFrame, paced, sent, tab, store } from '../pending'
import { isUsageLimit } from '../../src/usage-limit'
import { AnswerAgent, limitNoticeText } from '../agent-limit'
import { drawIn, dropDraw, Own } from '../ui'
import { createElement, Fragment } from '../../vendor/react/react.js'
import { Anchors, DWELL_S, Signals, toRect, type AnchorHost } from './anchors'
import { CursorRenderer, cursorCss } from './renderer'
import { viewSettings } from './settings'
import * as monaco from '../../vendor/monaco/monaco.js'

type LineTarget = Extract<AnchorRef, { kind: 'lines' }>

export { behaviorAnchor, type PrCheck }

/** How saved explanations show on the code, in the order M goes through them. */
export const MARKS = ['off', 'dot', 'highlight'] as const
/** What the row in place of changed lines of form only shows; `off`: no row, every line. */
export const FORMS = ['off', 'lines', 'code'] as const

export type CursorHost = AnchorHost & {
  changedBehavior(r: Review, checks: PrCheck[], reason?: string): void
  hideChangedBehavior(): void
  behaviorDiffReady(): boolean
  orderModeChanged?(): void
  guideVisible(): boolean
  guideChanged(): void
  hideGuideForTutorial(): void
  review(): Review | undefined
  cachedFileText(ref: CodeRef, path: string, source: Review): string | undefined
  saveExplanation(entry: SelectionExplanation, source: Review): void
  /** What the header's menu and the key of the marks go by. */
  view(): { layout: DiffMode; marks: (typeof MARKS)[number] }
  toggleLayout(): void
  toggleFocus(): void
  setMarks(next: (typeof MARKS)[number]): void
  /** The window that changes the review's keys (editor/keys.tsx). */
  openKeys(): void
  /** The window with how the diff shows the code (editor/editor-settings.tsx). */
  openEditor(): void
  /** The window with a switch for each thing the cursor does (editor/cursor-settings.tsx). */
  openSettings(settings: CursorSettings): void
  /** What it shows changed. */
  settingsChanged(): void
  /** Its ledger key: what the director costs is booked there. */
  cost(): string
  current(): Finding | undefined
  walking(): boolean
  walk(): { finding: Finding; at: number; total: number; stop: Stop; source?: Review } | undefined
  /** A modal (the finish summary) is open: the cursor steps back. */
  blocked(): boolean
  /** The person writes now: a key mode (comment, ask, dismiss) or the focus in a text box. */
  writing(): boolean
  /** The same, or a comment box is open anywhere: in PR mode no remark steps in. */
  composing(): boolean
  /** PR mode: what GitHub says beyond the diff (description, Viewed boxes, threads), once it answered. */
  pr(github: GithubSource): PrFacts | undefined
  /** The PR loaded for the review, a checkout review's too, whatever its head. */
  loadedPr(): (PrIntent & { url: string }) | undefined
  /** Makes a target renderable (opens its collapsed file, unfolds hidden unchanged lines; editors are
   *  built lazily) and returns the element that stands for it until it is: its file's section. */
  ensure(ref: AnchorRef): HTMLElement | null
  /** Scrolls a target into view (smoothly unless reduced motion), building it first if needed. */
  reveal(ref: AnchorRef): void
  /** Opens the ask box (the card's, or the step's in the walkthrough) with this code quoted in it. */
  ask(quote: Quote, selection?: SelectionRange): void
  /** The open ask box; `code`: about quoted code, `example`: the guide's question was put in it. */
  asking(): { code: boolean; example: boolean } | undefined
  /** Closes the inline ask box. */
  closeAsk(): void
  /** An agent can take a question (or may: the list is not read yet). */
  canAsk(): boolean
  /** A short message in the bottom bar. */
  flash(text: string): void
  questionAnswer(finding: Finding, request: ExplainRequest): HTMLElement | undefined
  followSelectionAnswer(id: string, question: string, steps: Step[], source: Review): void
  selectionRange(id: string): SelectionRange | undefined
  showQuestionFinding(id: string): void
  /** The person sees an answer of this finding in its card or step: it is no longer new. */
  answerSeen(id: string): void
}
export type CursorApi = {
  orderMode(): 'loading' | 'off' | 'enabled'
  tutorialPending(): boolean
  guideBlocked(): boolean
  signal(e: CursorEvent): void
  reopenExplanation(entry: SelectionExplanation, fallback?: HTMLElement): boolean | void
  /** The header's gear and its menu (the same element each time, so an open menu survives renders). */
  controls(): HTMLElement
  /** A key of the cursor's own settings. False: not now, the key stays unused. */
  key(action: 'marks' | 'guide' | 'guideLevel', repeat: boolean): boolean
  /** The keys, or what is said of one, changed (src/i18n.ts): nothing on the page names an old key, and the director learns the new. */
  keysChanged(): void
  /** After the page re-rendered: targets may have new elements or moved. */
  refresh(): void
  /** Something the person did that a cue may wait for (asking or noting counts as a decision). */
  user(kind: UserKind): void
  /** An on-the-spot explanation is being written: the cursor waits on the card's steps, busy. */
  thinking(on: boolean, what?: string): void
  question(finding: string, id: string, target: LineTarget, reveal?: boolean): void
  selectionQuestion(id: string, range: SelectionRange): void
  forgetQuestion(id: string): void
  /** The settled selection as a quote for the ask box, while its ask offer shows. */
  selectionQuote(): Quote | undefined
  /** The guide's question for an ask box opened now, while it asks the person to open one. */
  example(): string | undefined
  /** What was selected left the screen (another walkthrough step): no offer, no quote. */
  dropSelection(): void
  /** The person begins a question about the selection by its own button or key: for the usage record. */
  askedSelection(): void
  /** PR mode: a file was checked Viewed (the start card goes). */
  viewed(): void
  /** The tab got its file after it had none: a director refused meanwhile is asked for again. */
  bound(): void
  /** Another review takes the tab: the director of the one before ends now, not with the next draw (it waits for storage). */
  left(): void
}
const THINKING = 'explain:thinking'
let asks = 0

const LEVEL_KEY = 'cursorLevel'
const COLOR_KEY = 'cursorColor'
const TUTORIAL_KEY = 'cursor.tutorial' // 'done' | 'skipped' | 'told'; absent = never seen
const TAG_KEY = 'cursor.tagSeen'
const TAG_TIMES = 3
/** Events the director is asked about; the rest are handled by rules alone. PR mode's idle and skim are
 *  not: the PR prompt answers them with an empty plan, and the start card is their answer. */
const ASK = new Set<CursorEvent['kind']>(['review-opened', 'finding-focused', 'decision', 'rest', 'dwell', 'evidence-offscreen', 'select', 'hunk-dwell'])
/** PR mode: how long the director waits for GitHub's description and Viewed boxes before it opens without them. */
const PR_FACTS_WAIT_MS = 5000
/** PR mode: the second `director.open`, which waits for the warm-up (the worker gives that up after 60 s). */
const PR_WARM_WAIT_MS = 90_000
const PREFETCH_AFTER_MS = 2000
/** The guide's label under selected code: far enough that the pointer the drag ended with does not fade it. */
const TALK_GAP = 52 // over the renderer's NEAR_PX

export function mountCursor(host: CursorHost): CursorApi {
  const style = document.createElement('style')
  style.textContent = cursorCss
  document.head.append(style)

  const anchors = new Anchors(host)
  const renderer = new CursorRenderer(host.guideChanged)
  let level = DEFAULT_LEVEL
  /** What the person turned off. All of it until that is read: nothing they do not want shows or is paid for. */
  let off: ReadonlySet<Feature> = new Set(FEATURES)
  const wants = (e: CursorEvent) => ((f) => !f || !off.has(f))(featureOf(e))
  let savedLevel: Level = level
  const engine = new CueEngine(() => performance.now(), level, (c, why) => {
    if (why !== 'stale' && why !== 'replaced') console.debug(`cursor: ${c.source} cue ${c.id} dropped (${why})`)
    if (c.kind && why !== 'replaced') debug(`remark-${c.kind}-${why}`)
    log({ ev: 'drop', id: c.id, source: c.source, form: c.form, reason: why })
  })
  engine.setOff(off)
  let tutorial: string | null | undefined // undefined until loaded
  /** The guide's sentences spoken so far: its label is hidden from screen readers. */
  const guideSaid = new Set<string>()
  /** The running guide's step count and last cue (the script depends on the review), and its drag and ask cues: show, drag, ask, example. */
  let tut = { total: 0, last: '', manual: false, talk: [] as Cue[] }
  /** The drag being shown: its lines and where the cursor is on them. */
  let drag: { at: AnchorRef; tip: Rect | null } | undefined
  /** The explanation card's place: the guide's label keeps off it. */
  let cardBox: Rect | undefined
  let tagSeen = TAG_TIMES
  let director: DirectorStatus | null = null
  /** The warm-up's summaries, by the hunk each was written about (hunkKey). */
  let summaries = new Map<string, string>()
  const summaryOf = (hunk: string) => (off.has('summary') ? undefined : summaries.get(hunk))
  let lastKey = ''
  const recent: string[] = []
  let walkGlide = false
  let shown: { cue: Planned | null; rect: Rect | null; form: Cue['form']; at: { x: number; y: number }; label?: { w: number; h: number }; text?: string } | null = null
  /** Guides whose target was asked to be built (once each). */
  const ensured = new Set<string>()
  let wake = 0
  let askTimer = 0
  /** The PR remark whose detail Tab opened (it stays until the person acts). */
  let expanded: Planned | null = null
  /** Browsing: the start card, the static scan (risk tags), and a fast scroll in progress. */
  let start: StartCardApi | null = null
  let digest: { files: ReviewFile[]; digest: PrDigest } | null = null
  /** The static scan of these files, made once for them (it reads every changed line). */
  const digestOf = (files: ReviewFile[]) => (digest?.files === files ? digest : (digest = { files, digest: prDigest(files) })).digest
  let fast = false
  const busy = () => host.blocked() || host.writing() || engine.typing
  /** What the person asked for by selecting waits only for these: a box left open elsewhere is no reason to ignore it. */
  const handsFull = () => busy() || fast
  /** Browsing: no remark while the person writes or scrolls fast. */
  const holdBack = () => handsFull() || host.composing()
  let lastStudied: HunkInView | undefined
  const debug = (reason: string) => void tab('cursor.debug', { reason }).catch(() => null)

  // ---- the passive trace (directorTrace on): what showed, how long it stayed, what replaced it and why ----
  const trace: Record<string, unknown>[] = []
  const traceT0 = performance.now()
  const startedAt = new WeakMap<Planned, number>()
  let flushTimer = 0
  function log(entry: Record<string, unknown>) {
    if (!director?.trace) return
    // Without its undefined keys (a cue with no text): Orca refuses the whole batch over one.
    trace.push(JSON.parse(JSON.stringify({ ms: Math.round(performance.now() - traceT0), ...entry })))
    flushTimer ||= window.setTimeout(() => {
      flushTimer = 0
      void sent('cursor.trace', { entries: trace.splice(0) }).catch(() => null)
    }, 5000)
  }

  // ---- the usage record (src/cursor/use.ts): counts for the worker to add. It drops them while the record is off ----
  let used: Used[] = []
  let useTimer = 0
  function count(e: Used) {
    used.push(e)
    useTimer ||= window.setTimeout(sendUse, 30_000)
  }
  function sendUse() {
    clearTimeout(useTimer)
    useTimer = 0
    const events = used
    used = []
    return paced(() => tab('cursor.use', { events })).catch(() => null)
  }
  /** What came up and was counted: a cue, the explanation of a selection, a question's answer, the start card. */
  const cameUp = new WeakMap<object, { kind: Kind; at: number; finding?: string; told?: true }>()
  /** With the window in the background nobody sees it, and in the guide the guide asks for it: not counted. */
  const counting = () => document.hasFocus() && !engine.has('tutorial')
  /** Not counted: nor is what becomes of it. `known`: counted already. */
  function saw(it: object, kind: Kind | undefined, known = false) {
    if (!kind || !tells(kind, 'shown') || cameUp.has(it) || !counting()) return
    cameUp.set(it, { kind, at: performance.now(), finding: host.current()?.id })
    if (!known) count({ kind, outcome: 'shown' })
  }
  /** The first outcome counts, of those that can be told of its kind. */
  function did(it: object, outcome: Outcome) {
    const c = cameUp.get(it)
    if (!c || c.told || !tells(c.kind, outcome)) return
    c.told = true
    count({ kind: c.kind, outcome, ...(outcome === 'followed' ? { ms: performance.now() - c.at } : {}) })
  }
  /** The plan and kind counted last: a pointer and the label after it are one. */
  let lastPlan = ''
  /** The screen whose selection had its uses painted: they are counted, and so not the cue beside them. */
  let painted = -1
  function sawCue(c: Planned) {
    const kind = kindOf(c)
    const plan = `${c.batch} ${kind}`
    if (cameUp.has(c) || plan === lastPlan) return
    saw(c, kind, kind === 'names' && c.screen === painted)
    if (cameUp.has(c)) lastPlan = plan
  }
  /** The person moved on while a guide still led; not to the finding it was about (`to`). */
  function leftGuide(to?: string) {
    const c = engine.current()
    if (c?.phase === 'hint' && kindOf(c) === 'evidence.away' && (!to || cameUp.get(c)?.finding !== to)) did(c, 'passed')
  }

  const evidence = (): AnchorRef | undefined => {
    const f = host.current()
    return f && !host.walk() ? { kind: 'lines', path: f.file, side: 'new', line: f.line, endLine: f.endLine ?? f.line } : undefined
  }
  /** The hunk at the middle of the code view, unless a modal or the walkthrough is in front of it. */
  const codeInView = (): HunkInView | undefined => {
    if (host.blocked() || host.walk()) return
    const f = evidence()
    const middle = anchors.centre()
    for (const v of [middle, f?.kind === 'lines' && anchors.rect(f) && !anchors.offscreen(f) ? f : undefined]) {
      if (!v) continue
      const hunks = host.review()?.files.find((file) => file.path === v.path)?.hunks
      const index = hunks ? hunkAt(hunks, v.side, v.line) : -1
      if (hunks && index >= 0) return { path: v.path, index, key: hunkKey(headNow(), v.path, hunks[index]) }
    }
  }
  /** The commit the review shows. */
  const headOf = selectionHead
  const headNow = () => ((r) => (r ? headOf(r) : ''))(host.review())
  const selectionReview = () => host.walk()?.source ?? host.review()
  /** Browsing: hunk `index` of `path` as the director and the rules see it. */
  function prHunk(path: string, index: number) {
    const r = host.review()
    const h = r?.files.find((f) => f.path === path)?.hunks?.[index]
    if (!r || !h || digestOf(r.files).skipped.includes(path)) return undefined
    const key = hunkKey(headOf(r), path, h)
    return { path, header: h.header, index, diff: hunkDiff(h), more: Math.max(0, h.lines.length - HUNK_LINES), key, target: firstChange(path, h), summary: summaryOf(key), tagged: digestOf(r.files).hunks.some((d) => d.path === path && d.index === index && d.risks.length) }
  }
  /** The hunk the person is studying: the dwelled one, a selection's, else the one at the middle of the view. */
  function studied(e: CursorEvent) {
    if (host.walk()) return undefined
    if (e.kind === 'hunk-dwell') return prHunk(e.path, e.hunk)
    if (e.kind === 'rest') {
      const at = e.at
      const hunks = at && host.review()?.files.find((f) => f.path === at.path)?.hunks
      const index = hunks ? hunkAt(hunks, at.side, at.line) : -1
      return at && index >= 0 ? prHunk(at.path, index) : undefined
    }
    const sel = e.kind === 'select' && e.sel.where === 'code' && e.sel.path && e.sel.side && e.sel.line ? e.sel : undefined
    const hunks = sel && host.review()?.files.find((f) => f.path === sel.path)?.hunks
    const v = e.kind === 'select' ? (sel && hunks ? { path: sel.path!, index: hunkAt(hunks, sel.side!, sel.line!) } : undefined) : codeInView()
    return v && v.index >= 0 ? prHunk(v.path, v.index) : undefined
  }
  const signals = new Signals(
    anchors,
    { evidence, codeInView, studying: (h) => prefetchHunk(h), cardInView: () => !host.blocked() && !host.walk() && !!anchors.element('card') && !anchors.offscreen({ kind: 'element', id: 'card' }), codeViews: () => host.codeViews(), selectionCleared: (gone) => {
      if (answer?.phase === 'queued' && answer.reopened) closeSelectionAnswer()
      if (!answer) clearSelection()
      // Clicked away from the selection: its answer goes with it (a click alone no longer ends it, see CueEngine.user).
      if (!answer && gone && (engine.current()?.priority ?? 0) >= PRIORITY.answer) {
        engine.cancelActive()
        draw()
      }
    } },
    onEvent,
    onUser
  )
  anchors.watch(() => {
    placeOffer()
    placeSelection()
    follow()
    signals.check()
  })

  // ---- what the person selected: its uses painted, the ask offer beside it ----
  let selected: Selected | null = null
  let lastSel = ''
  const occ = new Map<monaco.editor.ICodeEditor, monaco.editor.IEditorDecorationsCollection>()
  function paintUses(places: Place[]) {
    for (const d of occ.values()) d.clear()
    if (!places.length) return
    for (const cv of host.codeViews()) {
      const mine = places.filter((p) => p.path === cv.path && p.side === cv.side)
      if (!mine.length) continue
      let d = occ.get(cv.editor)
      if (!d) occ.set(cv.editor, (d = cv.editor.createDecorationsCollection()))
      d.set(mine.flatMap((p) => {
        const m = cv.toModel(p.line)
        return m ? [{ range: new monaco.Range(m, p.col, m, p.col + p.len), options: { inlineClassName: 'ac-use' } }] : []
      }))
    }
  }
  const offer = document.createElement('button')
  offer.type = 'button'
  offer.className = 'ac-ask'
  offer.hidden = true
  // Keep the selection: a press here must not move focus or collapse it.
  offer.addEventListener('mousedown', (e) => e.preventDefault())
  offer.addEventListener('click', () => {
    const q = quote()
    if (!q) return
    hideOffer()
    host.ask(q)
  })
  document.body.append(offer)
  function showOffer() {
    offer.replaceChildren(t('select.ask'), keyTag('ask') ?? '')
    offer.title = t('select.askTitle')
    offer.hidden = false
    placeOffer()
  }
  function hideOffer() {
    offer.hidden = true
  }
  /** What a box beside code must leave visible: cards, finding rows, and every code line's text on
   *  screen (removed lines too: Monaco draws them in view zones, between model lines). */
  function keepClear(): Rect[] {
    const view = anchors.view()
    return [...document.querySelectorAll<HTMLElement>('article.card, .chip, .monaco-editor .view-line > span')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.bottom > view.y && r.top < view.y + view.h)
      .map(toRect)
  }
  /** Where the selection's text is: code lines (with their neighbours), or the DOM selection's end. */
  function selectionText() {
    const s = selected
    if (s?.where === 'code' && s.path && s.side && s.line) return anchors.text({ kind: 'lines', path: s.path, side: s.side, line: s.line, endLine: s.endLine ?? s.line })
    const at = signals.selectionEnd()
    return at ? { text: { x: at.x - 1, y: at.y, w: 1, h: at.h }, line: at.h } : null
  }
  /** The offer goes first, after the selection's line end; a label then goes after the offer. */
  function placeOffer() {
    if (offer.hidden) return
    const t = selectionText()
    const view = anchors.view()
    // The card's own button asks while it shows.
    if (!t || (answer && !question.hidden && question.checkVisibility({ visibilityProperty: true })) || t.text.y + t.text.h < view.y || t.text.y > view.y + view.h) return void (offer.style.visibility = 'hidden')
    offer.style.visibility = ''
    const p = placeBeside({ ...t, avoid: keepClear() }, offer.offsetWidth, offer.offsetHeight, view)
    offer.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`
    offerBox = { x: p.x, y: p.y, w: offer.offsetWidth, h: offer.offsetHeight }
  }
  let offerBox: Rect | null = null
  /** The offer's box while it shows. */
  const offerRect = () => (!offer.hidden && offer.style.visibility !== 'hidden' ? offerBox : null)
  /** A label on code lines sits beside them, clear of the offer too. */
  function besideFor(ref: AnchorRef | undefined): Beside | undefined {
    const t = ref ? anchors.text(ref) : null
    const o = offerRect()
    return t ? { ...t, avoid: [...keepClear(), ...(o ? [o] : [])] } : undefined
  }
  type SelectionAnswer = { event: Extract<CursorEvent, { kind: 'select' }>; id: string; head: string; phase: 'queued' | 'running' | 'done'; fallback?: HTMLElement; saved?: SelectionExplanation; source?: Review; streamed?: string; origin?: CitationOrigin; reopened?: boolean; passed?: boolean; /** A question about it has a place of its own. */ asks: boolean; agentId?: AnswerAgentId; limitNotice?: string }
  let answer: SelectionAnswer | undefined
  let fork: CursorRenderer | undefined
  let answerRenderer: CursorRenderer | undefined
  let answerDot: Shape | undefined
  type LineQuestion = { finding?: string; id: string; target: LineTarget; range?: SelectionRange; /** The person went to its answer. */ opened?: boolean }
  const questions: LineQuestion[] = []
  /** With answers off only one the person opens shows; the others wait unseen, for when it is on again. */
  const showsQuestion = () => !!questions[0] && (!off.has('answers') || !!questions[0].opened)
  const selectionTarget = ({ path, side, line, endLine }: SelectionRange): LineTarget => ({ kind: 'lines', path, side, line, endLine })
  const questionAnchor = (q: LineQuestion, review: Review | undefined): AnchorRef => {
    const range = review?.selectionExplanations?.find((entry) => entry.id === q.id) ?? host.selectionRange(q.id) ?? q.range
    if (!range || !review) return q.target
    return selectionChanged(review, range) ? { kind: 'element', id: `code-file.${range.path}` } : selectionTarget(range)
  }
  const bubble = document.createElement('section')
  bubble.className = 'ac-selection ac-question'
  bubble.hidden = true
  const dots = document.createElement('span')
  dots.className = 'ac-question-dots'
  dots.setAttribute('role', 'status')
  dots.append(...Array.from({ length: 3 }, () => document.createElement('i')))
  const close = document.createElement('button')
  close.type = 'button'
  close.className = 'btn sm icon ac-question-close'
  drawIn(close, createElement(Icon, { name: 'close', size: 12 }))
  let response: HTMLElement | undefined
  let questionFlight: Animation | undefined
  const highlighted = new Set<string>()
  let seenRequest = false
  /** The timer before a bubble opens, -1 once it ran: a card just drawn again (the answer, a closed dialog) has no place on screen for a few frames. */
  let settle = 0
  const unsettle = () => (clearTimeout(settle), (settle = 0))
  /** Whether the row's answer can be read where it is: its first lines are on screen with nothing but the cursor over them. */
  const inSight = (row?: HTMLElement) => {
    const r = row?.querySelector('.answer-text')?.getBoundingClientRect()
    return !!r?.height && [4, Math.min(30, r.height - 4)].every((y) =>
      row!.contains(document.elementsFromPoint(r.left + 8, r.top + y).find((el) => !renderer.el.contains(el)) ?? null))
  }
  const answerRow = (id: string) => {
    const rows = [...document.querySelectorAll<HTMLElement>(`.question-response[data-question="${CSS.escape(id)}"]`)].filter((row) => row.getClientRects().length > 0)
    return rows.find(inSight) ?? rows[0]
  }
  /** The person is in the open answer: the keyboard (`:focus-within` ends when the window loses the focus), a press or a text selection. */
  const inBubble = () => {
    const sel = getSelection()
    return bubble.contains(document.activeElement) || bubble.matches(':active') || (!!sel && !sel.isCollapsed && bubble.contains(sel.anchorNode))
  }
  function land({ id, finding }: LineQuestion) {
    if (!finding) return
    host.answerSeen(finding)
    highlighted.add(id)
    answerRow(id)?.classList.add('question-landed')
    window.setTimeout(() => {
      highlighted.delete(id)
      answerRow(id)?.classList.remove('question-landed')
    }, 1250)
  }

  function resetQuestion() {
    bubble.hidden = true
    renderer.el.style.visibility = ''
    const { x, y } = renderer.box()
    renderer.releaseSelection({ ...shapeFor('pointer', renderer.box(), windowRect()), x, y }, true)
    if (response) dropDraw(response)
    response = undefined
    unsettle()
    seenRequest = false
    shown = null
  }

  function queueQuestion(question: LineQuestion, reveal = false) {
    question.opened = reveal
    if (!reveal) {
      if (!questions.length) clearSelection()
      questions.push(question)
      return
    }
    if (questionFlight) return false
    if (questions[0]?.id === question.id) questions[0].opened = true
    else {
      const index = questions.findIndex((q) => q.id === question.id)
      if (index >= 0) questions.splice(index, 1)
      clearSelection()
      if (questions.length) resetQuestion()
      questions.unshift(question)
    }
    const target = questionAnchor(question, host.review())
    if (!anchors.rect(target) || anchors.offscreen(target)) host.reveal(target)
    draw()
    return true
  }

  const questionSize = new ResizeObserver(() => { if (!bubble.hidden) placeQuestion() })
  questionSize.observe(bubble)
  renderer.el.append(bubble)

  function placeQuestion(): boolean {
    for (const id of highlighted) answerRow(id)?.classList.add('question-landed')
    if (questionFlight) return true
    const review = host.review()
    if (questions[0] && !showsQuestion()) {
      // One answered meanwhile stays unread in its card.
      questions.splice(0, questions.length, ...questions.filter(({ id, finding }) => {
        const asked = review?.findings.find((f) => f.id === finding)?.explain?.requests.find((x) => x.id === id)
        return finding ? !asked || waitingForAgent(asked) : !review?.selectionExplanations?.some((x) => x.id === id)
      }))
      return false
    }
    const q = questions[0]
    if (!q) return false
    const f = review?.findings.find((item) => item.id === q.finding)
    const request = f?.explain?.requests.find((item) => item.id === q.id)
    if (!response) {
      if (q.finding) response = f && request && host.questionAnswer(f, request)
      else {
        const saved = review?.selectionExplanations?.find((entry) => entry.id === q.id)
        if (saved?.question) {
          response = document.createElement('div')
          const text = saved.question
          const question = document.createElement('p')
          question.className = 'gh-q'
          question.textContent = text
          const source = review && !selectionChanged(review, saved) && saved.diffTag === textTag(diffSource(review)) ? review : null
          const { path, side, line, endLine } = saved
          const origin = { path, ref: side === 'old' ? 'base' as const : 'head' as const, line, endLine }
          const words = [createElement(Own, { el: question }), answerMarkdown(saved.text, saved.steps, source, origin, `selection-reply:${saved.id}`)]
          const places = source && answerPlaces(saved.text, source.files, saved.steps, origin)
          if (source && places && (saved.steps?.length || places.length >= 2)) {
            const follow = document.createElement('button')
            follow.type = 'button'
            follow.className = 'btn sm'
            follow.textContent = t('answer.follow')
            follow.onclick = () => {
              did(q, 'followed')
              closeQuestion()
              host.followSelectionAnswer(saved.id, text, places, source)
            }
            words.push(createElement(Own, { el: follow }))
          }
          drawIn(response, createElement(Fragment, null, ...words))
        }
      }
      if (!response && q.finding && (!f || (request ? !waitingForAgent(request) : seenRequest))) {
        questions.shift()
        resetQuestion()
        return placeQuestion()
      }
      seenRequest ||= !!request
    }
    const view = anchors.view()
    if (host.blocked() || !view.w || !view.h) {
      unsettle()
      renderer.el.style.visibility = 'hidden'
      return true
    }
    renderer.el.style.visibility = ''
    // Read in their cards while an earlier question holds the cursor: they need no turn.
    const read = questions.slice(1).filter((next) => document.hasFocus() && inSight(answerRow(next.id)))
    if (read.length) {
      questions.splice(0, questions.length, ...questions.filter((next) => !read.includes(next)))
      read.forEach(land)
      return placeQuestion()
    }
    if (response && inSight(answerRow(q.id)) && !inBubble()) {
      if (document.hasFocus()) return closeQuestion(), true
      dropDraw(response)
      response = undefined // the person is in another window: the dots stay, and it lands when they are back
    }
    if (response && q.finding && response.parentElement !== bubble && settle !== -1) {
      settle ||= window.setTimeout(() => ((settle = -1), draw()), 200)
      dropDraw(response)
      response = undefined // made again as it opens: a diagram is drawn only on the page
      return true
    }
    bubble.hidden = false
    bubble.dataset.question = q.id
    bubble.classList.toggle('waiting', !response)
    const reply = f?.thread.find((entry) => entry.from === 'agent' && entry.requestId === q.id)
    const saved = !q.finding ? review?.selectionExplanations?.find((entry) => entry.id === q.id) : undefined
    bubble.setAttribute('aria-label', response ? answerAgentName(reply ? reply.agentId : request?.agentId ?? saved?.agentId) : t('ask.waitingReply'))
    dots.setAttribute('aria-label', t('ask.waitingReply'))
    close.setAttribute('aria-label', t('action.close'))
    close.title = t('action.close')
    if (response && response.parentElement !== bubble) bubble.replaceChildren(close, response)
    if (response && !q.opened) saw(q, 'answers')
    if (!response && dots.parentElement !== bubble) bubble.replaceChildren(dots)
    bubble.style.maxWidth = `${Math.max(0, view.w - 16)}px`
    let most = Math.max(0, Math.min(innerHeight * 0.55, view.h - 16))
    const w = Math.min(bubble.offsetWidth, view.w - 16) // offsetWidth rounds up past a fractional pane
    let h = Math.min(most, bubble.scrollHeight)
    const ref = questionAnchor(q, review)
    const target = anchors.rect(ref) ?? anchors.rect({ kind: 'element', id: `code-file.${q.target.path}` })
    const edge = target ? edgeOf(target, view) : 'top'
    // The question's own lines, else the walkthrough step's: whichever are lit on screen.
    const step = edge ? stepLines() : ref
    const beside = step && !(edge && anchors.offscreen(step)) ? besideFor(step) : undefined
    const x = Math.max(view.x + 8, view.x + view.w - w - 8)
    const inset = { x: view.x + 8, y: view.y + 8, w: view.w - 16, h: view.h - 16 }
    const y = target && !edge ? Math.max(inset.y, Math.min(target.y, view.y + view.h - h - 8)) : edge === 'bottom' ? view.y + view.h - h - 8 : inset.y
    let position = beside ? placeBeside(beside, w, h, inset, 8) : { x, y }
    if (beside && overlaps({ ...position, w, h }, beside.text)) {
      // Too tall for the room above or below the lines: it scrolls in the larger one.
      const room = Math.floor(Math.max(beside.text.y - inset.y, inset.y + inset.h - beside.text.y - beside.text.h)) - 4
      if (room >= 96) {
        h = most = room
        position = placeBeside(beside, w, h, inset, 8)
      }
    }
    bubble.style.maxHeight = `${most}px`
    const from = renderer.visible ? undefined : { x, y: view.y + view.h - POINTER - 8, w: POINTER, h: POINTER }
    const dot = { ...shapeFor('pointer', target ?? view, view), ...position }
    renderer.selection({ ...dot, w, h, r1: 10, r2: 10, r3: 10, r4: 10 }, dot, target ?? view, from)
    return true
  }

  function closeQuestion() {
    const q = questions[0]
    if (!q || !response || questionFlight) return
    if (q.finding && !answerRow(q.id)) host.showQuestionFinding(q.finding)
    const row = answerRow(q.id)
    const focus = bubble.contains(document.activeElement)
    if (row && !inSight(row)) {
      const body = row.closest('.card-body')
      if (body) body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top
      if (!showInZone(row)) scrollIntoDiffView(row, { block: 'nearest', inline: 'nearest', behavior: 'instant' })
    }
    const finish = () => {
      questionFlight = undefined
      questions.shift()
      resetQuestion()
      land(q)
      if (focus) answerRow(q.id)?.focus({ preventScroll: true })
      draw()
    }
    if (!row || renderer.reduced) return finish()
    const { x, y, w, h } = renderer.box()
    const to = row.getBoundingClientRect()
    const flight = questionFlight = renderer.el.animate([
      { transform: `translate(${x}px, ${y}px)` },
      { transform: `translate(${x}px, ${y}px) scale(.13)`, offset: .3 },
      { transform: `translate(${to.x + to.width / 2 - w / 2}px, ${to.y + Math.min(18, to.height / 2) - h / 2}px) scale(.05)`, opacity: .2 }
    ], { duration: 320, easing: 'ease-in-out' })
    flight.onfinish = finish
  }
  close.onclick = closeQuestion
  close.setAttribute('aria-keyshortcuts', 'Escape')
  bubble.addEventListener('click', (e) => e.stopPropagation())
  // Leaving the open answer closes it when its card shows it. After the event: the focus and the press are settled then.
  const leave = () => { if (!bubble.hidden && response) setTimeout(draw) }
  bubble.addEventListener('focusout', leave)
  addEventListener('pointerup', leave)
  addEventListener('focus', () => draw())
  document.addEventListener('selectionchange', leave)
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat || bubble.hidden || !response || answer || host.blocked() || host.composing() || inPopup(e)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    closeQuestion()
  }, true)

  const card = document.createElement('section')
  card.className = 'ac-selection'
  card.hidden = true
  card.setAttribute('aria-label', t('select.explanation'))
  const meaning = document.createElement('div')
  meaning.setAttribute('role', 'status')
  const meaningText = (text: string) => {
    diagramSize.disconnect()
    dropDraw(meaning)
    meaning.textContent = text
  }
  const attribution = document.createElement('div')
  const limitNotice = document.createElement('p')
  limitNotice.className = 'ac-selection-stale'
  const showAgent = (agent?: AnswerAgentId, notice?: string) => {
    attribution.hidden = !agent
    drawIn(attribution, agent ? createElement(AnswerAgent, { agent }) : null)
    limitNotice.hidden = !notice
    drawIn(limitNotice, notice ? createElement('small', null, notice) : null)
  }
  const stale = document.createElement('small')
  stale.className = 'ac-selection-stale'
  const partial = document.createElement('small')
  const details = document.createElement('details')
  const summary = document.createElement('summary')
  const history = document.createElement('div')
  const actions = document.createElement('div')
  actions.className = 'ac-selection-actions'
  const retry = document.createElement('button')
  const question = document.createElement('button')
  retry.className = 'btn sm'
  question.className = 'btn primary sm'
  retry.type = question.type = 'button'
  actions.append(question, retry)
  details.append(summary, history)
  card.append(stale, partial, attribution, meaning, limitNotice, actions, details)
  document.body.append(card)
  details.addEventListener('toggle', () => placeSelection())
  const diagramSize = new ResizeObserver(() => placeSelection())
  const showMeaning = (text: string, saved?: SelectionExplanation) => {
    partial.hidden = !answer?.event.sel.omitted && ((saved ?? answer?.saved)?.code.length ?? 0) <= MAX_EXPLAIN_SELECTION
    diagramSize.disconnect()
    if (hasMermaidFence(text)) {
      const current = host.review()
      // A saved diagram can outlive its line numbers. A live answer still has its original review.
      const source = saved
        ? current && (saved.side === 'new' || saved.baseRevision) && !selectionChanged(current, saved) ? current : null
        : answer?.source ?? current
      drawIn(meaning, answerMarkdown(text, undefined, source, answer?.origin, `selection-meaning:${saved?.id ?? answer?.id}`))
      diagramSize.observe(meaning)
    } else meaningText(text)
  }
  retry.onclick = () => {
    if (answer?.phase === 'done' && !handsFull()) {
      if (answer.saved) did(answer, 'followed') // not one that failed
      answer.phase = 'queued'
      answer.reopened = !!director && !director.available
      if (answer.reopened) reopenDirector()
      void explainSelection(answer)
    }
  }
  /** The last explanation of what is still selected, also once its card is closed: a press on the selection's button closes it first. */
  let explained: SelectionAnswer | undefined
  /** A question about the selection: it follows an explanation that had words. */
  function askedSelection() {
    if (explained && (explained.streamed || explained.saved)) did(explained, 'followed')
  }
  question.onclick = () => {
    if (!answer) return
    const sel = answer.event.sel
    const q = quoteOf(sel)
    const r = selectionReview()
    const mark = r && selectionMark(sel, r)
    askedSelection()
    closeSelectionAnswer()
    host.ask(q, mark)
  }
  onFrame('cursor.selectionAnswer', ({ id, text }) => {
    if (answer?.id !== id || card.hidden || handsFull()) return
    answer.streamed = text
    showMeaning(text)
    meaning.setAttribute('aria-busy', 'false')
    placeSelection()
    saveSelection(answer, text)
  })
  let pressing = false
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(type, () => { pressing = type === 'pointerdown' }, true)
  // Keep the editor selection while using the card, and take Esc before the Monaco/review keys.
  addEventListener('pointerdown', (e) => {
    const target = e.target as Element
    if (answer && !card.contains(target) && !target.closest('.monaco-editor')) {
      clearSelection()
      draw()
    }
  }, true)
  card.addEventListener('click', (e) => e.stopPropagation())
  card.addEventListener('mousedown', (e) => { if ((e.target as HTMLElement).closest('button, summary')) e.preventDefault() })
  addEventListener('keydown', (e) => {
    if (!answer || e.key !== 'Escape' || e.repeat) return
    const dot = card.contains(document.activeElement) ? answerMark() : undefined
    signals.dismissSelection()
    clearSelection()
    draw()
    dot?.focus({ preventScroll: true })
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)
  // The person goes to a text box: the card does not come back when they leave it.
  addEventListener('focusin', () => { if (answer && host.writing()) closeSelectionAnswer() })
  /** The dot the card was opened on; a redraw may have replaced it. */
  const answerMark = () => {
    const was = answer?.fallback
    return !was || was.isConnected ? was : [...document.querySelectorAll<HTMLElement>(`.file[aria-label="${CSS.escape(answer!.saved!.path)}"] .selection-mark-dot`)].find((x) => x.dataset.line === was.dataset.line && x.title === was.title)
  }
  // The card is at the end of the page: Tab on its dot goes into it, and Tab past its end back to the dot. The next Tab goes on from there.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.metaKey || e.ctrlKey || e.altKey || !answer || card.hidden) return
    const dot = answerMark()
    const stops = [...card.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], summary, [tabindex="0"]')].filter((x) => x.checkVisibility({ visibilityProperty: true }))
    const at = document.activeElement
    const into = at === dot && !e.shiftKey && !answer.passed
    if (at === dot) answer.passed = false
    if (!dot || !stops.length || !(into || at === stops.at(e.shiftKey ? 0 : -1))) return
    if (!into) answer.passed = !e.shiftKey
    ;(into ? stops[0]! : dot).focus({ preventScroll: true })
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)
  /** `byPerson`: not for new code, a switch or the end of the review. */
  function closeSelectionAnswer(byPerson = true) {
    if (byPerson && answer && answer.phase !== 'done' && !answer.streamed) did(answer, 'passed')
    answer = undefined
    cardBox = undefined
    card.hidden = true
    diagramSize.disconnect()
    dropDraw(meaning)
    if (answerRenderer) {
      answerRenderer.el.style.visibility = ''
      if (answerDot) answerRenderer.releaseSelection(answerDot, answerRenderer !== renderer)
    }
    if (answerRenderer === renderer) shown = null
    answerRenderer = undefined
    answerDot = undefined
    placeOffer()
  }
  /** `ask`: with the card's own Ask, as the card covers the selection's button. */
  function placeSelection(ask = false) {
    if (!answer) return
    const fallback = answer.fallback?.getBoundingClientRect()
    const at = selectionText() ?? (fallback?.width ? { text: toRect(fallback), line: fallback.height } : null)
    const view = anchors.view()
    const visible = at && !handsFull() && at.text.y + at.text.h >= view.y && at.text.y <= view.y + view.h
    if (!answerRenderer) return
    answerRenderer.el.style.visibility = visible ? '' : 'hidden'
    if (!visible || !at) return placeOffer()
    answerRenderer.el.hidden = false
    card.hidden = false
    const { first, last } = (!answer.saved && signals.selectionEdges()) || { first: at.text, last: at.text }
    const center = (row: Rect) => Math.max(view.x, Math.min(view.x + view.w, row.x + row.w / 2))
    // Leave room to grow inward from the selected point even in a narrow diff pane.
    const inwardWidth = (row: Rect) => Math.max(center(row) - view.x, view.x + view.w - center(row))
    card.style.maxWidth = `${Math.max(0, Math.min(inwardWidth(first), inwardWidth(last)) - 3)}px`
    const verticalRoom = Math.max(first.y - view.y, view.y + view.h - last.y - last.h) - 6
    card.style.maxHeight = verticalRoom >= 96 ? `min(337px, 55vh, ${verticalRoom}px)` : ''
    const chips = [...document.querySelectorAll('.gh-sel button')].map((chip) => chip.getBoundingClientRect()).filter((r) => r.width).map(toRect)
    // One place to ask: the selection's own button, else the card. A long line's end is past its editor's edge, behind the other side.
    // Code the diff does not have as one piece has no box of its own here: the question would go to the current finding.
    question.hidden = !!host.walk()?.source || !answer.asks || !ask && [...document.querySelectorAll('.gh-sel button:last-child')].some((chip) => {
      const [r, box] = [chip, chip.closest('.monaco-editor')!].map((el) => el.getBoundingClientRect())
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2]
      return chip.checkVisibility({ visibilityProperty: true }) && x > Math.max(view.x, box.left) && x < Math.min(view.x + view.w, box.right) && y > view.y && y < view.y + view.h
    })
    placeOffer()
    const avoid = [...keepClear(), ...chips]
    if (!bubble.hidden) avoid.push(toRect(renderer.el.getBoundingClientRect()))
    const w = card.offsetWidth + 3
    const h = card.offsetHeight + 3
    const candidates = [first, last].flatMap((row, i) => [false, true].map((right) => {
      const above = i === 0
      const tx = center(row)
      const ty = row.y + (above ? 0 : row.h)
      const x = Math.max(view.x, Math.min(view.x + view.w - w, tx - (right ? w : 0)))
      const idealY = ty + (above ? -h - 3 : 3)
      const y = Math.max(view.y, Math.min(view.y + view.h - h, idealY))
      return { x, y, w, h, right, above, tx, ty, movedY: Math.abs(y - idealY), movedX: Math.abs(x + (right ? w : 0) - tx) }
    })).sort((a, b) => a.movedY - b.movedY || a.movedX - b.movedX)
    // Keep the selected rows clear before trying to avoid neighbouring code and cards.
    const best = candidates[0]!
    const { x, y, right, above, tx, ty } = candidates.find((p) => p.movedY === best.movedY && p.movedX === best.movedX && !avoid.some((r) => overlaps(p, r))) ?? best
    const button = question.hidden && !host.walk()?.source && chips.at(-1)
    if (button && overlaps({ x, y, w, h }, { x: button.x + button.w / 2, y: button.y + button.h / 2, w: 1, h: 1 })) return placeSelection(true)
    const corner = { x: x + (right ? w : 0), y: y + (above ? h : 0) }
    const dot = shapeFor('pointer', { x: corner.x - (right ? POINTER : 0), y: corner.y - (above ? POINTER : 0), w: 0, h: 6 }, windowRect())
    answerDot = dot
    const shape = { x, y, w, h, r1: !above && !right ? 0 : 12, r2: !above && right ? 0 : 12, r3: above && right ? 0 : 12, r4: above && !right ? 0 : 12, fill: 1, op: 1 }
    answerRenderer.selection(shape, dot, { x: tx, y: ty, w: 0, h: 0 }, answerRenderer === fork && renderer.visible ? renderer.box() : undefined)
    cardBox = { x, y, w, h }
    if (talking()) draw()
  }
  function selectionMark(sel: Selected, r: Review) {
    const { path, side, line, endLine = line, col, endCol } = sel
    if (sel.where !== 'code' || !isTreePath(path) || !side || !line || !endLine || !col || !endCol || (line === endLine && endCol <= col)) return
    const range = { path, side, line, endLine, col, endCol }
    const code = rangeCode(r.files.find((f) => f.path === path), range)
    const baseRevision = side === 'old' ? selectionBase(r) : undefined
    if (code) return { ...range, head: selectionHead(r), ...(baseRevision ? { baseRevision } : {}), code }
  }
  function showSelection(e: Extract<CursorEvent, { kind: 'select' }>, saved?: SelectionExplanation, fallback?: HTMLElement) {
    const { sel } = e
    const asked = !saved
    const stop = host.walk()?.stop
    const r = selectionReview()
    const f = r?.files.find((f) => f.path === sel.path)
    const own = r && selectionMark(sel, r)
    const mark = !saved && own
    if (mark) saved = r?.selectionExplanations?.find((x) => selectionMarkKey(x) === selectionMarkKey(mark))
    const old = sel.side === 'old'
    const picked = old ? sel : !sel.side && stop?.ref === 'base' ? stop : undefined
    const origin = picked?.path && picked.line ? { path: picked.path, ref: 'base' as const, line: picked.line, endLine: picked.endLine } : undefined
    const head = r ? headOf(r) : ''
    const busy = questions.length || engine.has('tutorial') || (renderer.visible && ((!!shown?.cue && shown.form !== 'idle') || !!host.walk()))
    answerRenderer ??= busy ? (fork ??= new CursorRenderer()) : renderer
    if (card.parentElement !== answerRenderer.el) answerRenderer.el.append(card)
    const a: SelectionAnswer = answer = { event: e, id: newId(), head, phase: saved ? 'done' : 'queued', saved, fallback, source: r, origin, asks: !!own || sel.where !== 'code' || !!host.walk() }
    explained = a
    if (asked) saw(a, 'drag')
    stale.hidden = !saved || !r || !selectionChanged(r, saved)
    stale.textContent = t('selectionMarks.changed')
    partial.textContent = t('select.partial')
    question.textContent = t('select.ask')
    retry.textContent = t(saved ? 'select.explainAgain' : 'select.retry')
    drawIn(summary, [createElement(FoldArrow, { key: 'arrow' }), t('select.trace')])
    details.open = false
    details.hidden = !sel.path || !sel.side || !sel.line
    history.textContent = t('select.reading')
    if (saved) {
      showAgent(saved.agentId, limitNoticeText(saved.limitNotice))
      showMeaning(saved.text, saved)
      meaning.setAttribute('aria-busy', 'false')
      retry.hidden = !stale.hidden || off.has('drag') // it asks again
      placeSelection()
    } else void explainSelection(a)
    if (!sel.path || !sel.side || !sel.line) return
    const mergeBase = r?.github?.mergeBase ?? r?.repo?.mergeBase
    const base = old && !mergeBase ? r?.github?.baseSha ?? r?.repo?.base : undefined
    const ref = old ? mergeBase || (base ? head : '') : r?.repo?.readAt && !r.repo.headSha && !r.github ? '' : head
    void tab('cursor.selectionTrace', { path: old ? f?.previousPath ?? sel.path : sel.path, side: sel.side, line: sel.line, endLine: sel.endLine ?? sel.line, ref, ...(base ? { base } : {}) }, { timeoutMs: 9000 })
      .then((found) => { if (answer === a) showHistory(found) })
      .catch(() => { if (answer === a) showHistory({ commits: [], decisions: [], notes: [] }) })
  }
  function showHistory(found: SelectionTrace) {
    history.replaceChildren()
    const row = (text: string) => {
      const el = document.createElement('p')
      el.textContent = text
      history.append(el)
      return el
    }
    for (const c of found.commits) {
      const el = row(`${c.sha.slice(0, 8)} · ${c.author} · ${c.date} · ${c.subject}`)
      if (c.pull) {
        const pull = c.pull
        const link = document.createElement('button')
        link.className = 'link inline'
        link.textContent = `#${pull.number} ${pull.title}`
        link.onclick = () => void orca.shell?.openExternal(pull.url).catch(() => null)
        el.append(document.createTextNode(' · '), link)
      }
    }
    for (const d of found.decisions) {
      const state = t(d.state === 'accepted' ? 'select.accepted' : 'select.dismissed')
      const reason = d.reason ? t(`reason.${d.reason}`) : ''
      row([`L${d.line} · ${state}`, d.date.slice(0, 10), d.title, reason, d.text].filter(Boolean).join(' · '))
    }
    for (const n of found.notes) row(`L${n.line} · ${n.text}`)
    if (!history.childElementCount) row(t('select.noHistory'))
    placeSelection()
  }
  function selectionFallback(a: SelectionAnswer, reason?: string) {
    const near = a.event.near
    const finding = near?.overlaps ? a.source?.findings.find((f) => f.id === near.id) : undefined
    const hunk = studied(a.event)
    meaningText(textOf(reason) || finding?.title || (hunk && summaryOf(hunk.key)) || t('select.noAnswer'))
    meaning.setAttribute('aria-busy', 'false')
    retry.hidden = isUsageLimit(reason)
    placeSelection()
  }
  function selectionContext(a: SelectionAnswer) {
    const { path, side, line, endLine = line, col = 1, endCol = 1 } = a.event.sel
    if (!path || !side || !line || !endLine || !a.source) return ''
    const file = a.source.files.find((f) => f.path === path)
    const full = host.cachedFileText(side === 'old' ? 'base' : 'head', path, a.source)?.split('\n')
    const diff = !full && file ? sideLines(file, side) : undefined
    const indent = (text: string) => text.length - text.trimStart().length
    let leading = line
    let trailing = endLine
    // shortcut: infer scope from indent and opening punctuation, use syntax trees if language-specific accuracy is needed.
    if (full?.[line - 1]) {
      const depth = indent(full[line - 1])
      for (let n = line - 1; n > 0; n--) {
        const text = full[n - 1]
        if (indent(text) >= depth || !/(?:\(|\[|\{|:)\s*$/.test(text)) continue
        leading = n
        trailing = full.findIndex((row, i) => i >= endLine && !!row.trim() && indent(row) <= indent(text)) + 1
        break
      }
    }
    const from = Math.max(1, line - 5)
    const to = endLine + 5
    const row = (n: number, text: string) => {
      const safe = codeLine(text)
      return `${n} ${safe.length > 240 ? safe.slice(0, 240) + '…' : safe}`
    }
    const lines = (from: number, to: number, before: boolean) => {
      const rows: string[] = []
      for (let n = from; n <= to; n++) {
        const text = full?.[n - 1] ?? diff?.get(n)
        const part = n === line && before ? text?.slice(0, col - 1) : n === endLine && !before ? text?.slice(endCol - 1) : text
        if (part?.trim()) rows.push(row(n, part))
      }
      return rows.join('\n')
    }
    return [
      leading < from ? row(leading, full![leading - 1]) : '',
      lines(from, line, true),
      lines(endLine, to, false),
      trailing > to ? row(trailing, full![trailing - 1]) : ''
    ].filter(Boolean).join('\n')
  }
  async function explainSelection(a: SelectionAnswer) {
    if (answer !== a || a.phase !== 'queued') return
    const waiting = t('select.reading')
    a.streamed = undefined
    a.agentId = undefined
    showAgent()
    partial.hidden = true
    meaningText(waiting)
    meaning.setAttribute('aria-busy', 'true')
    retry.hidden = true
    placeSelection()
    if (!director) void openDirector()
    if (codeOf(director?.reason) === 'cursor.preparing') return
    const reopen = () => {
      a.reopened = true
      a.phase = 'queued'
      reopenDirector()
    }
    if (!a.reopened && !director?.available && (director?.reason === 'director not open' || codeOf(director?.reason) === 'cli.failing')) return reopen()
    a.phase = 'running'
    const gen = opening
    const { hunk: _hunk, ...s } = screen(a.event)
    const context = selectionContext(a)
    a.id = newId()
    const key = `explain:${a.id}`
    const result = (director?.available || isUsageLimit(director?.reason)) ? await sent('director.plan', { screen: s, key, selectionId: a.id, ...(context ? { context } : {}), ...toldPr(), turn: [frame, gen], cost: host.cost() }, { timeoutMs: 75_000, signal: sending.signal }, undefined, () => {
      if (answer !== a) throw new Error('selection changed')
    }).catch(() => null) : null
    if (answer !== a) return
    const reason = result?.reason
    if (director && gen === opening && !result?.agentId && !isUsageLimit(reason) && (codeOf(reason)?.startsWith('cli.') || reason === 'director not open')) {
      director = { ...director, available: false, reason }
      settings.draw()
    }
    if (gen === opening && reason === 'director not open' && !a.reopened && !a.streamed) return reopen()
    a.phase = 'done'
    const text = result?.answer ?? result?.cues.find((c) => c.form === 'label')?.text
    const finalText = text || a.streamed
    if (!finalText) return selectionFallback(a, codeOf(reason)?.startsWith('cli.') || result?.agentId ? reason : codeOf(director?.reason)?.startsWith('cli.') ? director?.reason : undefined)
    a.agentId = result?.agentId
    a.limitNotice = result?.limitNotice
    showAgent(a.agentId, limitNoticeText(a.limitNotice))
    if (cameUp.has(a) && counting()) count({ agentId: a.agentId ?? 'claude' })
    a.streamed = finalText
    if (text) showMeaning(text)
    meaning.setAttribute('aria-busy', 'false')
    placeSelection()
    saveSelection(a, finalText)
    if (a.saved) retry.hidden = false
  }
  function saveSelection(a: SelectionAnswer, text: string) {
    const { source, event: { sel } } = a
    const mark = source && selectionMark(sel, source)
    const explained = text.trim()
    if (!source || !mark || !explained) return
    const short = explained.replace(/\s+/g, ' ')
    const summary = short.length > 140 ? short.slice(0, 139) + '…' : short
    host.saveExplanation({ ...mark, id: a.saved?.id ?? a.id, summary, text: explained, ...(a.agentId ? { agentId: a.agentId } : {}), ...(a.limitNotice ? { limitNotice: a.limitNotice } : {}) }, source)
  }
  function clearSelection(byPerson = true) {
    closeSelectionAnswer(byPerson)
    selected = null
    paintUses([])
    hideOffer()
  }
  function quote(): Quote | undefined {
    return selected && !offer.hidden ? quoteOf(selected) : undefined
  }
  /** Code still selected would keep its own buttons, which ask about other lines. */
  function dropCode() {
    for (const { editor } of host.codeViews()) if (!editor.getSelection()?.isEmpty()) editor.setPosition(editor.getPosition()!)
  }
  /** A settled selection: the instant answer now (no model), the director's meaning a moment later. */
  function onSelect(e: Extract<CursorEvent, { kind: 'select' }>, explain = false): typeof e {
    const t0 = performance.now()
    const w = host.walk()
    const r = w?.source ?? host.review()
    const sel: Selected = e.sel.where === 'step' && w ? { ...e.sel, findingId: w.finding.id } : e.sel
    const again = sel.how === 'copy' && selKey(sel) === lastSel
    lastSel = selKey(sel)
    selected = sel
    if (sel.where !== 'code') dropCode()
    const ctx = { level, off, files: r?.files ?? [], findings: r?.findings ?? [], current: host.current()?.id }
    const inst = instantFor(sel, ctx, again)
    paintUses(inst.occurrences)
    const f = sel.findingId ? r?.findings.find((x) => x.id === sel.findingId) : undefined
    const near = f ? { finding: f, overlaps: true } : nearestFinding(ctx.findings, sel)
    if (!explain && !again) engine.changeScreen(true)
    if (!again && inst.occurrences.length > 1 && counting()) {
      painted = engine.screen
      count({ kind: 'names', outcome: 'shown' })
    }
    if (!explain && inst.cues.length) engine.offer(inst.cues, 'rule')
    // Code in the diff has the inline box (its selection button and gutter "+"); the offer is for the rest.
    if (level !== 'off' && (host.current() || w) && !w?.source && sel.where !== 'code') showOffer()
    const shown = [inst.occurrences.length > 1 ? `${inst.occurrences.length} uses highlighted${inst.definition ? `, definition at ${inst.definition.path}:${inst.definition.line}` : ''}` : '', ...(explain ? [] : inst.cues.map((c) => c.text ?? ''))].filter(Boolean).join('; ')
    log({ ev: 'instant', kind: inst.kind, how: sel.how, uses: inst.occurrences.length, cues: inst.cues.map((c) => `${c.form}:${anchorKey(c.target)}`), tookMs: Math.round((performance.now() - t0) * 10) / 10 })
    return { ...e, sel, ...(near ? { near: { id: near.finding.id, overlaps: near.overlaps } } : {}), ...(shown ? { shown } : {}) }
  }

  // ---- drawing ----
  const canvas = document.createElement('canvas').getContext('2d')!
  function textWidth(text: string, weight: number) {
    canvas.font = `${weight} 13px ${getComputedStyle(document.body).fontFamily}`
    return canvas.measureText(text).width
  }
  /** `…말 3/5 · Esc 건너뛰기` → main text and the muted step counter. */
  const splitAside = (text: string) => {
    const m = /^(.*?)\s+(\d+\/\d+(?:\s·.*)?)$/.exec(text)
    return m ? { text: m[1], aside: m[2] } : { text, aside: undefined }
  }
  const windowRect = (): Rect => ({ x: 0, y: 0, w: innerWidth, h: innerHeight })
  /** The quoted lines: painted where they are, or scrolled to when off screen (scrolling there on
   *  screen would read as the person moving on and end the remark). */
  const showLines = (ref: AnchorRef) => (anchors.rect(ref) && !anchors.offscreen(ref) ? anchors.paint(ref) : host.reveal(ref))
  /** A cue's words; a PR remark with a detail not yet open says so after its aside: Tab opens it. */
  const wordsOf = (cue: Planned, own: string) => {
    // A risk remark carries its warning sign, as the scan that nominated it.
    const w = splitAside(cue.kind === 'risk' && !own.startsWith('⚠') ? `⚠ ${own}` : own)
    return cue.detail && !cue.phase && expanded !== cue ? { ...w, aside: w.aside ? `${w.aside} ⇥` : '⇥' } : w
  }

  const repeated = new Set<string>()
  const onScreen = (id: 'card' | 'walk.note' | 'walk.claim') => !!anchors.element(id) && !anchors.offscreen({ kind: 'element', id })
  /** The open card's own words while it is on screen (in the walkthrough: the step's note and the
   *  claim above it): a label must not say them again. */
  function cardWords(): string[] {
    const w = host.walk()
    const f = w?.finding ?? host.current()
    if (!f || host.blocked()) return []
    const claim = [f.title, f.shortTitle ?? '', claimOf(f)?.text ?? f.message, f.message, f.background ?? '', f.consequence ?? '', f.basis?.quote ?? ''].filter(Boolean)
    if (w) return [...(onScreen('walk.note') ? [w.stop.note] : []), ...(onScreen('walk.claim') || onScreen('walk.note') ? claim : [])]
    return onScreen('card') ? claim : []
  }
  /** A cue's words, unless they repeat the visible card (rules and the director alike). A walkthrough
   *  step's label keeps only its counter (`1/6`): the step card beside it already says the rest. */
  function fresh(cue: Planned): string | undefined {
    const own = freshText(cue)
    return own && keyLabel(own) // the rules, the tutorial and the director all write macOS's keys
  }
  function freshText(cue: Planned): string | undefined {
    if (!cue.text || cue.source === 'tutorial') return cue.text
    const step = cue.source === 'walk' ? /^(\d+\/\d+) · (.+)$/s.exec(cue.text) : null
    if (cue.source === 'walk' && !step) return cue.text
    if (!repeatsCard(step ? step[2] : cue.text, cardWords())) return cue.text
    if (!repeated.has(cue.id)) log({ ev: 'repeat', id: cue.id, source: cue.source, text: cue.text })
    repeated.add(cue.id)
    return step ? step[1] : undefined
  }

  /** The walkthrough step's lines. */
  function stepLines(): LineTarget | undefined {
    const s = host.walk()?.stop
    return s && { kind: 'lines', path: s.path, side: s.ref === 'base' ? 'old' : 'new', line: s.line, endLine: s.endLine ?? s.line }
  }
  /** The idle dot's home: the open card's margin or the current walkthrough line. */
  function home(): Rect | null {
    if (host.walking()) {
      const step = stepLines()
      if (!step) return null
      const r = anchors.rect({ ...step, endLine: step.line })
      return r && !edgeOf(r, anchors.view()) ? r : null
    }
    const r = anchors.rect({ kind: 'element', id: 'card' })
    return r && !edgeOf(r, anchors.view()) ? r : null
  }

  function draw() {
    host.guideChanged()
    const { cue, hidden, ended } = engine.update()
    for (const e of ended) {
      onEnded(e.cue, e.reason)
      const t = startedAt.get(e.cue)
      if (t !== undefined && passedBy(e.cue, e.reason, performance.now() - t)) did(e.cue, 'passed')
      log({ ev: 'end', id: e.cue.id, source: e.cue.source, form: e.cue.form, reason: e.reason, heldMs: t === undefined ? null : Math.round(performance.now() - t), by: cue?.id ?? null })
    }
    if (followTalk(cue)) return draw()
    clearTimeout(wake)
    const at = engine.nextWakeAt()
    if (at !== null) wake = window.setTimeout(draw, Math.max(0, at - performance.now()))
    if (cue?.source === 'tutorial' && cue.text && !guideSaid.has(cue.text)) {
      announce(keyLabel(cue.text), 'guide')
      guideSaid.add(cue.text)
    }
    // An answer on its way waits for the guide's timed steps to end, unless its bubble is already there. A step that waits for the person could hold it forever.
    if ((!(cue?.source === 'tutorial' && cue.durationMs && bubble.hidden) && placeQuestion()) || (answer && answerRenderer === renderer && !card.hidden)) return
    if (hidden || (level === 'off' && !cue) || tutorial === undefined) return hide()
    if (!cue) {
      if (host.blocked()) return hide()
      // The next cue is about to start: stay where we are rather than going home and straight back.
      if (shown?.cue && engine.waiting && at !== null && at - performance.now() <= RESPONSE_GAP_MS) return
      const r = home()
      if (!r) return hide()
      if (shown?.form === 'idle' && shown.cue === null && track()) return
      present(null, 'idle', r)
      return
    }
    if (host.guideVisible() && (cue.source === 'rule' || cue.source === 'director')) return
    if ((cue.source === 'rule' || cue.source === 'director') && (cue.kind ? holdBack() : !cue.phase && (busy() || host.composing()))) {
      // The composer or the ask box came up under a cue, or a fast scroll under a remark: it goes. The engine ends the other
      // cues at a fast scroll, but not the mark of a finding just opened: that scroll is Verdict's own.
      if (cue.kind) debug(fast ? 'remark-fast-scroll' : 'remark-blocked')
      engine.cancelActive()
      return draw()
    }
    if (host.blocked()) return hide()
    if (!cue.phase && offscreenLines(cue)) {
      // Off-screen code is never pointed at blindly: the cue becomes a guide there.
      engine.toGuide()
      return draw()
    }
    if (shown?.cue === cue && track()) return
    if (!cue.phase && isBox(cue.form) && cue.text && !fresh(cue) && cue.source !== 'tutorial' && cue.source !== 'walk') {
      // Its caption would only repeat the card: a mark with nothing to say is left out.
      engine.cancelActive()
      return draw()
    }
    const target = resolve(cue)
    // Tutorial and walk targets are often laid out a frame later: wait (refresh/layout retries) until the cue's time ends.
    if (!target && (cue.source === 'tutorial' || cue.source === 'walk')) return hide()
    if (!target) {
      console.info(`cursor: ${anchorKey(cue.target)} is not on screen; ${cue.source} cue ${cue.id} dropped`)
      engine.cancelActive()
      return draw()
    }
    present(cue, target.form, target.rect, target.edge, target.words)
  }

  const offscreenLines = (c: Planned) => {
    if (c.source === 'walk' || talking() || c.target.kind !== 'lines' || c.form === 'idle' || c.form === 'scroll-hint') return false
    const r = anchors.rect(c.target)
    // A tutorial target with no layout yet waits for the editor.
    return r ? !!edgeOf(r, anchors.view()) : c.source !== 'tutorial'
  }

  type Words = { text: string; aside?: string }
  type Resolved = { form: Cue['form']; rect: Rect; edge?: 'top' | 'bottom'; words?: Words }

  const gliding = (cue: Planned | null) => walkGlide && cue?.source === 'walk' && cue.form === 'pointer'

  /** Where a cue lands: its target's box (a guide: the view's edge until its target is reached). */
  function resolve(cue: Planned): Resolved | null {
    if (cue.phase) return guide(cue)
    if (cue.id === tut.talk[0]?.id && drag?.tip) return { form: 'pointer', rect: drag.tip }
    if (cue.form === 'scroll-hint') {
      const edge = cue.target.kind === 'viewport' ? cue.target.edge : (anchors.offscreen(cue.target) ?? 'bottom')
      return { form: 'scroll-hint', rect: anchors.view(), edge }
    }
    const rect = anchors.rect(cue.target)
    if (!rect) return null
    const view = anchors.view()
    const edge = cue.source === 'walk' && edgeOf(rect, view)
    if (edge) {
      if (!gliding(cue)) return null
      // As Monaco scrolls the anchor into view, aim at the nearest visible edge first.
      return { form: 'pointer', rect: { ...rect, y: edge === 'top' ? view.y : view.y + view.h - rect.h - 18 } }
    }
    return { form: cue.form === 'label' && !fresh(cue) ? 'pointer' : cue.form, rect }
  }

  /** A guide on screen (src/cursor/geometry.ts); its target is asked to be built once, and what stands
   *  for it meanwhile (its file's section) gives the direction. */
  function guide(cue: Planned): Resolved | null {
    if (!ensured.has(cue.id)) {
      ensured.add(cue.id)
      host.ensure(cue.target)
    }
    const real = anchors.rect(cue.target)
    const b = real ? null : host.ensure(cue.target)?.getBoundingClientRect()
    const t = cue.target
    const inView = t.kind === 'lines' ? anchors.visible().find((v) => v.path === t.path && v.side === t.side) : undefined
    const { frame, arrived, px } = guideFrame(fresh(cue) === cue.text ? cue : { ...cue, text: fresh(cue) }, real, b ? toRect(b) : null, anchors.view(), filesAway(t), inView)
    if (arrived) engine.arrive()
    if (px !== null) engine.distance(px)
    if (!frame) return null
    const words = frame.text ? (frame.form === 'label' ? splitAside(frame.text) : { text: frame.text, aside: frame.aside }) : undefined
    // Its words were dropped as a repeat of the card: the arrival shape alone.
    return { form: frame.form === 'label' && !words ? (cue.arrive ?? 'pointer') : frame.form, rect: frame.rect, edge: frame.edge, words }
  }

  /** How many files lie between the code in view and a lines target in another file. */
  function filesAway(ref: AnchorRef): number {
    if (ref.kind !== 'lines') return 0
    const files = host.review()?.files.map((f) => f.path) ?? []
    const here = anchors.visible()[0]?.path ?? host.current()?.file
    const a = here ? files.indexOf(here) : -1
    const b = files.indexOf(ref.path)
    return a < 0 || b < 0 ? 0 : Math.abs(b - a)
  }

  /** Enter or a click on the guide: scroll there; the guide lands as it would when scrolled by hand. */
  function jump(): boolean {
    const c = engine.current()
    if (c?.phase !== 'hint') return false
    did(c, 'followed')
    host.reveal(c.target)
    return true
  }
  renderer.el.addEventListener('click', () => jump())

  function present(cue: Planned | null, form: Cue['form'], rect: Rect, edge?: 'top' | 'bottom', override?: Words) {
    const appearing = !renderer.visible
    const own = cue && !cue.phase ? fresh(cue) : keyLabel(cue?.text ?? '')
    let words = override ?? (cue && own ? wordsOf(cue, own) : undefined)
    // A label that only repeats the card shows as the pointer alone.
    if (form === 'label' && !words) form = 'pointer'
    const busy = cue?.id === THINKING // the waiting dot before the words
    const label = words ? (form === 'label' ? renderer.labelSize(words.text, words.aside, busy) : { w: Math.ceil(textWidth(words.text, 600) + (words.aside ? textWidth(words.aside, 500) + 6 : 0) + 28), h: 0 }) : undefined
    let shape = place(form, rect, label, edge, cue?.target)
    if (!shape) {
      // No spot clear of the ask box and the offer: the pointer, without words.
      words = undefined
      form = 'pointer'
      shape = place(form, rect)!
    }
    const tag = (form === 'pointer' || form === 'idle') && tagSeen < TAG_TIMES
    if (appearing && tag) {
      tagSeen++
      void store(TAG_KEY, tagSeen).catch(() => {})
    }
    const lines = cue?.target.kind === 'lines' ? cue.target : null
    // These lines are painted already (the same highlight again, or another cue on the same range): hold
    // the paint, and the cursor waits there unseen instead of landing and sweeping once more.
    const held = form === 'highlight' && lines && anchors.isPainted(lines)
    if (held) anchors.paint(lines)
    if (cue && !startedAt.has(cue)) {
      startedAt.set(cue, performance.now())
      log({ ev: 'start', id: cue.id, source: cue.source, form, target: anchorKey(cue.target), text: cue.text })
    }
    if (cue && !held) sawCue(cue)
    renderer.show(form, held ? { ...shape, op: 0 } : shape, {
      text: words?.text,
      target: rect,
      glide: gliding(cue),
      aside: words?.aside,
      arrow: edge === 'top' ? 'up' : 'down',
      tag,
      busy,
      sweepTo: held ? undefined : rect.w + 4,
      handoff: form === 'highlight' && lines && !held ? () => anchors.paint(lines) : undefined
    })
    renderer.dim(cue?.dim ? anchors.rect(cue.dim) : null)
    captionFor(isBox(form) && words ? words.text : null, shape, cue?.target)
    const d = form === 'label' && cue && expanded === cue ? cue.detail : undefined
    renderer.detail(d ? { head: t('cursor.basisHead'), basis: d.basis, reason: d.reason, keys: t('cursor.detailKeys'), reveal: () => showLines(cue!.target) } : null, shape)
    shown = { cue, rect, form, at: { x: shape.x, y: shape.y }, label, text: words && `${words.text}|${words.aside ?? ''}` }
  }

  /** A box's caption beside it: beside the lines' text for code (clear of all code on screen, the offer
   *  and the cards), else above, below or beside the box; never over the box, the ask box or a row. */
  function captionFor(text: string | null, box: Rect, ref?: AnchorRef) {
    if (!text) return renderer.caption(null)
    const size = renderer.labelSize(text)
    const view = anchors.view()
    const beside = ref?.kind === 'lines' ? besideFor(ref) : undefined
    if (beside) {
      const p = placeBeside({ ...beside, avoid: [...beside.avoid, ...mustClear(box)] }, size.w, size.h, view)
      return renderer.caption(text, { ...p, w: size.w, h: size.h })
    }
    // An element: above or below it at either end, or beside it, clear of the code and cards around it.
    const avoid = [box, ...mustClear(box), ...keepClear().filter((r) => !overlaps(r, box))]
    const right = box.x + box.w - size.w
    const spots = [
      { x: box.x, y: box.y - size.h - 8 },
      { x: right, y: box.y - size.h - 8 },
      { x: box.x, y: box.y + box.h + 8 },
      { x: right, y: box.y + box.h + 8 },
      { x: box.x + box.w + 8, y: box.y },
      { x: box.x - size.w - 8, y: box.y }
    ]
    const p = placeClear(spots, size.w, size.h, view, avoid)
    // Nowhere clear: the box alone rather than words over the code.
    if (avoid.some((a) => overlaps({ ...p, w: size.w, h: size.h }, a))) return renderer.caption(null)
    renderer.caption(text, { ...p, w: size.w, h: size.h })
  }

  /** Boxes a label must never cover: the ask offer, the open ask box, and the finding rows but the one it points at. */
  function mustClear(target: Rect): Rect[] {
    const o = offerRect()
    const box = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map(toRect)
    return [...(o ? [o] : []), ...box('.ask-more'), ...box('.chip').filter((c) => !overlaps(c, target))]
  }
  /** The form's box; a label moves above or below what it would cover, or null when nothing is clear. */
  function place(form: Cue['form'], rect: Rect, label?: { w: number; h: number }, edge?: 'top' | 'bottom', ref?: AnchorRef) {
    if (form === 'label' && label && ref && talking()) return placeTalk(rect, label, ref)
    const beside = form === 'label' && ref?.kind === 'lines' ? besideFor(ref) : undefined
    const view = form === 'scroll-hint' || form === 'idle' ? anchors.view() : windowRect()
    const s = shapeFor(form, rect, view, { labelWidth: label?.w, labelHeight: label?.h || undefined, edge, beside })
    if (form !== 'label') return s
    const avoid = mustClear(rect)
    if (!avoid.some((a) => overlaps(s, a))) return s
    const spots = [{ x: s.x, y: rect.y - s.h - 8 }, { x: s.x, y: rect.y + rect.h + 8 }, ...avoid.flatMap((a) => [{ x: s.x, y: a.y - s.h - 6 }, { x: s.x, y: a.y + a.h + 6 }])]
    const p = placeClear(spots, s.w, s.h, anchors.view(), avoid)
    return avoid.some((a) => overlaps({ ...s, ...p }, a)) ? null : { ...s, ...p }
  }

  /** The drag and ask steps wait for the person, so their label always has a place: the nearest one under the code or the ask box
   *  that leaves these, the explanation card and the selection's button clear. */
  function placeTalk(rect: Rect, label: { w: number; h: number }, ref: AnchorRef) {
    const at = anchors.text(ref)?.text ?? rect
    const view = anchors.view()
    const avoid = [at, ...(cardBox ? [cardBox] : []), ...[...document.querySelectorAll('.gh-sel')].map((el) => toRect(el.getBoundingClientRect()))]
    const s = shapeFor('label', rect, view, { labelWidth: label.w, labelHeight: label.h || undefined })
    const x = at.x + at.w / 2
    const y = at.y + at.h + TALK_GAP
    const near = placeClear([{ x, y }], s.w, s.h, view, avoid)
    if (!avoid.some((a) => overlaps({ ...s, ...near }, a))) return { ...s, ...near }
    const spots = [{ x, y }]
    for (let i = view.x + 4; i < view.x + view.w; i += 16) for (let j = view.y + 4; j < view.y + view.h; j += 8) spots.push({ x: i, y: j })
    spots.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
    return { ...s, ...placeClear(spots, s.w, s.h, view, avoid) }
  }

  function hide() {
    renderer.hide()
    shown = null
  }

  /** Targets moved (scroll, resize, layout): the cursor stays on its target, without spring lag. */
  function follow() {
    if (questions.length || answer || highlighted.size) return draw()
    if (!shown || host.blocked() || !track()) draw() // under a dialog it goes, though its target is still there
  }

  /** Keeps the shown cue on its target; false when the target is gone. */
  function track(): boolean {
    if (!shown?.rect) return false
    const now = shown.cue ? resolve(shown.cue) : (() => {
      const r = home()
      return r ? { form: 'idle' as const, rect: r } : null
    })()
    if (!now) return false
    // A guide's words come with its frame; a cue's own may change in place (the director's words for the same cue).
    const own = shown.cue && fresh(shown.cue)
    const words = 'words' in now ? now.words : own ? wordsOf(shown.cue!, own) : undefined
    const text = words && `${words.text}|${words.aside ?? ''}`
    const edge = 'edge' in now ? now.edge : undefined
    if (followStep({ form: shown.form, rect: shown.rect, text: shown.text }, { form: now.form, rect: now.rect, text }) === 'present') {
      // A different shape or words (resized, a guide's distance, its arrival): place it again.
      present(shown.cue, now.form, now.rect, edge, words)
      return true
    }
    const at = place(now.form, now.rect, shown.label, edge, shown.cue?.target)
    // Moved onto the ask box with nowhere clear: placed again (as the pointer).
    if (!at) {
      present(shown.cue, now.form, now.rect, edge, words)
      return true
    }
    renderer.shift(at.x - shown.at.x, at.y - shown.at.y, now.rect)
    shown.at = { x: at.x, y: at.y }
    if (shown.cue?.dim) renderer.dim(anchors.rect(shown.cue.dim))
    shown.rect = now.rect
    return true
  }

  // ---- events ----
  function remember(e: CursorEvent) {
    if (e.kind === 'typing' || e.kind === 'fast-scroll' || e.kind === 'scroll-settled' || e.kind === 'evidence-onscreen') return
    recent.push(describeEvent(e))
    if (recent.length > 5) recent.shift()
  }

  function onEvent(e: CursorEvent) {
    if (e.kind === 'fast-scroll') fast = true
    else if (e.kind === 'scroll-settled') fast = false
    start?.event(e, startLevel())
    if (e.kind === 'select') {
      if (explained && selKey(explained.event.sel) !== selKey(e.sel)) explained = undefined
      if (handsFull() || level === 'off') return
      if (answer && selKey(answer.event.sel) === selKey(e.sel)) {
        return
      }
      const explain = !off.has('drag') && e.sel.where !== 'card' && e.sel.how !== 'click' && !!e.sel.text.trim()
      if (!explain) closeSelectionAnswer()
      e = onSelect(e, explain)
      if (explain) {
        clearTimeout(askTimer)
        showSelection(e)
        draw()
        return
      }
      remember(e)
      draw()
      clearTimeout(askTimer)
      // Diff selections can be answered at Minimal too.
      if (e.sel.where === 'code' || atLeast(level, 'normal')) askTimer = window.setTimeout(() => void ask(e), 0)
      return
    }
    if (answer && ['review-opened', 'finding-focused', 'decision', 'walk-step', 'walk-closed', 'fast-scroll'].includes(e.kind)) closeSelectionAnswer()
    if (e.kind === 'typing' && e.on) closeSelectionAnswer()
    remember(e)
    if (e.kind !== 'typing') log({ ev: 'event', kind: e.kind })
    switch (e.kind) {
      case 'typing':
        if (e.on) hideOffer()
        engine.setTyping(e.on)
        break
      case 'review-opened':
      case 'finding-focused':
        if (e.kind === 'finding-focused') leftGuide(e.id)
        hideOffer()
        engine.changeScreen()
        signals.resetDwell()
        break
      case 'decision':
        leftGuide()
        engine.user('decision')
        engine.changeScreen()
        signals.resetDwell()
        break
      case 'walk-step':
        walkGlide = !!e.swept && renderer.visible && !renderer.reduced
        // The walkthrough's editor is built after the render that refreshed the cursor: hook it now.
        anchors.refresh()
        signals.watch(host.codeViews())
        engine.cancel('walk')
        engine.changeScreen()
        break
      case 'walk-closed':
        walkGlide = false
        engine.cancel('walk')
        engine.changeScreen()
        break
      case 'fast-scroll':
        engine.cancel('rule', true)
        engine.cancel('director', true)
        break
    }
    // A remark while the person writes or scrolls fast would be in the way; the moment passes.
    if (holdBack() && (e.kind === 'hunk-dwell' || e.kind === 'rest')) {
      if (e.kind === 'hunk-dwell') debug(fast ? 'hunk-dwell-fast-scroll' : 'hunk-dwell-composing')
      return draw()
    }
    if (e.kind === 'scroll-settled' || e.kind === 'finding-focused') testGapOnLeave()
    if (e.kind === 'hunk-dwell' || e.kind === 'rest') {
      const h = studied(e)
      if (h && h.key === codeInView()?.key) lastStudied = h
    }
    // The prepared hunk summary takes the first finding hint's slot.
    if (e.kind === 'dwell' && e.seconds === DWELL_S[0] && atLeast(level, 'normal')) {
      const h = codeInView()
      if (h && summaryOf(h.key) && engine.budget().speak) return draw()
    }
    const ctx = ruleContext(e)
    const cues = rulesFor(e, ctx)
    if (e.kind === 'hunk-dwell' && !cues.length) debug(!atLeast(level, 'normal') ? `hunk-dwell-level-${level}` : 'hunk-dwell-no-prepared-summary')
    if (cues.length) engine.offer(cues, e.kind === 'walk-step' ? 'walk' : 'rule')
    draw()
    if (!ASK.has(e.kind)) return
    // The pointer resting on the code just selected is not a new moment: it must not supersede the selection's plan.
    if (e.kind === 'rest' && selected && /^(old:)?L\d/.test(e.target)) return
    // A burst (J J J) asks once, about where it ended.
    clearTimeout(askTimer)
    askTimer = window.setTimeout(() => void ask(e), COALESCE_MS)
  }

  function onUser(kind: UserKind) {
    if (answer && (kind === 'click' || (kind === 'key' && document.activeElement?.closest('.monaco-editor')))) clearSelection()
    if (kind !== 'scroll') log({ ev: 'user', kind })
    engine.user(kind)
    draw()
  }

  function ruleContext(e?: CursorEvent) {
    const f = host.current()
    const w = host.walk()
    const h = e?.kind === 'hunk-dwell' ? prHunk(e.path, e.hunk) : undefined
    return {
      level,
      ...(h ? { hunk: { key: h.key, target: h.target, summary: h.summary } } : {}),
      finding: f && { id: f.id, file: f.file, line: f.line, endLine: f.endLine, look: lookAt({ ...f, claim: claimOf(f)?.text ?? f.message }), ...(looseHunks(f.fix).length ? { looseFix: true } : {}) },
      walk: w && { path: w.stop.path, side: w.stop.ref === 'base' ? ('old' as const) : ('new' as const), line: w.stop.line, endLine: w.stop.endLine, note: w.stop.note, at: w.at, total: w.total }
    }
  }

  // ---- the director ----
  function screen(e: CursorEvent): ScreenState {
    const w = host.walk()
    const r = w?.source ?? host.review()
    const f = w?.finding ?? host.current()
    const h = studied(e)
    const hunk = h && { key: h.key, path: h.path, header: h.header, index: h.index, diff: h.diff, more: h.more }
    const p = r ? progress(r) : { decided: 0, total: 0, blockingLeft: 0 }
    const step = engine.current()?.source === 'tutorial' ? tutorialStep(engine.current()!.id) : 0
    const head = r ? headOf(r) : ''
    const revision = r && e.kind === 'select' ? citationRevision(r, (e.sel.side ?? (w?.stop.ref === 'base' ? 'old' : 'new')) === 'old' ? 'base' : 'head') : undefined
    return {
      ...(head ? { head } : {}),
      ...(revision ? { selectionRevision: revision } : {}),
      event: e,
      level,
      ...(f ? { finding: { id: f.id, title: f.title, severity: r ? levelOf(r, f.severity).label : f.severity, claim: claimOf(f)?.text ?? f.message, file: f.file, line: f.line, ...(f.endLine ? { endLine: f.endLine } : {}), state: findingState(f) } } : {}),
      visible: anchors.visible(),
      ...(hunk ? { hunk } : {}),
      ...(signals.rested ? { rested: signals.rested } : {}),
      recent: [...recent],
      progress: { decided: p.decided, total: p.total, blockingLeft: p.blockingLeft },
      ...(w ? { walk: { at: w.at, total: w.total, path: w.stop.path, side: w.stop.ref === 'base' ? ('old' as const) : ('new' as const), line: w.stop.line, ...(w.stop.endLine ? { endLine: w.stop.endLine } : {}), note: w.stop.note } } : {}),
      ...(step ? { tutorial: { step, total: tut.total } } : {}),
      anchors: anchors.present()
    }
  }

  /** Every plan is asked here: it ends with the director it is asked of (endDirector). */
  const plan = (screen: ScreenState, key: string, gen: number, prefetch = false) =>
    sent('director.plan', { screen, key, ...(prefetch ? { prefetch } : {}), ...toldPr(), turn: [frame, gen], cost: host.cost() }, { timeoutMs: prefetch ? 30_000 : 10_000, signal: sending.signal })

  async function ask(e: CursorEvent) {
    if (answer || (!director?.available && !isUsageLimit(director?.reason)) || level === 'off' || !wants(e) || !ASK.has(e.kind) || engine.has('tutorial') || engine.typing) return
    if (director?.prWarm && !prWorthAsking(e)) return
    const b = engine.budget()
    // A selection's meaning rides on its instant answer's slot (the engine still rate-limits a lone label).
    // A studied hunk's plan takes the warm-up summary's slot in place (the engine still spaces remarks by PR_GAP_MS).
    if (!b.speak && !b.move && e.kind !== 'evidence-offscreen' && e.kind !== 'select' && !(e.kind === 'hunk-dwell' && engine.current()?.hunk === prHunk(e.path, e.hunk)?.key)) return
    const s = screen(e)
    const key = screenKey(s)
    if (key === lastKey) return // the screen did not change: no call
    lastKey = key
    const version = engine.screen
    const gen = opening
    const askedAt = performance.now()
    const r = await plan(s, key, gen).catch((err: Error) => {
      // A worker reload drops calls in flight; the next event asks again, so that is not worth a warning.
      if (gen === opening && !/worker disconnected/.test(err.message)) console.warn('director.plan failed', err)
      return null
    })
    // For a director dropped since: neither its cues nor its failure is about the one there now.
    if (!r || gen !== opening) return
    // The worker closed it after 10 idle minutes: open it again (the next event asks).
    if (r.reason === 'director not open' && (director?.available || isUsageLimit(director?.reason))) {
      return void reopenDirector()
    }
    // The worker's reasons are coded; a `cli.` one means it will not answer again (src/director.ts `unavailable`).
    if (codeOf(r.reason)?.startsWith('cli.') && !isUsageLimit(r.reason) && director?.available) {
      director = { ...director, available: false, reason: r.reason }
      settings.draw()
    }
    // Asked again since (the person moved on): this plan is for a screen that is gone.
    const current = lastKey === key
    log({ ev: 'plan', event: e.kind, cues: r.cues.map((c) => `${c.form}:${anchorKey(c.target)}`), source: r.source, ms: r.ms, current })
    // For a selection only one label, after the instant answer (not instead of it).
    const h = studied(e)
    const matching = s.hunk ? r.cues.filter((c) => c.hunk === s.hunk!.key && c.target.kind === 'lines' && c.kind !== 'test-gap' && (c.kind !== 'risk' || h?.tagged)) : r.cues
    const cues = e.kind === 'select' ? matching.filter((c) => c.form === 'label').slice(0, 1).map((c) => ({ ...c, priority: PRIORITY.answer })) : matching
    const feature = featureOf(e)
    const hunkHere = !s.hunk || (e.kind === 'hunk-dwell' ? s.hunk.key === codeInView()?.key : s.hunk.key === h?.key)
    if (cues.length && current && hunkHere && !holdBack()) {
      engine.offer(feature ? cues.map((c) => ({ ...c, feature })) : cues, 'director', version, askedAt, e.kind === 'select')
      draw()
    } else if (s.hunk) debug(!current || !hunkHere ? 'remark-hunk-changed' : holdBack() ? 'remark-blocked' : 'remark-no-director-cue')
    if (e.kind === 'finding-focused' && !director?.prWarm) {
      // The likely next state is hesitation on this card: ask for it now, answer from cache later.
      const next: ScreenState = { ...s, event: { kind: 'dwell', seconds: 8 }, recent: [...s.recent.slice(-4), describeEvent({ kind: 'dwell', seconds: 8 })] }
      window.setTimeout(() => {
        // `gen`: never a director opened since, also for the same card and screen.
        if (answer || gen !== opening || lastKey !== key || !director?.available || atOff() || !wants(next.event)) return
        void plan(next, screenKey(next), gen, true).catch(() => null)
      }, PREFETCH_AFTER_MS)
    }
  }

  /** The browsing prompt answers: a hunk studied for the first
   *  threshold (normal+), the pointer resting on code in a hunk the scan tagged (normal+), a selection. */
  function prWorthAsking(e: CursorEvent): boolean {
    if (holdBack()) return false
    if (e.kind === 'hunk-dwell') return atLeast(level, 'normal') && e.seconds === DWELL_S[0]
    if (e.kind === 'rest') return atLeast(level, 'normal') && !!studied(e)?.tagged
    return e.kind === 'select' && (e.sel.where === 'code' ? !!studied(e) || (!!host.walk() && atLeast(level, 'normal')) : atLeast(level, 'normal'))
  }

  function testGapOnLeave() {
    const left = lastStudied
    if (!left || host.walk() || left.key === codeInView()?.key) return
    lastStudied = undefined
    if (level !== 'active') return debug(`test-gap-level-${level}`)
    if (holdBack()) return debug('test-gap-blocked')
    const r = host.review()
    if (!r) return
    const gap = digestOf(r.files).gaps.find((g) => g.path === left.path && g.index === left.index)
    const h = prHunk(left.path, left.index)
    if (!gap || !h || h.key !== left.key) return debug('test-gap-no-matching-change')
    const changed = r.files.find((f) => f.path === h.path)?.hunks?.[h.index]?.lines.slice(0, HUNK_LINES).filter((l) => l.type !== 'ctx' && l.text.length <= BASIS_MAX && inHunk(l.text, h.diff)) ?? []
    const line = changed.find((l) => l.text.includes(gap.symbol)) ?? changed[0]
    const target = line && firstChange(h.path, { lines: [line] })
    if (!line || !target) return debug('test-gap-no-quoted-basis')
    const text = t('cursor.testGap', { symbol: gap.symbol })
    engine.offer([{ id: `test-gap:${h.key}`, form: 'label', target, text, hint: text, durationMs: 4000, priority: PRIORITY.offscreen + 1, feature: 'summary', kind: 'test-gap', hunk: h.key, detail: { basis: line.text.trim(), reason: t('cursor.testGapReason') } }], 'rule')
  }

  /** A hunk centred and still for a moment: its 8 s dwell plan is asked now (it takes a few seconds
   *  cold), so the remark at 8 s comes from the cache. */
  function prefetchHunk(h: HunkInView): boolean {
    const e: CursorEvent = { kind: 'hunk-dwell', path: h.path, hunk: h.index, seconds: DWELL_S[0] }
    if (answer || !director?.available || !wants(e) || !prWorthAsking(e)) return false
    const s = screen(e)
    void plan(s, screenKey(s), opening, true).catch(() => null)
    return true
  }

  /** Bumped whenever the director is dropped or opened: an older open's answer is for a brief that is gone. (The worker keeps a
   *  PR warm-up's result for that head, so it is not lost.) */
  let opening = 0
  const frame = newId()
  let opened = false // the review is on screen
  const atOff = () => level === 'off' // read after a wait: the person may have turned it off
  /** The code the director was told about (codeKey), and what is on screen now (made once for these files and head). */
  let told: string | undefined
  /** The changed keys the page, the guide and the director name now. */
  let keys = changedKeys()
  let code: { files: ReviewFile[]; head: string; key: string } | undefined
  /** The PR this director's plans were sent with. */
  let prUrl: string | undefined
  const toldPr = () => {
    const pr = host.loadedPr()
    prUrl ??= pr?.url
    return pr ? { pr: { url: pr.url, title: pr.title, ...(pr.body ? { body: pr.body } : {}) } } : {}
  }
  const codeOfReview = (r: Review) => {
    const head = headOf(r)
    return (code?.files === r.files && code.head === head ? code : (code = { files: r.files, head, key: codeKey(r, head) })).key
  }
  const codeNow = () => ((r) => (r ? codeOfReview(r) : told))(host.review())
  let sending = new AbortController()
  /** The one end of a director: the code changed or the cursor is off. What an open or a plan still sends (pieces, rate limits)
   *  stops here, and the worker refuses what left before the close and comes after it, by `turn`. */
  function endDirector() {
    const turn: [string, number] = [frame, ++opening]
    sending.abort()
    sending = new AbortController()
    director = null
    summaries = new Map()
    lastKey = ''
    prUrl = undefined
    clearTimeout(askTimer) // asked about the code before
    // Ended here and not by the next open: with the cursor off there is none. Late, after that open, it closes nothing.
    void paced(() => tab('director.close', { turn })).catch(() => null)
  }
  const usesDirector = () => level !== 'off' && AI_FEATURES.some((f) => !off.has(f))
  /** What was off when the director opened: its warm-up left that out. */
  let toldOff: Feature[] = []
  function reopenDirector() {
    endDirector()
    told = codeNow()
    void openDirector()
  }
  let behaviorAttempt: { identity: string; controller: AbortController; retry?: ReturnType<typeof setTimeout> } | undefined
  let behaviorSnapshot: { files: ReviewFile[]; url: string; head: string; identity: string; input: ReturnType<typeof prChecksOf> } | undefined
  let behaviorEnabled = false
  let behaviorVersion = 0
  function stopBehavior() {
    clearTimeout(behaviorAttempt?.retry)
    behaviorAttempt?.controller.abort()
    behaviorAttempt = undefined
  }
  async function updateBehaviorSetting() {
    const version = ++behaviorVersion
    // Stop queued retries before the settings read can finish.
    behaviorEnabled = false
    stopBehavior()
    const enabled = await orca.settings.get(BEHAVIOR_SETTING).catch(() => false) === true
    if (version !== behaviorVersion) return
    behaviorEnabled = enabled
    if (enabled) changedBehavior()
    else host.hideChangedBehavior()
  }
  function changedBehavior() {
    const r = host.review()
    let snapshot: typeof behaviorSnapshot
    if (r && opened && behaviorEnabled && r.github?.headSha) {
      const { files } = r
      const { url, headSha: head } = r.github
      if (behaviorSnapshot?.files !== files || behaviorSnapshot.url !== url || behaviorSnapshot.head !== head) {
        const input = prChecksOf(files)
        behaviorSnapshot = { files, url, head, identity: behaviorIdentity(url, head, input.hunks), input }
      }
      snapshot = behaviorSnapshot
    }
    const identity = snapshot?.input.hunks.length ? snapshot.identity : undefined
    if (identity === behaviorAttempt?.identity) return
    stopBehavior()
    if (!r || !snapshot || !identity || !host.behaviorDiffReady()) return host.hideChangedBehavior()
    const { url, head, input: { hunks, omitted } } = snapshot
    const controller = new AbortController()
    const attempt: NonNullable<typeof behaviorAttempt> = behaviorAttempt = { identity, controller }
    host.hideChangedBehavior()
    const { signal } = controller
    requestAnimationFrame(() => requestAnimationFrame(async () => {
      if (signal.aborted) return
      const cached = await behaviorCacheKey(identity).then((key) => orca.storage.get(key)).catch(() => null)
      if (signal.aborted) return
      const answer = Array.isArray(cached) ? { checks: cached } :
        await sent('explain.changedBehavior', { url, head, title: r.title, locale: locale(), hunks, omitted, cost: host.cost() }, { timeoutMs: 75_000, signal }).catch(() => null)
      if (signal.aborted) return
      if (Array.isArray(answer?.checks)) host.changedBehavior(r, validateChecks(answer, hunks))
      else if (answer && 'reason' in answer && isUsageLimit(answer.reason)) {
        host.changedBehavior(r, [], answer.reason)
        attempt.retry = setTimeout(() => {
          stopBehavior()
          changedBehavior()
        }, answer.retryIn)
      }
    }))
  }

  function setDirector(next: DirectorStatus, r: Review) {
    director = next
    start?.ready(startLevel())
    summaries = new Map(
      r.files.flatMap((f) => (f.hunks ?? []).flatMap((h, i) => ((text) => (text ? [[hunkKey(headOf(r), f.path, h), text] as const] : []))(next.prWarm?.summaries[`${f.path}#${i}`])))
    )
    if (answer?.phase === 'queued') void explainSelection(answer)
  }
  async function openDirector() {
    const r = host.review()
    // Off (or its setting not read yet), or nothing on that calls the model: no paid call. setLevel and setOff open it once there is.
    if (!r || director || !opened || tutorial === undefined || !usesDirector()) return
    // Taken with the review, before any wait: what is paid for it is booked on it, and endDirector() ends it.
    const gen = ++opening
    const cost = host.cost()
    const { signal } = sending
    told = codeOfReview(r)
    toldOff = []
    director = { available: false, model: '', effort: '', reason: coded('cursor.preparing') }
    let facts: PrFacts | undefined
    if (r.github) {
      // The description and Viewed boxes come with GitHub's load (at once from its cache on a revisit).
      const github = r.github
      facts = host.pr(github)
      for (const t0 = performance.now(); !facts && gen === opening && performance.now() - t0 < PR_FACTS_WAIT_MS; facts = host.pr(github)) {
        await new Promise((ok) => setTimeout(ok, 200))
      }
      if (gen !== opening) return
    }
    toldOff = AI_FEATURES.filter((f) => off.has(f)) // after the wait: turned off meanwhile, it is not paid for
    const brief = {
      title: r.title,
      code: codeOfReview(r),
      locale: locale(),
      ...(changedKeys() ? { keys: changedKeys() } : {}),
      ...(r.createdBy?.agent ? { agent: r.createdBy.agent } : {}),
      ...(toldOff.length ? { off: toldOff } : {}),
      findings: r.findings.map((f) => ({ id: f.id, severity: levelOf(r, f.severity).label, title: f.title, claim: claimOf(f)?.text ?? f.message, file: f.file, line: f.line, ...(f.endLine ? { endLine: f.endLine } : {}) })),
      pr: prBriefOf(r.github, r.files, facts ?? { viewed: () => false, threads: () => 0 }, digestOf(r.files).text)
    }
    const open = (timeoutMs: number) =>
      sent('director.open', { brief, turn: [frame, gen], cost }, { timeoutMs, signal }).catch((e: Error) => ({ available: false, model: '', effort: '', reason: e.message }) as DirectorStatus)
    const got = await open(60_000)
    if (gen !== opening) return
    setDirector(got, r)
    if (!got.available) console.warn(`cursor: director unavailable (${got.reason}); rules only`)
    settings.draw()
    // The hunk already in view had its moment to prefetch before the director was there.
    signals.prefetch()
    // The cursor works now with the static start order; the model's order and summaries follow.
    if (!got.warming) return
    const warm = await open(PR_WARM_WAIT_MS)
    if (gen === opening && warm.available === got.available) setDirector(warm, r)
  }

  // ---- tutorial ----
  /** The guide is at its drag or ask step. */
  const talking = () => tut.talk.some((c) => c.id === engine.current()?.id)
  /** Changed code to show a drag on: two short lines on screen, else one, else the review's first. */
  function codeToDrag(): LineTarget | undefined {
    const lines = (host.review()?.files ?? []).flatMap((f) => {
      const old = fileStatus(f) === 'deleted'
      return (f.hunks ?? []).flatMap((x) => x.lines).flatMap((l) => {
        const line = old ? l.oldNo : l.type === 'add' ? l.newNo : undefined
        return line && l.text.trim() ? [{ path: f.path, side: old ? ('old' as const) : ('new' as const), line, short: l.text.length <= 60 }] : []
      })
    })
    const seen = anchors.visible()
    const here = lines.filter((l) => seen.some((v) => v.path === l.path && v.side === l.side && l.line > v.from && l.line < v.to))
    const two = here.find((l, i) => l.short && here[i + 1]?.short && here[i + 1]!.path === l.path && here[i + 1]!.line === l.line + 1)
    const at = two ?? here.find((l) => l.short) ?? here[0] ?? lines[0]
    return at && { kind: 'lines', path: at.path, side: at.side, line: at.line, endLine: at.line + (two ? 1 : 0) }
  }
  /** Shows a drag over changed code: the cursor moves along it, or (reduced motion, or shown before) it is marked at once. */
  function showDrag(cue: Planned) {
    const at = codeToDrag() ?? cue.target
    const moves = cue.id === tut.talk[0]!.id
    if (moves && (!anchors.rect(at) || anchors.offscreen(at))) host.reveal(at)
    const mine = (drag = { at, tip: null as Rect | null })
    const t0 = performance.now()
    const step = () => {
      if (drag !== mine) return
      const ms = performance.now() - t0
      const k = moves && !renderer.reduced ? Math.max(0, Math.min(1, (ms - 350) / 1000)) : 1
      mine.tip = anchors.drag(at, k)
      draw()
      if (k < 1 || (!mine.tip && ms < 5000)) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  /** The drag and ask steps' label follows what is on screen: the person's selection, its card, the ask box. True: it moved on. */
  function followTalk(cue: Planned | null): boolean {
    const [show, dragIt, ask, example] = tut.talk
    if (!cue || !show || !dragIt || !talking()) {
      if (drag) anchors.drag()
      drag = undefined
      return false
    }
    // A walkthrough has its own code and cues, and with the guidance or its explanations off a selection gets no card.
    if (host.walking() || level === 'off' || off.has('drag')) {
      engine.pass()
      return true
    }
    const open = host.asking()
    const sel = answer?.event.sel
    const picked = sel?.where === 'code' && sel.how !== 'click' && sel.path && sel.side && sel.line ? sel : undefined
    // One without code (a finding's own, open before the drag) is not the guide's.
    const box = open?.code || cue.id === ask?.id || cue.id === example?.id ? open : undefined
    // Sent or closed: the ask step is done. Without an agent the drag is the last of the two.
    if (cue.id === example?.id ? !box : (box || picked) && (cue.id === show.id || !ask)) {
      engine.pass()
      return true
    }
    if (cue.id === ask?.id && !box && !picked) {
      // The press that opens the box drops the selection first: only what is still dropped after it, however long it is held, goes back to the drag.
      const after = () => setTimeout(() => {
        if (engine.current() !== cue || cue.id !== ask.id || answer) return
        if (!host.asking()) Object.assign(cue, { id: dragIt.id, text: dragIt.text })
        draw()
      })
      if (pressing) addEventListener('pointerup', after, { once: true, capture: true })
      else after()
      return false
    }
    const next = box ? example! : picked ? ask! : cue.id === show.id ? show : dragIt
    if (next === show || next === dragIt) drag ?? showDrag(cue)
    else if (drag) (anchors.drag(), (drag = undefined))
    cue.target = box ? { kind: 'element', id: 'ask.box' } : picked ? { kind: 'lines', path: picked.path!, side: picked.side!, line: picked.line!, endLine: picked.endLine ?? picked.line! } : drag!.at
    const text = box && !box.example ? t('tut.own', { step: `${tutorialStep(next.id)}/${tut.total}` }) : next.text!
    if (cue.id === next.id && cue.text === text) return false
    if (cue.id === next.id) guideSaid.add(text) // the person's own question took the example's place: the step was spoken
    Object.assign(cue, { id: next.id, text })
    return true
  }
  function startTutorial(manual: boolean) {
    if (level === 'off' && !manual) return
    const r = host.review()
    if (!r) return
    if (settings.isOpen()) settings.open(false) // it would cover the guide
    host.hideGuideForTutorial()
    const f = host.current()
    // A pull-request review may have no findings: its guide shows the GitHub controls instead.
    const plus = r.github ? r.files.flatMap((x) => (x.hunks ?? []).flatMap((hk) => hk.lines.filter((l) => l.type === 'add' && l.newNo).map((l) => ({ file: x.path, line: l.newNo! }))))[0] : undefined
    // The drag and ask steps need a selection to get its card (not with the cursor or that off) and the review's own code (not a walkthrough's).
    const code = level !== 'off' && !off.has('drag') && !host.walking() && (host.canAsk() || director?.available) ? codeToDrag() : undefined
    const cues = tutorialCues({
      ask: host.canAsk(),
      ...(code ? { code } : {}),
      todo: progress(r).total - progress(r).decided,
      ...(f ? { finding: { file: f.file, line: f.line, endLine: f.endLine } } : {}),
      ...(r.github ? { pr: plus ? { line: plus } : {} } : {})
    })
    const talk = cues.filter((c) => code && c.target === code)
    tut = { total: tutorialStep(cues.at(-1)!.id), last: cues.at(-1)!.id, manual, talk }
    engine.cancel('tutorial')
    guideSaid.clear()
    engine.offer(cues.filter((c) => !talk.slice(2).includes(c)), 'tutorial') // the drag's label turns into these (followTalk)
    draw()
    // Started with H: seen, however it ends. Asked of the storage, as `tutorial` does not tell a refused or empty first read from a stored word.
    if (manual) void orca.storage.get(TUTORIAL_KEY).catch(() => tutorial).then((seen) => typeof seen !== 'string' && saveTutorial('skipped'))
  }

  /** Starts by itself at most once. Saved before it plays: Orca can remove this tab at any moment. Read again first: an empty
   *  answer can also mean that Orca could not open its storage, or that another tab played it since. Not saved: not played.
   *  shortcut: two tabs that open for the first time within milliseconds can both play it. */
  async function startTutorialOnce() {
    try {
      const seen = await orca.storage.get(TUTORIAL_KEY)
      if (typeof seen === 'string') return void (tutorial = seen)
      await store(TUTORIAL_KEY, 'skipped') // until the last step: leaving in the middle is skipping
    } catch (e) {
      return console.warn('tutorial not started: its state was not saved', e)
    }
    if (tutorial !== null || engine.has('tutorial')) return // started by hand meanwhile
    tutorial = 'skipped'
    startTutorial(false)
  }

  function onEnded(cue: Planned, reason: string) {
    if (cue.source !== 'tutorial') return
    if (cue.id === tut.last && (reason === 'done' || reason === 'until')) saveTutorial('done')
  }
  function saveTutorial(v: string) {
    tutorial = v
    void store(TUTORIAL_KEY, v).catch((e: unknown) => console.warn('tutorial state not saved', e))
  }

  // ---- colour (the cursorColor setting; `accent` follows the theme's primary colour) ----
  let color: CursorColor = 'purple'
  function applyColor() {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--orca-primary')
    for (const [k, v] of Object.entries(paletteVars(paletteOf(color, accent)))) document.documentElement.style.setProperty(k, v)
  }
  function setColor(next: CursorColor, save = true) {
    color = next
    applyColor()
    if (save) void orca.settings.set(COLOR_KEY, next).catch((e: unknown) => console.warn('cursor colour not saved', e))
    settings.draw()
  }
  // The theme's variables are rebuilt on a theme change: the accent follows a frame later.
  orca.on('theme', () => color === 'accent' && requestAnimationFrame(applyColor))

  // ---- quietness and the header's view settings menu ----
  function setLevel(next: Level, save = true) {
    level = next
    if (next === 'off') {
      if (!tut.manual) engine.cancel('tutorial')
      clearSelection(false)
      start?.suppress()
    }
    engine.setLevel(next)
    lastKey = ''
    if (next === 'off' && director) endDirector()
    void openDirector()
    if (save) {
      savedLevel = next
      void orca.settings.set(LEVEL_KEY, next).catch((e: unknown) => console.warn('cursor level not saved', e))
    }
    settings.draw()
    host.orderModeChanged?.()
    host.settingsChanged()
    draw()
  }

  // ---- what the person turned off ----
  /** For the start card. */
  const startLevel = (): Level => (off.has('next') ? 'off' : level)
  function setOff(next: ReadonlySet<Feature>) {
    if (next.size === off.size && [...next].every((f) => off.has(f))) return
    const was = off
    const gone = (f: Feature) => next.has(f) && !was.has(f)
    off = next
    engine.setOff(off)
    lastKey = '' // what is on again may be asked about the screen as it is
    if (gone('drag')) closeSelectionAnswer(false)
    if (gone('names')) paintUses([])
    if (gone('next')) start?.suppress()
    if (gone('answers') && questions[0] && !showsQuestion() && !questionFlight) resetQuestion()
    if (director && !usesDirector()) endDirector()
    else if (director && toldOff.some((f) => f !== 'drag' && !off.has(f))) reopenDirector() // its warm-up left that out
    else void openDirector()
    host.settingsChanged()
    draw()
  }
  let saving = 0
  let unsaved = false
  function setFeature(f: Feature, on: boolean) {
    unsaved = false
    setOff(new Set(FEATURES.filter((x) => (x === f ? !on : off.has(x)))))
    saving++
    // Read again after the last: one that was not saved goes back to what it is.
    void orca.settings.set(featureSetting(f), on).catch((e: unknown) => {
      console.warn('cursor switch not saved', e)
      unsaved = true
      host.settingsChanged()
    }).finally(() => --saving || void readOff())
  }
  /** Orca can refuse the read (its message limit): asked again until it answers. Off is only what says so. */
  async function readOff() {
    const settings = await orca.settings.get().catch((e: { retryAfterMs?: number }) => void window.setTimeout(readOff, e.retryAfterMs ?? 1000))
    if (settings && !saving) setOff(new Set(FEATURES.filter((f) => (settings as Record<string, unknown>)[featureSetting(f)] === false)))
    return !!settings
  }

  const settings = viewSettings({
    host, level: () => level, setLevel, color: () => color, setColor, guide: () => startTutorial(true),
    details: () => { unsaved = false; host.openSettings({ level: () => level, off: () => off, set: setFeature, unsaved: () => unsaved, sendUse }) },
    off: () => (director && !director.available && codeOf(director.reason) !== 'cursor.preparing' ? (director.reason ? textOf(director.reason) : t('cursor.noCli')) : undefined)
  })
  /** With the menu closed nothing else shows what a key changed. */
  const say = (text: string) => settings.isOpen() || host.flash(text)

  // Enter while a guide leads: go there. On the window, in capture, so it wins over the list's Enter.
  addEventListener(
    'keydown',
    (e) => {
      if (!isJumpKey(e) || inPopup(e)) return
      const t = e.target as HTMLElement
      if (t.closest?.('textarea, input, button, a, summary, [contenteditable]') && !t.classList.contains('inputarea')) return
      if (!jump()) return
      e.preventDefault()
      e.stopPropagation()
    },
    true
  )

  // On a PR remark, Tab opens its detail and Esc dismisses it ("not now"; the third time in a row:
  // quiet for this review, not saved, said once). On the window, before the signals see the key (any
  // key ends the cue) and the review keys (Esc means something else there).
  addEventListener(
    'keydown',
    (e) => {
      if ((e.key !== 'Tab' && e.key !== 'Escape') || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || inPopup(e)) return
      const el = e.target as HTMLElement
      // Only from the page or the (read-only) code: Tab on a control moves focus as usual.
      if (el !== document.body && !el.closest?.('.monaco-editor, .ac-det')) return
      const c = engine.current()
      if (!c?.kind || (c.phase && c.kind !== 'test-gap')) return
      if (e.key === 'Tab') {
        // Again: on to its quote, then on from where the keyboard was.
        if (c === expanded ? !renderer.focusBasis() : !engine.expand()) return
        did(c, 'followed')
        expanded = c
        if (shown?.cue === c && shown.rect) present(c, shown.form, shown.rect)
      } else if (!e.repeat) {
        did(c, 'closed')
        // Once a press: each dismissal counts toward going quiet.
        if (engine.dismiss() === 'quiet') {
          setLevel('quiet', false)
          host.flash(t('cursor.quieter'))
        }
        renderer.leaveBasis()
        draw()
      }
      e.preventDefault()
      e.stopPropagation()
    },
    true
  )

  function runKey(action: Action, repeat: boolean) {
    if (host.blocked() || !['marks', 'guide', 'guideLevel'].includes(action)) return false
    if (repeat) return true
    if (action === 'guide') startTutorial(true)
    else if (action === 'marks') {
      host.setMarks(MARKS[(MARKS.indexOf(host.view().marks) + 1) % MARKS.length])
      say(t('selectionMarks.label', { mode: t(`selectionMarks.${host.view().marks}`) }))
    } else {
      setLevel(LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length])
      say(t('level.button', { level: levelLabel(level) }))
    }
    return true
  }
  // The guide, its level and the marks, and Esc: skip the tutorial. Only when the review keys did not take the key:
  // with the menu open they leave the layout and focus view too.
  document.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement
    if (el.matches?.('textarea, input') && !el.classList.contains('inputarea')) return
    // The letters that find an entry in a list, as in bindKeys (editor/cards.ts).
    if (e.key !== 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && el.matches?.('select')) return
    if (e.key === 'Escape') {
      if (e.repeat) return
      clearSelection()
      if (settings.isOpen()) settings.open(false)
      else if (talking() && host.asking()) host.closeAsk()
      else if (engine.has('tutorial')) {
        engine.cancel('tutorial')
        draw()
      } else if (engine.current()?.phase && !e.defaultPrevented) {
        if (engine.current()!.phase === 'hint') did(engine.current()!, 'closed')
        engine.cancelActive()
        draw()
      }
      return
    }
    const action = actionOf(e)
    if (e.defaultPrevented || !action || host.blocked() || (!settings.isOpen() && inPopup(e))) return
    if (settings.isOpen() && action === 'layout') e.repeat || host.toggleLayout()
    else if (settings.isOpen() && action === 'focusView') e.repeat || host.toggleFocus()
    else if (!runKey(action, e.repeat)) return
    e.preventDefault()
  })

  // ---- start ----
  void updateBehaviorSetting()
  void (async () => {
    let refused = false
    const [lv, tut, tags, col] = await Promise.all([
      orca.settings.get(LEVEL_KEY).catch(() => void (refused = true)),
      orca.storage.get(TUTORIAL_KEY).catch(() => void (refused = true)),
      orca.storage.get(TAG_KEY).catch(() => null),
      orca.settings.get(COLOR_KEY).catch(() => undefined),
      readOff().then((read) => void (refused ||= !read))
    ])
    setColor(asColor(col), false)
    tagSeen = typeof tags === 'number' ? tags : 0
    // A refused read (Orca's call limit, say) is not "never seen", nor is the cursor known to be on: nothing starts by itself.
    tutorial = refused ? 'done' : typeof tut === 'string' ? tut : null
    savedLevel = asLevel(lv) ?? DEFAULT_LEVEL
    setLevel(savedLevel, false)
  })()
  orca.settings.onDidChange(({ key }) => {
    if (key === BEHAVIOR_SETTING) void updateBehaviorSetting()
    if (!saving && FEATURES.some((f) => featureSetting(f) === key)) void readOff()
    if (key === COLOR_KEY) void orca.settings.get(COLOR_KEY).then((v) => asColor(v) !== color && setColor(asColor(v), false))
    if (key !== LEVEL_KEY) return
    void orca.settings.get(LEVEL_KEY).then((v) => {
      const next = asLevel(v) ?? DEFAULT_LEVEL
      savedLevel = next
      if (next !== level) setLevel(next, false)
    })
  })

  /** Start the browsing clock, static scan and start card together. */
  function enterReview() {
    const r = host.review()
    if (!r) return
    signals.open(!r.github || !!r.findings.length)
    digestOf(r.files)
    start = mountStartCard({
      review: () => host.review(),
      order: () => director?.prWarm?.start,
      reveal: (ref) => host.reveal(ref),
      point: (ref) => {
        if (!anchors.rect(ref) || anchors.offscreen(ref)) return debug('start-card-finding-offscreen')
        engine.offer([{ id: 'start-finding', form: 'pointer', target: ref, durationMs: 3500, priority: PRIORITY.offscreen + 1, feature: 'next' }], 'rule')
        draw()
      },
      // A modal or another key mode: the card's 1-3 and Esc step back.
      blocked: () => host.blocked() || host.composing() || engine.typing || !!host.walk(),
      guideVisible: host.guideVisible,
      fast: () => fast,
      debug,
      view: () => anchors.view(),
      saw: (card) => saw(card, 'next.start'),
      did
    })
  }
  // Best effort, as the view's place (editor/main.ts).
  addEventListener('pagehide', () => used.length && void sendUse())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && used.length && void sendUse())
  addEventListener('pagehide', () => {
    stopBehavior()
    start?.dispose()
  })

  return {
    orderMode: () => tutorial === undefined ? 'loading' : level === 'off' ? 'off' : 'enabled',
    tutorialPending: () => tutorial == null || engine.has('tutorial'),
    guideBlocked: () => !card.hidden || !bubble.hidden || !!start?.visible() || renderer.cueVisible,
    signal(e) {
      if (e.kind === 'review-opened') {
        if (opened) return
        opened = true
        enterReview()
        changedBehavior()
        told = codeNow()
        void openDirector()
        // First open: the tutorial, once the page has settled. Skipped before: one pointer to the settings menu.
        window.setTimeout(function first() {
          if (tutorial === undefined) return void window.setTimeout(first, 100)
          if (engine.has('tutorial')) return
          if (tutorial === null && level !== 'off') void startTutorialOnce()
          else if (tutorial === 'skipped' && level !== 'off') {
            engine.offer([{ id: 'rule:level', form: 'label', target: { kind: 'element', id: 'header.settings' }, dim: { kind: 'element', id: 'header.settings' }, text: t('cue.levelGuide'), durationMs: 6000, priority: 40 }], 'rule')
            saveTutorial('told')
            draw()
          }
        }, 700)
      }
      onEvent(e)
    },
    reopenExplanation(entry, fallback) {
      if (entry.question) {
        return queueQuestion({ id: entry.id, target: selectionTarget(entry), range: entry }, true)
      }
      if (handsFull()) return
      signals.dismissSelection()
      clearSelection()
      dropCode()
      const { path, side, line, endLine, col, endCol, code } = entry
      selected = { where: 'code', how: 'click', text: code.slice(0, 4000), path, side, line, endLine, col, endCol }
      showSelection({ kind: 'select', sel: selected }, entry, fallback)
    },
    controls: () => {
      settings.draw()
      if (settings.isOpen()) requestAnimationFrame(settings.place)
      return settings.el
    },
    key: runKey,
    keysChanged() {
      settings.draw()
      if (keys === changedKeys()) return // only what View settings says of one
      keys = changedKeys()
      if (!offer.hidden) showOffer()
      drawButtons?.()
      if (engine.has('tutorial')) startTutorial(tut.manual)
      else engine.cancelActive()
      draw()
      if (director) reopenDirector()
    },
    user: onUser,
    example: () => (tut.talk[2] && engine.current()?.id === tut.talk[2].id ? t('tut.question') : undefined),
    dropSelection: () => (signals.drop(), clearSelection()),
    askedSelection,
    selectionQuote: () => {
      const q = quote()
      if (q) hideOffer()
      return q
    },
    thinking(on, what) {
      if (on) {
        // A label is never said twice in a session (engine): each ask gets its own words.
        const text = t('cursor.explaining', { what: what ?? 'none', n: ++asks })
        engine.cancel('walk')
        engine.offer([{ id: THINKING, form: 'label', target: { kind: 'element', id: host.walking() ? 'walk.note' : 'card.steps' }, text, durationMs: 12_000, until: 'time', priority: PRIORITY.walk, feature: 'answers' }], 'walk')
      } else if (engine.current()?.id === THINKING) engine.cancel('walk')
      draw()
    },
    question(finding, id, target, reveal) {
      queueQuestion({ finding, id, target }, reveal)
    },
    selectionQuestion(id, range) {
      queueQuestion({ id, target: selectionTarget(range), range })
    },
    forgetQuestion(id) {
      const index = questions.findIndex((q) => q.id === id)
      if (index < 0 || (index === 0 && response)) return
      questions.splice(index, 1)
      if (index === 0) resetQuestion()
      draw()
    },
    viewed: () => start?.viewed(),
    bound: () => void (director && !director.available && codeOf(director.reason) !== 'cursor.preparing' && reopenDirector()),
    left: () => {
      stopBehavior()
      questionFlight?.cancel()
      questionFlight = undefined
      if (questions.length) resetQuestion()
      questions.length = 0
      highlighted.clear()
      start?.dispose()
      start = null
      clearSelection(false)
      signals.close()
      lastStudied = undefined
      fast = false
      engine.cancel('tutorial')
      engine.resetReview()
      opened = false
      told = undefined // the next draw opens one, also for a review without a head
      if (director) endDirector()
      if (level !== savedLevel) setLevel(savedLevel, false)
    },
    refresh() {
      changedBehavior()
      // Another head (or another diff of it): what was said and asked about the one before is not about this code.
      const source = answer && selectionReview()
      if (answer && answer.head !== (source ? headOf(source) : '')) closeSelectionAnswer(false)
      if (answer && handsFull()) closeSelectionAnswer()
      // Another PR: the director was told the description of the one before. None loaded (signed out, a picked one on its way) is no other PR.
      if (opened && (told !== codeNow() || (prUrl && prUrl !== (host.loadedPr()?.url ?? prUrl)))) {
        closeSelectionAnswer(false)
        lastStudied = undefined
        engine.changeScreen()
        start?.renew()
        reopenDirector()
      }
      anchors.refresh()
      start?.check()
      signals.watch(host.codeViews())
      follow()
      signals.check()
    }
  }
}

// ---- the start card ----
// While browsing it suggests evidence in a review with findings, or up to three files in a diff.
type StartCardHost = {
  review(): Review | undefined
  /** The start order from the browsing warm-up (`DirectorStatus.prWarm.start`); undefined while it has none. */
  order(): readonly StartRow[] | undefined
  reveal(ref: AnchorRef): void
  point(ref: AnchorRef): void
  /** A modal (the finish summary) or another key mode (ask, comment) is up: the card steps back for good. */
  blocked(): boolean
  guideVisible(): boolean
  fast(): boolean
  debug(reason: string): void
  /** The code view's box: the card sits at its top-right. */
  view(): Rect
  /** For the usage record. */
  saw(card: object): void
  did(card: object, outcome: Outcome): void
}
type StartCardApi = {
  /** Every cursor event, with the current level. */
  event(e: CursorEvent, level: Level): void
  /** A file was marked viewed. */
  viewed(): void
  /** The start order came: the card shows if its moment passed without one. */
  ready(level: Level): void
  suppress(): void
  check(): void
  visible(): boolean
  /** The review shows other code: the rows were about the one before. A card on screen goes, and is back with the new order. */
  renew(): void
  /** Removes the card and its listeners (the review closed). */
  dispose(): void
}

const MARGIN = 12
/** The sticky file head (.file-head, min-height 44px) keeps its viewed box on the right: the card sits below it. */
const HEAD_PX = 44
/** A file head's controls on the right (Viewed box, file comment): never under the card. */
const HEAD_CONTROLS = '.file-head .gh-viewed, .file-head .btn, .file-head .gh-badge'

/** Where a file's changes start, as a target for reveal. */
function fileStart(review: Review, path: string): AnchorRef | null {
  const header = review.files.find((f) => f.path === path)?.hunks?.[0]?.header
  const m = header && /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header)
  if (!m) return null
  // A deleted file has no new side: its old lines.
  const [side, line] = m[4] === '0' ? (['old', +m[1]] as const) : (['new', +m[3]] as const)
  return { kind: 'lines', path, side, line, endLine: line }
}

function findingHasLine(review: Review, finding: Finding): boolean {
  const file = review.files.find((f) => f.path === finding.file)
  if (!file) return false
  const side = fileStatus(file) === 'deleted' ? 'oldNo' : 'newNo'
  return !!file.hunks?.some((h) => h.lines.some((l) => l[side] === finding.line))
}

function mountStartCard(host: StartCardHost): StartCardApi {
  const gate = new StartGate()
  // Not a dialog: it never takes focus (the person may be about to type), the keys work from anywhere.
  const el = document.createElement('aside')
  el.className = 'ac-start'
  el.hidden = true
  el.setAttribute('aria-live', 'polite')
  document.body.prepend(el) // first in the Tab order while it shows
  let targets: AnchorRef[] = []
  let turn = 0 // counts renew()
  let back = false // it was on screen when the code changed: not a second showing

  /** Top-right under the sticky head, else just under a file head below it, else the bottom-right: never over
   *  a file head's Viewed box (the next file's head can sit right under the sticky one). `stay`: where it is,
   *  unless a head scrolled under it (it does not hop while the person scrolls). */
  function place(stay = false) {
    const v = host.view()
    const w = el.offsetWidth
    const h = el.offsetHeight
    const x = v.x + v.w - w - MARGIN
    const avoid = [...document.querySelectorAll(HEAD_CONTROLS)].map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.bottom > v.y && r.top < v.y + v.h).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }))
    const here = el.getBoundingClientRect()
    const spots = [...(stay ? [{ x, y: here.top }] : []), { x, y: v.y + HEAD_PX + MARGIN }, ...avoid.map((a) => ({ x, y: a.y + a.h + MARGIN })), { x, y: v.y + v.h - h - MARGIN }]
    const p = placeClear(spots, w, h, { ...v, y: v.y + HEAD_PX, h: v.h - HEAD_PX }, avoid)
    el.style.left = `${Math.round(p.x)}px`
    el.style.top = `${Math.round(p.y)}px`
  }

  async function show() {
    const r = host.review()
    if (!r) return suppress('no-review')
    const mine = turn
    const withFindings = r.findings.length > 0
    if (host.guideVisible()) return gate.wait()
    if (host.blocked()) {
      if (!withFindings) return suppress('blocked')
      host.debug('start-card-finding-blocked')
      return gate.wait()
    }
    const order = host.order()
    if (host.fast() || (!withFindings && !order)) {
      host.debug(host.fast() ? 'start-card-fast-scroll' : 'start-card-no-order-yet')
      return gate.wait()
    }
    const key = r.github && !withFindings ? startKey(r.github) : `cursor-start:${withFindings ? 'finding' : 'files'}:${ledgerKey(r)}`
    const was = await orca.storage.get(key).catch(() => null)
    if (mine !== turn || !gate.shown) return
    if (host.guideVisible()) return gate.wait()
    if (host.blocked()) {
      if (!withFindings) return suppress('blocked')
      host.debug('start-card-finding-blocked')
      return gate.wait()
    }
    if (host.fast()) {
      host.debug('start-card-fast-scroll')
      return gate.wait()
    }
    const now = host.review()
    if (!now || withFindings !== !!now.findings.length) return gate.wait()
    const finding = withFindings ? orderFindings(now).find((f) => findingState(f) === 'undecided' && findingHasLine(now, f)) : undefined
    if (withFindings && !finding) return suppress('no-undecided-finding')
    const rows = finding
      ? [{ path: finding.file, name: levelOf(now, finding.severity).label, reason: finding.title, target: { kind: 'lines', path: finding.file, side: 'new', line: finding.line, endLine: finding.line } as const }]
      : startRows(order, now.files.filter((f) => fileStart(now, f.path)).map((f) => f.path)).map((f) => ({ ...f, name: f.path.split('/').pop()!, target: fileStart(now, f.path)! }))
    if (!rows.length) return suppress('no-jumpable-files')
    if (was && !back) return suppress(r.github && !withFindings ? 'already-shown-for-head' : 'already-shown-for-review')
    void store(key, 'shown').catch(() => {})
    targets = rows.map((f) => f.target)
    const title = finding ? t('start.finding') : t('start.title')
    el.replaceChildren()
    const h = Object.assign(document.createElement('h3'), { textContent: title })
    const ol = document.createElement('ol')
    rows.forEach((f, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      const name = Object.assign(document.createElement('b'), { textContent: f.name })
      b.title = finding ? `${finding.title} · ${finding.file}:${finding.line}` : f.path
      b.append(Object.assign(document.createElement('kbd'), { textContent: String(i + 1) }), name)
      if (f.reason) b.append(Object.assign(document.createElement('span'), { textContent: ` — ${f.reason}` }))
      b.addEventListener('click', () => pick(i))
      const li = document.createElement('li')
      li.append(b)
      ol.append(li)
    })
    const foot = Object.assign(document.createElement('p'), { textContent: t('start.keys', { n: rows.length }) })
    el.setAttribute('aria-label', title)
    el.append(h, ol, foot)
    // Shown (still transparent) first: place() measures it.
    el.hidden = false
    place()
    host.saw(el)
    if (finding) host.point(targets[0])
    // Next frame: the entrance transition starts from the hidden state.
    requestAnimationFrame(() => el.classList.add('in'))
  }

  function hide() {
    gate.close()
    takeDown()
  }
  function suppress(reason: string) {
    host.debug(`start-card-${reason}`)
    hide()
  }
  function check() {
    if (!el.hidden && host.blocked()) suppress('blocked')
  }
  function takeDown() {
    el.classList.remove('in')
    el.hidden = true
  }

  function pick(i: number) {
    const ref = targets[i]
    host.did(el, 'followed')
    hide()
    if (ref) host.reveal(ref)
  }

  // Capture, before the review keys and the cursor's own Esc: while the card is up, 1-3 and Esc are its.
  const onKey = (e: KeyboardEvent) => {
    if (el.hidden || inPopup(e) || e.metaKey || e.ctrlKey || e.altKey) return
    if (host.blocked()) return hide()
    const tg = e.target as HTMLElement
    if ((tg.matches?.('textarea, input') && !tg.classList.contains('inputarea')) || tg.isContentEditable) return
    const n = Number(e.key)
    if (e.key === 'Escape') host.did(el, 'closed'), hide()
    else if (n >= 1 && n <= targets.length) pick(n - 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  // Resize, and scrolling: file heads pass under it.
  let frame = 0
  const onResize = () => !el.hidden && (frame ||= requestAnimationFrame(() => ((frame = 0), !el.hidden && place(true))))
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', onResize)
  document.addEventListener('scroll', onResize, { capture: true, passive: true })

  return {
    event(e, level) {
      check()
      if (e.kind === 'fast-scroll' && !el.hidden) {
        if (host.review()?.findings.length) return suppress('finding-fast-scroll')
        back = true
        gate.wait()
        takeDown()
      }
      const d = gate.event(e, level, !!host.review()?.findings.length)
      if (d === 'show') void show()
      else if (d === 'hide') host.did(el, 'passed'), hide()
      else if (e.kind === 'scroll-settled' && gate.ready(level)) void show()
      else if (e.kind === 'idle' && !gate.shown) {
        const reason = level === 'off' ? 'off' : e.since === 'activity' ? 'already-reading' : level === 'quiet' && e.seconds < 90 ? 'minimal-waits-90s' : 'done-for-this-open'
        host.debug(`start-card-${reason}`)
      }
    },
    viewed() {
      if (gate.viewed()) host.did(el, 'passed'), hide()
    },
    ready: (level) => void (gate.ready(level) && show()),
    suppress: () => {
      if (gate.shown || back) suppress('off')
    },
    check,
    visible: () => !el.hidden,
    renew() {
      turn++
      if (host.review()?.findings.length && !el.hidden) return hide()
      back ||= gate.shown
      gate.wait()
      takeDown()
    },
    dispose() {
      turn++
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('scroll', onResize, { capture: true })
      cancelAnimationFrame(frame)
      el.remove()
    }
  }
}
