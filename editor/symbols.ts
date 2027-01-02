// Go to definition and usages from code, in the diff and in the reader: ⌘-click, F12, ⇧F12, ⌥F12, the way back and forward. And
// the type of a name the pointer rests on. The link, its preview, the hover, the peek and the message at the cursor are Monaco's
// own, the parts VSCode uses. The meaning comes from the worker (src/symbols.ts): nothing here starts its TypeScript service before
// a click, a key or a pointer that rests on a name; the usages of a changed export are counted by themselves (reach.ts).
import { type CodeRef, type Review, sidesOf } from '../src/format'
import { stillness } from '../src/diff-model'
import { anchorLine } from '../src/gh-model'
import { PACKAGE_JSON } from '../src/changed-packages.mjs'
import type { CodeView } from './cursor/anchors'
import { SPEAKS } from './cursor/renderer'
import { isKeyword, isUntold, WORD } from '../src/code-names'
import { historyKey, inPopup, modKey } from '../src/cursor/geometry'
import { NPM_TYPES_KEY, npmTypesEnabled } from '../src/npm-types-setting'
import { t, text as textOf } from '../src/i18n'
import { addDefinitionHover, type DefinitionHoverOperation } from './definition-hover'
import type { SymbolAnswer, SymbolPlace, SymbolWhere } from '../src/protocol'
import * as monaco from '../vendor/monaco/monaco.js'
import { h, newId, overflow, sections, syncScroll } from './diff'
import { shownFile } from './forms'
import { openExternal } from './github'
import { canOfferDefinitionGuide, cancelAnswerJump, cancelFarTravel, codeViews, diffEl, flash, glideTo, hub, type LineAt, type MovedTravel, mode, offerFeatureGuide, refusal, render, review, showInDiff, shows, travelToLine, usedFeatureGuide } from './main'
import { focusedLabel, lightMove } from './moved'
import { frameRequest, onFrame, paced, stored, tab, whole, why } from './pending'
import { drawPeekNote } from './peek-note'
import { seekReach } from './reach'
import { drawAnew, dropSlot } from './review-root'
import { diffText, onceWalkShown, openTrail, resumeWalk, walk, walkEditor, whereOf } from './walk'

const LANGUAGE = /\.[cm]?[jt]sx?$/
/** A search shorter than this shows nothing but its result. */
const QUIET_MS = 150

/** A name on screen. `path` is the review's (a renamed file's new one). */
export type Spot = { path: string; ref: CodeRef; line: number; col: number; word: string }
export type Listing = {
  id: string
  want: 'definition' | 'usages'
  spot: Spot
  /** Where the peek opens: the name asked about, or the usage F4 went to. */
  anchor: Spot
  /** Shows a single definition too, instead of going there. */
  peek?: boolean
  source: Review
  places: SymbolPlace[]
  /** The place last chosen. */
  at: number
  progress?: { searched: number; files: number }
  /** The files outside the review come first, then its own, each kind under a heading. */
  apart?: true
  unsure: number
  /** None while the search runs. */
  end?: SymbolAnswer | { state: 'language' | 'stopped' } | { state: 'failed'; error: string }
}
/** A place left by a jump, as it was. */
type Left = { source: Review; walk: typeof walk; diffTop: number; editorTop: number; spot?: Spot; list?: Listing; /** The label of moved code that had the focus. */ label?: string }

// What this uses of Monaco 0.55.1's references peek (contrib/gotoSymbol/browser/peek), which its public API doesn't cover.
type PeekRef = { constructor: new (first: boolean, file: PeekFile, link: { uri: monaco.Uri; range: monaco.editor.IRange }, changed: () => void) => PeekRef; uri: monaco.Uri; range: monaco.editor.IRange }
type PeekFile = { constructor: new (model: PeekModel, uri: monaco.Uri) => PeekFile; uri: monaco.Uri; children: PeekRef[] }
type PeekModel = { groups: PeekFile[]; references: PeekRef[]; nextOrPreviousReference(from: PeekRef, next: boolean): PeekRef }
type PeekWidget = {
  domNode: HTMLElement
  layoutData: { heightInLines: number }
  options: { ordinal?: number }
  show(where: monaco.editor.IRange): void
  focusOnReferenceTree(): void
  _uriLabel: { getUriLabel(uri: monaco.Uri & { path: string }): string }
  _revealedReference?: PeekRef
  _preview: monaco.editor.ICodeEditor
  /** The marks on the places of the file in the preview: made when that file comes in, of the rows there are by then. */
  _decorationsManager?: { removeDecorations(): void; _onModelChanged(): void }
  _splitView: { viewItems: { setVisible(visible: boolean): void }[] }
  _tree: { getInput(): unknown; setInput(input: unknown): Promise<void>; _updateChildren(): Promise<void>; getFocus(): (PeekRef | PeekFile)[]; getDataNode(file: PeekFile): unknown; tree: { toggleCollapsed(node: unknown): boolean; view: { view: { virtualDelegate: Wrapped<{ getHeight(file: PeekRef | PeekFile): number }>; renderers: Map<string, Wrapped<FileRenderer>> } } } }
  _dim: { width: number; height: number }
  _getFocusedReference(): PeekRef | undefined
  _doLayoutBody(height: number, width: number): void
  _onWidth(width: number): void
  _relayout(lines: number): void
  setSelection(ref: PeekRef): Promise<void>
  setMetaTitle(text: string): void
  onDidClose(listener: () => void): monaco.IDisposable
}
/** Each layer of Monaco's tree wraps the one below it under the same name; the list's own keeps its marks for focus and selection before it. */
type Wrapped<T> = Partial<T> & { delegate?: Wrapped<T>; renderer?: Wrapped<T>; renderers?: Wrapped<T>[] }
type FileRenderer = { renderElement(node: { element: PeekFile }, index: number, row: { file: { element: HTMLElement } }): void }
type PeekController = { _model?: PeekModel; _widget?: PeekWidget; openReference(ref: PeekRef): void; _gotoReference(ref: PeekRef): void; closeWidget(focusEditor: boolean): void }
type Message = { showMessage(text: string, at: { lineNumber: number; column: number }): void; closeMessage(): void; _messageWidget: { value?: { getDomNode(): HTMLElement } } }
type Models = { createModelReference(uri: monaco.Uri): Promise<{ object: { textEditorModel: monaco.editor.ITextModel }; dispose(): void }> }

let past: Left[] = []
let future: Left[] = []
let search: { list: Listing; stop: AbortController } | undefined
/** The one nobody asked for, whose rows come as the others' do. */
let counting: Listing | undefined
/** Presses and keys so far: what was still on its way at the last one does not take the person from where it led. */
let moves = 0
let shown: { list: Listing; size: { width: number; height: number }; widget?: PeekWidget; model?: PeekModel; draw(): void; close(): void } | undefined
let last: Spot | undefined
let message: Message | undefined
/** The name last pressed, for a message there. */
let pressed: Range | undefined
const said = h('p', { class: 'symbols-said', role: 'status' })
const say = (text: string) => void (said.textContent = text)

const sideOf = (ref: CodeRef) => (ref === 'base' ? 'old' : 'new')
/** The path git has on that side. */
const gitPath = (r: Review, { path, ref }: Pick<Spot, 'path' | 'ref'>) => (ref === 'base' ? (r.files.find((f) => f.path === path)?.previousPath ?? path) : path)
/** Whether a file, as git has it on that side, is one of the review's. */
export const inReview = (r: Review, ref: CodeRef, path: string) => !!reviewFile(r, { path, ref })
const reviewFile = (r: Review, { path, ref }: { path: string; ref: CodeRef }) => (ref === 'base' ? r.files.find((f) => f.previousPath === path) : undefined) ?? r.files.find((f) => f.path === path)
const nameAt = (text: string, offset: number) => [...text.matchAll(WORD)].find((m) => m.index <= offset && offset <= m.index + m[0].length)

// ---- the name under the pointer or the keyboard ----
/** Unified view draws removed lines itself, outside its editor's lines. Their numbers are in the old side's margin, on the same row. */
export function removedLine(row: Element, y: number): { path: string; line: number; text: string; file(): string } | undefined {
  for (const [path, s] of sections) {
    if (!s.editor || !s.host.contains(row)) continue
    const old = s.editor.getOriginalEditor()
    const model = old.getModel()
    const box = old.getDomNode()?.getBoundingClientRect()
    const at = box && old.getTargetAtClientPoint(box.left + 4, y)?.position?.lineNumber
    const line = at && s.sides.oldNos[at - 1]
    return line && model ? { path, line, text: model.getLineContent(at), file: () => model.getValue() } : undefined
  }
}
/** `is`: which words are no names. */
function spotAt(x: number, y: number, is = isKeyword): { spot: Spot; range: Range; removed?: true } | undefined {
  const under = document.elementFromPoint(x, y)
  const row = under?.closest('.monaco-editor .view-line')
  if (!row || under!.closest('.zone, .gh-snip')) return
  const caret = document.caretRangeFromPoint(x, y)
  if (!caret || !row.contains(caret.startContainer)) return
  const before = document.createRange()
  before.setStart(row, 0)
  before.setEnd(caret.startContainer, caret.startOffset)
  const text = row.textContent!.replaceAll('\u00a0', ' ')
  const m = nameAt(text, before.toString().length)
  if (!m) return
  const range = rangeOf(row, m.index, m.index + m[0].length)
  // Past the end of a line the nearest name is not under the pointer.
  if (!range || ![...range.getClientRects()].some((r) => x >= r.left - 1 && x <= r.right + 1)) return
  if (row.closest('.view-zones')) {
    const line = removedLine(row, y)
    const at = line && sameSpot(text, m.index, line.text)
    return line && at !== undefined && !is(line.text, at, m[0], line.file) ? { spot: { path: line.path, ref: 'base', line: line.line, col: at + 1, word: m[0] }, range, removed: true } : undefined
  }
  const views = row.closest('.peekview-widget') ? previewView() : codeViews().filter((v) => v.editor.getDomNode()?.contains(row))
  const at = views[0]?.editor.getTargetAtClientPoint(x, y)?.position
  const spot = at && spotIn(views, at.lineNumber, at.column)
  return spot && spot.word === m[0] && !is(text, m.index, m[0], () => views[0].editor.getModel()!.getValue()) ? { spot, range } : undefined
}
/** Where a place of a drawn row is in the file's line: the row may be a part of it, and shows a tab as spaces. */
function sameSpot(row: string, at: number, line: string): number | undefined {
  const solid = (s: string) => s.replace(/\s/g, '')
  const from = solid(line).indexOf(solid(row))
  return from < 0 ? undefined : [...line.matchAll(/\S/g)][from + solid(row.slice(0, at)).length]?.index
}
function rangeOf(row: Element, from: number, to: number) {
  const range = document.createRange()
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  let at = 0
  let started = false
  for (let n = texts.nextNode(); n; n = texts.nextNode()) {
    const end = at + n.textContent!.length
    if (!started && from < end) (range.setStart(n, from - at), (started = true))
    if (started && to <= end) return range.setEnd(n, to - at), range
    at = end
  }
}
function spotIn(views: CodeView[], modelLine: number, column: number): Spot | undefined {
  for (const v of views) {
    const line = v.fromModel(modelLine)
    const m = line && nameAt(v.editor.getModel()!.getLineContent(modelLine), column - 1)
    if (m) return { path: v.path, ref: v.side === 'old' ? 'base' : 'head', line, col: m.index + 1, word: m[0] }
  }
}
/** The code beside the peek's list: a whole file, so its lines are the file's. */
function previewView(): CodeView[] {
  const editor = shown?.widget?._preview
  const at = editor?.getModel() && placeAt(editor.getModel()!.uri)
  return editor && at ? [{ path: reviewFile(shown!.list.source, at)?.path ?? at.path, side: sideOf(at.ref), editor, toModel: (n) => n, fromModel: (n) => n }] : []
}
/** The name the keyboard is on: at the caret of the code in focus, or the one last asked about. */
function keyboardSpot(): Spot | undefined {
  const views = [...previewView(), ...codeViews()]
  const focused = views.filter((v) => v.editor.hasTextFocus())
  const at = focused[0]?.editor.getSelection()
  return at ? spotIn(focused, at.startLineNumber, at.startColumn) : views.some((v) => v.path === last?.path) ? last : undefined
}
const viewOf = (spot: Spot) => {
  const view = codeViews().find((v) => v.path === spot.path && v.side === sideOf(spot.ref) && v.toModel(spot.line))
  return view && { editor: view.editor, line: view.toModel(spot.line)! }
}

