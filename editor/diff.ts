import type { PluginRequestInput } from 'orca'
import { frameRequest, onFrame, sent, tab, store } from './pending'
import type { FileRow } from './panel/panel'
// The DOM helpers, and the diff: one Monaco diff editor per file, stacked, with the finding cards, GitHub
// threads and outdated snippets as zones; and the Monaco theme from Orca's --orca-* variables.
import { fileStatus, type FileStatus, type Hunk, isOneSided, type Review, type ReviewFile, type SelectionExplanation } from '../src/format'
import { needsDecision, orderFindings } from '../src/decisions'
import { buildSides, findingLines, foldAround, hunkChanges, hunkOf, hunkRanges, isSplit as splitIn, modelLine, sameShared, type Sides, splitAnchor, splitTwins, zoneAnchors } from '../src/diff-model'
import { agentQuestionError, bundlesOf, byReason, guidedReason, guideOrder, latestAgentAnswer, type OrderStep, requestOrder, restoreReviewOrder, type ReviewOrder, type ReviewRule, readFirst, ruleOrder, skimmed, turnOf, waitingForAgent } from '../src/panel-model'
import * as monaco from '../vendor/monaco/monaco.js'
import { behaviorId, failNote, focusAnchor, focusSoon, type HubHost } from './github'
import { anchorLine, type DiffSide, dragLines, type LineAnchor, oldAnchor, rangeAnchor } from '../src/gh-model'
import { type Action, ariaKey, codeOf, keyOf, keyStamp, locale, t, withKey } from '../src/i18n'
import { quoteOf, selectionBase, selectionChanged, selectionHead } from '../src/cursor/interact'
import { allDrawn, changedPlaces, fileSizes, focusBehavior, pickedBehavior, autoOpen, beforePress, counts, cursor, explanationMarks, current, currentId, currentLine, diffEl, diffLoad, loadDiff, expanded, flash, focusFinding, focusMode, foldFile, foldKept, holdZone, hub, isSplit, lineCounts, lvl, mode, openFileSection, openInOrca, openSelectionAnswer, openTexts, putBack, readingOrder, render, restore, review, setCurrentLine, settleUntil, sevVar, splitRoom, typography, viewState } from './main'
import { checksOf, delta, diffText, live, pendingAgentRequests, scrollToCurrent, walk } from './walk'
import { deferFindingCardRedraw, earlierOpen, openSuggestions, renderCard } from './cards'
import { noteCard } from './note'
import { drawIn, owned, type ReactElement } from './ui'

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
/** Opens the file in Orca's editor, as the key does. */
export const openFileButton = (path: string) => button([t('file.open'), keyTag('openFile')], { class: 'btn', 'aria-label': t('file.openAria', { path }), 'aria-keyshortcuts': ariaKey('openFile') }, () => openInOrca(path))
export const now = () => new Date().toISOString()
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

// ---- the diff: one Monaco diff editor per file, stacked ----
/** `pad`: the part of its height that is room above the card (layTwins). */
type CardZone = monaco.editor.IViewZone & { pad: number; slot?: HTMLElement }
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
  /** Split view: the empty zones on the original side that keep each card's place there. Monaco's diff editor
   *  lines the two sides up itself, counting these zones and wrapped lines; padding of our own on top made it
   *  pad back, and the space grew with every layout (a file thousands of pixels tall, mostly blank). */
  twins: string[]
  /** Each card's twin on the other side, with the card's own line and side (layTwins). `above`: beside the card in the new side's column under the same line, a zone of its own on the original side. */
  mates: { card: CardZone; cardId: string; line: number; side: 'old' | 'new'; zone: monaco.editor.IViewZone; id: string; above?: { zone: monaco.editor.IViewZone; id: string } }[]
  /** The cards in the new side's own column, by the line they are under. */
  inline: Map<number, CardZone>
  deco?: { original: monaco.editor.IEditorDecorationsCollection; modified: monaco.editor.IEditorDecorationsCollection }
  behaviorWidgets?: { widgets: { editor: monaco.editor.ICodeEditor; widget: monaco.editor.IContentWidget }[]; key: string }
  marks?: { editor: monaco.editor.ICodeEditor; widget: monaco.editor.IGlyphMarginWidget }[]
  split: boolean
  /** Monaco has computed this editor's diff once (its height is final until something changes). */
  diffed?: boolean
  /** The text was replaced: fold its unchanged lines anew once its diff is in, but not those that were unfolded, `lines` of `sides`. */
  refold?: { sides: Sides; lines: number[] }
  /** The height it had at the last visit, held until its diff is in. */
  tall?: number
  /** What the editor last drew (sectionSig); render() skips files whose signature is the same. */
  sig?: string
  syntaxContent?: ReviewFile['content']
  drawn?: Hunk[]
}
export const sections = new Map<string, Section>()
/** Open files without their editor yet: a return draws the ones on screen first (drawSeen), the others once those show (drawRest). */
export const undrawn = new Set<string>()

const lineHeight = () => (typography.lineHeight ?? 0) >= 8 ? typography.lineHeight! : Math.round((typography.fontSize ?? 13) * 1.5)

