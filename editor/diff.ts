// The DOM helpers, and the diff: one Monaco diff editor per file, stacked, with the finding cards, GitHub
// threads and outdated snippets as zones; and the Monaco theme from Orca's --orca-* variables.
import { fileStatus, type Finding, type Hunk, type Review, type ReviewFile, type SelectionExplanation } from '../src/format'
import { needsDecision, orderFindings } from '../src/decisions'
import { buildSides, findingLines, foldAround, hunkChanges, hunkOf, hunkRanges, isLower, modelLine, sameShared, type SideLine, type Sides, placeLine, splitAnchor, splitTwins, zoneAnchors } from '../src/diff-model'
import { agentQuestionError, latestAgentAnswer, turnOf, waitingForAgent } from '../src/panel-model'
import * as monaco from '../vendor/monaco/monaco.js'
import { behaviorId, markBehaviors, btn, composerReturns, failNote, focusAnchor, focusSoon, waitsForDraftFile, type BehaviorPlace, type Composer, type HubHost } from './github'
import { anchorLine, type DiffSide, dragLines, type LineAnchor, oldAnchor, rangeAnchor, showsAnchor } from '../src/gh-model'
import { type Action, ariaKey, keyOf, keyStamp, locale, mac, t, withKey } from '../src/i18n'
import { quoteOf, selectionBase, selectionChanged, selectionHead } from '../src/cursor/interact'
import { allDrawn, cancelAnswerJump, endRestore, keepDiffPosition, foldFile, openFileSection, visibilityChanged, leaveReadingPlace, readingPlace, keepRead, keepReadingScroll, render, foldForms, formKindsOff, hideForms, changedPlaces, fileSizes, focusBehavior, pickedBehavior, autoOpen, beforePress, cancelFarTravel, counts, cursor, explanationMarks, current, currentId, currentLine, diffEl, endedHold, farTravelActive, diffLoad, loadDiff, expanded, flash, focusFinding, focusMode, foldKept, holdDiff, holdZone, hub, isSplit, jumping, prefersSplit, pressed as pointerPressed, lvl, mode, openInOrca, openSelectionAnswer, openTexts, putBack, readingOrder, rememberFileView, restore, review, setCurrentLine, settleUntil, sevVar, showing, splitRoom, typography } from './main'
import { answering, checksOf, delta, diffText, live, pendingAgentRequests, scrollToCurrent, walk } from './walk'
import { deferFindingCardRedraw, earlierOpen, openSuggestions } from './cards'
import { findingCard } from './finding-card'
import { drawHead, noLines, underHead, type FileView } from './file-head'
import { FileFoldToggle } from './file-fold'
import { coverFade } from './appear'
import { type PreviewBatch, fileViews, hasPreview, mountPreview, previewReview, previewsFile, removePreview } from './preview'
import { forgetForms, formLook, hiddenIn, holdForms, keptForm, onlyForm, openNew, openRows, rowsIn, shownFile, showForms, spacesSeen, standIns } from './forms'
import { gapDragActive, type GapRows, gapSig, type Look, lookOf, openedFile, openedLines, refitGapDrag, showGaps } from './gaps'
import { codeNos, copyCodeOnly, endsIn, findMoved, forgetMoves, goneRows, keepMoves, showMoves } from './moved'
import { foldSpans, type FormSpan, lineForLine } from '../src/form-spans'
import { codeOf, type End, type EndLook } from '../src/moved'
import { screensShown } from './screens'
import { hasHistory, HISTORY, historySig, historyZone, keepHistoryScroll, openHistory } from './line-history'
import { noteHistory, noteLine, noteRemoved, yieldNote } from './line-note'
import { drawNewCode, placeTicks, wireNewCode } from './new-code'
import { noteCard } from './note'
import { drawReach, seekReach, wireReach } from './reach'
import { apart, apartByKey, broke, drawAnew, drawSlot, drawTogether, dropSlot } from './review-root'
import type { ReactElement } from './ui'
import { createElement as jsx } from '../vendor/react/react.js'
import { SelectionMarks, SelectionTools } from './line-tools'
import { BehaviorLine } from './behavior-line'
import { removedLine } from './symbols'

type Child = Node | string | false | undefined | null
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k === 'class') el.className = String(v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children) if (c !== false && c !== undefined && c !== null) el.append(c)
  return el
}
export function button(label: Child | Child[], attrs: Record<string, string | boolean | undefined>, onClick: () => void) {
  const b = h('button', { type: 'button', ...attrs }, ...(Array.isArray(label) ? label : [label]))
  b.addEventListener('click', onClick)
  return b
}
/** The key an action has now, for a button's end; nothing when it has none. */
export const keyTag = (a: Action) => (keyOf(a) ? h('kbd', {}, keyOf(a)) : null)
/** Opens the file in Orca's editor, as the key does. For the walkthrough; a file head has its own (file-head.tsx). */
export const openFileButton = (path: string) => button([t('file.open'), keyTag('openFile')], { class: 'btn', 'aria-label': t('file.openAria', { path }), 'aria-keyshortcuts': ariaKey('openFile') }, () => openInOrca(path))
export const now = () => new Date().toISOString()
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

// ---- the diff: one Monaco diff editor per file, stacked ----
/** `pad`: the part of its height that is room above the card (layTwins). `cut`: what a drag leaves out of its end (cutCards). `at`: the line of the new side it is under;
 *  `from`: the first line that shows it, as a finding on more lines goes along to the last of them. */
export type CardZone = monaco.editor.IViewZone & { pad: number; cut: number; from: number; at: number; slot?: HTMLElement }
// Each file's `track` is as tall as its content, so the page scrolls as before; the editor inside is
// at most one screen tall and sticks to the top while its track passes, scrolled in step with the page
// (syncScroll). Monaco then draws only the lines on screen instead of every line of every file.
export type Section = {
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
  cardZones: Added[]
  /** One of its cards threw: it is drawn again on the next draw. */
  broken?: boolean
  /** Split view: the empty zones on the original side that keep each card's place there. Monaco's diff editor
   *  lines the two sides up itself, counting these zones and wrapped lines; padding of our own on top made it
   *  pad back, and the space grew with every layout (a file thousands of pixels tall, mostly blank). */
  twins: string[]
  /** Each card's twin on the other side, with the card's own line and side (layTwins). `above`: beside the card in the new side's column under the same line, a zone of its own on the original side. */
  mates: { card: CardZone; cardId: string; line: number; side: 'old' | 'new'; zone: monaco.editor.IViewZone; id: string; above?: { zone: monaco.editor.IViewZone; id: string } }[]
  /** The cards in the new side's own column, by the line they are under. */
  inline: Map<number, CardZone>
  /** The room on the original side for each of those between shared lines, by the original line it is under. */
  besides: Map<number, { card: CardZone; zone: monaco.editor.IViewZone; id: string }>
  deco?: { original: monaco.editor.IEditorDecorationsCollection; modified: monaco.editor.IEditorDecorationsCollection }
  behaviorWidgets?: { widgets: { update(occupied: DOMRect[]): void; dispose(): void }[]; key: string }
  behaviorRows?: Set<string>
  marks?: { editor: monaco.editor.ICodeEditor; widget: monaco.editor.IGlyphMarginWidget; ids: string[] }[]
  selectionTools?: (() => void)[]
  /** The moved code it shows (moved.tsx), and what that was drawn for. */
  moved?: End[]
  /** How its ends show, while moved code folds or hides. */
  ends?: EndLook[]
  moves?: { key: unknown[]; paint(): void; clear(): void }
  /** Its lines that show as one row each (forms.tsx), and what those rows were drawn for. */
  forms?: FormSpan[]
  openForms?: ReadonlySet<FormSpan>
  /** Those that show as unchanged lines, and whether some wait for their proof to do so. */
  hidden?: FormSpan[]
  formWait?: boolean
  formRows?: { key: unknown[]; clear(): void }
  /** What some of those rows are still to be proven for. */
  unproven?: string
  /** Its opened gaps, and what stands on their rows (gaps.ts). */
  gaps?: Look
  gapRows?: GapRows
  /** Split: the two ends of what the description or question of each changed behavior is about, and whether the other side's was the lower one. */
  lows?: { own: SideLine; other: SideLine; low: boolean }[]
  /** The original side's bars beside numbers, and what goes on beside a wrapped line's other rows in Unified (placeRowBars). */
  bars?: { cls: string; lines: number[] }[]
  rowBars?: HTMLElement
  split: boolean
  /** Beside files in Split: a file with one side has no empty column for the numbers of the other, so its code starts where their left side does. */
  narrow?: boolean
  /** Monaco has computed this editor's diff once (its height is final until something changes). */
  diffed?: boolean
  /** Its text changed since that diff: the next one moves its lines once more. */
  stale?: boolean
  formDiffTimer?: number
  formDiffNote?: HTMLElement
  formDiffLimit?: number
  /** What Monaco shows of that diff moved along with the text (moveDiff). */
  along?: boolean
  /** What Focus view folds as Monaco's next diff goes in (moved.tsx): that one folds no more. */
  folds?: [number, number][]
  /** The text was replaced: fold its unchanged lines anew once its diff is in, but not those that were unfolded, `lines` of `sides`. */
  refold?: { sides: Sides; lines: number[] }
  /** The height it had at the last visit, held until its diff is in. */
  tall?: number
  /** Draws the head again as at the last draw. */
  drawHead?: () => boolean | undefined
  /** What the editor last drew (sectionSig); render() skips files whose signature is the same. */
  sig?: string
  /** The same for its opened gaps alone: the cards are what they were when only that changed. */
  gapsSig?: string
  syntaxContent?: ReviewFile['content']
  drawn?: Hunk[]
  preview?: ReturnType<typeof mountPreview>
}
export const sections = new Map<string, Section>()
/** Open files without their editor yet, or still Unified where Split is chosen or the other way: the ones on screen are drawn first (drawSeen), the others once those show (drawRest). In a large review those far from the screen stay here. */
export const undrawn = new Set<string>()

/** As Monaco works it out: below 8 it is a factor of the font size, and without one the factor of the platform. */
export function lineHeight() {
  const height = typography.lineHeight || (mac() ? 1.5 : 1.35)
  return Math.round(height < 8 ? height * (typography.fontSize ?? 13) : height)
}

/** Existing card anchors keep a deferred row on the correct side of a split diff. */
export const hasBehaviorRow = (place: BehaviorPlace) => sections.get(place.path)?.behaviorRows?.has(behaviorId(place)) === true