// ---- a file's whole text, for the link's preview and the peek ----
const uriOf = (ref: CodeRef, path: string) => monaco.Uri.parse(`symbol-${ref}:/${path.split('/').map(encodeURIComponent).join('/')}`)
const placeAt = (uri: monaco.Uri): { ref: CodeRef; path: string } | undefined => {
  const { scheme, path } = uri as monaco.Uri & { scheme: string; path: string }
  return scheme === 'symbol-base' || scheme === 'symbol-head' ? { ref: scheme === 'symbol-base' ? 'base' : 'head', path: path.slice(1) } : undefined
}
/** `path`: as git has it on that side. */
function textIn(r: Review, ref: CodeRef, path: string): Promise<string | undefined> {
  // Lines no commit has yet: the review's own text of the file.
  const where = ref === 'head' && r.repo && !r.repo.headSha ? whereFor(r, { path, ref }) : undefined
  return where ? whole('symbols.text', { where: { ...where, files: [] }, path }).then((x) => x.text) : diffText(ref, reviewFile(r, { path, ref })?.path ?? path, r).read()
}
/** Link without a preview: the service is not loaded, so nothing is known yet. */
const UNREAD = monaco.Uri.parse('symbol-unread:/')
const models = new Map<string, { model: Promise<monaco.editor.ITextModel>; users: number }>()
/** Monaco finds only files that are open already; these are read for as long as something shows them. */
let served: Models | undefined
function serveModels(editor: monaco.editor.ICodeEditor): Models {
  if (served) return served
  // One service for every editor; the link of any has it.
  const service = served = linkOf(editor).textModelResolverService
  const open = service.createModelReference.bind(service)
  service.createModelReference = async (uri) => {
    const at = placeAt(uri)
    if (!at && uri !== UNREAD) return open(uri)
    const source = shown?.list.source ?? review!
    const key = uri.toString()
    const had = models.get(key) ?? { model: (at ? textIn(source, at.ref, at.path).catch(() => undefined) : Promise.resolve('')).then((x) => monaco.editor.createModel(x ?? t('symbols.noPreview'), x === undefined ? 'plaintext' : undefined, uri)), users: 0 }
    models.set(key, had)
    had.users++
    const model = await had.model
    let mine = true
    return { object: { textEditorModel: model }, dispose() {
      if (!mine || (mine = false, --had.users)) return
      models.delete(key)
      model.dispose()
    } }
  }
  return service
}

// ---- ⌘ held: the name under the pointer is a link ----
/** Unified view's removed lines are outside Monaco's lines, so its link cannot be there: the same look, without the preview. */
const highlight = new Highlight()
let pointer = { x: -1, y: -1, down: false }
let linkKey = false
let pendingPreview: { pointed(): boolean; watch?: monaco.IDisposable } | undefined
function dropPreview() {
  pendingPreview?.watch?.dispose()
  pendingPreview = undefined
}
function link(range?: Range) {
  highlight.clear()
  if (range) highlight.add(range)
  document.documentElement.classList.toggle('symbol-link', !!range)
}
type Keys = { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }
function hover(e: Keys) {
  const at = modKey(e) && !e.altKey && !e.shiftKey && mode.kind !== 'finish' ? spotAt(pointer.x, pointer.y) : undefined
  const removed = at?.removed && LANGUAGE.test(at.spot.path) ? at.range : undefined
  if (removed && links.size) unlink()
  link(removed)
}
/** Monaco's own link, which each editor keeps for itself. */
type Link = { editor: monaco.editor.ICodeEditor; textModelResolverService: Models; currentWordAtPosition: unknown; previousPromise: { cancel(): void } | null; removeLinkDecorations(): void }
const linkOf = (editor: monaco.editor.ICodeEditor) => editor.getContribution<Link>('editor.contrib.gotodefinitionatposition')
const links = new Map<Link, monaco.IDisposable>()
/** The key is up, or the window or the code left: no editor keeps its link, and none still being looked up comes later. Monaco hears the key only in the editor with the focus. */
function unlink() {
  dropPreview()
  link()
  for (const [own, disposal] of links) {
    disposal.dispose()
    own.currentWordAtPosition = null
    own.previousPromise?.cancel()
    own.removeLinkDecorations()
  }
  links.clear()
}
/** Tells Monaco's link which keys are down now, without the pointer moving. */
const movedOn = ({ metaKey, ctrlKey, altKey, shiftKey }: Partial<Keys> = {}) =>
  document.elementFromPoint(pointer.x, pointer.y)?.closest('.monaco-editor .view-line')?.dispatchEvent(new MouseEvent('mousemove', { clientX: pointer.x, clientY: pointer.y, metaKey, ctrlKey, altKey, shiftKey, bubbles: true }))
/** Monaco asks this for the name under the pointer while the key is held, never for a click or a key: those are ours. */
async function definitionFor(model: monaco.editor.ITextModel, at: { lineNumber: number; column: number }, token: { onCancellationRequested(listener: () => void): unknown }) {
  const views = [...previewView(), ...codeViews()].filter((v) => v.editor.getModel() === model)
  const spot = spotIn(views, at.lineNumber, at.column)
  const source = review
  if (!spot || !source || isKeyword(model.getLineContent(at.lineNumber), spot.col - 1, spot.word, () => model.getValue()) || !LANGUAGE.test(spot.path)) return
  const where = whereFor(source, spot)
  if (!where) return
  for (const { editor } of views) {
    const own = linkOf(editor)
    if (!links.has(own)) links.set(own, (editor as typeof editor & { onDidDispose(listener: () => void): monaco.IDisposable }).onDidDispose(() => {
      links.delete(own)
      own.previousPromise?.cancel()
    }))
  }
  const service = serveModels(views[0].editor)
  const stop = new AbortController()
  token.onCancellationRequested(() => stop.abort())
  const editor = views[0].editor
  const word = model.getWordAtPosition(at)
  const name = word && rangeAt(at.lineNumber, word.startColumn, word.endColumn - word.startColumn)
  const preview = { pointed: () => {
    if (!linkKey || pointer.down || document.hidden || source !== review || editor.getModel() !== model ||
      mode.kind === 'finish' || !hub.wideEl.hidden || document.querySelector(`${SPEAKS}, :popover-open, [aria-modal="true"], .ac-menu:not([hidden])`)) return false
    const row = document.elementFromPoint(pointer.x, pointer.y)?.closest('.view-line')
    if (!row || !editor.getDomNode()?.contains(row)) return false
    const target = editor.getTargetAtClientPoint(pointer.x, pointer.y)
    const p = target?.position
    return !!name && target?.type === 6 && !!p && p.lineNumber === at.lineNumber &&
      p.column >= name.startColumn && p.column <= name.endColumn
  }, watch: undefined as monaco.IDisposable | undefined }
  if (name && preview.pointed()) {
    dropPreview()
    pendingPreview = preview
    stop.signal.addEventListener('abort', () => { if (pendingPreview === preview) dropPreview() }, { once: true })
  }
  const found = await tab('symbols.find', { id: newId(), want: 'definition', loaded: true, where: { ...where, files: [] }, spot: { ...spot, path: gitPath(source, spot) } }, { signal: stop.signal, timeoutMs: 5000 }).catch(() => undefined)
  if (!stop.signal.aborted && source === review && found?.state === 'found' && !found.self && found.places?.length) replayName = { source, spot }
  if (found?.packagesDiffer && !stop.signal.aborted) {
    const editor = views[0].editor
    const widget = hoverOf(editor)?._getOrCreateContentWidget?.()
    if (widget) {
      const root = widget.getDomNode()
      let note = root.querySelector<HTMLElement>('.peek-note')
      const drop = () => { note!.remove(); dropSlot(note!) }
      if (!note) {
        root.append(note = h('p', { class: 'peek-note', role: 'presentation' }))
        // Once answered, Monaco cancels nothing: the box keeps it for as long as its editor lives.
        ;(editor as typeof editor & { onDidDispose(listener: () => void): unknown }).onDidDispose(drop)
      }
      drawAnew(note, packageNote(found))
      stop.signal.addEventListener('abort', drop, { once: true })
    }
  }
  if (!found || found.state === 'gone' || found.state === 'library') {
    if (pendingPreview === preview) dropPreview()
    return { uri: UNREAD, range: rangeAt(1, 1, 0) }
  }
  // Nine lines: past eight, Monaco cuts the preview where the definition's indentation ends.
  const places = found.state === 'found' ? found.places?.map((p) => ({ uri: uriOf(spot.ref, p.path), range: { ...rangeAt(p.line, 1, 0), endLineNumber: p.line + 9 } })) : undefined
  // Monaco reads the one it previews after this answer, when nothing can cancel the link any more: read it before.
  if (places?.length === 1) {
    const read = await service.createModelReference(places[0].uri)
    setTimeout(() => read.dispose())
  }
  if (pendingPreview === preview) {
    if (!places?.length || !name || !preview.pointed()) dropPreview()
    // Monaco adds the markdown to its link decoration after the provider returns.
    else preview.watch = editor.onDidChangeModelDecorations?.(() => {
      const decoration = editor.getLineDecorations?.(at.lineNumber)?.find(({ range, options }) =>
        options.inlineClassName === 'goto-definition-link' && range.startColumn === name.startColumn && range.endColumn === name.endColumn)
      if (!decoration) return
      dropPreview()
      const markdown = decoration.options.hoverMessage
      if (!markdown || !preview.pointed()) return
      const widget = editor.getContribution<HoverController>('editor.contrib.contentHover')?._getOrCreateContentWidget?.()
      addDefinitionHover(widget?._hoverOperation, name, markdown, widget && unpinTypeHover.get(widget))
    })
  }
  return places
}