export function refreshBehaviorWidgets() {
  const focused = document.activeElement?.closest<HTMLElement>('.changed-behavior-inline')?.dataset.anchor
  const places = changedPlaces()
  for (const [path, s] of sections) {
    const selected = pickedBehavior?.path === path ? pickedBehavior : undefined
    const entries = places.filter((p) => p.path === path)
    if (!entries.length && !s.behaviorWidgets) continue
    const key = JSON.stringify([selected ?? null, entries, s.split])
    if (s.behaviorWidgets?.key === key) continue
    for (const { editor, widget } of s.behaviorWidgets?.widgets ?? []) editor.removeContentWidget(widget)
    const widgets: NonNullable<Section['behaviorWidgets']>['widgets'] = []
    s.behaviorWidgets = { widgets, key }
    const file = review?.files.find((f) => f.path === path)
    if (!s.editor || !s.models || !file) continue
    for (const place of entries) {
      const side = place.side === 'old' ? 'LEFT' : 'RIGHT'
      const original = s.split ? oldAnchor(file, side, place.line) : undefined
      const editor = original ? s.editor.getOriginalEditor() : s.editor.getModifiedEditor()
      const lineNumber = original ?? anchorLine(file, side, place.line)
      if (!lineNumber) continue
      const column = (original ? s.models.original : s.models.modified).getLineContent(lineNumber).length + 1
      const open = selected?.line === place.line && selected.side === place.side
      // Unified deletions sit in Monaco's own zone. Use the same adjacent anchor as GitHub left-side threads.
      const prefix = side === 'LEFT' && !original ? `−L${place.line} · ` : ''
      const label = h('span', {}, open ? '…' : prefix + place.text)
      const note = button(label, { class: 'changed-behavior-inline', title: t('behavior.title'),
        // 24px to press, centred on a line that is often lower.
        style: `margin-top: ${(lineHeight() - 24) / 2}px`,
        'aria-label': prefix + place.text, 'data-anchor': behaviorId(place), 'aria-expanded': String(open), 'data-side': place.side, 'data-line': String(place.line) }, () => focusBehavior(place))
      note.addEventListener('mousedown', (event) => event.stopPropagation())
      const widget = {
        getId: () => `behavior-${place.side}-${place.line}`, getDomNode: () => note,
        getPosition: () => {
          const position = { lineNumber, column }
          const at = editor.getScrolledVisiblePosition(position)
          const available = (editor.getDomNode()?.clientWidth ?? 0) - (at?.left ?? 0) - 15
          label.style.maxWidth = `${Math.max(0, available)}px` // Monaco sets its own on the button
          return at && available >= 24 ? { position, preference: [0] } : null
        }
      }
      widgets.push({ editor, widget })
      editor.addContentWidget(widget)
    }
  }
  if (focused && document.activeElement === document.body) focusAnchor(focused)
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
export const fileFolded = (r: Review, path: string) => foldKept(r, path) ?? !(opensItself(r, path) || expanded.has(path))

const splitOnScreen = (path: string) => splitRoom() && isSplit(path)

/** `first`: a return's first draw, given the heights the files had. Only what is on screen gets its editor. */
export function renderDiff(r: Review, returning = false, resizeCard?: string, first?: Record<string, number>) {
  diffEl.classList.toggle('focus', focusMode)
  const cur = current()
  const files = filesShown(r)
  const changes = delta()
  const fixed = new Set(changes.fixed)
  const news = new Set(changes.answered)
  if (returning) undrawn.clear()
  files.forEach((file, i) => {
    let s = sections.get(file.path)
    if (!s) {
      s = { section: h('section', { class: 'file', 'aria-label': file.path }), head: h('header'), track: h('div', { class: 'track' }), host: h('div', { class: 'host' }), loose: h('div', { class: 'loose' }), top: h('div', { class: 'gh-top' }), layer: h('div', { class: 'zone-layer' }), sides: buildSides(file), key: '', zones: [], twins: [], mates: [], inline: new Map(), split: false }
      s.track.append(s.host)
      s.section.append(s.head, s.top, s.track, s.loose)
      sections.set(file.path, s)
      fileSizes.observe(s.section)
    }
    if (diffEl.children[i] !== s.section) diffEl.insertBefore(s.section, diffEl.children[i] ?? null)
    const findings = r.findings.filter((f) => f.file === file.path)
    const away = i >= r.files.length
    const collapsed = fileFolded(r, file.path)
    const status = fileStatus(file)
    s.section.className = `file${collapsed ? ' collapsed' : ''}${cur?.file === file.path ? ' current' : ''}${status === 'modified' ? '' : ` one-sided ${status === 'deleted' ? 'deleted' : 'added'}`}`
    const head = fileHead(file, collapsed, away)
    if (explanationMarks !== 'off') {
      const sides = s.drawn === file.hunks ? s.sides : buildSides(file)
      for (const x of r.selectionExplanations ?? []) {
        if (x.path !== file.path || (!collapsed && file.hunks && markRows(r, sides, file, splitOnScreen(file.path), x).some(([no]) => no === x.line))) continue
        head.append(markButton(r, x, true))
      }
    }
    s.section.replaceChild(head, s.head)
    s.head = head
    // A file GitHub gave no lines for (binary, no patch, a pure rename) says so instead of an empty editor.
    const cards = () => [...findings.map((f) => owned(renderCard(f), f.id)), ...r.notes.filter((n) => n.file === file.path).map(noteCard)]
    const note = away ? t('section.outside') : file.note && file.note !== 'rebuilt' && file.note !== 'emptied' && !file.hunks?.length ? t(`file.note.${file.note}`) : undefined
    s.track.hidden = s.host.hidden = collapsed || !file.hunks || !!note
    drawIn(s.top, collapsed ? null : hub.fileThreads(file.path))
    drawIn(s.loose, collapsed ? null
      : note ? [owned(h('div', { class: 'hunk-head file-note' }, note), 'note'), ...cards()]
      : !file.hunks ? [owned(h('div', { class: 'hunk-head' }, linesNote() ?? t('diff.loading')), 'note'), ...cards()] : null)
    if (!collapsed && file.hunks && !note) {
      if (first && !s.editor) {
        undrawn.add(file.path)
        s.tall = first[r.files.indexOf(file)]
        s.track.style.height = `${s.tall ?? s.sides.newNos.length * lineHeight()}px`
      }
      if (!undrawn.has(file.path)) drawFile(s, file, r, fixed, news, returning)
    }
  })
  for (const [path, s] of sections)
    if (!files.some((f) => f.path === path)) {
      s.editor?.dispose()
      s.models?.original.dispose()
      s.models?.modified.dispose()
      s.section.remove()
      sections.delete(path)
      undrawn.delete(path)
    }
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

/** Draws an open file: its editor is only redone when something it shows changed (each redo relays its zones). */
function drawFile(s: Section, file: ReviewFile, r: Review, fixed: Set<string>, news: Set<string>, returning = false) {
  const sig = sectionSig(file, r, fixed, news)
  if (s.sig !== sig || !s.editor || s.drawn !== file.hunks || s.syntaxContent !== file.content) {
    // Monaco replaces the zones with the cards inside them, which would cancel pointer capture.
    if (deferFindingCardRedraw(s.host, r)) return
    try {
      updateEditor(s, file, r, news)
    } catch (e) {
      reportError(e) // The files after this one still have to be drawn; this one is tried again on the next draw.
      s.sig = undefined
      return
    }
  }
  s.sig = sig
  s.drawn = file.hunks
  s.syntaxContent = file.content
  if (returning) {
    revealAnchors(s, file.path)
    fitHeight(s)
  }
}
/** Draws the undrawn file that starts nearest to the top of the screen, of those `among` takes. */
function drawNext(among: (box: DOMRect, screen: DOMRect) => boolean): boolean {
  if (!review || diffEl.hidden) return false
  const screen = diffEl.getBoundingClientRect()
  const next = [...undrawn].map((path) => ({ path, box: sections.get(path)!.track.getBoundingClientRect() })).filter(({ box }) => among(box, screen))
    .sort((a, b) => Math.abs(a.box.top - screen.top) - Math.abs(b.box.top - screen.top))[0]
  if (!next) return false
  undrawn.delete(next.path)
  const s = sections.get(next.path)!
  const file = filesShown(review).find((f) => f.path === next.path)
  const changes = delta()
  if (file && !s.host.hidden) drawFile(s, file, review, new Set(changes.fixed), new Set(changes.answered))
  if (!undrawn.size) window.setTimeout(allDrawn) // after the press or the redraw this may be part of
  return true
}
/** The undrawn files on screen; `place` puts the screen back where it was, as each one drawn can move the others. */
export function drawSeen(place = () => {}) {
  const from = undrawn.size
  do place()
  while (drawNext((box, screen) => box.bottom > screen.top && box.top < screen.bottom))
  if (undrawn.size !== from) refreshBehaviorWidgets()
}
let restTimer = 0
/** The files not on screen, one a task from the next one on, so that the screen shows first and stays free; `now`: all of
 *  them, for a press that may go to any. Under a walkthrough none is drawn: leaving it draws them all. */
export function drawRest(now = false) {
  clearTimeout(restTimer)
  if (!undrawn.size) return
  if (!now) return void (restTimer = window.setTimeout(() => drawNext(() => true) && (refreshBehaviorWidgets(), drawRest())))
  while (drawNext(() => true));
  refreshBehaviorWidgets()
}

/** A failed read of the files' lines, in each such file head with 다시 시도. Quiet: the bar announces it once
 *  (main.ts loadDiff), not every file head on every redraw. */
function linesNote() {
  const note = failNote(diffLoad, 'diff', () => loadDiff(true))
  note?.removeAttribute('role')
  return note
}
/** Everything a file's editor, cards and notes depend on. The current card also depends on the open
 *  mode, its expanded parts and its step checks. */
function sectionSig(file: ReviewFile, r: Review, fixed: Set<string>, news: Set<string>): string {
  const cur = current()
  const mine = cur?.file === file.path
  return JSON.stringify([
    r.findings.filter((f) => f.file === file.path),
    r.notes.filter((n) => n.file === file.path),
    // A fix's "new" mark: the seen state loads after the first draw, and goes once looked at.
    r.findings.filter((f) => f.file === file.path && fixed.has(f.id)).map((f) => f.id),
    r.findings.filter((f) => f.file === file.path).map((f) => [f.explain?.requests.filter((q) => q.agent).map(agentQuestionError), news.has(f.id), pendingAgentRequests(f)]),
    hub.sig(file.path),
    file.previousPath, r.repo?.base, r.repo?.mergeBase, r.github?.baseSha, r.github?.mergeBase,
    explanationMarks, selectionHead(r), r.selectionExplanations?.filter((x) => x.path === file.path),
    pickedBehavior?.path === file.path ? pickedBehavior : null,
    splitOnScreen(file.path),
    focusMode,
    typography,
    locale(),
    keyStamp,
    mine && [cur.id, mode, openTexts.has(cur.id), openSuggestions.has(cur.id), checksOf(cur)],
    // Live answer state and the "이전 답" fold are not in the document: without them here the card keeps its last frame.
    r.findings.filter((f) => f.file === file.path && (f.id === live?.id || earlierOpen.has(f.id))).map((f) => [f.id, earlierOpen.has(f.id), f.id === live?.id && [live.state, live.got, live.error, live.progress?.at(-1)]])
  ])
}

const statusLabel = (st: Exclude<FileStatus, 'modified'>) => t(`file.${st}`)
function fileHead(file: ReviewFile, collapsed: boolean, away = false) {
  const status = fileStatus(file)
  const { plus, minus } = lineCounts(file)
  return h(
    'header',
    { class: 'file-head', 'data-anchor': `code-file.${file.path}` },
    h('span', { role: 'heading', 'aria-level': '2', style: 'display: contents' }, button(file.path, { class: 'name', 'aria-expanded': String(!collapsed) }, () => {
      foldFile(file.path, !collapsed)
      if (collapsed) openFileSection(file.path)
      render()
      sections.get(file.path)?.head.querySelector<HTMLElement>('.name')?.focus({ preventScroll: true })
    })),
    file.previousPath ? h('span', { class: 'file-status renamed', title: file.previousPath }, t('file.renamedFrom', { path: file.previousPath })) : null,
    status === 'modified' || file.note === 'emptied' ? null : h('span', { class: `file-status ${status}` }, statusLabel(status)),
    file.note === 'rebuilt' ? h('span', { class: 'file-status', title: t('file.note.rebuiltTitle') }, t('file.note.rebuilt')) : null,
    // Outside the change: no line counts, and nothing on GitHub to mark viewed.
    ...(away ? [] : [h('span', { class: 'plus' }, `+${plus}`), h('span', { class: 'minus' }, `−${minus}`), ...hub.fileHeadExtras(file.path)]),
    h('span', { class: 'gh-pair' }, ...(hub.active() && !away ? ['comment', 'ask'] as const : ['ask'] as const).map((x) => {
      const name = t(x === 'ask' ? 'gh.askFile' : 'gh.commentFile')
      return selButton(x, { 'aria-label': name, title: name, 'data-anchor': `${x}-file:${file.path}` }, () => hub.compose(file.path, undefined, undefined, undefined, x === 'ask' ? x : undefined))
    })),
    openFileButton(file.path)
  )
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
const editorOptions = (file: ReviewFile): monaco.editor.IDiffEditorOptions => ({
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
  // Focus view folds quiet context; lines with a finding stay (see revealAnchors).
  hideUnchangedRegions: { enabled: focusMode, contextLineCount: 2, minimumLineCount: 3, revealLineCount: 20 }
})

function colorDiff(s: Section, file: ReviewFile, r: Review) {
  const base = { host: s.host, ...diffText('base', file.path, r) }
  const right = fileStatus(file) === 'deleted' ? base : { host: s.host, ...diffText('head', file.path, r) }
  diffSyntax(s.models!.original, s.sides.oldNos, base)
  diffSyntax(s.models!.modified, s.sides.newNos, right)
}

function updateEditor(s: Section, file: ReviewFile, r: Review, news: Set<string>) {
  if (s.behaviorWidgets) s.behaviorWidgets.key = ''
  const key = JSON.stringify(file.hunks)
  const split = splitOnScreen(file.path)
  if (!s.editor) {
    const uri = (side: string, path = file.path) => monaco.Uri.parse(`review-${side}:/${path.split('/').map(encodeURIComponent).join('/')}${path === file.path ? '' : '?' + encodeURIComponent(file.path)}`)
    s.key = key
    s.sides = buildSides(file)
    // Models start with their text, so the first diff Monaco computes is the real one.
    s.models = { original: monaco.editor.createModel(s.sides.original, undefined, uri('original', file.previousPath)), modified: monaco.editor.createModel(s.sides.modified, undefined, uri('modified')) }
    colorDiff(s, file, r)
    s.editor = monaco.editor.createDiffEditor(s.host, { ...editorOptions(file), renderSideBySide: split, useInlineViewWhenSpaceIsLimited: false, theme: 'orca' })
    counts.editors++
    exposeZones(s.editor.getOriginalEditor())
    exposeZones(s.editor.getModifiedEditor())
    s.editor.setModel(s.models)
    repaintDeleted(s.editor, s.models.original, () => !!s.split)
    s.host.append(s.layer)
    const sideways = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || (e.target as Element).closest('.peekview-widget')) return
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
        if (s.editor !== ed) return
        layTwins(s) // lines can wrap to other rows now
        fitHeight(s)
      })
    }
    ed.getOriginalEditor().onDidContentSizeChange(fit)
    mod.onDidContentSizeChange(fit)
    const positionBehavior = () => {
      for (const { editor, widget } of s.behaviorWidgets?.widgets ?? []) editor.layoutContentWidget(widget)
      placeColumns(s)
      fitBehaviorBox(s)
    }
    mod.onDidLayoutChange(positionBehavior)
    mod.onDidScrollChange(positionBehavior)
    ed.getOriginalEditor().onDidLayoutChange(positionBehavior)
    ed.getOriginalEditor().onDidScrollChange(positionBehavior)
    ed.onDidUpdateDiff(() => {
      s.diffed = true
      if (s.refold) {
        const { sides, lines } = s.refold
        s.refold = undefined
        // Monaco takes every line of a new text as unfolded by the person, also for a later Focus view.
        foldAll(ed)
        if (focusMode) unfold(ed, sameShared(sides, s.sides, lines))
        syncScroll(s) // folded, the code was too short for its place
      }
      layTwins(s)
      positionBehavior()
      requestAnimationFrame(() => { if (s.editor === ed) revealAnchors(s, file.path) })
      fit()
    })
    s.host.addEventListener('mouseover', (e) => {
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
      if (beforePress(e.event.browserEvent)) return
      const line = e.target.position?.lineNumber
      if (!line) return
      const no = s.sides.newNos[line - 1]
      if (e.target.type === 2 || e.target.type === 3) {
        const hit = review?.findings.find((f) => f.file === file.path && f.line === no)
        if (hit) return focusFinding(hit.id, false)
      }
      if (no) setCurrentLine({ file: file.path, line: no })
    })
    commentWidget(s, file.path, mod, 'new')
    commentWidget(s, file.path, ed.getOriginalEditor(), 'old')
    plusGutter(s, file.path, mod, 'new')
    plusGutter(s, file.path, ed.getOriginalEditor(), 'old')
  }
  const ed = s.editor
  if (s.key !== key) {
    s.key = key
    s.refold ??= { sides: s.sides, lines: focusMode ? unfolded(ed) : [] }
    s.sides = buildSides(file)
    s.models!.original.setValue(s.sides.original)
    s.models!.modified.setValue(s.sides.modified)
  }
  const sides = s.sides
  colorDiff(s, file, r)
  ed.updateOptions({ ...editorOptions(file), renderSideBySide: split })
  revealAnchors(s, file.path)
  ed.getOriginalEditor().updateOptions({ lineNumbers: (n) => String(sides.oldNos[n - 1] ?? ''), tabIndex: split ? 0 : -1 }) // unified hides it
  ed.getModifiedEditor().updateOptions({ lineNumbers: (n) => String(sides.newNos[n - 1] ?? '') })
  s.split = split
  decorate(s, file.path, r, news)
  placeZones(s, file.path, r)
  fitHeight(s)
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
    // The panel scrolls, not the editor; a sideways wheel scrolls its long lines (as the file diffs do).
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
  for (const [id, sn] of snips) if (!snipsShown.has(id)) disposeSnip(id, sn)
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
/** What C does in that code; undefined anywhere else. */
export const lineComment = () => (keyed && !walk && keyed.at === currentId && keyed.ed.hasTextFocus() ? keyed.comment : undefined)
const lastLine = (sel: monaco.editor.ISelection) => (sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber)