let behaviorFrame = 0
let hasBehaviorWidgets = false
const rowChanges = new Map<Section, Set<string>>()
export function clearBehaviorRows() {
  rowChanges.clear()
  for (const s of sections.values()) s.behaviorRows?.clear()
}
export function updateBehaviorPositions() {
  placeTicks()
  if (!hasBehaviorWidgets) return
  behaviorFrame ||= requestAnimationFrame(() => {
    behaviorFrame = 0
    const occupied = [...document.querySelectorAll('.ac:is(.lbl, .go, .ac-answer):not([hidden]), .ac-cap.in, .ac-det.in, .ac-selection:not([hidden]), .moved-title, .gh-sel, .feature-guide')]
      .filter((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((el) => el.getBoundingClientRect()).filter((box) => box.height > 0)
    for (const s of sections.values()) for (const widget of s.behaviorWidgets?.widgets ?? []) widget.update(occupied)
    if (rowChanges.size) {
      const changed = [...rowChanges]
      rowChanges.clear()
      for (const [s, rows] of changed) s.behaviorRows = rows
      // The redraw holds a new line. In a deleted run that one is above the row, so hold the old line on screen too. Not while a jump, a hold or a restore moves the page.
      const old = jumping() || holdZone || restore ? undefined : changed.map(([s]) => s.split ? oldOnScreen(s) : undefined).find(Boolean)
      const was = old?.()
      render()
      if (old && old() !== was) keepReadingScroll(() => { diffEl.scrollTop += old() - was! })
      // Paint the new zones at the scroll position the redraw just corrected.
      for (const [s] of changed) {
        syncScroll(s)
        s.editor?.getModifiedEditor().render(true)
        if (s.split) s.editor?.getOriginalEditor().render(true)
      }
    }
    yieldNote()
  })
}

/** Where the first old line with text on screen is, now and whenever asked again. */
function oldOnScreen(s: Section) {
  const editor = s.editor!.getOriginalEditor(), view = diffEl.getBoundingClientRect()
  const at = (y: number) => s.track.getBoundingClientRect().top + y
  const top = (line: number) => at(editor.getTopForLineNumber(line))
  for (let line = editor.getVisibleRanges()[0]?.startLineNumber ?? Infinity; line <= editor.getModel()!.getLineCount() && top(line) < view.bottom; line++)
    if (at(editor.getBottomForLineNumber(line)) > view.top) return () => top(line)
}

function rowWanted(s: Section, editor: monaco.editor.ICodeEditor, line: number, id: string, wants: boolean, open: boolean) {
  const rows = rowChanges.get(s) ?? new Set(s.behaviorRows)
  if (rows.has(id) === wants) return
  const viewport = diffEl.getBoundingClientRect()
  const y = s.track.getBoundingClientRect().top
  const bottom = Math.min(viewport.bottom, innerHeight)
  // The reading anchor is one row before the first visible line. Its trailing space must wait too.
  const following = Math.min(line + 1, editor.getModel()!.getLineCount())
  const onScreen = y + editor.getTopForLineNumber(line) < bottom &&
    y + editor.getBottomForLineNumber(following, true) > viewport.top
  if (!open && onScreen) return
  if (wants) rows.add(id)
  else rows.delete(id)
  rowChanges.set(s, rows)
}

export function refreshBehaviorWidgets() {
  const focused = document.activeElement?.closest<HTMLElement>('.changed-behavior-inline')?.dataset.anchor
  const places = changedPlaces()
  markBehaviors()
  hasBehaviorWidgets = places.length > 0
  showForms()
  showGaps()
  showMoves()
  for (const [path, s] of sections) {
    const selected = pickedBehavior?.path === path ? pickedBehavior : undefined
    const entries = places.filter((p) => p.path === path)
    if (!entries.length && !s.behaviorWidgets) continue
    const key = JSON.stringify([selected ?? null, entries, s.split, locale(), s.host.hidden])
    if (s.behaviorWidgets?.key === key) continue
    const ids = new Set(entries.map(behaviorId))
    for (const id of s.behaviorRows ?? []) if (!ids.has(id)) s.behaviorRows!.delete(id)
    for (const widget of s.behaviorWidgets?.widgets ?? []) widget.dispose()
    const widgets: NonNullable<Section['behaviorWidgets']>['widgets'] = []
    s.behaviorWidgets = { widgets, key }
    const raw = review?.files.find((f) => f.path === path)
    if (!s.editor || !s.models || !raw || s.host.hidden) continue
    const file = shownFile(raw)
    for (const entry of entries) {
      const side = entry.side === 'old' ? 'LEFT' : 'RIGHT'
      const old = oldAnchor(file, side, entry.line)
      const original = s.split ? old : undefined
      const deleted = !s.split && old !== undefined && fileStatus(file) !== 'deleted'
      const editor = original ? s.editor.getOriginalEditor() : s.editor.getModifiedEditor()
      const line = original ?? anchorLine(file, side, entry.line)
      if (!line) continue
      const id = behaviorId(entry)
      const open = selected?.line === entry.line && selected.side === entry.side
      const place = { ...entry, open }
      const node = h('div', { class: deleted ? 'behavior-deleted-inline' : 'behavior-line-widget', style: `margin-top: ${(lineHeight() - 24) / 2}px` })
      drawSlot(node, jsx(BehaviorLine, { id, place, deleted, activate: () => focusBehavior(place, true, true) }))
      const label = (deleted ? `−L${entry.line} · ` : '') + t('behavior.title')
      let pos: monaco.editor.IContentWidgetPosition | null = null
      let wrappedEnd: { width: number; offset: number } | undefined
      const widget = { getId: () => id, getDomNode: () => node, getPosition: () => pos }
      if (!deleted) editor.addContentWidget(widget)
      const update = (occupied: DOMRect[]) => {
        const model = editor.getModel()
        const pane = editor.getDomNode()
        if (!model || !pane || s.host.hidden || line > model.getLineCount()) return
        const column = model.getLineMaxColumn(line)
        const point = { lineNumber: line, column }
        const at = editor.getScrolledVisiblePosition(point)
        const lay = editor.getLayoutInfo()
        const box = pane.getBoundingClientRect()
        const text = deleted ? s.models!.original.getLineContent(old!) : model.getLineContent(line)
        const font = editor.getOption(monaco.editor.EditorOption.fontInfo)
        ctx2d.font = `${font.fontWeight} ${font.fontSize}px ${font.fontFamily}`
        const measured = ctx2d.measureText(text.replace(/\t/g, '    ')).width
        const scrolled = editor.getScrollLeft()
        const offset = at && at.left + scrolled - lay.contentLeft
        const wrapped = !deleted && editor.getTopForPosition(line, column) > editor.getTopForLineNumber(line)
        if (wrapped && offset !== null && offset >= 0) wrappedEnd = { width: lay.contentWidth, offset }
        if (wrapped && wrappedEnd?.width !== lay.contentWidth) return
        let left = lay.contentLeft + (wrapped ? wrappedEnd!.offset : !deleted && offset !== null && offset >= 0 ? offset : measured) - scrolled
        let top = box.top + (at?.top ?? 0)
        let row: HTMLElement | undefined
        if (deleted) {
          const candidates = [...pane.querySelectorAll<HTMLElement>('.line-delete > .view-line')].reverse()
          // The hidden original editor can briefly have different geometry while the zones redraw.
          const plain = (value: string) => value.replace(/\s+/g, ' ').trim()
          const exact = candidates.filter((el) => plain(el.textContent ?? '') === plain(text))
          row = exact.length === 1 ? exact[0] : candidates.find((el) => {
            const bounds = el.getBoundingClientRect()
            return removedLine(el, bounds.top + bounds.height / 2)?.line === entry.line
          })
          if (row) {
            const range = document.createRange()
            range.selectNodeContents(row)
            left = range.getBoundingClientRect().right - box.left
            top = row.getBoundingClientRect().top
          }
        }
        ctx2d.font = `11px ${getComputedStyle(document.body).getPropertyValue('--orca-font-sans')}`
        const width = Math.max(24, ctx2d.measureText(label).width + 4)
        const start = box.left + left + 8
        const overlaps = occupied.some((b) => b.right > start && b.left < start + width && b.bottom > top && b.top < top + lineHeight())
        const hasRoom = left >= lay.contentLeft &&
          left + 8 + width <= lay.contentLeft + lay.contentWidth - lay.verticalScrollbarWidth && !overlaps
        rowWanted(s, editor, line, id, !open && !hasRoom, open)
        const show = hasRoom && !s.behaviorRows?.has(id) && (!deleted || !!row)
        if (deleted) {
          if (!show || !row?.parentElement) node.remove()
          else {
            const zone = row.parentElement
            node.style.left = `${start - zone.getBoundingClientRect().left - 8}px`
            node.style.top = row.style.top
            zone.removeAttribute('aria-hidden')
            for (const line of zone.querySelectorAll('.view-line')) line.setAttribute('aria-hidden', 'true')
            if (node.parentElement !== zone) zone.append(node)
          }
        } else {
          if (show !== !!pos) {
            pos = show ? { position: point, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] } : null
            editor.layoutContentWidget(widget)
          }
        }
      }
      widgets.push({ update, dispose: () => {
        if (!deleted) editor.removeContentWidget(widget)
        node.remove()
        dropSlot(node)
      } })
    }
  }
  updateBehaviorPositions()
  if (focused && document.activeElement === document.body) focusAnchor(focused)
  drawReach()
  drawNewCode()
  seekReach()
  yieldNote()
}

/** The files the review shows, the diff's and then the rest: a finding seen outside the change, or a note whose file left the
 *  diff, gets a section of its cards. */
export function filesShown(r: Review): ReviewFile[] {
  const rest = [...r.findings.filter((f) => !needsDecision(f)), ...r.notes].map((x) => x.file)
  if (explanationMarks !== 'off') rest.push(...(r.selectionExplanations ?? []).map((x) => x.path))
  return [...readingOrder.orderedFiles(r), ...[...new Set(rest)].filter((p) => !r.files.some((f) => f.path === p)).map((path): ReviewFile => ({ path }))]
}
export const filesToReadFirst = () => readingOrder.first()
/** Open by itself: every file in the files tab, one outside the diff and one with findings. The others open on a click. */
const opensItself = (r: Review, path: string) => autoOpen(r) || !r.files.some((f) => f.path === path) || r.findings.some((f) => f.file === path)
/** Whether a file shows its head only: the person's choice, else its Viewed state, else whether it opens by itself. */
const fileFoldReason = (r: Review, path: string) =>
  foldKept(r, path) ?? (!(opensItself(r, path) || expanded.has(path)) && 'automatic')
export const fileFolded = (r: Review, path: string) => !!fileFoldReason(r, path)

/** A file without its editor only gets its height here: drawSeen and drawRest make the editor, on screen first. `first`: a return's first draw, given the heights the files had, or null when its place counts by pixels alone. */
export function renderDiff(r: Review, returning = false, resizeCard?: string, first?: Record<string, number> | null) {
  previewReview(r)
  diffEl.classList.toggle('focus', focusMode)
  const cur = current()
  const files = filesShown(r)
  findMoved(r)
  holdForms(r)
  const changes = delta()
  const fixed = new Set(changes.fixed)
  const news = new Set(changes.answered)
  if (returning) undrawn.clear()
  const room = splitRoom() // once: asked again after each file, it lays out all files again
  const folds = files.map(({ path }) => fileFoldReason(r, path))
  const anyFolded = folds.some(Boolean)
  const behaviorCounts = new Map<string, number>()
  for (const { path } of changedPlaces()) behaviorCounts.set(path, (behaviorCounts.get(path) ?? 0) + 1)
  const toolbar = diffEl.querySelector<HTMLElement>(':scope > .file-fold-toolbar') ?? h('div', { class: 'file-fold-toolbar' })
  if (!toolbar.isConnected) diffEl.prepend(toolbar)
  const around: (() => void)[] = [] // the heads, and what stands above the code or in its place
  const changedHeads: Section[] = []
  const markDraws: DrawMarks[] = []
  let held: (Node | null | undefined)[] = [] // what has the focus and the selection, asked once: it lays the page out
  const code = files.map((file, i) => {
    let s = sections.get(file.path)
    if (!s) {
      s = { section: h('section', { class: 'file', 'aria-label': file.path }), head: h('header', { class: 'file-head', 'data-anchor': `code-file.${file.path}` }), track: h('div', { class: 'track' }), host: h('div', { class: 'host' }), loose: h('div', { class: 'loose' }), top: h('div', { class: 'gh-top' }), layer: h('div', { class: 'zone-layer' }), sides: buildSides(file), key: '', zones: [], cardZones: [], twins: [], mates: [], inline: new Map(), besides: new Map(), split: false }
      s.track.append(s.host)
      s.section.append(s.head, s.top, s.track, s.loose)
      sections.set(file.path, s)
      fileSizes.observe(s.section)
    }
    if (diffEl.children[i + 1] !== s.section) diffEl.insertBefore(s.section, diffEl.children[i + 1] ?? null)
    const findings = r.findings.filter((f) => f.file === file.path)
    const away = i >= r.files.length
    const reason = folds[i]!
    const collapsed = !!reason
    const status = fileStatus(file)
    s.section.className = `file${collapsed ? ' collapsed' : ''}${cur?.file === file.path ? ' current' : ''}${status === 'modified' ? '' : ` one-sided ${status === 'deleted' ? 'deleted' : 'added'}`}`
    let marks = explanationMarks === 'off' ? [] : (r.selectionExplanations ?? []).filter((x) => x.path === file.path)
    if (marks.length && !collapsed && file.hunks) {
      const look = formLook(file)
      const sides = s.drawn === file.hunks && s.gaps === lookOf(file) ? s.sides : buildSides(foldSpans(foldSpans(openedFile(file), look.rows, false, look.open), look.hidden, true))
      marks = marks.filter((x) => !markRows(r, sides, file, room && isSplit(file.path), x).some(([no]) => no === x.line))
    }
    const canPreview = !away && hasPreview(file.path)
    const preview = canPreview && previewsFile(file.path)
    s.drawHead = () => drawHead(s.head, r, file, reason, away, marks, behaviorCounts.get(file.path) ?? 0, canPreview ? {
      view: preview ? 'preview' : 'code', choose: (view, all) => switchFileView(file.path, view, all),
    } : undefined, s.formDiffNote)
    // A file GitHub gave no lines for (binary, no patch, a pure rename) says so instead of an empty editor.
    const cards = () => [...findings.map(findingCard), ...r.notes.filter((n) => n.file === file.path).map(noteCard)]
    const note = away ? t('section.outside') : file.note && file.note !== 'rebuilt' && file.note !== 'emptied' && !file.hunks?.length ? t(`file.note.${file.note}`) : undefined
    const showPreview = !collapsed && preview
    const hideCode = () => {
      s.track.hidden = s.host.hidden = true
      for (const { widget } of s.marks ?? []) widget.getDomNode().querySelector<HTMLElement>(':popover-open')?.hidePopover()
    }
    const canKeepCode = showPreview && s.editor && !s.track.hidden && !note
    if (showPreview) s.preview = mountPreview(s.preview, s.track, r, file, previewBatch, canKeepCode ? (preview, show) => {
      const title = s.head.getBoundingClientRect()
      const view = diffEl.getBoundingClientRect()
      const visible = title.bottom > view.top && title.top < view.bottom
      const inBody = s.section.getBoundingClientRect().top < title.top
      const active = document.activeElement
      if (active && s.track.contains(active)) s.head.querySelector<HTMLElement>('.file-view [aria-checked="true"]')?.focus({ preventScroll: true })
      const fade = coverFade(s.host, preview)
      const swap = () => { hideCode(); show() }
      if (visible) keepReadingScroll(() => {
        swap()
        diffEl.scrollTop += (inBody ? s.section : s.head).getBoundingClientRect().top - title.top
      })
      else keepRead(swap)
      fade?.()
    } : undefined)
    else if (s.preview) {
      removePreview(s.preview)
      s.preview = undefined
    }
    const showCode = !collapsed && (!showPreview || s.preview?.holding) && file.hunks && !note
    // Opened again: what is off screen stays out of the layout until its turn (drawFile), as all files at once take most of a second.
    if (showCode && s.host.hidden && s.editor && !returning) s.host.classList.add('waits')
    if (showCode) s.track.hidden = s.host.hidden = false
    else hideCode()
    const pictures = !collapsed && !away && screensShown(r, file.path)
    around.push(() => {
      if (s.drawHead!()) changedHeads.push(s)
      drawSlot(s.top, collapsed ? null : underHead(pictures ? file.path : undefined, hub.fileThreads(file.path)))
      drawAnew(s.loose, collapsed || showPreview ? null
        : note ? apart([!pictures && noLines(note), ...cards()])
        : !file.hunks ? apart([noLines(), ...cards()]) : null)
    })
    return () => {
      if ((away || (note && (file.note === 'binary' || file.note === 'renamed'))) && s.cardZones.length) {
        dropCardZones(s)
        s.sig = undefined
      }
      if (showCode) {
        const inUse = [cur?.file, currentLine?.file].includes(file.path) || held.some((x) => x && s.section.contains(x))
        if (first !== null && (s.editor ? !returning && !inUse && (s.host.classList.contains('waits') || (s.split || !!s.narrow) !== (room && prefersSplit(file.path))) : first || (restore && !restore.anchor) || !inUse)) undrawn.add(file.path)
        else undrawn.delete(file.path)
        if (!s.editor && undrawn.has(file.path)) {
          if (s.drawn !== file.hunks) (s.sides = buildSides(file), s.drawn = file.hunks) // its lines can come after the file
          s.tall = first?.[r.files.indexOf(file)] ?? s.tall
          s.track.style.height = `${s.tall ?? rowsOf(s.sides, room && isSplit(file.path)) * lineHeight()}px`
        }
        if (!undrawn.has(file.path)) drawFile(s, file, r, fixed, news, returning, room, markDraws)
      } else undrawn.delete(file.path) // folded, or shown as a preview
    }
  })
  drawTogether(() => {
    drawSlot(toolbar, files.length ? jsx(FileFoldToggle, { anyFolded, toggle: () => {
      endRestore()
      for (const { path } of files) foldFile(path, !anyFolded)
      render()
    } }) : null)
    around.forEach((draw) => {
      try { draw() } catch (e) { reportError(e) } // as in drawFile: what is called outside React here has no slot to catch it
    })
  })
  held = [document.activeElement, getSelection()?.anchorNode]
  for (const draw of code) draw()
  // A header can wrap without changing any editor content. Move its sticky pane in this draw.
  for (const s of changedHeads) {
    if (s.editor && !s.track.hidden && s.track.style.getPropertyValue('--stick') !== `${stickyOffset(s)}px`) fitHeight(s, true)
  }
  commitMarks(markDraws)
  drawTogether(() => {
    for (const [path, s] of sections)
      if (!files.some((f) => f.path === path)) {
        removePreview(s.preview)
        dropCardZones(s)
        dropSlot(s.top)
        dropSlot(s.loose)
        dropSlot(s.head)
        // Retire the pending comparison and the React tools before disposing their editor.
        clearTimeout(s.formDiffTimer)
        forgetForms(s)
        for (const clear of s.selectionTools ?? []) clear()
        clearMarks(s.marks)
        forgetMoves(s)
        s.editor?.dispose()
        s.models?.original.dispose()
        s.models?.modified.dispose()
        s.section.remove()
        sections.delete(path)
        undrawn.delete(path)
      }
  })
  refreshBehaviorWidgets()
  if (keyed && keyed.at !== currentId) setKeyed()
  if (backToLine && hub.box() !== backToLine.box) { // closed, or another one took its place
    if (!hub.box() && document.activeElement === document.body) focusSoon(backToLine.go)
    backToLine = undefined
  }
  if (resizeCard && document.activeElement === document.body) {
    const card = document.getElementById(resizeCard)
    if (!card) return
    layOut(card)
    card.querySelector<HTMLElement>('.card-resize')?.focus({ preventScroll: true })
  }
}

/** The rows of code a file will have: removed lines are beside the new ones in Split, and above them else. */
const rowsOf = (sides: Sides, split: boolean) => hunkChanges(sides).reduce((rows, c) => {
  const removed = c.originalEndLineNumber && c.originalEndLineNumber - c.originalStartLineNumber + 1
  const added = c.modifiedEndLineNumber && c.modifiedEndLineNumber - c.modifiedStartLineNumber + 1
  return rows + (split ? Math.max(0, removed - added) : removed)
}, sides.newNos.length)

let previewBatch: PreviewBatch | undefined

/** Keep the title in place when a long editor gives way to a shorter document. */
const switchFileView = (path: string, view: FileView, all?: boolean) => keepReadingScroll(() => {
  const s = sections.get(path)
  if (!s) return
  const keptCode = view === 'code' && s.preview?.holding
  const top = s.head.getBoundingClientRect().top
  const inBody = s.section.getBoundingClientRect().top < top
  rememberFileView(view)
  if (all && review) {
    for (const { path: file } of review.files) {
      if (hasPreview(file)) fileViews.pick(file, view)
    }
  } else {
    fileViews.pick(path, view)
    foldFile(path, false)
    openFileSection(path)
    undrawn.delete(path)
  }
  cancelAnswerJump()
  endRestore()
  if (all) {
    if (view === 'preview') previewBatch = { first: path, tail: Promise.resolve() }
    try { render() } finally { previewBatch = undefined }
    if (!inBody || (!keptCode && !s.preview?.holding)) keepDiffPosition(() => s.section.isConnected ? inBody ? s.section : s.head : undefined, top, () =>
      s.section.isConnected && [...sections.values()].some((file) => file.preview?.pending &&
        !!(s.section.compareDocumentPosition(file.section) & Node.DOCUMENT_POSITION_PRECEDING)))
    return
  }
  render()
  if (keptCode || s.preview?.holding) return
  const newTop = (inBody ? s.section : s.head).getBoundingClientRect().top
  if (newTop !== top) diffEl.scrollTop += newTop - top
})

/** Draws an open file: its editor is only redone when something it shows changed (each redo relays its zones). */
function drawFile(s: Section, file: ReviewFile, r: Review, fixed: Set<string>, news: Set<string>, returning = false, room = splitRoom(), batch?: DrawMarks[]) {
  s.host.classList.remove('waits')
  const split = room && isSplit(file.path)
  const narrow = room && prefersSplit(file.path) && !split
  const sig = sectionSig(file, r, fixed, news, split, narrow)
  const gapsSig = JSON.stringify(gapSig(file))
  const marks = batch ?? []
  if (s.broken || s.sig !== sig || s.gapsSig !== gapsSig || !s.editor || s.drawn !== file.hunks || s.syntaxContent !== file.content) {
    // Monaco replaces the zones with the cards inside them, which would cancel pointer capture.
    if (deferFindingCardRedraw(s.host, r)) return
    const made = !s.editor
    if (made) s.tall ??= Number.parseFloat(s.track.style.height) || undefined // Keep the waiting height until Monaco aligns the two sides.
    sameCards = s.sig === sig
    try {
      updateEditor(s, file, r, news, split, narrow, marks)
    } catch (e) {
      reportError(e) // The files after this one still have to be drawn; this one is tried again on the next draw.
      s.sig = undefined
      if (!batch) commitMarks(marks)
      return
    }
    if (made && onlyForm(r, file)) s.drawHead?.()
  }
  s.sig = sig
  s.gapsSig = gapsSig
  s.drawn = file.hunks
  s.syntaxContent = file.content
  if (!batch) commitMarks(marks)
  if (returning) {
    revealAnchors(s, file.path)
    fitHeight(s)
  }
}
let keepCards = false
/** Whether the cards show what they did before this draw. */
let sameCards = false
/** One file alone, also while the pointer is down: render() waits for its release. Its cards stay the elements they are. */
export function redrawFile(path: string) {
  keepCards = true
  try { redrawOne(path) } finally { keepCards = false }
}
function redrawOne(path: string) {
  const [s, file] = [sections.get(path), review && filesShown(review).find((f) => f.path === path)]
  if (!s || !file) return
  if (undrawn.delete(path) && (!undrawn.size || waitsForDraftFile(path))) window.setTimeout(allDrawn)
  const changes = delta()
  drawSlot(s.top, underHead(screensShown(review!, path) ? path : undefined, hub.fileThreads(path))) // a box goes there while its line is hidden
  drawFile(s, file, review!, new Set(changes.fixed), new Set(changes.answered))
  refreshBehaviorWidgets()
}
/** Draws the undrawn file that starts nearest to the top of the screen, of those `among` takes. */
function drawNext(among: (box: DOMRect, screen: DOMRect, path: string) => boolean): boolean {
  if (!review || !diffEl.offsetWidth) return false // nor while Orca hides the tab: no layout fits no width, and showing it goes on (main.ts diffResize)
  const screen = diffEl.getBoundingClientRect()
  const next = [...undrawn].map((path) => ({ path, s: sections.get(path)! })).map((x) => ({ ...x, box: x.s.track.getBoundingClientRect() })).filter(({ box, path }) => among(box, screen, path))
    .sort((a, b) => Math.abs(a.box.top - screen.top) - Math.abs(b.box.top - screen.top))[0]
  if (!next) return false
  undrawn.delete(next.path)
  const { s } = next
  const file = filesShown(review).find((f) => f.path === next.path)
  const changes = delta()
  keepCards = true
  try {
    if (file && !s.host.hidden) drawFile(s, file, review, new Set(changes.fixed), new Set(changes.answered))
  } finally { keepCards = false }
  if (!undrawn.size || waitsForDraftFile(next.path)) window.setTimeout(allDrawn) // after the press or redraw this may be part of
  return true
}
/** The undrawn files on screen; `place` puts the screen back where it was, as each one drawn can move the others. */
export function drawSeen(place = () => {}) {
  const from = undrawn.size
  do place()
  while (drawNext((box, screen) => box.bottom > screen.top && box.top < screen.bottom))
  if (undrawn.size !== from) refreshBehaviorWidgets()
}
/** Before the page goes to a file: it and a screen around it are drawn, so that they do not move on arrival. */
export function drawAround(path: string) {
  const s = sections.get(path), room = diffEl.clientHeight
  if (!s || !undrawn.size) return
  while (drawNext((box) => {
    const at = s.section.getBoundingClientRect()
    return box.bottom > at.top - room && box.top < at.bottom + room
  }));
  refreshBehaviorWidgets()
}
/** The files without an editor yet. One that only waits for its other layout, or to be laid out again, has its boxes. */
export const unmade = () => new Set([...undrawn].filter((path) => !sections.get(path)?.editor))
/** Whether a file without its final height is on the way to this one or near it: that changes where the file is. */
export function undrawnBefore(path: string) {
  const s = sections.get(path)
  if (!s || !undrawn.size) return false
  const here = diffEl.getBoundingClientRect().top, there = s.section.getBoundingClientRect().top, room = diffEl.clientHeight
  return [...undrawn].some((other) => {
    const { top, bottom } = sections.get(other)!.track.getBoundingClientRect()
    return bottom > Math.min(here, there) - room && top < Math.max(here, there) + room
  })
}
/** With this many editors made, only files this many screens away or less get theirs: each costs time and nearly 1 MB, and is kept. */
const EDITORS_MAX = 60
const NEAR_SCREENS = 2
let restTimer = 0
/** More files are drawn in a moment. */
export const drawing = () => !!restTimer
/** The files not on screen, one a task from the next one on, so that the screen shows first and stays free. A scroll goes on with the ones it comes near.
 *  Under a walkthrough none is drawn: leaving it goes on. */
export function drawRest() {
  clearTimeout(restTimer)
  restTimer = 0
  if (!undrawn.size) return
  // Not during a jump: a file that gets taller would move its end.
  restTimer = window.setTimeout(() => {
    if (jumping()) return drawRest()
    restTimer = 0
    const all = [...sections.values()].filter((s) => s.editor).length < EDITORS_MAX
    // One with unsent text too: only a drawn file tells whether the text still has its line (awayDue).
    if (drawNext((box, screen, path) => all || waitsForDraftFile(path) || (box.bottom > screen.top - NEAR_SCREENS * screen.height && box.top < screen.bottom + NEAR_SCREENS * screen.height))) (drawRest(), refreshBehaviorWidgets())
  }, jumping() ? 100 : 0)
}

/** A failed read of the files' lines, in each such file head with 다시 시도. Quiet: the bar announces it once
 *  (main.ts loadDiff), not every file head on every redraw. */
export function linesNote() {
  const note = failNote(diffLoad, 'diff', () => loadDiff(true))
  note?.removeAttribute('role')
  return note
}
/** Everything a file's editor, cards and notes depend on. The current card also depends on the open
 *  mode, its expanded parts and its step checks. */
function sectionSig(file: ReviewFile, r: Review, fixed: Set<string>, news: Set<string>, split: boolean, narrow: boolean): string {
  const cur = current()
  const mine = cur?.file === file.path
  const look = formLook(file)
  const explained = r.selectionExplanations?.filter((x) => x.path === file.path)
  return JSON.stringify([
    r.findings.filter((f) => f.file === file.path),
    r.notes.filter((n) => n.file === file.path),
    // A fix's "new" mark: the seen state loads after the first draw, and goes once looked at.
    r.findings.filter((f) => f.file === file.path && fixed.has(f.id)).map((f) => f.id),
    r.findings.filter((f) => f.file === file.path).map((f) => [f.explain?.requests.map((q) => answering(q.id) || agentQuestionError(q)), news.has(f.id), pendingAgentRequests(f)]),
    hub.sig(file.path), historySig(file.path),
    file.previousPath, r.repo?.base, r.repo?.mergeBase, r.github?.baseSha, r.github?.mergeBase,
    explanationMarks, (explained?.length || hub.box()?.path === file.path) && selectionHead(r), explained, // whether the code is still the explained one goes by the commit, and so does what an open box may send
    pickedBehavior?.path === file.path ? pickedBehavior : null,
    changedPlaces().flatMap((p) => p.path === file.path && (p.old || p.now) ? [[behaviorId(p), p.old, p.now]] : []),
    [...(sections.get(file.path)?.behaviorRows ?? [])],
    split,
    narrow,
    focusMode,
    [...formKindsOff], look.rows.length && foldForms, look.rows.map((x) => x.id), look.open && [...look.open].map((x) => x.id), look.hidden.map((x) => x.id), look.wait, endsSig(look.ends),
    endsIn(file.path),
    typography,
    locale(),
    keyStamp,
    mine && [cur.id, mode, openTexts.has(cur.id), openSuggestions.has(cur.id), checksOf(cur)],
    // Live answer state and the "이전 답" fold are not in the document: without them here the card keeps its last frame.
    r.findings.filter((f) => f.file === file.path && (f.id === live?.id || earlierOpen.has(f.id))).map((f) => [f.id, earlierOpen.has(f.id), f.id === live?.id && [live.state, live.got, live.error, live.quiet, live.progress?.at(-1)]])
  ])
}

/** Monaco hides its view zones and margin from screen readers, but our cards, notes and explanation dots are in them.
 *  It builds both again for each model. Line numbers and the deleted code Monaco adds as zones stay hidden. */
export function exposeZones(ed: monaco.editor.ICodeEditor) {
  const expose = () => {
    const margin = ed.getDomNode()?.querySelector('.margin')
    for (const part of margin?.children ?? []) if (!part.matches('.glyph-margin-widgets')) part.setAttribute('aria-hidden', 'true')
    margin?.removeAttribute('aria-hidden')
    const zones = ed.getDomNode()?.querySelector('.view-zones')
    for (const zone of zones?.children ?? []) if (zone.matches('.view-lines')) zone.setAttribute('aria-hidden', 'true')
    zones?.removeAttribute('aria-hidden')
  }
  ed.onDidChangeModel(expose)
  ed.onDidChangeViewZones(expose)
  // Monaco makes a zone as wide as its longest line and moves it with the code: our boxes keep to the part on screen (.zone-inner).
  const fit = () => {
    const { style } = ed.getContainerDomNode()
    style.setProperty('--zone-w', `${ed.getLayoutInfo().contentWidth}px`)
    style.setProperty('--zone-x', `${ed.getScrollLeft()}px`)
  }
  ed.onDidLayoutChange(fit)
  ed.onDidChangeModel(fit) // another file starts at its left edge, with no scroll event
  ed.onDidScrollChange((e) => e.scrollLeftChanged && fit())
  fit()
}

/** Monaco's hovers and messages, over everything: inside a file of one or two lines they would be cut off. */
export const overflow = { fixedOverflowWidgets: true, overflowWidgetsDomNode: h('div', { class: 'monaco-editor overflow-widgets' }) }
export const editorOptions = (file: ReviewFile): monaco.editor.IDiffEditorOptions => ({
  ...typography,
  ...overflow,
  originalAriaLabel: `${file.previousPath ?? file.path}, ${t('side.base')}`,
  // A deleted file's old code is in the modified editor (buildSides).
  modifiedAriaLabel: `${file.path}, ${t(fileStatus(file) === 'deleted' ? 'side.base' : 'side.head')}`,
  readOnly: true,
  domReadOnly: true,
  originalEditable: false,
  glyphMargin: true,
  folding: false,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  // The page scrolls, not each editor: the wheel passes through (sideways scrolling: see the host's wheel handler).
  scrollbar: { vertical: 'hidden', horizontal: 'auto', useShadows: false, alwaysConsumeMouseWheel: false, handleMouseWheel: false },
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
  // Monaco's own default leaves lines that only moved sideways without colours: only while they fold and none of the file's was opened.
  ignoreTrimWhitespace: foldForms !== 'off' && !hideForms && !(['indent', 'spaces'] as const).some(keptForm) && !spacesSeen.has(file.path),
  // Focus view folds quiet context; lines with a finding and rows of changed lines stay (see revealAnchors).
  hideUnchangedRegions: { enabled: focusMode, contextLineCount: 2, minimumLineCount: 3, revealLineCount: 20 }
})

function colorDiff(s: Section, file: ReviewFile, r: Review) {
  const base = { host: s.host, ...diffText('base', file.path, r) }
  const right = fileStatus(file) === 'deleted' ? base : { host: s.host, ...diffText('head', file.path, r) }
  diffSyntax(s.models!.original, s.sides.oldNos, base)
  diffSyntax(s.models!.modified, s.sides.newNos, right)
}

/** Gives a model another text by an edit of the lines that differ. */
function replaceLines(model: monaco.editor.ITextModel, text: string) {
  const [was, now] = [model.getValue().split('\n'), text.split('\n')]
  let start = 0
  while (start < was.length - 1 && start < now.length - 1 && was[start] === now[start]) start++
  let end = 0
  while (end < Math.min(was.length, now.length) - start - 1 && was[was.length - 1 - end] === now[now.length - 1 - end]) end++
  const last = was.length - end
  const by = now.length - was.length
  model.applyEdits([{ range: new monaco.Range(start + 1, 1, last, model.getLineMaxColumn(last)), text: now.slice(start, now.length - end).join('\n') }])
  return { from: start + 1, last, by }
}

type Lines = { startLineNumber: number; endLineNumberExclusive: number; delta(by: number): Lines }
type Span = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }
type Mapped = { original: Lines; modified: Lines; innerChanges?: { originalRange: Span; modifiedRange: Span }[]; constructor: Function }
type ShownDiff = { mappings: { lineRangeMapping: Mapped; constructor: Function }[]; movedTexts: unknown[]; identical: boolean; quitEarly: boolean; constructor: Function }