// ---- resting on a name: its type ----
// What this uses of Monaco 0.55.1's hover (contrib/hover/browser), which its public API doesn't cover.
type HoverAnchor = { range: ReturnType<typeof rangeAt> }
type LoadingMessage = (anchor: HoverAnchor) => (HoverAnchor & { contents: { value: string; supportThemeIcons?: boolean }[] }) | undefined
type HoverContents = { value: string; supportThemeIcons?: boolean; supportHtml?: boolean }[]
type HoverPart = { contents?: HoverContents }
type HoverResult = { hoverParts: HoverPart[]; isComplete: boolean; options: unknown; original?: HoverResult }
type HoverWidget = {
  getDomNode(): HTMLElement
  _contentHoverWidget?: {
    getPosition(): monaco.editor.IContentWidgetPosition | null
    _availableVerticalSpaceAbove(position: { lineNumber: number; column: number }): number | undefined
    _availableVerticalSpaceBelow(position: { lineNumber: number; column: number }): number | undefined
  }
  _currentResult?: HoverResult
  _setCurrentResult?(result: HoverResult): void
  _participants?: { createLoadingMessage?: LoadingMessage }[]
  _hoverOperation?: DefinitionHoverOperation & { _loadingMessageScheduler?: { schedule?(options: unknown, delay: number): void } }
}
type HoverController = {
  isHoverVisible?: boolean
  shouldKeepOpenOnEditorMouseMoveOrLeave: boolean
  hideContentHover(): void
  showContentHover(range: monaco.Range, mode: 1, source: 0, focus: boolean): void
  scrollUp(): void; scrollDown(): void; pageUp(): void; pageDown(): void; goToTop(): void; goToBottom(): void
  _getOrCreateContentWidget?(): HoverWidget
}
type Unknown = Extract<SymbolAnswer, { state: 'unknown' }>
type NameType = Extract<SymbolAnswer, { state: 'type' }> | (Unknown & { cause: string })
const KEYBOARD = 2
/** Monaco's, which is VSCode's. */
const HOVER_MS = 300
const TYPE_WAIT_MS = 500
const TYPE_HINT_MS = 200
const loadingParts = new WeakMap<object, LoadingMessage>()
/** What was said of each name of a diff: resting on one again asks nothing. */
let types = new WeakMap<Review['files'], Map<string, SymbolAnswer>>()
let npmAnswers = new WeakMap<Review['files'], Map<string, NameType>>()
export function clearNpmTypeAnswers() {
  npmAnswers = new WeakMap()
  hideTypeHover()
}
orca.storage.onDidChange(({ key }) => {
  if (key === NPM_TYPES_KEY) void stored(key).then((value) => {
    if (npmTypesEnabled(value)) types = new WeakMap()
    else clearNpmTypeAnswers()
  }, clearNpmTypeAnswers)
})
const typeKey = (ref: string, spot: Spot) => JSON.stringify([ref, spot.path, spot.line, spot.col])
/** Why types cannot be looked up here, as it was last said: once, as every name would say it again. */
let saidWhy = ''
/** The one whose hover may be on screen. */
let hovered: HoverController | undefined
let activeType: AbortController | undefined
const unpinTypeHover = new WeakMap<HoverWidget, () => void>()
function hoverOf(editor: monaco.editor.ICodeEditor) {
  const own = editor.getContribution<HoverController>('editor.contrib.contentHover')
  // Each editor has a box of its own: one at a time.
  if (own !== hovered) hovered?.hideContentHover?.()
  return (hovered = own)
}
/** Its type, or why none can be told; nothing where that is not certain either, and while the agent cursor speaks or a button is held. */
async function typeOf(spot: Spot, signal: AbortSignal, id: string): Promise<NameType | undefined> {
  const source = review
  const quiet = () => pointer.down || !!document.querySelector(SPEAKS)
  const where = source && LANGUAGE.test(spot.path) && !quiet() ? whereFor(source, spot) : undefined
  if (!source || !where) return
  const known = types.get(source.files) ?? new Map<string, SymbolAnswer>()
  types.set(source.files, known)
  const key = typeKey(where.ref, spot)
  const improved = npmAnswers.get(source.files)?.get(key)
  if (improved && !signal.aborted) return improved
  // Without a clone the files are part of what the worker keeps its reads under.
  const answer = known.get(key) ?? await tab('symbols.find', { id, want: 'type', where: where.github ? where : { ...where, files: [] }, spot: { ...spot, path: gitPath(source, spot) } }, { signal, timeoutMs: 75_000 }).catch((e: unknown) => {
    if ((e as { code?: unknown } | null)?.code === 'timeout') return { state: 'unknown', limit: true, cause: 'limit' } as const
    // A refused tab says why itself.
    const error = textOf(why(e))
    if (!signal.aborted && !refusal && error !== saidWhy) (saidWhy = error), flash(t('symbols.failed', { error }), 8000)
    return undefined
  })
  // What is not known, or not surely, may be the next time: a limit leaves more room, a package is installed, the commit fetched.
  if (!signal.aborted && ((answer?.state === 'type' && !answer.unsure && !answer.passing && !answer.npmOffer) || answer?.state === 'none')) known.set(key, answer)
  return (answer?.state === 'type' || (answer?.state === 'unknown' && answer.cause)) && !signal.aborted && !quiet() ? (answer as NameType) : undefined
}
function typeNotice(text: string, loading = false) {
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return { value: `<span class="codicon codicon-${loading ? 'loading' : 'info'}"></span><span>${escaped}</span>`, supportHtml: true as const }
}
/** Both are text of the reviewed code: Monaco shows no HTML of it, and a picture would be a request to anywhere. A space parts `!`
 *  from `[`, as a backslash may be escaped itself, and nothing in the signature is long enough to end its block. */