/** Lucide message-square and circle-question-mark (ISC). */
const SEL_ICONS = {
  comment: '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>',
  ask: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'
}
function selButton(icon: keyof typeof SEL_ICONS, attrs: Record<string, string | undefined>, onClick: () => void) {
  const b = button([], { class: 'btn sm', ...attrs }, onClick)
  b.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SEL_ICONS[icon]}</svg>`
  return b
}

/** A selection of lines gets its buttons at its end: a GitHub comment on those lines (pending review; only with GitHub), and Ask.
 *  The modified side is RIGHT (a deleted file's one editor shows the old side: LEFT); split's left is LEFT. */
function commentWidget(s: Section, path: string, ed: monaco.editor.ICodeEditor, view: 'new' | 'old') {
  const node = h('div', { class: 'gh-sel' })
  let shown = false
  let pos: monaco.editor.IContentWidgetPosition | null = null
  const widget: monaco.editor.IContentWidget = { getId: () => `gh-sel-${view}-${path}`, getDomNode: () => node, getPosition: () => pos }
  /** The person is in this editor: its file is the one in view, and its selection (none: none) the one ? is about. */
  const take = (sel: monaco.editor.ISelection | null) => {
    codeSel = undefined
    tookEd = ed
    if (!sel) return
    const nos = view === 'new' ? s.sides.newNos : s.sides.oldNos
    const end = lastLine(sel)
    setCurrentLine({ file: path, line: nos[end - 1] ?? currentLine?.line ?? 1 })
    if (!review || walk || sel.isEmpty()) return
    const side: DiffSide = view === 'old' || s.section.classList.contains('deleted') ? 'LEFT' : 'RIGHT'
    const anchor = rangeAnchor(nos.slice(sel.startLineNumber - 1, end), side)
    if (typeof anchor !== 'string') codeSel = { ed, at: currentId, path, open: () => openBox(s, path, view, sel.startLineNumber, end, anchor, 'ask') }
    return { anchor, end }
  }
  // Not when the window comes back to the editor it left: the person may have moved on with J since.
  ed.onDidFocusEditorText(() => void (ed !== tookEd && take(ed.getSelection())))
  ed.onDidBlurEditorText(() => void (document.hasFocus() && (tookEd = undefined))) // left for another place on the page, not with the window
  ed.onDidChangeCursorSelection((e) => {
    const sel = e.selection
    const at = e.source === 'api' ? undefined : take(sel)
    if (!at) {
      if (shown) (ed.removeContentWidget(widget), (shown = false))
      if (codeSel?.ed === ed) codeSel = undefined
      return
    }
    const { anchor, end } = at
    // One selection has the buttons, this one: the one before it, in another file or on the other side, is cleared.
    const before = buttonsEd !== ed && buttonsEd?.getPosition()
    if (before) buttonsEd!.setPosition(before)
    buttonsEd = ed
    if (typeof anchor === 'string') drawButtons = undefined, node.replaceChildren(h('span', { class: 'gh-sel-why' }, t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff')))
    else {
      const open = (action?: 'ask') => () => {
        ed.removeContentWidget(widget)
        shown = false
        openBox(s, path, view, sel.startLineNumber, end, anchor, action)
      }
      const ask = t('select.askAgent')
      drawButtons = () => node.replaceChildren(
        ...(hub.active() ? [selButton('comment', { 'aria-label': t('gh.comment'), title: t('gh.commentTitle') }, open())] : []),
        selButton('ask', { 'aria-label': ask, title: withKey(ask, 'ask'), 'aria-keyshortcuts': ariaKey('ask') }, open('ask'))
      )
      drawButtons()
    }
    // On the last selected line, right of its text: below it a thread card (a view zone) would cover the button.
    pos = { position: { lineNumber: end, column: ed.getModel()?.getLineMaxColumn(end) ?? 1 }, preference: [monaco.editor.ContentWidgetPositionPreference.EXACT] }
    if (shown) ed.layoutContentWidget(widget)
    else (ed.addContentWidget(widget), (shown = true))
  })
}

/** The code selection the inline box would open on (? opens it, like the selection's button), only while it is what the
 *  person looks at: the finding it was made on (`at`) still current, its file the one in view, and no walkthrough open. */
let tookEd: monaco.editor.ICodeEditor | undefined // the code editor the person was in last
/** The newest selection's buttons again, with the key they name now. */
export let drawButtons: (() => void) | undefined
let buttonsEd: monaco.editor.ICodeEditor | undefined // the one whose selection got its buttons last
export let codeSel: { ed: monaco.editor.ICodeEditor; at: string | undefined; path: string; open: () => void } | undefined
/** Whether ? is about that selection: its editor has the keyboard, and the person has not moved on to another finding or file. */
export const selHere = () =>
  !!codeSel && !walk && codeSel.ed.hasTextFocus() && codeSel.at === currentId && codeSel.path === (currentLine?.file ?? current()?.file) && !!codeSel.ed.getModel() && !codeSel.ed.getSelection()?.isEmpty()
const hub_canAsk = () => !!(walk ? review?.findings.some((x) => x.id === walk!.id) : current())
/** The inline box under the last selected line: GitHub comment / review comment, or 질문 about these lines. */
function openBox(s: Section, path: string, view: 'new' | 'old', from: number, to: number, anchor: LineAnchor, action?: 'ask', extend = false) {
  const model = view === 'new' ? s.models!.modified : s.models!.original
  const text = Array.from({ length: to - from + 1 }, (_, i) => model.getLineContent(from + i)).join('\n')
  const side = anchor.side === 'LEFT' ? 'old' : 'new'
  const line = anchor.startLine ?? anchor.line
  const endLine = anchor.line
  const quote = quoteOf({ how: 'drag', where: 'code', text, path, line, endLine, side })
  const endCol = model.getLineMaxColumn(to)
  const selection = action === 'ask' && review && (endCol > 1 || line !== endLine)
    ? { path, side, line, endLine, col: 1, endCol, head: selectionHead(review), baseRevision: side === 'old' ? selectionBase(review) : undefined, code: text } as const
    : undefined
  hub.compose(path, anchor, undefined, quote, action, extend, selection)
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
  const paint = (lo: number, hi: number) => {
    drag.set([{ range: new monaco.Range(lo, 1, hi, 1), options: { isWholeLine: true, className: 'gh-range ghr-composer', marginClassName: 'gh-range gh-range-edge ghr-composer' } }])
  }
  const finish = (lo: number, hi: number, start: number, extend: boolean) => {
    const anchor = rangeAnchor(nos().slice(lo - 1, hi), side())
    if (typeof anchor === 'string') return flash(t(anchor === 'crossHunk' ? 'gh.crossHunk' : 'gh.notInDiff'), 3000)
    lastPlus = { path, view, line: start }
    openBox(s, path, view, lo, hi, anchor, hub.active() ? undefined : 'ask', extend)
  }
  const comment = () => {
    const sel = ed.getSelection()
    if (!sel || !usable()) return
    const [from, to] = [sel.startLineNumber, lastLine(sel)]
    if (from === to && nos()[from - 1] === undefined) return // a hunk header has no "+" either
    const before = hub.box()
    finish(from, to, from, false)
    if (hub.box() !== before) backToLine = { box: hub.box(), go: () => void (ed.getModel() && (ed.setSelection(sel), ed.focus(), byKey())) } // new text meanwhile put the caret on row 1
  }
  const byKey = () => {
    setKeyed({ ed, at: currentId, comment })
    // The page scrolls, not the editor: it follows the caret.
    requestAnimationFrame(() => {
      const at = ed.getPosition()
      if (!at || keyed?.ed !== ed) return
      const { top, height } = roomIn(s, true)
      const y = s.track.getBoundingClientRect().top + ed.getTopForPosition(at.lineNumber, at.column) - top
      diffEl.scrollTop += Math.min(0, y) || Math.max(0, y + lineHeight() - height)
      syncScroll(s)
    })
  }
  ed.onDidFocusEditorText(() => pressed === 'Tab' && byKey())
  ed.onDidBlurEditorText(() => document.hasFocus() && keyed?.ed === ed && setKeyed())
  ed.onDidChangeCursorSelection((e) => {
    if (e.source === 'keyboard') /^(Arrow|Home|End|Page)/.test(pressed) && byKey()
    else if (keyed?.ed === ed) setKeyed() // moved by code (new text): not a line the person chose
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
      const [lo, hi] = dragLines(nos(), from, at)
      if (at < lo || at > hi) return
    }
    const a = !extend && e.shiftKey && lastPlus?.path === path && lastPlus.view === view ? lastPlus.line : at
    let b = at
    dragging = true
    const span = (): [number, number] => extend
      ? [dragLines(nos(), from, Math.min(a, b))[0], dragLines(nos(), to, Math.max(a, b))[1]]
      : dragLines(nos(), a, b)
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

export function fitHeight(s: Section, aligned = false) {
  const ed = s.editor
  const width = s.host.clientWidth
  if (!ed || !width) return // Preserve the last layout while the diff or tab is hidden.
  const mod = ed.getModifiedEditor().getContentHeight()
  const orig = s.split ? ed.getOriginalEditor().getContentHeight() : mod
  // Monaco fits its filler to a changed card in its next task. Until then one side is short, and the page would scroll to
  // make up for that and back.
  if (s.diffed && orig !== mod && !aligned) return void setTimeout(() => s.editor === ed && fitHeight(s, true))
  const content = s.diffed ? Math.max(mod, orig) : (s.tall ?? Math.max(mod, orig))
  const stick = Math.max(0, s.head.offsetHeight - DIFF_PAD)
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
  else if (performance.now() < settleUntil && current()?.file && sections.get(current()!.file) === s) requestAnimationFrame(() => { if (performance.now() < settleUntil) scrollToCurrent('auto') })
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
  for (const side of [s.editor.getOriginalEditor(), ed]) if (side.getScrollTop() !== want) side.setScrollTop(want)
}

/** The part of the diff that code can show in: under the file's sticky head when `head`. */
function roomIn(s: Section, head: boolean) {
  const viewport = diffEl.getBoundingClientRect()
  const top = viewport.top + (head ? s.head.offsetHeight : 0)
  return { top, height: Math.max(0, Math.min(viewport.top + diffEl.clientHeight, innerHeight) - top) }
}

export function scrollDiffTo(s: Section, target: number, behavior: ScrollBehavior, cardHeight?: number) {
  const { top, height } = roomIn(s, cardHeight !== undefined)
  const margin = Math.max(0, Math.min(height / 3, height - (cardHeight ?? 0)))
  diffEl.scrollTo({ top: Math.max(0, diffEl.scrollTop + target - top - margin), behavior })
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

/** Puts a thread at `y` on screen (first where it is) if it fits there whole, else at the usual place. Returns its `y`, or
 *  undefined while it has none. */
export function scrollToZone(s: Section, element: HTMLElement, height: (top: number) => number, y?: number): number | undefined {
  const zone = zoneOf.get(element)
  if (zone && s.split && !s.diffed) return
  if (zone && !zoneIsDrawn(element)) {
    // A virtual zone has no useful rectangle until Monaco draws it. Use its model line first.
    // Several model lines can share one folded row in Focus view.
    if (focusMode) zone.editor.setPosition({ lineNumber: zone.line, column: 1 })
    const offset = zone.editor.getBottomForLineNumber(zone.line) + (zone.preceding?.() ?? 0)
    scrollDiffTo(s, s.track.getBoundingClientRect().top + offset, 'instant', 0)
    if (!zoneIsDrawn(element)) return
  }
  const { top, height: full } = element.getBoundingClientRect()
  if (!full) return
  const room = roomIn(s, true)
  y ??= top
  if (y >= room.top && y + full <= room.top + room.height) diffEl.scrollTo({ top: diffEl.scrollTop + top - y, behavior: 'instant' })
  else scrollDiffTo(s, top, 'instant', height(top))
  zoneIsDrawn(element) // drawn there in this frame
  return element.getBoundingClientRect().top
}

const wholeLines = (model: monaco.editor.ITextModel, from: number, to: number) => new monaco.Range(from, 1, to, model.getLineMaxColumn(to))
function decorate(s: Section, path: string, r: Review, news: Set<string>) {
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
    const pending = turnOf(f) === 'agent' && f.explain?.requests.some((q) => q.agent && waitingForAgent(q))
    const answer = latestAgentAnswer(f)
    const unread = !pending && news.has(f.id) && (answer && answer.requestId || f.explain?.requests.some((q) => q.answeredAt))
    const mark = unread ? ' question-new' : ''
    const label = pending ? t('ask.waitingReply') : unread ? t('row.answered') : `${lvl(f).label}: ${f.title}`
    mod.push({ range: new monaco.Range(at, 1, at, 1), options: { glyphMarginClassName: cls + mark, glyphMarginHoverMessage: { value: label } } })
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
  for (const m of ghFile ? hub.marks(ghFile) : []) {
    const opts = { isWholeLine: true, className: `gh-range ${m.cls}`, marginClassName: `gh-range gh-range-edge ${m.cls}` }
    for (const n of m.modified) mod.push({ range: new monaco.Range(n, 1, n, 1), options: opts })
    for (const n of m.original) orig.push({ range: new monaco.Range(n, 1, n, 1), options: opts })
  }
  for (const { editor, widget } of s.marks ?? []) editor.removeGlyphMarginWidget(widget)
  s.marks = []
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
    for (const [key, { old, line, marks }] of groups) {
      const editor = old ? s.editor!.getOriginalEditor() : s.editor!.getModifiedEditor()
      const node = h('div', { class: 'selection-mark-gutter' }, marks.length === 1 ? markButton(r, marks[0]!) : markPicker(r, marks))
      const widget = {
        getId: () => `selection-mark-${key}`,
        getDomNode: () => node,
        getPosition: () => ({ lane: monaco.editor.GlyphMarginLane.Right, zIndex: 10,
          range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 } })
      }
      editor.addGlyphMarginWidget(widget)
      s.marks.push({ editor, widget })
    }
  }
  deco.modified.set(mod)
  deco.original.set(orig)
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
function markTitle(r: Review, x: SelectionExplanation) {
  return selectionChanged(r, x) ? `${t('selectionMarks.changed')} · ${x.summary}` : x.summary
}
function markButton(r: Review, x: SelectionExplanation, fallback = false) {
  const title = markTitle(r, x)
  const b = button(fallback ? `L${x.line}` : h('span', { class: 'selection-mark-point', 'aria-hidden': 'true' }), {
    class: `selection-mark-dot${fallback ? ' in-file' : ''}${selectionChanged(r, x) ? ' changed' : ''}`,
    title, 'aria-label': `${t('selectionMarks.count', { n: 1 })} · ${title}`, 'data-line': String(x.line)
  }, () => x.question ? openSelectionAnswer(x) : cursor?.reopenExplanation(x, b))
  b.addEventListener('mousedown', (e) => e.stopPropagation())
  return b
}
function markPicker(r: Review, marks: SelectionExplanation[]) {
  const title = t('selectionMarks.count', { n: marks.length })
  const picker = h('div', { class: 'selection-mark-picker', popover: 'auto', role: 'dialog', 'aria-label': title }, h('strong', {}, t('select.explanation')))
  const points = marks.slice(0, 3).map(() => h('span', { class: 'selection-mark-point' }))
  const opener = button(h('span', { class: 'selection-mark-points', 'aria-hidden': 'true' }, ...points), {
    class: 'selection-mark-dot selection-mark-stack', title, 'aria-label': title, 'aria-haspopup': 'dialog',
    'aria-expanded': 'false', 'data-line': String(marks[0]!.line)
  }, () => {
    if (picker.matches(':popover-open')) return picker.hidePopover()
    const at = opener.getBoundingClientRect()
    picker.showPopover()
    picker.style.left = `${Math.max(8, Math.min(at.right + 4, innerWidth - picker.offsetWidth - 8))}px`
    picker.style.top = `${Math.max(8, Math.min(at.top, innerHeight - picker.offsetHeight - 8))}px`
    picker.querySelector('button')?.focus()
  })
  picker.addEventListener('toggle', () => opener.setAttribute('aria-expanded', String(picker.matches(':popover-open'))))
  for (const x of marks) {
    const text = markTitle(r, x)
    picker.append(button([h('span', {}, text), h('code', {}, x.code)], {
      class: 'selection-mark-choice', title: text, 'data-line': String(x.line)
    }, () => {
      picker.hidePopover()
      if (x.question) openSelectionAnswer(x)
      else cursor?.reopenExplanation(x, opener)
    }))
  }
  const wrap = h('div', { class: 'selection-mark-group' }, opener, picker)
  opener.addEventListener('mousedown', (e) => e.stopPropagation())
  return wrap
}
function inlineMark(target: Element, path: string) {
  const token = [...target.classList].find((cls) => /^selection-mark-\d+$/.test(cls))
  return token ? review?.selectionExplanations?.filter((x) => x.path === path)[Number(token.slice('selection-mark-'.length))] : undefined
}

/** The stretches Focus view folds: [first line, the one after the last], in the new side. */
const foldsOf = (ed: monaco.editor.IStandaloneDiffEditor) => ed.saveViewState()?.modelState?.collapsedRegions.map((r) => r.range) ?? []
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
/** The lines Focus view would fold but that were unfolded, with the ones it leaves next to them. Folds them: only for a text that is replaced next. */
function unfolded(ed: monaco.editor.IStandaloneDiffEditor) {
  const was = ed.saveViewState()
  const still = foldsOf(ed)
  foldAll(ed)
  const folded = (n: number) => still.some(([from, to]) => n >= from && n < to)
  const open = foldsOf(ed).flatMap(([from, to]) => Array.from({ length: to - from }, (_, i) => from + i)).filter((n) => !folded(n))
  ed.restoreViewState(was) // the rows "N hidden lines" would move the code until the new diff is in
  return [...new Set(open.flatMap((n) => [n - 2, n - 1, n, n + 1, n + 2]))].filter((n) => !folded(n))
}

/** Focus view hides unchanged stretches, but not a line a finding or note points at. */
function revealAnchors(s: Section, path: string) {
  if (!focusMode || !s.editor || !review || s.refold || !s.host.clientWidth) return
  const lines = [...review.findings.filter((f) => f.file === path).flatMap((f) => [f.line, f.endLine ?? f.line]), ...review.notes.filter((n) => n.file === path).map((n) => n.line)]
    .map((no) => modelLine(s.sides, no))
    .filter((x): x is number => !!x)
  unfold(s.editor, lines)
}

/** Last measured zone heights, for a render while the file is hidden and nothing can be measured. */
const zoneHeights = new Map<string, number>()
/** Split: where each side's code starts and how wide it is, for the layer over both columns. `--new-x` counts from `--code-left`. */
function placeColumns(s: Section) {
  const old = s.editor!.getOriginalEditor().getLayoutInfo()
  const now = s.editor!.getModifiedEditor().getLayoutInfo()
  const px = { 'code-left': old.contentLeft, 'old-w': old.contentWidth, 'new-x': old.contentWidth + now.contentLeft, 'new-w': now.contentWidth }
  for (const [name, value] of Object.entries(px)) s.layer.style.setProperty(`--${name}`, `${value}px`)
}
function fitBehaviorBox(s: Section) {
  // Split: the note's own column limits it (style.ts).
  for (const box of s.host.querySelectorAll<HTMLElement>(s.split ? '.about-behavior' : '.changed-behavior-box, .about-behavior')) {
    const right = Math.min(s.track.getBoundingClientRect().right, diffEl.getBoundingClientRect().right)
    box.style.maxWidth = `${Math.max(0, right - box.getBoundingClientRect().left - (box.matches('.asking, .about-behavior') ? 0 : 8))}px`
  }
}

/** Cards and notes as view zones under their line, in the modified editor. */
function placeZones(s: Section, path: string, r: Review) {
  const mod = s.editor!.getModifiedEditor()
  const findings = orderFindings(r).filter((f) => f.file === path)
  const cardId = current()?.file === path ? `card-${currentId}` : undefined
  const oldBody = cardId ? document.getElementById(cardId)?.querySelector('.card-body') : undefined
  const cardScroll = oldBody?.scrollTop ?? 0
  // Keep the answer visible when the reviewer is already reading the waiting row at the bottom.
  const waitingAtEnd = oldBody && oldBody.scrollHeight - oldBody.clientHeight - cardScroll < 2
    ? oldBody.querySelector<HTMLElement>('.thread .question-response:last-child:has(.question-elapsed)')?.dataset.question
    : undefined
  type Cards = Map<number, ReactElement[]>
  const add = (to: Cards, line: number, ...cards: ReactElement[]) => to.set(line, [...(to.get(line) ?? []), ...cards])
  const [byLine, inline, underOld, beingWritten, placed]: Cards[] = [new Map(), new Map(), new Map(), new Map(), new Map()]
  for (const { id, afterLine } of zoneAnchors(s.sides, findings)) {
    const f = findings.find((f) => f.id === id)!
    const card = owned(renderCard(f), `card-${id}`)
    // Between shared rows the other pane can still have code here. Keep the card in its own pane.
    if (s.split && ((f.endLine ?? f.line) > f.line || splitAnchor(s.sides, afterLine) !== afterLine)) {
      add(inline, afterLine, card)
    } else add(byLine, afterLine, card)
  }
  for (const [i, n] of r.notes.filter((x) => x.file === path).entries()) add(byLine, modelLine(s.sides, n.line) ?? Math.max(s.sides.newNos.length, 1), noteCard(n, i))
  const ghFile = r.files.find((f) => f.path === path)
  requestAnimationFrame(() => fitBehaviorBox(s))
  if (ghFile)
    for (const z of hub.zones(ghFile))
      if (z.oldLine && s.split) add(underOld, z.oldLine, z.node)
      else if (z.own && s.split) add(beingWritten, z.afterLine, z.node)
      else add(byLine, z.afterLine, z.node)
  for (const [line, cards] of byLine) add(placed, s.split ? splitAnchor(s.sides, line) : line, ...cards)
  // Split, the box being written: under its own last line.
  for (const [line, cards] of beingWritten) add(placed, line, ...cards)
  // Drawn while the zones before them are still on the page: a thread open at full width leaves a card as high as that one.
  const drawn = (at: Cards) => [...at].map(([line, cards]) => {
    const inner = h('div', { class: 'zone-inner' })
    drawIn(inner, cards.sort((a, b) => Number(b.key === cardId) - Number(a.key === cardId))) // the open card first
    return { line, inner, sort: [...inner.children].map((e) => e.className).join(), guess: inner.childElementCount * 40 }
  })
  const [onOld, beside, under] = [underOld, inline, placed].map(drawn) as [ReturnType<typeof drawn>, ReturnType<typeof drawn>, ReturnType<typeof drawn>]
  const cur = current()
  const lay = mod.getLayoutInfo()
  const ranged = cur && (cur.endLine ?? cur.line) > cur.line
  const link = (y: number) => cur && h('div', {
    class: 'zone-link',
    style: `${sevVar(cur)}; --x: ${lay.decorationsLeft + 2}px; --w: ${lay.contentLeft - lay.decorationsLeft - 2}px; --y: ${y}px`
  })
  s.layer.replaceChildren()
  placeColumns(s)
  const orig = s.editor!.getOriginalEditor()
  // Split: a card has an empty twin on the other side. At one line the right cards come first, on both sides (their ordinals).
  s.mates = []
  const empty = (acc: monaco.editor.IViewZoneChangeAccessor, ids: string[], ordinal: number, afterLineNumber = 1) => {
    const zone: monaco.editor.IViewZone = { domNode: h('div', { class: 'zone' }), afterLineNumber, heightInPx: 0, ordinal, showInHiddenAreas: true }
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
    for (const id of s.twins) acc.removeZone(id)
    s.twins = []
    const added: Added[] = []
    for (const { line: oldLine, inner, sort, guess } of onOld) {
      const key = `${path}:${s.split}:old${oldLine}:${sort}`
      const card = addZone(orig, acc, oldLine, inner, zoneHeights.get(key) ?? guess, (px) => (zoneHeights.set(key, px), layTwins(s)), { layer: s.layer, ordinal: 2,
        preceding: () => s.mates.flatMap((m) => [...(m.side === 'new' ? [m.zone] : []), ...(m.above ? [m.above.zone] : [])]).reduce((height, zone) => height + (zone.afterLineNumber === oldLine ? zone.heightInPx! : 0), 0) })
      added.push(card)
      s.twins.push(card.id)
      leftCards.push([oldLine, card])
    }
    measureZones(acc, added)
  })
  mod.changeViewZones((acc) => {
    for (const id of s.zones) acc.removeZone(id)
    s.zones = []
    const added: Added[] = []
    s.inline = new Map()
    for (const { line: afterLine, inner, sort, guess } of beside) {
      const key = `${path}:inline:${afterLine}:${sort}`
      const margin = ranged && inner.firstElementChild?.id === cardId ? link(11) : undefined
      const card = addZone(mod, acc, afterLine, inner, zoneHeights.get(key) ?? guess, (px) => (zoneHeights.set(key, px), layTwins(s)), { margin, ordinal: 0 })
      added.push(card)
      s.inline.set(afterLine, card.zone)
      s.zones.push(card.id)
    }
    for (const { line: afterLine, inner, sort, guess } of under) {
      const key = `${path}:${s.split}:${afterLine}:${sort}`
      // Unified: the evidence lines' left edge runs on down the margin into the open card's rail.
      const margin = !s.split && inner.firstElementChild?.id === cardId ? link(ranged ? 11 : 30) : undefined
      const card = addZone(mod, acc, afterLine, inner, zoneHeights.get(key) ?? guess, (px) => (zoneHeights.set(key, px), layTwins(s)),
        { layer: s.split ? s.layer : undefined, margin, ordinal: 1, preceding: () => s.inline.get(afterLine)?.heightInPx ?? 0 })
      added.push(card)
      s.zones.push(card.id)
      if (s.split) rightCards.push([afterLine, card])
    }
    measureZones(acc, added)
    for (const [oldLine, card] of leftCards) twin(acc, s.zones, 'old', oldLine, card)
  })
  if (rightCards.length || (leftCards.length && s.inline.size)) orig.changeViewZones((acc) => {
    if (s.inline.size) for (const m of s.mates) m.above = empty(acc, s.twins, 0, 0)
    for (const [line, card] of rightCards) twin(acc, s.twins, 'new', line, card)
  })
  layTwins(s)
  if (cardId && (cardScroll || waitingAtEnd)) requestAnimationFrame(() => {
    const body = document.getElementById(cardId)?.querySelector('.card-body')
    if (!body) return
    body.scrollTop = cardScroll
    const answer = waitingAtEnd && body.querySelector(`.question-response[data-question="${CSS.escape(waitingAtEnd)}"] .answer-text`)
    if (!answer) return
    const box = body.getBoundingClientRect(), text = answer.getBoundingClientRect()
    body.scrollTop += text.height > box.height ? text.top - box.top : Math.max(0, text.bottom - box.bottom)
  })
}

/** Lays each card's twin and the room above the card, as the two sides' lines and the cards in the new side's column are now (splitTwins). */
function layTwins(s: Section) {
  const editors = { old: s.editor!.getOriginalEditor(), new: s.editor!.getModifiedEditor() }
  const { original } = s.models!
  // After a refresh this is the old text's diff until the new one comes and calls this again: its lines may be past the end.
  const changes = s.editor!.getLineChanges() ?? hunkChanges(s.sides)
  const laid = splitTwins(changes, s.mates.map(({ side, line, card }) => ({ side, line, px: card.heightInPx! - card.pad })),
    (side, n) => n > editors[side].getModel()!.getLineCount() ? 0
      : editors[side].getBottomForLineNumber(n) - editors[side].getTopForLineNumber(n) + (side === 'new' && s.inline.get(n)?.heightInPx || 0),
    (n) => n <= original.getLineCount() ? original.getLineMaxColumn(n) : Infinity)
  const moved: Record<'old' | 'new', string[]> = { old: [], new: [] }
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
}

type Added = { id: string; zone: CardZone; inner: HTMLElement; measured?: (px: number) => void }
/** Gives new zones their real height before the page is drawn: one too short for a frame loses its place. All in one pass, as each
 *  read after a write is a layout of its own. A hidden file's zones keep their guess until the file is shown. */
export function measureZones(acc: monaco.editor.IViewZoneChangeAccessor, added: Added[]) {
  for (const { zone } of added) zone.domNode.style.display = 'block' // Monaco adds it with none, and shows it as it draws
  const heights = added.map(({ inner }) => inner.offsetHeight)
  for (const [i, { id, zone, measured }] of added.entries()) {
    zone.domNode.style.display = 'none'
    if (!heights[i]) continue
    zone.heightInPx = heights[i] + zone.pad
    acc.layoutZone(id)
    measured?.(heights[i])
  }
}
/** A view zone holding `inner` (.zone-inner), which has its cards already: a zone has a fixed height, `guess` until measureZones, and is measured again whenever it resizes. */
export function addZone(
  ed: monaco.editor.ICodeEditor,
  acc: monaco.editor.IViewZoneChangeAccessor,
  afterLine: number,
  inner: HTMLElement,
  guess: number,
  measured?: (px: number) => void,
  opts: { layer?: HTMLElement; margin?: HTMLElement; ordinal?: number; preceding?: () => number } = {}
): Added {
  // suppressMouseDown: true makes Monaco take the press (preventDefault + focus): no card click or text selection.
  const zone: CardZone = { pad: 0, afterLineNumber: afterLine, heightInPx: guess, domNode: h('div', { class: 'zone' }, opts.layer ? null : inner), marginDomNode: opts.margin, suppressMouseDown: false, showInHiddenAreas: true, ...(opts.ordinal !== undefined ? { ordinal: opts.ordinal } : {}) }
  for (const el of inner.children) zoneOf.set(el, { editor: ed, line: afterLine, node: zone.domNode, preceding: opts.preceding })
  if (opts.layer) {
    // The zone stays empty and only reserves the height; the content rides above both columns at its top.
    const slot = h('div', { class: 'zone layer-zone' }, inner)
    opts.layer.append(slot)
    zone.slot = slot
    zone.onDomNodeTop = (top) => (slot.style.top = `${top}px`)
  }
  const id = acc.addZone(zone)
  const resize = () => {
    const px = inner.offsetHeight
    if (!inner.isConnected || !px || px + zone.pad === zone.heightInPx) return
    zone.heightInPx = px + zone.pad
    ed.changeViewZones((a) => a.layoutZone(id))
    measured?.(px)
  }
  inner.addEventListener('finding-card-resize', (e) => {
    const [was, top] = [zone.heightInPx!, diffEl.scrollTop]
    resize()
    // It grew above the reading place (github.ts showPicture): the browser keeps that place only outside Monaco. All in this
    // frame, or the text would jump and come back.
    const s = (e as CustomEvent).detail === 'above' && [...sections.values()].find((x) => x.host.contains(inner))
    if (!s) return
    fitHeight(s, true)
    if (restore || diffEl.scrollTop !== top) return // held in place there
    diffEl.scrollTop = top + zone.heightInPx! - was
    zoneIsDrawn(inner.firstElementChild!)
  })
  const observer = new ResizeObserver(([entry]) => requestAnimationFrame(() => {
    // Hidden since that report: observe afresh, or a zone shown again at the same size is never measured. The fresh
    // report of a zone still hidden says 0, which ends it.
    if (entry!.contentRect.height && !inner.offsetHeight) observer.unobserve(inner), observer.observe(inner)
    else resize()
  }))
  observer.observe(inner)
  return { id, zone, inner, measured }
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
  if (by) diffEl.scrollBy({ top: by, behavior: 'instant' })
  return true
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
  diffEl.addEventListener('scroll', () => {
    for (const s of sections.values()) syncScroll(s)
    readingOrder.followScroll()
  }, { passive: true })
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
}

export function paint(code: HTMLElement, tag: string): string {
  const name = tag.toLowerCase()
  const lang = name && monaco.languages.getLanguages().find((l) => [l.id, ...(l.aliases ?? [])].some((x) => x.toLowerCase() === name) || l.extensions?.includes(`.${name}`))
  if (!lang) return tag
  code.dataset.lang = lang.id
  void colour(code)
  return lang.aliases?.[0] ?? lang.id
}
/** Of Monaco's HTML only each stretch's length and class are read: the text on screen stays the very same, with its links. */
async function colour(code: HTMLElement) {
  await null
  if (!code.closest('.md')) return // the list put a row in its place (conversation.tsx foldCode)
  const text = code.textContent!
  const html = await monaco.editor.colorize(text, code.dataset.lang!, { tabSize: 1 }).catch(() => '')
  const runs = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('[class^="mtk"], br')].map((e) => ({ of: e.className, n: e.tagName === 'BR' ? 1 : e.textContent!.length }))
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

const GUIDE_KEY = 'verdict.reviewOrder.guide'
const MAP_BOXES = 3
/** Rules this soon after the diff is drawn, before any input, order it as if they had been there first. */
const SETTLE_MS = 1500
const short = (path: string) => path.split('/').at(-1)!
const svg = <K extends keyof SVGElementTagNameMap>(tag: K) => document.createElementNS('http://www.w3.org/2000/svg', tag)

/** The file's section while any of it is on screen. */
export function inView(path: string | undefined) {
  const section = sections.get(path ?? '')?.section
  if (!section) return
  const view = diffEl.getBoundingClientRect()
  const at = section.getBoundingClientRect()
  return at.bottom > view.top && at.top < view.bottom ? section : undefined
}

export function mountReviewOrder(host: {
  show(path: string, header?: boolean): void
  showFiles(): void
  draw(): void
  seen(): readonly string[]
  historicallySeen(): readonly string[]
  restored(key: string): unknown
  store(key: string, order: ReviewOrder): void
  current(): string | undefined
  expanded(): Record<string, boolean>
  expand(key: string, open: boolean): void
  map(): { open: boolean; scroll: number } | undefined
  storeMap(open: boolean, scroll: number): void
}) {
  const bar = h('section', { class: 'review-order', hidden: true, 'aria-label': t('order.title') })
  const stepsEl = h('div', { class: 'review-order-grid review-order-steps' })
  const toggle = button('', { class: 'btn sm', 'data-order-focus': 'toggle', 'aria-controls': 'review-order-map' }, () => changeMap(!open))
  const graph = h('div', { class: 'review-order-grid review-order-graph' })
  const arrows = svg('svg')
  arrows.classList.add('review-order-arrows')
  arrows.setAttribute('aria-hidden', 'true')
  const relationText = h('div', { class: 'review-order-relations', role: 'status', hidden: true })
  const clip = h('div', { class: 'review-order-clip' }, graph, relationText)
  const map = h('div', { class: 'review-order-map', id: 'review-order-map' }, clip)
  const bubble = h('div', { class: 'review-order-guide', hidden: true, role: 'group' })
  bar.append(h('div', { class: 'review-order-header' }, stepsEl, toggle), map, bubble)
  let open = false
  let key = ''
  let basis: ReviewOrder = { steps: [], features: {}, relations: [], guided: {} }
  let order = basis
  let files: Review['files'] | undefined
  let language = locale()
  let requested = ''
  let orderReason: PluginRequestInput<'review.orderStatus'>['reason'] | undefined
  let orderStarted = performance.now()
  function warnOrderRequest(error: unknown, request: 'review.order' | 'review.orderStatus' | 'review.rules', start: number, files: number) {
    const { code, message } = (error ?? {}) as { code?: string; message?: string }
    const codes = ['invalid_request', 'invalid_params', 'unknown_method', 'capability_denied', 'consent_required',
      'not_permitted', 'rate_limited', 'unavailable', 'action_failed', 'cancelled', 'timeout', 'conflict', 'too_large']
    const reason = code && codes.includes(code) ? code : 'unknown'
    // Worker errors can contain paths, upload tokens or diff text. Keep only fixed host diagnostics.
    const detail = codeOf(message) === 'handoff.olderTab' ? 'handoff.olderTab'
      : typeof message === 'string' && message === message.trim() && /^(?:host did not answer|too many calls in flight|plugin worker is not running|input(?:\.(?:author|cost|files|relations|key|language))?: Invalid input)$/.test(message)
        ? message : 'message omitted'
    console.warn(`review order: ${request} ${reason} ${Math.round(performance.now() - start)} ms ${files} files (${detail})`)
  }
  function logOrder(reason: NonNullable<typeof orderReason>, files: number) {
    if (orderReason === reason) return
    orderReason = reason
    const ms = Math.round(performance.now() - orderStarted)
    const start = performance.now()
    void frameRequest('review.orderStatus', { reason, files, ms }).catch((error: unknown) =>
      warnOrderRequest(error, 'review.orderStatus', start, files))
  }
  /** Asks again while the plugin worker is still starting. Null when it did not answer. */
  async function untilUp<T>(request: 'review.order' | 'review.rules', files: number, wanted: () => boolean, ask: () => Promise<T>) {
    for (const delay of [0, 300, 900]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      if (!wanted()) return null
      const start = performance.now()
      try {
        return await ask()
      } catch (error) {
        warnOrderRequest(error, request, start, files)
        if ((error as { code?: string } | undefined)?.code !== 'unavailable') return null
      }
    }
    return null
  }
  /** REVIEW.md as last read for this base branch, what its rules were asked for, and when they are in. */
  let guidance: { hash: string; text?: string; rules: ReviewRule[] } | undefined
  let guidanceOf = ''
  /** The last read of this base branch found no REVIEW.md, and one can be drafted. False while unknown and after a failed read. */
  let draftable = false
  let asked = ''
  let guidanceReady: Promise<void> = Promise.resolve()
  /** The key an agent was said to order by REVIEW.md, and what of ours can still wait for it: the read of the rules, the turn that refines. */
  let ordering = ''
  let rulesRead: Promise<void> | undefined
  let refining = -1
  const waits = () => !!rulesRead || refining === turn
  function ended(moved = false) {
    const shown = !!ordering
    ;[ordering, refining] = ['', -1]
    if (moved || shown) host.draw()
  }
  onFrame('review.ordering', ({ key: of }) => {
    // 400 ms, as for the rest of the sign: a faster answer is not worth a name.
    setTimeout(() => {
      if (of !== key || ordering || !waits()) return
      ordering = of
      host.draw()
    }, 400)
  })
  let touched = false
  /** When the first frame with this diff was drawn: a slow start is not time to read. */
  let drawnAt: number | undefined
  /** The order shown was not kept from an earlier visit. */
  let fresh = true
  for (const event of ['pointerdown', 'keydown', 'wheel']) addEventListener(event, () => { touched = true }, { capture: true, passive: true })
  /** The files under the eye: from the top of the diff to the first one that starts on screen. The 64 px a jump leaves above its file (scroll-padding) do not count. */
  const readFiles = () => {
    const view = diffEl.getBoundingClientRect()
    const shown = Array.from(diffEl.querySelectorAll('.file')).filter((section) => {
      const at = section.getBoundingClientRect()
      return at.bottom > view.top + 64 && at.top < view.bottom
    })
    return shown.slice(0, shown.findIndex((section) => section.getBoundingClientRect().top >= view.top) + 1 || undefined)
  }
  /** What is read: the chosen file while all of it shows, else the file at the top. */
  const reading = (chosen = host.current()) => {
    const view = diffEl.getBoundingClientRect()
    const own = inView(chosen)
    const box = own?.getBoundingClientRect()
    return box && box.top >= view.top && box.bottom <= view.bottom ? own : readFiles()[0]
  }
  /** The rows that keep their place when a late answer arrives: seen, chosen, or being read. */
  const pinnedRows = (chosen = currentPath()) =>
    new Set([...host.historicallySeen(), ...host.seen(), chosen ?? '', ...readFiles().map((section) => section.getAttribute('aria-label') ?? '')])
  /** The skim files that were pinned when their first such entry came: they keep that step until the review is next opened. */
  const held = new Set<string>()
  /** Never in skim: files with a finding or a Changed behavior entry, but for the held ones. */
  function keptUp(r: Review) {
    const keep = new Set([...r.findings.map(({ file }) => file), ...changedPlaces().map(({ path }) => path)])
    const late = skimmed(order).filter((path) => keep.has(path) && !held.has(path))
    // The file chosen at the last draw: the new finding may have become the current one since. None before the first draw: nobody reads yet.
    const pinned = late.length && lastCurrent !== undefined ? pinnedRows(lastCurrent) : nobody
    for (const path of late) if (pinned.has(path)) held.add(path)
    for (const path of held) keep.delete(path)
    return keep
  }
  const nobody: ReadonlySet<string> = new Set()
  /** Takes files out of skim that got such an entry since. Whether any moved. */
  function lift(r: Review) {
    if (files !== r.files) return false
    const skims = skimmed(order)
    if (!skims.length) return false
    const keep = keptUp(r)
    const only = new Set(skims.filter((path) => keep.has(path)))
    if (!only.size) return false
    order = guideOrder(order, r.files, locale(), { rules: guidance?.rules ?? [], keep, pinned: nobody, only })
    host.store(key, order)
    return true
  }
  async function readGuidance(r: Review, ask: boolean, cost?: string) {
    const at = key
    const author = r.createdBy?.agent
    const { owner, repo, baseSha, baseRef } = r.github ?? {}
    const input: PluginRequestInput<'review.rules'> = {
      key: at, ask, ...(owner && repo && baseSha ? { github: { owner, repo, baseSha, ...(baseRef ? { baseRef } : {}) } } : r.repo ? { base: r.repo.base } : {}),
      ...(author === undefined ? {} : { author }), ...(cost === undefined ? {} : { cost })
    }
    const read = await untilUp('review.rules', r.files.length, () => at === key, () => tab('review.rules', input, { timeoutMs: 28_000 }))
    // Unread, or read without an answer from the agent: the order stays, and the next open asks again.
    if (at !== key) return
    if (draftable !== !!read?.draftable) (draftable = !draftable), host.draw()
    if (!read || !files) return
    const same = () => (order.review ?? '') === read.hash
    const early = fresh && !touched && (drawnAt === undefined || performance.now() - drawnAt < SETTLE_MS)
    // A jump under way, or the old place being put back, would end off its file when others land above it: late rules wait until the diff is at rest.
    for (let from; read.rules && !same() && !early && (restore || from !== diffEl.scrollTop);) {
      from = diffEl.scrollTop
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    if (at !== key || !files) return
    // Not before the wait: a review written meanwhile would be ordered by the rules with nothing held.
    guidance = { hash: read.rules ? read.hash : '', text: read.text, rules: read.rules ?? [] }
    if (!read.rules || same()) return
    // The chosen file and the files under the eye keep their step. What is read stays where it is on screen.
    const chosen = host.current() ?? ''
    const pinned = pinnedRows(chosen)
    order = { ...guideOrder(order, files, locale(), { rules: read.rules, keep: keptUp(r), pinned: early ? nobody : pinned }), review: read.hash, unrefined: true }
    requested = ''
    host.store(at, order)
    // By hand: the browser does not hold the place at the very top.
    const section = early ? undefined : reading(chosen)
    const y = section?.getBoundingClientRect().top ?? 0
    host.draw()
    const moved = section ? section.getBoundingClientRect().top - y : 0
    if (Math.abs(moved) > 1) diffEl.scrollTop += moved
  }
  /** The per-change refinement, on top of the rules. */
  function refine(r: Review, head: string, own: number, cost?: string) {
    if (own !== turn) return
    const initial = order
    const { text, rules = [] } = guidance ?? {}
    // Without rules this refinement is not made from REVIEW.md.
    if (!text || !rules.length) ended()
    const byPath = new Map(r.files.map((file) => [file.path, file]))
    const input = initial.steps.flatMap(({ id, paths }) => paths.map((path) => ({
      path, step: id, excerpt: (byPath.get(path)?.hunks?.flatMap(({ lines }) => lines.filter(({ type }) => type !== 'ctx').slice(0, 5).map(({ type, text }) => `${type}: ${text.slice(0, 100)}`)).slice(0, 5).join('\n') ?? '')
    })))
    void requestOrder(initial, async () => {
      const author = r.createdBy?.agent
      const payload = {
        key: head, ...(text && rules.length ? { guide: text } : {}), language: locale(), files: input, relations: initial.relations.slice(0, 250),
        ...(author === undefined ? {} : { author }), ...(cost === undefined ? {} : { cost })
      }
      const answer = await untilUp('review.order', input.length, () => own === turn && cursor?.orderMode() === 'enabled',
        () => sent('review.order', payload, { timeoutMs: 28_000, signal: AbortSignal.timeout(30_000) }))
      return answer?.result
    }, pinnedRows, (only, pinned) =>
      guideOrder(initial, r.files, locale(), { rules, keep: new Set([...keptUp(r), ...only]), pinned, only })).then((refined) => {
      if (own !== turn) return
      const moved = refined !== initial
      if (moved) {
        order = refined
        host.store(head, order)
      }
      ended(moved)
    })
  }
  let turn = 0
  let done: boolean | undefined
  let guide: 'offer' | 'start' | undefined
  let eligible = false
  let guidePoint: HTMLElement | undefined
  let mapBoxes = new Map<string, HTMLElement>()
  let pendingScroll: string | undefined
  let lastCurrent: string | undefined
  let visibleFile: string | undefined
  const storeMap = (next: boolean) => host.storeMap(next, open ? clip.scrollTop : host.map()?.scroll ?? 0)
  clip.addEventListener('scroll', () => {
    if (open && clip.scrollTop !== host.map()?.scroll) storeMap(true)
  }, { passive: true })

  function endGuide() {
    done = true
    guide = undefined
    void store(GUIDE_KEY, true).catch(() => {})
  }

  function changeMap(next: boolean) {
    if (guide === 'offer' && next) {
      endGuide()
      guide = 'start'
    } else if (guide === 'start') guide = undefined
    storeMap(next)
    open = next
    map.classList.add('animate')
    host.draw()
    toggle.focus({ preventScroll: true })
  }

  orca.storage.onDidChange(({ key }) => {
    if (key !== GUIDE_KEY || done) return
    void orca.storage.get(GUIDE_KEY).then((value) => {
      if (value !== true) return
      done = true
      if (guide === 'offer') guide = undefined
      host.draw()
    }).catch(() => {})
  })
  void orca.storage.get(GUIDE_KEY).catch(() => null).then((value) => {
    if (done === undefined) done = value === true
    host.draw()
  })

  const currentPath = () => host.current() ?? order.steps[0]?.paths[0]
  const seen = () => new Set(host.seen())
  const count = (paths: string[], looked: Set<string>) => paths.filter((path) => looked.has(path)).length
  const grouped = (step: OrderStep) => bundlesOf(step, order)
  const first = (paths: string[], looked: Set<string>) => paths.find((path) => !looked.has(path)) ?? paths[0]
  const stepKey = (step: OrderStep) => `step:${step.id}`
  /** One line for the whole step: the project's reason only when it is about every file in it. */
  const stepReason = (step: OrderStep) => guidedReason(order, step.paths) ?? (step.paths.some((path) => order.guided[path] !== undefined) ? step.name : step.reason)
  const bundleKey = (step: OrderStep, name: string, paths: string[]) => [stepKey(step), name, guidedReason(order, paths)].filter((part) => part !== undefined).join(':')

  let pointerPreview = false
  function drawArrows() {
    if (!open || !graph.isConnected) return
    const hover = graph.querySelector('.review-order-box:hover')
    const override = pointerPreview ? hover : graph.querySelector('.review-order-box:focus-visible') ?? hover
    const reading = visibleFile ?? currentPath()
    const active = override ?? mapBoxes.get(reading ?? '')
    const connections = new Map<HTMLElement, Set<HTMLElement>>()
    const related = new Set<HTMLElement>()
    for (const [source, target] of basis.relations) {
      const from = mapBoxes.get(source)
      const to = mapBoxes.get(target)
      if (!from || !to || from === to || (override ? active !== from && active !== to : reading !== source && reading !== target)) continue
      const targets = connections.get(from) ?? new Set<HTMLElement>()
      targets.add(to)
      connections.set(from, targets)
      related.add(from === active ? to : from)
    }
    for (const box of new Set(mapBoxes.values())) box.classList.toggle('related', related.has(box))
    const narrow = graph.clientWidth < 140 * order.steps.length + 64
    graph.classList.toggle('narrow', narrow)
    arrows.replaceChildren()
    const edges = [...connections].flatMap(([from, targets]) => [...targets].map((to) => ({ from, to })))
    const label = (box: HTMLElement) => box.querySelector('span')?.textContent ?? ''
    const message = narrow ? edges.map(({ from, to }) => `${label(from)} → ${label(to)}`).join(' · ') : ''
    relationText.hidden = !message
    if (relationText.textContent !== message) relationText.textContent = message
    if (narrow) return
    const bounds = graph.getBoundingClientRect()
    const heads = new Set<string>()
    for (const { from, to } of edges) {
      const a = from.getBoundingClientRect()
      const b = to.getBoundingClientRect()
      const sameColumn = Math.abs(a.left - b.left) < 1
      const right = a.left <= b.left
      const side = right ? 1 : -1
      const intoLeft = right && !sameColumn
      const start = (right ? a.right : a.left) - bounds.left + 4 * side
      const end = (intoLeft ? b.left - 4 : b.right + 4) - bounds.left
      const y1 = a.top - bounds.top + a.height / 2
      const y2 = b.top - bounds.top + b.height / 2
      const bend = sameColumn ? start + 12 : (start + end) / 2
      const top = from === active ? 6 : 13
      const path = svg('path')
      // Every connector shares the active box. Its outgoing and incoming branches use separate rails.
      path.setAttribute('d', Math.abs(start - end) > 72
        ? `M${start} ${y1} H${start + 13 * side} V${top} H${end - 13 * side} V${y2} H${end}`
        : `M${start} ${y1} H${bend} V${y2} H${end}`)
      arrows.append(path)
      const tip = `${end} ${y2}`
      if (heads.has(tip)) continue
      heads.add(tip)
      const tail = end + (intoLeft ? -6 : 6)
      const head = svg('path')
      head.classList.add('head')
      head.setAttribute('d', `M${tail} ${y2 - 4} L${tip} L${tail} ${y2 + 4}`)
      arrows.append(head)
    }
  }

  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
    graph.addEventListener(event, (e) => {
      if (event === 'pointerover') pointerPreview = true
      if (event === 'focusin' && (e.target as Element).matches(':focus-visible')) pointerPreview = false
      requestAnimationFrame(drawArrows)
    })
  }

  let graphWidth = 0
  const size = new ResizeObserver(() => {
    if (graphWidth === graph.clientWidth) return
    graphWidth = graph.clientWidth
    drawArrows()
  })
  size.observe(graph)
  addEventListener('pagehide', () => size.disconnect(), { once: true })

  function draw() {
    const focused = document.activeElement instanceof HTMLElement && bar.contains(document.activeElement) ? document.activeElement.dataset.orderFocus : undefined
    const current = currentPath()
    if (lastCurrent !== current) visibleFile = undefined
    lastCurrent = current
    const reading = visibleFile ?? current
    const looked = seen()
    bar.hidden = order.steps.length < 2
    bar.setAttribute('aria-label', t('order.title'))
    guidePoint = undefined
    if (bar.hidden) return
    const active = order.steps.find(({ paths }) => current && paths.includes(current)) ?? order.steps[0]
    bar.style.setProperty('--review-order-cols', String(order.steps.length))
    toggle.textContent = open ? t('order.collapse') : t('order.expand')
    toggle.setAttribute('aria-expanded', String(open))
    const number = (step: OrderStep) => count(step.paths, looked) === step.paths.length ? '✓' : String(order.steps.indexOf(step) + 1)
    stepsEl.replaceChildren(...order.steps.map((step) => {
      const progress = `${count(step.paths, looked)}/${step.paths.length}`
      const selected = step === active
      return button([
        h('span', { class: `review-order-number${number(step) === '✓' ? ' done' : ''}`, 'aria-hidden': 'true' }, number(step)),
        h('span', { class: 'review-order-name' }, step.name),
        h('span', { class: 'review-order-count' }, progress),
        selected && current && step.paths.includes(current) ? h('span', { class: 'review-order-file', title: current }, short(current)) : null
      ], { class: 'review-order-step', 'aria-current': selected ? 'step' : 'false', 'aria-label': `${step.name} ${progress}${selected && current ? `, ${short(current)}` : ''}`, title: stepReason(step), 'data-order-focus': stepKey(step) }, () => {
        const path = first(step.paths, looked)
        if (path) host.show(path)
      })
    }))
    map.classList.toggle('open', open)
    map.inert = !open
    if (open) {
      mapBoxes = new Map()
      const names = new Map<string, number>()
      for (const { paths } of order.steps) for (const path of paths) {
        const name = short(path)
        names.set(name, (names.get(name) ?? 0) + 1)
      }
      const mapScroll = host.map()?.scroll ?? 0
      graph.replaceChildren(arrows, ...order.steps.map((step) => {
        const bundles = grouped(step)
        const hidden = bundles.slice(MAP_BOXES)
        const entries = bundles.length ? bundles.slice(0, MAP_BOXES) : step.paths.map((path) => ({ name: names.get(short(path)) === 1 ? short(path) : path.split('/').slice(-2).join('/'), paths: [path] }))
        if (hidden.length) entries.push({ name: t('order.more', { n: hidden.length }), paths: hidden.flatMap(({ paths }) => paths) })
        return h('div', { class: 'review-order-column' }, ...entries.map(({ name, paths }, index) => {
          const currentBox = !!reading && paths.includes(reading)
          const checked = count(paths, looked)
          const state = currentBox ? t('order.current') : checked === paths.length ? t('order.viewed') : ''
          const detail = bundles.length ? `${checked}/${paths.length}${state ? ` · ${state}` : ''}` : state
          const box = button([h('span', {}, name), detail ? h('small', {}, detail) : null], {
            class: `review-order-box${checked === paths.length ? ' done' : ''}`, 'aria-current': String(currentBox),
            'aria-label': detail ? `${name}, ${detail}` : name,
            title: bundles.length ? name : paths[0], 'data-order-focus': bundles.length ? bundleKey(step, index === MAP_BOXES ? '' : name, paths) : `file:${paths[0]}`
          }, () => {
            const path = first(paths, looked)
            if (!path) return
            const bundle = bundles.find(({ paths }) => paths.includes(path))
            if (bundle) {
              host.expand(stepKey(step), true)
              pendingScroll = bundleKey(step, bundle.name, bundle.paths)
              host.expand(pendingScroll, true)
              host.showFiles()
            }
            host.show(path, true)
          })
          box.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.defaultPrevented || event.altKey) return
            event.preventDefault()
            if (!event.repeat) box.click()
          })
          for (const path of paths) mapBoxes.set(path, box)
          return box
        }))
      }))
      drawArrows()
      if (clip.scrollTop !== mapScroll) clip.scrollTop = mapScroll
    }
    const leading = order.steps[0]!
    const path = leading.paths[0]!
    const offer = guide === 'offer'
    const target = eligible && (offer ? toggle : guide === 'start' && mapBoxes.get(path))
    bubble.hidden = !target
    if (target) {
      guidePoint = target
      bubble.replaceChildren(
        h('strong', {}, offer ? t('order.startTitle') : short(path)),
        h('p', {}, offer ? t('order.intro') : guidedReason(order, [path]) ?? leading.reason),
        h('div', { class: 'review-order-guide-actions' },
          button(offer ? t('order.show') : t('order.start'), { class: 'btn sm review-order-guide-primary', 'data-order-focus': 'guide-action' }, () => {
            if (offer) {
              changeMap(true)
              bubble.querySelector('button')?.focus({ preventScroll: true })
              return
            }
            endGuide()
            storeMap(false)
            open = false
            host.show(path)
            toggle.focus()
          }),
          offer ? button(t('order.later'), { class: 'btn sm', 'data-order-focus': 'guide-later' }, () => {
            endGuide()
            host.draw()
            toggle.focus()
          }) : null))
      const rect = target.getBoundingClientRect()
      bubble.style.top = `${rect.bottom + 12}px`
      bubble.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - bubble.offsetWidth - 8))}px`
    }
    if (focused) bar.querySelector<HTMLElement>(`[data-order-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  }

  return {
    bar,
    redraw: draw,
    reading,
    lift,
    followScroll() {
      if (!open || diffEl.hidden) return
      const top = diffEl.getBoundingClientRect().top + DIFF_PAD + 1
      const file = Array.from(diffEl.querySelectorAll('.file')).find((section) => section.getBoundingClientRect().bottom >= top)
      const path = file?.getAttribute('aria-label') ?? undefined
      if (path === visibleFile || !path) return
      visibleFile = path
      draw()
    },
    point: () => guidePoint,
    first: () => readFirst(order),
    orderedFiles(r: Review) {
      const ordered = files === r.files ? order : ruleOrder(r.files, locale(), keptUp(r))
      const byPath = new Map(r.files.map((file) => [file.path, file]))
      return ordered.steps.flatMap(({ paths }) => paths.flatMap((path) => byPath.get(path) ?? []))
    },
    update(r: Review, head: string, cursorMode: 'loading' | 'off' | 'enabled', hasSource: boolean, cursorReady: boolean, cost?: string) {
      if (key !== head) {
        // Another review, not a new diff of the one on screen.
        if (JSON.parse(key || '[]')[0] !== JSON.parse(head)[0]) (held.clear(), (lastCurrent = undefined))
        key = head
        ordering = ''
        touched = false
        const base = JSON.stringify([r.github?.owner, r.github?.repo, r.github?.baseRef, r.repo?.base])
        if (guidanceOf !== base) (guidance = undefined), (draftable = false)
        guidanceOf = base
        orderReason = undefined
        orderStarted = performance.now()
        drawnAt = undefined
        requestAnimationFrame(() => { if (key === head) drawnAt ??= performance.now() })
        turn++
        files = undefined
        open = host.map()?.open === true
        map.classList.remove('animate')
        visibleFile = undefined
        guide = undefined
      }
      if (files !== r.files || language !== locale()) {
        if (files && (files.length !== r.files.length || files.some((file, i) => file.path !== r.files[i]?.path))) {
          requested = ''
          turn++
        }
        files = r.files
        language = locale()
        basis = ruleOrder(files, locale(), keptUp(r))
        if (guidance) basis = { ...guideOrder(basis, files, locale(), { rules: guidance.rules, keep: keptUp(r), pinned: nobody }), review: guidance.hash }
        if (requested !== key) {
          const saved = restoreReviewOrder(basis, host.restored(key), locale())
          order = saved ?? basis
          fresh = !saved
          if (!saved && guidance?.rules.length) host.store(key, order)
          if (saved && !saved.unrefined) {
            requested = key
            logOrder('restored', r.files.length)
          }
        }
      }
      lift(r)
      eligible = cursorReady
      const asking = `${key}\n${cursorMode}`
      if (asked !== asking && cursorMode !== 'loading' && hasSource && basis.steps.length) {
        asked = asking
        const read = rulesRead = guidanceReady = readGuidance(r, cursorMode === 'enabled', cost)
        // A refinement that follows ends the wait itself, so the name does not blink between the two.
        const over = (failed: boolean) => {
          if (rulesRead !== read) return
          rulesRead = undefined
          if (failed || refining !== turn) ended()
        }
        void read.then(() => over(false), () => over(true))
      }
      if (eligible && done === false && basis.steps.length > 1 && !guide && !host.map()) guide = 'offer'
      draw()
      if (requested === key || cursorMode === 'loading') return
      if (cursorMode === 'off') return logOrder('cursor_off', r.files.length)
      if (!hasSource) return logOrder('workspace_pending', r.files.length)
      if (!basis.steps.length) return logOrder('empty_diff', r.files.length)
      if (r.repo && !r.files.every((file) => file.hunks)) return logOrder('diff_pending', r.files.length)
      requested = key
      const own = refining = ++turn
      void guidanceReady.then(() => refine(r, head, own, cost))
    },
    draftable: () => draftable,
    /** An agent is working on the order made from REVIEW.md. */
    ordering: () => !!ordering && waits(),
    groups(rows: FileRow[], tree: (rows: FileRow[], directories?: boolean) => HTMLElement) {
      const byPath = new Map(rows.map((row) => [row.path, row]))
      const current = currentPath()
      const looked = seen()
      const expanded = host.expanded()
      const renderPaths = (paths: string[], directories = true) => tree(paths.flatMap((path) => byPath.get(path) ?? []), directories)
      const disclosure = (id: string, name: string, paths: string[], children: () => HTMLElement[], reason?: string) => {
        // What the project wants read first is open until it is seen, also when it came late.
        const isOpen = expanded[id] ?? ((!!current && paths.includes(current)) || (id === 'step:-1' && paths.some((path) => !looked.has(path))))
        const node = h('div', { class: 'review-order-group', 'data-order-group': id },
          button([h('span', { 'aria-hidden': 'true' }, isOpen ? '▾' : '▸'), h('span', {}, name), h('small', {}, `${count(paths, looked)}/${paths.length}`)], {
            class: 'review-order-disclosure', 'aria-expanded': String(isOpen), title: reason ?? name
          }, () => {
            host.expand(id, !isOpen)
            host.draw()
            document.querySelector<HTMLElement>(`[data-order-group="${CSS.escape(id)}"] > button`)?.focus({ preventScroll: true })
          }))
        if (isOpen) node.append(...children())
        return node
      }
      if (!order.steps.length) return tree(rows)
      const group = h('div', { class: 'review-order-groups' }, ...order.steps.map((step) => {
        const bundles = grouped(step)
        const why = (reason = step.reason) => reason ? [h('p', {}, reason)] : []
        return disclosure(stepKey(step), step.name, step.paths, () => bundles.length
          ? byReason(order, bundles, ({ paths }) => paths[0]!).flatMap(({ reason, items }) => [...why(reason),
            h('div', { class: 'review-order-bundles' }, ...items.map(({ name, paths }) => disclosure(bundleKey(step, name, paths), name, paths, () => [renderPaths(paths, false)])))])
          : byReason(order, step.paths, (path) => path).flatMap(({ reason, items }) => [...why(reason), renderPaths(items)]), stepReason(step))
      }))
      if (pendingScroll) {
        const target = group.querySelector<HTMLElement>(`[data-order-group="${CSS.escape(pendingScroll)}"]`)
        if (target) {
          pendingScroll = undefined
          requestAnimationFrame(() => {
            const list = target.closest<HTMLElement>('.plist')
            const header = target.firstElementChild
            if (!list || !header) return
            const rect = header.getBoundingClientRect()
            const y = rect.top - list.getBoundingClientRect().top
            list.scrollTop += y < 0 ? y : Math.max(0, y + rect.height - list.clientHeight)
          })
        }
      }
      return group
    }
  }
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