/** A mark can follow the same lines when both their numbers and text still match. An empty range
 *  sits between lines: both neighbours have to move together to keep the insertion point. */
function keptRanges(was: Nos, now: Nos, oldText: string, newText: string) {
  const old = oldText.split('\n'), text = newText.split('\n')
  const at = new Map(now.map((no, i) => [no, i + 1]))
  const lines = [0, ...old.map((line, i) => {
    const n = was[i] && at.get(was[i])
    return n && text[n - 1] === line ? n : undefined
  }), text.length + 1]
  return ({ startLineNumber: from, endLineNumberExclusive: to }: Lines) => {
    const start = lines[from]
    if (start === undefined) return
    const by = start - from
    if (from === to) return lines[from - 1] === start - 1 ? by : undefined
    for (let n = from + 1; n < to; n++) if (lines[n] !== n + by) return
    return by
  }
}

/** Shared lines came or went: the changes below move along in the same frame. Monaco itself leaves its colours, blank rows and removed lines at
 *  their old line numbers until its next diff, 200 ms after the last edit: while an edge of skipped lines is dragged they would never fit.
 *  It has no API for that, so this reaches into the vendored Monaco, here only. Where another version has other names, it says false and those 200 ms
 *  are back; the scene `gaps` fails then. */
function moveDiff(ed: monaco.editor.IStandaloneDiffEditor, old: ReturnType<typeof replaceLines>, now: ReturnType<typeof replaceLines>, forms?: { was: Sides; sides: Sides }): boolean {
  try {
    const state = (ed as unknown as { _diffModel: { get(): { _diff: { get(): ShownDiff | undefined; set(to: ShownDiff, tx: undefined): void } } } })._diffModel.get()._diff
    const diff = state.get()
    const above = (x: Mapped) => x.original.endLineNumberExclusive <= old.from && x.modified.endLineNumberExclusive <= now.from
    const below = (x: Mapped) => x.original.startLineNumber > old.last && x.modified.startLineNumber > now.last
    if (!diff || !forms && !diff.mappings.every((m) => above(m.lineRangeMapping) || below(m.lineRangeMapping))) return false
    const [keepOld, keepNew] = forms ? [
      keptRanges(forms.was.oldNos, forms.sides.oldNos, forms.was.original, forms.sides.original),
      keptRanges(forms.was.newNos, forms.sides.newNos, forms.was.modified, forms.sides.modified)
    ] : []
    const make = <T,>(like: T & { constructor: Function }, ...args: unknown[]) => Reflect.construct(like.constructor, args) as T
    const shift = (r: Span, by: number) => new monaco.Range(r.startLineNumber + by, r.startColumn, r.endLineNumber + by, r.endColumn)
    state.set(make(diff, diff.mappings.flatMap((m) => {
      const x = m.lineRangeMapping
      if (!forms && above(x)) return [m]
      const [left, right] = forms ? [keepOld!(x.original), keepNew!(x.modified)] : [old.by, now.by]
      if (left === undefined || right === undefined) return []
      return [make(m, make(x, x.original.delta(left), x.modified.delta(right), x.innerChanges?.map((c) => make(c, shift(c.originalRange, left), shift(c.modifiedRange, right)))))]
    }), diff.movedTexts, diff.identical, diff.quitEarly), undefined)
    return true
  } catch {
    return false
  }
}

// Monaco's normal budget is 5 s, before worker delivery and render.
const FORM_DIFF_WAIT = 7_000

function formDiff(s: Section, state: 'shown' | 'waiting' | 'retrying' | 'failed') {
  clearTimeout(s.formDiffTimer)
  s.host.classList.toggle('rediffing-forms', state !== 'shown')
  if (state === 'shown') s.host.classList.remove('stale-form-marks')
  if (s.formDiffNote || state === 'failed') {
    if (!s.host.hidden) holdDiff()
    if (s.formDiffNote?.contains(document.activeElement)) s.head.querySelector<HTMLElement>('.name')?.focus({ preventScroll: true })
    s.formDiffNote = state === 'failed' ? h('div', { class: 'hunk-head fail-note form-diff-note', role: 'alert' }, t('diff.marksUnavailable'), ' ',
      btn(t('action.retry'), { class: 'link' }, () => formDiff(s, 'retrying'))) : undefined
    s.drawHead?.()
    fitHeight(s, true)
  }
  if (state === 'shown' || state === 'failed') return
  s.formDiffTimer = window.setTimeout(() => {
    if (s.host.isConnected && s.host.classList.contains('rediffing-forms')) formDiff(s, state === 'waiting' ? 'retrying' : 'failed')
  }, FORM_DIFF_WAIT)
  if (state === 'retrying') {
    // A different budget asks Monaco to compare the same models again.
    s.formDiffLimit = s.formDiffLimit === 6_000 ? 5_000 : 6_000
    s.editor?.updateOptions({ maxComputationTime: s.formDiffLimit })
  }
}

/** What the text of a file depends on of its moved code. */
const endsSig = (ends: EndLook[] = []) => ends.map((x) => [x.out, x.open, x.title])
/** The numbers of folded lines, for their row: the last one too when there is room. */
const rowNos = ([from, to]: [number, number]) => (from === to ? `${from}` : `${from}–${`${from}${to}`.length > 6 ? '' : to}`)
/** The number of each line. */
function numbers(s: Section, side: 'old' | 'new', nos: Nos) {
  const rows = new Map(rowsIn(s, side, 1, Infinity).map(({ at, span }) => [at, rowNos(span[side])]))
  // Hidden lines: only those that are one line on both sides have an old number.
  if (side === 'old') for (const { at, span } of hiddenIn(s, 1, Infinity)) if (lineForLine(span)) for (let i = 0; i <= span.old[1] - span.old[0]; i++) rows.set(at + i, String(span.old[0] + i))
  return (n: number) => rows.get(n) ?? String(nos[n - 1] || '')
}

function updateEditor(s: Section, file: ReviewFile, r: Review, news: Set<string>, split: boolean, narrow: boolean, marks: DrawMarks[]) {
  if (s.behaviorWidgets) s.behaviorWidgets.key = ''
  const look = formLook(file)
  const moved = endsIn(file.path)
  const key = JSON.stringify([file.hunks, look.rows.map((x) => x.id), look.open && [...look.open].map((x) => x.id), look.hidden.map((x) => x.id), moved, endsSig(look.ends), gapSig(file)])
  const changedForms = (s.forms?.length ?? 0) !== look.rows.length || s.openForms?.size !== look.open?.size
    || s.forms?.some((x, i) => x.id !== look.rows[i].id)
    || (s.hidden?.length ?? 0) !== look.hidden.length || s.hidden?.some((x, i) => x.id !== look.hidden[i].id)
    || [...s.openForms ?? []].some((span) => !look.open?.has(span)) || JSON.stringify(endsSig(s.ends)) !== JSON.stringify(endsSig(look.ends))
  if (s.key !== key) (s.forms = look.rows, s.openForms = look.open, s.hidden = look.hidden, s.moved = moved, s.ends = look.ends)
  s.formWait = look.wait
  s.gaps = lookOf(file)
  if (!s.editor) {
    const uri = (side: string, path = file.path) => monaco.Uri.parse(`review-${side}:/${path.split('/').map(encodeURIComponent).join('/')}${path === file.path ? '' : '?' + encodeURIComponent(file.path)}`)
    s.key = key
    s.sides = buildSides(shownFile(file))
    // Models start with their text, so the first diff Monaco computes is the real one.
    s.models = { original: monaco.editor.createModel(s.sides.original, undefined, uri('original', file.previousPath)), modified: monaco.editor.createModel(s.sides.modified, undefined, uri('modified')) }
    colorDiff(s, file, r)
    s.editor = monaco.editor.createDiffEditor(s.host, { ...editorOptions(file), renderSideBySide: split, compactMode: narrow, useInlineViewWhenSpaceIsLimited: false, theme: 'orca' })
    counts.editors++
    exposeZones(s.editor.getOriginalEditor())
    exposeZones(s.editor.getModifiedEditor())
    keepMoves(s, file.path)
    copyCodeOnly(s.editor.getModifiedEditor())
    s.editor.setModel(s.models)
    repaintDeleted(s.editor, s.models.original, () => !!s.split)
    s.host.append(s.layer)
    const sideways = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || (e.target as Element).closest('.peekview-widget, .line-history')) return
      e.preventDefault()
      for (const side of [s.editor!.getModifiedEditor(), s.editor!.getOriginalEditor()]) side.setScrollLeft(side.getScrollLeft() + e.deltaX)
    }
    s.host.addEventListener('wheel', sideways, { passive: false })
    const ed = s.editor
    const mod = ed.getModifiedEditor()
    s.deco = { original: ed.getOriginalEditor().createDecorationsCollection(), modified: mod.createDecorationsCollection() }
    let fitFrame = 0
    const fit = () => {
      // Content-size changes can fire inside Monaco's zone and decoration transactions.
      fitFrame ||= requestAnimationFrame(() => {
        fitFrame = 0
        if (s.editor !== ed || sections.get(file.path) !== s) return
        layTwins(s) // lines can wrap to other rows now
        fitHeight(s)
        // A new diff can line the sides up so that the other side's end is the lower one: what stands under it goes there.
        if (s.lows?.some(({ own, other, low }) => isLower(own, other, ...steps(s)) !== low)) {
          if (!restore) holdDiff()
          s.sig = undefined
          redrawFile(file.path)
        }
      })
    }
    ed.getOriginalEditor().onDidContentSizeChange(fit)
    mod.onDidContentSizeChange(fit)
    const positionBehavior = () => {
      updateBehaviorPositions()
      placeColumns(s)
      fitBehaviorBox(s)
      scrollRowBars(s)
    }
    mod.onDidLayoutChange(positionBehavior)
    mod.onDidScrollChange(positionBehavior)
    ed.getOriginalEditor().onDidLayoutChange(positionBehavior)
    ed.getOriginalEditor().onDidScrollChange(positionBehavior)
    ed.onDidUpdateDiff(() => {
      const opening = !s.diffed && !s.split && current()?.file === file.path && performance.now() < settleUntil
      s.diffed = true
      s.stale = false
      if (s.refold) {
        const { sides, lines } = s.refold
        s.refold = undefined
        // Monaco takes every line of a new text as unfolded by the person, also for a later Focus view.
        foldAll(ed)
        if (focusMode) unfold(ed, sameShared(sides, s.sides, lines))
        syncScroll(s) // folded, the code was too short for its place
      }
      // At once, not in the next frame: an edge that is dragged would be measured with its lines folded away.
      if (focusMode && s.folds) unfold(ed, foldedBeyond(ed, s.folds))
      s.folds = undefined
      layTwins(s)
      positionBehavior()
      if (opening) queueMicrotask(() => {
        if (s.editor !== ed || s.stale || restore || holdZone || farTravelActive() || performance.now() >= settleUntil) return
        // Monaco inserts deleted rows after its diff notification. Settle the card in that paint.
        fitHeight(s, true)
        scrollToCurrent('auto')
        syncScroll(s)
        mod.render(true)
      })
      if (s.host.classList.contains('rediffing-forms')) queueMicrotask(() => {
        if (s.editor !== ed || s.stale) return
        ed.getOriginalEditor().render(true)
        mod.render(true)
        if (restore?.anchor) putBack() // The comparison can move the held row before the next frame.
        formDiff(s, 'shown')
      })
      requestAnimationFrame(() => { if (s.editor === ed) revealAnchors(s, file.path) })
      fit()
    })
    s.host.addEventListener('pointerover', (e) => { // before the page's tooltip looks for a title (tip.tsx)
      const target = e.target as HTMLElement
      const mark = inlineMark(target, file.path)
      if (review && mark) target.title = markTitle(review, mark)
    })
    let pressedMark: { mark: SelectionExplanation; x: number; y: number } | undefined
    s.host.addEventListener('pointerdown', (e) => {
      const mark = e.button === 0 && inlineMark(e.target as HTMLElement, file.path)
      pressedMark = mark ? { mark, x: e.clientX, y: e.clientY } : undefined
    }, true)
    s.host.addEventListener('pointerup', (e) => {
      const press = pressedMark
      pressedMark = undefined
      if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 3 || beforePress(e)) return
      requestAnimationFrame(() => press.mark.question ? openSelectionAnswer(press.mark) : cursor?.reopenExplanation(press.mark))
    }, true)
    mod.onMouseDown((e) => {
      // A send button in a card is left to its click, which makes the press again: a redraw here would take the button, and no click would come.
      if (!(e.event.browserEvent.target as Element).closest('[data-send]') && beforePress(e.event.browserEvent)) return
      const line = e.target.position?.lineNumber
      if (!line) return
      const no = s.sides.newNos[line - 1]
      if (e.target.type === 2 || e.target.type === 3) {
        const hit = review?.findings.find((f) => f.file === file.path && f.line === no)
        if (hit) return focusFinding(hit.id, false)
      }
      if (no) setCurrentLine({ file: file.path, line: no })
    })
    s.host.addEventListener('click', (e) => noteRemoved(file.path, e, () => mod.focus()))
    commentWidget(s, file.path, mod, 'new')
    commentWidget(s, file.path, ed.getOriginalEditor(), 'old')
    plusGutter(s, file.path, mod, 'new')
    plusGutter(s, file.path, ed.getOriginalEditor(), 'old')
  }
  const ed = s.editor
  if (s.key !== key) {
    s.key = key
    const sides = buildSides(shownFile(file))
    const changed = s.sides.original !== sides.original || s.sides.modified !== sides.modified
    const replaced = s.drawn !== file.hunks
    const pendingForms = changedForms || s.host.classList.contains('rediffing-forms')
    if (changed && (pendingForms || replaced)) formDiff(s, 'waiting')
    if (!replaced) {
      // Only rows or gaps opened or closed, or code found moved: the code around them keeps its colours meanwhile.
      const was = s.sides
      s.sides = sides
      if (changed) { // else Monaco compares nothing anew
        const right = !s.stale || s.along
        const [old, now] = [replaceLines(s.models!.original, s.sides.original), replaceLines(s.models!.modified, s.sides.modified)]
        s.along = right && moveDiff(ed, old, now, pendingForms ? { was, sides } : undefined)
        if (pendingForms) s.host.classList.toggle('stale-form-marks', !s.along)
        s.stale = true // last: moving it counts as a diff to its listeners, but what holds the code in place (main.ts) waits for the real one
      }
    } else {
      if (changed) s.host.classList.add('stale-form-marks')
      s.along = false
      s.stale = true
      s.refold ??= { sides: s.sides, lines: focusMode ? unfolded(ed) : [] }
      s.sides = sides
      s.models!.original.setValue(s.sides.original)
      s.models!.modified.setValue(s.sides.modified)
      if (lastPlus?.path === file.path) lastPlus = undefined // its number can be another line now
    }
  }
  const sides = s.sides
  colorDiff(s, file, r)
  ed.updateOptions({ ...editorOptions(file), renderSideBySide: split, compactMode: narrow })
  revealAnchors(s, file.path)
  ed.getOriginalEditor().updateOptions({ lineNumbers: numbers(s, 'old', sides.oldNos), tabIndex: split ? 0 : -1 }) // unified hides it
  ed.getModifiedEditor().updateOptions({ lineNumbers: numbers(s, 'new', sides.newNos) })
  const turned = s.split !== split
  s.split = split
  s.narrow = narrow
  decorate(s, file.path, r, news, marks)
  const original = ed.getOriginalEditor(), modified = ed.getModifiedEditor()
  const before = split ? [original.getContentHeight(), modified.getContentHeight()] as const : undefined
  placeZones(s, file.path, r)
  // A shorter pane can clamp Monaco's scroll while the track still includes stale filler from the other pane.
  // Between Split and Unified, Monaco's old room for a card and ours (besides) would both be drawn, or neither.
  let aligned = false
  // Beside a deleted line there is only filler: until Monaco makes it taller, the line being read has not moved yet and cannot be kept in place.
  const grown = before && [original.getContentHeight() - before[0], modified.getContentHeight() - before[1]]
  if (turned || grown && (grown[0] !== grown[1] || grown[0]! < 0)) {
    aligned = ed.flushViewZoneAlignment() && !!s.diffed && !s.stale
  }
  fitHeight(s, aligned)
  syncScroll(s) // fitHeight puts it off while one side is longer
}

// ---- The code a thread without a line was written on (the conversation tab, at full width): one small read-only diff editor each ----
type Snip = { el: HTMLElement; view: Parameters<HubHost['snippet']>[1]; editor?: monaco.editor.IStandaloneDiffEditor; models?: { original: monaco.editor.ITextModel; modified: monaco.editor.ITextModel }; opts?: string }
/** By thread id: the element (and its editor) is the same node across renders, so it is not rebuilt each time. */
const snips = new Map<string, Snip>()
/** Its rows and a sideways scroll bar (12 px in Monaco), needed or not: drawn or drawn again, it takes the same room and moves nothing. */
const snipRoom = (view: Snip['view']) => (view.file.hunks![0].lines.length + 1) * lineHeight() + 12
export const snipsShown = new Set<string>()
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

export function snippet(id: string, view: Snip['view']): HTMLElement {
  snipsShown.add(id)
  let sn = snips.get(id)
  if (sn && JSON.stringify(sn.view) !== JSON.stringify(view)) {
    disposeSnip(id, sn)
    sn = undefined
  }
  if (!sn) {
    sn = { el: h('div', { class: 'host gh-snip', 'data-snip': id, role: 'group', 'aria-label': t('gh.originalHunk') }), view }
    sn.el.style.height = `${snipRoom(view)}px` // a placeholder until it is drawn
    snips.set(id, sn)
    snipSeen.observe(sn.el)
  }
  sn.view = view
  sn.el.setAttribute('aria-label', t('gh.originalHunk'))
  if (sn.editor) drawSnip(id, sn)
  return sn.el
}