function contentsOf(type: NameType) {
  if (type.state === 'unknown') return [typeNotice(whyType(type))]
  const { signature, docs } = type
  const fence = '~'.repeat(Math.max(3, ...[...signature.matchAll(/~+/g)].map((m) => m[0].length + 1)))
  const contents: { value: string; supportHtml?: true }[] = [{ value: `${fence}typescript\n${signature}\n${fence}` }]
  const note = packageNote(type)
  if (type.cause) contents.push(typeNotice(mayDiffer(type.cause)))
  if (note) contents.push(typeNotice(note))
  if (docs) contents.push({ value: docs.replaceAll('![', '! [') })
  return contents
}
/** Replace the Markdown part of the open hover so its Monaco anchor and lifecycle stay in place. */
function improveType(editor: monaco.editor.ICodeEditor, hover: HoverController, widget: HoverWidget, initial: HoverContents, id: string, stop: AbortController, keyed: boolean, current: () => boolean, reasonAt: number, hasReason: boolean, unknown: boolean, nameRect: () => DOMRect | undefined, remember: (answer?: NameType) => void) {
  let contents = initial
  const withReason = (line: HoverContents[number]) => [...initial.slice(0, reasonAt), line, ...initial.slice(reasonAt + (hasReason ? 1 : 0))]
  const node = widget.getDomNode()
  const room = node.style.getPropertyValue('--verdict-type-room')
  const partOf = () => widget._currentResult?.hoverParts.find((part) => part.contents === contents)
  let afterRelease: (() => void) | undefined
  let selecting = false
  let scrollTimer = 0
  let placing: MutationObserver | undefined
  let started = false
  const resume = () => {
    const apply = afterRelease
    afterRelease = undefined
    apply?.()
  }
  const release = () => requestAnimationFrame(() => {
    selecting = false
    resume()
  })
  const update = (next: HoverContents, applied?: () => void, still = false) => {
    if (selecting || pointer.down || scrollTimer) {
      afterRelease = () => update(next, applied, still)
      return
    }
    const part = partOf()
    const result = widget._currentResult
    if (!part || !result || stop.signal.aborted || !current()) return
    const { top, left, right, bottom } = node.getBoundingClientRect()
    const name = nameRect()
    const own = removed?.stop === stop // overRemoved places the box of a removed line.
    const onBox = pointer.x >= left && pointer.x <= right && pointer.y >= top && pointer.y <= bottom
    // A layout-induced mouseleave can arrive before the person moves the pointer.
    if (onBox && !hover.shouldKeepOpenOnEditorMouseMoveOrLeave) {
      hover.shouldKeepOpenOnEditorMouseMoveOrLeave = true
      const ignoreLeave = (event: MouseEvent) => { if (event.target === node) event.stopImmediatePropagation() }
      node.addEventListener('mouseleave', ignoreLeave, true)
      const releaseHover = () => {
        hover.shouldKeepOpenOnEditorMouseMoveOrLeave = false
        node.removeEventListener('mouseleave', ignoreLeave, true)
        stop.signal.removeEventListener('abort', releaseHover)
      }
      window.addEventListener('pointermove', (event) => {
        releaseHover()
        const target = event.target as Node
        if (!node.contains(target) && !editor.getDomNode()?.contains(target)) hover.hideContentHover()
      }, { once: true, capture: true, signal: stop.signal })
      stop.signal.addEventListener('abort', releaseHover, { once: true })
    }
    placing?.disconnect()
    const limit = name && top < name.top ? name.top : innerHeight
    const render = (height: string) => {
      node.style.setProperty('--verdict-type-room', height)
      node.style.removeProperty('translate')
      contents = next
      const improved = Object.assign(Object.create(Object.getPrototypeOf(part)), part, { contents })
      const parts = result.hoverParts.map((old) => old === part ? improved : old)
      // A late definition sends the operation's own parts again (addDefinitionHover).
      const kept = widget._hoverOperation?._result
      const at = kept?.indexOf(part) ?? -1
      if (kept && at >= 0) kept[at] = improved
      const Result = (result.original ?? result).constructor as new (parts: HoverPart[], complete: boolean, options: unknown) => HoverResult
      widget._setCurrentResult?.(new Result(parts, result.isComplete, result.options))
      editor.render()
      return node.getBoundingClientRect()
    }
    const pinnedRoom = still && name ? Math.min(room ? parseFloat(room) : Infinity, Math.max(0, limit - top - 2)) + 'px' : room
    let after = render(pinnedRoom)
    // Only documentation may be out of sight for a type that stays where it was, never a note.
    if (pinnedRoom !== room && [...node.querySelectorAll('p:has(> .codicon)')].some((note) => note.getBoundingClientRect().bottom > after.bottom))
      after = render(room)
    // Let Monaco place and size the full result before deciding whether its first line can stay.
    if (!own && name && top >= 0 && top + after.height <= limit && (top < name.top || top >= name.bottom)) {
      const x = left >= 0 && left + after.width <= innerWidth ? left - after.left : 0
      node.style.translate = `${x}px ${top - after.top}px`
    } else if (!own && name) {
      // Monaco can choose the new side a frame before it moves the box there.
      let shift = 0
      const avoidName = () => {
        const bounds = node.getBoundingClientRect()
        const naturalTop = bounds.top - shift
        const preference = widget._contentHoverWidget?.getPosition()?.preference[0]
        const above = preference === monaco.editor.ContentWidgetPositionPreference.ABOVE
        const there = above ? naturalTop + bounds.height <= name.top : naturalTop >= name.bottom
        const next = there ? 0 : (above ? name.top - bounds.height : name.bottom) - naturalTop
        if (next === shift) return
        shift = next
        node.style.translate = shift ? `0 ${shift}px` : ''
      }
      avoidName()
      const observer = placing = new MutationObserver(avoidName)
      observer.observe(node, { attributes: true, attributeFilter: ['style'] })
      requestAnimationFrame(() => requestAnimationFrame(() => observer.disconnect()))
    }
    if (!own) unpinTypeHover.set(widget, () => {
      placing?.disconnect()
      node.style.removeProperty('translate')
      node.style.setProperty('--verdict-type-room', room)
      unpinTypeHover.delete(widget)
    })
    applied?.()
  }
  const until = performance.now() + 750
  const begin = () => {
    if (stop.signal.aborted || !current()) return
    if (!partOf()) {
      if (performance.now() < until) requestAnimationFrame(begin)
      return
    }
    const listen = { signal: stop.signal, capture: true }
    node.addEventListener('pointerdown', () => { selecting = true }, listen)
    const delayWhileScrolling = () => {
      clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(() => {
        scrollTimer = 0
        resume()
      }, 120)
    }
    node.addEventListener('wheel', delayWhileScrolling, { ...listen, passive: true })
    node.addEventListener('scroll', delayWhileScrolling, listen)
    window.addEventListener('pointerup', release, { signal: stop.signal, capture: true })
    window.addEventListener('pointercancel', release, { signal: stop.signal, capture: true })
    const observer = new MutationObserver(() => { if (!partOf() || !current()) stop.abort() })
    observer.observe(widget.getDomNode(), { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
    let timer = 0
    const listener = orca.plugin.on('symbols.npmLoading', (event) => {
      if (event.id !== id || !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(event.name)) return
      const draw = () => {
        const label = t('symbols.npm.loading', { name: event.name })
        update(withReason(typeNotice(label, true)), undefined, hasReason || started)
        if (keyed) say(label)
        started = true
      }
      clearTimeout(timer)
      if (started) draw()
      else timer = window.setTimeout(draw, TYPE_WAIT_MS)
    })
    const explain = (cause: NonNullable<Unknown['cause']>) => {
      if (stop.signal.aborted || !current() || !partOf()) return
      const text = unknown ? whyType({ state: 'unknown', cause }) : mayDiffer(cause)
      update(withReason(typeNotice(text)), () => { if (keyed) say(text) }, hasReason || started)
    }
    void tab('symbols.npmTypes', { id }, { signal: stop.signal, timeoutMs: 55_000 }).then((answer) => {
      if (answer && 'reason' in answer) explain(answer.reason)
      else if (answer && 'confirmed' in answer) {
        if (!stop.signal.aborted && current() && partOf()) remember()
      } else if (answer?.state === 'type') {
        if (stop.signal.aborted || !current() || !partOf()) return
        update(contentsOf(answer), () => {
          remember(answer)
          if (keyed) say(answer.signature)
        })
      } else if (started) update(initial)
    }, (error: { code?: string } | undefined) => explain(error?.code === 'timeout' ? 'npmLimit' : 'npmProject')).finally(() => {
      clearTimeout(timer)
      listener.dispose()
      observer.disconnect()
    })
  }
  // Monaco consumes the provider's result after this task. Wait until its Markdown is on screen.
  requestAnimationFrame(begin)
}
function packageNote(answer?: { packagesDiffer?: SymbolAnswer['packagesDiffer'] }) {
  const warning = answer?.packagesDiffer
  return warning === true ? t('symbols.packagesDiffer') : warning ? t('symbols.packageVersion', warning) : ''
}
let sharedEnabled: boolean | undefined
export function seedSharedEnabled(value: unknown) { sharedEnabled ??= value === true }
const readSharedEnabled = () => void paced(() => orca.settings.get('symbolServerBeta')).then((value) => { sharedEnabled = value === true }, () => {})
orca.settings.onDidChange(({ key }) => {
  if (key === 'symbolServerBeta') readSharedEnabled()
  if (key === 'symbolServerBeta' || key === 'symbolPackageBeta') {
    types = new WeakMap()
    npmAnswers = new WeakMap()
    hideTypeHover()
    if (key === 'symbolServerBeta') shown?.close()
  }
})
const reason = (cause: NonNullable<Unknown['cause']>) => t(`symbols.why.${cause}`)
const whyType = ({ cause }: Unknown) => t('symbols.typeWhy', { why: reason(cause!) })
const mayDiffer = (cause: NonNullable<Unknown['cause']> | 'version') => cause === 'version' ? t('symbols.packagesDiffer') : t('symbols.typeMay', { why: reason(cause) })
/** Where the box of a name at `y` leaves the buttons of a selection in sight; between two of them, nowhere. */
function sideAt(y: number): 'above' | 'below' | undefined {
  const near = [...document.querySelectorAll('.gh-sel, .ac-ask')].map((x) => x.getBoundingClientRect()).filter((b) => b.height && Math.abs(b.top - y) < 260)
  return !near.some((b) => b.top < y - 6) ? 'above' : near.some((b) => b.top > y + 6) ? undefined : 'below'
}
let definitionGuide: { spot: Spot; stop: AbortController } | undefined
function forgetDefinitionGuide() {
  definitionGuide?.stop.abort()
  definitionGuide = undefined
}
type GuideName = { source: Review; spot: Spot }
let replayName: GuideName | undefined
let hoveredName: GuideName | undefined
let replayRequested: Review | undefined
function sameGuideSource(source?: Review) {
  if (!source || !shows(source) || !review) return false
  const was = sidesOf(source), now = sidesOf(review)
  return !!was && !!now && was.base === now.base && was.head === now.head
}
export const definitionGuideSpot = () => sameGuideSource(replayName?.source) ? replayName?.spot : undefined

async function verifyGuideName({ source, spot }: GuideName, signal: AbortSignal) {
  const where = whereFor(source, spot)
  if (!where) return false
  const answer = await tab('symbols.find', {
    id: newId(), want: 'definition', quiet: true, where: { ...where, files: [] }, spot: { ...spot, path: gitPath(source, spot) }
  }, { signal, timeoutMs: 3000 }).catch(() => undefined)
  if (signal.aborted || !sameGuideSource(source) || answer?.state !== 'found' || answer.self || !answer.places?.length) return false
  replayName = { source, spot }
  return true
}
export function requestDefinitionGuide() {
  if (!review || sameGuideSource(replayRequested) || definitionGuideSpot()) return
  replayRequested = review
  const name = hoveredName
  if (!name || !sameGuideSource(name.source) || definitionGuide?.spot === name.spot) return
  forgetDefinitionGuide()
  const stop = new AbortController()
  definitionGuide = { spot: name.spot, stop }
  void verifyGuideName(name, stop.signal).then((found) => {
    if (stop.signal.aborted) return
    forgetDefinitionGuide()
    if (found) render()
  })
}

function nameBox(editor: monaco.editor.ICodeEditor, lineNumber: number, spot: Spot) {
  const node = editor.getDomNode()
  const from = editor.getScrolledVisiblePosition({ lineNumber, column: spot.col })
  const to = editor.getScrolledVisiblePosition({ lineNumber, column: spot.col + spot.word.length })
  if (!node?.isConnected || !from || !to || from.top !== to.top) return
  const box = node.getBoundingClientRect()
  return new DOMRect(box.left + from.left, box.top + from.top, to.left - from.left, from.height)
}
export function definitionGuideRect(spot: Spot) {
  const view = codeViews().find((v) => v.path === spot.path && v.side === (spot.ref === 'base' ? 'old' : 'new'))
  const line = view?.toModel(spot.line)
  if (view && line && view.editor.getModel()?.getLineContent(line).slice(spot.col - 1, spot.col - 1 + spot.word.length) === spot.word) {
    return nameBox(view.editor, line, spot)
  }
}

function watchDefinitionGuide(spot: Spot, source: Review, box: HTMLElement, rect: () => DOMRect | undefined) {
  forgetDefinitionGuide()
  const stop = new AbortController()
  definitionGuide = { spot, stop }
  let wasVisible = false
  const started = performance.now()
  const check = async () => {
    if (stop.signal.aborted) return
    if (source !== review) return forgetDefinitionGuide()
    if (box.isConnected && box.checkVisibility({ visibilityProperty: true })) wasVisible = true
    else if (wasVisible) {
      hoveredName = { source, spot }
      const automatic = canOfferDefinitionGuide(rect())
      const replay = sameGuideSource(replayRequested) && !definitionGuideSpot()
      if ((automatic || replay) && await verifyGuideName(hoveredName, stop.signal)) {
        if (canOfferDefinitionGuide(rect())) offerFeatureGuide('definition', rect)
        if (sameGuideSource(replayRequested)) render()
      }
      if (!stop.signal.aborted) forgetDefinitionGuide()
      return
    } else if (performance.now() - started > 1000) return forgetDefinitionGuide()
    requestAnimationFrame(check)
  }
  requestAnimationFrame(check)
}
/** Monaco asks this once the pointer rests on a name, and for the key that shows the hover at the caret. */
async function hoverFor(model: monaco.editor.ITextModel, at: { lineNumber: number; column: number }, token: { onCancellationRequested(listener: () => void): unknown }) {
  const virtual = removed?.editor.getModel() === model && at.lineNumber === removed.line && at.column === 1 ? removed : undefined
  const views = virtual ? [] : [...previewView(), ...codeViews()].filter((v) => v.editor.getModel() === model)
  const spot = virtual?.spot ?? spotIn(views, at.lineNumber, at.column)
  if (!virtual && removed) releaseRemoved(removed)
  if (!spot || (!virtual && isUntold(model.getLineContent(at.lineNumber), spot.col - 1, spot.word, () => model.getValue()))) return
  const editor = virtual?.editor ?? views[0].editor
  const before = definitionGuide?.spot
  if (before && (spot.path !== before.path || spot.ref !== before.ref || spot.line !== before.line || spot.col !== before.col)) forgetDefinitionGuide()
  const side = sideAt(virtual?.range.getBoundingClientRect().top ?? (editor.getDomNode()!.getBoundingClientRect().top + (editor.getScrolledVisiblePosition(at)?.top ?? 0)))
  if (!side) return
  editor.updateOptions({ hover: { above: side === 'above' } })
  const hover = hoverOf(editor)
  const widget = hover?._getOrCreateContentWidget?.()
  const operation = widget?._hoverOperation
  const scheduler = operation?._loadingMessageScheduler
  const keyed = operation?.options?.source === KEYBOARD
  const range = virtual ? rangeAt(virtual.line, 1, 0) : rangeAt(at.lineNumber, spot.col, spot.word.length)
  const source = review
  const nameRect = () => {
    if (source !== review || editor.getModel() !== model) return
    if (virtual) return virtual.range.startContainer.isConnected ? virtual.range.getBoundingClientRect() : undefined
    return nameBox(editor, at.lineNumber, spot)
  }
  const stop = virtual?.stop ?? new AbortController()
  const box = widget?.getDomNode()
  box?.style.removeProperty('--verdict-type-room')
  const placement = widget?._contentHoverWidget
  const anchor = { lineNumber: range.startLineNumber, column: range.startColumn }
  const name = virtual && nameRect()
  const room = name ? Math.max(name.top, innerHeight - name.bottom) : Math.max(
    placement?._availableVerticalSpaceAbove(anchor) ?? innerHeight,
    placement?._availableVerticalSpaceBelow(anchor) ?? innerHeight,
  )
  // Monaco can shift a tall box over the name when neither side fits its normal height.
  if (room < Math.max(250, editor.getLayoutInfo().height / 4))
    box?.style.setProperty('--verdict-type-room', `${Math.max(0, room)}px`)
  if (widget) unpinTypeHover.delete(widget)
  if (activeType !== stop) activeType?.abort()
  activeType = stop
  token.onCancellationRequested(() => {
    stop.abort()
    if (activeType === stop) activeType = undefined
    if (virtual) releaseRemoved(virtual)
  })
  let shownAt: number | undefined
  let pending = true
  for (const p of widget?._participants ?? []) {
    const create = loadingParts.get(p) ?? p.createLoadingMessage?.bind(p)
    if (!create) continue
    loadingParts.set(p, create)
    p.createLoadingMessage = () => {
      if (!scheduler?.schedule || !pending || stop.signal.aborted || pointer.down || document.querySelector(SPEAKS)) return
      const part = create({ range })
      if (!part) return
      const text = t('symbols.loadingType')
      part.contents = [typeNotice(text, true)]
      if (shownAt === undefined) say(text)
      shownAt ??= performance.now()
      return part
    }
  }
  if (operation?.options) scheduler?.schedule?.(operation.options, TYPE_WAIT_MS)
  const id = newId()
  const [type] = await Promise.all([typeOf(spot, stop.signal, id), virtual && new Promise((go) => setTimeout(go, HOVER_MS / 2))])
  pending = false
  const hold = shownAt === undefined ? 0 : TYPE_HINT_MS - (performance.now() - shownAt)
  if (hold > 0 && !stop.signal.aborted) await new Promise((go) => setTimeout(go, hold))
  if (activeType === stop && !type?.npmOffer) activeType = undefined
  if (stop.signal.aborted || pointer.down || document.querySelector(SPEAKS)) {
    if (virtual) releaseRemoved(virtual)
    return
  }
  if (virtual && !type) releaseRemoved(virtual)
  if (virtual && type) virtual.ready = true
  if (!type) return void (keyed && say(t('symbols.noType', { name: spot.word })))
  if (keyed) say(type.state === 'unknown' ? whyType(type) : [type.signature, type.cause && mayDiffer(type.cause), packageNote(type), type.docs].filter(Boolean).join('. '))
  if (type.state === 'type' && source && box && !editor.getDomNode()?.closest('.peekview-widget'))
    watchDefinitionGuide(spot, source, box, nameRect)
  const contents = contentsOf(type)
  widget?.getDomNode().style.removeProperty('translate')
  const where = source && type.npmOffer && widget && whereFor(source, spot)
  if (where && source && hover && widget) improveType(editor, hover, widget, contents, id, stop, keyed,
    () => source === review && editor.getModel() === model && !document.querySelector(SPEAKS),
    type.state === 'unknown' ? 0 : 1, !!type.cause, type.state === 'unknown', nameRect, (answer = type) => {
      if (answer.state !== 'type' || answer.unsure) return
      const answers = npmAnswers.get(source.files) ?? new Map<string, NameType>()
      answers.set(typeKey(where.ref, spot), { ...answer, npmOffer: undefined })
      npmAnswers.set(source.files, answers)
    })
  return { range, contents }
}
/** Monaco does not hear the pointer on a removed line in unified view. Anchor its box at the next model line and move it to the name. */
type RemovedHover = { spot: Spot; range: Range; editor: monaco.editor.ICodeEditor; line: number; stop: AbortController; timer: number; leaving?: number; ready?: boolean; cleanup: () => void; releaseBox?: () => void }
let removed: RemovedHover | undefined
function releaseRemoved(was: RemovedHover) {
  if (removed !== was) return
  removed = undefined
  clearTimeout(was.timer)
  clearTimeout(was.leaving)
  was.stop.abort()
  was.cleanup()
  was.releaseBox?.()
}
export function hideTypeHover() {
  dropPreview()
  if (removed) releaseRemoved(removed)
  activeType?.abort()
  activeType = undefined
  hovered?.hideContentHover?.()
}
function overRemoved(target: Element | null) {
  const { x, y } = pointer
  if (removed) {
    const me = removed
    const on = target?.closest('.monaco-resizable-hover') || [...me.range.getClientRects()].some((b) => x >= b.left - 1 && x <= b.right + 1 && y >= b.top && y <= b.bottom)
    if (on) return clearTimeout(me.leaving), void (me.leaving = undefined)
    // Time to reach the box. Monaco heard no move meanwhile: it may rest on another name by then.
    if (me.ready) return void (me.leaving ??= window.setTimeout(() => (hideTypeHover(), movedOn(), overRemoved(document.elementFromPoint(pointer.x, pointer.y))), HOVER_MS))
    hideTypeHover()
  }
  if (pointer.down || !target?.closest('.view-zones .view-line')) return
  const at = spotAt(x, y, isUntold)
  const editor = at?.removed && sections.get(at.spot.path)?.editor?.getModifiedEditor()
  const line = editor && afterRemoved(at.spot)
  if (!line) return
  hideTypeHover()
  const stop = new AbortController()
  const model = editor.onDidChangeModel(() => releaseRemoved(me))
  const disposal = (editor as typeof editor & { onDidDispose?(listener: () => void): monaco.IDisposable }).onDidDispose?.(() => releaseRemoved(me))
  const cleanup = () => { model.dispose(); disposal?.dispose() }
  const me: RemovedHover = removed = { spot: at.spot, range: at.range, editor, line, stop, cleanup, timer: window.setTimeout(() => {
    const side = sideAt(at.range.getBoundingClientRect().top)
    if (!side) return releaseRemoved(me)
    const hover = hoverOf(editor)
    if (!hover?.showContentHover) return releaseRemoved(me)
    const box = hover._getOrCreateContentWidget?.()?.getDomNode()
    hover.shouldKeepOpenOnEditorMouseMoveOrLeave = true
    const place = () => {
      if (!box) return
      if (removed !== me || !hover.isHoverVisible) return
      box.style.translate = ''
      const [name, now] = [at.range.getBoundingClientRect(), box.getBoundingClientRect()]
      box.style.translate = `${Math.max(8, Math.min(name.left, innerWidth - now.width - 8)) - now.left}px ${(name.top >= now.height && (side === 'above' || name.bottom + now.height > innerHeight) ? name.top - now.height : name.bottom) - now.top}px`
      moves.takeRecords()
    }
    const resize = new ResizeObserver(place)
    // Monaco can move the box a frame after its size changed.
    const moves = new MutationObserver(place)
    me.releaseBox = () => {
      resize.disconnect()
      moves.disconnect()
      hover.shouldKeepOpenOnEditorMouseMoveOrLeave = false
      if (box) box.style.translate = ''
    }
    if (box) {
      resize.observe(box)
      moves.observe(box, { attributes: true, attributeFilter: ['style'] })
    }
    hover.showContentHover(new monaco.Range(line, 1, line, 1), 1, 0, false)
  }, HOVER_MS / 2) }
}

// ---- searching ----
/** shortcut: as many of the review's files as one frame message holds; past it usages in the rest come later in the list. */
function filesOf(r: Review, ref: CodeRef): string[] {
  let room = 40_000
  return r.files.map((f) => gitPath(r, { path: f.path, ref })).filter((p) => (room -= p.length * 3 + 3) > 0)
}
function whereFor(r: Review, spot: Pick<Spot, 'path' | 'ref'>): SymbolWhere | undefined {
  const { where } = whereOf(spot.ref, spot.path, r)
  return where && { ref: where.ref, ...(where.github ? { github: where.github } : {}), ...(r.github ? { owners: [r.github.owner, r.github.headOwner].filter((x): x is string => !!x) } : {}), files: filesOf(r, spot.ref) }
}
function endSearch() {
  if (!search) return
  search.stop.abort()
  search.list.end ??= { state: 'stopped' }
  search = undefined
  document.documentElement.classList.remove('symbols-busy')
}
export let searchReads = 0
async function runSearch(l: Listing, signal: AbortSignal, { resume, quiet }: { resume?: number; quiet?: true } = {}): Promise<Listing['end']> {
  const { source, spot } = l
  const where = whereFor(source, spot)
  if (!where) return { state: 'failed', error: t('error.noSource') }
  const had = l.places.length
  // By itself the review's files are not looked at first: a limit would leave the others out. For a package they come last.
  const end = await tab('symbols.find', { id: l.id, want: l.want, where: quiet && !PACKAGE_JSON.test(spot.path) ? { ...where, files: [] } : where, spot: { ...spot, path: gitPath(source, spot) }, ...(resume ? { resume } : {}), ...(quiet ? { quiet } : {}) }, { signal, timeoutMs: 110_000 })
    .catch((e: unknown) => ({ state: 'failed' as const, error: textOf(why(e)) }))
  // The answer can overtake the rows, and "nothing found" must not be said of rows on their way.
  const sent = end.state === 'found' ? end.sent ?? 0 : 0
  for (const until = performance.now() + 3000; l.places.length - had < sent && !signal.aborted;) {
    if (performance.now() > until) return { state: 'stopped' }
    await new Promise((go) => setTimeout(go, 20))
  }
  return end
}
/** The usages of a name that nobody asked about yet, for `openUsages`: nothing shows. None when a search that somebody asked for came first. */
export async function countUsages(spot: Spot, signal: AbortSignal): Promise<Listing | undefined> {
  const source = review!
  const l: Listing = counting = { id: newId(), want: 'usages', spot, anchor: spot, source, places: [], at: 0, unsure: 0, apart: true }
  l.end = await runSearch(l, signal, { quiet: true })
  counting = undefined
  if (signal.aborted || !l.end || l.end.state === 'cancelled' || l.end.state === 'stopped') return
  if (l.end.state === 'failed') throw new Error(l.end.error)
  if (l.end.state === 'found' && l.end.unsure) l.unsure = l.end.unsure
  const own = (p: SymbolPlace) => Number(inReview(source, spot.ref, p.path))
  l.places.sort((a, b) => own(a) - own(b))
  return l
}
/** Opens what was counted, under the line of `anchor`. */
export function openUsages(l: Listing, anchor: Spot) {
  if (!review || !shows(l.source)) return
  cancelAnswerJump()
  endSearch()
  last = l.spot
  settle({ ...l, id: newId(), source: review, anchor, places: [...l.places] })
}
async function ask(spot: Spot, want: Listing['want'], { list, peek, apart = list?.apart, anchor = spot }: { list?: Listing; peek?: boolean; apart?: true; anchor?: Spot } = {}) {
  const source = review
  if (!source) return
  if (!list && (want === 'definition' || want === 'usages')) usedFeatureGuide('definition')
  cancelAnswerJump()
  onceWalkShown()
  endSearch()
  last = spot
  const resume = list?.end && 'resume' in list.end ? list.end.resume : undefined
  if (!list) (shown?.close(), (list = { id: newId(), want, spot, anchor, peek, apart, source, places: [], at: 0, unsure: 0 }))
  const l = list
  l.end = undefined
  // What was counted may be of a package.json.
  if (!apart && !LANGUAGE.test(spot.path)) return (l.end = { state: 'language' }), settle(l)
  const stop = new AbortController()
  search = { list: l, stop }
  shown?.draw()
  const slow = setTimeout(() => {
    if (shown) return
    document.documentElement.classList.add('symbols-busy')
    say(l.want === 'usages' ? t('symbols.searchingUsages', { name: spot.word }) : t('symbols.searching'))
  }, QUIET_MS)
  const run = (resume?: number) => runSearch(l, stop.signal, { resume })
  let end = await run(resume)
  // The name is its definition: its usages are what is left to see.
  if (end?.state === 'found' && l.want === 'definition' && !peek && end.self && !stop.signal.aborted) {
    l.want = 'usages'
    end = await run()
  }
  if (end?.state === 'gone' && !stop.signal.aborted) {
    // The worker let the stopped search go: from the start.
    shown?.close()
    l.places = []
    l.at = 0
    end = await run()
  }
  clearTimeout(slow)
  if (stop.signal.aborted || search?.stop !== stop) return
  endSearch()
  if (!shows(source)) return shown?.close()
  const complete = end?.state === 'found' || end?.state === 'unknown'
    ? !end.stopped && (end.state === 'found' || end.limit)
    : end?.state === 'none' || end?.state === 'library'
  const open = review && sidesOf(review), searched = sidesOf(l.source)
  if (complete && open && searched && open.base === searched.base && open.head === searched.head) {
    searchReads++
    seekReach()
  }
  l.end = end
  if (end?.state === 'found' && l.want === 'definition') {
    l.places = end.places ?? []
    if (!end.self && l.places.length) replayName = { source, spot }
    if (l.places.length === 1 && !peek && !end.packagesDiffer) return void go(l.places[0], l)
  }
  if (end?.state === 'found' && end.unsure) l.unsure = end.unsure
  settle(l)
}
/** A search that ended: in the peek when there is something to show, or said at the name. */
function settle(l: Listing) {
  if (!l.places.length) return shown?.close(), tell(l.anchor, [noteOf(l) || t('symbols.none', { name: l.spot.word }), packageNote(l.end && 'packagesDiffer' in l.end ? l.end : undefined)].filter(Boolean).join(' '))
  open(l)
  say([titleOf(l), noteOf(l) || t('symbols.done')].join('. '))
}
function receive({ id, rows, searched, files, unsure }: { id: string; rows: SymbolPlace[]; searched: number; files: number; unsure: number }) {
  const l = [search?.list, counting].find((x) => x?.id === id)
  if (!l) return
  l.places.push(...rows)
  l.progress = { searched, files }
  l.unsure = unsure
  if (l.places.length && l !== counting) open(l)
}

// ---- the message at the name ----
function tell(spot: Spot, text: string) {
  const at = viewOf(spot)
  // A removed line of the unified view: the message is drawn at the next line and moved to the name.
  const editor = at?.editor ?? sections.get(spot.path)?.editor?.getModifiedEditor()
  if (!editor?.getDomNode()?.checkVisibility()) return flash(text, 5000)
  const show = () => {
    const position = at ? { lineNumber: at.line, column: spot.col } : { lineNumber: afterRemoved(spot) ?? 1, column: 1 }
    const m = message = editor.getContribution<Message>('editor.contrib.messageController')
    m.showMessage(text, position)
    const name = at ? undefined : pressed?.getBoundingClientRect()
    const node = m._messageWidget.value?.getDomNode()
    if (name && node) requestAnimationFrame(() => {
      const box = node.getBoundingClientRect()
      node.style.translate = `${name.left - box.left}px ${node.classList.contains('below') ? name.bottom - box.top : name.top - box.bottom}px`
    })
  }
  focusName(spot, show)
}
const afterRemoved = ({ path, line }: Spot) => {
  const file = review?.files.find((f) => f.path === path)
  return file && anchorLine(shownFile(file), 'LEFT', line)
}

// ---- the peek under the line ----
const titleOf = ({ want, places }: Listing) => `${t(want === 'usages' ? 'symbols.usages' : 'symbols.definitions')} (${places.length})`
/** What the count alone would hide: a search that goes on, or one that could not see everything. */
function noteOf({ want, end, spot, places, progress, unsure }: Listing): string {
  const { word: name } = spot
  if (!end) return progress ? t('symbols.progress', { done: progress.searched, files: progress.files }) : t('symbols.searchingUsages', { name })
  if (end.state === 'language') return t('symbols.language', { file: spot.path.slice(spot.path.lastIndexOf('/') + 1) })
  if (end.state === 'failed') return t('symbols.failed', { error: end.error })
  if (end.state === 'stopped' || ('stopped' in end && end.stopped)) return t('symbols.stopped')
  if (end.state === 'library') return t('symbols.library', { name, library: end.name })
  if (end.state === 'unknown') return end.cause ? t('symbols.unknownWhy', { name, why: reason(end.cause) }) : t('symbols.unknown', { name })
  if (end.state !== 'found') return t('symbols.none', { name })
  if (want === 'definition') return ''
  return [
    // None at all only when everything was looked at.
    places.length ? '' : t(end.more || end.limit || end.scope || end.elsewhere || unsure ? 'symbols.nonePart' : 'symbols.noUsages', { name }),
    end.more ? t('symbols.more', { done: progress?.searched ?? 0, files: progress?.files ?? 0 }) : end.limit && !end.scope ? t('symbols.memory') : '',
    end.scope ? t(end.limit ? 'symbols.prLimit' : 'symbols.prOnly') : '',
    unsure ? t('symbols.unsure', { n: unsure }) : ''
  ].filter(Boolean).join(' ')
}
const rangeAt = (line: number, col: number, len: number) => ({ startLineNumber: line, startColumn: col, endLineNumber: line, endColumn: col + len })
const refOf = (l: Listing, p: SymbolPlace) => ({ uri: uriOf(l.spot.ref, p.path), range: rangeAt(p.line, p.col, p.name.length) })
/** What the peek starts from: Monaco builds its model from what a provider answers. */
let firstRefs: ReturnType<typeof refOf>[] = []
/** As VSCode opens it, or as the person last left it. */
let lines = 18

function open(l: Listing) {
  if (shown?.list === l) return shown.draw()
  shown?.close()
  if (!shows(l.source)) return
  document.documentElement.classList.remove('symbols-busy')
  const { anchor } = l
  const at = viewOf(anchor)
  // A removed line of the unified view has no line of its own to sit under: above the block, as its comments are.
  const editor = at?.editor ?? (!walk && anchor.ref === 'base' ? sections.get(anchor.path)?.editor?.getModifiedEditor() : undefined)
  const line = at?.line ?? afterRemoved(anchor)
  if (!editor || line === undefined) return
  const controller = editor.getContribution<PeekController>('editor.contrib.referencesController')
  const bar = h('div', { class: 'monaco-progress-container infinite', 'aria-hidden': 'true' }, h('div', { class: 'progress-bit' }))
  const foot = h('div', { class: 'peek-note' })
  let drawn = 0
  let added: Promise<unknown> = Promise.resolve()
  const me: NonNullable<typeof shown> = shown = {
    list: l, size: { width: 0, height: 0 },
    draw() {
      const { widget, model } = me
      if (!widget || !model) return
      widget.setMetaTitle(titleOf(l))
      bar.classList.toggle('active', !l.end)
      const again = l.end?.state === 'found' && l.end.more ? t('symbols.keepSearching') : l.end?.state === 'stopped' || l.end?.state === 'failed' ? t('action.retry') : undefined
      const warning = packageNote(l.end && 'packagesDiffer' in l.end ? l.end : undefined)
      drawPeekNote(foot, { note: noteOf(l), warning, again: again ? { text: again, press() {
        const whole = l.end?.state === 'found'
        void ask(l.spot, l.want, { anchor: l.anchor, apart: l.apart, ...(whole ? { list: l } : {}) })
      } } : undefined })
      // Closed meanwhile, the tree gives up what it was drawing.
      added = added.then(() => add(l.places.slice(drawn))).catch((e: unknown) => { if (shown === me) console.error(e) })
      const { width, height } = me.size
      widget._doLayoutBody(height, width)
    },
    close() {
      if (shown === me) shown = undefined
      if (me.widget) lines = me.widget.layoutData.heightInLines
      // Not ours yet while Monaco still reads the first file.
      if (controller._widget === (me.widget ?? controller._widget)) controller.closeWidget(false)
    }
  }
  const own = (file: PeekFile) => inReview(l.source, l.spot.ref, placeAt(file.uri)!.path)
  /** Rows are only added, below: one being read or pressed never moves. */
  const add = async (places: SymbolPlace[]) => {
    const { widget, model } = me
    if (!places.length || !widget || !model) return
    drawn += places.length
    const { constructor: File, children: [{ constructor: Ref }] } = model.groups[0]
    for (const place of places) {
      const { uri, range } = refOf(l, place)
      let file = model.groups.find((g) => g.uri.toString() === uri.toString())
      if (!file) {
        file = new File(model, uri)
        // A search that goes on finds more outside the review: with their kind.
        const at = l.apart && !own(file) ? model.groups.findIndex(own) : -1
        model.groups.splice(at < 0 ? model.groups.length : at, 0, file)
      }
      const ref = new Ref(false, file, { uri, range }, () => {})
      file.children.push(ref)
      model.references.push(ref)
    }
    widget._decorationsManager?.removeDecorations()
    widget._decorationsManager?._onModelChanged()
    if (widget._tree.getInput() === model || model.groups.length === 1) return widget._tree._updateChildren()
    // The first other file: from one file's rows to a tree of files, where the row shown until now is folded away.
    const at = widget._getFocusedReference()
    await widget._tree.setInput(model)
    widget._revealedReference = undefined
    if (at && shown === me) await widget.setSelection(at)
  }
  serveModels(editor)
  firstRefs = [refOf(l, l.places[0])]
  drawn = 1
  editor.setPosition({ lineNumber: line, column: at ? anchor.col : 1 })
  // Monaco opens it in the editor that has the focus, and a press on a name does not move that.
  editor.focus()
  editor.trigger('verdict', 'editor.action.referenceSearch.trigger', {})
  void (async () => {
    // Monaco asks its provider first, builds the peek, reads the file and chooses the row.
    for (const until = performance.now() + 30_000; shown === me && !controller._widget?._tree.getFocus().length && performance.now() < until;) await new Promise(requestAnimationFrame)
    const widget = controller._widget
    if (shown !== me || !widget || !controller._model) return me.close()
    const model = me.model = controller._model
    me.widget = widget
    controller.openReference = controller._gotoReference = (ref) => void pick(l, ref)
    widget._uriLabel.getUriLabel = (uri) => uri.path.replace(/^\//, '')
    widget.onDidClose(() => {
      dropSlot(foot)
      if (shown !== me) return
      // Its own ×.
      shown = undefined
      if (search?.list === l) endSearch()
      focusName(l.anchor)
    })
    const body = widget.domNode.querySelector('.body')!
    body.before(bar)
    body.after(foot)
    widget.domNode.setAttribute('role', 'group')
    widget.domNode.setAttribute('aria-label', l.spot.word)
    const layout = widget._doLayoutBody
    widget._doLayoutBody = (height, width) => {
      me.size = { height, width }
      // Too narrow for both: the list, which says where, stays.
      widget._splitView.viewItems[0].setVisible(width >= 420)
      layout.call(widget, height - foot.offsetHeight, width)
    }
    widget._onWidth = (width) => widget._doLayoutBody(me.size.height, width)
    me.size = { width: widget._dim.width, height: widget._dim.height }
    // The diff's editors leave scrolling to the page; the preview scrolls by itself, and its line numbers are the file's.
    // Monaco guesses the width of the code and measures it later: the bar's 12 px, coming and going, moved the code and ended a hover.
    widget._preview.updateOptions({ lineNumbers: 'on', glyphMargin: false, lineDecorationsWidth: 10, padding: { top: 0, bottom: 12 }, scrollbar: { vertical: 'auto', horizontal: 'auto', ignoreHorizontalScrollbarInContentHeight: true, handleMouseWheel: true, alwaysConsumeMouseWheel: true } })
    widget._preview.onDidChangeModel(() => {
      const shownFile = widget._preview.getModel() && placeAt(widget._preview.getModel()!.uri)
      if (shownFile) widget._preview.updateOptions({ ariaLabel: shownFile.path })
    })
    // Under its line, above the cards there and removed lines, whose old numbers would part from them. Shown again: Monaco reads the order only then.
    widget.options.ordinal = -1
    widget.show(rangeAt(line, at ? anchor.col : 1, 0))
    widget.focusOnReferenceTree()
    const room = (walk ? walkEditor!.getDomNode()! : diffEl).clientHeight
    widget._relayout(Math.max(8, Math.min(lines, Math.floor(room * 0.7 / (editor.getBottomForLineNumber(line) - editor.getTopForLineNumber(line))))))
    if (l.apart) {
      const pr = l.source.github ? 'yes' : 'no'
      headFiles(widget, (file) => (file === model.groups.find((g) => own(g) === own(file)) ? t(own(file) ? 'reach.inside' : 'reach.outside', { pr }) : undefined))
      // One file has its heading too, so its row.
      added = widget._tree.setInput(model)
    }
    me.draw()
    const chosen = l.places[l.at] ?? l.places[0]
    await added
    if (shown !== me) return
    widget._revealedReference = undefined
    await widget.setSelection(model.references.find((r) => same(l, chosen, r)) ?? model.references[0])
    if (shown === me) reveal(widget, editor, line)
  })()
}
/** Room for a heading above a file of the list (style.ts .peek-headed). */
const HEAD_PX = 24
/** Puts a heading above the files that `of` gives one: a part of that file's row, so the keys step over it, and a screen reader hears it with the file. */
function headFiles(widget: PeekWidget, of: (file: PeekFile) => string | undefined) {
  const { virtualDelegate, renderers } = widget._tree.tree.view.view
  let heights = virtualDelegate
  while (heights.delegate) heights = heights.delegate
  let rows = renderers.get('FileReferencesRenderer')!
  for (let below; (below = rows.renderer ?? rows.renderers?.at(-1));) rows = below
  const isFile = (x: PeekRef | PeekFile): x is PeekFile => 'children' in x
  const tall = heights.getHeight!.bind(heights)
  heights.getHeight = (x) => tall(x) + (isFile(x) && of(x) ? HEAD_PX : 0)
  const render = rows.renderElement!.bind(rows)
  rows.renderElement = (node, index, row) => {
    render(node, index, row)
    const heading = of(node.element)
    const line = row.file.element.closest<HTMLElement>('.monaco-tl-row')!
    line.parentElement!.classList.toggle('peek-headed', !!heading)
    line.dataset.heading = heading ?? ''
    if (heading && !Object.hasOwn(node.element, 'ariaMessage')) {
      const file = node.element
      Object.defineProperty(file, 'ariaMessage', { get: () => `${heading}: ${Reflect.get(Object.getPrototypeOf(file) as object, 'ariaMessage', file)}` })
    }
  }
}
const same = (l: Listing, p: SymbolPlace, r: PeekRef) => r.range.startLineNumber === p.line && r.range.startColumn === p.col && r.uri.toString() === uriOf(l.spot.ref, p.path).toString()
/** Scrolls the page to the peek and its line. Not scrollIntoView: that scrolls Monaco's own boxes too, and its line numbers come apart. */
function reveal(widget: PeekWidget, editor: monaco.editor.ICodeEditor, line: number) {
  const still = stillness(80, 700)
  const step = () => {
    if (shown?.widget !== widget) return
    const reader = walk ? walkEditor! : undefined
    const view = (reader?.getDomNode() ?? diffEl).getBoundingClientRect()
    const head = reader ? 0 : (sections.get(shown.list.anchor.path)?.head.offsetHeight ?? 0)
    // By its line: Monaco keeps a peek that is off screen far above the page.
    const zero = editor.getDomNode()!.getBoundingClientRect().top - editor.getScrollTop()
    const top = zero + editor.getTopForLineNumber(line)
    const bottom = zero + editor.getBottomForLineNumber(line) + widget.domNode.offsetHeight
    const by = Math.round(Math.min(top - view.top - head, Math.max(0, bottom + 8 - view.bottom)))
    if (by && reader) reader.setScrollTop(reader.getScrollTop() + by)
    else if (by) {
      cancelFarTravel()
      diffEl.scrollTop += by
    }
    for (const s of sections.values()) if (!walk) syncScroll(s)
    if (!still(`${top}:${bottom}`, performance.now())) requestAnimationFrame(step)
  }
  step()
}
/** Enter, a double click or the title: goes to that place. */
function pick(l: Listing, { uri, range }: Pick<PeekRef, 'uri' | 'range'>, keep = false) {
  const to = placeAt(uri)
  if (!to) return
  l.at = Math.max(0, l.places.findIndex((p) => p.path === to.path && p.line === range.startLineNumber && p.col === range.startColumn))
  const p = l.places[l.at]
  // A double click elsewhere in the preview goes to that line.
  return go(p.path === to.path && p.line === range.startLineNumber ? p : { path: to.path, line: range.startLineNumber, col: range.startColumn, name: '', text: '' }, l, keep)
}
/** F4, ⇧F4: the next or previous place, the peek with it. */
function step(next: boolean) {
  const { list, widget, model } = shown ?? {}
  const from = widget?._getFocusedReference()
  if (list && model && from) void pick(list, model.nextOrPreviousReference(from, next), true)
}
function dismiss() {
  const spot = shown?.list.anchor ?? search?.list.anchor
  endSearch()
  shown?.close()
  if (spot) focusName(spot)
}

// ---- going there, and back ----
/** Puts the keyboard on a name once its line is drawn. */
function focusName(spot: Spot, then?: () => void) {
  const until = performance.now() + 3000
  const source = review
  const step = () => {
    if (review !== source && !(source && shows(source))) return
    const at = viewOf(spot)
    const node = at?.editor.getDomNode()
    if (at && node?.getBoundingClientRect().width) {
      at.editor.setPosition({ lineNumber: at.line, column: spot.col })
      at.editor.focus()
      document.documentElement.classList.add('symbols-caret')
      return then?.()
    }
    const removed = !at && spot.ref === 'base' && !walk ? sections.get(spot.path)?.editor : undefined
    if (performance.now() < until && !removed) return void requestAnimationFrame(step)
    removed?.getModifiedEditor().focus()
    then?.()
  }
  requestAnimationFrame(step)
}
/** The name a jump led to, lit for as long as VSCode does once it stands still on screen. */
function light(spot: Spot) {
  const still = stillness(80, 1500)
  const step = () => {
    const at = viewOf(spot)
    if (!at) return
    const y = at.editor.getScrolledVisiblePosition({ lineNumber: at.line, column: spot.col })?.top
    if (!still(`${y}:${at.editor.getDomNode()?.getBoundingClientRect().top}`, performance.now())) return void requestAnimationFrame(step)
    const mark = at.editor.createDecorationsCollection([{ range: new monaco.Range(at.line, spot.col, at.line, spot.col + spot.word.length), options: { className: 'symbolHighlight' } }])
    setTimeout(() => mark.clear(), 350)
  }
  step()
}
const here = (spot: Spot | undefined, list?: Listing): Left => ({
  source: review!, walk, diffTop: diffEl.scrollTop, editorTop: walk ? walkEditor!.getScrollTop() : 0, spot,
  label: focusedLabel(),
  // As it is now: a search that goes on elsewhere is not this one's any more.
  ...(list ? { list: { ...list, places: [...list.places], end: list.end ?? { state: 'stopped' } } } : {})
})
/** `keep`: the peek comes along (F4). */
async function go(place: SymbolPlace, from: Listing, keep = false) {
  const source = from.source
  if (!shows(source)) return
  const { ref } = from.spot
  const file = reviewFile(source, { path: place.path, ref })
  const spot: Spot = { path: file?.path ?? place.path, ref, line: place.line, col: place.col, word: place.name }
  const went = moves
  const left = here(from.anchor, shown?.list === from ? from : undefined)
  // Leaving a list still filling ends its search.
  if (!keep) endSearch()
  const arrive = () => {
    past.push(left)
    future = []
    last = spot
    say(t('symbols.went', { place: `${spot.path}:${spot.line}` }))
  }
  const landed = () => {
    light(spot)
    if (keep) open(from)
  }
  const moveOn = () => {
    // Before the peek closes: rows of a search that goes on open it again, and that is there.
    if (keep) from.anchor = spot
    shown?.close()
  }
  cancelAnswerJump()
  if (file && showInDiff(file, ref, place.line)) {
    moveOn()
    arrive()
    return focusName(spot, landed)
  }
  let shownReview = source
  // The reader shows the review's own text of a file with lines no commit has yet.
  if (file && ref === 'head' && source.repo && !source.repo.headSha && file.content?.head === undefined) {
    const text = await textIn(source, ref, place.path).catch(() => undefined)
    if (!shows(source) || went !== moves) return
    if (text !== undefined) shownReview = { ...source, files: source.files.map((f) => (f === file ? { ...f, content: { ...f.content, head: text } } : f)) }
  }
  moveOn()
  arrive()
  onceWalkShown(() => focusName(spot, landed))
  openTrail({ path: spot.path, ref, line: spot.line }, shownReview, { back: () => travel(past, future), leave })
}
/** To the other end of moved code (moved.tsx), whose label is `label`, or with `change` to a line that changed on its way, which `change` lights.
 *  The keyboard goes to the label, and the way back is the same. */
export function jumpToMoved(path: string, side: 'old' | 'new', line: number, label: string, change?: (at: LineAt) => void, moved?: Omit<MovedTravel, 'done' | 'label'>) {
  if (!review) return
  const from = { ...here(undefined), ...moved?.origin }
  cancelAnswerJump()
  endSearch()
  shown?.close()
  const done = () => {
    past.push(from)
    future = []
    say(t('symbols.went', { place: `${path}:${line}` }))
    if (!moved && focusedLabel() !== label) focusLabel(label)
  }
  travelToLine(path, side, line, change ?? (() => lightMove(label)), moved && { ...moved, label, done })
  if (!moved) done()
}
function inViewOfDiff(button: HTMLElement) {
  const view = diffEl.getBoundingClientRect()
  const at = button.getBoundingClientRect()
  return at.height > 0 && at.top >= view.top && at.bottom <= view.bottom
}
/** Puts the keyboard on a label of moved code once it is on screen, or the page stands still elsewhere. */
function focusLabel(id: string) {
  const until = performance.now() + 5000
  const went = moves
  const still = stillness(200, 3000)
  const step = () => {
    if (went !== moves) return
    const label = document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(id)}"]`)
    if (label && still(String(diffEl.scrollTop), performance.now())) label.closest<HTMLElement>('.moved-title')!.style.visibility = ''
    if (label?.checkVisibility({ visibilityProperty: true }) && inViewOfDiff(label)) return label.focus({ preventScroll: true })
    if (performance.now() < until) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
/** One step from `from`, which holds it last; where the person is now goes on `to`. */
function travel(from: Left[], to: Left[]) {
  const next = from.pop()
  if (!next) return
  to.push(here(keyboardSpot() ?? last, shown?.list))
  restore(next)
}
/** Out of the reader, to where it was first opened from. */
function leave() {
  let i = past.length - 1
  while (i > 0 && past[i].walk?.answer?.trail) i--
  const next = past[i]
  past = past.slice(0, Math.max(i, 0))
  future = [here(keyboardSpot() ?? last)]
  if (next) restore(next)
}
function restore(to: Left) {
  if (!shows(to.source)) return void (past = [], future = [])
  endSearch()
  shown?.close()
  const settle = () => {
    if (to.walk) walkEditor!.setScrollTop(to.editorTop)
    else {
      cancelFarTravel()
      diffEl.scrollTop = to.diffTop
    }
  }
  const arrive = () => {
    const { label } = to
    if (label && !to.walk) {
      focusLabel(label)
      return glideTo(() => to.diffTop, () => lightMove(label))
    }
    settle()
    if (to.list) focusName(to.list.anchor, () => open(to.list!))
    else if (to.spot) focusName(to.spot, settle)
    if (!to.list) requestAnimationFrame(settle)
  }
  last = to.spot
  onceWalkShown(to.walk ? arrive : undefined)
  resumeWalk(to.walk)
  if (!to.walk) requestAnimationFrame(arrive)
}

/** Monaco's own words in the peek and the hover, by their place in its 0.55.1 bundle; it fills in {0}, {1}. Every language is ours. */
const PEEK_WORDS: Record<number, () => string> = {
  1077: () => `${t('symbols.definitions')} ({0})`, 1079: () => t('symbols.searching'), 1080: () => (shown ? titleOf(shown.list) : ''), 1081: () => `${t('symbols.usages')} ({0})`, 1082: () => `${t('symbols.usages')} ({0})`, 1083: () => t('symbols.usages'), 1084: () => t('symbols.noPreview'),
  1087: () => '{0}:{1}', 1088: () => '{0}, {1}:{2}', 1089: () => '{1} (1)', 1090: () => '{2} ({0})',
  // Said by Monaco for the first row alone: we say the count when the search ends.
  1091: () => '', 1092: () => '', 1093: () => '', 1094: () => '', 1317: () => t('action.close'),
  // The hover's copy button.
  1128: () => t('gh.copy'), 1129: () => t('gh.copied')
}
export function wireSymbols() {
  const words = {}
  for (const [at, get] of Object.entries(PEEK_WORDS)) Object.defineProperty(words, at, { get, enumerable: true })
  Object.assign(globalThis, { _VSCODE_NLS_MESSAGES: words })
  monaco.languages.registerHoverProvider('*', { provideHover: hoverFor })
  monaco.languages.registerReferenceProvider('*', { provideReferences: () => firstRefs })
  monaco.languages.registerDefinitionProvider('*', { provideDefinition: definitionFor })
  CSS.highlights.set('symbol-link', highlight)
  document.body.append(said)
  onFrame('symbols.live', receive)
  addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY, down: e.buttons > 0 }
    linkKey = modKey(e) && !e.altKey && !e.shiftKey
    if (pendingPreview && !pendingPreview.pointed()) dropPreview()
    if (modKey(e)) hover(e)
    else if (links.size || highlight.size) unlink()
    overRemoved(e.target as Element)
  }, { passive: true })
  addEventListener('scroll', (e) => {
    if ((e.target as Element).closest?.('.monaco-hover')) return
    forgetDefinitionGuide()
    hideTypeHover()
  }, true)
  // Monaco draws the name under the pointer anew for its link, and the browser may then send no pointerout: what the pointer comes onto tells too.
  for (const type of ['pointerout', 'pointerover'] as const) addEventListener(type, (e) => {
    const [from, to] = (type === 'pointerout' ? [e.target, e.relatedTarget] : [e.relatedTarget, e.target]) as (Element | null)[]
    if (!to) hideTypeHover()
    if (!links.size && !highlight.size) return
    // Monaco draws previews in one shared element. Leaving it still has to lead back to the editor with the link.
    const next = to?.closest('.monaco-editor')
    if (next === overflow.overflowWidgetsDomNode) return
    const stays = highlight.size
      ? next === from?.closest('.monaco-editor')
      : [...links.keys()].some((own) => own.editor.getDomNode() === next)
    if (!next || !stays) unlink()
  })
  // A frame exit can reach the document root without a pointerout from the code.
  document.documentElement.addEventListener('pointerleave', unlink)
  addEventListener('pagehide', () => {
    forgetDefinitionGuide()
    hideTypeHover()
    if (sharedEnabled !== false) void frameRequest('symbols.close', {}).catch(() => {})
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) hideTypeHover() })
  document.addEventListener('beforetoggle', (e) => {
    if ((e as ToggleEvent).newState === 'open') dropPreview()
  }, true)
  for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, () => void (pointer.down = false), true)
  // Monaco opens a link by itself, which goes nowhere in Orca's frame.
  for (const type of ['click', 'auxclick'] as const) addEventListener(type, (e) => {
    const href = (e.target as Element).closest?.('.monaco-hover a')?.getAttribute('data-href')
    if (href === undefined || href === null) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (/^https?:/.test(href)) void openExternal(href)
  }, true)
  for (const type of ['blur', 'scroll', 'keyup'] as const) addEventListener(type, () => highlight.size && link(), true)
  // Monaco hears the key only in the editor with the focus: a pointer already resting on a name moves again for it.
  for (const type of ['keydown', 'keyup'] as const) addEventListener(type, (e) => {
    linkKey = modKey(e) && !e.altKey && !e.shiftKey
    if (pendingPreview && !pendingPreview.pointed()) dropPreview()
    if (e.repeat || !['Meta', 'Control'].includes(e.key)) return
    hover(e)
    movedOn(e)
    if (!modKey(e)) unlink()
  }, true)
  addEventListener('blur', (e) => e.target === window && unlink())
  // Before every other listener of the page: a press that follows a name is no press on the code (no current line, no
  // painted uses, no selection, no model call).
  let press: { spot: Spot; x: number; y: number } | undefined
  let swallow = false
  const stop = (e: Event) => (e.preventDefault(), e.stopImmediatePropagation())
  addEventListener('pointerdown', (e) => {
    moves++
    dropPreview()
    if (!(e.target as Element).closest?.('.monaco-hover')) {
      pointer.down = true
      forgetDefinitionGuide()
      hideTypeHover()
    }
    // Gone elsewhere before there was anything to see: nothing comes after them.
    if (!shown) endSearch()
    document.documentElement.classList.remove('symbols-caret')
    message?.closeMessage()
    message = undefined
    swallow = false
    press = undefined
    if (e.button !== 0 || !modKey(e) || e.altKey || e.shiftKey || mode.kind === 'finish') return
    const at = spotAt(e.clientX, e.clientY)
    if (!at) return
    press = { spot: at.spot, x: e.clientX, y: e.clientY }
    pressed = at.range
    swallow = true
    stop(e)
  }, true)
  // A click with no count is a key's (Enter on a button), not that press.
  for (const type of ['mousedown', 'mouseup', 'click'] as const) addEventListener(type, (e) => swallow && e.detail && stop(e), true)
  addEventListener('pointerup', (e) => {
    if (!swallow) return
    stop(e)
    const at = press
    press = undefined
    unlink()
    movedOn()
    if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) <= 3) void ask(at.spot, 'definition', { anchor: anchorFor(at.spot, e.target as Element) })
  }, true)
  addEventListener('keydown', (e) => {
    const el = e.target as Element
    const inPeek = !!el.closest?.('.peekview-widget')
    if (['Meta', 'Control', 'Shift', 'Alt'].includes(e.key)) return
    const plainHoverKey = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
    const hoverVisible = hovered?.isHoverVisible && !document.querySelector(SPEAKS)
    if (plainHoverKey && e.key === 'Escape') {
      const node = document.elementFromPoint(pointer.x, pointer.y)?.closest('.monaco-editor')
      const editor = node && [...previewView(), ...codeViews()].find((v) => v.editor.getDomNode() === node)?.editor
      const pointed = editor && editor.getContribution<HoverController>('editor.contrib.contentHover')
      if (pointed && pointed !== hovered) pointed.hideContentHover?.()
      hideTypeHover()
      if (hoverVisible) return stop(e)
    }
    if (hovered && hoverVisible && plainHoverKey) {
      const scroll = el.closest?.('.monaco-hover') ? ({ ArrowUp: 'scrollUp', ArrowDown: 'scrollDown', PageUp: 'pageUp', PageDown: 'pageDown', Home: 'goToTop', End: 'goToBottom' } as const)[e.key] : undefined
      if (scroll) return stop(e), hovered[scroll]()
    }
    // A key held down is one press: F12 repeats while the search it started runs.
    if (!e.repeat) moves++
    if (!e.repeat && !shown && e.key !== 'Escape') endSearch()
    // It may have faded by itself: Esc is free again then.
    const spoken = document.querySelector('.monaco-editor-overlaymessage:not(.fadeOut)') ? message : undefined
    spoken?.closeMessage()
    message = undefined
    // A comment open at full width is over the code.
    if (!review || e.isComposing || mode.kind === 'finish' || !hub.wideEl.hidden || (!inPeek && inPopup(e)) || (el.matches?.('textarea, input') && !el.classList.contains('inputarea'))) return
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey
    if (shown && plain && (e.key === 'F4' || (e.key === 'F12' && inPeek && !shown.widget?._preview.hasTextFocus()))) {
      stop(e)
      // The key that opened the list may still be held.
      if (e.key === 'F4' || !e.repeat) step(!e.shiftKey)
    } else if (inPeek && plain && !e.shiftKey && e.key === 'Enter' && el.closest('.ref-tree')) {
      // As in VSCode: a file folds and unfolds, a place opens. Monaco's own tree leaves both to the pointer.
      const tree = shown?.widget?._tree
      const at = tree?.getFocus()[0]
      stop(e)
      if (e.repeat || !tree || !at) return
      if ('children' in at) tree.tree.toggleCollapsed(tree.getDataNode(at))
      else void pick(shown!.list, at)
    } else if (e.key === 'F12' && !e.metaKey && !e.ctrlKey && !(e.altKey && e.shiftKey)) {
      stop(e)
      if (e.repeat) return
      const spot = keyboardSpot()
      if (spot) void ask(spot, e.shiftKey ? 'usages' : 'definition', { peek: e.altKey, anchor: anchorFor(spot, el) })
      else flash(t('symbols.pickName'), 3000)
    } else if (historyKey(e) && (past.length || future.length)) {
      stop(e)
      if (!e.repeat) historyKey(e) === 'back' ? travel(past, future) : travel(future, past)
    } else if (e.key === 'Escape' && plain && !e.shiftKey && mode.kind === 'none' && (spoken || search || shown)) {
      stop(e)
      if (!e.repeat && (search || shown)) dismiss()
    }
  }, true)
}
/** A name in the peek's own code is answered where that peek is. */
const anchorFor = (spot: Spot, el: Element) => (el.closest?.('.peekview-widget') ? shown?.list.anchor : undefined) ?? spot