function drawSnip(id: string, sn: Snip) {
  const sides = buildSides(sn.view.file)
  if (!sn.editor) {
    const uri = (side: string) => monaco.Uri.parse(`snip-${side}:/${encodeURIComponent(id)}/${encodeURI(sn.view.file.path)}`)
    sn.models = { original: monaco.editor.createModel(sides.original, undefined, uri('original')), modified: monaco.editor.createModel(sides.modified, undefined, uri('modified')) }
    diffSyntax(sn.models.original, sides.oldNos)
    diffSyntax(sn.models.modified, sides.newNos)
    sn.editor = monaco.editor.createDiffEditor(sn.el, { ...editorOptions(sn.view.file), glyphMargin: false, hideUnchangedRegions: { enabled: false }, automaticLayout: true, theme: 'orca' })
    sn.editor.setModel(sn.models)
    repaintDeleted(sn.editor, sn.models.original, () => false)
    const ed = sn.editor
    // The panel scrolls, not the editor; a sideways wheel scrolls its overflowing lines (as the file diffs do).
    sn.el.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      for (const side of [ed.getModifiedEditor(), ed.getOriginalEditor()]) side.setScrollLeft(side.getScrollLeft() + e.deltaX)
    }, { passive: false })
    const fit = () => (sn.el.style.height = `${Math.max(snipRoom(sn.view), ed.getModifiedEditor().getContentHeight())}px`)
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
  const opts = JSON.stringify([typography, locale()])
  if (sn.opts !== opts) {
    sn.opts = opts
    // A few lines, unwrapped: one column.
    sn.editor.updateOptions({ ...editorOptions(sn.view.file), wordWrap: 'off', glyphMargin: false, hideUnchangedRegions: { enabled: false }, renderSideBySide: false })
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
export function sweepSnips() {
  // The wide thread stays on screen while the new head's conversation loads.
  for (const [id, sn] of snips) if (!snipsShown.has(id) && !sn.el.closest('.wide:not([hidden])')) disposeSnip(id, sn)
}

/** The code the person went to by keyboard (Tab or arrows, no click since), until they leave it or move to another finding.
 *  Only there the caret shows (`data-caret`) and C comments on its line. */
let keyed: { ed: monaco.editor.ICodeEditor; at: string | undefined; comment: () => void } | undefined
let pressed = '' // the last key, '' after a click: Tab brings the focus, a movement key the caret; Escape and select all are no such move
let backToLine: { box: unknown; go: () => void } | undefined // to the line C was pressed on, once the box it opened is closed
function setKeyed(next?: typeof keyed) {
  keyed?.ed.getDomNode()?.removeAttribute('data-caret')
  keyed = next
  next?.ed.getDomNode()?.setAttribute('data-caret', '')
}
addEventListener('keydown', (e) => void (pressed = e.key === 'Tab' && (e.metaKey || e.ctrlKey || e.altKey) ? '' : e.key), true)
addEventListener('pointerdown', () => ((pressed = ''), setKeyed()), true)
/** How each code editor opens the history of the lines selected in it, or of the one the caret is on. */
const historyFrom = new WeakMap<monaco.editor.ICodeEditor, () => void>()
/** The same for the code the person is in, by its key. */
export const lineHistory = () => {
  if (noteHistory()) return
  const ed = walk ? undefined : [...sections.values()].flatMap((s) => s.editor ? [s.editor.getModifiedEditor(), s.editor.getOriginalEditor()] : []).find((x) => x.hasTextFocus())
  if (ed) historyFrom.get(ed)?.()
  else flash(t('history.pickLine'), 3000)
}
/** What C does in that code; undefined anywhere else. */
export const lineComment = () => (keyed && !walk && keyed.at === currentId && keyed.ed.hasTextFocus() ? keyed.comment : undefined)
const lastLine = (sel: monaco.editor.ISelection) => (sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber)

/** The last line of a selection that is one of the file: the title of moved code and a line dropped on its way have none (0). */
const lastCode = (sel: monaco.editor.ISelection, nos: Nos) => {
  let end = lastLine(sel)
  while (end > sel.startLineNumber && nos[end - 1] === 0) end--
  return end
}

/** Lucide message-square, circle-question-mark and history (ISC). */
const SEL_ICONS = {
  comment: '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>',
  ask: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'
}
export const selIcon = (icon: keyof typeof SEL_ICONS) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SEL_ICONS[icon]}</svg>`
/** Whether GitHub's diff has these lines: not where the person opened lines it skips. */
const inDiff = (path: string, anchor: LineAnchor) => !!review?.files.some((f) => f.path === path && showsAnchor(f, anchor))
/** A selection of lines gets its buttons at its end: a GitHub comment on those lines (pending review; only with GitHub), Ask, and the lines' history.
 *  The modified side is RIGHT (a deleted file's one editor shows the old side: LEFT); split's left is LEFT. */
function commentWidget(s: Section, path: string, ed: monaco.editor.ICodeEditor, view: 'new' | 'old') {
  const node = h('div', { class: 'gh-sel' })
  let shown = false
  let opening = false
  let pos: monaco.editor.IContentWidgetPosition | null = null
  const widget: monaco.editor.IContentWidget = { getId: () => `gh-sel-${view}-${path}`, getDomNode: () => node, getPosition: () => pos }
  let release: (() => void) | undefined
  let opened = 0
  let place = 0
  let put: ((stay?: boolean) => void) | undefined
  /** Puts the buttons in the first of their places where they are in sight. `stay`: only when they no longer are. */
  const placeTools = (sel: monaco.editor.ISelection, end: number) => {
    const { EXACT, BELOW, ABOVE } = monaco.editor.ContentWidgetPositionPreference
    const last = { lineNumber: end, column: ed.getModel()?.getLineMaxColumn(end) ?? 1 }
    const tail = sel.endLineNumber > end ? last : { lineNumber: end, column: sel.endColumn }
    const start = { lineNumber: sel.startLineNumber, column: sel.startColumn }
    // The buttons can straddle two rows. If a view zone blocks them above the selection, try the two lines before it.
    const above = [start, ...[1, 2].filter((back) => back < start.lineNumber).map((back) => ({ lineNumber: start.lineNumber - back, column: 1 }))]
    const places = [[last, EXACT], [tail, BELOW], ...above.map((position) => [position, ABOVE] as const), [last, EXACT]] as const
    const edge = places.length - 1
    place = 0
    return (stay = false) => {
      const frame = ed.getDomNode()!.getBoundingClientRect()
      const { contentLeft, contentWidth } = ed.getLayoutInfo()
      const { top: viewTop, height } = roomIn(s, true)
      const left = frame.left + contentLeft
      const right = left + contentWidth
      const top = Math.max(viewTop, frame.top)
      const bottom = Math.min(viewTop + height, frame.bottom)
      const inSight = () => {
        const box = (node.firstElementChild ?? node).getBoundingClientRect()
        if (!box.width || box.left < left || box.right > right || box.top < top || box.bottom > bottom) return false
        // The pane clips the whole row at its edges. Hit tests inside it catch cards and deleted lines.
        const { pointerEvents } = node.style
        node.style.pointerEvents = ''
        const reached = [box.left + 1, box.left + box.width / 2, box.right - 1].every((x) => [0.25, 0.75].every((part) => node.contains(document.elementFromPoint(x, box.top + box.height * part))))
        node.style.pointerEvents = pointerEvents
        return reached
      }
      const was = place
      if (stay) {
        if (inSight()) return
        const first = ed.getScrolledVisiblePosition(start)
        const last = ed.getScrolledVisiblePosition(tail)
        if (!first || !last || frame.top + first.top >= bottom || frame.top + last.top + last.height <= top) return
      }
      const lay = (at: number) => {
        place = at
        const [position, preference] = places[at]!
        pos = { position, preference: [preference] }
        node.classList.toggle('over', at > 0)
        // Monaco keeps an EXACT widget where the text ends, also out of sight: pull it back to the edge.
        const text = at === edge ? ed.getScrolledVisiblePosition(last) : null
        node.style.marginLeft = text ? `${Math.max(contentLeft, Math.min(text.left, contentLeft + contentWidth - node.offsetWidth)) - text.left}px` : ''
        ed.layoutContentWidget(widget)
        ed.render()
      }
      const startTop = ed.getTopForPosition(start.lineNumber, start.column)
      const found = places.some(([position], at) => {
        if (stay && at === was) return false
        // A comment box or wrapped rows can be between the lines: no farther than two lines and one removed row.
        if (startTop - ed.getTopForPosition(position.lineNumber, position.column) > 3 * lineHeight()) return false
        lay(at)
        return inSight()
      })
      const fallback = was || edge
      if (!found && place !== fallback) lay(fallback)
      updateBehaviorPositions()
    }
  }
  let placeFrame = 0
  const keepInSight = () => {
    if (shown) placeFrame ||= requestAnimationFrame(() => {
      placeFrame = 0
      if (shown) put?.(true)
    })
  }
  addEventListener('resize', keepInSight)
  const hide = () => {
    cancelAnimationFrame(placeFrame)
    placeFrame = 0
    if (shown) {
      ed.removeContentWidget(widget)
      updateBehaviorPositions()
    }
    shown = false
    dropSlot(node)
    if (buttonsEd === ed) drawButtons = keepSelectionInSight = undefined
  }
  ;(s.selectionTools ??= []).push(() => {
    removeEventListener('resize', keepInSight)
    release?.()
    clearTimeout(opened)
    hide()
    if (buttonsEd === ed) buttonsEd = undefined
    if (codeSel?.ed === ed) codeSel = undefined
    if (tookEd === ed) tookEd = undefined
  })

  /** The person is in this editor: its file is the one in view, and its selection (none: none) the one ? is about. */
  const take = (sel: monaco.editor.ISelection | null) => {
    codeSel = undefined
    tookEd = ed
    if (!sel) return
    const nos = view === 'new' ? s.sides.newNos : s.sides.oldNos
    const end = lastCode(sel, nos)
    setCurrentLine({ file: path, line: nos[end - 1] || currentLine?.line || 1 })
    if (!review || walk || sel.isEmpty()) return
    const side: DiffSide = view === 'old' || s.section.classList.contains('deleted') ? 'LEFT' : 'RIGHT'
    const anchor = rangeAnchor(nos.slice(sel.startLineNumber - 1, end), side)
    if (typeof anchor !== 'string') codeSel = { ed, at: currentId, path, open: () => (cursor?.askedSelection(), openBox(s, path, view, sel.startLineNumber, end, anchor, 'ask')) }
    return { anchor, end }
  }
  /** The end of the selection that the person moves stays where it is on screen while lines open above it (`no`: its number then). */
  const hold = (line: number, no?: number, before?: monaco.editor.ISelection) => {
    const track = s.track.getBoundingClientRect().top
    const y = track + ed.getTopForLineNumber(line)
    const { top, height } = roomIn(s, true)
    // By these keys the page follows the caret past an edge (byKey), and any hold would take that back.
    if (/^(Arrow|Home|End|Page)/.test(pressed)) {
      if (y < top || y + lineHeight() > top + height) return
    } else if (before) {
      // Select All extends the selection to the end of the file. Keep the caret's wrapped row if it was visible.
      const { positionLineNumber: line, positionColumn: column } = before
      const read = track + ed.getTopForPosition(line, column)
      return holdDiff(read >= top && read + lineHeight() <= top + height ? { s, view, line, column } : undefined)
    }
    holdDiff(y >= top && y < top + height ? { s, view, line, no } : undefined)
  }
  /** The rows of formatting changes in the selection open, and it goes on over their lines. */
  const openSelected = (source: string, before?: monaco.editor.ISelection) => {
    const sel = ed.getSelection()
    const model = ed.getModel()
    if (!sel || !model) return
    const end = lastLine(sel)
    const down = sel.positionLineNumber === sel.endLineNumber && sel.positionColumn === sel.endColumn
    const rows = standIns(s, view, sel.startLineNumber, end)
    if (!rows.length) return
    const all = sel.startLineNumber === 1 && sel.startColumn === 1 && sel.endLineNumber === model.getLineCount()
      && sel.endColumn === model.getLineMaxColumn(sel.endLineNumber)
    hold(sel.positionLineNumber, rows.find((x) => x.at === sel.positionLineNumber)?.span?.[view][down ? 1 : 0], all ? before : undefined)
    const at = openRows(s, path, view, sel.startLineNumber, end)!
    const [from, to] = [at({ lineNumber: sel.startLineNumber, column: sel.startColumn }), at({ lineNumber: sel.endLineNumber, column: sel.endColumn }, end === sel.endLineNumber)]
    const [start, here] = down ? [from, to] : [to, from]
    // Over a row of one line it is the selection that was there, and Monaco would tell nobody.
    ed.setPosition(here)
    ed.setSelection({ selectionStartLineNumber: start.lineNumber, selectionStartColumn: start.column, positionLineNumber: here.lineNumber, positionColumn: here.column }, source)
  }
  /** Who last changed the line the person's caret is on, at its end. */
  const noted = (sel: monaco.editor.ISelection | null) => {
    const at = sel?.isEmpty() ? sel.positionLineNumber : 0
    const line = (view === 'new' ? s.sides.newNos : s.sides.oldNos)[at - 1]
    const side = view === 'old' || s.section.classList.contains('deleted') ? 'LEFT' : 'RIGHT'
    noteLine(!line ? undefined : { path, anchor: { side, line }, s, ed, view, at }, () => ed.focus())
  }
  // A press where the caret of this editor already was moves no selection.
  ed.onMouseUp((e) => e.target.position?.lineNumber === ed.getPosition()?.lineNumber && noted(ed.getSelection()))
  // Not when the window comes back to the editor it left: the person may have moved on with J since.
  ed.onDidFocusEditorText(() => void (ed !== tookEd && take(ed.getSelection())))
  ed.onDidBlurEditorText(() => void (document.hasFocus() && (tookEd = undefined))) // left for another place on the page, not with the window
  ed.onDidScrollChange((e) => void (e.scrollLeftChanged && keepInSight()))
  ed.onDidLayoutChange(keepInSight)
  ed.onDidChangeCursorSelection((e) => {
    const sel = e.selection
    const over = e.source !== 'api' && !sel.isEmpty() && standIns(s, view, sel.startLineNumber, lastLine(sel)).length > 0
    // 'modelChange': the rows were folded again under a selection. Code moves under no pressed pointer.
    if (over && !opening && e.source !== 'modelChange') {
      opening = true
      const before = e.source === 'keyboard' ? e.oldSelections?.[0] : undefined
      const go = () => {
        release?.()
        // Keep the pre-selection caret and cancel the deferred opening if its editor is removed.
        opened = window.setTimeout(() => (openSelected(e.source, before), (opening = false)))
      }
      release = () => {
        for (const type of ['pointerup', 'pointercancel']) removeEventListener(type, go, true)
        release = undefined
      }
      if (e.source !== 'mouse') go()
      else for (const type of ['pointerup', 'pointercancel']) addEventListener(type, go, true)
    }
    // The next key comes before Monaco has laid out the removed lines of a row that just opened.
    if (!over && !opening && e.source === 'keyboard' && endedHold) hold(sel.positionLineNumber)
    if (e.source !== 'api') noted(e.source === 'modelChange' ? null : sel)
    const at = over || e.source === 'api' ? undefined : take(sel)
    if (!at) {
      if (shown) hide()
      if (codeSel?.ed === ed) codeSel = undefined
      return
    }
    const { anchor, end } = at
    // One selection has the buttons, this one: the one before it, in another file or on the other side, is cleared.
    const previous = buttonsEd !== ed ? buttonsEd : undefined
    const before = previous?.getPosition()
    buttonsEd = ed
    keepSelectionInSight = keepInSight
    if (typeof anchor === 'string') drawButtons = undefined, drawSlot(node, jsx('span', { className: 'gh-sel-why' }, t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff')))
    else {
      const open = (action?: 'ask') => () => {
        if (action) cursor?.askedSelection()
        hide()
        openBox(s, path, view, sel.startLineNumber, end, anchor, action)
      }
      drawButtons = () => drawSlot(node, jsx(SelectionTools, {
        comment: hub.active() && inDiff(path, anchor) ? open() : undefined,
        ask: open('ask'),
        history: hasHistory(path) ? () => { hide(); historyFrom.get(ed)?.() } : undefined
      }))
      drawButtons()
    }
    if (!shown) ed.addContentWidget(widget), (shown = true)
    // A drag goes through the buttons. Monaco also reports a double tap as mouse input, after pointerup.
    if (e.source === 'mouse' && pointerPressed && node.style.pointerEvents !== 'none') {
      node.style.pointerEvents = 'none'
      const dropped = () => {
        node.style.pointerEvents = ''
        for (const type of ['pointerup', 'pointercancel']) removeEventListener(type, dropped, true)
        if (shown) put?.()
      }
      for (const type of ['pointerup', 'pointercancel']) addEventListener(type, dropped, true)
    }
    put = placeTools(sel, end)
    put()
    if (before) previous!.setPosition(before)
  })
}

/** The code selection the inline box would open on (? opens it, like the selection's button), only while it is what the
 *  person looks at: the finding it was made on (`at`) still current, its file the one in view, and no walkthrough open. */
let tookEd: monaco.editor.ICodeEditor | undefined // the code editor the person was in last
/** The newest selection's buttons again, with the key they name now. */
export let drawButtons: (() => void) | undefined
let keepSelectionInSight: (() => void) | undefined
let buttonsEd: monaco.editor.ICodeEditor | undefined // the last selection to clear, even after its buttons hide
export let codeSel: { ed: monaco.editor.ICodeEditor; at: string | undefined; path: string; open: () => void } | undefined
/** Whether ? is about that selection: its editor has the keyboard, and the person has not moved on to another finding or file. */
export const selHere = () =>
  !!codeSel && !walk && codeSel.ed.hasTextFocus() && codeSel.at === currentId && codeSel.path === (currentLine?.file ?? current()?.file) && !!codeSel.ed.getModel() && !codeSel.ed.getSelection()?.isEmpty()
const hub_canAsk = () => !!(walk ? review?.findings.some((x) => x.id === walk!.id) : current())
/** The inline box under the last selected line: GitHub comment / review comment, or 질문 about these lines. */
function openBox(s: Section, path: string, view: 'new' | 'old', from: number, to: number, anchor: LineAnchor, action?: 'ask', extend = false) {
  const model = view === 'new' ? s.models!.modified : s.models!.original
  const nos = view === 'new' ? s.sides.newNos : s.sides.oldNos
  while (nos[to - 1] === 0) to-- // the title of moved code, or a line dropped on its way
  const text = codeOf(model.getLinesContent(), codeNos(s, view === 'old'), { startLineNumber: from, startColumn: 1, endLineNumber: to, endColumn: model.getLineMaxColumn(to) })
  const side = anchor.side === 'LEFT' ? 'old' : 'new'
  const line = anchor.startLine ?? anchor.line
  const endLine = anchor.line
  const quote = quoteOf({ how: 'drag', where: 'code', text, path, line, endLine, side })
  const endCol = model.getLineMaxColumn(to)
  // A question about opened lines is a card only: a mark is for lines of the diff.
  const selection = action === 'ask' && review && inDiff(path, anchor) && (endCol > 1 || line !== endLine)
    ? { path, side, line, endLine, col: 1, endCol, head: selectionHead(review), baseRevision: side === 'old' ? selectionBase(review) : undefined, code: text } as const
    : undefined
  if (side === 'new' && openNew(s, path, line, endLine)) holdDiff({ s, view, line: to, no: endLine })
  hub.compose(path, anchor, undefined, quote, action, extend, selection)
}

/** GitHub's gutter "+": hover a line for the button, press and drag over lines of one side and one hunk,
 *  release to open the inline box under the last one; shift-press another "+" extends from the last start. */
let lastPlus: { path: string; view: 'new' | 'old'; no: number } | undefined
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
    const ok = l && usable() && nos()[l - 1] ? l : 0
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
  const paint = (lo: number, hi: number) => {
    drag.set([{ range: new monaco.Range(lo, 1, hi, 1), options: { isWholeLine: true, className: 'gh-range ghr-composer', marginClassName: 'gh-range gh-range-edge ghr-composer' } }])
  }
  /** For a drag, a row of formatting changes is code like the lines around it. */
  const through = () => nos().map((no, i) => no ?? (rowsIn(s, view, i + 1, i + 1).length ? 0 : undefined))
  const finish = (lo: number, hi: number, start: number, extend: boolean) => {
    if (standIns(s, view, lo, hi).length) holdDiff({ s, view, line: start })
    const at = openRows(s, path, view, lo, hi)
    if (at) [lo, hi, start] = [at({ lineNumber: lo, column: 1 }).lineNumber, at({ lineNumber: hi, column: 1 }, true).lineNumber, at({ lineNumber: start, column: 1 }, start === hi).lineNumber]
    const anchor = rangeAnchor(nos().slice(lo - 1, hi), side())
    if (typeof anchor === 'string') return flash(t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff'), 3000)
    const posts = hub.active() && inDiff(path, anchor)
    if (hub.active() && !posts) flash(t('gap.noComment'), 5000)
    if (extend && !posts) return // the comment being written stays with its lines
    lastPlus = { path, view, no: nos()[start - 1]! }
    openBox(s, path, view, lo, hi, anchor, posts ? undefined : 'ask', extend)
  }
  /** Goes back to the selection, or to the next visible line at its place once the code is gone. */
  const wayBack = (box?: Composer) => {
    const sel = ed.getSelection()!
    const end = lastCode(sel, nos())
    const no = nos()[end - 1]
    const anchor = box?.anchor
    if (box && no) {
      const file = anchor && review?.files.find((f) => f.path === path)
      // Opened gaps close on a new diff, so remember their lines while the question is on them.
      const shown = file && anchor && !showsAnchor(file, anchor) ? openedFile(file) : undefined
      composerReturns.set(box, { side: side(), line: anchor?.line ?? no, shown })
    }
    return () => {
      if (!ed.getModel()) return
      const fallback = (box && composerReturns.get(box)?.line) ?? no
      const last = box?.anchor?.line ?? (!anchor && fallback === no ? no : undefined)
      const at = last === undefined ? 0 : nos().indexOf(last) + 1
      const by = at - end
      if (at) ed.setSelection({ ...sel, selectionStartLineNumber: sel.selectionStartLineNumber + by, positionLineNumber: sel.positionLineNumber + by })
      else ed.setPosition({ lineNumber: placeLine({ newNos: nos() }, { no: last ?? fallback }) ?? end, column: 1 })
      ed.focus()
      byKey()
    }
  }
  /** The caret on a hidden line of the old side: the line itself comes back first. */
  const uncover = () => {
    const at = ed.getPosition()
    if (view === 'new' || !at || !hiddenIn(s, at.lineNumber, at.lineNumber).length) return
    ed.setPosition(openRows(s, path, view, at.lineNumber, at.lineNumber)!(at))
  }
  const comment = () => {
    if (usable()) uncover()
    const sel = ed.getSelection()
    if (!sel || !usable()) return
    const [from, to] = [sel.startLineNumber, lastCode(sel, nos())]
    if (from === to && !nos()[from - 1]) return // a hunk header has no "+" either
    const before = hub.box()
    finish(from, to, from, false)
    const box = hub.box()
    if (box && box !== before) backToLine = { box, go: wayBack(box) }
  }
  historyFrom.set(ed, () => {
    uncover()
    const sel = ed.getSelection()
    if (!sel) return
    const anchor = rangeAnchor(nos().slice(sel.startLineNumber - 1, lastCode(sel, nos())), side())
    if (typeof anchor === 'string') return flash(t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff'), 3000)
    openHistory(path, anchor, wayBack())
  })
  let followed: number | undefined // where the page was once it had followed the caret
  /** The page scrolls, not the editor: it follows the caret. */
  const follow = (was?: typeof showing) =>
    requestAnimationFrame(() => {
      const at = ed.getPosition()
      // Something opened since then goes into view itself: following the caret would void its request, and its focus.
      if (!at || keyed?.ed !== ed || (showing && showing !== was)) return
      const { top, height } = roomIn(s, true)
      const y = s.track.getBoundingClientRect().top + ed.getTopForPosition(at.lineNumber, at.column) - top
      const by = Math.min(0, y) || Math.max(0, y + lineHeight() - height)
      if (by) {
        cancelFarTravel()
        diffEl.scrollTop += by
      }
      followed = diffEl.scrollTop
      syncScroll(s)
    })
  const byKey = () => {
    setKeyed({ ed, at: currentId, comment })
    follow(showing)
  }
  // The removed lines of a row the keys opened can come after the last key and push the caret out. Not once the page was scrolled since.
  s.editor!.onDidUpdateDiff(() => keyed?.ed === ed && diffEl.scrollTop === followed && follow())
  ed.onDidFocusEditorText(() => pressed === 'Tab' && byKey())
  ed.onDidBlurEditorText(() => document.hasFocus() && keyed?.ed === ed && setKeyed())
  let caretLine = ed.getPosition()?.lineNumber
  ed.onDidChangeCursorSelection((e) => {
    const line = e.selection.positionLineNumber
    if (line !== caretLine && (e.source === 'keyboard' || e.source === 'mouse')) leaveReadingPlace()
    if (e.source === 'keyboard') /^(Arrow|Home|End|Page)/.test(pressed) && byKey()
    else if (keyed?.ed === ed) setKeyed() // moved by code (new text): not a line the person chose
    caretLine = line
  })
  const press = (e: PointerEvent | MouseEvent) => {
    if (e.button !== 0 || !(e.target as Element | null)?.closest?.('.gh-plus')) return
    e.preventDefault()
    e.stopPropagation()
    if (e.type !== 'pointerdown' || beforePress(e)) return
    const at = lineAt(e) ?? hovered
    if (!at) return
    const pr = hub.active()
    const previous = e.shiftKey && pr ? hub.commentRange(path, side()) : undefined
    const from = previous ? nos().indexOf(previous.startLine ?? previous.line) + 1 : 0
    const to = previous ? nos().indexOf(previous.line) + 1 : 0
    const extend = from > 0 && to > 0
    if (pr && e.shiftKey && !extend) return
    if (extend) {
      const [lo, hi] = dragLines(through(), from, at)
      if (at < lo || at > hi) return
    }
    const a = (!extend && e.shiftKey && lastPlus?.path === path && lastPlus.view === view && nos().indexOf(lastPlus.no) + 1) || at
    let b = at
    dragging = true
    const span = (): [number, number] => extend
      ? [dragLines(through(), from, Math.min(a, b))[0], dragLines(through(), to, Math.max(a, b))[1]]
      : dragLines(through(), a, b)
    paint(...span())
    const move = (m: PointerEvent) => {
      const l = lineAt(m)
      if (l && l !== b) {
        b = l
        paint(...span())
      }
    }
    // `pointercancel`: the system took the pointer away; the drag ends and opens nothing.
    const up = (u: PointerEvent) => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      dragging = false
      drag.clear()
      if (u.type === 'pointerup' && !beforePress(u)) finish(...span(), a, extend)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
  }
  // Capture, so Monaco's own gutter press (a line selection) never starts.
  for (const type of ['pointerdown', 'mousedown'] as const) ed.getDomNode()!.addEventListener(type, press, true)
}

/** In Split, a scrollbar under one side alone makes that side longer. The other side gets as much room at its end, else it stops short of the
 *  end and holds both back: the scrollbar would cover the last line, and the first bit of a scroll up would not move the code. */
function levelEnds(s: Section) {
  const { EditorOption } = monaco.editor
  const sides = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]
  const ends = sides.map((side) => side.getContentHeight() - side.getOption(EditorOption.padding).bottom)
  const end = Math.max(...ends), bar = sides[0]!.getOption(EditorOption.scrollbar).horizontalScrollbarSize
  for (const [i, side] of sides.entries()) {
    const bottom = s.split && end - ends[i]! === bar ? bar : 0
    if (side.getOption(EditorOption.padding).bottom !== bottom) side.updateOptions({ padding: { top: 0, bottom } })
  }
}

const stickyOffset = (s: Section) => Math.max(0, s.head.offsetHeight - DIFF_PAD)

export function fitHeight(s: Section, aligned = false) {
  const ed = s.editor
  const width = s.host.clientWidth
  if (!ed || !width) return // Preserve the last layout while the diff or tab is hidden.
  const heights = () => {
    const mod = ed.getModifiedEditor().getContentHeight()
    return [mod, s.split ? ed.getOriginalEditor().getContentHeight() : mod]
  }
  let [mod, orig] = heights()
  // Wait for pending filler updates. Once aligned, only a scrollbar on just one side makes the heights differ.
  if (s.diffed && orig !== mod && !aligned) return void setTimeout(() => s.editor === ed && fitHeight(s, true))
  if (s.diffed) (levelEnds(s), [mod, orig] = heights())
  const content = s.diffed ? Math.max(mod, orig) : (s.tall ?? Math.max(mod, orig))
  const stick = stickyOffset(s)
  const was = holdZone && diffEl.scrollTop
  const height = Math.min(content, Math.max(200, diffEl.clientHeight - stick))
  if (s.track.style.height !== `${content}px`) s.track.style.height = `${content}px`
  if (s.host.style.height !== `${height}px`) s.host.style.height = `${height}px`
  s.track.style.setProperty('--stick', `${stick}px`)
  ed.layout({ width, height })
  syncScroll(s)
  // Right after opening, card heights settle over a few frames: keep the current card (or, on a return, the
  // place the person left) in view meanwhile.
  if (restore) (putBack(), syncScroll(s)) // the page can end where it was: then no scroll event takes the code along
  else if (holdZone) holdZone(was!)
  else if (performance.now() < settleUntil && current()?.file && sections.get(current()!.file) === s) requestAnimationFrame(() => { if (!farTravelActive() && performance.now() < settleUntil) scrollToCurrent('auto') })
}

/** After the diff was hidden, each file's lines are drawn anew once it is on screen: Monaco keeps the width it measures shortly after
 *  it draws a line, 0 while hidden, and then takes a press on the line's code for one past its end. All at once took over a second for 60 files. */
export const measureAgain = new IntersectionObserver((seen) => {
  for (const { target, isIntersecting } of seen) {
    if (!isIntersecting) continue
    measureAgain.unobserve(target)
    const s = [...sections.values()].find((x) => x.section === target)
    if (!s?.editor || s.host.hidden) continue
    for (const ed of s.split ? [s.editor.getOriginalEditor(), s.editor.getModifiedEditor()] : [s.editor.getModifiedEditor()]) {
      // Only a line that looks different is drawn anew.
      const other = ed.createDecorationsCollection([{ range: new monaco.Range(1, 1, (ed.getModel()?.getLineCount() ?? 0) + 1, 1), options: { inlineClassName: 'drawn-anew' } }])
      ed.render(true)
      other.clear()
    }
  }
})

export const DIFF_PAD = 16 // .diff's top padding; the sticky file head sits that far above the visible top
/** The editor shows the part of its track that is under the sticky line, like the page had scrolled it. */
export function syncScroll(s: Section) {
  if (!s.editor || s.track.hidden) return
  const ed = s.editor.getModifiedEditor()
  const max = ed.getContentHeight() - s.host.offsetHeight
  const want = max <= 0 ? 0 : Math.min(max, Math.max(0, s.host.getBoundingClientRect().top - s.track.getBoundingClientRect().top))
  // The old side too: Monaco can put it back at an earlier place when it grows, and a new side with no room to scroll does not follow.
  const sides = [s.editor.getOriginalEditor(), ed].filter((side) => side.getScrollTop() !== want)
  for (const side of sides) side.setScrollTop(want)
  // The band moves on the scroll event. Paint the code in the same frame, even after a deferred height change.
  if (gapDragActive(s)) for (const side of sides) side.render(true)
}

/** The part of the diff that code can show in: under the file's sticky head when `head`. */
export function roomIn(s: Section, head: boolean) {
  const viewport = diffEl.getBoundingClientRect()
  const top = viewport.top + (head ? s.head.offsetHeight : 0)
  return { top, height: Math.max(0, Math.min(viewport.top + diffEl.clientHeight, innerHeight) - top) }
}

export function scrollDiffTo(s: Section, target: number, behavior: ScrollBehavior, cardHeight?: number) {
  cancelFarTravel()
  diffEl.scrollTo({ top: scrollFor(s, target, cardHeight), behavior })
}
/** The page's scroll that shows what is at `target` on screen in a good place. */
export function scrollFor(s: Section, target: number, cardHeight?: number) {
  const { top, height } = roomIn(s, cardHeight !== undefined)
  const margin = Math.max(0, Math.min(height / 3, height - (cardHeight ?? 0)))
  return Math.max(0, diffEl.scrollTop + target - top - margin)
}

const zoneOf = new WeakMap<Element, { editor: monaco.editor.ICodeEditor; line: number; node: HTMLElement; preceding?: () => number }>()
/** Monaco hides a new zone, which then takes no focus, until it has rendered its layout: now, for the one `el` is in. */
export function layOut(el: Element) {
  for (let x: Element | null = el; x; x = x.parentElement) zoneOf.get(x)?.editor.render(true)
}

/** Draws the zone where the page is scrolled to now. Call before measuring it: the page's scroll reaches the editor only by the
 *  next scroll event and Monaco draws after that, so the rectangle is the last position's, and aiming by it never settles. */
export function zoneIsDrawn(element: Element) {
  const zone = zoneOf.get(element)
  if (!zone) return true
  for (const s of sections.values()) syncScroll(s)
  zone.editor.render()
  return zone.node.hasAttribute('monaco-visible-view-zone')
}

/** Where the zone's cards start on screen by its line, also while Monaco does not draw it. */
const zoneTop = (s: Section, { editor, line, preceding }: { editor: monaco.editor.ICodeEditor; line: number; preceding?: () => number }) =>
  s.track.getBoundingClientRect().top + editor.getBottomForLineNumber(line) + (preceding?.() ?? 0)
/** How far below its box `el` really is: split, a card that Monaco does not draw waits a million px up. */
export function offPlace(el: Element) {
  const slot = el.closest<HTMLElement>('.layer-zone')
  const zone = slot && zoneOf.get(el.closest('.zone-inner > *')!)
  const s = zone && !zone.node.hasAttribute('monaco-visible-view-zone') && [...sections.values()].find((x) => x.host.contains(slot))
  return s ? zoneTop(s, zone) - slot!.getBoundingClientRect().top + (parseFloat(slot!.style.marginTop) || 0) : 0
}

/** The page's scroll `from`, or as little further as shows `el`, opened below what is read there: its start when it is too long. */
export function scrollForOpened(s: Section, el: Element, from: number) {
  zoneIsDrawn(el)
  const box = el.getBoundingClientRect(), off = offPlace(el), { top, height } = roomIn(s, true)
  const to = diffEl.scrollTop + Math.min(box.top + off - top, box.bottom + off - top - height)
  return to > from ? to + 8 : from // not at the very edge
}

// Monaco allows up to five seconds to compute a split diff before laying out its zones.
export const DIFF_ZONE_WAIT = 6000
const zoneReady = (s: Section, box: Element) => !zoneOf.has(box) || !s.split || s.diffed

/** Puts a thread at `y` on screen (first where it is) if it fits there whole, else at the usual place. Returns its `y`, or
 *  undefined while it has none. */
export function scrollToZone(s: Section, element: HTMLElement, height: (top: number) => number, y?: number): number | undefined {
  const zone = zoneOf.get(element)
  if (!zoneReady(s, element)) return
  if (zone && !zoneIsDrawn(element)) {
    // A virtual zone has no useful rectangle until Monaco draws it. Use its model line first.
    // Several model lines can share one folded row in Focus view.
    if (focusMode) zone.editor.setPosition({ lineNumber: zone.line, column: 1 })
    scrollDiffTo(s, zoneTop(s, zone), 'instant', 0)
    if (!zoneIsDrawn(element)) return
  }
  const { top, height: full } = element.getBoundingClientRect()
  if (!full) return
  const room = roomIn(s, true)
  y ??= top
  if (y >= room.top && y + full <= room.top + room.height) {
    cancelFarTravel()
    diffEl.scrollTo({ top: diffEl.scrollTop + top - y, behavior: 'instant' })
  } else scrollDiffTo(s, top, 'instant', height(top))
  zoneIsDrawn(element) // drawn there in this frame
  return element.getBoundingClientRect().top
}

const wholeLines = (model: monaco.editor.ITextModel, from: number, to: number) => new monaco.Range(from, 1, to, model.getLineMaxColumn(to))
function decorate(s: Section, path: string, r: Review, news: Set<string>, draws: DrawMarks[]) {
  const { sides, deco, models } = s
  if (!deco || !models) return
  const cur = current()
  const mod: monaco.editor.IModelDeltaDecoration[] = []
  const orig: monaco.editor.IModelDeltaDecoration[] = []
  // A row in place of changed lines looks changed: the colours and the sign of the lines around, both in one where there is one side.
  for (const [side, on, model] of [['old', orig, models.original], ['new', mod, models.modified]] as const) for (const { at, span } of rowsIn(s, side, 1, Infinity, true)) {
    if (s.openForms?.has(span)) {
      on.push({ range: wholeLines(model, at, at), options: { isWholeLine: true, className: 'form-line-open', inlineClassName: 'form-text' } })
      continue
    }
    const sign = !s.split ? 'form-sign' : side === 'old' ? 'delete-sign codicon codicon-diff-remove' : 'insert-sign codicon codicon-diff-insert'
    on.push({ range: wholeLines(model, at, at), options: {
      isWholeLine: true, className: `form-line-${s.split ? side : foldForms === 'code' ? 'new' : 'both'}`, inlineClassName: 'form-text', linesDecorationsClassName: s.split || side === 'new' ? sign : undefined,
      marginClassName: s.split ? `form-edge-${side}` : side === 'old' ? 'form-edge-both' : undefined, lineNumberClassName: span[side][0] === span[side][1] ? undefined : rowNos(span[side]).length > 5 ? 'form-nos-long' : 'form-nos'
    } })
  }
  for (const line of sides.headers) {
    mod.push({ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'hunk-line', inlineClassName: 'hunk-text' } })
  }
  const raw = r.files.find((f) => f.path === path)
  if (raw) for (const [was, line] of openedLines(s, raw)) for (const [on, n] of [[orig, was], [mod, line]] as const) {
    on.push({ range: new monaco.Range(n, 1, n, 1), options: { isWholeLine: true, className: 'gap-line', marginClassName: 'gap-line' } })
  }
  // A new or deleted file is all one colour, drawn here: Monaco's diff of a whole file comes late (or not at all in a shot).
  const one = s.section.classList.contains('deleted') ? 'one-del' : s.section.classList.contains('one-sided') ? 'one-add' : ''
  if (one) sides.newNos.forEach((n, i) => n !== undefined && mod.push({ range: new monaco.Range(i + 1, 1, i + 1, 1), options: { isWholeLine: true, className: one } }))
  for (const [at, line] of sides.pairs) if (sides.oldNos[at - 1] === undefined && sides.headers.includes(line)) orig.push({ range: new monaco.Range(at, 1, at, 1), options: { isWholeLine: true, className: 'hunk-line', inlineClassName: 'hunk-text' } })
  // Gutter marker where each finding starts. One line can have several, and an explanation too.
  const dots = new Map<number, { f: Finding; cls: string; label: string }[]>()
  for (const f of r.findings.filter((x) => x.file === path)) {
    const at = modelLine(sides, f.line)
    if (!at) continue
    const cls = `gm tone-${lvl(f).tone}${f.id === currentId ? ' current' : ''}${f.decision ? ' decided' : ''}`
    const pending = turnOf(f) === 'agent' && f.explain?.requests.some((q) => q.agent && waitingForAgent(q))
    const answer = latestAgentAnswer(f)
    const unread = !pending && news.has(f.id) && (answer && answer.requestId || f.explain?.requests.some((q) => q.answeredAt))
    const mark = unread ? ' question-new' : ''
    const label = pending ? t('ask.waitingReply') : unread ? t('row.answered') : `${lvl(f).label}: ${f.title}`
    dots.set(at, [...(dots.get(at) ?? []), { f, cls: cls + mark, label }])
    if (pending) for (const lines of findingLines(sides, f)) {
      mod.push({ range: wholeLines(models.modified, ...lines), options: { isWholeLine: true, marginClassName: 'question-band' } })
    }
  }
  // The current finding's lines, and (focus view) every other hunk dimmed.
  const ranges = cur?.file === path ? findingLines(sides, cur) : []
  if (cur) for (const lines of ranges) {
    mod.push({ range: wholeLines(models.modified, ...lines), options: { isWholeLine: true, className: `hot-line tone-${lvl(cur).tone}`, linesDecorationsClassName: `hot-edge tone-${lvl(cur).tone}` } })
  }
  if (focusMode && sides.newNos.length) {
    const live = new Set(ranges.map(([line]) => hunkOf(sides, line)))
    hunkRanges(sides).forEach((hr, k) => {
      if (live.has(k)) return
      mod.push({ range: wholeLines(models.modified, hr.new[0], hr.new[1]), options: { inlineClassName: 'dim' } })
      orig.push({ range: wholeLines(models.original, hr.old[0], hr.old[1]), options: { inlineClassName: 'dim' } })
    })
  }
  // GitHub line threads: the lines each comment covers, on the side it was made on.
  const ghFile = r.files.find((f) => f.path === path)
  s.bars = []
  for (const m of ghFile ? hub.marks(ghFile) : []) {
    const opts = m.edge ? { isWholeLine: true, marginClassName: `gh-range-edge ${m.cls}` } : { isWholeLine: true, className: `gh-range ${m.cls}`, marginClassName: `gh-range gh-range-edge ${m.cls}` }
    for (const n of m.modified) mod.push({ range: new monaco.Range(n, 1, n, 1), options: opts })
    for (const n of m.original) orig.push({ range: new monaco.Range(n, 1, n, 1), options: opts })
    if (m.original.length) s.bars.push({ cls: opts.marginClassName, lines: m.original })
  }
  const marksHere: NonNullable<Section['marks']> = []
  const paint: (() => void)[] = []
  const kept = new Set<monaco.editor.IGlyphMarginWidget>()
  if (ghFile && explanationMarks !== 'off') {
    const groups = new Map<string, { old: boolean; line: number; marks: SelectionExplanation[] }>()
    for (const [i, x] of (r.selectionExplanations ?? []).filter((x) => x.path === path).entries()) {
      const changed = selectionChanged(r, x) ? ' changed' : ''
      const rows = markRows(r, sides, ghFile, s.split, x)
      const old = x.side === 'old' && s.split && fileStatus(ghFile) !== 'deleted'
      const first = rows.find(([n]) => n === x.line)
      if (first) {
        const line = first[1]
        const key = `${old}:${line}`
        const group = groups.get(key) ?? { old, line, marks: [] }
        group.marks.push(x)
        groups.set(key, group)
      }
      if (explanationMarks === 'highlight') {
        const model = old ? models.original : models.modified
        for (const [no, line] of rows) {
          const max = model.getLineMaxColumn(line)
          const start = no === x.line ? Math.min(x.col, max) : 1
          const end = no === x.endLine ? Math.min(x.endCol, max) : max
          if (end <= start) continue
          const decorations = old ? orig : mod
          decorations.push({ range: new monaco.Range(line, start, line, end), options: { inlineClassName: `selection-mark-ink selection-mark-${i}${changed}` } })
        }
      }
    }
    // Reattaching hides a widget until Monaco paints. Keep its button and any open picker in place.
    const previous = new Map(s.marks?.map((mark) => [mark.widget.getId(), mark]))
    for (const [key, { old, line, marks }] of groups) {
      const editor = old ? s.editor!.getOriginalEditor() : s.editor!.getModifiedEditor()
      const beside = old ? undefined : dots.get(line)
      if (beside) dots.delete(line)
      const id = `selection-mark-${key}`
      const ids = marks.map((mark) => mark.id)
      const was = previous.get(id)
      const same = was?.editor === editor && was.ids.some((x) => ids.includes(x)) ? was.widget : undefined // `was` in a closure here would keep every earlier widget
      if (same) kept.add(same)
      const node = same?.getDomNode() ?? h('div', { class: 'selection-mark-gutter' })
      node.classList.toggle('with-finding', !!beside)
      paint.push(() => drawSlot(node, jsx(SelectionMarks, { r, marks, findings: beside })))
      const widget = same ?? {
        getId: () => id,
        getDomNode: () => node,
        // The lane of the findings' dots: Monaco widens the margin of the whole file for a line with two lanes, and shows only this one of a lane.
        getPosition: () => ({ lane: monaco.editor.GlyphMarginLane.Center, zIndex: 10,
          range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 } })
      }
      marksHere.push({ editor, widget, ids })
    }
  }
  for (const [at, found] of dots) for (const { cls, label } of found) mod.push({ range: new monaco.Range(at, 1, at, 1), options: { glyphMarginClassName: cls, glyphMarginHoverMessage: { value: label } } })
  deco.modified.set(mod)
  deco.original.set(orig)
  if (marksHere.length || s.marks?.length) draws.push(() => {
    paint.forEach((draw) => draw())
    return () => {
      clearMarks(s.marks, kept)
      s.marks = marksHere
      for (const { editor, widget } of marksHere) {
        if (!kept.has(widget)) editor.addGlyphMarginWidget(widget)
        if (!widget.getDomNode().firstElementChild) s.broken = true
      }
    }
  })
}

type DrawMarks = () => () => void
function commitMarks(draws: DrawMarks[]) {
  if (!draws.length) return
  let attach: (() => void)[] = []
  drawTogether(() => { attach = draws.map((draw) => draw()) })
  // Draw the replacements before removing the old widgets. Monaco needs the old ids removed before it can reuse them.
  drawTogether(() => attach.forEach((swap) => swap()))
}

function clearMarks(marks: Section['marks'], keep?: Set<monaco.editor.IGlyphMarginWidget>) {
  for (const { editor, widget } of marks ?? []) {
    if (keep?.has(widget)) continue
    editor.removeGlyphMarginWidget(widget)
    dropSlot(widget.getDomNode())
  }
}

function markRows(r: Review, sides: Sides, file: ReviewFile, split: boolean, x: SelectionExplanation): [number, number][] {
  if (x.question && selectionChanged(r, x)) return []
  const map = x.side === 'old' && fileStatus(file) !== 'deleted' ? sides.oldNos : sides.newNos
  return map.flatMap((no, i) => {
    if (no === undefined || no < x.line || no > x.endLine) return []
    const line = map === sides.oldNos && !split ? sides.pairs.find(([o]) => o === i + 1)?.[1] : i + 1
    return line === undefined ? [] : [[no, line]]
  })
}
export function markTitle(r: Review, x: SelectionExplanation) {
  return selectionChanged(r, x) ? `${t('selectionMarks.changed')} · ${x.summary}` : x.summary
}
/** What a dot of one explanation does; `at`: the dot. */
export const pressMark = (x: SelectionExplanation, at: HTMLElement) => x.question ? openSelectionAnswer(x) : cursor?.reopenExplanation(x, at)
function inlineMark(target: Element, path: string) {
  const token = [...target.classList].find((cls) => /^selection-mark-\d+$/.test(cls))
  return token ? review?.selectionExplanations?.filter((x) => x.path === path)[Number(token.slice('selection-mark-'.length))] : undefined
}

/** The stretches Focus view folds: [first line, the one after the last], in the new side. */
export const foldsOf = (ed: monaco.editor.IStandaloneDiffEditor) => ed.saveViewState()?.modelState?.collapsedRegions.map((r) => r.range) ?? []
/** Shows these lines of the new side. */
function unfold(ed: monaco.editor.IStandaloneDiffEditor, lines: number[]) {
  const folds = foldsOf(ed)
  if (!folds.some(([from, to]) => lines.some((n) => n >= from && n < to))) return
  ed.restoreViewState({ ...ed.saveViewState(), modelState: { collapsedRegions: folds.map((range) => ({ range: foldAround(range, lines) })) } })
}
/** Folding off after on makes Monaco forget which lines were unfolded. */
function foldAll(ed: monaco.editor.IStandaloneDiffEditor) {
  for (const on of focusMode ? [false, true] : [true, false]) ed.updateOptions({ hideUnchangedRegions: { enabled: on } })
}
const inside = (folds: [number, number][]) => (n: number) => folds.some(([from, to]) => n >= from && n < to)
/** The lines that are folded now, but not in `folds`. */
function foldedBeyond(ed: monaco.editor.IStandaloneDiffEditor, folds: [number, number][]) {
  const was = inside(folds)
  return foldsOf(ed).flatMap(([from, to]) => Array.from({ length: to - from }, (_, i) => from + i)).filter((n) => !was(n))
}
/** The lines Focus view would fold but that were unfolded, with the ones it leaves next to them. Folds them: only for a text that is replaced next. */
function unfolded(ed: monaco.editor.IStandaloneDiffEditor) {
  const was = ed.saveViewState()
  const still = foldsOf(ed)
  foldAll(ed)
  const folded = inside(still)
  const open = foldedBeyond(ed, still)
  ed.restoreViewState(was) // the rows "N hidden lines" would move the code until the new diff is in
  return [...new Set(open.flatMap((n) => [n - 2, n - 1, n, n + 1, n + 2]))].filter((n) => !folded(n))
}

/** Focus view hides unchanged stretches, but not a line a finding or note points at, nor a row in place of changed lines, nor lines the person opened. */
function revealAnchors(s: Section, path: string) {
  if (!focusMode || !s.editor || !review || s.refold || !s.host.clientWidth) return
  const lines = [...review.findings.filter((f) => f.file === path).flatMap((f) => [f.line, f.endLine ?? f.line]), ...review.notes.filter((n) => n.file === path).map((n) => n.line)]
    .map((no) => modelLine(s.sides, no))
    .filter((x): x is number => !!x)
  const file = s.gaps && review.files.find((f) => f.path === path)
  unfold(s.editor, [...lines, ...s.sides.folds, ...(file ? openedLines(s, file).map(([, line]) => line) : [])])
}

/** Last measured zone heights, for a render while the file is hidden and nothing can be measured. */
const zoneHeights = new Map<string, number>()
/** Split: where each side's code starts and how wide it is, for the layer over both columns. `--new-x` counts from `--code-left`. */
function placeColumns(s: Section) {
  const old = s.editor!.getOriginalEditor().getLayoutInfo()
  const now = s.editor!.getModifiedEditor().getLayoutInfo()
  const left = s.split || s.narrow ? 0 : old.width // not measured: that lays out all files, for each one drawn
  const px = s.split
    ? { edge: 0, 'code-left': old.contentLeft, 'old-w': old.contentWidth, 'new-x': old.contentWidth + now.contentLeft, 'new-w': now.contentWidth }
    : { edge: left, 'code-left': left + now.contentLeft, 'old-w': now.contentWidth, 'new-x': 0, 'new-w': now.contentWidth }
  for (const [name, value] of Object.entries(px)) s.host.style.setProperty(`--${name}`, `${value}px`)
}
/** The bar beside the code an opened behavior is about goes on to its description, over room without code: the empty rows of the shorter side. */
function joinRange(s: Section) {
  const note = pickedBehavior && s.host.querySelector<HTMLElement>(`.behavior-lines[data-now="${CSS.escape(behaviorId(pickedBehavior))}"]`)
  if (note) for (const [row, range, side] of [['before', pickedBehavior!.old, 'old'], ['after', pickedBehavior!.now, 'new']] as const) {
    const el = note.querySelector<HTMLElement>(`.${row}`)
    if (!el || !range) continue
    const last = (nos: (number | undefined)[]) => nos.reduce<number>((at, no, i) => no && no >= range[0] && no <= range[1] ? i + 1 : at, 0) // the last one shown
    const own = side === 'old' && !!last(s.sides.oldNos)
    const editor = own ? s.editor!.getOriginalEditor() : s.editor!.getModifiedEditor()
    const line = last(own ? s.sides.oldNos : s.sides.newNos), count = editor.getModel()!.getLineCount()
    if (!line || line > count) continue
    const top = editor.getDomNode()!.getBoundingClientRect().top - editor.getScrollTop(), at = el.getBoundingClientRect().top + offPlace(el)
    const gap = at - top - editor.getBottomForLineNumber(line)
    const empty = line === count || top + editor.getTopForLineNumber(line + 1) >= at
    el.style.setProperty('--join', `${empty ? Math.max(0, gap) : 0}px`)
  }
}
function fitBehaviorBox(s: Section) {
  for (const box of s.host.querySelectorAll<HTMLElement>('.about-behavior')) {
    const right = Math.min(s.track.getBoundingClientRect().right, diffEl.getBoundingClientRect().right)
    box.style.maxWidth = `${Math.max(0, right - box.getBoundingClientRect().left)}px`
  }
}

function dropCardZones(s: Section, kept?: Set<HTMLElement>) {
  drawTogether(() => {
    for (const { inner, dispose } of s.cardZones) {
      dispose()
      if (!kept?.has(inner)) dropSlot(inner)
    }
  })
  s.cardZones = []
}
/** What each .zone-inner was drawn with. */
const cardsIn = new WeakMap<HTMLElement, ReactElement[]>()
/** Its cards that are on the page, one element each. */
const standing = (inner: HTMLElement) => cardsIn.get(inner)!.filter((x) => !broke(x))

/** Split: a changed behavior of an old line comes before the cards of its row, whose ordinal is 1 on the new side and 2 on the old. */
const BEHAVIOR_FIRST = 0.5
/** Scrolls a card to its end, where its last question waits, with the place for the sign of an agent that needs the person. A line higher than the card shows its start, with Cancel. */
export function toWaitingEnd(body: Element) {
  body.scrollTop = body.scrollHeight
  const line = [...body.querySelectorAll('.question-response')].at(-1)
  if (line) body.scrollTop += Math.min(0, line.getBoundingClientRect().top - body.getBoundingClientRect().top)
}
/** A card just opened: its last waiting line is shown whole, also when it lies below the card's edge, once it has a size (Monaco shows a card some frames later). */
function wholeWaitingLine(body: Element) {
  if (!body.querySelector('.question-session')) return
  const shown = new ResizeObserver(() => {
    if (!body.clientHeight) return
    shown.disconnect()
    const view = body.getBoundingClientRect()
    const bottom = view.top + body.clientHeight // above a scrollbar
    const line = [...body.querySelectorAll('.question-session')].at(-1)!.closest('.question-response')!.getBoundingClientRect()
    if (line.bottom > bottom) body.scrollTop += Math.min(line.bottom - bottom, line.top - view.top)
  })
  shown.observe(body)
}
/** Cards and notes as view zones under their line, in the modified editor. */
function placeZones(s: Section, path: string, r: Review) {
  const mod = s.editor!.getModifiedEditor()
  const findings = orderFindings(r).filter((f) => f.file === path)
  const cardId = current()?.file === path ? `card-${currentId}` : undefined
  const oldBody = cardId ? document.getElementById(cardId)?.querySelector('.card-body') : undefined
  const cardScroll = oldBody?.scrollTop ?? 0
  const asking = oldBody?.contains(document.activeElement) && document.activeElement!.closest('.ask-more')
  // Keep the answer visible when the reviewer is already reading the waiting row at the bottom.
  const waitingAtEnd = oldBody && oldBody.scrollHeight - oldBody.clientHeight - cardScroll < 2
    ? oldBody.querySelector<HTMLElement>('.thread .question-response:last-child:has(.question-elapsed)')?.dataset.question
    : undefined
  type Cards = Map<number, ReactElement[]>
  const add = (to: Cards, line: number, ...cards: ReactElement[]) => to.set(line, [...(to.get(line) ?? []), ...cards])
  const [byLine, inline, behaviorOld, underOld, beingWritten, placed, underDeleted]: Cards[] = [new Map(), new Map(), new Map(), new Map(), new Map(), new Map(), new Map()]
  const isBehavior = ({ key }: ReactElement) => String(key).startsWith('behavior:')
  const from = new Map<number, number>()
  for (const { id, afterLine } of zoneAnchors(s.sides, findings)) {
    const f = findings.find((f) => f.id === id)!
    const card = findingCard(f)
    // shortcut: a drag shows all cards of a line at once when one of them came along to it; give each its own zone if that is met often.
    from.set(afterLine, Math.min(from.get(afterLine) ?? afterLine, findingLines(s.sides, f)[0]?.[0] ?? afterLine))
    // Between shared rows the other pane can still have code here. Keep the card in its own pane.
    if (s.split && ((f.endLine ?? f.line) > f.line || splitAnchor(s.sides, afterLine) !== afterLine)) {
      add(inline, afterLine, card)
    } else add(byLine, afterLine, card)
  }
  for (const [i, n] of r.notes.filter((x) => x.file === path).entries()) add(byLine, modelLine(s.sides, n.line) ?? Math.max(s.sides.newNos.length, 1), noteCard(n, i))
  const ghFile = r.files.find((f) => f.path === path)
  requestAnimationFrame(() => fitBehaviorBox(s))
  s.lows = []
  const lower = (own: SideLine, other: SideLine) => {
    const low = isLower(own, other, ...steps(s))
    s.lows!.push({ own, other, low })
    return low
  }
  if (ghFile)
    for (const z of [...historyZone(ghFile), ...hub.zones(ghFile, s.split)])
      if ('afterDeleted' in z && z.afterDeleted) add(underDeleted, z.afterLine, z.node)
      else if ('other' in z && z.other && s.split && lower(z.oldLine ? { side: 'old', line: z.oldLine } : { side: 'new', line: z.afterLine }, z.other)) add(z.other.side === 'new' ? beingWritten : isBehavior(z.node) ? behaviorOld : underOld, z.other.line, z.node)
      else if (z.oldLine && s.split) add(isBehavior(z.node) ? behaviorOld : underOld, z.oldLine, z.node)
      else if (z.own && s.split) add(beingWritten, z.afterLine, z.node)
      else add(byLine, z.afterLine, z.node)
  for (const [line, cards] of byLine) add(placed, s.split ? splitAnchor(s.sides, line) : line, ...cards)
  // Split, the box being written: under its own last line.
  for (const [line, cards] of beingWritten) add(placed, line, ...cards)
  const first = (x: ReactElement) => isBehavior(x) ? 3 : x.key === HISTORY ? 2 : Number(x.key === cardId) // a line of the diff, what is right under its lines, then the open card
  const historyScroll = keepHistoryScroll()
  const sendingHeight = s.split && live?.state === 'thinking' && live.id === currentId ? live.sendingHeight : undefined
  // Lines open or close beside the cards: those stay as they are, with the text, the caret and what an input method composes. Cards of one line can
  // part: then the one with the focus keeps its place on the page, or else the first.
  const had = new Map(keepCards ? s.cardZones.map(({ inner }) => {
    const on = [...inner.children].findIndex((el) => el.contains(document.activeElement))
    return [standing(inner)[Math.max(0, on)]?.key, inner]
  }) : [])
  const kept = new Set<HTMLElement>()
  const draw = (at: Cards) => [...at].map(([line, cards]) => {
    cards.sort((a, b) => first(b) - first(a))
    const own = cards.flatMap((x) => had.get(x.key) ?? [])
    const same = own.find((x) => x.contains(document.activeElement)) ?? own[0]
    const inner = same ?? h('div', { class: 'zone-inner' })
    if (same) kept.add(same), setReach(same, true)
    // React leaves alone what is drawn with the very element it had. Not when the cards have something new to show.
    const were = same && sameCards ? standing(same) : []
    cards = cards.map((x) => were.find(({ key }) => key === x.key) ?? x)
    cardsIn.set(inner, cards)
    drawSlot(inner, apartByKey(cards))
    return { line, inner }
  })
  let zones: ReturnType<typeof draw>[] = []
  // Drawn while the zones before them are still on the page: a thread open at full width leaves a card as high as that one.
  drawTogether(() => { zones = [behaviorOld, underOld, inline, placed, underDeleted].map(draw) })
  s.broken = zones.flat().some(({ inner }) => cardsIn.get(inner)!.some(broke))
  const drawn = (at: typeof zones[number]) => at.map(({ line, inner }) => {
    // The waiting row replaces the question card while neighboring threads can still fold.
    const sendingCard = sendingHeight && [...inner.children].find((el): el is HTMLElement => el instanceof HTMLElement && el.id === cardId)
    if (sendingCard) sendingCard.style.setProperty('--finding-card-sending-height', `${sendingHeight}px`)
    return { line, inner, sort: [...inner.children].map((e) => e.className).join(), guess: inner.childElementCount * 40 }
  })
  const [behaviors, onOld, beside, under, afterDeleted] = zones.map(drawn) as [ReturnType<typeof drawn>, ReturnType<typeof drawn>, ReturnType<typeof drawn>, ReturnType<typeof drawn>, ReturnType<typeof drawn>]
  const cur = current()
  const lay = mod.getLayoutInfo()
  const ranged = cur && (cur.endLine ?? cur.line) > cur.line
  const link = (y: number) => cur && h('div', {
    class: 'zone-link',
    style: `${sevVar(cur)}; --x: ${lay.decorationsLeft + 2}px; --w: ${lay.contentLeft - lay.decorationsLeft - 2}px; --y: ${y}px`
  })
  const [slots, zonesBefore, twinsBefore] = [[...s.layer.children], s.zones, s.twins]
  dropCardZones(s, kept)
  placeColumns(s)
  const orig = s.editor!.getOriginalEditor()
  // Split: a card has an empty twin on the other side. At one line the right cards come first, on both sides (their ordinals), after a changed behavior.
  s.mates = []
  const empty = (acc: monaco.editor.IViewZoneChangeAccessor, ids: string[], ordinal: number, afterLineNumber = 1, look = 'zone') => {
    const zone: monaco.editor.IViewZone = { domNode: h('div', { class: look }), afterLineNumber, heightInPx: 0, ordinal, showInHiddenAreas: true }
    const id = acc.addZone(zone)
    ids.push(id)
    return { zone, id }
  }
  const twin = (acc: monaco.editor.IViewZoneChangeAccessor, ids: string[], side: 'old' | 'new', line: number, card: Added) => {
    const above = side === 'new' && s.inline.has(line) ? empty(acc, ids, 0) : undefined
    s.mates.push({ card: card.zone, cardId: card.id, line, side, ...empty(acc, ids, card.zone.ordinal!), above })
  }
  const rightCards: [number, Added][] = []
  const leftCards: [number, Added][] = []
  orig.changeViewZones((acc) => {
    s.twins = []
    const added: Added[] = []
    for (const { line: oldLine, inner, sort, guess } of [...behaviors, ...onOld]) {
      const behavior = behaviors.some((z) => z.inner === inner)
      const key = `${path}:${s.split}:old${oldLine}:${sort}`
      const card = addZone(orig, acc, oldLine, inner, zoneHeights.get(key) ?? guess, (px) => (zoneHeights.set(key, px), layTwins(s)), { layer: s.layer, ordinal: behavior ? BEHAVIOR_FIRST : 2,
        at: s.sides.pairs.find(([old]) => old === oldLine)?.[1], preceding: () => s.mates.flatMap((m) => [...(m.side === 'new' && !behavior ? [m.zone] : []), ...(m.above ? [m.above.zone] : [])]).reduce((height, zone) => height + (zone.afterLineNumber === oldLine ? zone.heightInPx! : 0), 0) })
      s.cardZones.push(card)
      added.push(card)
      s.twins.push(card.id)
      leftCards.push([oldLine, card])
    }
    for (const id of twinsBefore) acc.removeZone(id) // now that a card that stays is in its new place
    measureZones(acc, added)
  })
  mod.changeViewZones((acc) => {
    s.zones = []
    const added: Added[] = []
    s.inline = new Map()
    for (const { line: afterLine, inner, sort, guess } of beside) {
      const key = `${path}:inline:${afterLine}:${sort}`
      const margin = ranged && inner.firstElementChild?.id === cardId ? link(11) : undefined
      const card = addZone(mod, acc, afterLine, inner, zoneHeights.get(key) ?? guess, (px) => (zoneHeights.set(key, px), layTwins(s)), { margin, ordinal: 0, from: from.get(afterLine) })
      s.cardZones.push(card)
      added.push(card)
      s.inline.set(afterLine, card.zone)
      s.zones.push(card.id)
    }
    for (const { line: afterLine, inner, sort, guess } of [...under, ...afterDeleted]) {
      const key = `${path}:${s.split}:${afterLine}:${sort}`
      // Unified: the evidence lines' left edge runs on down the margin into the open card's rail.
      const margin = !s.split && inner.firstElementChild?.id === cardId ? link(ranged ? 11 : 30) : undefined
      const behind = afterDeleted.some((z) => z.inner === inner)
      const card: Added = addZone(mod, acc, afterLine, inner, zoneHeights.get(key) ?? guess, (px) => (zoneHeights.set(key, px), layTwins(s)),
        // The history goes over the numbers where the window is narrow: Monaco's own zones end at the code.
        // Monaco aligns ordinal 10001 after a Unified deleted block (see monaco-view-zones.patch).
        { layer: s.split || inner.querySelector('.line-history, .behavior-under, .behavior-lines') ? s.layer : undefined, margin,
          ordinal: behind ? 10001 : 1, from: from.get(afterLine), preceding: () => behind
            // The last thing before the next line: the deleted block is above it.
            ? mod.getBottomForLineNumber(afterLine, true) - mod.getBottomForLineNumber(afterLine) - card.zone.heightInPx!
            : s.mates.reduce((height, m) => height + (m.card.ordinal === BEHAVIOR_FIRST && m.zone.afterLineNumber === afterLine ? m.zone.heightInPx! : 0), s.inline.get(afterLine)?.heightInPx ?? 0) })
      s.cardZones.push(card)
      added.push(card)
      s.zones.push(card.id)
      if (s.split) rightCards.push([afterLine, card])
    }
    for (const id of zonesBefore) acc.removeZone(id)
    measureZones(acc, added)
    for (const [oldLine, card] of leftCards) twin(acc, s.zones, 'old', oldLine, card)
  })
  s.besides = new Map()
  if (rightCards.length || s.inline.size) orig.changeViewZones((acc) => {
    if (s.inline.size) for (const m of s.mates) m.above = empty(acc, s.twins, 0, 0)
    for (const [line, card] of rightCards) twin(acc, s.twins, 'new', line, card)
    // Monaco makes this room too, but in a timeout: as the card changes, a frame or two would show the sides apart. Beside another card of the line, `above` is that room.
    for (const [line, card] of s.inline) {
      const old = s.sides.pairs.find(([, m]) => m === line)?.[0]
      if (old && !s.mates.some((m) => m.line === (m.side === 'old' ? old : line))) s.besides.set(old, { card, ...empty(acc, s.twins, 0, old, 'diagonal-fill') })
    }
  })
  for (const slot of slots) slot.remove()
  layTwins(s)
  requestAnimationFrame(historyScroll)
  // Monaco reparents the card during the redraw. Restore its scroll after that draw, before the next frame.
  if (cardId && cardScroll) queueMicrotask(() => {
    const body = document.getElementById(cardId)?.querySelector('.card-body')
    if (body) body.scrollTop = cardScroll
  })
  const fresh = cardId && !oldBody && document.getElementById(cardId)?.querySelector('.card-body')
  if (fresh) wholeWaitingLine(fresh)
  if (cardId && (cardScroll || waitingAtEnd)) requestAnimationFrame(() => {
    const body = document.getElementById(cardId)?.querySelector('.card-body')
    if (!body) return
    // A box opened by this draw is shown whole. One that had the focus before stays where the person scrolled it.
    const opened = !asking && body.contains(document.activeElement) && document.activeElement!.closest('.ask-more')
    if (opened) {
      const at = opened.getBoundingClientRect(), view = body.getBoundingClientRect()
      body.scrollTop += Math.min(at.top - view.top, Math.max(0, at.bottom - view.bottom))
      return
    }
    const answer = waitingAtEnd && body.querySelector(`.question-response[data-question="${CSS.escape(waitingAtEnd)}"] .answer-text`)
    // It still waits: its words can have taken another line.
    if (waitingAtEnd && body.querySelector(`.question-response:last-child[data-question="${CSS.escape(waitingAtEnd)}"] .question-session`)) return toWaitingEnd(body)
    if (!answer) return
    const box = body.getBoundingClientRect(), text = answer.getBoundingClientRect()
    body.scrollTop += text.height > box.height ? text.top - box.top : Math.max(0, text.bottom - box.bottom)
  })
}

/** How Monaco lines the two sides up now: the changes, and an original line's last column. */
function steps(s: Section) {
  const { original } = s.models!
  // After a refresh this is the old text's diff until the new one comes and calls layTwins again: its lines may be past the end.
  return [s.editor!.getLineChanges() ?? hunkChanges(s.sides), (n: number) => n <= original.getLineCount() ? original.getLineMaxColumn(n) : Infinity] as const
}

/** Unified: a deleted line, and one of both sides, wraps in the new side's editor only. The bars beside its old number go on down its other rows here. */
function placeRowBars(s: Section) {
  const [orig, mod] = [s.editor!.getOriginalEditor(), s.editor!.getModifiedEditor()]
  const wraps = typography.wordWrap !== 'off' && !s.split && s.bars?.length
  const gone = new Map(wraps ? goneRows(s).map(({ line, rows }) => [line, rows.length]) : [])
  if (wraps && !gone.size && s.editor!.getLineChanges()?.some((c) => c.originalEndLineNumber)) return // Monaco is about to draw them anew
  s.rowBars?.remove()
  s.rowBars = undefined
  if (!wraps) return
  const row = lineHeight(), both = new Map(s.sides.pairs)
  s.rowBars = h('div', { class: 'row-bars' }, ...s.bars!.flatMap(({ cls, lines }) => lines.flatMap((n) => {
    const now = both.get(n)
    const more = now ? mod.getBottomForLineNumber(now) - mod.getTopForLineNumber(now) - row : ((gone.get(n) ?? 1) - 1) * row
    return more > 0 ? [h('div', { class: cls, style: `top: ${orig.getTopForLineNumber(n) + row}px; height: ${more}px` })] : []
  })))
  orig.getDomNode()!.append(s.rowBars)
  scrollRowBars(s)
}
const scrollRowBars = (s: Section) => { if (s.rowBars) s.rowBars.style.transform = `translateY(${-s.editor!.getOriginalEditor().getScrollTop()}px)` }

/** Lays each card's twin and the room above the card, as the two sides' lines and the cards in the new side's column are now (splitTwins). */
function layTwins(s: Section) {
  const editors = { old: s.editor!.getOriginalEditor(), new: s.editor!.getModifiedEditor() }
  const [changes, width] = steps(s)
  const moved: Record<'old' | 'new', string[]> = { old: [], new: [] }
  for (const { card, zone, id } of s.besides.values()) if (zone.heightInPx !== card.heightInPx) {
    zone.heightInPx = card.heightInPx
    moved.old.push(id)
  }
  const laid = splitTwins(changes, s.mates.map(({ side, line, card }) => ({ side, line, px: card.heightInPx! - card.pad, first: card.ordinal === BEHAVIOR_FIRST })),
    (side, n) => n > editors[side].getModel()!.getLineCount() ? 0
      : editors[side].getBottomForLineNumber(n) - editors[side].getTopForLineNumber(n) + ((side === 'new' ? s.inline.get(n) : s.besides.get(n)?.zone)?.heightInPx ?? 0),
    width)
  for (const [i, { card, cardId, line: at, side, zone, id, above }] of s.mates.entries()) {
    const { line = zone.afterLineNumber, px, pad: room } = laid[i]!
    const lay = (zone: monaco.editor.IViewZone, id: string, px: number, line: number, on: 'old' | 'new') => {
      if (zone.heightInPx === px && zone.afterLineNumber === line) return
      zone.heightInPx = px
      zone.afterLineNumber = line
      moved[on].push(id)
    }
    // Two zones beside two: Monaco pairs those under a shared line one by one.
    // For a card on the old side that is the room above it, not its twin. Unused it stays off the line, or it would be paired too.
    const own = side === 'old' && s.inline.has(line) ? room : 0
    const first = side === 'new' && above && px ? px - card.heightInPx! + card.pad : 0
    if (above) lay(above.zone, above.id, own || first, side === 'new' ? line : own ? at : 0, 'old')
    lay(zone, id, px - first, line, side === 'old' ? 'new' : 'old')
    const pad = room - own
    if (card.pad !== pad) {
      card.heightInPx! += pad - card.pad
      card.pad = pad
      card.slot!.style.marginTop = `${pad}px`
      moved[side].push(cardId)
    }
  }
  for (const side of ['old', 'new'] as const) if (moved[side].length) editors[side].changeViewZones((acc) => { for (const id of moved[side]) acc.layoutZone(id) })
  if (moved.old.length || moved.new.length) refitGapDrag(editors.new)
  joinRange(s)
  placeRowBars(s)
}

/** What is inert in the cards of a zone as they are cut. */
const outOfReach = new WeakMap<HTMLElement, Element[]>()
/** Nothing in a cut card takes the keyboard or is read out. A box that has the keyboard keeps it, with what is being composed: only what is around it goes. */
function setReach(inner: HTMLElement, whole: boolean) {
  for (const el of outOfReach.get(inner) ?? []) el.removeAttribute('inert')
  outOfReach.delete(inner)
  if (whole) return
  const on = document.activeElement
  const around = (box: Element): Element[] => [...box.children].flatMap((el) => el.contains(on) ? around(el) : el.matches('[inert]') ? [] : [el])
  const off = around(inner)
  for (const el of off) el.setAttribute('inert', '')
  outOfReach.set(inner, off)
  if (inner.contains(on)) on!.addEventListener('blur', () => { if (outOfReach.has(inner)) setReach(inner, false) }, { once: true })
}
/** How high a card's zone is with nothing cut. */
export const wholeCard = (zone: CardZone) => zone.heightInPx! - zone.pad + zone.cut
/** Leaves the last `px` of the cards of one line out, as one height: they begin at their top and end at the edge that is dragged. */
export function cutCards(s: Section, cards: CardZone[], px: number) {
  for (const zone of [...cards].sort((a, b) => b.ordinal! - a.ordinal!)) {
    const cut = Math.min(px, wholeCard(zone))
    px -= cut
    if (cut === zone.cut) continue
    const { id, ed, inner } = s.cardZones.find((x) => x.zone === zone)!
    if (!cut !== !zone.cut) setReach(inner, !cut)
    zone.heightInPx! += zone.cut - cut
    zone.cut = cut
    for (const box of [zone.slot, zone.domNode, zone.marginDomNode]) box?.classList.toggle('cut', !!cut)
    if (zone.slot) zone.slot.style.height = cut ? `${zone.heightInPx! - zone.pad}px` : ''
    ed.changeViewZones((acc) => acc.layoutZone(id))
  }
  layTwins(s)
}

type Added = { id: string; ed: monaco.editor.ICodeEditor; zone: CardZone; inner: HTMLElement; measured?: (px: number) => void; dispose(): void }
/** Gives new zones their real height before the page is drawn: one too short for a frame loses its place. All in one pass, as each
 *  read after a write is a layout of its own. A hidden file's zones keep their guess until the file is shown. */
export function measureZones(acc: monaco.editor.IViewZoneChangeAccessor, added: Added[]) {
  const shown = added.map(({ zone }) => zone.domNode.style.display) // one that Monaco draws already stays shown: it would not show it again
  for (const { zone } of added) zone.domNode.style.display = 'block' // Monaco adds it with none, and shows it as it draws
  const heights = added.map(({ inner }) => inner.offsetHeight)
  for (const [i, { id, zone, measured }] of added.entries()) {
    zone.domNode.style.display = shown[i]!
    if (!heights[i]) continue
    zone.heightInPx = heights[i] + zone.pad - zone.cut
    acc.layoutZone(id)
    measured?.(heights[i])
  }
}
/** Gives a file the width it has now, and its cards their height in it, before the page is drawn: on their own they follow some frames later. */
export function refitCards(s: Section) {
  fitHeight(s, true)
  if (!s.editor || !s.cardZones.length) return
  for (const ed of [s.editor.getOriginalEditor(), s.editor.getModifiedEditor()]) {
    const cards = s.cardZones.filter((x) => x.ed === ed).map((x) => ({ ...x, measured: undefined })) // the twins once, below
    if (cards.length) ed.changeViewZones((acc) => measureZones(acc, cards))
  }
  layTwins(s)
  fitHeight(s, true)
}
/** A view zone holding `inner` (.zone-inner), which has its cards already: a zone has a fixed height, `guess` until measureZones, and is measured again whenever it resizes. */
export function addZone(
  ed: monaco.editor.ICodeEditor,
  acc: monaco.editor.IViewZoneChangeAccessor,
  afterLine: number,
  inner: HTMLElement,
  guess: number,
  measured?: (px: number) => void,
  opts: { layer?: HTMLElement; margin?: HTMLElement; ordinal?: number; at?: number; from?: number; preceding?: () => number } = {}
): Added {
  // suppressMouseDown: true makes Monaco take the press (preventDefault + focus): no card click or text selection.
  const at = opts.at ?? afterLine
  const zone: CardZone = { pad: 0, cut: 0, at, from: opts.from ?? at, afterLineNumber: afterLine, heightInPx: guess, domNode: h('div', { class: 'zone' }), marginDomNode: opts.margin, suppressMouseDown: false, showInHiddenAreas: true, ...(opts.ordinal !== undefined ? { ordinal: opts.ordinal } : {}) }
  for (const el of inner.children) zoneOf.set(el, { editor: ed, line: afterLine, node: zone.domNode, preceding: opts.preceding })
  if (opts.layer) {
    // The zone stays empty and only reserves the height; the content rides above both columns at its top.
    // Out of sight until Monaco says where: with no top it would be at the file's start, and count as read there.
    const slot = h('div', { class: 'zone layer-zone', style: 'top: -1000000px' })
    opts.layer.append(slot)
    zone.slot = slot
    zone.onDomNodeTop = (top) => (slot.style.top = `${top}px`)
  }
  const id = acc.addZone(zone)
  const box = zone.slot ?? zone.domNode
  if (inner.isConnected && box.isConnected) box.moveBefore(inner, null) // keeps the focus and what an input method composes
  else box.append(inner)
  const retired = new AbortController()
  const resize = () => {
    const px = inner.offsetHeight
    if (!inner.isConnected || !px || px === wholeCard(zone)) return
    zone.heightInPx = px + zone.pad - zone.cut
    ed.changeViewZones((a) => a.layoutZone(id))
    measured?.(px)
    refitGapDrag(ed)
  }
  inner.addEventListener('finding-card-resize', (e) => keepReadingScroll(() => {
    const [was, top] = [zone.heightInPx!, diffEl.scrollTop]
    resize()
    // It grew above the reading place (github.ts showPicture): the browser keeps that place only outside Monaco. All in this
    // frame, or the text would jump and come back.
    const s = (e as CustomEvent).detail === 'above' && [...sections.values()].find((x) => x.host.contains(inner))
    if (!s) return
    fitHeight(s, true)
    if (restore || (holdZone && diffEl.scrollTop !== top)) return // held in place there
    diffEl.scrollTop = top + zone.heightInPx! - was
    zoneIsDrawn(inner.firstElementChild!)
  }), { signal: retired.signal })
  const observer = new ResizeObserver(([entry]) => requestAnimationFrame(() => keepReadingScroll(() => {
    if (retired.signal.aborted) return
    // Hidden since that report: observe afresh, or a zone shown again at the same size is never measured. The fresh
    // report of a zone still hidden says 0, which ends it.
    if (entry!.contentRect.height && !inner.offsetHeight) observer.unobserve(inner), observer.observe(inner)
    else resize()
  })))
  observer.observe(inner)
  return { id, ed, zone, inner, measured, dispose: () => {
    retired.abort()
    observer.disconnect()
  } }
}

/** Scrolls the page alone so that `el`, in a card on the diff, is below its file's head: by the least, or to its start when it is too long.
 *  scrollIntoView scrolls Monaco's own boxes too, which it then undoes. False: `el` is not on the diff. */
export function showInZone(el: Element) {
  const s = el.closest('.zone-inner') && [...sections.values()].find((x) => x.host.contains(el))
  if (!s) return false
  const card = el.closest<HTMLElement>('.zone-inner > *')!
  // Split, Monaco keeps a card it does not draw a million px up.
  if (!zoneIsDrawn(card) && scrollToZone(s, card, () => card.offsetHeight) === undefined) return true
  const box = el.getBoundingClientRect()
  const { top, height } = roomIn(s, true)
  const by = Math.min(box.top - top, Math.max(0, box.bottom - top - height))
  if (by) {
    cancelFarTravel()
    diffEl.scrollBy({ top: by, behavior: 'instant' })
  }
  return true
}

export function showOpened<T extends HTMLElement>(
  find: () => T | null | undefined, wait: number, shown: (field: T) => void, { here, done } = readingPlace(find)
) {
  let left = DIFF_ZONE_WAIT, last = performance.now()
  const show = () => {
    const field = find(), now = performance.now(), elapsed = last ? now - Math.max(last, visibilityChanged) : 0
    if (field === undefined || !here()) return done()
    const box = field?.closest('.gh-compose, .line-history') ?? field
    const s = box && sections.get(box.closest('.file')?.getAttribute('aria-label') ?? '')
    if (restore || document.hidden || !document.hasFocus() || !diffEl.clientWidth || (s && !zoneReady(s, box!))) last = 0
    else {
      last = now
      if ((left -= elapsed) <= 0) return done()
      if (field && box && here()) {
        keepReadingScroll(() => { if (!showInZone(box)) scrollIntoDiffView(box, { block: 'nearest' }) })
        if (here() && field.checkVisibility({ visibilityProperty: true }) && !outOfView(field) && !scrolledAway(field) && performance.now() - last < left) {
          shown(field)
          return done()
        }
      }
    }
    requestAnimationFrame(show)
  }
  wait ? setTimeout(show, wait) : requestAnimationFrame(show)
  return here
}

/** No text of the box is in view: Monaco hid its zone, only another part of its card is on screen, or the card's own scroll covers it. */
export function outOfView(box: Element) {
  const s = box.closest('.zone-inner') && [...sections.values()].find((x) => x.host.contains(box))
  if (!s) return
  const { top, bottom } = box.getBoundingClientRect()
  const room = roomIn(s, true)
  const body = box.closest('.card-body')?.getBoundingClientRect()
  const edge = 16 // of its border and padding alone nothing can be read
  return bottom - edge <= Math.max(room.top, body?.top ?? room.top) || top + edge >= Math.min(room.top + room.height, body?.bottom ?? Infinity) ? s : undefined
}
/** Scrolls to the box typed in when it is out of view, as a browser does outside Monaco: a long card first, and the page only if that is not enough. */
export function backToBox(box: Element) {
  const s = outOfView(box)
  if (!s) return
  const body = box.closest('.card-body')
  if (body) {
    const [at, view] = [box.getBoundingClientRect(), body.getBoundingClientRect()]
    if (at.top < view.top || at.bottom > view.bottom) body.scrollTop += at.top - view.top - (view.height - at.height) / 2
    if (!outOfView(box)) return
  }
  const card = box.closest<HTMLElement>('.zone-inner > *')!
  scrollToZone(s, card, () => card.offsetHeight)
  showInZone(box)
}
/** The same for a box outside Monaco: what scrolls around it, or the head that sticks over it, leaves none of its text in view. */
function scrolledAway(box: Element) {
  if (box.closest('.zone-inner')) return false
  let top = box.closest('.file, .wide')?.querySelector('.file-head, .wide-head')?.getBoundingClientRect().bottom ?? 0
  let bottom = innerHeight
  for (let p = box.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === 'visible') continue
    const room = p.getBoundingClientRect()
    top = Math.max(top, room.top)
    bottom = Math.min(bottom, room.bottom)
  }
  const at = box.getBoundingClientRect()
  return at.bottom - 16 <= top || at.top + 16 >= bottom
}
export function scrollIntoDiffView(el: Element, options: ScrollIntoViewOptions) {
  if (diffEl.contains(el)) cancelFarTravel()
  el.scrollIntoView(options)
}
/** For a key that sends: brings back a box that is out of view. False: it is in view, so the key sends. */
export function showFirst(box: HTMLElement) {
  if (scrolledAway(box)) {
    // The head that sticks over it is no room: at 320 px it is 112 px high.
    box.style.scrollMarginTop = `${box.closest('.file, .wide')?.querySelector<HTMLElement>('.file-head, .wide-head')?.offsetHeight ?? 0}px`
    scrollIntoDiffView(box, { block: 'center', behavior: 'instant' })
  } else if (outOfView(box)) backToBox(box)
  else return false
  return true
}
/** Focuses a box, also in a zone that Monaco has hidden (style.ts keeps it alive from then on). The page does not move. */
export function focusUnseen(box: HTMLElement) {
  const zone = box.closest('.zone')
  zone?.classList.add('keep-focus')
  box.focus({ preventScroll: true })
  zone?.classList.remove('keep-focus')
}

// ---- Monaco theme from Orca's --orca-* variables ----
const probe = h('span', { style: 'display:none' })
/** The diff's listeners and the theme probe, once the page skeleton is in place. */
export function wireDiff() {
  wireReach()
  wireNewCode()
  diffEl.addEventListener('scroll', () => {
    for (const s of sections.values()) syncScroll(s)
    readingOrder.followScroll()
    updateBehaviorPositions()
  }, { passive: true })
  diffEl.addEventListener('scrollend', () => keepSelectionInSight?.())
  // From a covered button (a redraw gives the focus back without a scroll) the browser takes the next one for already in view.
  addEventListener('keydown', (e) => {
    if (e.key === 'Tab') requestAnimationFrame(() => {
      const el = document.activeElement!
      if (!e.defaultPrevented && !el.matches('[tabindex="-1"]')) showInZone(el)
    })
  })
  document.body.append(probe, overflow.overflowWidgetsDomNode)
}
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
// Monaco's own colours a shade stronger, only where one is under 4.5:1 on an added, removed or current-finding line.
const LIGHT_SYNTAX = {
  comment: '006300', number: '065f3e', 'attribute.value.number': '065f3e', 'attribute.value.unit': '065f3e', type: '005e5e',
  'keyword.flow': '8d00af', 'variable.predefined': '3b528c', annotation: '535353', 'metatag.html': '535353', constant: 'ad0000',
  metatag: 'ad0000', 'metatag.content.html': 'ad0000', 'attribute.name': 'ad0000', invalid: '9e2525'
}
const DARK_SYNTAX = {
  comment: '8aaa7d', keyword: '67a6da', tag: '67a6da', constant: '67a6da', 'metatag.html': '67a6da', 'keyword.flow': 'c88dc4',
  'variable.predefined': '90a1cb', regexp: 'c98fb3', annotation: 'd98d8d', 'delimiter.html': 'a0a0a0', metatag: 'e48787', invalid: 'f77b7b'
}
export function applyTheme() {
  const dark = document.documentElement.classList.contains('dark')
  const bg = hex('var(--orca-background)')
  monaco.editor.defineTheme('orca', {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: Object.entries(dark ? DARK_SYNTAX : LIGHT_SYNTAX).map(([token, foreground]) => ({ token, foreground })),
    colors: {
      'editor.background': bg,
      'editor.foreground': hex('var(--orca-foreground)'),
      'editorGutter.background': bg,
      'editorLineNumber.foreground': hex('var(--orca-muted-foreground)'),
      'editorLineNumber.activeForeground': hex('var(--orca-muted-foreground)'),
      // Bracket pairs: Monaco's colours, held to the same 4.5:1.
      ...(dark
        ? { 'editorBracketHighlight.foreground2': '#dd7dda', 'editorBracketHighlight.foreground3': '#2aa7ff' }
        : { 'editorBracketHighlight.foreground1': '#0431f0', 'editorBracketHighlight.foreground2': '#206020' }),
      'editor.selectionBackground': hex('color-mix(in srgb, var(--focus) 19%, transparent)'),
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
      'editorHoverWidget.border': hex('var(--orca-border)'),
      // Go to definition and usages (symbols.ts), in VSCode's places, with the colors of Verdict's cards, lists and popups.
      'editorLink.activeForeground': hex('var(--focus)'),
      'inputValidation.infoBorder': hex('var(--orca-border)'),
      'progressBar.background': hex('var(--focus)'),
      'peekView.border': hex('var(--focus)'),
      'peekViewTitle.background': hex('var(--surface)'),
      'peekViewTitleLabel.foreground': hex('var(--orca-foreground)'),
      'peekViewTitleDescription.foreground': hex('var(--orca-muted-foreground)'),
      'peekViewEditor.background': bg,
      'peekViewEditorGutter.background': bg,
      'peekViewEditor.matchHighlightBackground': hex('color-mix(in srgb, var(--tone-caution) 28%, transparent)'),
      'peekViewResult.background': hex('var(--surface)'),
      'peekViewResult.fileForeground': hex('var(--orca-foreground)'),
      'peekViewResult.lineForeground': hex('var(--orca-muted-foreground)'),
      'peekViewResult.selectionBackground': hex('var(--ctl-hover)'),
      'peekViewResult.selectionForeground': hex('var(--orca-foreground)'),
      'list.focusOutline': hex('var(--focus)'),
      'list.focusBackground': hex('var(--ctl-hover)'),
      'list.hoverBackground': hex('var(--ctl)'),
      'list.inactiveSelectionBackground': hex('var(--ctl-hover)'),
      'list.inactiveSelectionForeground': hex('var(--orca-foreground)'),
      'badge.background': hex('var(--ctl-hover)'),
      'badge.foreground': hex('var(--orca-foreground)'),
      'peekViewResult.matchHighlightBackground': hex('color-mix(in srgb, var(--tone-caution) 24%, transparent)')
    }
  })
  monaco.editor.setTheme('orca')
  for (const code of document.querySelectorAll<HTMLElement>('code[data-lang]')) void colour(code) // the same class is another colour now
  for (const redraw of rowColours) redraw()
}

// HTML inside and out: Monaco has no grammar of its own for them.
monaco.languages.register({ id: 'html', extensions: ['.vue', '.svg'] })
export const syntaxLanguage = (tag: string) => {
  const name = tag.toLowerCase()
  return name ? monaco.languages.getLanguages().find((l) => [l.id, ...(l.aliases ?? [])].some((x) => x.toLowerCase() === name) || l.extensions?.includes(`.${name}`)) : undefined
}
const rowColours = new Set<() => void>()
export function onRowColours(redraw: () => void) {
  rowColours.add(redraw)
  return () => { rowColours.delete(redraw) }
}
type Runs = { of: string; n: number }[]
export type RowColours = (Runs | undefined)[]
/** Of Monaco's HTML only each stretch's length and class are read. */
const runsOf = async (text: string, lang: string): Promise<Runs> => {
  const html = await monaco.editor.colorize(text, lang, { tabSize: 1 }).catch(() => '')
  return [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('[class^="mtk"], br')].map((e) => ({ of: e.className, n: e.tagName === 'BR' ? 1 : e.textContent!.length }))
}
export async function colour(code: HTMLElement) {
  await null
  if (!code.closest('.md, .form-row')) return // the list put a row in its place (conversation.tsx foldCode)
  putRuns(code, await runsOf(code.textContent!, code.dataset.lang!))
}
/** The rows of a hunk, a side at a time: what a line is can be told by the ones before it, as in a comment over several lines. */
export async function rowRuns(all: readonly { type: string; text: string }[], path: string, publish: (colours: RowColours) => boolean) {
  const lang = syntaxLanguage(path.slice(path.lastIndexOf('.') + 1))?.id
  if (!lang) return
  for (const other of ['add', 'del']) {
    const side = all.map((row, index) => ({ row, index })).filter(({ row }) => row.type !== other)
    // shortcut: a hunk that begins inside a comment is known by the `*` of its line alone, other text over several lines is not. Needs the file's text.
    const inside = lang !== 'markdown' && /^\s*\*(\s|\/|$)/.test(side[0]?.row.text ?? '')
    const lines: Runs[] = [[]]
    // A carriage return would be one break with the line feed after it.
    for (const run of await runsOf([...(inside ? ['/*'] : []), ...side.map(({ row }) => row.text.replaceAll('\r', ' '))].join('\n'), lang)) {
      lines.at(-1)!.push(run)
      if (!run.of) lines.push([])
    }
    if (inside) lines.shift()
    const result: RowColours = []
    side.forEach(({ row, index }, i) => {
      const runs = lines[i]
      if ((other === 'del' || row.type === 'del') && runs?.reduce((sum, x) => sum + x.n, 0) === row.text.length + 1) result[index] = runs
    })
    if (!publish(result)) return
  }
}
/** The text on screen stays the very same, with its links. */
function putRuns(code: HTMLElement, runs: Runs) {
  const text = code.textContent!
  if (runs.reduce((sum, x) => sum + x.n, 0) !== text.length + 1) return // plain; the last line has a break too
  for (const old of code.querySelectorAll('[class^="mtk"]')) old.replaceWith(...old.childNodes)
  code.normalize()
  const nodes: Text[] = []
  for (const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT); walker.nextNode(); ) nodes.push(walker.currentNode as Text)
  let run = 0
  for (const node of nodes) {
    const parts: (Node | string)[] = []
    for (let at = 0; at < node.length; ) {
      while (!runs[run]!.n) run++
      const { of, n } = runs[run]!
      const part = node.data.slice(at, at + n)
      parts.push(of ? h('span', { class: of }, part) : part)
      at += part.length
      runs[run]!.n -= part.length
    }
    node.replaceWith(...parts)
  }
}

/** The file's section while any of it is on screen. */
export function inView(path: string | undefined) {
  const section = sections.get(path ?? '')?.section
  if (!section) return
  const view = diffEl.getBoundingClientRect()
  const at = section.getBoundingClientRect()
  return at.bottom > view.top && at.top < view.bottom ? section : undefined
}

// ---- syntax colours: each hunk starts in the state the whole file has there ----
type State = { clone(): State; equals(other: State): boolean }
type Support = {
  getInitialState(): State
  tokenizeEncoded(text: string, hasEOL: boolean, state: State): { tokens: Uint32Array; endState: State }
  getLoadStatus?(): { loaded: true } | { loaded: false; promise: Promise<void> }
}
type TokenChange = { semanticTokensApplied: boolean; ranges: unknown[] }
type Grammar = {
  _tokenizer: { tokenizationSupport: Support; initialState: State; guessStartState(line: number): State } | null
  refreshAllVisibleLineTokens(): void
  todo_resetTokenization(): void
  _onDidChangeTokens?: { fire(change: TokenChange): void }
  setTokens(tokens: unknown): { changes: unknown[] }
}
type DiffModel = monaco.editor.ITextModel & {
  onWillDispose(listener: () => void): void
  isDisposed(): boolean
  tokenization: { tokens: { get(): Grammar }; resetTokenization(): void; hasAccurateTokensForLine?(line: number): boolean }
}
type Nos = (number | undefined)[]
type Source = { host: HTMLElement; key: string; read(): Promise<string | undefined> }

type Job = () => Promise<void>
const pending = new Map<HTMLElement, Set<Job>>()
const visible = new Set<HTMLElement>()
const reading = new Set<Job>()
const observer = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const host = target as HTMLElement
    if (isIntersecting && pending.has(host)) visible.add(host)
    else visible.delete(host)
  }
  drain()
})

function drain() {
  for (const host of visible) {
    const box = host.getBoundingClientRect()
    const clip = host.closest('.diff')?.getBoundingClientRect()
    if (!host.isConnected || !box.height || box.bottom <= Math.max(0, clip?.top ?? 0) ||
      box.top >= Math.min(innerHeight, clip?.bottom ?? innerHeight)) continue
    for (const job of pending.get(host)!) {
      if (reading.size === 3) return
      release(host, job)
      reading.add(job)
      void job().finally(() => release(host, job))
    }
  }
}

// An abandoned read keeps running for the shared cache, so it may finish beside three new ones.
function release(host: HTMLElement, job: Job) {
  const jobs = pending.get(host)
  if (jobs?.delete(job) && !jobs.size) {
    pending.delete(host)
    visible.delete(host)
    observer.unobserve(host)
  }
  if (reading.delete(job)) setTimeout(drain)
}

type Guard = <T>(call: () => T, fallback: T) => T
class DiffState implements State {
  constructor(readonly line: number, readonly inner: State, readonly guard: Guard) {}
  clone() { return this.guard(() => new DiffState(this.line, this.inner.clone(), this.guard), this) }
  equals(other: State) {
    return other instanceof DiffState && other.line === this.line && this.guard(() => this.inner.equals(other.inner), false)
  }
}

const MAX_LINES = 20_000
const configure = new WeakMap<monaco.editor.ITextModel, (nos: Nos, source?: Source) => void>()
const stateOK = (state: State) => typeof state?.clone === 'function' && typeof state.equals === 'function'
const noop = () => {}

export function diffSyntax(model: monaco.editor.ITextModel, nos: Nos, source?: Source) {
  if (!configure.has(model)) configure.set(model, install(model as DiffModel))
  configure.get(model)!(nos, source)
}

/** A unified view's deleted lines are copies of the old side's tokens, which Monaco draws again at most once. Draw them
 *  again when the last tokens are in: any zone change on the old side makes Monaco lay out its own zones again. */
export function repaintDeleted(ed: monaco.editor.IStandaloneDiffEditor, original: monaco.editor.ITextModel, isSplit: () => boolean) {
  const model = original as DiffModel
  try {
    const grammar = model.tokenization.tokens.get()
    const setTokens = grammar.setTokens
    if (typeof setTokens !== 'function') return
    let stale = false
    // Not onDidChangeTokens: it says nothing when the last lines already had the right tokens from Monaco's first guess.
    grammar.setTokens = (tokens) => {
      const result = setTokens.call(grammar, tokens)
      stale ||= result.changes.length > 0
      if (stale) queueMicrotask(() => {
        if (!stale || model.isDisposed() || !model.tokenization.hasAccurateTokensForLine?.(model.getLineCount())) return
        stale = false
        if (isSplit()) return
        ed.getOriginalEditor().changeViewZones((zones) => {
          zones.removeZone(zones.addZone({ afterLineNumber: 0, heightInPx: 0, domNode: document.createElement('div') }))
        })
      })
      return result
    }
  } catch {}
}

/** Colours the code down to `bottom` now if that is little: Monaco does it a moment after it is on screen. Removed lines of a unified view are copies, and come later. */
export function colourTo({ editor, split }: Section, bottom: number) {
  let left = 5000 // characters of both sides, about 2 ms
  const sides = [editor!.getModifiedEditor(), ...(split ? [editor!.getOriginalEditor()] : [])].map((ed) => {
    const model = ed.getModel()!
    // Many short lines can take longer than a few long ones.
    if (model.getLineCount() > 128 && ed.getTopForLineNumber(129) < bottom) left = -1
    let n = 1
    for (; left >= 0 && n <= model.getLineCount() && ed.getTopForLineNumber(n) < bottom; n++) left -= model.getLineMaxColumn(n)
    return () => model.tokenization.forceTokenization(n - 1)
  })
  if (left >= 0) for (const colour of sides) colour()
}

function install(model: DiffModel): (nos: Nos, source?: Source) => void {
  try {
    const t = model.tokenization
    if (typeof t?.tokens?.get !== 'function' || typeof t.resetTokenization !== 'function' ||
      typeof model.onWillDispose !== 'function') return noop
    const grammar = t.tokens.get()
    const refresh = grammar?.refreshAllVisibleLineTokens
    const reset = grammar?.todo_resetTokenization
    if (typeof refresh !== 'function' || typeof reset !== 'function' || !('_tokenizer' in grammar)) return noop

    let current: { nos: Nos; source?: Source } | undefined
    let starts: number[] = []
    let text: string | undefined
    let seeds = new Map<number, State>()
    let support: Support | undefined
    let scan = 0
    let undo = noop
    let cancel = noop
    let active = true
    const disable = () => {
      if (!active) return
      active = false
      cancel()
      grammar.refreshAllVisibleLineTokens = refresh
      try { undo() } catch {}
      // Leave an in-flight Monaco tokenization call before discarding its wrapped states.
      queueMicrotask(() => { if (current) try { reset.call(grammar) } catch {} })
    }
    const guard: Guard = (call, fallback) => {
      try { return call() } catch { disable(); return fallback }
    }

    function* checkpoints(actual: Support, raw: string, input: Nos) {
      // shortcut: replay at most 512 Ki UTF-16 code units or 20,000 lines per side; later hunks start fresh.
      const lines = raw.slice(0, 512 * 1024).split(/\r\n|\r|\n/, MAX_LINES + 1)
      if (lines.length > MAX_LINES || raw.length > 512 * 1024) lines.pop()
      const targets: [number, number][] = []
      for (let row = 0; row < input.length; ) {
        const no = input[row]
        const start = row++
        if (no === undefined || no <= 1 || no > lines.length) { yield; continue }
        let matches = lines[no - 1] === model.getLineContent(start + 1)
        while (starts[row] === start) {
          matches &&= lines[input[row]! - 1] === model.getLineContent(row + 1)
          row++
          yield
        }
        if (matches) targets.push([no, start])
        yield
      }
      const found = new Map<number, State>()
      let state = actual.getInitialState()
      let line = 1
      for (const [no, row] of targets.sort(([a], [b]) => a - b)) {
        while (line < no) {
          state = actual.tokenizeEncoded(lines[line++ - 1]!, true, state.clone()).endState
          yield
        }
        found.set(row, state)
      }
      return found
    }

    function seed(actual: Support, raw: string, input: Nos) {
      const run = ++scan
      const work = checkpoints(actual, raw, input)
      const step = (idle: IdleDeadline) => guard(() => {
        if (!active || scan !== run) return
        const until = performance.now() + 4
        for (let i = 0; i < 1000; i++) {
          const result = work.next()
          if (result.done) {
            const load = actual.getLoadStatus?.()
            if (load && !load.loaded) {
              void load.promise.then(() => {
                if (active && scan === run) seed(actual, raw, input)
              }, () => {
                if (active && scan === run) disable()
              })
            } else {
              const fresh = actual.getInitialState()
              if ([...result.value.values()].every((state) => state.equals(fresh))) return
              seeds = result.value
              // Use up Monaco's own single redraw of the deleted lines now: during the reset it would copy blank ones.
              grammar._onDidChangeTokens?.fire({ semanticTokensApplied: false, ranges: [] })
              t.resetTokenization()
            }
            return
          }
          if (performance.now() >= until || (!idle.didTimeout && idle.timeRemaining() <= 1)) break
        }
        requestIdleCallback(step, { timeout: 100 })
      }, undefined)
      requestIdleCallback(step, { timeout: 100 })
    }

    const usable = (tokenizer: Grammar['_tokenizer']) => {
      if (tokenizer === null) return true // A lazy language may not have loaded yet.
      const actual = tokenizer?.tokenizationSupport
      return typeof tokenizer?.guessStartState === 'function' && stateOK(tokenizer.initialState) &&
        typeof actual?.getInitialState === 'function' && typeof actual.tokenizeEncoded === 'function' &&
        (actual.getLoadStatus === undefined || typeof actual.getLoadStatus === 'function')
    }
    if (!usable(grammar._tokenizer)) return noop
    model.onWillDispose(() => { active = false; cancel(); current = undefined })
    // The bundled provider registry is per language. Hook the model's grammar after each reset.
    grammar.refreshAllVisibleLineTokens = () => {
      guard(() => {
        const tokenizer = grammar._tokenizer
        if (tokenizer === null || tokenizer?.initialState instanceof DiffState) return
        if (!usable(tokenizer)) { disable(); return }
        const actual = tokenizer.tokenizationSupport
        const original = { initialState: tokenizer.initialState, tokenizationSupport: actual, guessStartState: tokenizer.guessStartState }
        undo = () => Object.assign(tokenizer, original)
        const initial = actual.getInitialState()
        if (!stateOK(initial)) { disable(); return }
        const at = (row: number) => new DiffState(row, seeds.get(row) ?? initial, guard)
        tokenizer.initialState = at(0)
        tokenizer.guessStartState = (line) => at(line - 1)
        tokenizer.tokenizationSupport = {
          getInitialState: () => at(0),
          tokenizeEncoded: (code, eol, state) => {
            const { line, inner } = state as DiffState
            const empty = () => ({ tokens: new Uint32Array(), endState: at(line + 1) })
            return guard(() => {
              if (current?.nos[line] === undefined) return empty()
              const out = actual.tokenizeEncoded(code, eol, starts[line] === line ? at(line).inner.clone() : inner)
              if (!stateOK(out.endState) || !(out.tokens instanceof Uint32Array)) throw new Error('Invalid Monaco tokens')
              return { tokens: out.tokens, endState: new DiffState(line + 1, out.endState, guard) }
            }, undefined) ?? empty()
          }
        }
        if (support !== actual) {
          support = actual
          seeds.clear()
          if (text !== undefined && current) seed(actual, text, current.nos)
        }
      }, undefined)
      guard(() => refresh.call(grammar), undefined)
    }

    return (nos, source) => guard(() => {
      if (!active || (current?.nos === nos && current.source?.key === source?.key)) return
      const input = current = { nos, source }
      cancel()
      text = undefined
      seeds.clear()
      scan++
      let start = 0
      starts = nos.map((no, i) => {
        if (no === undefined || no - 1 !== nos[i - 1]) start = i
        return start
      })
      t.resetTokenization()
      if (!active || !source || !nos.some((no, i) => starts[i] === i && no !== undefined && no > 1 && no <= MAX_LINES)) return
      const job = async () => {
        try {
          const raw = await source.read()
          if (active && current === input && raw !== undefined) {
            text = raw
            if (support) seed(support, raw, nos)
          }
        } catch {}
      }
      const jobs = pending.get(source.host) ?? new Set<Job>()
      jobs.add(job)
      pending.set(source.host, jobs)
      cancel = () => release(source.host, job)
      observer.observe(source.host)
      // A new revision can queue work on a host that is already intersecting.
      setTimeout(drain)
    }, undefined)
  } catch {
    return noop
  }
}
